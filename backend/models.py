"""Every shape the backend sends or receives: the LLM's structured outputs and the API's bodies.

The LLM schemas are generated from these classes (`strict_schema`) and the replies are parsed back
into them, so the prompt contract, the validation and the API types can't drift apart.
"""

from __future__ import annotations

from functools import cache
from pathlib import Path
from typing import Annotated, Any, Literal

import yaml
from pydantic import (
    AfterValidator,
    BaseModel,
    ConfigDict,
    Field,
    StringConstraints,
    WithJsonSchema,
    computed_field,
)

CREATORS_FILE = Path(__file__).resolve().parent.parent / "config" / "creators.yaml"
CREATOR_IDS: list[str] = [c["id"] for c in yaml.safe_load(CREATORS_FILE.read_text())["creators"]]


def _known_creator(v: str) -> str:
    if v not in CREATOR_IDS:
        raise ValueError(f"unknown creator {v!r}")
    return v


# The LLM can only pick from config/creators.yaml: an enum in its schema, checked again on parsing.
CreatorId = Annotated[str, AfterValidator(_known_creator), WithJsonSchema({"type": "string", "enum": CREATOR_IDS})]
Stance = Literal["supports", "mixed", "against"]
Agreement = Literal["One doctor", "Agree", "Mostly agree", "Disagree"]


class Model(BaseModel):
    model_config = ConfigDict(extra="forbid")


# Library ---------------------------------------------------------------------------------------

class Chunk(Model):
    """One excerpt of a transcript, as stored by scripts/build_index.py."""

    model_config = ConfigDict(frozen=True)

    id: int
    creator_id: str
    creator_name: str
    video_id: str
    title: str
    url: str
    start_sec: float
    chapter: str | None
    text: str

    @computed_field  # type: ignore[prop-decorator]
    @property
    def link(self) -> str:
        """Opens the video at this excerpt."""
        return f"{self.url}&t={int(self.start_sec)}s"


# LLM outputs (design doc §3) ---------------------------------------------------------------------

class SearchPlan(Model):
    """Prep step: what to search for. Only data, used as query parameters, never as SQL."""

    search_phrase: str = Field(description="Short, self-contained phrase to search the transcripts for")
    doctors: list[CreatorId] = Field(description="Channels the user explicitly asks about; empty for all")


class DraftDoctor(Model):
    creator_id: CreatorId
    stance: Stance
    summary: str
    sources: list[str] = Field(description="Excerpt IDs (S#) from this channel only")
    quote: str = Field(description="Under 20 words copied word for word from one of those excerpts, or empty")


class DraftOverview(Model):
    """An overview as the model wrote it, before the checks in chat.py."""

    type: Literal["overview"]
    overview: str
    doctors: list[DraftDoctor]


class Message(Model):
    type: Literal["message"]
    text: str
    sources: list[str]


class FirstAnswer(Model):
    reply: DraftOverview  # the first question always gets an overview


class FollowUpAnswer(Model):
    reply: DraftOverview | Message


# API (design doc §4) -------------------------------------------------------------------------------

class Doctor(Model):
    creator_id: CreatorId
    stance: Stance
    summary: str
    sources: list[str]
    quote: str | None  # None when it wasn't found in a cited excerpt
    quote_source: str | None  # the S# the quote was found in


class Overview(Model):
    type: Literal["overview"]
    overview: str
    doctors: list[Doctor]


Answer = Overview | Message


class Turn(Model):
    """One finished question. The client keeps these and sends them back: the server has no state."""

    question: str
    chunk_ids: list[int] = Field(max_length=50)
    answer: Answer


# The UI enforces these too (character counter, "Start a new chat" after 2 follow-ups);
# here they just make anything else a 422.
Question = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=1000)]
MAX_FOLLOW_UPS = 2


class ChatRequest(Model):
    question: Question
    history: list[Turn] = Field(default_factory=list, max_length=MAX_FOLLOW_UPS)


class Stats(Model):
    """Computed in code from the cited sources, never by the model."""

    doctors: int
    of: int
    clips: int
    videos: int
    agreement: Agreement


class Hit(Model):
    sid: str
    distance: float  # cosine: 0 = same meaning
    chunk: Chunk


class Debug(Model):
    """For the "Why this answer?" panel and the log line. Filled in as the turn runs."""

    search_phrase: str = ""
    doctors: list[str] = []
    hits: list[Hit] = []
    llm_calls: list[dict] = []  # model, ms, tokens, cached tokens
    problems: list[str] = []  # what the checks dropped
    error: str | None = None  # just the kind, e.g. "RateLimitError (429)": details are only logged


class ChatResponse(Model):
    answer: Answer
    sources: dict[str, Chunk]  # the cited ones
    stats: Stats | None
    debug: Debug
    turn: Turn | None  # append to history and send back; None when the question didn't count


class Video(Model):
    id: str
    title: str
    url: str
    published_at: str | None
    duration_sec: int | None
    thumbnail_url: str | None


class Creator(Model):
    id: str
    name: str
    videos: list[Video]


class Health(Model):
    ok: bool
    creators: int


# Strict JSON schema for structured outputs -------------------------------------------------------

@cache
def strict_schema(model: type[BaseModel]) -> dict:
    """Pydantic's JSON schema in the subset strict mode accepts: $refs inlined, every field required,
    no extra fields, no titles or defaults, `const` as a one-value enum."""
    schema = model.model_json_schema()
    defs = schema.pop("$defs", {})

    def walk(node: Any) -> Any:
        if isinstance(node, list):
            return [walk(n) for n in node]
        if not isinstance(node, dict):
            return node
        if "$ref" in node:
            return walk(defs[node["$ref"].rsplit("/", 1)[-1]])
        out = {k: ({p: walk(s) for p, s in v.items()} if k == "properties" else walk(v))
               for k, v in node.items() if k not in ("title", "default", "discriminator")}
        if "const" in out:
            out["enum"] = [out.pop("const")]
        if "oneOf" in out:
            out["anyOf"] = out.pop("oneOf")
        if out.get("type") == "object":
            out.pop("description", None)  # class docstrings are notes for developers, not the model
            out["required"] = list(out.get("properties", {}))
            out["additionalProperties"] = False
        return out

    return walk(schema)
