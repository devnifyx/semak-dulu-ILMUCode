"use client";

import { useState } from "react";
import type { UI } from "@/lib/i18n";
import { CheckIcon, ThumbsDownIcon, ThumbsUpIcon } from "./icons";
import styles from "./Result.module.css";

// FR-15: "Was this helpful?" then an optional "Was it really a scam?" (accuracy evidence for
// /statistik and the eval). Feedback is best-effort: the user always sees thanks.
type Answer = boolean | null;

async function send(checkId: string, body: { helpful?: boolean; actuallyScam?: boolean }) {
  try {
    await fetch("/api/feedback", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ checkId, ...body }),
    });
  } catch {
    // Offline or blocked: feedback is optional, so we don't bother the user.
  }
}

function Choice({
  label,
  icon,
  pressed,
  onClick,
}: {
  label: string;
  icon?: React.ReactNode;
  pressed: boolean;
  onClick: () => void;
}) {
  return (
    <button type="button" aria-pressed={pressed} className={pressed ? styles.choiceOn : styles.choice} onClick={onClick}>
      {icon}
      {label}
    </button>
  );
}

// record: false on a developer device, whose check wasn't logged; the buttons still respond.
// Answers can be changed freely; nothing is sent until "Hantar", which sends both in one request.
export function Feedback({ checkId, t, record }: { checkId: string; t: (typeof UI)["ms" | "en"]; record: boolean }) {
  const [helpful, setHelpful] = useState<Answer>(null);
  const [scam, setScam] = useState<Answer>(null);
  const [sent, setSent] = useState(false);

  function submit() {
    if (helpful === null) return;
    if (record) void send(checkId, { helpful, ...(scam !== null ? { actuallyScam: scam } : {}) });
    setSent(true);
  }

  return (
    <section className={styles.card} aria-labelledby="maklum-balas">
      <h2 id="maklum-balas" className={styles.h2Small}>
        {t.feedbackH}
      </h2>
      {sent ? (
        <p className={styles.noteSuccess} role="status">
          <CheckIcon size={18} />
          {t.thanks}
        </p>
      ) : (
        <>
          <div className={styles.choices}>
            <Choice label={t.yes} icon={<ThumbsUpIcon size={22} />} pressed={helpful === true} onClick={() => setHelpful(true)} />
            <Choice label={t.no} icon={<ThumbsDownIcon size={22} />} pressed={helpful === false} onClick={() => setHelpful(false)} />
          </div>
          {helpful !== null && (
            <>
              <p className={styles.text}>
                {t.scamQ} <span className={styles.muted}>{t.optional}</span>
              </p>
              <div className={styles.choices}>
                <Choice label={t.scamYes} pressed={scam === true} onClick={() => setScam(scam === true ? null : true)} />
                <Choice label={t.scamNo} pressed={scam === false} onClick={() => setScam(scam === false ? null : false)} />
              </div>
              <button type="button" className={styles.submit} onClick={submit}>
                {t.feedbackSubmit}
              </button>
            </>
          )}
        </>
      )}
    </section>
  );
}
