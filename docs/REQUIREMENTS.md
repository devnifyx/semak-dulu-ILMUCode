# SemakDulu: Requirements

> Scope and priorities come from [PLAN.md §3](../PLAN.md#3-scope-moscow); design details from [ARCHITECTURE.md](../ARCHITECTURE.md). This document gives each requirement an ID and testable acceptance criteria. Numeric targets live in [PLAN.md §2](../PLAN.md#2-goals-and-success-metrics) and are referenced, not repeated.

---

## 1. Objectives

1. Give the developer's parents a fast, simple way to check whether a WhatsApp message is likely a scam, in Bahasa Malaysia, on their own phones.
2. Have them actually use it during build week (1–7 Dec 2026), and capture **proof of real use** (usage numbers, video, quote) for the hackathon submission.
3. Be reliable and honest: the verdict must not depend on the AI alone, must not be manipulable by the message itself, and must never claim a message is "safe".
4. Protect the users' privacy: no message content stored.
5. Stay within the RM 20 ILMU credit shared with ILMUcode, and keep the app live through judging (9–14 Dec 2026).

## 2. Target users

| User | Description | Needs |
|---|---|---|
| **Primary: the developer's parents** | Two older adults; **one uses Android, one uses iPhone** (which is which: Needs confirmation, PLAN §13 #3). Receive scam messages on WhatsApp. | Big text and buttons, BM by default, as few steps as possible, a clear answer and what to do next |
| Secondary: relatives (stretch) | 2–3 aunts/uncles invited on Day 5 | Same as primary |
| Judges (YTL AI Labs) | View the live link, demo video, `/statistik` | Working product, visible proof of use |
| Operator: the developer | Solo builder | Low cost, observability of usage and ILMU balance, no personal data to protect beyond the necessary |

## 3. System constraints

| ID | Constraint | Source |
|---|---|---|
| C-01 | All repo commits must fall between 1 and 7 Dec 2026; submission by 8 Dec 2026 12:00 | Hackathon rules |
| C-02 | Submission: live link, GitHub repo, 2-minute video, one line on who it's for + proof of use | Hackathon rules |
| C-03 | ILMU budget: RM 20 pay-as-you-go, shared with ILMUcode; app target ≈ RM 3 | PLAN §2 |
| C-04 | ILMU rate limit: 60 requests/min per model | Measured 28 Nov |
| C-05 | Free tiers only: Vercel, Supabase, Upstash, Safe Browsing, VirusTotal (4 req/min) | PLAN §4.1 |
| C-06 | iOS doesn't support Web Share Target | ARCHITECTURE §8 |
| C-07 | RDAP doesn't cover `.my` domains | Verified 28 Nov |
| C-08 | Solo developer, one week | PLAN §12 |
| C-09 | Safe Browsing v4 and the VirusTotal public API carry non-commercial-use terms | Needs confirmation (PLAN §13) |

---

## 4. Functional requirements

Priority follows PLAN §3: **M** = Must, **S** = Should, **C** = Could.

### 4.1 Must have

| ID | Requirement | Acceptance criteria |
|---|---|---|
| **FR-01** | **Text check.** The user pastes message text (≤ 5,000 chars) and taps **SEMAK** to get a result. | Pasting any test-set scam on the live URL returns a result card. Empty input shows a BM prompt instead of calling the API. Input over 5,000 chars is rejected with a BM message. |
| **FR-02** | **Verdict display.** Three verdicts: `bahaya` (Bahaya), `berhati_hati` (Berhati-hati), `tiada_tanda` (Tiada tanda bahaya dijumpai), shown with colour **and** icon **and** word, plus 2–4 sentences of explanation and tips. | No screen or explanation claims a message is "selamat"/safe. Every result shows the footer "if unsure, call the bank using the number on your card / NSRC 997". |
| **FR-03** | **Rules engine.** Data-driven red-flag rules (BM/EN) as listed in ARCHITECTURE §5. Each triggered rule appears as a reason. | Every rule has unit tests (match and non-match). Adding a rule requires only a data entry. |
| **FR-04** | **Link checks (core).** Extract URLs; unshorten known shorteners via the SSRF guard; check Google Safe Browsing; flag brand lookalikes, risky TLDs, raw IPs and punycode. | A message with innocent text but a bank-lookalike link (e.g. `maybank2u-sahkan.xyz`) gets at least `berhati_hati`. A Safe Browsing match gives `bahaya`. SSRF tests pass ([SECURITY.md §8](../SECURITY.md#8-security-testing-requirements)). |
| **FR-05** | **AI explanation with fallback.** `ilmu-mini-v3.3` writes the explanation from redacted text + triggered signals; the AI may raise the verdict one level, never lower it. On any ILMU failure, a template explanation is built from the triggered rules. | With an invalid key, a timeout, or a 429/402, the user still gets a full result with `aiUsed: false`. A prompt-injection sample never ends with a lower verdict than the rules gave. |
| **FR-06** | **Phone-friendly input.** A large **Tampal** button reads the clipboard (`navigator.clipboard.readText()`), with a normal textarea fallback. A PWA manifest supports Add to Home Screen. | The iPhone parent and the Android parent can each paste and check a message without help (observed on Day 3). The app can be launched from the home screen on both phones. |
| **FR-07** | **Check logging without content.** Each check stores verdict, score, rule IDs, domains, source, language, AI used, latency and a salted device hash. | No database column, log line or Redis key contains message text, OCR text or a full phone/IC/account number (verified in the Day 6 review). |
| **FR-08** | **Usage stats page** `/statistik`: total checks, verdict breakdown, unique devices, helpful %. | The page loads from the live URL and matches database counts. The developer's own devices are excluded from "real user" figures (mechanism: Needs confirmation, PLAN §13). |
| **FR-09** | **Abuse and cost limits.** Per-IP rate limits and a global daily ILMU call budget ([docs/API.md](API.md#3-rate-limits)). | Exceeding the per-IP limit returns `429` with a BM message. Beyond the daily ILMU budget, checks still succeed with `aiUsed: false`. |
| **FR-10** | **Mobile-first BM UI.** BM is the default language; base font ≥ 18 px; large tap targets; a visible progress state while checking. | Usable at 360 px width without horizontal scrolling. A loading indicator appears within 100 ms of tapping SEMAK. |

### 4.2 Should have

| ID | Requirement | Acceptance criteria |
|---|---|---|
| **FR-11** | **Screenshot check.** Upload a PNG/JPEG/WebP screenshot; resized on the phone to ≤ 1,600 px and ≤ 2 MB; OCR by `ilmu-vision-v1.3`; the extracted text goes through the same pipeline. The image is never stored. | `prebuild/test-scam-1600.png` (synthetic macau scam) gives `bahaya` in < 10 s. The result shows the extracted text. A real WhatsApp screenshot from a parent is read correctly (Day 3). |
| **FR-12** | **Extra link reputation.** VirusTotal URL report (cached 6 h) and RDAP domain age (unknown for `.my`). | A domain younger than 30 days adds its weight. VirusTotal failure or rate limit doesn't fail the check. |
| **FR-13** | **BM/EN toggle.** | All UI strings and the explanation switch language. The choice persists on the device. *Needs confirmation:* EN explanation prompt (the tested prompt is BM-only). |
| **FR-14** | **Number check button.** When an account-like or phone number is detected, show a button that copies the number and opens PDRM's police check page (Semak Mule). The UI says "the police check page", not the site's name. | Tapping copies the full number and opens https://semakmule.rmp.gov.my/ (confirmed 29 Nov). The note says which type to choose there (bank account or phone number). The number isn't logged. The home screen also has an "Ada nombor sahaja? Semak nombor" link for checking a number without a message (browser only, nothing sent to the server). |
| **FR-15** | **Feedback.** 👍/👎 "Adakah ini membantu?" and optional "Rupanya memang scam / bukan scam" on each result. | Feedback is stored against the check ID and counted on `/statistik`. |
| **FR-16** | **Accuracy eval.** `scripts/eval.test.ts` runs the labelled test set and prints recall, precision and a confusion matrix. | The results meet the PLAN §2 accuracy targets on Day 6. |
| **FR-17** | **Android Share Target.** WhatsApp → Share → SemakDulu, using `method: POST` handled by the service worker (never GET). | On the Android parent's phone, sharing a message opens SemakDulu with the text pre-filled. No message text appears in any URL or server log. |
| **FR-18** | **QR code check ("Imbas kod QR").** Added 2 Dec 2026 at the developer's request. A photo or screenshot of a QR code is read on the phone; a QR inside an uploaded screenshot is read too. | A QR link gets the same link checks and verdict as a link in a message, with the card titled "Pautan dalam kod QR". A payment (EMV/DuitNow) or Wi-Fi QR shows advice and sends nothing. A picture with no QR says "Kod QR tidak dijumpai". The QR content is never stored. Works on iPhone Safari (jsQR, not BarcodeDetector). **ILMU (2 Dec):** the QR photo goes to `ilmu-vision`, which reads the words around the code (checked by the rules) and flags a stuck-on sticker (reason "Kod QR kelihatan seperti pelekat yang ditampal", raises the verdict one level, never more); the explainer is told the text came from a QR code. The photo is never stored; without vision (down, over budget, bad photo) the QR content is still checked. |
| **FR-21** | **"Bandingkan laman" (brand comparison).** Added 4 Dec 2026 at the developer's request. For the one link with warning signs in a Bahaya / Berhati-hati result, the result screen shows a picture of the page it opens next to the brand's real website. | Loads by itself after the verdict, which doesn't wait for it or change. The two addresses are shown large ("Rupa laman boleh sama. Yang berbeza ialah alamatnya"); the link's picture is labelled **PALSU** only when the brand is known and the address isn't the brand's, otherwise "Laman dalam pautan". `ilmu-vision` names the brand the page copies (one of `official_sites`), which finds the real site even when the message names no brand, and says if the page asks for a password/PIN/OTP. Pictures are images only, never links. A taken-down page or any failure shows a short notice. Nothing is stored except official-site pictures (24 h). Firecrawl credit: ≤ 80 a day. |

> **Status (28 Nov, local):** FR-11 (screenshots), FR-12 (VirusTotal + RDAP), FR-13 (BM/EN, saved on the phone; switching on a result re-checks it in the new language) and FR-14 (number check card, for bank accounts and phone numbers) are implemented. FR-14's Semak Mule URL still needs confirmation (PLAN §13 #14). FR-17 (Android Share Target) is implemented (step 2.2): shared text is pre-filled and the user taps SEMAK; a shared screenshot waits on the form with a **SEMAK GAMBAR** button (changed 3 Dec: any website can POST to `/share`, so a shared picture must not start a check, and spend vision budget, on its own). FR-08 (`/statistik`, excluding developer devices) and FR-15 (feedback) are implemented (step 3.1); FR-16 (eval) is implemented (step 3.2): `npm run eval` prints a per-item table, a confusion matrix, scam recall, missed scams, the legit-Bahaya rate and (with `EVAL_LIVE=1`) injections lowered, and fails if a PLAN §2 target is missed. It passes on the synthetic set; the real set is still needed (PLAN Phase 0). FR-18 (`/sejarah`, Could) is not built.

### 4.3 Could have (only if ahead of schedule)

| ID | Requirement | Acceptance criteria |
|---|---|---|
| FR-18 | `/sejarah`: past checks from localStorage only | History survives reloads on the same device and is never sent to the server. |
| FR-19 | Read the verdict aloud. **Implemented 28 Nov:** ILMU TTS (`ilmu-tts-v2.1`) first, the phone's own voice as fallback (PLAN §13 #26) | Plays the verdict, explanation and tips in BM or EN. Only server-signed text is voiced; when ILMU or its daily budget (40) isn't available, the phone's voice (Malay, else Indonesian) is used; the button is hidden only when neither works. Cost stays within the PLAN §2 budget. |
| FR-20 | "Tanya keluarga": forward the result to a family member on WhatsApp. **Implemented 28 Nov** through the phone's share sheet (copies the text where there is none) | Shares a summary (verdict + up to 3 reason titles + the app link), **not** the original message, the AI explanation or any link or number from it. |

### 4.4 Won't have (this week)

Login/accounts, a WhatsApp or Telegram bot, a native mobile app, storing message contents, reporting to authorities directly (we link to NSRC 997 / Semak Mule instead).

---

## 5. Non-functional requirements

| ID | Category | Requirement | Measure |
|---|---|---|---|
| NFR-01 | Performance | Text check and screenshot check response times | PLAN §2 targets (text < 5 s, screenshot < 10 s); measured 28 Nov: ~1 s text explain, ~2.4 s OCR |
| NFR-02 | Accuracy | Scam recall, missed scams, false Bahaya on legit messages, injection resistance | PLAN §2 targets, measured by `scripts/eval.test.ts` |
| NFR-03 | Availability | The app stays live from Day 1 through judging (9–14 Dec 2026) and, if top 10, the January 2027 finals | Live-link smoke test on Day 7 and 8 Dec morning |
| NFR-04 | Resilience | Any single external dependency (ILMU, Safe Browsing, URLhaus, VirusTotal, RDAP) failing doesn't fail the check | Tests with mocked failures |
| NFR-05 | Privacy | No message content stored; PII redacted before ILMU; see [SECURITY.md](../SECURITY.md) | Day 6 security review checklist |
| NFR-06 | Security | Prompt injection, SSRF, abuse and secret-handling controls in [SECURITY.md](../SECURITY.md) | Security tests in SECURITY.md §8 |
| NFR-07 | Cost | The app's ILMU spend for the week stays ≤ ≈ RM 3; RM 5 stays reserved for judging | ILMU console balance checked daily; balance header logged |
| NFR-08 | Usability / accessibility | Usable by older adults without help: ≥ 18 px text, colour + icon + word, BM plain language | Observed parent sessions (Day 3, 4) |
| NFR-09 | Compatibility | Works on the parents' phones: Android (Chrome or Samsung Internet) and iPhone (Safari); exact models/versions: Needs confirmation | Tested on both phones on Day 1, 3, 7 |
| NFR-10 | Maintainability | Rules as data; pipeline steps as separate pure modules; strict TypeScript | Code review against [AGENTS.md](../AGENTS.md) |

---

## 6. Feature specifications

### 6.1 Check flow (text)

1. The user opens the app (home-screen icon or link) → the check screen shows a large textarea, a **Tampal** button, a **Muat naik tangkapan skrin** button and a **SEMAK** button.
2. Tampal reads the clipboard (iOS shows a paste prompt). If refused, focus the textarea so the user can long-press → Paste.
3. SEMAK → progress state ("Sedang menyemak…") → `POST /api/check` ([docs/API.md](API.md)).
4. The result card shows the verdict (colour + icon + word), the explanation, the triggered reasons, link findings (URLs shown as **non-clickable text**), the Semak Mule button if an account number was found, tips, the footer (bank number on card / NSRC 997) and feedback buttons.

### 6.2 Check flow (screenshot)

As 6.1, except the user picks an image; the phone resizes it (canvas) to ≤ 1,600 px on the long side and re-encodes it to ≤ 2 MB before upload; the result card also shows the extracted text (collapsed).

### 6.3 Share flow (Android only)

WhatsApp → Share → SemakDulu → the service worker receives the POST, stores the shared text locally, and redirects to the check screen with the text pre-filled. The user still taps SEMAK (no automatic check; Needs confirmation).

### 6.4 Verdict mapping

Defined in [ARCHITECTURE.md §5](../ARCHITECTURE.md#verdict) (thresholds, hard overrides, AI escalate-only). Labels:

| Verdict ID | BM label | EN label | Colour |
|---|---|---|---|
| `bahaya` | Bahaya | Danger | Red |
| `berhati_hati` | Berhati-hati | Be careful | Amber |
| `tiada_tanda` | Tiada tanda bahaya dijumpai | No red flags found | Grey (deliberately **not** green) |

---

## 7. Acceptance criteria for the whole product (submission-ready)

- [ ] All Must requirements (FR-01–FR-10) pass their acceptance criteria on the live URL.
- [ ] Both parents have completed checks on their own phones; real checks by people other than the developer are visible on `/statistik` (target counts: PLAN §2).
- [ ] The eval meets the PLAN §2 accuracy targets.
- [ ] The Day 6 security review ([SECURITY.md §8](../SECURITY.md#8-security-testing-requirements)) is complete with no open high-severity issues.
- [ ] The submission checklist in [PLAN.md §1](../PLAN.md#submission-checklist-what-the-organisers-ask-for) is complete.
