"use client";

import { useSyncExternalStore } from "react";
import type { UI } from "@/lib/i18n";
import styles from "./Checker.module.css";
import { SafariShareIcon } from "./icons";

// iPhone has no install prompt and no Share Target (FR-06), so Safari users get a one-time tip on
// adding SemakDulu to the home screen. Hidden once installed or dismissed on this phone.
const DISMISSED_KEY = "semakdulu.iosHintDismissed";
const EVENT = "semakdulu-ios-hint";

function shouldShow(): boolean {
  try {
    const ios = /iPhone|iPad|iPod/.test(navigator.userAgent);
    const installed =
      (navigator as Navigator & { standalone?: boolean }).standalone === true ||
      window.matchMedia("(display-mode: standalone)").matches;
    return ios && !installed && localStorage.getItem(DISMISSED_KEY) !== "1";
  } catch {
    return false;
  }
}

function subscribe(onChange: () => void) {
  window.addEventListener(EVENT, onChange);
  return () => window.removeEventListener(EVENT, onChange);
}

function dismiss() {
  try {
    localStorage.setItem(DISMISSED_KEY, "1");
  } catch {
    // Private browsing: it shows again next visit.
  }
  window.dispatchEvent(new Event(EVENT));
}

export function IosInstallHint({ t }: { t: (typeof UI)["ms" | "en"] }) {
  const show = useSyncExternalStore(subscribe, shouldShow, () => false);
  if (!show) return null;
  return (
    <aside className={styles.notice}>
      <SafariShareIcon size={28} />
      <div className={styles.hintBody}>
        <p>
          <strong>{t.iosHintTitle}</strong>
          <br />
          {t.iosHint}
        </p>
        <button type="button" className={styles.hintClose} onClick={dismiss}>
          {t.close}
        </button>
      </div>
    </aside>
  );
}
