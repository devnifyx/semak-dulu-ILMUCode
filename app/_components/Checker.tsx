"use client";

import { useEffect, useEffectEvent, useRef, useState, useSyncExternalStore } from "react";
import { UI } from "@/lib/i18n";
import { type NumberKind, POLICE_CHECK_URL, readNumber } from "@/lib/numberCheck";
import type { CheckResponse, Lang } from "@/lib/types";
import styles from "./Checker.module.css";
import { Brand } from "./Brand";
import { copyAsync, copySync } from "./copyNow";
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  BankIcon,
  CheckIcon,
  CircleAlertIcon,
  ClipboardIcon,
  ClockIcon,
  CopyIcon,
  GiftIcon,
  ImageIcon,
  InfoIcon,
  LockIcon,
  PhoneIcon,
  QrIcon,
  SearchIcon,
  XIcon,
} from "./icons";
import { CheckingShield, HeroIllustration } from "./illustrations";
import { NotAnImageError, toUploadDataUrl } from "./resizeImage";
import { classifyQr, QR_STICKER } from "@/lib/qr";
import { IosInstallHint } from "./IosInstallHint";
import { Result } from "./Result";
import { DEVICE_ID_KEY } from "./storageKeys";
import { applyDeveloperParam, developerChange, isDeveloperDevice, subscribeDeveloperDevice } from "./developerDevice";
import { registerServiceWorker, type Shared, takeShared } from "./share";
import { type Screen, screenOfLocation, screenUrl, type StartScreen } from "./screens";

const MAX_TEXT = 5_000;
const LANG_KEY = "semakdulu.lang";
const LANG_EVENT = "semakdulu-lang";

type Strings = (typeof UI)[Lang];
// welcome: the first screen; idle: the message form; number: "check a number" on its own screen
// (from: where its back button returns to).
type Phase =
  | { kind: "welcome" }
  | { kind: "idle" }
  | { kind: "number"; from: "welcome" | "idle" }
  | { kind: "checking"; image: boolean; qr?: boolean }
  // text: the message that was checked (or the text read from a screenshot), kept only in this
  // tab so a BM/EN switch can check it again in the new language.
  | { kind: "result"; result: CheckResponse; lang: Lang; text: string; qr?: boolean };
type FieldProblem = "errEmpty" | "errTooLong";
type ResultPhase = Extract<Phase, { kind: "result" }>;

// Which address (screens.ts) a phase lives at. "Checking" stays on the form's address.
function screenOfPhase(phase: Phase): Screen {
  if (phase.kind === "welcome") return "welcome";
  if (phase.kind === "number") return "number";
  if (phase.kind === "result") return "result";
  return "form";
}

// Our own history entries carry { semakdulu: true }, so an in-app "Kembali" can simply go back.
type HistoryState = { semakdulu: true; from?: "welcome" | "idle" } | null;
function historyState(): HistoryState {
  const state: unknown = window.history.state;
  return state && typeof state === "object" && "semakdulu" in state ? (state as HistoryState) : null;
}
// A notice above the message box: optional bold title + body.
// Only plain-text entries (not the step list or the count functions).
type TextKey = { [K in keyof Strings]: Strings[K] extends string ? K : never }[keyof Strings];
type Notice = { title?: TextKey; body: TextKey };

const NOTICES = {
  rateLimited: { body: "errRateLimited" },
  network: { body: "errNetwork" },
  server: { body: "errServer" },
  pasteRefused: { title: "pasteHelpTitle", body: "pasteHelp" },
  pasteEmpty: { title: "pasteEmptyTitle", body: "pasteEmpty" },
  imgUnreadable: { title: "imgUnreadableTitle", body: "imgUnreadable" },
  imgUnavailable: { title: "imgUnavailableTitle", body: "imgUnavailable" },
  imgNotImage: { title: "imgNotImageTitle", body: "imgNotImage" },
  qrNotFound: { title: "qrNotFoundTitle", body: "qrNotFound" },
  qrPayment: { title: "qrPaymentTitle", body: "qrPayment" },
  qrWifi: { title: "qrWifiTitle", body: "qrWifi" },
  shared: { title: "sharedTitle", body: "sharedBody" },
} satisfies Record<string, Notice>;

// Language choice is kept on this phone (FR-13). useSyncExternalStore keeps the server render
// ("ms") and the stored choice consistent without a hydration mismatch.
function readLang(): Lang {
  try {
    return localStorage.getItem(LANG_KEY) === "en" ? "en" : "ms";
  } catch {
    return "ms";
  }
}
function subscribeLang(onChange: () => void) {
  window.addEventListener(LANG_EVENT, onChange);
  return () => window.removeEventListener(LANG_EVENT, onChange);
}
function saveLang(lang: Lang) {
  try {
    localStorage.setItem(LANG_KEY, lang);
  } catch {
    // Private browsing: the choice simply isn't remembered.
  }
  window.dispatchEvent(new Event(LANG_EVENT));
}

// A random ID kept on this phone, used only to count unique devices (stored hashed on the server).
function deviceId(): string | undefined {
  try {
    let id = localStorage.getItem(DEVICE_ID_KEY);
    if (!id) {
      id = crypto.randomUUID();
      localStorage.setItem(DEVICE_ID_KEY, id);
    }
    return id;
  } catch {
    return undefined;
  }
}

// start: the screen for the address the page was opened at (app/page.tsx reads ?skrin=), so a
// refresh stays on the same screen.
export function Checker({ start = "welcome" }: { start?: StartScreen }) {
  const lang = useSyncExternalStore(subscribeLang, readLang, () => "ms" as Lang);
  const developer = useSyncExternalStore(subscribeDeveloperDevice, isDeveloperDevice, () => false);
  // Set when this page was opened with ?pembangun=1 / ?pembangun=0 (shown once on the welcome screen).
  const developerChanged = useSyncExternalStore(subscribeDeveloperDevice, developerChange, () => null);
  const [text, setText] = useState("");
  const [phase, setPhase] = useState<Phase>(() =>
    start === "form" ? { kind: "idle" } : start === "number" ? { kind: "number", from: "welcome" } : { kind: "welcome" },
  );
  // The last result, so the browser's Forward button can show it again after going Back.
  const lastResult = useRef<ResultPhase | null>(null);
  const [progressStep, setProgressStep] = useState(0);
  const [fieldProblem, setFieldProblem] = useState<FieldProblem | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const qrRef = useRef<HTMLInputElement>(null);
  const checkRef = useRef<HTMLButtonElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const textSource = useRef<"paste" | "share">("paste");
  // A picture shared into the app (Android Share). It waits for the user's tap: any website can
  // POST to /share, so a shared picture must never start a check (and spend vision budget) by itself.
  const [sharedImage, setSharedImage] = useState<File | null>(null);
  const sharedImageRef = useRef<HTMLButtonElement>(null);
  // "Ada nombor sahaja?": check a phone or account number without a message.
  const [numberInput, setNumberInput] = useState("");
  const [numberError, setNumberError] = useState(false);
  const [numberDone, setNumberDone] = useState<{ kind: NumberKind; copied: boolean } | null>(null);
  const numberRef = useRef<HTMLInputElement>(null);
  const t = UI[lang];

  useEffect(() => {
    if (phase.kind !== "checking") return;
    const t1 = setTimeout(() => setProgressStep(1), 850);
    const t2 = setTimeout(() => setProgressStep(2), 2_300);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, [phase.kind]);

  useEffect(() => () => abortRef.current?.abort(), []);

  // After a paste, move focus to SEMAK: on a phone this closes the keyboard so the button shows.
  function focusCheckButton() {
    setTimeout(() => {
      checkRef.current?.focus();
      checkRef.current?.scrollIntoView({ block: "center", behavior: "smooth" });
    }, 0);
  }

  // Android "Share → SemakDulu" lands on /?shared=1 (see public/sw.js).
  const onShared = useEffectEvent((shared: Shared) => {
    // A shared message or picture skips the welcome screen and lands in the form, ready for SEMAK.
    setPhase({ kind: "idle" });
    if (shared.kind === "image") {
      setSharedImage(shared.file);
      setTimeout(() => {
        sharedImageRef.current?.focus();
        sharedImageRef.current?.scrollIntoView({ block: "center", behavior: "smooth" });
      }, 0);
      return;
    }
    textSource.current = "share";
    setText(shared.text);
    setNotice(NOTICES.shared);
    focusCheckButton();
  });

  useEffect(() => {
    registerServiceWorker();
    // ?pembangun=1 / ?pembangun=0: mark or unmark this device as the developer's (developerDevice.ts).
    applyDeveloperParam();
    // Opened at a result's address (a refresh): the form is shown, so fix the address to match.
    if (screenOfLocation() === "result") window.history.replaceState(null, "", screenUrl("form"));
    if (new URLSearchParams(window.location.search).get("shared") !== "1") return;
    window.history.replaceState(null, "", screenUrl("form"));
    void takeShared().then((shared) => shared && onShared(shared));
  }, []);

  // Browser Back / Forward: show the screen for the new address.
  const onHistoryMove = useEffectEvent(() => {
    const screen = screenOfLocation();
    if (screen === screenOfPhase(phase)) return; // e.g. a "#tanda" jump within the result
    if (phase.kind === "checking") {
      abortRef.current?.abort();
      abortRef.current = null;
    }
    if (screen === "result") {
      if (lastResult.current) setPhase(lastResult.current);
      else {
        window.history.replaceState(historyState(), "", screenUrl("form"));
        setPhase({ kind: "idle" });
      }
    } else if (screen === "number") setPhase({ kind: "number", from: historyState()?.from ?? "welcome" });
    else setPhase({ kind: screen === "form" ? "idle" : "welcome" });
    window.scrollTo(0, 0);
  });

  useEffect(() => {
    const listener = () => onHistoryMove();
    window.addEventListener("popstate", listener);
    return () => window.removeEventListener("popstate", listener);
  }, []);

  // A new screen gets its own history entry (replace: e.g. a language recheck of the same result).
  function showScreen(screen: Screen, mode: "push" | "replace" = "push", from?: "welcome" | "idle") {
    const url = screenUrl(screen);
    const state: HistoryState = { semakdulu: true, ...(from ? { from } : {}) };
    if (mode === "replace") window.history.replaceState(state, "", url);
    else if (window.location.pathname + window.location.search !== url || window.location.hash) {
      window.history.pushState(state, "", url);
    }
  }

  async function paste() {
    setNotice(null);
    try {
      const clip = await navigator.clipboard.readText();
      if (clip.trim()) {
        textSource.current = "paste";
        setText(clip);
        setFieldProblem(null);
        focusCheckButton();
        return;
      }
      setNotice(NOTICES.pasteEmpty);
    } catch {
      // Permission refused or no clipboard API (common on iPhone): show how to paste by hand.
      setNotice(NOTICES.pasteRefused);
    }
    textareaRef.current?.focus();
  }

  // recheckOf: a language switch on the result screen. The same message is checked again in the
  // new language (ILMU writes the explanation in one language only) and keeps the first check's
  // ID, so feedback still attaches to the check that was logged.
  async function submit(
    body: Record<string, unknown>,
    image: boolean,
    recheckOf?: { id: string; text: string },
    checkLang: Lang = lang,
  ) {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setSharedImage(null); // any check started replaces a waiting shared picture
    const qr = body.source === "qr";
    setProgressStep(0);
    setPhase({ kind: "checking", image, qr });
    try {
      const res = await fetch("/api/check", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        // A developer device's checks are answered but not logged (docs/API.md).
        body: JSON.stringify({ ...body, lang: checkLang, deviceId: deviceId(), ...(isDeveloperDevice() ? { developer: true } : {}) }),
        signal: controller.signal,
      });
      if (res.ok) {
        const fresh = (await res.json()) as CheckResponse;
        const result = recheckOf ? { ...fresh, id: recheckOf.id } : fresh;
        // A QR check may come back with the words ilmu-vision read around the code (extractedText),
        // so the result marks those too.
        const checked =
          typeof body.text === "string" && !(qr && result.extractedText) ? body.text : (result.extractedText ?? "");
        const shown: ResultPhase = { kind: "result", result, lang: checkLang, text: checked, qr };
        lastResult.current = shown;
        setPhase(shown);
        showScreen("result", recheckOf ? "replace" : "push");
        window.scrollTo(0, 0);
        // The language was switched while this check ran: check again in the new one.
        const now = readLang();
        if (now !== checkLang && checked) recheck({ result, text: checked, qr }, now);
        return;
      }
      setPhase({ kind: "idle" });
      // A failed recheck leaves the message in the box, so SEMAK tries again in one tap.
      if (recheckOf) setText(recheckOf.text);
      if (res.status === 429) setNotice(NOTICES.rateLimited);
      else if (image && res.status === 415) setNotice(NOTICES.imgNotImage);
      else if (image && (res.status === 413 || res.status === 422)) setNotice(NOTICES.imgUnreadable);
      else if (image && res.status === 503) setNotice(NOTICES.imgUnavailable);
      else if (res.status === 413) setFieldProblem("errTooLong");
      else setNotice(NOTICES.server);
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return;
      setPhase({ kind: "idle" });
      if (recheckOf) setText(recheckOf.text);
      setNotice(NOTICES.network);
    } finally {
      if (abortRef.current === controller) abortRef.current = null;
    }
  }

  // A result is in one language. Switching BM/EN on the result screen checks the same message
  // again in the new language (FR-13).
  function recheck(shown: { result: CheckResponse; text: string; qr?: boolean }, newLang: Lang) {
    textSource.current = "paste";
    // The QR photo isn't sent again, so a stuck-on sticker it showed is carried over (raises only).
    const sticker = shown.qr && shown.result.reasons.some((r) => r.ruleId === QR_STICKER);
    void submit(
      { text: shown.text, source: shown.qr ? "qr" : "paste", recheck: true, ...(sticker ? { qrSticker: true } : {}) },
      false,
      { id: shown.result.id, text: shown.text },
      newLang,
    );
  }

  function chooseLang(code: Lang) {
    saveLang(code);
    if (phase.kind === "result" && phase.lang !== code && phase.text) recheck(phase, code);
  }

  function cancelCheck() {
    abortRef.current?.abort();
    abortRef.current = null;
    setPhase({ kind: "idle" });
  }

  function clearText() {
    setText("");
    setFieldProblem(null);
    setNotice(null);
    textSource.current = "paste";
    textareaRef.current?.focus();
  }

  function checkText() {
    const trimmed = text.trim();
    setNotice(null);
    if (!trimmed) return setFieldProblem("errEmpty");
    if (trimmed.length > MAX_TEXT) return setFieldProblem("errTooLong");
    setFieldProblem(null);
    void submit({ text: trimmed, source: textSource.current }, false);
  }

  // A notice raised from a button lower down: bring it into view, or a phone user wouldn't see it.
  function showNotice(next: Notice) {
    setNotice(next);
    setTimeout(() => document.getElementById("notis")?.scrollIntoView({ block: "center", behavior: "smooth" }), 0);
  }

  // jsQR is large and only needed once a picture is picked, so it downloads then instead of slowing
  // every page load. If the download fails (e.g. offline), carry on as if no QR code was found.
  async function readQr(file: File): Promise<string | null> {
    try {
      const { readQrFromImage } = await import("./scanQr");
      return await readQrFromImage(file);
    } catch {
      return null;
    }
  }

  // Picking a screenshot starts the check straight away (one tap fewer for older users). A QR code
  // inside it (e.g. a "scan to claim" picture) is read on the phone and its link checked too.
  async function checkScreenshot(file: File | undefined) {
    if (fileRef.current) fileRef.current.value = ""; // allow choosing the same file again
    if (!file) return;
    setNotice(null);
    setFieldProblem(null);
    try {
      const found = classifyQr(await readQr(file));
      const qr = found.kind === "link" || found.kind === "text" ? found.text : undefined;
      const image = await toUploadDataUrl(file);
      await submit({ image, source: "screenshot", ...(qr ? { qr } : {}) }, true);
    } catch (err) {
      showNotice(err instanceof NotAnImageError ? NOTICES.imgNotImage : NOTICES.server);
    }
  }

  // "Imbas kod QR": read the code on the phone, then check what it holds. A link or text goes
  // through the normal check, with the photo so ilmu-vision can read the words around the code
  // and spot a stuck-on sticker; a payment or Wi-Fi code gets advice instead, since there is no
  // message or link to check.
  async function checkQr(file: File | undefined) {
    if (qrRef.current) qrRef.current.value = "";
    if (!file) return;
    setNotice(null);
    setFieldProblem(null);
    const content = classifyQr(await readQr(file));
    if (content.kind === "empty") return showNotice(NOTICES.qrNotFound);
    if (content.kind === "payment") return showNotice(NOTICES.qrPayment);
    if (content.kind === "wifi") return showNotice(NOTICES.qrWifi);
    let image: string | undefined;
    try {
      image = await toUploadDataUrl(file); // resized like a screenshot (≤ 1600 px, ≤ 2 MB)
    } catch {
      // Can't prepare the photo: the QR's content is still checked on its own.
    }
    void submit({ text: content.text, source: "qr", ...(image ? { image } : {}) }, false);
  }

  // Shown live under the box, so the user sees which kind it is before tapping.
  const detectedNumber = readNumber(numberInput);

  function openNumberCheck(from: "welcome" | "idle") {
    setNotice(null);
    setNumberError(false);
    setNumberDone(null);
    setPhase({ kind: "number", from });
    showScreen("number", "push", from);
    window.scrollTo(0, 0);
    setTimeout(() => numberRef.current?.focus(), 0);
  }

  function goTo(kind: "welcome" | "idle") {
    setPhase({ kind });
    showScreen(kind === "idle" ? "form" : "welcome");
    window.scrollTo(0, 0);
  }

  // "Kembali": the browser's own Back when the previous entry is ours (keeps history tidy),
  // otherwise (e.g. opened straight at this address) go to `to` in place.
  function goBack(to: "welcome" | "idle") {
    if (historyState()) {
      window.history.back();
      return;
    }
    setPhase({ kind: to });
    showScreen(to === "idle" ? "form" : "welcome", "replace");
    window.scrollTo(0, 0);
  }

  // Like the result screen's button: the police page has no API, so copy the number and open it.
  // Nothing is sent to our server.
  async function checkNumber() {
    const found = readNumber(numberInput);
    if (!found) {
      setNumberError(true);
      numberRef.current?.focus();
      return;
    }
    setNumberError(false);
    // If both copies fail, the number is still in the box to type.
    const copied = copySync(found.digits) || (await copyAsync(found.digits));
    setNumberDone({ kind: found.kind, copied });
    window.open(POLICE_CHECK_URL, "_blank", "noopener,noreferrer");
  }

  // The logo: back to the welcome screen from anywhere. A check in progress is cancelled, and a
  // finished result's message is cleared (as "Semak mesej lain" does); text being typed is kept.
  function goHome() {
    if (phase.kind === "checking") cancelCheck();
    if (phase.kind === "result") {
      setText("");
      textSource.current = "paste";
    }
    setFieldProblem(null);
    setNotice(null);
    goTo("welcome");
  }

  function checkAnother() {
    setText("");
    textSource.current = "paste";
    setFieldProblem(null);
    setNotice(null);
    goTo("idle");
  }

  const numberPanel = (
    <>
      <div className={styles.inputCard}>
        <div className={styles.field}>
          <label htmlFor="nombor" className={styles.label}>
            {t.numberLabel}
          </label>
          <div className={styles.numberWrap}>
            <span className={styles.numberWrapIcon}>
              {detectedNumber?.kind === "account" ? <BankIcon size={24} /> : <PhoneIcon size={24} />}
            </span>
            <input
              id="nombor"
              ref={numberRef}
              className={numberError ? styles.numberInputInvalid : styles.numberInput}
              type="text"
              inputMode="tel"
              autoComplete="off"
              placeholder={t.numberPlaceholder}
              value={numberInput}
              onChange={(e) => {
                setNumberInput(e.target.value);
                setNumberError(false);
                setNumberDone(null);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") void checkNumber();
              }}
              aria-invalid={numberError ? true : undefined}
              aria-describedby={
                numberError ? "ralat-nombor" : [detectedNumber && "jenis-nombor", numberDone && "nota-nombor"].filter(Boolean).join(" ") || undefined
              }
            />
          </div>
          {detectedNumber && !numberError && (
            <p id="jenis-nombor" className={styles.numberKind}>
              {detectedNumber.kind === "phone" ? <PhoneIcon size={20} /> : <BankIcon size={20} />}
              {detectedNumber.kind === "phone" ? t.kindPhone : t.kindAccount}
            </p>
          )}
          {numberError && (
            <p id="ralat-nombor" role="alert" className={styles.fieldError}>
              <CircleAlertIcon />
              {t.numberError}
            </p>
          )}
        </div>
      </div>
      <button type="button" className={`${styles.primary} ${styles.primaryText}`} onClick={() => void checkNumber()}>
        <CopyIcon size={26} />
        {t.numberCheck}
      </button>
      {/* Empty until the button is tapped; kept in place so screen readers announce the note. */}
      <p id="nota-nombor" className={numberDone?.copied ? styles.numberNoteDone : styles.numberNote} role="status">
        {numberDone?.copied && <CheckIcon size={18} />}
        {numberDone && `${numberDone.copied ? `${t.copied} ` : ""}${numberDone.kind === "account" ? t.pickAccount : t.pickPhone}`}
      </p>
    </>
  );

  return (
    <div className={styles.page} lang={lang}>
      <header className={styles.header}>
        <Brand onClick={goHome} label={t.homeAria} />
        <div role="group" aria-label={t.bahasa} className={styles.langToggle}>
          {(["ms", "en"] as const).map((code) => (
            <button
              key={code}
              type="button"
              aria-pressed={lang === code}
              className={lang === code ? styles.langActive : styles.langButton}
              onClick={() => chooseLang(code)}
            >
              {code === "ms" ? "BM" : "EN"}
            </button>
          ))}
        </div>
      </header>

      {phase.kind === "result" && (
        <Result
          result={phase.result}
          lang={phase.lang}
          message={phase.text}
          fromQr={phase.qr}
          developer={developer}
          onCheckAnother={checkAnother}
        />
      )}

      {phase.kind === "welcome" && (
        <main className={`${styles.main} ${styles.welcome}`}>
          <div className={styles.intro}>
            <h1 className={styles.heroTitle}>{t.h1}</h1>
            <p className={styles.lead}>{t.welcomeSub}</p>
          </div>
          {developerChanged !== null && (
            <div role="status" className={styles.notice}>
              <InfoIcon size={28} />
              <p>
                <strong>{developerChanged ? t.devOnTitle : t.devOffTitle}</strong>
                <br />
                {developerChanged ? t.devOn : t.devOff}
              </p>
            </div>
          )}
          <div className={styles.hero}>
            <HeroIllustration />
          </div>
          <ul className={styles.features}>
            <li>
              <span className={styles.featureIcon}>
                <ClockIcon size={24} />
              </span>
              {t.featFast}
            </li>
            <li>
              <span className={styles.featureIcon}>
                <LockIcon size={24} />
              </span>
              {t.featPrivate}
            </li>
            <li>
              <span className={styles.featureIcon}>
                <GiftIcon size={24} />
              </span>
              {t.featFree}
            </li>
          </ul>
          <button type="button" className={`${styles.primary} ${styles.primaryText} ${styles.primaryReady}`} onClick={() => goTo("idle")}>
            {t.start}
            <ArrowRightIcon size={26} />
          </button>
          <button type="button" className={styles.numberLink} onClick={() => openNumberCheck("welcome")}>
            <PhoneIcon size={22} />
            {t.startNumber}
          </button>
          <p className={styles.privacy}>
            <LockIcon size={20} />
            {t.privacy}
          </p>
          <IosInstallHint t={t} />
        </main>
      )}

      {phase.kind === "number" && (
        <main className={`${styles.main} ${styles.narrow}`}>
          <button type="button" className={styles.back} onClick={() => goBack(phase.from)}>
            <ArrowLeftIcon />
            {t.back}
          </button>
          <div className={styles.intro}>
            <h1 className={styles.title}>{t.numberTitle}</h1>
            <p className={styles.lead}>{t.numberSub}</p>
          </div>
          {numberPanel}
          <p className={styles.privacy}>
            <LockIcon size={20} />
            {t.numberPrivacy}
          </p>
        </main>
      )}

      {phase.kind === "checking" && (
        <main className={styles.checking} role="status" aria-live="polite">
          <div className={styles.checkingCard}>
            <CheckingShield ringClassName={styles.ring} />
            <h1 className={styles.title}>{phase.image ? t.checkingImage : phase.qr ? t.checkingQr : t.checking}</h1>
            <p className={styles.muted}>{t.wait}</p>
            <ol className={styles.progressSteps}>
              {[phase.image ? t.stepReadingImg : phase.qr ? t.stepReadingQr : t.stepReadingText, t.stepCheckingLinks, t.stepWritingExplain].map((label, i) => {
                const state = i < progressStep ? "done" : i === progressStep ? "active" : "pending";
                return (
                  <li key={label} className={styles[`progress_${state}`]}>
                    <span className={styles.progressDot} aria-hidden="true">
                      {state === "done" ? <CheckIcon size={16} /> : i + 1}
                    </span>
                    <span>{label}</span>
                  </li>
                );
              })}
            </ol>
            <div className={styles.progressBar} aria-hidden="true">
              <span style={{ width: `${[30, 62, 88][progressStep] ?? 88}%` }} />
            </div>
            <button type="button" className={styles.cancelButton} onClick={cancelCheck}>
              <XIcon size={20} />
              {t.cancel}
            </button>
          </div>
        </main>
      )}

      {phase.kind === "idle" && (
        <main className={`${styles.main} ${styles.form}`}>
          {/* Inside the intro so it sits above the title on a phone and at the top of the left column on a computer. */}
          <div className={styles.intro}>
            <button type="button" className={styles.back} onClick={() => goBack("welcome")}>
              <ArrowLeftIcon />
              {t.back}
            </button>
            <h1 className={styles.title}>{t.h1}</h1>
            <p className={styles.lead}>{t.formSub}</p>
            <section className={styles.howTo} aria-labelledby="cara-guna">
              <h2 id="cara-guna" className={styles.howToTitle}>
                {t.howTo}
              </h2>
              <ol className={styles.steps}>
                {t.steps.map((step) => (
                  <li key={step}>{step}</li>
                ))}
              </ol>
            </section>
          </div>

          {/* Computers: the message box and SEMAK on the right; the other ways (screenshot, number) under
              "Cara guna" on the left, so both columns reach the bottom. Phones: one column in this order. */}
          <div className={styles.formMain}>
            {sharedImage && (
              <>
                <div role="status" className={styles.notice}>
                  <ImageIcon size={28} />
                  <p>
                    <strong>{t.sharedImageTitle}</strong>
                    <br />
                    {t.sharedImageBody}
                  </p>
                </div>
                <button
                  ref={sharedImageRef}
                  type="button"
                  className={`${styles.primary} ${styles.primaryReady}`}
                  onClick={() => void checkScreenshot(sharedImage)}
                >
                  <SearchIcon size={28} />
                  {t.checkSharedImage}
                </button>
              </>
            )}

            {notice && (
              <div id="notis" role="alert" className={styles.notice}>
                <InfoIcon size={28} />
                <p>
                  {notice.title && (
                    <>
                      <strong>{t[notice.title]}</strong>
                      <br />
                    </>
                  )}
                  {t[notice.body]}
                </p>
              </div>
            )}

            <div className={styles.inputCard}>
              {/* Paste comes first: copy in WhatsApp → Tampal → SEMAK, top to bottom (steps above). */}
              <button type="button" className={styles.paste} onClick={paste}>
                <ClipboardIcon size={26} />
                {t.paste}
              </button>

              <div className={styles.field}>
                <div className={styles.fieldHeader}>
                  <label htmlFor="mesej" className={styles.label}>
                    {t.label}
                  </label>
                  {text.length > 0 && (
                    <button type="button" className={styles.clearButton} onClick={clearText} aria-label={t.clearAria}>
                      <XIcon size={18} />
                      {t.clear}
                    </button>
                  )}
                </div>
                <textarea
                  id="mesej"
                  ref={textareaRef}
                  className={fieldProblem || text.trim().length > MAX_TEXT ? styles.textareaInvalid : styles.textarea}
                  placeholder={t.placeholder}
                  value={text}
                  onChange={(e) => {
                    setText(e.target.value);
                    if (fieldProblem) setFieldProblem(null);
                  }}
                  onPaste={() => {
                    // Long-press → Paste (the usual iPhone route): clear help and show SEMAK.
                    textSource.current = "paste";
                    setNotice(null);
                    setFieldProblem(null);
                    focusCheckButton();
                  }}
                  aria-invalid={fieldProblem ? true : undefined}
                  aria-describedby={fieldProblem ? "ralat-mesej" : notice ? "notis" : undefined}
                />
                <div className={styles.fieldMeta}>
                  {text.trim().length > 0 && text.trim().length <= MAX_TEXT ? (
                    <span className={styles.readyCue}>
                      <CheckIcon size={18} />
                      {t.readyToCheck}
                    </span>
                  ) : (
                    <span />
                  )}
                  <span className={text.trim().length > MAX_TEXT ? styles.countOver : styles.count}>
                    {t.charCount(text.length, MAX_TEXT)}
                  </span>
                </div>
                {fieldProblem && (
                  <p id="ralat-mesej" role="alert" className={styles.fieldError}>
                    <CircleAlertIcon />
                    {t[fieldProblem]}
                  </p>
                )}
              </div>
            </div>

            <button
              ref={checkRef}
              type="button"
              className={text.trim().length > 0 ? `${styles.primary} ${styles.primaryReady}` : styles.primary}
              onClick={checkText}
            >
              <SearchIcon size={28} />
              {t.check}
            </button>
          </div>

          <div className={styles.formMore}>
            <p className={styles.or} aria-hidden="true">
              {t.or}
            </p>

            <button type="button" className={styles.secondary} onClick={() => fileRef.current?.click()}>
              <ImageIcon size={26} />
              <span className={styles.secondaryLabels}>
                <span>{t.upload}</span>
                <span className={styles.secondaryHint}>{t.uploadHint}</span>
              </span>
            </button>
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              hidden
              onChange={(e) => void checkScreenshot(e.target.files?.[0])}
            />

            <button type="button" className={styles.secondary} onClick={() => qrRef.current?.click()}>
              <QrIcon size={26} />
              <span className={styles.secondaryLabels}>
                <span>{t.qrScan}</span>
                <span className={styles.secondaryHint}>{t.qrHint}</span>
              </span>
            </button>
            {/* No capture attribute: phones then offer both the camera and the photo library. */}
            <input ref={qrRef} type="file" accept="image/*" hidden onChange={(e) => void checkQr(e.target.files?.[0])} />

            <button type="button" className={styles.numberLink} onClick={() => openNumberCheck("idle")}>
              <PhoneIcon size={22} />
              {t.numberLink}
            </button>

            <p className={styles.privacy}>
              <LockIcon size={20} />
              {t.privacy}
            </p>
          </div>
        </main>
      )}

      <footer className={styles.footer}>
        {/* The result screen already shows this advice under its verdict; don't say it twice. */}
        {phase.kind !== "result" && (
          <>
            {t.footer} <strong>997</strong>.
            <br />
          </>
        )}
        <a href={`/statistik${lang === "en" ? "?lang=en" : ""}`}>{t.statsLink}</a>
      </footer>
    </div>
  );
}
