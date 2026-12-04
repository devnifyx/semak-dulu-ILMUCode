# SemakDulu: Data storage

> The source of truth for persisted data. What may and may not be stored is governed by [SECURITY.md §3](../SECURITY.md#3-secure-data-handling): **no message content, ever.**

The project needs persistent storage for one purpose: **proof of real use and accuracy** (`/statistik`, feedback). It stores no user accounts and no messages.

| Store | Technology | Holds |
|---|---|---|
| Primary database | **Supabase Postgres** (free tier) | `checks`, `feedback` |
| Ephemeral key-value | **Upstash Redis** (free tier) | Rate-limit counters, daily ILMU budget counters, VirusTotal and URLhaus caches |
| On the phone | Browser **localStorage** | Device ID, language choice, local history |

SQLite was considered and rejected: it doesn't persist on Vercel serverless (ARCHITECTURE §3).

---

## 1. Postgres schema

### 1.1 Entity relationship

```mermaid
erDiagram
  checks ||--o| feedback : "receives (0 or 1)"
  checks {
    uuid id PK
    timestamptz created_at
    text device_hash
    text source
    text lang
    text verdict
    int score
    text_array rule_ids
    text_array domains
    boolean ai_used
    int latency_ms
  }
  feedback {
    uuid id PK
    uuid check_id FK "unique (proposed)"
    timestamptz created_at
    boolean helpful
    boolean actually_scam
  }
  official_sites {
    text name PK
    text_array keywords
    text_array domains
    timestamptz updated_at
  }
```

`official_sites` stands alone (no links to the other tables).

### 1.2 Tables

#### `checks`: one row per completed check

| Column | Type | Null | Default | Description |
|---|---|---|---|---|
| `id` | `uuid` | no | `gen_random_uuid()` | Check ID, returned to the client for feedback |
| `created_at` | `timestamptz` | no | `now()` | |
| `device_hash` | `text` | yes | — | `sha256(deviceId + DEVICE_HASH_SALT)`, hex. Null if the client sent no device ID |
| `source` | `text` | no | — | `paste` \| `screenshot` \| `share` \| `qr` (`qr` added by migration 0004) |
| `lang` | `text` | no | — | `ms` \| `en` |
| `verdict` | `text` | no | — | `bahaya` \| `berhati_hati` \| `tiada_tanda` (stable IDs, never renamed) |
| `score` | `int` | no | — | 0–100 (summed weights, capped at 100) |
| `rule_ids` | `text[]` | no | `'{}'` | Triggered rule and link-signal IDs |
| `domains` | `text[]` | no | `'{}'` | Registrable domains from links (no path or query) |
| `ai_used` | `boolean` | no | — | False when the template explanation was used |
| `latency_ms` | `int` | yes | — | Server-side processing time |

#### `feedback`: user feedback on a check

| Column | Type | Null | Default | Description |
|---|---|---|---|---|
| `id` | `uuid` | no | `gen_random_uuid()` | |
| `check_id` | `uuid` | yes* | — | FK → `checks.id`, `on delete cascade` |
| `created_at` | `timestamptz` | no | `now()` | |
| `helpful` | `boolean` | yes | — | "Adakah ini membantu?" 👍/👎 |
| `actually_scam` | `boolean` | yes | — | Optional "Rupanya memang scam / bukan scam" |

\* `check_id` is nullable in the original ARCHITECTURE draft; making it `not null` is proposed below.

#### `official_sites`: brands scammers copy, and their real websites (migration 0002)

| Column | Type | Null | Default | Description |
|---|---|---|---|---|
| `name` | `text` | no | — | Primary key; shown to users, e.g. "Laman rasmi **Maybank**" |
| `keywords` | `text[]` | no | — | At least one. A link host mentioning one (long keywords anywhere, ≤ 5 letters as a whole word) that isn't on `domains` is flagged `brand_lookalike` |
| `domains` | `text[]` | no | — | At least one. Real domains, subdomains included. **The first is shown to users** as the official site |
| `updated_at` | `timestamptz` | no | `now()` | Not updated automatically; set it by hand when editing a row |

Seeded with 20 brands and 33 domains, each checked on 29 Nov 2026. Any `*.gov.my` site counts as official without a row. Read by `lib/links/official-sites.ts` (8 s timeout): cached in memory for 10 minutes, so an edit shows within 10 minutes; malformed rows (no domains, a domain with `https://` or a path, an empty name) are skipped. Without Supabase, or if the first read fails, the lookalike check is skipped and every other check still runs; after a later failure the last good list is kept. With no list yet, a failed read is retried after 5 s, then 10, 20, 40, at most 60 s, so one slow first connection doesn't switch the check off for long and a database that's down doesn't slow every check.

**Editing it** (Supabase dashboard → Table Editor, or DBeaver connected through the Session pooler): only the database owner can, since RLS has no policies. **Check every new domain before adding it** (it loads the organisation's own site, or WHOIS names them): a scam domain added here would be called official.

### 1.3 DDL (initial migration)

`official_sites` is created by [`supabase/migrations/0002_official_sites.sql`](../supabase/migrations/0002_official_sites.sql); its columns are in §1.2.

Original columns are from ARCHITECTURE §7. The constraints and index marked `-- proposed` below were adopted in [`supabase/migrations/0001_init.sql`](../supabase/migrations/0001_init.sql) (step 1.2, 28 Nov). Not yet applied to a Supabase project.

```sql
-- supabase/migrations/0001_init.sql

create table checks (
  id           uuid primary key default gen_random_uuid(),
  created_at   timestamptz not null default now(),
  device_hash  text,
  source       text not null check (source in ('paste', 'screenshot', 'share')),              -- proposed check
  lang         text not null check (lang in ('ms', 'en')),                                     -- proposed check
  verdict      text not null check (verdict in ('bahaya', 'berhati_hati', 'tiada_tanda')),     -- proposed check
  score        int  not null check (score between 0 and 100),                                  -- proposed check
  rule_ids     text[] not null default '{}',
  domains      text[] not null default '{}',
  ai_used      boolean not null,
  latency_ms   int check (latency_ms >= 0)                                                     -- proposed check
);

create table feedback (
  id             uuid primary key default gen_random_uuid(),
  check_id       uuid not null unique references checks(id) on delete cascade,   -- proposed: not null + unique
  created_at     timestamptz not null default now(),
  helpful        boolean,
  actually_scam  boolean
);

create index checks_created_at_idx on checks (created_at);   -- proposed: per-day stats

alter table checks   enable row level security;
alter table feedback enable row level security;
-- No policies: only the server (service role key) can read or write.
```

### 1.4 Constraints and integrity rules

- **No content columns.** Never add a column for message text, OCR text, URLs with paths, phone/IC/account numbers or IP addresses (SECURITY.md §3.1).
- **One feedback per check** (proposed `unique (check_id)`): `POST /api/feedback` upserts, so the latest answer wins and feedback can't be spammed onto one check.
- **Verdict and rule IDs are stable:** code may add new values but must not rename existing ones, since stats aggregate over them.
- **RLS on, no policies:** access only through server routes using the service role key. This includes `official_sites`.

### 1.5 Indexes

At family scale (hundreds of rows) indexes barely matter. Only `checks(created_at)` is proposed, for per-day `/statistik` trends. `feedback.check_id` is indexed by its unique constraint. Add more only if a query is measurably slow.

### 1.6 Queries used by `/statistik` (reference)

```sql
-- totals and verdict breakdown (real users only, see §1.7)
select verdict, count(*) from checks where <real_user_filter> group by verdict;

-- unique devices
select count(distinct device_hash) from checks where device_hash is not null and <real_user_filter>;

-- helpful rate
select avg(case when helpful then 1.0 else 0.0 end) from feedback where helpful is not null;
```

### 1.7 Excluding the developer's own checks: Needs confirmation

PLAN §2 counts "real users (unique devices, excluding mine)". The mechanism isn't decided yet. Options:
1. An env var listing the developer's device hashes, filtered out in the `/statistik` queries (no schema change).
2. A hidden "developer mode" toggle on the phone that sends a flag, stored in a new `is_test boolean` column.

**Decided (28 Nov): option 1**, implemented in `lib/stats.ts` as `STATS_EXCLUDED_DEVICE_IDS`: raw device IDs, hashed on the server with `DEVICE_HASH_SALT` and filtered out. Get a phone's or laptop's ID by opening `/statistik?peranti=1` on it. Checks before 1 Dec 2026 (Malaysia time) are never counted either, so testing doesn't pollute the numbers.

**Added (1 Dec 2026): developer devices.** Opening `/?pembangun=1` once on a phone or laptop marks it (localStorage); its checks are then sent with `developer: true` and **not written to `checks` at all**, and its feedback isn't sent (docs/API.md). This is the simpler way: no ID copying, no Vercel change, no redeploy. `/?pembangun=0` unmarks it, and `/statistik?peranti=1` says whether the device is marked. `STATS_EXCLUDED_DEVICE_IDS` still works for checks logged before a device was marked.

### 1.8 Retention: Needs confirmation

Rows contain no personal content, but a retention end date should still be decided (e.g. delete after the January 2027 finals). Tracked in PLAN §13.

---

## 2. Upstash Redis keys (implemented in step 1.3, `lib/ratelimit.ts`, `lib/redis.ts`)

Fixed-window counters via `INCR` + `EXPIRE … NX` over Upstash's REST API. Until Upstash is configured, the same logic runs on per-instance memory.

| Key pattern | Type | TTL | Purpose |
|---|---|---|---|
| `rl:check:m:<hash(ip)>` | integer (`INCR`) | 60 s | Per-IP limit on `/api/check`: 10 per minute |
| `rl:check:d:<hash(ip)>` | integer (`INCR`) | 24 h | Per-IP limit on `/api/check`: 100 per day |
| `rl:vision:d:<hash(ip)>` | integer (`INCR`) | 24 h | Per-IP share of the vision budget: 20 screenshot / QR-photo reads per day |
| `rl:feedback:m:<hash(ip)>` | integer (`INCR`) | 60 s | Per-IP limit on `/api/feedback`: 20 per minute |
| `rl:speak:m:<hash(ip)>` / `rl:speak:d:<hash(ip)>` | integer (`INCR`) | 60 s / 24 h | Per-IP limits on `/api/speak`: 6 per minute, 30 per day |
| `rl:compare:m:<hash(ip)>` / `rl:compare:d:<hash(ip)>` | integer (`INCR`) | 60 s / 24 h | Per-IP limits on `/api/compare`: 4 per minute, 20 per day |
| `budget:firecrawl:<YYYY-MM-DD>` | integer (`INCR`) | 48 h | Global daily Firecrawl screenshot count (cap 80) |
| `shot:site:v2:<official domain>` | PNG data URL (~0.5 MB) | 24 h | Picture of an official brand site from `official_sites` for "Bandingkan laman". Only official sites are cached, never the page behind a user's link |
| `budget:ilmu:text:<YYYY-MM-DD>` | integer (`INCR`) | 48 h | Global daily `ilmu-mini` call count (cap 300) |
| `budget:ilmu:vision:<YYYY-MM-DD>` | integer (`INCR`) | 48 h | Global daily `ilmu-vision` call count (cap 100) |
| `budget:ilmu:speech:<YYYY-MM-DD>` | integer (`INCR`) | 48 h | Global daily `ilmu-tts` call count (cap 40) |
| `vt:<sha256(url)>` | JSON | 6 h if flagged, 15 min if clean | Cached VirusTotal URL report summary |
| `uh:<sha256(url)>` | `"1"` / `"0"` | 1 h if listed, 15 min if not | Cached URLhaus answer (listed or not) |
| `bad:<sha256(url)>` | JSON array, e.g. `["safe_browsing"]` | 7 days | A link Safe Browsing, URLhaus or VirusTotal (2+ engines) flagged; later checks reuse it and skip those lookups (`lib/links/known-bad.ts`). Only these outside flags are stored, never our own verdict |

- The date in budget keys uses Malaysia time (Asia/Kuala_Lumpur). Needs confirmation.
- Keys contain hashes, never raw IPs or URLs.

## 3. Browser localStorage (on the user's phone)

| Key (proposed) | Value | Requirement |
|---|---|---|
| `semakdulu.deviceId` | Random UUID, created on first visit | FR-07 / FR-08 |
| `semakdulu.lang` | `ms` \| `en` | FR-13 |
| `semakdulu.history` | Array of recent results (verdict, short summary, date) | FR-18 (Could) |

All localStorage access is wrapped in try/catch (private browsing can throw).

---

## 4. Migration strategy

- Migrations are plain SQL files in `supabase/migrations/`, numbered `0001_…sql`, `0002_…sql`, committed with the code change that needs them.
- **Apply:** paste into the Supabase SQL editor for this hackathon, or use the Supabase CLI (`supabase db push`). Which one: Needs confirmation (the CLI adds a tool and a login).
- **Never edit a migration that has been applied;** add a new one.
- **Applied so far** (in order): `0001_init.sql`, `0002_official_sites.sql`, `0003_service_role_grants.sql`. **To apply:** `0004_qr_source.sql` (2 Dec 2026) widens the `source` check to allow `qr` ("Imbas kod QR"); until it runs, QR checks still work but their row is refused, so they aren't counted. 0003 grants `service_role` only what the app uses (checks: select, insert; feedback: select, insert, update; official_sites: select). Newer Supabase projects don't expose SQL-created tables to the Data API by default, so without it every request fails with `42501 permission denied`. The public roles (`anon`, `authenticated`) get no grants.
- Every migration updates this document and gets a CHANGELOG entry.
- The only seed data is `official_sites` (migration 0002), one row per line; `tests/helpers/official-sites-seed.ts` reads those lines so offline tests and the eval use the same list. Test messages live in `fixtures/test-set.jsonl` and is used only by `scripts/eval.test.ts`, never inserted into the database.
- Supabase free-tier projects may pause after a period of inactivity; check the current policy before judging (9–14 Dec) and the January finals. Needs confirmation.
