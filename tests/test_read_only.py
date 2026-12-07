"""Nothing the app runs, and nothing the LLM returns, can change the library."""

import hashlib
import sqlite3

import pytest

from backend.search import DB_PATH, Library


@pytest.fixture(scope="module")
def lib():
    return Library()


@pytest.mark.parametrize("sql", [
    "DELETE FROM chunks",
    "UPDATE creators SET name = 'x'",
    "INSERT INTO meta VALUES ('k', 'v')",
    "DROP TABLE videos",
    "CREATE TABLE t (x)",
    "ATTACH DATABASE ':memory:' AS other",
    "PRAGMA query_only = OFF",
])
def test_connection_refuses_anything_but_select(lib, sql):
    with pytest.raises(sqlite3.DatabaseError):
        lib._query(sql)


def test_llm_output_is_only_ever_a_parameter(lib):
    before = hashlib.sha256(DB_PATH.read_bytes()).hexdigest()
    phrase = "x'); DROP TABLE chunks; --"
    assert len(lib.search(phrase, [], [], 3)) == 3  # just text to embed
    assert lib.search("protein", ["x') OR 1=1 --"], [], 3) == []  # an unknown id matches nothing
    assert hashlib.sha256(DB_PATH.read_bytes()).hexdigest() == before
