# SemakDulu: HTTP API

> The source of truth for the API contract. The processing pipeline behind `POST /api/check` is in [ARCHITECTURE.md §4](../ARCHITECTURE.md#4-request-flow-post-apicheck); security controls are in [SECURITY.md](../SECURITY.md).
>
> **Status:** `POST /api/check` is implemented for **text and screenshots** (steps 1.2–2.1, `app/api/check/route.ts`), with rate limits (1.3): request, response and error format as below. `/api/feedback` is implemented in step 3.1 (`app/api/feedback/route.ts`).

---

## 1. Conventions

| | |
|---|---|
| Base URL | The deployment origin, e.g. `https://<project>.vercel.app` (TODO, Day 1) |
| Format | JSON (`Content-Type: application/json`), UTF-8 |
| Authentication | **None.** Public endpoints protected by rate limits, input caps and an origin check ([SECURITY.md §2.2](../SECURITY.md#22-public-api-protection-instead-of-auth)) |
| Consumers | The SemakDulu web app only (same origin). Not a public API. |
| Language of messages | From the request's `lang` field (`ms` default) |
| Runtime | Node.js (Next 16's default; no `runtime` export under Cache Components) |

### Error format (proposed)

```json
{
  "error": {
    "code": "rate_limited",
    "message": "Terlalu banyak semakan. Sila cuba lagi dalam seminit."
  }
}
```

| HTTP | `code` | When |
|---|---|---|
| 400 | `invalid_input` | Body fails validation (missing/extra fields, both or neither of `text`/`image`, bad UUID, empty text) |
| 403 | `forbidden_origin` | `POST` from another site's page (the `Origin` header doesn't match our host) |
| 404 | `not_found` | Feedback for an unknown `checkId` |
| 413 | `payload_too_large` | Text > 5,000 chars or image > 2 MB decoded |
| 415 | `unsupported_media_type` | Image isn't PNG/JPEG/WebP (checked by magic bytes) |
| 422 | `unreadable_image` | OCR found no readable message text in the screenshot |
| 429 | `rate_limited` | Per-IP limit exceeded. Includes a `Retry-After` header |
| 503 | `vision_unavailable` | Screenshot checks unavailable (daily vision budget used up, or ILMU vision down). The message asks the user to paste the text instead |
| 500 | `internal_error` | Unexpected failure. The message is generic; no input is echoed |

**Failures of ILMU, Safe Browsing, URLhaus, VirusTotal or RDAP are not API errors.** The check still returns `200` with whatever signals succeeded; ILMU failure gives a template explanation with `aiUsed: false` ([ARCHITECTURE.md §4, ILMU error handling](../ARCHITECTURE.md#ilmu-error-handling)).

---

## 2. Endpoints

### `POST /api/check`

Runs a scam check on message text **or** a screenshot.

#### Request (proposed)

```ts
type CheckRequest = {
  text?: string;                       // message text; exactly one of text | image
  image?: string;                      // data URL: "data:image/(png|jpeg|webp);base64,..."
  source: "paste" | "screenshot" | "share" | "qr";
  lang: "ms" | "en";
  deviceId?: string;                   // UUID from localStorage; hashed server-side, never stored raw
  recheck?: true;                      // the same message again after a BM/EN switch on the result screen; not logged again
  developer?: true;                    // sent from a device marked with /?pembangun=1 (the developer's own); not logged
  qr?: string;                         // only with image: a QR code's content found in the screenshot on the phone
  qrSticker?: true;                    // only with source "qr": a language-switch recheck of a result whose photo showed a stuck-on sticker
};
```

#### Validation rules

| Field | Rule |
|---|---|
| `text` / `image` | Exactly one present |
| `text` | 1–5,000 characters after trimming |
| `image` | Data URL; ≤ 2 MB decoded; PNG/JPEG/WebP by magic bytes; the client resizes to ≤ 1,600 px on the long side first. Base64 adds ~33%, so the request is ~2.7 MB at most (Vercel's request body limit: Needs confirmation, believed to be 4.5 MB) |
| `source` | Enum; `screenshot` requires `image` (no `text`); `paste`/`share` require `text` (no `image`); `qr` requires `text` and may add `image`, the QR's photo, which `ilmu-vision` reads for the words around the code and a stuck-on sticker (reason `qr_sticker`, raises the verdict one level at most; skipped without the vision budget or with a bad photo, the QR text is still checked). `qr` = the content of a QR code read on the phone with "Imbas kod QR" (`app/_components/scanQr.ts`, jsQR); payment and Wi-Fi QR codes get advice on the phone and are never sent |
| `qr` | Optional, only with `image` (1–2,000 characters). A QR code the phone found inside the screenshot; its content is added to the text read from the picture so its link gets the same checks. If the picture has no readable text, or vision is unavailable or over budget, the QR content alone is checked instead of returning 422/503. Untrusted and never stored, like the message |
| `qrSticker` | Optional, only `true` and only with `source: "qr"`. The QR photo isn't sent again on a language-switch recheck, so the client carries the sticker finding over; trusted because it can only raise the verdict |
| `lang` | Enum |
| `deviceId` | Optional UUID v4 |
| `recheck` | Optional, only `true`. The check runs as usual (rate limits and ILMU budget apply) but no `checks` row is written, so a language switch isn't counted twice. The client keeps the first check's `id` for feedback |
| `developer` | Optional, only `true`. Sent by a device the developer marked by opening `/?pembangun=1` (`/?pembangun=0` unmarks it; kept in that browser's localStorage). The check runs as usual (rate limits and ILMU budget apply) but no `checks` row is written, and the client sends no feedback for it, so the developer's own tests never reach `/statistik`. Trusting the client is safe: the flag can only remove the sender's own check, never add or inflate one |
| Unknown fields | Rejected (`400`) |

#### Response `200` (proposed)

```ts
type CheckResponse = {
  id: string;                                   // check ID (UUID), used for feedback
  verdict: "bahaya" | "berhati_hati" | "tiada_tanda";
  score: number;                                // 0–100
  reasons: { ruleId: string; title: string; detail: string }[];   // in the requested language
  links: {
    url: string;                                // as found in the message; display as NON-clickable text
    finalUrl?: string;                          // after unshortening, if applicable
    flags: string[];                            // link-signal IDs, e.g. "brand_lookalike", "risky_tld" (IDs: proposed)
    official?: { name: string; site: string };  // only with "brand_lookalike": the copied brand and its real site, from our own list (e.g. { name: "Maybank", site: "maybank2u.com.my" }); display as NON-clickable text
  }[];
  accounts: {
    masked: string;                             // e.g. "8604 •••• 5590", for display
    raw: string;                                // full number, returned only to this client for the number-check copy button; never logged or stored
  }[];
  highlights: string[];                         // the user's own words that set off a rule (at most 12), for marking in their message on screen; returned to this client only, never logged or stored
  phones: {                                     // Malaysian phone numbers found in the message, each once, at most 3
    masked: string;                             // e.g. "011 •••• 789", for display
    raw: string;                                // digits in local form ("+60 12-345 6789" → "0123456789"), for the copy button; never logged or stored
  }[];
  explanation: string;                          // 2–4 plain sentences; never claims "safe"
  tips: string[];
  extractedText?: string;                       // OCR result, only when the input was an image
  aiUsed: boolean;                              // false when the template explanation was used
  speechToken?: string;                         // signs the read-aloud text for POST /api/speak; absent when DEVICE_HASH_SALT isn't set
  compare?: {                                   // "Bandingkan laman": the one link to picture, for POST /api/compare (4 Dec)
    url: string;                                // the flagged link's destination, without ?query and #fragment
    site: string;                               // the official domain the check matched, or ""
    token: string;                              // HMAC of url + site
  };                                            // absent for tiada_tanda, with no flagged link, or without FIRECRAWL_API_KEY
};
```

#### Example

Request:

```json
{
  "text": "MAYBANK: Akaun anda telah DIBEKUKAN. Sila sahkan dalam masa 24 jam di http://maybank2u-sahkan.xyz/login",
  "source": "paste",
  "lang": "ms",
  "deviceId": "6f1c2a4e-8a1b-4c3d-9e2f-0a1b2c3d4e5f"
}
```

Response (illustrative):

```json
{
  "id": "0d6e…",
  "verdict": "bahaya",
  "score": 85,
  "reasons": [
    { "ruleId": "account_frozen", "title": "Akaun kononnya dibekukan", "detail": "…" },
    { "ruleId": "brand_lookalike", "title": "Pautan menyamar sebagai bank", "detail": "…" }
  ],
  "links": [{ "url": "http://maybank2u-sahkan.xyz/login", "flags": ["brand_lookalike", "risky_tld"] }],
  "accounts": [],
  "phones": [],
  "highlights": [],
  "explanation": "Mesej ini mengaku akaun anda dibekukan dan meminta anda log masuk ke laman palsu…",
  "tips": ["Jangan klik pautan ini.", "Hubungi Maybank melalui nombor di belakang kad anda."],
  "aiUsed": true
}
```

#### Side effects
- Inserts one row into `checks` ([DATABASE.md](DATABASE.md#checks-one-row-per-completed-check)) with no message content.
- Increments the daily ILMU budget counters when ILMU is called.

---

### `POST /api/feedback`

Records 👍/👎 and optional "actually a scam?" feedback for a check. The app sends it once, when the user taps **Hantar** (Submit) after choosing, with both answers in the same request.

#### Request (proposed)

```ts
type FeedbackRequest = {
  checkId: string;          // UUID returned by /api/check
  helpful?: boolean;
  actuallyScam?: boolean;
};
```

Validation: `checkId` is a UUID; at least one of `helpful` / `actuallyScam` present; unknown fields rejected.

#### Responses
- `204 No Content`: stored as an upsert, so the latest answer for a check wins (`unique (check_id)`, DATABASE.md §1.4). Also returned while Supabase isn't configured, when nothing is stored.
- Same origin check as `/api/check` (`403 forbidden_origin`); body ≤ 1,000 characters.
- `400`, `404` (unknown `checkId`), `429`: see the error format above.

### `POST /api/speak`

Reads a result aloud with ILMU text-to-speech (`ilmu-tts-v2.1`, voice `voice_1`, `language` `ms`/`en`, speed 0.9, MP3 at 24 kHz). Implemented 28 Nov (`app/api/speak/route.ts`).

#### Request

```ts
type SpeakRequest = {
  text: string;   // speechText(result, lang) from lib/resultText.ts, 1–2,000 characters
  lang: "ms" | "en";
  token: string;  // speechToken from the /api/check response
};
```

Only text that `/api/check` signed is accepted: `token` is an HMAC of `lang` + `text` keyed from `DEVICE_HASH_SALT` (`lib/signedToken.ts`), so this route can't be used as a free text-to-speech service. Nothing is stored or logged.

#### Responses
- `200` with `Content-Type: audio/mpeg` and `Cache-Control: no-store`. The browser keeps the audio for the life of the result, so a replay costs nothing.
- `403 invalid_token`: the text, language or token doesn't match. ILMU isn't called and no budget is used.
- `503 speech_unavailable`: the daily voice budget is used up, or ILMU failed or timed out (15 s). The browser then uses the phone's own voice.
- `400`, `403 forbidden_origin`, `413` (body > 10,000 characters), `429`: as for the other routes.

---

### `POST /api/compare`

"Bandingkan laman" (4 Dec, `app/api/compare/route.ts`, `lib/links/compare.ts`). The result screen calls it by itself after the verdict is shown. Firecrawl takes a phone-sized picture (390×844, Malaysia) of the page behind the link and of the brand's official site (cached 24 h); ilmu-vision says which of our `official_sites` brands the page copies and whether it asks for a password, PIN or OTP. The verdict never changes here.

#### Request

```ts
type CompareRequest = CheckResponse["compare"]; // { url, site, token } exactly as /api/check returned it
```

#### Response `200`

```ts
type CompareResponse = {
  page: { host: string; image: string | null; gone: boolean; official: boolean }; // image: PNG data URL
  official: { name: string; site: string; image: string | null } | null;          // the brand's real site
  ilmuBrand: string | null;   // the brand ilmu-vision saw on the page (one of our names), or null
  asksDetails: boolean;       // the page asks for a password, PIN, OTP/TAC or card number
  aiUsed: boolean;
};
```

`page.image: null` means no picture (`gone: true`: the page answered with an error, often a taken-down scam). `page.official: true` means the link ends on a real brand site; no "fake" label is shown.

#### Errors
- `403 invalid_token`: url, site or token don't match what `/api/check` signed. Nothing is spent.
- `503 compare_unavailable`: the day's screenshot budget (80) is used up.
- `400`, `403 forbidden_origin`, `413` (body > 5,000 characters), `429`: as for the other routes.

---

## 3. Rate limits

| Scope | Limit | Behaviour when exceeded |
|---|---|---|
| `POST /api/check` per IP | **10 / minute** and **100 / day** | `429 rate_limited` + `Retry-After` |
| Vision calls per IP (screenshots, QR photos) | **20 / day**, checked before the global vision budget is spent | Like an exhausted vision budget: a screenshot gets `503 vision_unavailable`; a QR check runs without its photo. One client can't use up the whole global budget for everyone |
| `POST /api/feedback` per IP | **20 / minute** (separate from the check limit) | `429 rate_limited` + `Retry-After` |
| `POST /api/speak` per IP | **6 / minute** and **30 / day** | `429 rate_limited` + `Retry-After`; the phone's own voice is used instead |
| `POST /api/compare` per IP | **4 / minute** and **20 / day** | `429 rate_limited`; the card says the picture couldn't be taken. Its vision call also counts toward the per-IP vision share |
| Global Firecrawl screenshots | **80 / day** (free plan: 1,000 credits a month) | `503 compare_unavailable`; an official site picture past the budget is left out |
| Global ILMU text calls (`ilmu-mini-v3.3`) | **300 / day** | Check still succeeds with the template explanation, `aiUsed: false` |
| Global ILMU voice calls (`ilmu-tts-v2.1`) | **40 / day** (~RM 0.03–0.05 each, so ≤ ~RM 2 a day) | `503 speech_unavailable`; the phone's own voice is used instead |
| Global ILMU vision calls (`ilmu-vision-v1.3`) | **100 / day** | `503 vision_unavailable`; the BM/EN message asks the user to paste the text instead (decided, PLAN §13 #21) |
| Upstream: ILMU | 60 requests/min per model (measured) | Handled as ILMU failure → template |
| Upstream: VirusTotal | 4 requests/min (free tier) | Flags cached 6 h, clean answers 15 min; skipped when limited |

Per-IP limits use a hash of the client IP from Vercel's forwarded headers (implemented in step 1.3, `lib/ratelimit.ts`; checked before body validation, so invalid requests count too). Users on mobile networks may share IPs (CGNAT); at family scale this is acceptable. Links in the response now carry `flags` (link-signal IDs, ARCHITECTURE.md §5) and `finalUrl` for unshortened links.

---

## 4. Non-API routes (for completeness)

| Route | Type | Notes |
|---|---|---|
| `/` | Page (partial prerender) | Welcome screen, check form, number check and result card. `?skrin=semak` (form), `?skrin=nombor` (number check) and `?skrin=keputusan` (result) give each screen its own address, read on the server so a refresh opens the same screen; a result's address opens the form after a refresh, because the message is never kept. Browser Back/Forward move between screens (`app/_components/screens.ts`) |
| `/statistik` | Page (partial prerender) | Reads aggregates from the database on the server, cached about a minute (`"use cache"`, `minutes` profile). `?lang=en` for English; `?peranti=1` shows this device's ID for `STATS_EXCLUDED_DEVICE_IDS`. **No public JSON stats endpoint.** |
| `/sejarah` | Page (client only) | Reads localStorage; no server calls (FR-18, Could) |
| `/share` | Web Share Target (Android) | Declared in `manifest.webmanifest` with `method: "POST"`, `enctype: "multipart/form-data"`; **handled by the service worker** (`public/sw.js`), which keeps the shared text or screenshot in Cache Storage on the phone and redirects to `/?shared=1`. If the service worker isn't active yet, `app/share/route.ts` answers `303 → /?skrin=semak` (the check form) without reading the body. No server endpoint receives shared content. |
