"""The API end to end against the real index and bge, with both LLM calls replaced by fakes."""

import json
import logging
import sqlite3

import httpx
import pytest
from fastapi.testclient import TestClient
from openai import RateLimitError

from backend import chat, llm
from backend.app import app
from backend.models import DraftDoctor, DraftOverview, SearchPlan
from backend.search import Library


@pytest.fixture(scope="module")
def client():
    with TestClient(app) as c:  # runs the lifespan: opens the DB and loads bge
        yield c


@pytest.fixture
def fake_llm(monkeypatch):
    calls: dict[str, list] = {"prep": [], "answer": []}

    def prep(question, earlier, creators):
        calls["prep"].append((question, earlier))
        return SearchPlan(search_phrase=question, doctors=[]), {"model": "fake-prep"}

    def answer(turns):
        calls["answer"].append(turns)
        sid, c = next(iter(turns[-1].sources.items()))
        quote = " ".join(c.text.split()[2:8])
        return DraftOverview(type="overview", overview=f"Yes [{sid}].", doctors=[
            DraftDoctor(creator_id=c.creator_id, stance="supports", summary="…", sources=[sid, "S99"], quote=quote),
        ]), {"model": "fake-answer"}

    monkeypatch.setattr(llm, "prep", prep)
    monkeypatch.setattr(llm, "answer", answer)
    return calls


def ask(client, question, history=()):
    r = client.post("/api/chat", json={"question": question, "history": list(history)})
    assert r.status_code == 200
    return r.json()


def test_library(client):
    lib = client.get("/api/library").json()
    assert len(lib) == 4 and all(len(c["videos"]) == 15 for c in lib)


def test_first_question(client, fake_llm):
    r = ask(client, "intermittent fasting")
    doctor = r["answer"]["doctors"][0]
    assert doctor["sources"] == ["S1"] and doctor["quote"] and doctor["quote_source"] == "S1"
    assert list(r["sources"]) == ["S1"] and "&t=" in r["sources"]["S1"]["link"] and r["sources"]["S1"]["text"]
    assert r["stats"] == {"doctors": 1, "of": 4, "clips": 1, "videos": 1, "agreement": "One doctor"}
    assert len(r["turn"]["chunk_ids"]) == chat.TOP_K_FIRST
    assert [h["sid"] for h in r["debug"]["hits"]][:2] == ["S1", "S2"]
    assert r["debug"]["problems"] == [f"{doctor['creator_id']}: dropped sources ['S99']"]
    assert [c["model"] for c in r["debug"]["llm_calls"]] == ["fake-prep", "fake-answer"]


def test_not_covered_skips_the_answer_model(client, fake_llm):
    r = ask(client, "how do I treat a broken leg")
    assert r["answer"]["text"] == chat.NOT_COVERED and r["turn"] is None
    assert fake_llm["answer"] == []


def test_follow_ups_continue_numbering_and_exclude_earlier_chunks(client, fake_llm):
    t1 = ask(client, "intermittent fasting")["turn"]
    r = ask(client, "and for women?", [t1])
    turns = fake_llm["answer"][-1]
    assert list(turns[0].sources) == ["S1", "S2", "S3", "S4", "S5"]
    assert [c.id for c in turns[0].sources.values()] == t1["chunk_ids"]
    assert turns[0].answer.model_dump() == t1["answer"]
    assert list(turns[1].sources) == ["S6", "S7", "S8"]
    assert not set(r["turn"]["chunk_ids"]) & set(t1["chunk_ids"])
    assert fake_llm["prep"][-1] == ("and for women?", ["intermittent fasting"])

    t2 = r["turn"]
    assert ask(client, "and for men?", [t1, t2])["turn"]  # the 2nd follow-up is the last


@pytest.mark.parametrize("body", [
    {"question": "   "},
    {"question": "x" * 1001},
    {"question": "a 3rd follow-up", "history": [{"question": "q", "chunk_ids": [], "answer": {
        "type": "message", "text": "", "sources": []}}] * 3},
])
def test_rejects_bad_input(client, fake_llm, body):
    assert client.post("/api/chat", json=body).status_code == 422
    assert fake_llm["prep"] == []


def test_stale_chat(client, fake_llm):
    stale = {"question": "q", "chunk_ids": [999999], "answer": {"type": "message", "text": "", "sources": []}}
    assert ask(client, "and?", [stale])["answer"]["text"] == chat.STALE_CHAT
    assert fake_llm["prep"] == []


def test_rejects_malformed_history(client, fake_llm):
    bad = {"question": "q", "chunk_ids": [1], "answer": {"type": "overview", "oops": True}}
    r = client.post("/api/chat", json={"question": "and?", "history": [bad]})
    assert r.status_code == 422


def test_llm_failure_is_a_friendly_message(client, monkeypatch, caplog):
    request = httpx.Request("POST", "https://api.groq.com/openai/v1/chat/completions")

    def fail(*args):
        raise RateLimitError("Rate limit reached in organization org_secret123",
                             response=httpx.Response(429, request=request), body=None)

    monkeypatch.setattr(llm, "prep", fail)
    r = ask(client, "intermittent fasting")
    assert r["answer"]["text"] == chat.RATE_LIMITED and r["turn"] is None
    assert r["debug"]["error"] == "RateLimitError (429)"  # the browser only gets the kind of error
    assert "org_secret123" not in json.dumps(r)
    assert "org_secret123" in caplog.text  # the details are in the server log


def test_unexpected_error_still_replies_and_logs(client, fake_llm, monkeypatch, caplog):
    def broken_search(*args, **kwargs):
        raise sqlite3.OperationalError("disk I/O error at /secret/path")

    monkeypatch.setattr(Library, "search", broken_search)
    caplog.set_level(logging.INFO, logger="podvitals")
    r = ask(client, "intermittent fasting")
    assert r["answer"]["text"] == chat.FAILED and r["turn"] is None
    assert r["debug"]["error"] == "OperationalError"
    assert r["debug"]["search_phrase"] == "intermittent fasting"  # what ran before the error is kept
    assert "/secret/path" not in json.dumps(r)
    assert "/secret/path" in caplog.text  # the traceback is in the server log
    log_lines = [json.loads(rec.message) for rec in caplog.records if rec.levelno == logging.INFO]
    assert log_lines[-1]["answered"] is False and log_lines[-1]["error"] == "OperationalError"
