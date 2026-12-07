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
from itertools import count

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


def run_turn(lib: Library, question: str, history: list[Turn]) -> ChatResponse:
    debug = Debug()

    # 1. Rebuild the earlier turns: S1, S2… in the same order as before.
    earlier = lib.chunks([cid for t in history for cid in t.chunk_ids])
    if any(cid not in earlier for t in history for cid in t.chunk_ids):
        return _reply(STALE_CHAT, debug)
    sid = count(1)
    turns = [llm.PromptTurn(sources={f"S{next(sid)}": earlier[cid] for cid in t.chunk_ids},
                            question=t.question, answer=t.answer) for t in history]

    try:
        # 2. Prep: the small model turns the question into a search.
        plan, usage = llm.prep(question, [t.question for t in history], lib.creators)
        debug.search_phrase, debug.doctors, debug.llm_calls = plan.search_phrase, plan.doctors, [usage]

        # 3. Search, skipping excerpts already in the chat.
        found = lib.search(plan.search_phrase, plan.doctors, exclude=list(earlier),
                           k=TOP_K_FOLLOW_UP if history else TOP_K_FIRST)
        debug.hits = [Hit(sid=f"S{next(sid)}", distance=round(d, 3), chunk=c) for c, d in found]
        if not history and (not found or found[0][1] > NOT_COVERED_DISTANCE):
            return _reply(NOT_COVERED, debug)

        # 4. Answer: the medium model, with every excerpt of the chat.
        turns.append(llm.PromptTurn(sources={h.sid: h.chunk for h in debug.hits}, question=question))
        draft, usage = llm.answer(turns)
        debug.llm_calls.append(usage)
    except (OpenAIError, llm.LLMError) as e:
        # The full message (account ids, limits, model output) stays in the server log; the browser
        # only gets the kind of error.
        log.warning(json.dumps({"question": question, "llm_error": f"{type(e).__name__}: {e}"}))
        status = f" ({e.status_code})" if isinstance(e, APIStatusError) else ""
        debug.error = f"{type(e).__name__}{status}"
        return _reply(RATE_LIMITED if isinstance(e, RateLimitError) else FAILED, debug)

    # 5. Verify the answer against the excerpts, then count what it cites.
    context = {s: c for t in turns for s, c in t.sources.items()}
    answer, debug.problems = verify(draft, context)
    return ChatResponse(
        answer=answer,
        sources={s: context[s] for s in cited(answer)},
        stats=stats(answer, context),
        debug=debug,
        turn=Turn(question=question, chunk_ids=[h.chunk.id for h in debug.hits], answer=answer),
    )


def _reply(text: str, debug: Debug) -> ChatResponse:
    """A plain message that doesn't count as a turn."""
    return ChatResponse(answer=Message(type="message", text=text, sources=[]), sources={}, stats=None,
                        debug=debug, turn=None)


# Checks (design doc §5) ------------------------------------------------------------------------

def verify(draft: DraftOverview | Message, context: dict[str, Chunk]) -> tuple[Answer, list[str]]:
    """Keep only citations that were in the context (for a doctor: from their own channel), drop
    doctors left with none, and hide quotes that aren't word for word in a cited excerpt.
    -> (answer, what was dropped)"""
    problems: list[str] = []

    if isinstance(draft, Message):
        sources = [s for s in draft.sources if s in context]
        if dropped := set(draft.sources) - set(sources):
            problems.append(f"message: dropped sources {sorted(dropped)}")
        return draft.model_copy(update={"sources": sources}), problems

    doctors = []
    for d in draft.doctors:
        sources = [s for s in d.sources if s in context and context[s].creator_id == d.creator_id]
        if dropped := set(d.sources) - set(sources):
            problems.append(f"{d.creator_id}: dropped sources {sorted(dropped)}")
        if not sources:
            continue
        quote_source = next((s for s in sources if quote_found(d.quote, context[s].text)), None)
        if d.quote and not quote_source:
            problems.append(f"{d.creator_id}: quote not found: {d.quote!r}")
        doctors.append(Doctor(creator_id=d.creator_id, stance=d.stance, summary=d.summary, sources=sources,
                              quote=d.quote if quote_source else None, quote_source=quote_source))
    return Overview(type="overview", overview=draft.overview, doctors=doctors), problems


def quote_found(quote: str, text: str) -> bool:
    """Word for word, ignoring case and punctuation."""
    q = _words(quote)
    return bool(q) and f" {q} " in f" {_words(text)} "


def _words(s: str) -> str:
    return " ".join(re.findall(r"[a-z0-9]+", re.sub(r"['’]", "", s.lower())))  # "It's" -> "its"


def cited(answer: Answer) -> list[str]:
    sids = answer.sources if isinstance(answer, Message) else [s for d in answer.doctors for s in d.sources]
    return list(dict.fromkeys(sids))


# Stats (design doc §4): computed from the cited sources, never by the model ---------------------

def stats(answer: Answer, context: dict[str, Chunk]) -> Stats | None:
    if isinstance(answer, Message) or not answer.doctors:
        return None
    sids = cited(answer)
    return Stats(doctors=len({d.creator_id for d in answer.doctors}), of=len(CREATOR_IDS), clips=len(sids),
                 videos=len({context[s].video_id for s in sids}),
                 agreement=agreement([d.stance for d in answer.doctors]))


def agreement(stances: list[str]) -> Agreement:
    top = Counter(stances).most_common(1)[0][1]
    if len(stances) == 1:
        return "One doctor"
    if top == len(stances):
        return "Agree"
    if top > len(stances) / 2:
        return "Mostly agree"
    return "Disagree"
