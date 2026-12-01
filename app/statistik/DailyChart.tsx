"use client";

import { useState } from "react";
import { STATS, VERDICT_TEXT } from "@/lib/i18n";
import type { DayCount } from "@/lib/stats";
import type { Lang, Verdict } from "@/lib/types";
import { ChevronDownIcon, CircleAlertIcon, InfoIcon, TriangleAlertIcon } from "../_components/icons";
import styles from "./statistik.module.css";

// Stacked columns, one per day (dataviz skill): 2px surface gaps, rounded data-ends, value on the
// cap, legend with icon + word, a readout line for the chosen day, and a table view. No library.
// The readout sits above the scrolling plot instead of a pop-up: the plot scrolls sideways on
// phones (up to 21 days), and a scroll box clips anything that pops out of it.
const ORDER: Verdict[] = ["tiada_tanda", "berhati_hati", "bahaya"]; // bottom → top
const SEGMENT_CLASS: Record<Verdict, string> = {
  bahaya: styles.segBahaya,
  berhati_hati: styles.segBerhati,
  tiada_tanda: styles.segTiada,
};

function VerdictIcon({ verdict }: { verdict: Verdict }) {
  if (verdict === "bahaya") return <TriangleAlertIcon size={18} />;
  if (verdict === "berhati_hati") return <CircleAlertIcon size={18} />;
  return <InfoIcon size={18} />;
}

function niceMax(n: number): number {
  if (n <= 5) return 5;
  const step = 10 ** Math.floor(Math.log10(n));
  return Math.ceil(n / step) * step;
}

function dayLabel(date: string, lang: Lang): string {
  return new Intl.DateTimeFormat(lang === "ms" ? "ms-MY" : "en-MY", { day: "numeric", month: "short", timeZone: "UTC" }).format(
    new Date(`${date}T00:00:00Z`),
  );
}

export function DailyChart({ days, lang }: { days: DayCount[]; lang: Lang }) {
  const t = STATS[lang];
  const max = niceMax(Math.max(0, ...days.map((d) => d.total)));
  const label = (v: Verdict) => VERDICT_TEXT[lang][v].label;
  // Starts on the latest day with checks, so the line is never empty.
  const [active, setActive] = useState(() => Math.max(0, days.findLastIndex((d) => d.total > 0)));
  const shown = days[active];

  return (
    <figure className={styles.chartFigure}>
      <ul className={styles.legend} aria-label={t.summary}>
        {[...ORDER].reverse().map((v) => (
          <li key={v}>
            <span className={`${styles.swatch} ${SEGMENT_CLASS[v]}`} aria-hidden="true" />
            <VerdictIcon verdict={v} />
            {label(v)}
          </li>
        ))}
      </ul>

      {shown && (
        <p className={styles.readout} aria-live="polite">
          <strong>
            {dayLabel(shown.date, lang)} · {t.totalCol} {shown.total}
          </strong>
          {[...ORDER].reverse().map((v) => (
            <span key={v} className={styles.readoutItem}>
              <span className={`${styles.swatch} ${SEGMENT_CLASS[v]}`} aria-hidden="true" />
              {label(v)}: {shown[v]}
            </span>
          ))}
        </p>
      )}

      <div className={styles.chartScroll}>
        <div className={styles.plot} role="img" aria-label={t.chartLabel}>
          <div className={styles.grid} aria-hidden="true">
            {[max, max / 2, 0].map((tick) => (
              <span key={tick} className={styles.gridLine}>
                <span className={styles.tick}>{tick}</span>
              </span>
            ))}
          </div>
          <ol className={styles.columns}>
            {days.map((day, i) => (
              <li
                key={day.date}
                className={i === active ? `${styles.column} ${styles.columnActive}` : styles.column}
                tabIndex={0}
                aria-label={`${dayLabel(day.date, lang)}: ${day.total}`}
                onMouseEnter={() => setActive(i)}
                onFocus={() => setActive(i)}
                onClick={() => setActive(i)}
              >
                <span className={styles.stack} style={{ height: `${(day.total / max) * 100}%` }}>
                  {day.total > 0 && <span className={styles.capValue}>{day.total}</span>}
                  {ORDER.filter((v) => day[v] > 0).map((v) => (
                    <span key={v} className={SEGMENT_CLASS[v]} style={{ flexGrow: day[v] }} />
                  ))}
                </span>
                <span className={styles.dayLabel}>{dayLabel(day.date, lang)}</span>
              </li>
            ))}
          </ol>
        </div>
      </div>

      <details className={styles.tableDetails}>
        <summary className={styles.tableSummary}>
          <span>{t.tableShow}</span>
          <ChevronDownIcon size={20} />
        </summary>
        <table className={styles.table}>
          <thead>
            <tr>
              <th scope="col">{t.date}</th>
              {[...ORDER].reverse().map((v) => (
                <th key={v} scope="col">
                  {label(v)}
                </th>
              ))}
              <th scope="col">{t.totalCol}</th>
            </tr>
          </thead>
          <tbody>
            {days.map((day) => (
              <tr key={day.date}>
                <th scope="row">{dayLabel(day.date, lang)}</th>
                <td>{day.bahaya}</td>
                <td>{day.berhati_hati}</td>
                <td>{day.tiada_tanda}</td>
                <td>{day.total}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}
