"""The library: data/podvitals.db (built by scripts/build_index.py) plus the bge model.

The connection is read-only three times over: the file is opened with mode=ro, the connection is
set to query_only, and an authorizer refuses every statement that isn't a plain SELECT.

Every query is a constant string. Values (some from the user or the LLM) go in as `?` parameters,
so they can never change the SQL itself. A `?` holds one value, so a list goes in as one JSON
array, which `json_each(?)` turns back into rows: `id IN (SELECT value FROM json_each(?))`.
"""

from __future__ import annotations

import json
import sqlite3
import threading
from pathlib import Path

import numpy as np
import sqlite_vec
from fastembed import TextEmbedding

from backend.models import CREATOR_IDS, Chunk, Creator, Video

DB_PATH = Path(__file__).resolve().parent.parent / "data" / "podvitals.db"

# What a read needs: SELECT itself, reading columns, and calling functions (vec_distance_cosine).
ALLOWED = {sqlite3.SQLITE_SELECT, sqlite3.SQLITE_READ, sqlite3.SQLITE_FUNCTION}


def _read_only(action: int, *_: object) -> int:
    return sqlite3.SQLITE_OK if action in ALLOWED else sqlite3.SQLITE_DENY


class Library:
    def __init__(self, db_path: Path = DB_PATH) -> None:
        self._db = sqlite3.connect(f"file:{db_path}?mode=ro", uri=True, check_same_thread=False)
        self._db.enable_load_extension(True)
        sqlite_vec.load(self._db)
        self._db.enable_load_extension(False)
        self._db.execute("PRAGMA query_only = ON")
        self._db.set_authorizer(_read_only)
        self._db.row_factory = sqlite3.Row  # columns by name
        self._lock = threading.Lock()  # one connection, shared by FastAPI's worker threads

        meta = {row["key"]: row["value"] for row in self._query("SELECT key, value FROM meta")}
        self._query_prefix = meta["query_prefix"]
        # The same model that embedded the chunks (build_index.py records it in `meta`).
        self._model = TextEmbedding(meta["embed_model"])
        creator_rows = self._query("SELECT id, name FROM creators ORDER BY rowid")
        self.creators = {row["id"]: row["name"] for row in creator_rows}
        if list(self.creators) != CREATOR_IDS:
            raise RuntimeError("config/creators.yaml and the index differ: re-run scripts/build_index.py")

    def _query(self, sql: str, params: list | tuple = ()) -> list[sqlite3.Row]:
        with self._lock:
            return self._db.execute(sql, params).fetchall()

    def catalog(self) -> list[Creator]:
        """Doctors and their videos, newest first, for the sidebar."""
        sql = ("SELECT id, title, url, published_at, duration_sec, thumbnail_url FROM videos "
               "WHERE creator_id = ? ORDER BY published_at DESC")
        creators = []
        for creator_id, name in self.creators.items():
            videos = [Video(**dict(row)) for row in self._query(sql, [creator_id])]
            creators.append(Creator(id=creator_id, name=name, videos=videos))
        return creators

    def chunks(self, ids: list[int]) -> dict[int, Chunk]:
        """The only query that reads chunks: by id, with their video and channel."""
        if not ids:
            return {}
        rows = self._query(
            "SELECT c.id, c.creator_id, cr.name AS creator_name, c.video_id, v.title, v.url, c.start_sec, "
            "       c.chapter, c.text "
            "FROM chunks c JOIN videos v ON v.id = c.video_id JOIN creators cr ON cr.id = c.creator_id "
            "WHERE c.id IN (SELECT value FROM json_each(?))",
            [json.dumps(ids)],
        )
        return {row["id"]: Chunk(**dict(row)) for row in rows}

    def search(self, phrase: str, creator_ids: list[str], exclude: list[int], k: int) -> list[tuple[Chunk, float]]:
        """The one fixed search: the k nearest chunks, optionally only these creators, minus `exclude`.
        -> [(chunk, cosine distance)], closest first (0 = same meaning)."""
        embedding = next(iter(self._model.embed([self._query_prefix + phrase])))
        embedding = (embedding / np.linalg.norm(embedding)).astype(np.float32)
        creators = creator_ids or CREATOR_IDS
        rows = self._query(
            "SELECT id, vec_distance_cosine(embedding, ?) AS distance FROM chunks "
            "WHERE creator_id IN (SELECT value FROM json_each(?)) "
            "  AND id NOT IN (SELECT value FROM json_each(?)) "
            "ORDER BY distance LIMIT ?",
            [embedding.tobytes(), json.dumps(creators), json.dumps(exclude), k],
        )
        chunks_by_id = self.chunks([row["id"] for row in rows])
        return [(chunks_by_id[row["id"]], row["distance"]) for row in rows]
