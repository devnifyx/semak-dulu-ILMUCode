import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { STATS, VERDICT_TEXT } from "@/lib/i18n";
import { getStats } from "@/lib/stats";
import type { Lang, Verdict } from "@/lib/types";
import { Brand } from "../_components/Brand";
import {
  CheckIcon,
  CircleAlertIcon,
  DatabaseIcon,
  InfoIcon,
  SearchIcon,
  ShieldXIcon,
  ThumbsUpIcon,
  TriangleAlertIcon,
  UserIcon,
  XIcon,
} from "../_components/icons";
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
const TILE_ICON_CLASS: Record<Verdict, string> = {
  bahaya: styles.tileIconBahaya,
  berhati_hati: styles.tileIconBerhati,
  tiada_tanda: styles.tileIconTiada,
};

function Tile({ icon, iconClass, label, labelClass, value, note }: {
  icon: React.ReactNode;
  iconClass: string;
  label: string;
  labelClass?: string;
  value: React.ReactNode;
  note?: string;
}) {
  return (
    <div className={styles.tile}>
      <span className={styles.tileTop}>
        <span className={iconClass}>{icon}</span>
        <span className={labelClass ? `${styles.tileLabel} ${labelClass}` : styles.tileLabel}>{label}</span>
      </span>
      <span className={styles.tileValue}>{value}</span>
      {note && <span className={styles.tileNote}>{note}</span>}
    </div>
  );
}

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
              <Tile icon={<SearchIcon size={22} />} iconClass={styles.tileIcon} label={t.total} value={stats.total} />
              <Tile icon={<UserIcon size={22} />} iconClass={styles.tileIcon} label={t.devices} value={stats.devices} />
              <Tile
                icon={<ThumbsUpIcon size={22} />}
                iconClass={styles.tileIcon}
                label={t.helpful}
                value={stats.helpfulPct === null ? "—" : `${stats.helpfulPct}%`}
                note={stats.helpfulPct === null ? t.noFeedback : undefined}
              />
              {(["bahaya", "berhati_hati", "tiada_tanda"] as const).map((v) => (
                <Tile
                  key={v}
                  icon={TILE_ICON[v]}
                  iconClass={TILE_ICON_CLASS[v]}
                  label={VERDICT_TEXT[lang][v].label}
                  labelClass={TILE_CLASS[v]}
                  value={stats.byVerdict[v]}
                />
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
            <h2 className={styles.cardHead}>
              <span className={styles.tileIcon}>
                <DatabaseIcon size={22} />
              </span>
              {t.stored}
            </h2>
            <ul className={styles.ticks}>
              {t.storedItems.map((item) => (
                <li key={item}>
                  <CheckIcon size={20} />
                  {item}
                </li>
              ))}
            </ul>
          </div>
          <div className={styles.card}>
            <h2 className={styles.cardHead}>
              <span className={styles.tileIconBahaya}>
                <ShieldXIcon size={22} />
              </span>
              {t.notStored}
            </h2>
            <ul className={styles.crosses}>
              {t.notStoredItems.map((item) => (
                <li key={item}>
                  <XIcon size={20} />
                  {item}
                </li>
              ))}
            </ul>
          </div>
        </section>

        <footer className={styles.footer}>
          {t.footer}
          {params.peranti === "1" && <DeviceId label={t.deviceId} developerLabel={t.deviceDeveloper} />}
        </footer>
      </div>
    </div>
  );
}
