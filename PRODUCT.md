# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Health-curious people who follow several preventive-health doctors and creators on YouTube. They forget who said what, and they can't tell whether the creators agree without rewatching hours of video. Design as a future public product: a first-time visitor must understand it without help. Desktop first (library · chat · player side by side); on a phone it collapses to one usable column.

## Product Purpose

Ask a question about a curated library of YouTube videos and get a short overview, each creator's position with a verbatim quote, and a link that plays the exact moment in the video. Success: the visitor sees in seconds who covered the topic, whether they agree, and can verify any claim by watching the source.

## Positioning

Not a health chatbot. Every statement is attributed to a channel and grounded in a transcript excerpt; quotes are checked word for word against the excerpt they cite, and the "how much they agree" numbers are computed in code, not written by the model. The answer is "what these creators said", never "what you should do".

## Operating Context

- Library: 4 channels × 15 recent videos (Dr. Gil Carvalho, Dr. Michael Greger, Viva Longevity!, Physionic), defined in `config/creators.yaml`. Interview channels mean a guest's words appear under the host's channel, so the UI says "on X's channel", not "X said".
- A chat is 1 question + up to 2 follow-ups, then "Start a new chat". The browser keeps the chat and sends it back; the server is stateless.
- Answers take several seconds (two LLM calls, no streaming).

## Capabilities and Constraints

- API: `GET /api/library` (creators and videos), `POST /api/chat` (`question`, `history` of turns) → `answer` (`overview` or `message`), cited `sources` (S# → excerpt with timestamp and link), `stats` (doctors of total, clips, videos, agreement label), `debug` (search phrase, filter, hits with distances, LLM timings, dropped checks), `turn` (append to history; null when the question didn't count).
- Stances: supports / mixed / against. Agreement: One doctor / Agree / Mostly agree / Disagree.
- Questions: 1–1,000 characters.
- Stack: React + TypeScript frontend served by FastAPI from `frontend/dist` (same origin).

## Brand Commitments

- Name: PodVitals.
- Must not look like a medical/clinical app (no hospital blue/teal, no clinical-white sterility).
- Visual: plain shadcn/ui (Nova preset, neutral palette, Geist), light and dark following the system. The user turned down distinctive themed directions on 2026-12-07; colour is used only for stances (supports / mixed / against).
- Permanent disclaimer under every answer: summarizes what these creators said, not medical advice.

## Evidence on Hand

Real library data in `data/podvitals.db` (60 videos, titles, thumbnails, durations, publish dates). No testimonials, users, or metrics exist; none may be invented.

## Product Principles

1. Attribution over authority: the app reports what channels said; it never speaks as a doctor.
2. Show the receipts: every claim one click from the moment in the video.
3. Agreement is measured, not asserted: numbers come from code and say so.
4. Honest about gaps: "not covered" beats a guess; the "Why this answer?" panel shows the retrieval.
