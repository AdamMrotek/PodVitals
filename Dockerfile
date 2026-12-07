# PodVitals: one container, FastAPI on :8000 (design doc §6).
#
#   docker build -t podvitals .
#   docker run --rm -p 8000:8000 --env-file .env podvitals
#
# The index (data/podvitals.db) and the bge model are baked in: nothing is downloaded at start.
# The only runtime secret is GROQ_API_KEY.

# 1. The React app, built to static files.
FROM node:24-slim AS frontend
WORKDIR /frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY frontend/ ./
RUN npm run build

FROM python:3.12-slim

COPY --from=ghcr.io/astral-sh/uv:0.11 /uv /usr/local/bin/uv

ENV PYTHONUNBUFFERED=1 \
    UV_COMPILE_BYTECODE=1 \
    UV_LINK_MODE=copy \
    FASTEMBED_CACHE_PATH=/app/models

WORKDIR /app

# 2. Python dependencies only (no dev tools, no fetcher): cached until pyproject.toml or uv.lock change.
COPY pyproject.toml uv.lock ./
RUN uv sync --frozen --no-default-groups --no-install-project

# 3. The embedding model, read from the index's meta table so it always matches what built it.
COPY data/podvitals.db data/podvitals.db
RUN .venv/bin/python -c "import sqlite3; from fastembed import TextEmbedding; \
db = sqlite3.connect('data/podvitals.db'); \
TextEmbedding(db.execute(\"SELECT value FROM meta WHERE key = 'embed_model'\").fetchone()[0])"

# 4. The app, and the React files FastAPI serves (design doc §6).
COPY config config
COPY backend backend
COPY --from=frontend /frontend/dist frontend/dist

# Run as a user that can't write anything the app reads (the DB is also opened read-only).
RUN useradd --system --no-create-home app && chmod -R a-w /app/data /app/models
USER app

EXPOSE 8000
CMD [".venv/bin/uvicorn", "backend.app:app", "--host", "0.0.0.0", "--port", "8000"]
