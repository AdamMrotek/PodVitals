"""Fetch the seed library for the creators in config/creators.yaml.

This is the only code that talks to YouTube. Run it on a personal machine (YouTube
blocks server IPs); the app itself only reads what this script saves.

    python fetcher/fetch_seed.py                      # all creators
    python fetcher/fetch_seed.py --creator physionic
    python fetcher/fetch_seed.py --limit 30           # go further back
    python fetcher/fetch_seed.py --force              # re-fetch everything

How it works, per creator:
  1. List the channel's uploads, newest first, with yt-dlp (Videos tab: no Shorts or
     live streams). Skip anything under 3 minutes or already known to be unusable.
  2. Fetch the English transcript with youtube-transcript-api (manual captions
     preferred over auto-generated).
  3. Fetch the video's metadata with yt-dlp: publish date, description, links in the
     description (study links flagged), chapters, tags, thumbnail.
  4. Save one JSON file per video to data/seed/<creator_id>/<video_id>.json.

Saved videos are not fetched again. A file from an older schema (or whose metadata
fetch failed) only gets its metadata filled in; the transcript is kept. Each creator
folder also gets an _index.json of saved and skipped videos. Safe to interrupt.
"""

from __future__ import annotations

import argparse
import json
import os
import random
import re
import sys
import time
from dataclasses import dataclass, field
from datetime import UTC, datetime
from pathlib import Path
from typing import Any
from urllib.parse import urlparse

import yaml
import yt_dlp
from youtube_transcript_api import YouTubeTranscriptApi
from youtube_transcript_api._errors import (
    AgeRestricted,
    CouldNotRetrieveTranscript,
    NoTranscriptFound,
    RequestBlocked,
    TranscriptsDisabled,
    VideoUnavailable,
    VideoUnplayable,
)

ROOT = Path(__file__).resolve().parent.parent
DEFAULT_CONFIG = ROOT / "config" / "creators.yaml"
DEFAULT_OUT = ROOT / "data" / "seed"

SCHEMA_VERSION = 2  # v2 added metadata (description, links, chapters, exact date…)
ENGLISH_CODES = ["en", "en-US", "en-GB"]
MIN_DURATION_SEC = 180  # anything shorter is a trailer or an appeal, not useful for Q&A
# Pause between YouTube requests. 0.5–1 s got a home IP blocked after ~18 videos.
DEFAULT_SLEEP_SEC = (2.0, 5.0)

WATCH_URL = "https://www.youtube.com/watch?v={video_id}"
BY_ID_URL = "https://www.youtube.com/channel/{channel_id}/videos"
BY_HANDLE_URL = "https://www.youtube.com/@{handle}/videos"

URL_RE = re.compile(r"https?://[^\s<>\"')\]]+")
# Domains whose links are almost always papers. Used to flag study_links.
STUDY_DOMAINS = (
    "pubmed.ncbi.nlm.nih.gov", "ncbi.nlm.nih.gov", "doi.org", "sciencedirect.com",
    "springer.com", "nature.com", "jamanetwork.com", "nejm.org", "thelancet.com",
    "bmj.com", "academic.oup.com", "onlinelibrary.wiley.com", "cell.com",
    "frontiersin.org", "mdpi.com", "ahajournals.org", "biorxiv.org", "medrxiv.org",
    "plos.org", "tandfonline.com", "karger.com", "journals.lww.com", "europepmc.org",
    "cochranelibrary.com", "clinicaltrials.gov", "acpjournals.org", "diabetesjournals.org",
)
# yt-dlp error text that means YouTube is rate-limiting us rather than a broken video.
YTDLP_BLOCK_HINTS = ("Sign in to confirm you", "HTTP Error 429", "Too Many Requests")

# Reasons a video is skipped for good (recorded in _index.json, not retried without --force).
PERMANENT_SKIPS: dict[type[Exception], str] = {
    TranscriptsDisabled: "transcripts_disabled",
    NoTranscriptFound: "no_english_transcript",
    VideoUnavailable: "video_unavailable",
    AgeRestricted: "age_restricted",
    VideoUnplayable: "video_unplayable",
}


class Blocked(Exception):
    """YouTube is blocking or throttling us: stop (or wait and retry)."""


@dataclass(frozen=True)
class Creator:
    id: str
    name: str
    channel_handle: str
    channel_id: str | None = None
    tags: tuple[str, ...] = ()


@dataclass(frozen=True)
class Upload:
    video_id: str
    title: str
    duration_sec: int | None


@dataclass
class RunStats:
    saved: int = 0
    enriched: int = 0
    already_saved: int = 0
    skipped: dict[str, int] = field(default_factory=dict)

    def skip(self, reason: str) -> None:
        self.skipped[reason] = self.skipped.get(reason, 0) + 1

    def add(self, other: RunStats) -> None:
        self.saved += other.saved
        self.enriched += other.enriched
        self.already_saved += other.already_saved
        for reason, n in other.skipped.items():
            self.skipped[reason] = self.skipped.get(reason, 0) + n


# --------------------------------------------------------------------------- config


def load_creators(path: Path) -> list[Creator]:
    data = yaml.safe_load(path.read_text(encoding="utf-8")) or {}
    creators = [
        Creator(
            id=raw["id"],
            name=raw["name"],
            channel_handle=raw["channel_handle"].lstrip("@"),
            channel_id=raw.get("channel_id"),
            tags=tuple(raw.get("tags") or ()),
        )
        for raw in data.get("creators") or []
    ]
    ids = [c.id for c in creators]
    if len(ids) != len(set(ids)):
        raise SystemExit(f"Duplicate creator ids in {path}: {ids}")
    return creators


# --------------------------------------------------------------------------- YouTube


def _ytdlp(url: str, **opts: Any) -> dict[str, Any]:
    """yt-dlp extract_info without downloading; raises Blocked on rate limiting."""
    # no_warnings: yt-dlp warns that it has no JS runtime; that only affects
    # downloading media formats, which we never do.
    params = {"quiet": True, "no_warnings": True, "skip_download": True, **opts}
    try:
        with yt_dlp.YoutubeDL(params) as ydl:  # type: ignore[arg-type]
            info = ydl.extract_info(url, download=False)
    except yt_dlp.utils.DownloadError as exc:
        if any(hint in str(exc) for hint in YTDLP_BLOCK_HINTS):
            raise Blocked(f"yt-dlp: {exc}") from exc
        raise
    return dict(info or {})


def list_uploads(creator: Creator, max_items: int) -> tuple[str, list[Upload]]:
    """(channel_id, regular uploads newest first). Videos tab: no Shorts or live streams."""
    url = (BY_ID_URL.format(channel_id=creator.channel_id) if creator.channel_id
           else BY_HANDLE_URL.format(handle=creator.channel_handle))
    info = _ytdlp(url, extract_flat="in_playlist", playlistend=max_items)
    uploads = [
        Upload(
            video_id=entry["id"],
            title=entry.get("title") or "",
            duration_sec=int(entry["duration"]) if entry.get("duration") else None,
        )
        for entry in info.get("entries") or []
        if entry and entry.get("live_status") not in ("is_live", "is_upcoming")
    ]
    return str(info.get("channel_id") or creator.channel_id or ""), uploads


def fetch_metadata(video_id: str) -> dict[str, Any]:
    """Video metadata from yt-dlp, shaped for our JSON."""
    info = _ytdlp(WATCH_URL.format(video_id=video_id))
    description = info.get("description") or ""
    links = extract_links(description)
    timestamp = info.get("timestamp")
    return {
        "title": info.get("title") or "",
        "published_at": (datetime.fromtimestamp(timestamp, UTC).isoformat()
                         if timestamp else None),
        "duration_sec": info.get("duration"),
        "channel": {
            "name": info.get("channel"),
            "id": info.get("channel_id"),
            "handle": info.get("uploader_id"),
            "url": info.get("channel_url"),
        },
        "description": description,
        "links": links,
        "study_links": [u for u in links if is_study_link(u)],
        "chapters": [
            {"start_sec": int(c["start_time"]), "end_sec": int(c["end_time"]),
             "title": c.get("title") or ""}
            for c in info.get("chapters") or []
        ],
        "tags": info.get("tags") or [],
        "thumbnail_url": info.get("thumbnail"),
        "metadata_fetched_at": now_iso(),
    }


def extract_links(text: str) -> list[str]:
    """URLs in a description, in order, without duplicates or trailing punctuation."""
    seen: dict[str, None] = {}
    for match in URL_RE.finditer(text):
        seen.setdefault(match.group(0).rstrip(".,;:!?"), None)
    return list(seen)


def is_study_link(url: str) -> bool:
    host = (urlparse(url).hostname or "").removeprefix("www.")
    return any(host == d or host.endswith("." + d) for d in STUDY_DOMAINS)


def fetch_transcript(api: YouTubeTranscriptApi, video_id: str) -> dict[str, Any]:
    """English transcript as {language_code, is_generated, fetched_at, snippets}."""
    try:
        transcript = api.list(video_id).find_transcript(ENGLISH_CODES)
        fetched = transcript.fetch()
    except RequestBlocked as exc:  # includes IpBlocked
        # Line 0 is a generic "Could not retrieve…"; line 1 says why.
        lines = [line.strip() for line in str(exc).splitlines() if line.strip()]
        raise Blocked(f"{type(exc).__name__}: {lines[1] if len(lines) > 1 else lines[0]}") from exc
    return {
        "language_code": transcript.language_code,
        "is_generated": transcript.is_generated,
        "fetched_at": now_iso(),
        "snippets": [
            {"start": round(s.start, 2), "duration": round(s.duration, 2), "text": s.text}
            for s in fetched
            if s.text.strip()
        ],
    }


# --------------------------------------------------------------------------- storage


def build_record(creator_id: str, video_id: str, transcript: dict[str, Any],
                 metadata: dict[str, Any] | None, fallback_title: str) -> dict[str, Any]:
    """The saved JSON. Without metadata it is written as schema 1, to be filled in later."""
    snippets = transcript.pop("snippets")
    caption_end = round(snippets[-1]["start"] + snippets[-1]["duration"]) if snippets else 0
    meta = metadata or {"title": fallback_title, "published_at": None,
                        "duration_sec": caption_end}
    return {
        "schema_version": SCHEMA_VERSION if metadata else 1,
        "video_id": video_id,
        "creator_id": creator_id,
        "url": WATCH_URL.format(video_id=video_id),
        **meta,
        "duration_sec": meta.get("duration_sec") or caption_end,
        "transcript": transcript,
        "snippets": snippets,  # last: by far the biggest field
    }


def add_metadata(record: dict[str, Any], metadata: dict[str, Any]) -> dict[str, Any]:
    """Upgrade an older record: new metadata, same transcript, snippets kept last."""
    transcript = dict(record.get("transcript") or {})
    if "fetched_at" in record:  # schema 1 kept it at the top level
        transcript.setdefault("fetched_at", record["fetched_at"])
    return {
        "schema_version": SCHEMA_VERSION,
        "video_id": record["video_id"],
        "creator_id": record["creator_id"],
        "url": WATCH_URL.format(video_id=record["video_id"]),
        **metadata,
        "duration_sec": metadata.get("duration_sec") or record.get("duration_sec"),
        "transcript": transcript,
        "snippets": record["snippets"],
    }


def load_json(path: Path) -> Any:
    return json.loads(path.read_text(encoding="utf-8"))


def write_json(path: Path, data: Any) -> None:
    """Write atomically, so an interrupted run never leaves a half-written file."""
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(path.suffix + ".tmp")
    tmp.write_text(json.dumps(data, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    os.replace(tmp, path)


def now_iso() -> str:
    return datetime.now(UTC).isoformat(timespec="seconds")


# --------------------------------------------------------------------------- main loop


def fetch_creator(
    creator: Creator,
    *,
    api: YouTubeTranscriptApi,
    out_dir: Path,
    limit: int,
    force: bool,
    sleep: tuple[float, float] = DEFAULT_SLEEP_SEC,
    block_retries: int = 0,
    block_wait_min: float = 15,
) -> RunStats:
    stats = RunStats()
    creator_dir = out_dir / creator.id
    index_path = creator_dir / "_index.json"
    index: dict[str, Any] = (load_json(index_path) if index_path.exists()
                             else {"saved": {}, "skipped": {}})

    def save_index() -> None:
        index.update(creator_id=creator.id, channel_id=channel_id, updated_at=now_iso())
        write_json(index_path, index)

    def call(fn: Any, *args: Any) -> Any:
        """Pause, then call fn; if YouTube blocks us, optionally wait and retry."""
        for attempt in range(1, block_retries + 2):
            time.sleep(random.uniform(*sleep))
            try:
                return fn(*args)
            except Blocked as exc:
                if attempt > block_retries:
                    raise
                print(f"  ! {exc}\n    waiting {block_wait_min:g} min, "
                      f"then retrying (retry {attempt}/{block_retries})", flush=True)
                time.sleep(block_wait_min * 60)
        raise AssertionError("unreachable")

    def metadata_or_none(vid: str, label: str) -> dict[str, Any] | None:
        try:
            result: dict[str, Any] = call(fetch_metadata, vid)
            return result
        except yt_dlp.utils.DownloadError as exc:
            print(f"  ! metadata failed for {label} ({exc}); will retry next run")
            return None

    # Ask for extra: some uploads will be too short or already known to be unusable.
    channel_id, uploads = list_uploads(creator, max_items=limit * 2 + 10)
    if not creator.channel_id:
        print(f"  channel id: {channel_id} (add it to the config to skip the handle lookup)")
    print(f"  uploads: listed {len(uploads)}")

    candidates = []
    for up in uploads:
        if up.duration_sec is not None and up.duration_sec < MIN_DURATION_SEC:
            stats.skip("too_short")
            index["skipped"][up.video_id] = {"title": up.title, "reason": "too_short"}
        elif up.video_id in index["skipped"] and not force:
            stats.skip(index["skipped"][up.video_id]["reason"])
        else:
            candidates.append(up)
    save_index()

    for up in candidates[:limit]:
        vid, path = up.video_id, creator_dir / f"{up.video_id}.json"
        label = f"{vid}  {up.title[:60]}"

        if path.exists() and not force:
            record = load_json(path)
            if record.get("schema_version", 1) >= SCHEMA_VERSION:
                stats.already_saved += 1
                continue
            # Transcript already saved: only fill in the metadata.
            metadata = metadata_or_none(vid, label)
            if metadata:
                write_json(path, add_metadata(record, metadata))
                index["saved"][vid] = {"title": metadata["title"],
                                       "published_at": metadata["published_at"]}
                save_index()
                stats.enriched += 1
                print(f"  ~ metadata {label}  ({len(metadata['study_links'])} study links, "
                      f"{len(metadata['chapters'])} chapters)", flush=True)
            continue

        try:
            transcript = call(fetch_transcript, api, vid)
        except tuple(PERMANENT_SKIPS) as exc:
            reason = next(r for cls, r in PERMANENT_SKIPS.items() if isinstance(exc, cls))
            print(f"  - skip  {label}  ({reason})")
            stats.skip(reason)
            index["skipped"][vid] = {"title": up.title, "reason": reason}
            save_index()
            continue
        except CouldNotRetrieveTranscript as exc:
            # Possibly temporary: report, but don't record, so the next run retries it.
            print(f"  ! error {label}  ({type(exc).__name__}; will retry next run)")
            stats.skip("error_retry_later")
            continue

        metadata = metadata_or_none(vid, label)
        record = build_record(creator.id, vid, transcript, metadata, up.title)
        if record["duration_sec"] < MIN_DURATION_SEC:
            print(f"  - skip  {label}  (too short: {record['duration_sec']}s)")
            stats.skip("too_short")
            index["skipped"][vid] = {"title": up.title, "reason": "too_short"}
            save_index()
            continue

        write_json(path, record)
        index["saved"][vid] = {"title": record["title"], "published_at": record["published_at"]}
        index["skipped"].pop(vid, None)
        save_index()
        stats.saved += 1
        words = sum(len(s["text"].split()) for s in record["snippets"])
        print(f"  + saved {label}  ({record['duration_sec'] // 60} min, {words} words)",
              flush=True)

    return stats


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(description=(__doc__ or "").split("\n\n")[0])
    parser.add_argument("--config", type=Path, default=DEFAULT_CONFIG)
    parser.add_argument("--out", type=Path, default=DEFAULT_OUT)
    parser.add_argument("--creator", action="append", metavar="ID",
                        help="only this creator id (repeatable); default: all")
    parser.add_argument("--limit", type=int, default=15,
                        help="max videos per creator, newest first (default: 15)")
    parser.add_argument("--sleep", type=float, nargs=2, default=DEFAULT_SLEEP_SEC,
                        metavar=("MIN", "MAX"),
                        help="random pause before each YouTube request, in seconds "
                             "(default: 2 5)")
    parser.add_argument("--retry-blocked", type=int, default=0, metavar="N",
                        help="if YouTube blocks us, wait and retry up to N times "
                             "instead of stopping (default: 0, stop)")
    parser.add_argument("--retry-wait", type=float, default=15, metavar="MIN",
                        help="minutes to wait before each --retry-blocked retry (default: 15)")
    parser.add_argument("--force", action="store_true",
                        help="re-fetch videos that are already saved or were skipped")
    return parser.parse_args(argv)


def main(argv: list[str] | None = None) -> int:
    args = parse_args(argv)
    creators = load_creators(args.config)
    if args.creator:
        unknown = set(args.creator) - {c.id for c in creators}
        if unknown:
            print(f"Unknown creator id(s): {', '.join(sorted(unknown))}", file=sys.stderr)
            return 1
        creators = [c for c in creators if c.id in args.creator]

    api = YouTubeTranscriptApi()
    totals = RunStats()
    for creator in creators:
        print(f"\n{creator.name} (@{creator.channel_handle})")
        try:
            stats = fetch_creator(creator, api=api, out_dir=args.out, limit=args.limit,
                                  force=args.force, sleep=(args.sleep[0], args.sleep[1]),
                                  block_retries=args.retry_blocked,
                                  block_wait_min=args.retry_wait)
        except Blocked as exc:
            print(f"\nYouTube is blocking requests ({exc})\n"
                  "Stopping. Wait a while (or switch network) and re-run; "
                  "videos already saved are kept.", file=sys.stderr)
            return 2
        except yt_dlp.utils.DownloadError as exc:
            print(f"  ! could not list the channel's uploads: {exc}", file=sys.stderr)
            continue
        print(f"  done: {stats.saved} new, {stats.enriched} metadata added, "
              f"{stats.already_saved} up to date, skipped {stats.skipped or 'none'}")
        totals.add(stats)

    print(f"\nTotal: {totals.saved} new, {totals.enriched} metadata added, "
          f"{totals.already_saved} up to date, skipped {totals.skipped or 'none'}. "
          f"Output: {args.out}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
