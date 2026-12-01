# Handoff Note for Claude Code (UI & UX Improvements — 29 Nov 2026)

This note summarizes the UI & UX improvements implemented on **SemakDulu** so you have full context on what changed, why, and what rules were preserved.

## Theme Decision (Confirmed with Developer)
- **Mode:** Refined Light-Only (`color-scheme: light`) for maximum legibility for older eyes, zero header clutter, and predictable verdict contrast.
- **Visual Identity:** Crisp Civic Trust — kept `#0369A1` trust blue, `#0F1B2D` navy ink, `#F4F7FA` slate canvas, and `#FFFFFF` card surfaces; added subtle elevation (`--shadow-card`, `--shadow-cta`) and clearer border contrast (`--verdict-tiada-border: #94A3B8`, `--verdict-berhati-border: #C28308`).
- **Hard Rules Preserved:** CSS Modules only (no Tailwind/UI kits), zero new npm dependencies, base font ≥ 18 px, verdict colours fixed (`#B42318` / `#E8A317` / `#DDE3EA`, **never green**), never says `"selamat"` / `"safe"`, untrusted text/URLs remain non-clickable, no git commits created.

## Summary of Changes by File

### 1. Tokens, Viewport & Icons
- `app/globals.css`: Added `--color-surface-subtle`, `--color-error-tint`, `--verdict-berhati-border`, `--verdict-tiada-border`, `--shadow-card`, `--shadow-cta`; refined `:active` scale (`0.985`) and added `button:disabled` styling.
- `app/layout.tsx`: Added `viewportFit: "cover"` to `viewport` so `env(safe-area-inset-*)` works in standalone iOS/Android PWA mode.
- `app/_components/icons.tsx`: Added `XIcon`, `CheckIcon`, `ChevronDownIcon`, `ArrowDownIcon`, `ThumbsUpIcon`, `ThumbsDownIcon`, and `SafariShareIcon` (all 2.2 px stroke, decorative `aria-hidden="true"`).

### 2. Check & Loading Screens (`/`)
- `app/_components/Checker.tsx` & `Checker.module.css`:
  - Applied `env(safe-area-inset-top/bottom)` padding on `.page`.
  - Compacted the `Cara guna` strip and grouped `Tampal mesej` + `<textarea>` into a `.inputCard` surface so `SEMAK` sits higher on mobile screens.
  - Added a 44×44 px+ **Padam / Clear** button (`clearText`) when `text.length > 0`, a ready cue (`Mesej sedia — tekan SEMAK`), and a live `X / 5,000` character counter.
  - Added a clarifying screenshot hint (`Gambar skrin WhatsApp (PNG atau JPG)`) inside the upload button.
  - Replaced the bare loading spinner with a 3-step progress card (`Membaca mesej/gambar` → `Memeriksa pautan & tanda penipuan` → `Menyediakan penjelasan ringkas`, timed via `useEffect` cleanup) and a **Batal / Cancel** button wired to `AbortController` (`AbortError` handled cleanly without an error banner).
- `app/_components/IosInstallHint.tsx`: Updated icon to `SafariShareIcon` so iPhone users recognize Safari's Share icon.
- `lib/i18n.ts`: Added BM/EN keys for clear, character count, ready cue, upload hint, cancel, 3 progress steps, `nsrcHelp`, and `semakMuleFor(masked)`. (No `"selamat"`/`"safe"` anywhere.)

### 3. Result Screen & Feedback
- `app/_components/Result.tsx` & `Result.module.css`:
  - Strengthened `bannerBerhati` and `bannerTiada` with 2 px borders + `--shadow-card` so `Tiada tanda` never blends into `.disclaimer`.
  - Placed `ListenButton` and `ShareButton` into a 2-column `.quickActions` grid (`auto-fit, minmax(152px, 1fr)`) directly below the summary jump chips (which now carry `ArrowDownIcon`).
  - Framed *Apa yang berlaku* inside `.card` and added `nsrcHelp` beneath `Telefon NSRC 997`.
  - **Bug fix (multi-account Semak Mule):** Replaced single `copied` boolean + hardcoded `result.accounts[0].raw` with per-account `copiedAccount` state so every detected account gets its own Copy & Semak button and confirmation state.
  - **Bug fix (`<details>` disclosure indicator):** Renamed `<summary className={styles.summary}>` to `.detailsSummary` (eliminating the `.summary` class collision in `Result.module.css`), hid the native marker cleanly, and added a rotating `ChevronDownIcon`.
- `app/_components/ResultActions.tsx` & `ResultActions.module.css`: Styled action buttons for the 2-column grid and added `CheckIcon` confirmation on share/copy.
- `app/_components/Feedback.tsx`: Wrapped in `.card`, added `ThumbsUpIcon` / `ThumbsDownIcon` SVG icons beside `Ya` / `Tidak`, and added `CheckIcon` to the thank-you status.

### 4. `/statistik` Dashboard
- `app/statistik/page.tsx`, `DailyChart.tsx`, `statistik.module.css`:
  - Added safe-area page padding and top accent borders on summary tiles (`--color-primary` for primary metrics; verdict colours for verdict counts).
  - Wrapped `.plot` in `.chartScroll` (`overflow-x: auto`, `.column` `flex: 1 0 46px`) so date labels never collide on 360 px viewports; pinned `.tooltip` on `:first-child` / `:last-child` columns so tooltips don't clip off-screen.
  - Added rotating `ChevronDownIcon` to the data-table `<summary className={styles.tableSummary}>`.

## Verification Run (29 Nov 2026, Node 22)
- `npm run lint`: passed (0 errors, 0 warnings).
- `npm test`: passed (9 test files, 197 tests).
- `npm run build`: passed (`next build` 16.4.6).
- Browser check at `360×800` on `http://localhost:3001/` and `/statistik`: verified zero horizontal overflow, empty validation, typing + `Padam` clear + character counter, BM/EN toggle, and `/statistik` mobile layout (no live ILMU API check submitted; RM 0 credit spent).

## Pending / Next Notes for Claude
- When testing a full live result screen (`bahaya` / `berhati_hati` / `tiada_tanda`, multi-account Semak Mule, and screenshot OCR) during Day 1–3 with real keys/parents, double-check the 2-column `Dengar keputusan` + `Tanya keluarga` button wrapping on both 360 px Android and 390 px iPhone Safari.
- All changes are uncommitted locally (respecting the 1–7 Dec 2026 commit window).
