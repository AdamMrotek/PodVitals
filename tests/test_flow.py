"""The whole turn with the real LLMs (prep and answer on Groq). Skipped unless `uv run pytest --llm`.

Each test asks one question and checks what the user would get: the doctor filter was applied, the
answer cites excerpts it was given, or the library says it doesn't cover the question. The models
vary between runs, so a failure is a signal to look at the output, not always a bug in the code.
"""

import time

import pytest

from backend import chat
from backend.models import ChatResponse, Message, Overview, Turn
from backend.search import Library

pytestmark = pytest.mark.llm

CREATINE_VIDEOS = {"lb6TfuOeeYE", "WftKkLzq-d8"}  # Gil Carvalho's and Physionic's creatine videos


@pytest.fixture(scope="module")
def lib():
    return Library()


def ask(lib: Library, question: str, history: list[Turn] | None = None) -> ChatResponse:
    r = chat.run_turn(lib, question, history or [])
    if r.debug.error and r.debug.error.startswith("RateLimitError"):
        time.sleep(60)  # Groq's free tier: 8,000 tokens a minute
        r = chat.run_turn(lib, question, history or [])
    assert r.debug.error is None, r.debug.error
    return r


def assert_cited(r: ChatResponse) -> None:
    """An overview where every doctor cites excerpts, and the model cited none that `verify()` had to
    drop (not in the chat, or from another doctor's channel)."""
    assert isinstance(r.answer, Overview) and r.answer.doctors
    assert all(d.sources for d in r.answer.doctors)
    assert r.sources
    assert not [p for p in r.debug.problems if "dropped sources" in p], r.debug.problems


def test_named_doctor_filters_the_search(lib):
    r = ask(lib, "What does Dr. Greger say about migraines?")
    assert r.debug.doctors == ["michael_greger"]
    assert {h.chunk.creator_id for h in r.debug.hits} == {"michael_greger"}
    assert_cited(r)
    assert isinstance(r.answer, Overview) and {d.creator_id for d in r.answer.doctors} == {"michael_greger"}


def test_answer_cites_the_expected_videos(lib):
    r = ask(lib, "Is creatine worth taking?")
    assert r.debug.doctors == []
    assert_cited(r)
    assert {c.video_id for c in r.sources.values()} & CREATINE_VIDEOS


def test_out_of_library_question_is_not_covered(lib):
    r = ask(lib, "How do I treat a broken leg?")
    assert r.answer == Message(type="message", text=chat.NOT_COVERED, sources=[])
    assert r.turn is None and len(r.debug.llm_calls) == 1  # prep only: the answer model is skipped


VISCERAL_FAT = "What are the best foods for losing visceral fat?"


def test_follow_up_about_the_answer_is_a_message(lib):
    first = ask(lib, VISCERAL_FAT)
    assert first.turn
    r = ask(lib, "a list of the mentioend food", [first.turn])
    assert isinstance(r.answer, Message) and r.answer.sources


def test_follow_up_on_a_new_topic_is_an_overview(lib):
    first = ask(lib, VISCERAL_FAT)
    assert first.turn
    assert_cited(ask(lib, "Do they agree on creatine?", [first.turn]))
