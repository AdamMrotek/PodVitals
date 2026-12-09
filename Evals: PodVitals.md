# Evals: PodVitals

What each eval found and what we changed. Live tests: `uv run pytest --llm` (`tests/test_flow.py`, real Groq calls).

| Date | Test | Problem found | Fix | Worked? |
|---|---|---|---|---|
| 2026-12-08 | Doctor filter: "What does Dr. Greger say about migraines?" | Prep put the name in the search phrase ("Dr. Greger on migraines"). The best match scored 0.36, over the 0.33 cutoff, so the reply was "not covered" though Greger has a migraine video. | `prep.md`: leave doctor names out of the search phrase, since the doctor filter already handles them. | ✅ The phrase is now "migraines" (0.28). 3/3 runs pass. |
| 2026-12-08 | Follow-up reply type: "best foods for visceral fat" → "a list of the mentioend food" | Got a full overview instead of a short list, 3/3 runs. The rule ("`overview` for a new topic, `message` otherwise") depended on wording: "Give me a list…" worked, the short version didn't. | `answer.md`: decide by what the user wants: `message` to do something with the earlier answer (list, summarize, source), `overview` for a topic it didn't cover, one example each. A first try ("default to `message`") also turned "Do they agree on creatine?" into a message, so it was replaced. | ✅ List → message 3/3, new topic → overview 3/3. Both are flow tests now. |
