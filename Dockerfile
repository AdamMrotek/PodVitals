# PodVitals: one container, FastAPI on :8000 (design doc §6).
#
#   docker build -t podvitals .
#   docker run --rm -p 8000:8000 --env-file .env podvitals
#
# The index (data/podvitals.db) and the bge model are baked in: nothing is downloaded at start.
# The only runtime secret is GROQ_API_KEY.

FROM python:3.12-slim

COPY --from=ghcr.io/astral-sh/uv:0.11 /uv /usr/local/bin/uv

ENV PYTHONUNBUFFERED=1 \
    UV_COMPILE_BYTECODE=1 \
    UV_LINK_MODE=copy \
    FASTEMBED_CACHE_PATH=/app/models

WORKDIR /app

# 1. Dependencies only (no dev tools, no fetcher): cached until pyproject.toml or uv.lock change.
COPY pyproject.toml uv.lock ./
RUN uv sync --frozen --no-default-groups --no-install-project

# 2. The embedding model, read from the index's meta table so it always matches what built it.
COPY data/podvitals.db data/podvitals.db
RUN .venv/bin/python -c "import sqlite3; from fastembed import TextEmbedding; \
db = sqlite3.connect('data/podvitals.db'); \
TextEmbedding(db.execute(\"SELECT value FROM meta WHERE key = 'embed_model'\").fetchone()[0])"

# 3. The app.
COPY config config
COPY backend backend

# Run as a user that can't write anything the app reads (the DB is also opened read-only).
RUN useradd --system --no-create-home app && chmod -R a-w /app/data /app/models
USER app

EXPOSE 8000
CMD [".venv/bin/uvicorn", "backend.app:app", "--host", "0.0.0.0", "--port", "8000"]
