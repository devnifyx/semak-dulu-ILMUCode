import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { STATS, VERDICT_TEXT } from "@/lib/i18n";
import { getStats } from "@/lib/stats";
import type { Lang, Verdict } from "@/lib/types";
import { Brand } from "../_components/Brand";
import { CircleAlertIcon, InfoIcon, TriangleAlertIcon } from "../_components/icons";
import { DailyChart } from "./DailyChart";
import { DeviceId } from "./DeviceId";
import styles from "./statistik.module.css";

// Public, judge-facing usage page (FR-08). Aggregates only: never individual checks, domains or devices.
export const metadata: Metadata = {
  title: "Statistik penggunaan · SemakDulu",
  description: "Berapa ramai pengguna sebenar menyemak mesej dengan SemakDulu.",
};

export default function StatistikPage({ searchParams }: PageProps<"/statistik">) {
  return (
    <Suspense fallback={<div className={styles.page} />}>
      <StatsContent searchParams={searchParams} />
    </Suspense>
  );
}

const TILE_ICON: Record<Verdict, React.ReactNode> = {
  bahaya: <TriangleAlertIcon size={22} />,
  berhati_hati: <CircleAlertIcon size={22} />,
  tiada_tanda: <InfoIcon size={22} />,
};
const TILE_CLASS: Record<Verdict, string> = {
  bahaya: styles.tileBahaya,
  berhati_hati: styles.tileBerhati,
  tiada_tanda: styles.tileTiada,
};
const TILE_ACCENT: Record<Verdict, string> = {
  bahaya: styles.tileAccentBahaya,
  berhati_hati: styles.tileAccentBerhati,
  tiada_tanda: styles.tileAccentTiada,
};

async function StatsContent({ searchParams }: { searchParams: PageProps<"/statistik">["searchParams"] }) {
  const params = await searchParams;
  const lang: Lang = params.lang === "en" ? "en" : "ms";
  const t = STATS[lang];
  const stats = await getStats();

  return (
    <div className={styles.page} lang={lang}>
      <div className={styles.container}>
        <header className={styles.header}>
          <Brand href="/" />
          <div className={styles.headerActions}>
            <nav aria-label="Bahasa / Language" className={styles.langToggle}>
              <Link href="/statistik" aria-current={lang === "ms" ? "true" : undefined} className={lang === "ms" ? styles.langActive : styles.langLink}>
                BM
              </Link>
              <Link href="/statistik?lang=en" aria-current={lang === "en" ? "true" : undefined} className={lang === "en" ? styles.langActive : styles.langLink}>
                EN
              </Link>
            </nav>
            <Link href="/" className={styles.tryIt}>
              {t.tryIt}
            </Link>
          </div>
        </header>

        <div className={styles.intro}>
          <h1 className={styles.title}>{t.title}</h1>
          <p className={styles.sub}>{t.sub}</p>
        </div>

        {typeof stats === "object" ? (
          <>
            <section aria-label={t.summary} className={styles.tiles}>
              <div className={`${styles.tile} ${styles.tileAccentPrimary}`}>
                <span className={styles.tileLabel}>{t.total}</span>
                <span className={styles.tileValue}>{stats.total}</span>
              </div>
              <div className={`${styles.tile} ${styles.tileAccentPrimary}`}>
                <span className={styles.tileLabel}>{t.devices}</span>
                <span className={styles.tileValue}>{stats.devices}</span>
              </div>
              <div className={styles.tile}>
                <span className={styles.tileLabel}>{t.helpful}</span>
                <span className={styles.tileValue}>{stats.helpfulPct === null ? "—" : `${stats.helpfulPct}%`}</span>
                {stats.helpfulPct === null && <span className={styles.tileNote}>{t.noFeedback}</span>}
              </div>
              {(["bahaya", "berhati_hati", "tiada_tanda"] as const).map((v) => (
                <div key={v} className={`${styles.tile} ${TILE_ACCENT[v]}`}>
                  <span className={`${styles.tileLabel} ${TILE_CLASS[v]}`}>
                    {TILE_ICON[v]}
                    {VERDICT_TEXT[lang][v].label}
                  </span>
                  <span className={styles.tileValue}>{stats.byVerdict[v]}</span>
                </div>
              ))}
            </section>

            <section className={styles.section}>
              <h2 className={styles.h2}>{t.perDay}</h2>
              <DailyChart days={stats.days} lang={lang} />
              <p className={styles.muted}>{t.updated}</p>
            </section>
          </>
        ) : (
          <p className={styles.noData}>
            <InfoIcon />
            {stats === "error" ? t.loadError : t.noData}
          </p>
        )}

        <section className={styles.lists}>
          <div className={styles.card}>
            <h2 className={styles.h2Small}>{t.stored}</h2>
            <ul>
              {t.storedItems.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </div>
          <div className={styles.card}>
            <h2 className={styles.h2Small}>{t.notStored}</h2>
            <ul>
              {t.notStoredItems.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </div>
        </section>

        <footer className={styles.footer}>
          {t.footer}
          {params.peranti === "1" && <DeviceId label={t.deviceId} />}
        </footer>
      </div>
    </div>
  );
}
