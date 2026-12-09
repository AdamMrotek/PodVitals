"""PodVitals API, and the built React app when there is one (design doc §6).

    .venv/bin/uvicorn backend.app:app --reload      # GROQ_API_KEY from .env
"""

from __future__ import annotations

import json
import logging
from collections.abc import AsyncGenerator
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, Request
from fastapi.staticfiles import StaticFiles

from backend.chat import run_turn
from backend.models import ChatRequest, ChatResponse, Creator, Health
from backend.search import Library

FRONTEND = Path(__file__).resolve().parent.parent / "frontend" / "dist"

logging.basicConfig(level=logging.INFO, format="%(message)s")
log = logging.getLogger("podvitals")


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncGenerator[None]:
    app.state.lib = Library()  # opens the DB read-only and loads bge once
    yield


app = FastAPI(title="PodVitals", lifespan=lifespan)


def _lib(request: Request) -> Library:
    return request.app.state.lib


@app.get("/api/health")
def health(request: Request) -> Health:
    return Health(ok=True, creators=len(_lib(request).creators))


@app.get("/api/library")
def library(request: Request) -> list[Creator]:
    return _lib(request).catalog()


@app.post("/api/chat")
def chat(body: ChatRequest, request: Request) -> ChatResponse:
    # A sync route: FastAPI runs it in a worker thread, so slow LLM calls don't block the server.
    response = run_turn(_lib(request), body.question, body.history)
    # One JSON line per question (design doc §5): the debug info, with hits as [S#, chunk id, distance].
    debug = response.debug
    log.info(json.dumps({
        "question": body.question,
        "turn": len(body.history) + 1,
        "answered": response.turn is not None,
        **debug.model_dump(exclude={"hits"}),
        "hits": [[hit.sid, hit.chunk.id, hit.distance] for hit in debug.hits],
    }))
    return response


if FRONTEND.is_dir():
    app.mount("/", StaticFiles(directory=FRONTEND, html=True), name="frontend")
