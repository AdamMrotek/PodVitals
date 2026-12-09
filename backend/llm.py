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
from typing import Any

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
    started = time.monotonic()
    response = _client().chat.completions.create(  # type: ignore[call-overload]
        model=model,
        messages=messages,
        response_format={"type": "json_schema", "json_schema": {
            "name": output.__name__, "strict": True, "schema": strict_schema(output),
        }},
        reasoning_effort=effort,
    )
    message = response.choices[0].message
    if not message.content:
        raise LLMError(getattr(message, "refusal", None) or "empty reply")
    try:
        parsed = output.model_validate_json(message.content)
    except ValidationError as error:
        raise LLMError(f"reply doesn't match {output.__name__}: {error}") from error
    tokens = response.usage
    usage = {
        "model": model,
        "ms": round((time.monotonic() - started) * 1000),
        "prompt_tokens": tokens.prompt_tokens if tokens else None,
        "cached_tokens": getattr(getattr(tokens, "prompt_tokens_details", None), "cached_tokens", None),
        "completion_tokens": tokens.completion_tokens if tokens else None,
    }
    return parsed, usage


@cache
def strict_schema(model: type[BaseModel]) -> dict:
    """Pydantic's JSON schema in the subset strict mode accepts: $refs inlined, every field required,
    no extra fields, no titles or defaults, `const` as a one-value enum."""
    schema = model.model_json_schema()
    definitions = schema.pop("$defs", {})

    def to_strict(node: Any) -> Any:
        if isinstance(node, list):
            return [to_strict(item) for item in node]
        if not isinstance(node, dict):
            return node
        if "$ref" in node:
            definition_name = node["$ref"].rsplit("/", 1)[-1]
            return to_strict(definitions[definition_name])

        strict: dict[str, Any] = {}
        for key, value in node.items():
            if key in ("title", "default", "discriminator"):
                continue
            if key == "properties":
                # Field names, not schema keywords: a field called "title" must stay.
                strict[key] = {field_name: to_strict(field) for field_name, field in value.items()}
            else:
                strict[key] = to_strict(value)

        if "const" in strict:
            strict["enum"] = [strict.pop("const")]
        if "oneOf" in strict:
            strict["anyOf"] = strict.pop("oneOf")
        if strict.get("type") == "object":
            strict.pop("description", None)  # class docstrings are notes for developers, not the model
            strict["required"] = list(strict.get("properties", {}))
            strict["additionalProperties"] = False
        return strict

    return to_strict(schema)


# 1. Prep ---------------------------------------------------------------------------------------

def prep(question: str, earlier: list[str], creators: dict[str, str]) -> tuple[SearchPlan, dict]:
    channels = "\n".join(f"- {creator_id}: {name}" for creator_id, name in creators.items())
    system = (PROMPTS / "prep.md").read_text().replace("{channels}", channels)
    user = "".join(f"Earlier question: {earlier_question}\n" for earlier_question in earlier)
    user += f"Question: {question}"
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
    for turn in turns:
        messages.append({"role": "user", "content": _user_message(turn)})
        if turn.answer is not None:
            messages.append({"role": "assistant", "content": json.dumps({"reply": turn.answer.model_dump()})})
    if len(turns) == 1:
        first, usage = _call(ANSWER_MODEL, FirstAnswer, messages, effort="medium")
        return first.reply, usage
    follow_up, usage = _call(ANSWER_MODEL, FollowUpAnswer, messages, effort="medium")
    return follow_up.reply, usage


def _user_message(turn: PromptTurn) -> str:
    if turn.sources:
        excerpts = "\n\n".join(
            f'[{source_id}] Channel: {chunk.creator_name} ({chunk.creator_id}) | Video: "{chunk.title}" | '
            f'{timestamp(chunk.start_sec)}\n"{chunk.text}"'
            for source_id, chunk in turn.sources.items()
        )
    else:
        excerpts = "(no new excerpts: use the ones above)"
    return f"Excerpts:\n\n{excerpts}\n\nQuestion: {turn.question}"


def timestamp(seconds: float) -> str:
    """1:02:03, or 2:03 under an hour."""
    hours, rest = divmod(int(seconds), 3600)
    minutes, seconds_left = divmod(rest, 60)
    return f"{hours}:{minutes:02d}:{seconds_left:02d}" if hours else f"{minutes}:{seconds_left:02d}"
