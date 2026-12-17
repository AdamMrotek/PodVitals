# PodVitals

Ask questions about what a few preventive-health YouTube doctors said, see whether they agree, and jump to the exact second in the video. A chat-with-your-docs app, with YouTube transcripts as the documents.

The full reasoning lives in the **[Design Doc](./Design%20Doc:%20PodVitals.md)**; this README is the short version.

![PodVitals app: an answer with agreement stats, cited clips and the video player](docs/app.png)

![Architecture](docs/architecture.png)

## Setup

Needs Python 3.12 with [uv](https://docs.astral.sh/uv/), Node 20+, and a Groq API key.

The transcripts and the index aren't in the repo, because they're the creators' content. Build your own library first. The app, the tests and the Docker build all need it.

```bash
cp .env.example .env            # add GROQ_API_KEY
uv sync
uv run python fetcher/fetch_seed.py             # newest videos per channel, from YouTube
uv run python scripts/build_index.py             # writes data/podvitals.db
uv run uvicorn backend.app:app --reload          # API on :8000

cd frontend && npm install && npm run dev        # app on http://localhost:5173
```

Or as one container (FastAPI serves the built React app):

```bash
docker build -t podvitals .
docker run --rm -p 8000:8000 --env-file .env podvitals   # http://localhost:8000
```

Tests: `uv run pytest` (the LLM is faked; the real index and embedding model are used). `uv run pytest --llm` also runs live tests against the real models.

To refresh the library, run the fetch and build steps again: saved videos are skipped. If YouTube blocks the fetcher, wait and re-run it.

## Architecture

- **Offline:** `fetcher/` pulls transcripts and metadata from YouTube once; `scripts/build_index.py` chunks (~2 min, never across chapters), embeds with local `bge-small-en-v1.5` and writes one SQLite file with `sqlite-vec`.
- **Runtime:** one FastAPI container, no state. Each question runs prep (small LLM picks a search phrase and doctor filter) → search (fixed parameterized query) → answer (larger LLM, strict JSON) → verify (code drops bad citations, hides quotes that aren't word for word, counts agreement).
- **Backend code:** one module per job: routes (`app.py`), the turn (`chat.py`), checks and counts (`checks.py`), LLM calls (`llm.py`), database (`search.py`), shapes (`models.py`).
- **Frontend:** React + TypeScript + shadcn/ui. Library sidebar, chat, and a YouTube player that opens at the quoted second. The browser keeps the chat and sends it back with each question.

Choices considered for the LLM, embeddings, vector store, prompts, guardrails, quality and observability: [Design Doc](./Design%20Doc:%20PodVitals.md) §2–5.

## Productionizing

Short list; details in the Design Doc (§6) and [Future Product Options](./Future%20Product%20Options:%20PodVitals.md):

- Postgres + pgvector (or a managed vector DB) instead of the SQLite file once data or servers grow.
- Ingestion as a scheduled job (RSS for new videos, own transcription with medical vocabulary and speaker labels), not a script on my laptop.
- Container on Cloud Run / ECS / Fly behind auth and rate limits; key in a secret manager; logs to proper tracing and dashboards.
- Content rights: fine for personal use, not for a public product as is.

## Engineering standards

**Followed**
- Design doc first; it stays the source of truth.
- One source of types: Pydantic models generate the LLM schemas and the API.
- Secure by default: read-only DB, parameterized SQL, LLM output is data, secrets only in `.env`, non-root container.
- Config over code: creators and models are config.
- Tests on the real index with the LLM faked; ruff, mypy and `tsc` clean.
- Reproducible: lock files, index and model baked into the image.
- One JSON log line per question, errors included.
- Readable code: full names, one module per job.

**Skipped, on purpose**
- Auth, rate limits, multiple users: single-user demo.
- Real database and migrations: the index is built offline, read-only.
- Streaming and retries: Groq doesn't stream structured output.
- Tracing and metrics: logs are enough for one user.
- Frontend tests and a generated API client: TS types are mirrored by hand.
- CI: next on the list.

## How I used AI tools

I used **Claude Code (CLI)**. I wrote the Design Doc with it first and kept it in the repo as the shared context: every session starts from the doc, and code changes go back into the doc when a decision changes. Claude Code then implemented one part at a time (fetcher, index, backend, frontend), each reviewed and committed separately. See [`CLAUDE.md`](./CLAUDE.md) for the rules it follows.

## With more time

- A full eval set (expected video per question, out-of-library questions, follow-up chats) run in CI; 5 live tests so far (`pytest --llm`).
- CI for lint, types and tests; frontend tests.
- Keyword search next to vectors for exact terms like ApoB, and best chunks per doctor.
