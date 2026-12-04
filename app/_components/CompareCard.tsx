"use client";

import { useEffect, useState } from "react";
import { UI } from "@/lib/i18n";
import type { CheckResponse, CompareResult, Lang } from "@/lib/types";
import { GlobeIcon, ImageIcon, ShieldXIcon } from "./icons";
import styles from "./CompareCard.module.css";
import resultStyles from "./Result.module.css";

type Offer = NonNullable<CheckResponse["compare"]>;

// One request per signed link for this tab's life: switching BM/EN rechecks the same message, and
// the pictures shouldn't be taken (and paid for) twice.
const requests = new Map<string, Promise<CompareResult | null>>();

function requestCompare(offer: Offer): Promise<CompareResult | null> {
  let pending = requests.get(offer.token);
  if (!pending) {
    pending = fetch("/api/compare", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(offer),
      signal: AbortSignal.timeout(65_000),
    })
      .then((res) => (res.ok ? (res.json() as Promise<CompareResult>) : null))
      .catch(() => null);
    requests.set(offer.token, pending);
  }
  return pending;
}

// "Bandingkan laman": loads by itself under the verdict, which is already on screen and doesn't
// change. The message is the address, not the look: a copied page can look exactly like the real
// one. Both pictures are plain images (never links), sent by our server as data URLs.
// The parent gives it key={offer.token}, so a different link starts again from "loading".
export function CompareCard({ offer, lang, className }: { offer: Offer; lang: Lang; className: string }) {
  const t = UI[lang];
  const [state, setState] = useState<{ done: false } | { done: true; result: CompareResult | null }>({ done: false });

  useEffect(() => {
    let live = true;
    void requestCompare(offer).then((result) => {
      if (live) setState({ done: true, result });
    });
    return () => {
      live = false;
    };
  }, [offer]);

  const result = state.done ? state.result : null;
  const page = result?.page;
  const official = result && !result.page.official ? result.official : null;

  return (
    <section className={`${resultStyles.card} ${className}`} aria-busy={!state.done}>
      <h2 className={resultStyles.cardHead}>
        <span className={resultStyles.headIcon}>
          <ImageIcon size={22} />
        </span>
        {t.compareH}
      </h2>

      {!state.done && (
        <>
          <p className={styles.loading} role="status">
            <span className={styles.spinner} aria-hidden="true" />
            {t.compareLoading}
          </p>
          <div className={styles.shots} aria-hidden="true">
            <div className={styles.skeleton} />
            <div className={styles.skeleton} />
          </div>
        </>
      )}

      {state.done && !page?.image && (
        <p className={styles.notice} role="status">
          {page?.gone ? t.compareGone : t.compareFailed}
        </p>
      )}

      {result && page?.image && (
        <>
          {result.ilmuBrand && !page.official && (
            <p className={styles.ilmu}>
              {/* "also" when the check had already matched the same brand from the message or link. */}
              {offer.site && official?.name === result.ilmuBrand
                ? t.compareIlmuToo(result.ilmuBrand)
                : t.compareIlmu(result.ilmuBrand)}
            </p>
          )}
          {result.asksDetails && <p className={styles.asks}>{t.compareAsks}</p>}

          {page.official ? (
            <p className={styles.notice}>{t.compareToOfficial}</p>
          ) : official ? (
            <>
              <p className={styles.look}>{t.compareLook}</p>
              <ul className={styles.addresses}>
                <li className={styles.addressFake}>
                  <ShieldXIcon size={24} />
                  <span>
                    <span className={styles.addressHost}>{page.host}</span>
                    <span className={styles.addressLabel}>{t.compareNotOfficial(official.name)}</span>
                  </span>
                </li>
                <li className={styles.addressReal}>
                  <GlobeIcon size={24} />
                  <span>
                    <span className={styles.addressHost}>{official.site}</span>
                    <span className={styles.addressLabel}>{t.compareOfficialOf(official.name)}</span>
                  </span>
                </li>
              </ul>
            </>
          ) : (
            !result.asksDetails && <p className={styles.notice}>{t.compareNoBrand}</p>
          )}

          <div className={official?.image ? styles.shots : styles.shotsOne}>
            <figure className={styles.shot}>
              <figcaption className={official && !page.official ? styles.badgeFake : styles.badgePage}>
                {official && !page.official ? t.compareFake : t.compareInLink}
              </figcaption>
              {/* eslint-disable-next-line @next/next/no-img-element -- a data URL from our own API */}
              <img
                className={official && !page.official ? styles.imageFake : styles.image}
                src={page.image}
                alt={t.compareAltPage(page.host)}
                draggable={false}
              />
            </figure>
            {official?.image && (
              <figure className={styles.shot}>
                <figcaption className={styles.badgeReal}>{t.compareReal}</figcaption>
                {/* eslint-disable-next-line @next/next/no-img-element -- a data URL from our own API */}
                <img className={styles.imageReal} src={official.image} alt={t.compareAltReal(official.site)} draggable={false} />
              </figure>
            )}
          </div>
          <p className={resultStyles.note}>{t.comparePicNote}</p>
        </>
      )}
    </section>
  );
}
