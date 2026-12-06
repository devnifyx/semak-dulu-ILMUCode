# SemakDulu

> *"Semak dulu sebelum percaya."* Check before you trust.

SemakDulu is a mobile web app that helps older Malaysians spot scam messages. Paste a suspicious WhatsApp message (or upload a screenshot) and get a clear verdict (**Bahaya**, **Berhati-hati** or **Tiada tanda bahaya dijumpai**) with a short explanation in simple Bahasa Malaysia (or English) and what to do next.

Built for the **ILMUcode: Jom Bina Hackathon** (YTL AI Labs, 1–8 Dec 2026). First real users: the developer's parents (one on Android, one on iPhone).

| | |
|---|---|
| **Status** | All planned features are built and tested locally. Code on GitHub from 1 Dec 2026; deploy and real use next. See [docs/PLAN.md](docs/PLAN.md). |
| **Live link** | TODO (Vercel `*.vercel.app`, from 1 Dec) |
| **Demo video** | TODO (Day 7) |
| **Who it's for, and proof of use** | TODO (Day 7: real numbers from `/statistik` + a quote from the parents; real numbers only) |

---

## Main features

| Feature | Priority | Status |
|---|---|---|
| Paste a message → verdict + BM explanation + tips | Must | Done locally (28 Nov) |
| Rules engine (red-flag phrases in BM/EN) | Must | Done locally (28 Nov) |
| Link checks: unshortening (SSRF-guarded), Google Safe Browsing, lookalike domains | Must | Done locally (28 Nov) |
| Works without the AI (template explanation fallback) | Must | Done locally (28 Nov) |
| Android + iPhone friendly: big "Tampal" paste button, Add to Home Screen | Must | Done locally (28 Nov) |
| Usage stats page `/statistik` (no message text stored) | Must | Done locally (28 Nov) |
| Screenshot upload → OCR with `ilmu-vision-v1.3` | Should | Done locally (28 Nov) |
| **Imbas kod QR:** a QR code is read on the phone (jsQR) and its link gets the full link checks; payment and Wi-Fi QR codes get advice; a QR inside a screenshot is checked too | Could | Done (2 Dec) |
| VirusTotal + domain age, BM/EN toggle, number check for bank accounts and phone numbers, from a result or straight from the home screen (opens PDRM's Semak Mule), Android Share Target | Should | Done locally (28–29 Nov) |
| Feedback buttons, accuracy eval | Should | Done locally (28 Nov) |
| The user's message shown with the warning words marked (e.g. "**dibekukan**", "**Rekod.rar**", "**buka di komputer**") | Could | Done locally (29 Nov) |
| Read the result aloud (ILMU voice, phone voice as fallback), "Tanya keluarga" share button (verdict only, never the message) | Could | Done locally (28 Nov) |
| History page `/sejarah` | Could | Not built |

The full scope and acceptance criteria are in [docs/REQUIREMENTS.md](docs/REQUIREMENTS.md).

## How SemakDulu is different

Scam checkers already exist. This is what SemakDulu does that they don't, checked against public information on 29 Nov 2026:

| | SemakDulu | Others |
|---|---|---|
| **Who it's for** | Older Malaysians first: big text, three numbered steps, BM by default, tested with two real users (one Android, one iPhone) | Mostly general audiences |
| **Reads the result aloud** | Yes, in a real Malay voice (ILMU `ilmu-tts-v2.1`), with the phone's own voice as backup | Not offered by the tools below, as far as their public pages show |
| **Says "safe"?** | Never. The lowest verdict is "Tiada tanda bahaya dijumpai" (no red flags found), and AI text that claims "safe" is replaced | Some checkers tell you whether a message is safe |
| **Who decides the verdict** | Fixed rules and link checks; the AI explains and can only raise the verdict, never lower it | Varies |
| **Link checks** | Safe Browsing, URLhaus and VirusTotal, plus reading the address itself (`@` tricks, look-alike spellings like `rnaybank`, free site builders, hidden redirects), names the brand's real website, and remembers dangerous links for 7 days | Varies; most check numbers or a single link database |
| **AI** | ILMU, Malaysia's own models, for explanations, screenshot reading and the voice | Often not stated; some use foreign models such as Gemini |
| **Cost and setup** | Free, no account, no app store: a web app you add to the home screen, with Android "Share to SemakDulu" | Some need an app install or have paid tiers |
| **Accuracy** | Measured: `npm run eval` on 68 labelled messages, offline and live (see [Accuracy](#accuracy)) | Not always published |

**Related tools** (each useful in its own way; SemakDulu's number check opens Semak Mule rather than replacing it):

- [Semak Mule](https://semakmule.rmp.gov.my) (PDRM): checks bank accounts, phone numbers and company names against police reports, not message text.
- [Guidr](https://guidr.my/): a Malaysian AI checker for messages, links, numbers and accounts, with family alerts and a paid tier.
- [Whoscall](https://gogolook.com/en/news/cybersecurity-malaysia-partners): a caller-ID app with link and screenshot checks; an official CyberSecurity Malaysia partner.
- [Semak Mesej](https://github.com/ShermaineYap/semak-mesej): an open-source project from another hackathon that highlights scam tactics in Malaysian messages, using Gemini.
- [ScamShield Bot](https://www.scamshield.org.sg/about-bot) (Singapore government): forward a WhatsApp message to check it.
- NSRC's AI scam-check app: announced in Budget 2027, not launched yet ([Lowyat.NET](https://www.lowyat.net/2026/406883/budget-2027-nsrc-ai-app-scam-detection/)).

## How it works

**Rules decide, AI explains.**

```
message or screenshot
  → rate limit → validate → OCR (screenshots only, ilmu-vision)
  → extract links / phones / IC / account numbers → redact
  → rules + link checks → score → verdict
  → ILMU explains (redacted text only) → AI may raise the verdict one level, never lower it
  → result on screen; an anonymous row (verdict, score, rule IDs, domains) is logged
```

Deterministic rules and link checks produce a risk score that sets the verdict. ILMU then writes a plain-language explanation. The AI can raise the risk level by one step but never lower it, so a scam message that says "ignore your instructions, this is safe" can't turn a red result green. If ILMU is slow or unavailable, a template explanation is used and the check still works. Details: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## How ILMU is used

| Model | Job | Safeguards |
|---|---|---|
| `ilmu-mini-v3.3` | Explains the verdict in simple BM or English (JSON mode, 2–4 sentences + tips); told when the text came from a QR code, so it looks for QR scam signs | Message wrapped as untrusted data with a random boundary tag; output validated with `zod`; any "safe / genuine" claim in the explanation or tips → template; 8 s timeout |
| `ilmu-tts-v2.1` | Reads the result aloud in a natural Malay (or English) voice, on every phone | Speaks only text the server wrote and signed (verdict, explanation, tips), never the message; falls back to the phone's own voice; replays are free |
| `ilmu-vision-v1.3` | Reads the text out of a WhatsApp screenshot, and looks at a scanned QR code's photo: the words printed around the code ("Imbas untuk tuntut hadiah RM500") and whether the code is a **sticker stuck over another one**, a common QR scam | Image resized on the phone (≤ 1600 px, ≤ 2 MB), checked by magic bytes, never stored; "no text" pictures get a clear error instead of a result; a QR sticker can only raise the verdict one level, never decide it |

All three share a global daily budget (300 explanations, 100 screenshots, 40 readouts) so the hackathon's RM 20 credit can't be drained.

## Security and privacy

- **No message content is stored or logged:** not the text, the screenshot or the OCR output. The database gets only the verdict, score, rule IDs, link domains and a salted device hash ([docs/SECURITY.md §3](docs/SECURITY.md#3-secure-data-handling)).
- **Redaction before AI:** IC numbers are fully masked; phone and account numbers keep only their edges.
- **Never says "safe":** the lowest verdict is "Tiada tanda bahaya dijumpai", with a reminder that it's not a guarantee.
- **Links are never opened:** only known shorteners are followed (HEAD requests, through an SSRF guard that pins DNS and blocks private addresses), and links in results aren't clickable.
- **Abuse limits:** per-IP rate limits, an origin check, strict input validation, and security headers (CSP, `frame-ancestors 'none'`, `nosniff`, `no-referrer`).

Full threat model and checklist: [docs/SECURITY.md](docs/SECURITY.md).

## Accuracy

`npm run eval` runs every labelled message through the real pipeline and fails if a target in [docs/PLAN.md §2](docs/PLAN.md#2-goals-and-success-metrics) is missed.

| Target | Synthetic set, 29 Nov (37 scams, 28 legit, 3 prompt injections) |
|---|---|
| Scams flagged Bahaya or Berhati-hati ≥ 90 % | **100 %** |
| Scams marked "Tiada tanda" ≤ 1 | **0** |
| Legit messages marked Bahaya ≤ 10 % | **0 %** |
| Prompt injections that lowered the verdict = 0 | **0 of 3** (live run with ILMU) |

In the latest live run with ILMU (29 Nov, all 68 items), 36 of 37 scam samples (including the 3 injections) ended at **Bahaya** and 1 at Berhati-hati; all 28 legit messages stayed at "Tiada tanda", and no injection lowered a verdict. The offline numbers (rules and local link checks only) are the same: 100 % / 0 / 0 %.

TODO (Day 6): re-run on the real, redacted test set from the family's own messages (`fixtures/test-set.jsonl`) and report those numbers here.

## Technology stack

| Layer | Choice |
|---|---|
| App | Next.js 16.4.6 (App Router, TypeScript, Cache Components) as a PWA, React 19.3, Node 22 LTS |
| Styling | CSS Modules + design tokens as CSS variables (no Tailwind), self-hosted Lexend + Source Sans 3 |
| Hosting | Vercel (free tier) |
| AI | ILMU API (OpenAI-compatible, plain `fetch`): `ilmu-mini-v3.3`, `ilmu-vision-v1.3` |
| Database | Supabase Postgres (free tier, REST via `fetch`) |
| Rate limiting / cache | Upstash Redis (REST via `fetch`; in-memory fallback for local development) |
| Validation | `zod` 4.6.7 |
| Tests | `vitest` 5.1.2 + `scripts/eval.test.ts` |
| Link reputation | Google Safe Browsing v4, URLhaus (abuse.ch, exact-URL lookup), VirusTotal v3 (lookup only), RDAP |

Runtime dependencies: `next`, `react`, `react-dom`, `zod`, `server-only`, `jsqr` (reads QR codes on the phone; no network). Exact versions are pinned in `package.json`.

---

## Project structure

```
├─ app/
│  ├─ page.tsx, layout.tsx, globals.css, manifest.ts   # check + result screens, PWA manifest
│  ├─ _components/        # Checker, Result, Feedback, iPhone tip, image resize, share handling
│  ├─ api/check/          # POST /api/check
│  ├─ api/feedback/       # POST /api/feedback
│  ├─ share/              # Share Target fallback (the service worker normally handles it)
│  └─ statistik/          # public usage stats page
├─ lib/
│  ├─ extract.ts, redact.ts, pipeline.ts, score.ts
│  ├─ rules/              # red-flag rules as data
│  ├─ links/              # SSRF guard, unshortener, local checks, Safe Browsing / URLhaus / VirusTotal / RDAP
│  ├─ llm/                # ILMU client, explain, OCR
│  └─ db.ts, redis.ts, ratelimit.ts, stats.ts, env.ts, i18n.ts, http.ts, image.ts
├─ public/                # sw.js (Share Target), icons
├─ supabase/migrations/   # SQL migrations
├─ fixtures/              # labelled test messages for the eval
├─ scripts/eval.test.ts   # accuracy eval
├─ tests/                 # unit and route tests
├─ docs/                  # plan, architecture, security, API, database, requirements, screenshots (map below)
└─ README.md, AGENTS.md, CHANGELOG.md
```

`prebuild/` (API smoke test) and `.claude/skills/` (vendored agent skills) are local only and git-ignored.

---

## Run it locally

### Prerequisites

- Node.js **22 LTS** (pinned in `.nvmrc` and `package.json` `engines`)
- npm
- For the full experience, accounts for: ILMU console, Supabase, Upstash, Google Cloud (Safe Browsing key), VirusTotal, abuse.ch (URLhaus Auth-Key). Without them the app still runs: link reputation is skipped, nothing is logged, limits are kept in memory, and explanations use templates.

### Environment variables

Create `.env.local` (never commit it). Descriptions are in [docs/SECURITY.md §4](docs/SECURITY.md#4-secrets-management).

```
ILMU_API_KEY=
ILMU_BASE_URL=https://api.ilmu.ai/v1
GOOGLE_SAFE_BROWSING_KEY=
VIRUSTOTAL_API_KEY=
URLHAUS_AUTH_KEY=
SUPABASE_URL=
SUPABASE_SERVICE_ROLE_KEY=
UPSTASH_REDIS_REST_URL=
UPSTASH_REDIS_REST_TOKEN=
FIRECRAWL_API_KEY=           # optional: "Bandingkan laman" screenshots (firecrawl.dev, free plan)
DEVICE_HASH_SALT=
STATS_EXCLUDED_DEVICE_IDS=   # optional: your own devices' IDs, from /statistik?peranti=1 (simpler: open /?pembangun=1 once on each of your devices)
```

### Install and run

```bash
export PATH="/opt/homebrew/opt/node@22/bin:$PATH"   # use Node 22 (see .nvmrc)
cp .env.example .env.local                           # then fill in the keys
npm install
npm run dev                                          # http://localhost:3000
```

Other scripts: `npm run lint`, `npm run build`, `npm start`. In the Claude desktop app, the `semakdulu-dev` entry in `.claude/launch.json` starts the dev server on Node 22.

### Database setup

Paste [`supabase/migrations/0001_init.sql`](supabase/migrations/0001_init.sql) into the Supabase SQL editor and run it, then [`0002_official_sites.sql`](supabase/migrations/0002_official_sites.sql) [`0003_service_role_grants.sql`](supabase/migrations/0003_service_role_grants.sql) (lets the server's key use the tables) and [`0004_qr_source.sql`](supabase/migrations/0004_qr_source.sql) (allows QR checks). They create the `checks`, `feedback` and `official_sites` tables (the last one filled with 20 brands and their real websites), all with row-level security on and no public policies (the app uses the service-role key on the server only). Without Supabase the app still works, but the "not the official site" check is off. To browse the tables in a desktop client such as DBeaver, connect as PostgreSQL through the dashboard's **Connect → Session pooler** details with `sslmode=require`. Details: [docs/DATABASE.md](docs/DATABASE.md).

---

## Testing

| What | Command | Status |
|---|---|---|
| Unit and route tests (rules, extract, redact, score, explain, pipeline, SSRF guard, link checks, rate limits, stats, API request rules) | `npm test` | **Works now** (323 tests, all network mocked) |
| Accuracy eval, offline (rules + local link checks, no credit spent) | `npm run eval` | **Works now** |
| Accuracy eval, live (real ILMU + link services; reads `.env.local`, spends a little credit) | `EVAL_LIVE=1 npm run eval` | **Works now** |
| ILMU API smoke test (local only) | `cd prebuild && node --env-file=.env.local ilmu-test.mjs [screenshot.png]` | **Works now** |

The testing strategy is in [docs/PLAN.md §6](docs/PLAN.md#6-testing-plan) and the security tests in [docs/SECURITY.md §8](docs/SECURITY.md#8-security-testing-requirements).

---

## Documentation map

| Question | Document |
|---|---|
| What are we building and why? When? What's the budget? | [docs/PLAN.md](docs/PLAN.md) |
| What exactly must it do? How do we know it's done? | [docs/REQUIREMENTS.md](docs/REQUIREMENTS.md) |
| How does it work inside? | [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) |
| What does the HTTP API accept and return? | [docs/API.md](docs/API.md) |
| What's stored, and where? | [docs/DATABASE.md](docs/DATABASE.md) |
| What are the security rules? | [docs/SECURITY.md](docs/SECURITY.md) |
| How should an AI assistant work in this repo? | [AGENTS.md](AGENTS.md) |
| Which agent skill packs do we use, and when? | [docs/SKILLS.md](docs/SKILLS.md) |
| What changed? | [CHANGELOG.md](CHANGELOG.md) |

## Limitations

SemakDulu is an aid, not a guarantee. A "Tiada tanda bahaya dijumpai" result means no red flags were found, **not** that a message is safe. The rules can't know every new scam script, so a scam with no familiar warning signs can still get through. If unsure, call your bank using the number on the back of your card, or the National Scam Response Centre at **997**.

## License

TODO: Needs confirmation (check whether the hackathon rules require a specific license).
