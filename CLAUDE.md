# PodVitals: working notes for Claude Code

`Design Doc: PodVitals.md` is the source of truth. Read it before changing behaviour. When a decision changes, update the doc in the same change.

## Layout
- `fetcher/`: the only code that talks to YouTube; run locally, never in the app.
- `scripts/build_index.py`: builds `data/podvitals.db` (SQLite + sqlite-vec). Full rebuild every time.
- `backend/`: FastAPI. `models.py` is the single source of every shape (LLM schemas and API bodies). `chat.py` runs one turn: prep → search → answer → verify; the checks and counts are in `checks.py`. Prompts are files in `backend/prompts/`.
- `frontend/src/components/ui/`: shadcn components, generated; re-add with `npx shadcn add`, don't hand-edit. Our own components live in `frontend/src/features/`: Zustand stores (`*Store.ts`), containers that read them (`*Panel`, `ChatThread`, `ComposerBar`, `Header`), and presentational components that only get props (each exports an `XProps` interface). `lib/schemas.ts` mirrors the API section of `backend/models.py` as Zod schemas; `lib/api.ts` checks every response against them.

## Rules
- `data/` is git-ignored: transcripts are the creators' content. Never commit or force-add it.
- The database is read-only at runtime. Never put user or LLM text into SQL: every query is a constant string and values go in as `?` parameters (lists as one JSON array via `json_each(?)`). This blocks SQL injection.
- Never hardcode a creator: everything comes from `config/creators.yaml`.
- Counts and agreement are computed in code, never by the model.
- Keep it simple: no new framework or service without a reason written in the design doc.
- Small, reviewable changes; one part per commit.

## Commands
- Backend: `uv run uvicorn backend.app:app --reload`, tests `uv run pytest`, lint `uv run ruff check .`, types `uv run mypy backend`.
- Frontend (`frontend/`): `npm run dev` (proxies `/api` to :8000, or `PODVITALS_API`), `npm run build`, `npx tsc -b`.
