# PodVitals: Ingestion

**Status:** Proposal, nothing built yet · 2026-12-17
**Companion to:** [Design Doc: PodVitals](./Design%20Doc:%20PodVitals.md) (§1 data, §2 index, §6 deployment)

**Goal:** a bigger library, and one command to add new videos.

---

## 1. Two jobs, one fetcher

| | Backfill | Update |
|---|---|---|
| What | Older videos, once | New uploads, when I want them |
| How | `fetch_seed.py` with a higher `--limit` | One command: fetch, build, check |

Both are started by hand and use the existing fetcher, which already skips saved videos.

## 2. Backfill

- **By count, not by date:** 50 videos per channel (now 15). By date, the channels that post most would fill the library.
- Estimate from today's data: 200 videos, ~60 h, ~3,000 chunks, ~16 MB. Exact search in SQLite still handles that.
- **If YouTube blocks us:** the fetcher stops and keeps what it has. Run it again later.
- **Search first (§4):** one channel already holds half of all chunks, and an answer only gets a few.

## 3. Update

```
I run it → fetch → anything new? → build index → checks → new index in use
                        └ no: stop
```

- **No schedule for now.** One user and one SQLite file don't need it.
- **On my laptop,** because YouTube blocks server IPs.
- **Full rebuild stays.** Reuse embeddings only if the build gets too slow.
- **If a check fails,** the old index stays.

### Where the data lives
- **SQLite stays.** Postgres would be a server to run and pay for, with no gain for one user. Move when several servers, or writes while the app runs, need it.
- **Code public, data not.** `data/` is git-ignored and was removed from the history. Anyone else builds their own library.
- **Backup:** git no longer backs up `data/`, so it needs a copy elsewhere.

### Later: automatic updates

| Option | Verdict |
|---|---|
| Daily timer on my laptop | First choice: runs the same command |
| RSS feed per channel | Works (tested on all 4), but the fetcher already lists new uploads |
| YouTube push (WebSub) | Instant, but needs a public server, and transcripts can't be fetched from one |
| GitHub Actions on a schedule | Server IPs, so transcripts are likely blocked |
| Paid transcript service or own transcription | The way off the laptop |

## 4. What has to change first

1. **Late captions.** The fetcher skips a video forever if it has no captions, or can't be played yet. New uploads often get captions hours later. → Retry these for a week before giving up.
2. **Chunk IDs move.** Each rebuild renumbers the chunks, so a chat left open over an update can silently get the wrong excerpts. → Make the ID a hash of the video and text. Missing IDs already give "Start a new chat".
3. **One channel can fill the answer.** → Search takes the best chunks per doctor, then the closest overall.
4. **Tests expect exactly 15 videos per channel.** → At least 15.

## 5. Checks before the new index is used

- No channel is missing, and no channel has fewer videos than before.
- `pytest` passes.
- Known questions still find their videos, and off-topic ones are still "not covered". This needs the eval set (main doc §5). Re-tune the cutoff after the backfill, since a bigger library has a near match for more questions.

## 6. Order of work

One commit each:

1. Fetcher: retry late captions
2. Index: stable chunk IDs, looser test
3. Search: best chunks per doctor
4. Eval set, retrieval part
5. Backfill, then re-tune the cutoff
6. Update command with the checks

## 7. Open questions

- **Backfill size:** is 50 per channel right?
