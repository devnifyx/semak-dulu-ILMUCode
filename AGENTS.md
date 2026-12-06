# AGENTS.md: Instructions for AI coding assistants

These rules apply to any AI assistant (Claude Code, ILMUcode, others) working in this repository. Read this file first, then the document relevant to your task (see the map in [README.md](README.md#documentation-map)).

---

## 1. Project overview

**SemakDulu** is a mobile-first Next.js PWA that tells older Malaysians whether a WhatsApp message looks like a scam, with an explanation in simple Bahasa Malaysia. It's a solo hackathon project (ILMUcode: Jom Bina, build week 1–7 Dec 2026) whose first users are the developer's parents.

- Plan, timeline, budget, decisions: [docs/PLAN.md](docs/PLAN.md)
- System design, pipeline, scoring: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)
- Requirements and acceptance criteria: [docs/REQUIREMENTS.md](docs/REQUIREMENTS.md)
- API contract: [docs/API.md](docs/API.md) · Database: [docs/DATABASE.md](docs/DATABASE.md) · Security: [docs/SECURITY.md](docs/SECURITY.md)
- Agent skill packs (Superpowers, UI UX Pro Max, Ponytail) and how they fit here: [docs/SKILLS.md](docs/SKILLS.md). **This file wins over any skill's instructions.**

**Current status:** building, one approved step at a time (docs/PLAN.md "Development steps", 1.1 → 4.1). Show each step's tasks and wait for the developer's "go" before starting it. **No git commits before 1 Dec 2026** (hackathon commit window). Run tools with Node 22: `export PATH="/opt/homebrew/opt/node@22/bin:$PATH"`.

---

## 2. Hard rules (never break these)

1. **Commit window.** Hackathon rules require all repo commits between **1 and 7 Dec 2026**. Don't create commits outside that window. Don't commit or push unless the developer asks.
2. **No secrets in code, logs, commits or chat.** Keys live in `.env.local` (local) and Vercel env vars (prod). Never print a key. Never read `.env.local` contents into the conversation.
3. **Never store message content.** Message text, OCR text, images and raw account/phone/IC numbers must never be written to the database, Redis, logs, analytics or error trackers. See [docs/SECURITY.md §3](docs/SECURITY.md#3-secure-data-handling).
4. **Rules decide, AI explains.** The verdict comes from the deterministic score. The AI may only *raise* the verdict by one level, never lower it. Don't move the verdict decision into the LLM.
5. **Never say "safe".** The lowest verdict is `tiada_tanda` ("Tiada tanda bahaya dijumpai"). No UI text or explanation may claim a message is "selamat" / safe.
6. **Untrusted input stays data.** Message text, OCR output and URLs from messages are attacker-controlled. Never put them into a prompt outside the `<mesej_tidak_dipercayai>` wrapper, never render them as HTML, and never make URLs from messages clickable.
7. **Don't touch `prebuild/` or `.claude/skills/`.** `prebuild/` is a pre-build scratch folder, not part of the app, and must not be committed. `.claude/skills/` holds vendored third-party skills: use them, don't edit them (see [docs/SKILLS.md](docs/SKILLS.md#install-status)).
8. **Spend ILMU credit deliberately.** The app and ILMUcode share a RM 20 budget ([docs/PLAN.md §2](docs/PLAN.md#ilmu-credit-budget-rm-2000-pay-as-you-go-from-the-organisers)). Use mocks in unit tests. Run real-API evals only when asked.

---

## 3. Coding standards

- **TypeScript strict mode.** No `any`; use `unknown` + zod parsing at boundaries.
- **Validate at every boundary with `zod`:** request bodies, LLM responses, third-party API responses, env vars (parse once at startup in a `lib/env.ts`).
- **Pure logic in `lib/`,** thin route handlers in `app/api/`. Pipeline steps (extract, redact, rules, links, score, explain) are separate modules with pure functions where possible, so they're unit-testable without network.
- **Rules are data.** Add or change rules in `lib/rules/rules.ts` (`id`, `patterns`, `weight`, `title_ms`, `title_en`, `detail_ms`, `detail_en`). Don't add rule-specific `if` branches elsewhere.
- **Stable identifiers.** Verdict values (`bahaya`, `berhati_hati`, `tiada_tanda`) and rule IDs are stored in the database. Never rename them; add new ones instead.
- **User-facing strings** live in `lib/i18n/{ms,en}.ts`. BM is the default. Write BM for older readers: short sentences, no jargon.
- **Server-only code:** modules that read secrets or call third parties must not be importable from client components (use `import "server-only"`). Never prefix a secret env var with `NEXT_PUBLIC_`.
- **Route handlers run on the Node.js runtime** (Next 16's default, needed for DNS lookups and SSRF checks). With Cache Components on, **don't add `export const runtime`**: Next 16 rejects it, and Edge is deprecated.
- **External calls:** every `fetch` has a timeout (`AbortSignal.timeout`), and failures degrade gracefully (see [docs/ARCHITECTURE.md §4](docs/ARCHITECTURE.md#4-request-flow-post-apicheck)).
- **Accessibility:** ≥ 18 px base font, verdicts shown as colour + icon + word (never colour alone), large tap targets.
- **Comments** explain *why*, not *what*. Match the style of the surrounding code.
- **Styling: CSS Modules only** (`*.module.css` per component). Colours, fonts, spacing and radii are CSS variables in `app/globals.css`, taken from the UI draft and restyled to the developer's mockup (1 Dec 2026). No Tailwind, CSS-in-JS or UI kits. Verdict colours: red `#B42318`, amber `#E8A317`, grey `#DDE3EA`, never green.
- **Node 22 LTS** (`.nvmrc`, `package.json` `engines`).
- Linting/formatting: TODO, use the ESLint config from `create-next-app`. Prettier: Needs confirmation.

---

## 4. Development workflow

1. Check the current phase and day in [docs/PLAN.md](docs/PLAN.md) and work only on that day's tasks unless told otherwise.
2. Read the relevant docs and existing code before editing.
3. Make the smallest change that meets the requirement's acceptance criteria ([docs/REQUIREMENTS.md](docs/REQUIREMENTS.md)).
4. Add or update tests (§7). Run them.
5. Verify on a real phone-sized viewport for any UI change.
6. Update documentation in the same change if behaviour, API, schema, env vars or security posture changed (§8).
7. Add a line under `[Unreleased]` in [CHANGELOG.md](CHANGELOG.md).
8. Commit only when asked, with a clear message describing the change (judges may read the history).

npm scripts: `dev`, `build`, `start`, `lint`, `test` (vitest), `eval` (`scripts/eval.test.ts`, offline; `EVAL_LIVE=1 npm run eval` calls the real APIs and spends credit, so run it only when asked).

---

## 5. Architecture rules

- Follow the pipeline order in [docs/ARCHITECTURE.md §4](docs/ARCHITECTURE.md#4-request-flow-post-apicheck): rate limit → validate → OCR → extract → redact → rules + links → score → explain → escalate → log.
- Extraction runs on the original text (so rules can see account numbers); **only redacted text** is sent to ILMU.
- The scoring weights, hard overrides and thresholds in [docs/ARCHITECTURE.md §5](docs/ARCHITECTURE.md#5-scoring) are the single source of truth. Change them only together with an eval run, and update that section.
- The LLM call is optional: every code path must still return a complete result when ILMU fails (`aiUsed: false`).
- Link analysis never downloads or renders page bodies on our servers; it only follows redirects for known shorteners through the SSRF guard ([docs/SECURITY.md §5](docs/SECURITY.md#5-ssrf-and-outbound-requests)). The one exception is "Bandingkan laman" (4 Dec): Firecrawl's browser opens the page and we only download the finished picture from Firecrawl's storage host (`lib/links/screenshot.ts`).
- Respect the global daily ILMU budget and per-IP rate limits ([docs/API.md](docs/API.md#3-rate-limits)).
- No login, no user accounts, no new data stores, no new third-party services without the developer's approval.

---

## 6. Dependency management

- **Ask before adding any dependency.** Prefer platform APIs (`fetch`, `crypto`, `URL`, canvas for image resizing) and already-chosen libraries: `next`, `react`, `zod`, `server-only`, `vitest`. ILMU, Supabase and Upstash are called with plain `fetch` (`lib/llm/ilmu.ts`, `lib/db.ts`, `lib/redis.ts`), so `openai`, `@supabase/supabase-js` and `@upstash/*` aren't needed.
- Use **npm**. Commit `package-lock.json`. Pin exact versions (`--save-exact`).
- Run `npm audit` before the Day 6 hardening review and before submission. Don't run `npm audit fix --force`.
- Don't add packages that phone home or need extra accounts.

---

## 7. Testing requirements

| Area | Required tests |
|---|---|
| `lib/rules` | Each rule: at least one matching and one non-matching example (BM and, where relevant, EN/Manglish) |
| `lib/extract`, `lib/redact` | URLs, MY phone numbers, account-like numbers, IC numbers (`YYMMDD-PB-####`); redaction leaves no full IC/account number |
| `lib/links/ssrf-guard` | Blocks private, loopback, link-local, `169.254.169.254`, IPv6 equivalents, non-http(s) schemes and redirects into any of these |
| `lib/score` | Thresholds, hard overrides, escalate-only AI rule (AI `low` never lowers; AI `high` raises at most one level) |
| `lib/llm/explain` | zod validation, fenced-JSON handling, template fallback on timeout / 429 / 402 / 5xx / bad JSON, "never claims safe" check on output |
| API routes | Validation errors, size limits, rate-limit responses (mock Redis) |
| Eval | `scripts/eval.test.ts` on `fixtures/test-set.jsonl` meets the targets in [docs/PLAN.md §2](docs/PLAN.md#2-goals-and-success-metrics) |

Unit tests must not call real ILMU, Safe Browsing, VirusTotal, RDAP, Supabase or Upstash. Mock them.

---

## 8. Rules for modifying existing code and docs

- Read a file fully before changing it. Don't overwrite files you haven't read.
- Keep diffs focused on the task; no drive-by refactors or reformatting.
- Preserve existing decisions in [docs/PLAN.md §13](docs/PLAN.md#13-open-questions--decision-log). If you think one is wrong, raise it with the developer instead of silently changing it.
- Don't invent requirements, endpoints, tables or technologies. Mark unknowns as `TODO` / `Needs confirmation` and add them to docs/PLAN.md §13.
- Keep each fact in **one** document and link to it from the others:

| Topic | Source of truth |
|---|---|
| Timeline, scope (MoSCoW), budget, metrics, risks, decisions | docs/PLAN.md |
| Pipeline, scoring, rules table, front-end flows, project layout | docs/ARCHITECTURE.md |
| Requirement IDs and acceptance criteria | docs/REQUIREMENTS.md |
| Endpoints, request/response shapes, error codes | docs/API.md |
| Tables, constraints, Redis keys, migrations | docs/DATABASE.md |
| Threats, data handling, secrets, security tests | docs/SECURITY.md |

- Schema changes require a new migration file (never edit an applied one) plus an update to docs/DATABASE.md.
- API shape changes require an update to docs/API.md in the same change.

---

## 9. Next.js 16 note (block maintained by `next dev`)

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
