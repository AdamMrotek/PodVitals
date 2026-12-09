"""Checks and counts on the model's answer (design doc §4–5): pure functions, no LLM or I/O.

`excerpts` maps each S# in the chat to its chunk. Citations, quotes and stats are all checked or
counted against it, never taken from the model.
"""

from __future__ import annotations

import re
from collections import Counter
from collections.abc import Collection

from backend.models import (
    CREATOR_IDS,
    Agreement,
    Answer,
    Chunk,
    Doctor,
    DraftDoctor,
    DraftOverview,
    Message,
    Overview,
    Stats,
)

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
