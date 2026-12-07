"""The two LLM calls (design doc §3), on Groq through the OpenAI SDK.

Both models only return JSON in a schema generated from backend/models.py. They have no tools and
never see or write SQL: their output is parsed into Pydantic models and used as data.
"""

from __future__ import annotations

import json
import os
import time
from functools import cache
from pathlib import Path

from dotenv import load_dotenv
from openai import OpenAI
from pydantic import BaseModel, ValidationError

from backend.models import (
    Answer,
    Chunk,
    DraftOverview,
    FirstAnswer,
    FollowUpAnswer,
    Message,
    Model,
    SearchPlan,
    strict_schema,
)

# Real environment variables win over .env (e.g. in the container).
load_dotenv(Path(__file__).resolve().parent.parent / ".env")

BASE_URL = os.environ.get("PODVITALS_LLM_BASE_URL", "https://api.groq.com/openai/v1")
PREP_MODEL = os.environ.get("PODVITALS_PREP_MODEL", "openai/gpt-oss-20b")
ANSWER_MODEL = os.environ.get("PODVITALS_ANSWER_MODEL", "openai/gpt-oss-120b")

PROMPTS = Path(__file__).resolve().parent / "prompts"

class LLMError(Exception):
    """No usable reply: refused, empty, or not matching the schema."""


class PromptTurn(Model):
    """One question of the chat, with the excerpts added for it (numbered S1, S2… across the chat)."""

    sources: dict[str, Chunk]
    question: str
    answer: Answer | None = None  # None for the question being answered


@cache
def _client() -> OpenAI:
    if not (key := os.environ.get("GROQ_API_KEY")):
        raise LLMError("GROQ_API_KEY is not set")
    return OpenAI(base_url=BASE_URL, api_key=key, timeout=60, max_retries=1)


def _call[T: BaseModel](model: str, output: type[T], messages: list[dict], effort: str) -> tuple[T, dict]:
    t0 = time.monotonic()
    resp = _client().chat.completions.create(  # type: ignore[call-overload]
        model=model,
        messages=messages,
        response_format={"type": "json_schema", "json_schema": {
            "name": output.__name__, "strict": True, "schema": strict_schema(output),
        }},
        reasoning_effort=effort,
    )
    msg = resp.choices[0].message
    if not msg.content:
        raise LLMError(getattr(msg, "refusal", None) or "empty reply")
    try:
        parsed = output.model_validate_json(msg.content)
    except ValidationError as e:
        raise LLMError(f"reply doesn't match {output.__name__}: {e}") from e
    u = resp.usage
    usage = {
        "model": model,
        "ms": round((time.monotonic() - t0) * 1000),
        "prompt_tokens": u.prompt_tokens if u else None,
        "cached_tokens": getattr(getattr(u, "prompt_tokens_details", None), "cached_tokens", None),
        "completion_tokens": u.completion_tokens if u else None,
    }
    return parsed, usage


# 1. Prep ---------------------------------------------------------------------------------------

def prep(question: str, earlier: list[str], creators: dict[str, str]) -> tuple[SearchPlan, dict]:
    channels = "\n".join(f"- {cid}: {name}" for cid, name in creators.items())
    system = (PROMPTS / "prep.md").read_text().replace("{channels}", channels)
    user = "".join(f"Earlier question: {q}\n" for q in earlier) + f"Question: {question}"
    return _call(PREP_MODEL, SearchPlan, [
        {"role": "system", "content": system},
        {"role": "user", "content": user},
    ], effort="low")


# 2. Answer -------------------------------------------------------------------------------------

def answer(turns: list[PromptTurn]) -> tuple[DraftOverview | Message, dict]:
    """The first question may only get an overview; follow-ups an overview or a message."""
    # The chat only grows at the end and earlier turns are rebuilt byte for byte, so Groq's prompt
    # cache can reuse everything before the last question.
    messages: list[dict] = [{"role": "system", "content": (PROMPTS / "answer.md").read_text()}]
    for t in turns:
        messages.append({"role": "user", "content": _user_message(t)})
        if t.answer is not None:
            messages.append({"role": "assistant", "content": json.dumps({"reply": t.answer.model_dump()})})
    if len(turns) == 1:
        first, usage = _call(ANSWER_MODEL, FirstAnswer, messages, effort="medium")
        return first.reply, usage
    follow_up, usage = _call(ANSWER_MODEL, FollowUpAnswer, messages, effort="medium")
    return follow_up.reply, usage


def _user_message(turn: PromptTurn) -> str:
    if turn.sources:
        excerpts = "\n\n".join(
            f'[{sid}] Channel: {c.creator_name} ({c.creator_id}) | Video: "{c.title}" | {timestamp(c.start_sec)}'
            f'\n"{c.text}"'
            for sid, c in turn.sources.items()
        )
    else:
        excerpts = "(no new excerpts: use the ones above)"
    return f"Excerpts:\n\n{excerpts}\n\nQuestion: {turn.question}"


def timestamp(sec: float) -> str:
    h, rest = divmod(int(sec), 3600)
    return f"{h}:{rest // 60:02d}:{rest % 60:02d}" if h else f"{rest // 60}:{rest % 60:02d}"
