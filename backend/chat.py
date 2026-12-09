"""One chat turn (design doc §3–5): prep -> search -> answer -> verify -> stats.

The server keeps no state: the client sends back the `turn` objects it got. Earlier excerpts are
rebuilt from their chunk ids and numbered S1, S2… across the whole chat, exactly as before, so the
prompt only ever grows at the end (and Groq's prompt cache keeps working).
"""

from __future__ import annotations

import json
import logging
import re
from collections import Counter
from collections.abc import Collection

from openai import APIStatusError, OpenAIError, RateLimitError

from backend import llm
from backend.models import (
    CREATOR_IDS,
    Agreement,
    Answer,
    ChatResponse,
    Chunk,
    Debug,
    Doctor,
    DraftDoctor,
    DraftOverview,
    Hit,
    Message,
    Overview,
    Stats,
    Turn,
)
from backend.search import Library

# Excerpts added per turn. Sized for Groq's free tier (8,000 tokens/minute on gpt-oss-120b): about
# 2,300 tokens of instructions and schema + ~390 per excerpt + ~300 per earlier answer, so a full chat
# (5 + 3 + 3 = 11 excerpts) stays near 7,200. On a paid tier, raise to 10 per turn (design doc §3).
TOP_K_FIRST = 5
TOP_K_FOLLOW_UP = 3
# Cosine distance of the best match above which the first question is "not covered".
# Covered questions score ~0.2–0.3, off-topic ones ~0.4. Tune with the eval set.
NOT_COVERED_DISTANCE = 0.33

NOT_COVERED = "My library doesn't cover this yet."
STALE_CHAT = "The library was updated since this chat started. Start a new chat."
FAILED = "Sorry, I couldn't get an answer right now. Please try again."
RATE_LIMITED = "I've hit the AI provider's usage limit for this minute. Please try again in a minute."

log = logging.getLogger("podvitals")


def run_turn(library: Library, question: str, history: list[Turn]) -> ChatResponse:
    debug = Debug()
    earlier_turns = _rebuild_earlier_turns(library, history)
    if earlier_turns is None:
        return _plain_reply(STALE_CHAT, debug)
    try:
        if earlier_turns:
            return _answer_follow_up(library, question, earlier_turns, debug)
        return _answer_first_question(library, question, debug)
    except (OpenAIError, llm.LLMError) as error:
        return _reply_to_llm_error(question, error, debug)


# The two flows -----------------------------------------------------------------------------------

def _answer_first_question(library: Library, question: str, debug: Debug) -> ChatResponse:
    """Needs a close enough excerpt, or the library doesn't cover it."""
    hits = _search_new_excerpts(library, question, [], TOP_K_FIRST, debug)
    best_match_too_far = not hits or hits[0].distance > NOT_COVERED_DISTANCE
    if best_match_too_far:
        return _plain_reply(NOT_COVERED, debug)
    return _answer_with_excerpts(question, [], hits, debug)


def _answer_follow_up(library: Library, question: str, earlier_turns: list[llm.PromptTurn],
                      debug: Debug) -> ChatResponse:
    """A few new excerpts on top of the chat's; with none, the model still has the earlier ones."""
    hits = _search_new_excerpts(library, question, earlier_turns, TOP_K_FOLLOW_UP, debug)
    return _answer_with_excerpts(question, earlier_turns, hits, debug)


# The steps ---------------------------------------------------------------------------------------

def _rebuild_earlier_turns(library: Library, history: list[Turn]) -> list[llm.PromptTurn] | None:
    """The chat so far, numbered S1, S2… exactly as before. None if the library lost an excerpt."""
    chunk_ids = [chunk_id for turn in history for chunk_id in turn.chunk_ids]
    chunks_by_id = library.chunks(chunk_ids)
    if any(chunk_id not in chunks_by_id for chunk_id in chunk_ids):
        return None

    earlier_turns = []
    source_number = 1
    for turn in history:
        sources = {}
        for chunk_id in turn.chunk_ids:
            sources[f"S{source_number}"] = chunks_by_id[chunk_id]
            source_number += 1
        earlier_turns.append(llm.PromptTurn(sources=sources, question=turn.question, answer=turn.answer))
    return earlier_turns


def _search_new_excerpts(library: Library, question: str, earlier_turns: list[llm.PromptTurn], k: int,
                         debug: Debug) -> list[Hit]:
    """Prep turns the question into a search; then the k closest excerpts not already in the chat,
    numbered after them. The search leaves those out itself, so it still returns k."""
    earlier_questions = [turn.question for turn in earlier_turns]
    plan, usage = llm.prep(question, earlier_questions, library.creators)
    debug.search_phrase = plan.search_phrase
    debug.doctors = plan.doctors
    debug.llm_calls = [usage]

    chunk_ids_in_chat = [chunk.id for turn in earlier_turns for chunk in turn.sources.values()]
    found = library.search(plan.search_phrase, plan.doctors, exclude=chunk_ids_in_chat, k=k)

    first_number = len(chunk_ids_in_chat) + 1
    debug.hits = [
        Hit(sid=f"S{number}", distance=round(distance, 3), chunk=chunk)
        for number, (chunk, distance) in enumerate(found, start=first_number)
    ]
    return debug.hits


def _answer_with_excerpts(question: str, earlier_turns: list[llm.PromptTurn], hits: list[Hit],
                          debug: Debug) -> ChatResponse:
    """The medium model answers with every excerpt of the chat; the checks keep what they support."""
    new_sources = {hit.sid: hit.chunk for hit in hits}
    turns = [*earlier_turns, llm.PromptTurn(sources=new_sources, question=question)]
    draft, usage = llm.answer(turns)
    debug.llm_calls.append(usage)

    excerpts = {source_id: chunk for turn in turns for source_id, chunk in turn.sources.items()}
    answer, debug.problems = verify(draft, excerpts)
    return ChatResponse(
        answer=answer,
        sources={source_id: excerpts[source_id] for source_id in cited(answer)},
        stats=stats(answer, excerpts),
        debug=debug,
        turn=Turn(question=question, chunk_ids=[hit.chunk.id for hit in hits], answer=answer),
    )


def _reply_to_llm_error(question: str, error: Exception, debug: Debug) -> ChatResponse:
    # The full message (account ids, limits, model output) stays in the server log; the browser only
    # gets the kind of error.
    error_kind = type(error).__name__
    log.warning(json.dumps({"question": question, "llm_error": f"{error_kind}: {error}"}))
    if isinstance(error, APIStatusError):
        error_kind += f" ({error.status_code})"
    debug.error = error_kind
    return _plain_reply(RATE_LIMITED if isinstance(error, RateLimitError) else FAILED, debug)


def _plain_reply(text: str, debug: Debug) -> ChatResponse:
    """A plain message that doesn't count as a turn."""
    return ChatResponse(answer=Message(type="message", text=text, sources=[]), sources={}, stats=None,
                        debug=debug, turn=None)


# Checks (design doc §5) ------------------------------------------------------------------------

def verify(draft: DraftOverview | Message, excerpts: dict[str, Chunk]) -> tuple[Answer, list[str]]:
    """Keep only citations of excerpts in the chat (for a doctor: from their own channel), drop
    doctors left with none, and hide quotes that aren't word for word in a cited excerpt.
    `excerpts` maps each S# to its chunk. -> (answer, what was dropped)"""
    problems: list[str] = []

    if isinstance(draft, Message):
        sources, dropped = keep_only(draft.sources, allowed=excerpts)
        if dropped:
            problems.append(f"message: dropped sources {dropped}")
        return draft.model_copy(update={"sources": sources}), problems

    doctors = []
    for draft_doctor in draft.doctors:
        doctor = _verify_doctor(draft_doctor, excerpts, problems)
        if doctor is not None:
            doctors.append(doctor)
    return Overview(type="overview", overview=draft.overview, doctors=doctors), problems


def _verify_doctor(draft: DraftDoctor, excerpts: dict[str, Chunk], problems: list[str]) -> Doctor | None:
    """None when none of the doctor's sources is left."""
    own_channel = {source_id for source_id, chunk in excerpts.items() if chunk.creator_id == draft.creator_id}
    sources, dropped = keep_only(draft.sources, allowed=own_channel)
    if dropped:
        problems.append(f"{draft.creator_id}: dropped sources {dropped}")
    if not sources:
        return None

    quote_source = find_quote(draft.quote, sources, excerpts)
    if draft.quote and quote_source is None:
        problems.append(f"{draft.creator_id}: quote not found: {draft.quote!r}")
    return Doctor(
        creator_id=draft.creator_id,
        stance=draft.stance,
        summary=draft.summary,
        sources=sources,
        quote=draft.quote if quote_source else None,
        quote_source=quote_source,
    )


def keep_only(source_ids: list[str], allowed: Collection[str]) -> tuple[list[str], list[str]]:
    """-> (the S# in `allowed`, in their order; the others, sorted)"""
    kept = [source_id for source_id in source_ids if source_id in allowed]
    dropped = sorted(set(source_ids) - set(kept))
    return kept, dropped


def find_quote(quote: str, source_ids: list[str], excerpts: dict[str, Chunk]) -> str | None:
    """The first of these excerpts that has the quote word for word, or None."""
    for source_id in source_ids:
        if quote_found(quote, excerpts[source_id].text):
            return source_id
    return None


def quote_found(quote: str, text: str) -> bool:
    """Word for word, ignoring case and punctuation."""
    quote_words = _plain_words(quote)
    return bool(quote_words) and f" {quote_words} " in f" {_plain_words(text)} "


def _plain_words(text: str) -> str:
    """Lowercase words separated by single spaces, with punctuation removed: "It's" -> "its"."""
    without_apostrophes = re.sub(r"['’]", "", text.lower())
    return " ".join(re.findall(r"[a-z0-9]+", without_apostrophes))


def cited(answer: Answer) -> list[str]:
    """Every S# the answer cites, once each, in order."""
    if isinstance(answer, Message):
        source_ids = answer.sources
    else:
        source_ids = [source_id for doctor in answer.doctors for source_id in doctor.sources]
    return list(dict.fromkeys(source_ids))


# Stats (design doc §4): computed from the cited sources, never by the model ---------------------

def stats(answer: Answer, excerpts: dict[str, Chunk]) -> Stats | None:
    if isinstance(answer, Message) or not answer.doctors:
        return None
    cited_ids = cited(answer)
    return Stats(
        doctors=len({doctor.creator_id for doctor in answer.doctors}),
        of=len(CREATOR_IDS),
        clips=len(cited_ids),
        videos=len({excerpts[source_id].video_id for source_id in cited_ids}),
        agreement=agreement([doctor.stance for doctor in answer.doctors]),
    )


def agreement(stances: list[str]) -> Agreement:
    if len(stances) == 1:
        return "One doctor"
    most_common_count = Counter(stances).most_common(1)[0][1]
    if most_common_count == len(stances):
        return "Agree"
    if most_common_count > len(stances) / 2:
        return "Mostly agree"
    return "Disagree"
