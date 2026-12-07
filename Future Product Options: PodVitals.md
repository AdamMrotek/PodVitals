# PodVitals — Future Product Options

**Status:** Notes, not a plan · 2026-12-06
**Companion to:** [Design Doc: PodVitals](./Design%20Doc:%20PodVitals.md)

Right now PodVitals is a personal side project: my favorite preventive-health doctors. This doc records where it *could* go, so the v1 design doesn't block those paths. None of this is being built yet.

---

## 1. Naming (must be settled before anything public)

Another product on the market already uses **PodVitals**. It's fine as the name of a side project, but a public launch needs a new name. Checks for any candidate: trademark search (EU and US), `.com` / `.app` domain, App Store and Google Play, social handles.

| Candidate | Fits | Notes |
|---|---|---|
| **Konsylium / Consilium** | Option A | Polish term for several doctors consulting on one case (*konsylium lekarskie*); its Latin root works in English |
| **Second Opinion** | Option A | Instantly understood, but a generic phrase that is hard to trademark |
| **Quorum** | Option B | Agreement across many voices, works for any topic |
| **The Panel** | Option B | A panel of experts on any subject |
| ~~Consensus~~ | — | Avoid: an existing AI research product, Consensus, already uses it |

Possible combination: a **Quorum** platform with topic panels, where **Konsylium** is the health panel.

## 2. What v1 already provides (shared core)

Both options reuse this core, so v1 is designed to be **agnostic to topic and to creators**:

- Creators defined in config (a **panel** = a list of creators + topic + prompt rules + disclaimer text).
- Transcript ingestion and timestamp-aware chunking.
- Similarity search over the chunks (balancing between creators comes later).
- Per-creator stances, plus agreement and "mentioned by" counts computed by code.
- Answers with checked quotes and timestamp links.

## 3. Two features both options need

### 3.1 Automated transcription
v1 uses YouTube's auto-captions, downloaded once by a script. That doesn't hold up for a product:
- The captions endpoint is unofficial, gets blocked from servers and isn't covered by YouTube's terms.
- Medical jargon is often misheard ("a po B" instead of "ApoB").
- There are no speaker labels, so in interviews a guest's words get attributed to the channel's host.

Our own pipeline:
1. **Audio** from a licensed source, with the creator's permission, or uploaded by the creator.
2. **Speech-to-text with context:** a vocabulary list per panel (medical terms for health, tickers and product names for finance), the video title and description, guest names and the studies mentioned in the description.
3. **Diarization:** split the audio by speaker and match speakers to names (host from the channel, guest from the title or description). Quotes can then be attributed to the person, not just the channel.
4. **Background job:** a new video on a channel (RSS / WebSub) goes to a queue, then a worker transcribes, chunks and embeds it.

Cost: transcribing thousands of hours costs money before anyone pays. Start with small, curated panels.

### 3.2 Translation to other languages
Most of this content is in English. Many people who would use it, starting with my family in Poland, don't watch English videos.
- **Questions in any language:** translate the question to English before the search, so an English embedding model is still enough. Also expand it into the words the creators actually use ("odchudzanie" → "weight loss, fat loss, caloric deficit").
- **Answers in the reader's language.** Quotes stay in the original English with a translation underneath, so anyone can check them.
- **Medical abbreviations** (ApoB, LDL, VO₂ max) stay as they are, with a short explanation the first time.
- **Video links** open YouTube with auto-translated captions where YouTube offers them (`cc_load_policy=1&cc_lang_pref=pl`).
- **Share:** "Copy overview for family" gives plain text in their language with `youtu.be/<id>?t=<sec>` links, ready for WhatsApp or email.
- **Test:** the same question asked in English and in Polish should find the same videos.

---

## 4. Option A: Preventive health companion (vertical)

**Idea:** a product in the spirit of personalized-nutrition apps like ZOE, but built on *curated expert content*. Users get practical guidance on diet, exercise, sleep and supplements, backed by what trusted doctors said, plus articles and recommendations reviewed by **consulting doctors** working with the product.

### For whom
Health-conscious adults who follow longevity and preventive-health content but feel overwhelmed by conflicting advice. Also their families, who don't consume English content (multilingual from day one).

### Key features beyond v1
- **Profile and goals** (lose weight, lower LDL, build muscle after 50). Answers put the relevant points first.
- **Topic pages:** a living "what the experts say" page per topic (fasting, creatine, Zone 2), with an agreement map that updates as new videos arrive.
- **Articles reviewed by consulting doctors:** synthesized from the content, checked and signed off by a medical advisor.
- **New-video digests:** "3 new videos this week touch on your topics".
- *Later:* connect wearables or lab results to make the guidance more specific.

### Business model
Subscription (monthly / yearly). Possibly B2B2C through employers' wellness programs or private clinics.

### What would make it hard to copy
Trust. Expert-reviewed content, honest agreement labels, and a citation for every claim.

### Risks
- **Regulation:** personalized health recommendations may count as *software as a medical device* under the EU MDR. A "general wellness and education" product is lower risk. **Needs legal review** before any personalization.
- **Health data:** health data is a special category under GDPR (Art. 9) and needs explicit consent, strict storage rules and a DPIA.
- **Liability and medical credibility:** needs real clinical advisors, not only AI summaries.
- **Content rights:** commercial use of creators' transcripts needs partnerships or licenses (see §6).

### Smallest test of the idea
Topic pages + weekly digest for about 20 users (family and friends, EN and PL). Measure: do they come back weekly, and do they click through to the videos?

---

## 5. Option B: "Panel" platform for any topic (horizontal)

**Idea:** pick a group of creators on any subject (fitness, personal finance, nutrition, productivity, parenting) and chat with all of their content at once. See where they agree, where they differ, and jump to the moment they said it.

### For whom
People who follow several creators on one topic and want the combined view, without one creator's bias.

### Key features beyond v1
- **Create a panel:** paste channel URLs or choose a ready-made panel ("Top 5 evidence-based fitness channels").
- **Agreement map** per topic across the panel.
- **Follow topics:** get notified when a panel member covers a topic again or changes their position.
- **Variant: creator-facing "chat with my channel"** (B2B). A creator embeds it on their site, and fans ask questions and land on the right timestamp. This variant is also the easiest route to content rights.

### Business model
Freemium (a few free panels, paid for more or for custom panels). Creator subscriptions for the embed. Revenue sharing with partner creators.

### What would make it hard to copy
Multi-creator synthesis and agreement labels. Single-channel "chat with my videos" tools already exist, so the comparison across creators is the difference.

### Risks
- **Data access at scale:** the unofficial transcript endpoints are not covered by YouTube's API terms and get blocked. A product needs licensed access, creator opt-in, or speech-to-text on authorized content.
- **Creator rights and goodwill:** summarizing someone's work for profit without consent could cause backlash. Opt-in and revenue sharing reduce the risk.
- **Regulated topics:** finance ("which ETF should I buy?") can turn into investment advice, with the same kind of risk as health in Option A. Needs topic-specific guardrails and disclaimers.
- **Cost:** indexing whole channels (thousands of hours) costs money for transcription, embeddings and storage before anyone pays.

### Smallest test of the idea
Two ready-made panels (fitness + personal finance), shared publicly as a free demo. Measure: questions per visitor, and whether anyone asks for a custom panel.

---

## 6. Problems both options share

| Problem | What it means |
|---|---|
| Content rights | Personal use is fine. Commercial use needs creator opt-in or licensed transcripts. |
| Transcript access | Replace the unofficial endpoint with speech-to-text, licensed sources or creator uploads. |
| "Agreement" isn't "truth" | Always explain that the labels measure agreement between creators, not scientific evidence. |
| Hallucination risk | Keep the v1 validation of quotes and citations as a hard rule. |
| Multilingual | A real strength, especially in non-English markets such as Poland and the rest of CEE. |

## 7. Side-by-side

| | A: Health companion | B: Panel platform |
|---|---|---|
| Market | Narrow, but users pay for health | Broad, but casual use is harder to monetize |
| Regulatory risk | **High** (health data, MDR) | Medium (high only for regulated topics) |
| Content access | Small curated set, partnerships possible | Many creators, so opt-in at scale is hard |
| Difference from competitors | Trust + doctor review | Comparison across creators |
| Fit with my own use | **Direct**: I'm the user | Indirect |
| Time to MVP | Longer (advisors, legal) | Shorter (no medical review) |

## 8. Recommendation and next steps

1. **Now:** build v1 as a personal tool. Keep the core agnostic to topic and to creators (cheap, and it keeps both options open).
2. **After v1:** use it myself and with family for 4–6 weeks. Note which features get used: per-doctor breakdown, agreement labels, video links.
3. **Signals to watch:**
   - My family asks for answers in Polish → strong case for translation (§3.2), points toward Option A.
   - I start wanting the same thing for fitness or finance → points toward Option B.
   - Friends ask for access → time to settle naming and content rights.
4. **Decision checkpoint:** choose A, B or "stay personal" based on those signals. Then sort out the name before anything public.
