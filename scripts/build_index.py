"""Build data/podvitals.db from config/creators.yaml and data/seed/ (design doc §2).

Always a full rebuild: clean -> chunk -> embed -> write a fresh SQLite file.

    .venv/bin/python scripts/build_index.py                      # build the index
    .venv/bin/python scripts/build_index.py --query "creatine and kidneys" [--creator gil_carvalho]
"""

from __future__ import annotations

import argparse
import json
import os
import re
import sqlite3
import statistics
from dataclasses import dataclass
from datetime import UTC, datetime
from itertools import pairwise
from pathlib import Path

import numpy as np
import sqlite_vec
import yaml
from fastembed import TextEmbedding

ROOT = Path(__file__).resolve().parent.parent
CREATORS_FILE = ROOT / "config" / "creators.yaml"
SEED_DIR = ROOT / "data" / "seed"
DB_PATH = ROOT / "data" / "podvitals.db"

# The same model must embed the chunks and the questions (see the `meta` table).
EMBED_MODEL = "BAAI/bge-small-en-v1.5"
QUERY_PREFIX = "Represent this sentence for searching relevant passages: "  # bge: questions only

TARGET_WORDS = 260  # close a chunk once it has this many words (~1.5-2 min of speech)
MAX_WORDS = 320  # ...but keep going if only a small tail of the chapter is left, up to this
# (bge reads at most 512 tokens: ~320 words + the header; anything longer is silently cut off)
OVERLAP_SEC = 30  # the next chunk starts this far before the previous one ended
MIN_SECTION_WORDS = 80  # a chapter shorter than this is merged into its neighbour
MAX_SENTENCE_WORDS = 50  # split run-on caption "sentences" so chunks stay near the target

SOUND_TAG = re.compile(r"\[[a-z][^\]]*\]")  # [music], [laughter]; speaker tags like [Chris] are capitalized
SPEAKER_TAG = re.compile(r"\[([A-Z][^\]]*)\]")
SENTENCE_END = re.compile(r"[.?!][\"'”)]*$")
NOT_AN_END = re.compile(r"^([A-Z]|Dr|Mr|Mrs|Ms|Prof|St|vs|etc|e\.g|i\.e)\.$")  # "H. pylori", "Dr. Smith"
URL = re.compile(r"https?://|www\.|\.(com|org|ly)/")
PLUG = re.compile(r"subscribe|join|patreon|sponsor|discount|code|course|consult|newsletter|email|follow",
                  re.IGNORECASE)


@dataclass
class Sentence:
    start: float  # seconds
    end: float
    words: list[str]


@dataclass
class Chunk:
    video_id: str
    creator_id: str
    idx: int
    start_sec: float
    end_sec: float
    chapter: str | None
    speakers: list[str]
    text: str
    embed_text: str


# 1. Load ---------------------------------------------------------------------------------------

def load_creators() -> list[dict]:
    return yaml.safe_load(CREATORS_FILE.read_text())["creators"]


def load_videos(creator_ids: list[str]) -> list[dict]:
    videos = []
    for cid in creator_ids:
        for path in sorted((SEED_DIR / cid).glob("*.json")):
            if path.name.startswith("_"):  # _index.json
                continue
            video = json.loads(path.read_text())
            if video["creator_id"] != cid:
                raise ValueError(f"{path}: creator_id {video['creator_id']!r} but file is in {cid}/")
            if not video.get("snippets"):
                print(f"  skip {video['video_id']}: no transcript")
                continue
            videos.append(video)
    return videos


# 2. Clean --------------------------------------------------------------------------------------

def clean(text: str) -> str:
    text = SOUND_TAG.sub(" ", text.replace("\n", " "))
    return re.sub(r"\s+", " ", text).strip()


def sentences(video: dict) -> list[Sentence]:
    """Timestamped words -> sentences. Word times are spread evenly across their caption line."""
    snippets = video["snippets"]
    timed: list[tuple[str, float]] = []
    for i, s in enumerate(snippets):
        words = clean(s["text"]).split()
        nxt = snippets[i + 1]["start"] if i + 1 < len(snippets) else s["start"] + s["duration"]
        span = max(nxt - s["start"], 0)
        timed += [(w, s["start"] + span * j / len(words)) for j, w in enumerate(words)]
    video_end = float(video["duration_sec"])

    out: list[Sentence] = []
    cur: list[tuple[str, float]] = []

    def close(next_time: float) -> None:
        if cur:
            out.append(Sentence(cur[0][1], next_time, [w for w, _ in cur]))
            cur.clear()

    for w, t in timed:
        if w == ">>" or SPEAKER_TAG.match(w):  # a new speaker starts a new sentence
            close(t)
        cur.append((w, t))
        if (SENTENCE_END.search(w) and not NOT_AN_END.match(w)) or len(cur) >= MAX_SENTENCE_WORDS:
            close(t + 0.3)
    close(video_end)
    for a, b in pairwise(out):  # a sentence ends where the next one starts
        a.end = b.start
    return out


# 3. Chunk --------------------------------------------------------------------------------------

def sections(video: dict, sents: list[Sentence]) -> list[tuple[str | None, list[Sentence]]]:
    """Group sentences by chapter (by start time); merge chapters too short to stand alone."""
    chapters = video.get("chapters") or []
    if not chapters:
        return [(None, sents)]
    groups: list[tuple[str | None, list[Sentence]]] = [(c["title"], []) for c in chapters]
    for s in sents:
        i = max((i for i, c in enumerate(chapters) if c["start_sec"] <= s.start), default=0)
        groups[i][1].append(s)
    groups = [g for g in groups if g[1]]

    merged: list[tuple[str | None, list[Sentence]]] = []
    carry: list[Sentence] = []
    for title, ss in groups:
        ss = carry + ss
        if sum(len(s.words) for s in ss) < MIN_SECTION_WORDS:
            carry = ss  # too short: prepend to the next chapter
            continue
        merged.append((title, ss))
        carry = []
    if carry:  # short last chapter: append to the previous one
        if merged:
            merged[-1] = (merged[-1][0], merged[-1][1] + carry)
        else:
            merged.append((groups[-1][0], carry))
    return merged


def chunk_section(sents: list[Sentence]) -> list[list[Sentence]]:
    """~TARGET_WORDS per chunk, cut on sentence ends, each chunk overlapping the last by ~OVERLAP_SEC."""
    total = sum(len(s.words) for s in sents)
    chunks, i, done_words = [], 0, 0
    while i < len(sents):
        j, words = i, 0
        while j < len(sents):
            words += len(sents[j].words)
            j += 1
            left = total - done_words - words
            if words >= TARGET_WORDS and not (left < TARGET_WORDS / 4 and words + left <= MAX_WORDS):
                break
        chunks.append(sents[i:j])
        if j >= len(sents):
            break
        # next chunk: first sentence starting within OVERLAP_SEC of this chunk's end (always moves on)
        end = sents[j - 1].end
        k = next(k for k in range(i + 1, j + 1) if k == j or sents[k].start >= end - OVERLAP_SEC)
        done_words += sum(len(s.words) for s in sents[i:k])
        i = k
    return chunks


def header_line(description: str) -> str | None:
    """The first line of the description that reads like a summary (no links, plugs or headings)."""
    for line in [l.strip() for l in description.splitlines() if l.strip()][:5]:
        if URL.search(line) or PLUG.search(line) or line.startswith(("*", "#")) or len(line.split()) < 4:
            continue
        return line[:200]
    return None


def chunk_video(video: dict) -> list[Chunk]:
    desc = header_line(video.get("description") or "")
    out: list[Chunk] = []
    for chapter, sents in sections(video, sentences(video)):
        for group in chunk_section(sents):
            text = " ".join(w for s in group for w in s.words)
            header = "\n".join(x for x in [
                f"Video: {video['title']}",
                f"Chapter: {chapter}" if chapter else None,
                f"About: {desc}" if desc else None,
            ] if x)
            out.append(Chunk(
                video_id=video["video_id"], creator_id=video["creator_id"], idx=len(out),
                start_sec=round(group[0].start, 1), end_sec=round(group[-1].end, 1), chapter=chapter,
                speakers=sorted(set(SPEAKER_TAG.findall(text))), text=text,
                embed_text=f"{header}\n\n{text}",  # the creator is a column, never in the embedded text
            ))
    return out


# 4-5. Embed ------------------------------------------------------------------------------------

def embed(model: TextEmbedding, texts: list[str]) -> np.ndarray:
    vecs = np.array(list(model.embed(texts, batch_size=32)), dtype=np.float32)
    return vecs / np.linalg.norm(vecs, axis=1, keepdims=True)


# 6. Write --------------------------------------------------------------------------------------

SCHEMA = """
CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE creators (id TEXT PRIMARY KEY, name TEXT NOT NULL, channel_handle TEXT, tags TEXT);
CREATE TABLE videos (
    id TEXT PRIMARY KEY, creator_id TEXT NOT NULL REFERENCES creators(id), title TEXT NOT NULL,
    url TEXT NOT NULL, published_at TEXT, duration_sec INTEGER, description TEXT, thumbnail_url TEXT,
    chapters TEXT, study_links TEXT, auto_captions INTEGER
);
CREATE TABLE chunks (
    id INTEGER PRIMARY KEY, video_id TEXT NOT NULL REFERENCES videos(id),
    creator_id TEXT NOT NULL REFERENCES creators(id), idx INTEGER NOT NULL,
    start_sec REAL NOT NULL, end_sec REAL NOT NULL, chapter TEXT, speakers TEXT,
    text TEXT NOT NULL, embed_text TEXT NOT NULL, embedding BLOB NOT NULL  -- float32, unit length
);
CREATE INDEX chunks_creator ON chunks(creator_id);
"""


def write_db(creators: list[dict], videos: list[dict], chunks: list[Chunk], vecs: np.ndarray) -> None:
    tmp = DB_PATH.with_suffix(".db.tmp")
    tmp.unlink(missing_ok=True)
    db = sqlite3.connect(tmp)
    db.executescript(SCHEMA)
    db.executemany("INSERT INTO meta VALUES (?, ?)", [
        ("embed_model", EMBED_MODEL),
        ("embed_dim", str(vecs.shape[1])),
        ("query_prefix", QUERY_PREFIX),
        ("built_at", datetime.now(UTC).isoformat(timespec="seconds")),
    ])
    db.executemany("INSERT INTO creators VALUES (?, ?, ?, ?)", [
        (c["id"], c["name"], c.get("channel_handle"), json.dumps(c.get("tags", []))) for c in creators
    ])
    db.executemany("INSERT INTO videos VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)", [
        (v["video_id"], v["creator_id"], v["title"], v["url"], v.get("published_at"), v.get("duration_sec"),
         v.get("description"), v.get("thumbnail_url"), json.dumps(v.get("chapters") or []),
         json.dumps(v.get("study_links") or []), int(bool((v.get("transcript") or {}).get("is_generated"))))
        for v in videos
    ])
    db.executemany(
        "INSERT INTO chunks (video_id, creator_id, idx, start_sec, end_sec, chapter, speakers, text, "
        "embed_text, embedding) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        [(c.video_id, c.creator_id, c.idx, c.start_sec, c.end_sec, c.chapter, json.dumps(c.speakers),
          c.text, c.embed_text, v.tobytes()) for c, v in zip(chunks, vecs, strict=True)],
    )
    db.commit()
    db.close()
    os.replace(tmp, DB_PATH)  # swap in only a complete file


# 7. Check --------------------------------------------------------------------------------------

def search(query: str, creator_ids: list[str] | None, k: int = 5) -> None:
    db = sqlite3.connect(DB_PATH)
    db.enable_load_extension(True)
    sqlite_vec.load(db)
    model_name = db.execute("SELECT value FROM meta WHERE key = 'embed_model'").fetchone()[0]
    qvec = embed(TextEmbedding(model_name), [QUERY_PREFIX + query])[0]
    where = f"WHERE c.creator_id IN ({','.join('?' * len(creator_ids))})" if creator_ids else ""
    rows = db.execute(
        f"""SELECT vec_distance_cosine(c.embedding, ?) AS d, c.creator_id, c.start_sec, c.chapter,
                   v.title, c.text
            FROM chunks c JOIN videos v ON v.id = c.video_id {where}
            ORDER BY d LIMIT ?""",
        [qvec.tobytes(), *(creator_ids or []), k],
    ).fetchall()
    for d, cid, start, chapter, title, text in rows:
        print(f"{d:.3f}  {cid:<15} {int(start) // 60:>3}:{int(start) % 60:02d}  {title[:60]}")
        print(f"       [{chapter or '-'}] {text[:160]}…\n")


def build() -> None:
    creators = load_creators()
    videos = load_videos([c["id"] for c in creators])
    chunks = [c for v in videos for c in chunk_video(v)]
    print(f"{len(videos)} videos -> {len(chunks)} chunks; embedding with {EMBED_MODEL}…")
    vecs = embed(TextEmbedding(EMBED_MODEL), [c.embed_text for c in chunks])
    write_db(creators, videos, chunks, vecs)

    words = [len(c.text.split()) for c in chunks]
    secs = [c.end_sec - c.start_sec for c in chunks]
    print(f"wrote {DB_PATH.relative_to(ROOT)}")
    print(f"  words per chunk:   median {statistics.median(words):.0f}, min {min(words)}, max {max(words)}")
    print(f"  seconds per chunk: median {statistics.median(secs):.0f}, min {min(secs):.0f}, max {max(secs):.0f}")
    for c in creators:
        n_v = sum(v["creator_id"] == c["id"] for v in videos)
        n_c = sum(ch.creator_id == c["id"] for ch in chunks)
        print(f"  {c['id']:<16} {n_v:>3} videos {n_c:>5} chunks")


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--query", help="search the built index instead of building it")
    p.add_argument("--creator", action="append", help="with --query: only this creator (repeatable)")
    args = p.parse_args()
    if args.query:
        search(args.query, args.creator)
    else:
        build()
