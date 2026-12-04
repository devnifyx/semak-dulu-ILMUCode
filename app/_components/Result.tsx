"use client";

import { useEffect, useRef, useState } from "react";
import { UI, VERDICT_TEXT } from "@/lib/i18n";
import { markSegments } from "@/lib/highlight";
import { POLICE_CHECK_URL } from "@/lib/numberCheck";
import { LINK_SIGNAL_BY_ID } from "@/lib/links/signals";
import type { CheckResponse, Lang, Verdict } from "@/lib/types";
import { copyAsync, copySync } from "./copyNow";
import { CompareCard } from "./CompareCard";
import { Feedback } from "./Feedback";
import {
  ArrowDownIcon,
  ArrowLeftIcon,
  BankIcon,
  CheckIcon,
  ChevronDownIcon,
  CircleAlertIcon,
  CopyIcon,
  GlobeIcon,
  InfoIcon,
  LinkIcon,
  ListCheckIcon,
  MessageIcon,
  PhoneIcon,
  TriangleAlertIcon,
} from "./icons";
import styles from "./Result.module.css";
import { ListenButton, ShareButton } from "./ResultActions";


const BANNER: Record<Verdict, string> = {
  bahaya: styles.bannerBahaya,
  berhati_hati: styles.bannerBerhati,
  tiada_tanda: styles.bannerTiada,
};

// Icon circles and ticks follow the verdict: red, amber, or the app's blue (never green).
const TONE: Record<Verdict, string> = {
  bahaya: styles.toneBahaya,
  berhati_hati: styles.toneBerhati,
  tiada_tanda: styles.toneTiada,
};

function CardHead({ icon, children }: { icon: React.ReactNode; children: React.ReactNode }) {
  return (
    <h2 className={styles.cardHead}>
      <span className={styles.headIcon}>{icon}</span>
      {children}
    </h2>
  );
}

// Colour + icon + word, never colour alone (FR-02). Grey, not green, for "no red flags".
function VerdictIcon({ verdict }: { verdict: Verdict }) {
  if (verdict === "bahaya") return <TriangleAlertIcon size={52} />;
  if (verdict === "berhati_hati") return <CircleAlertIcon size={52} />;
  return <InfoIcon size={52} />;
}

export function Result({
  result,
  lang,
  message,
  fromQr,
  developer,
  onCheckAnother,
}: {
  result: CheckResponse;
  lang: Lang;
  // The message that was checked (or the text read from the screenshot), kept only in this tab.
  message: string;
  // The check was of a scanned QR code: its link is "in the QR code", not "in the message".
  fromQr?: boolean;
  // A developer device (?pembangun=1): its check wasn't logged, so feedback has nothing to attach to.
  developer: boolean;
  onCheckAnother: () => void;
}) {
  const t = UI[lang];
  const v = VERDICT_TEXT[lang][result.verdict];
  const headingRef = useRef<HTMLHeadingElement>(null);
  const [copiedNumber, setCopiedNumber] = useState<string | null>(null);
  // The words that set off a rule, plus any flagged link, marked in the user's own message.
  const segments = markSegments(message, [
    ...(result.highlights ?? []),
    ...result.links.filter((l) => l.flags.length > 0).map((l) => l.url),
  ]);
  const hasMarks = segments.some((s) => s.marked);
  const showExtracted = Boolean(result.extractedText) && !hasMarks;
  // Warning signs, links or screenshot text go in the right-hand column on a computer. With none of
  // them (e.g. "Tiada tanda") the feedback card moves there, so the result still fills the width.
  const hasSide = result.reasons.length > 0 || result.links.length > 0 || showExtracted;
  const feedback = (
    <div className={styles.o7}>
      <Feedback checkId={result.id} t={t} record={!developer} />
    </div>
  );
  const numbers = [
    ...result.accounts.map((n) => ({ ...n, kind: "account" as const })),
    ...result.phones.map((n) => ({ ...n, kind: "phone" as const })),
  ];

  // What was found, at a glance: the result runs to several screens. Each item jumps to its section.
  const summary = [
    { href: "#tanda", count: result.reasons.length, label: t.summarySigns(result.reasons.length) },
    { href: "#pautan", count: result.links.length, label: t.summaryLinks(result.links.length) },
    { href: "#nombor", count: numbers.length, label: t.summaryNumbers(numbers.length) },
  ].filter((item) => item.count > 0);

  // Move focus to the verdict so screen readers announce it straight away.
  useEffect(() => headingRef.current?.focus(), []);

  // The police page has no API and asks for a typed picture code: copy the number for the user,
  // then open the page so they can paste it in.
  async function openNumberCheck(raw: string) {
    // If both copies fail, the number is still on screen to type.
    if (copySync(raw) || (await copyAsync(raw))) setCopiedNumber(raw);
    window.open(POLICE_CHECK_URL, "_blank", "noopener,noreferrer");
  }

  return (
    <main className={`${styles.result} ${TONE[result.verdict]}`} lang={lang}>
      <button type="button" className={styles.back} onClick={onCheckAnother}>
        <ArrowLeftIcon />
        {t.again}
      </button>

      <section className={BANNER[result.verdict]} aria-labelledby="keputusan">
        <div className={styles.bannerTop}>
          <VerdictIcon verdict={result.verdict} />
          <h1 id="keputusan" ref={headingRef} tabIndex={-1} className={styles.verdict}>
            {v.label}
          </h1>
        </div>
        <p className={styles.verdictSub}>{v.sub}</p>
      </section>

      {/* Right under the verdict, so nobody reads the result as a guarantee. */}
      <aside className={styles.disclaimer}>
        <InfoIcon />
        <p>
          {t.disclaimer} <strong>997</strong>.
        </p>
      </aside>

      {summary.length > 0 && (
        <nav aria-label={t.summaryLabel} className={styles.summary}>
          {summary.map(({ href, label }) => (
            <a key={href} href={href} className={styles.summaryItem}>
              {label}
              <ArrowDownIcon size={16} />
            </a>
          ))}
        </nav>
      )}

      <div className={styles.quickActions}>
        <ListenButton result={result} lang={lang} t={t} />
        <ShareButton result={result} lang={lang} t={t} />
      </div>

      {/* Phones: one column in reading order (the o1–o9 classes). Computers: explanation and
          advice on the left, warning signs and links on the right. */}
      <div className={styles.columns}>
        <div className={styles.colMain}>
          <section className={`${styles.card} ${styles.o1}`}>
            <CardHead icon={<MessageIcon size={22} />}>{t.whatHappening}</CardHead>
            <p className={styles.text}>{result.explanation}</p>
          </section>

          {result.tips.length > 0 && (
            <section className={`${styles.card} ${styles.o2}`}>
              <CardHead icon={<ListCheckIcon size={22} />}>{t.whatToDo}</CardHead>
              <ol className={styles.tips}>
                {result.tips.map((tip) => (
                  <li key={tip}>
                    <span className={styles.tick}>
                      <CheckIcon size={20} />
                    </span>
                    <span>{tip}</span>
                  </li>
                ))}
              </ol>
              {result.verdict === "bahaya" && (
                <div className={styles.callWrap}>
                  <a href="tel:997" className={styles.call}>
                    <PhoneIcon />
                    {t.callNsrc}
                  </a>
                  <p className={styles.note}>{t.nsrcHelp}</p>
                </div>
              )}
            </section>
          )}

          {numbers.length > 0 && (
            <section id="nombor" className={`${styles.card} ${styles.o5}`}>
              <CardHead icon={<PhoneIcon size={22} />}>{t.numbersH}</CardHead>
              <p className={styles.text}>{t.numbersDesc}</p>
              {numbers.map((number) => {
                const isCopied = copiedNumber === number.raw;
                return (
                  <div key={number.raw} className={styles.accountBlock}>
                    <div className={styles.account}>
                      {number.kind === "account" ? <BankIcon size={26} /> : <PhoneIcon size={26} />}
                      <span>{number.masked}</span>
                    </div>
                    {/* The number is shown just above; the label names it for screen readers. */}
                    <button
                      type="button"
                      className={styles.numberCheck}
                      onClick={() => void openNumberCheck(number.raw)}
                      aria-label={numbers.length === 1 ? undefined : t.numberCheckFor(number.masked)}
                    >
                      <CopyIcon size={22} />
                      {t.numberCheck}
                    </button>
                    <p className={isCopied ? styles.noteSuccess : styles.note} role="status">
                      {isCopied && <CheckIcon size={18} />}
                      {isCopied ? t.copied : t.numberWillCopy} {number.kind === "account" ? t.pickAccount : t.pickPhone}
                    </p>
                  </div>
                );
              })}
            </section>
          )}

          {hasSide && feedback}
        </div>
        {!hasSide && <div className={styles.colSide}>{feedback}</div>}
        {hasSide && (
          <div className={styles.colSide}>
            {result.reasons.length > 0 && (
              <section id="tanda" className={`${styles.section} ${styles.o3}`}>
                <CardHead icon={<TriangleAlertIcon size={22} />}>{t.signsFound}</CardHead>
                {hasMarks && (
                  <figure className={styles.markedFigure}>
                    {/* The user's own message, as plain text: links in it are never clickable. */}
                    <blockquote className={styles.marked} lang="ms">
                      {segments.map((s, i) =>
                        s.marked ? (
                          <mark key={i} className={result.verdict === "bahaya" ? styles.mark : styles.markBerhati}>
                            {s.text}
                          </mark>
                        ) : (
                          <span key={i}>{s.text}</span>
                        ),
                      )}
                    </blockquote>
                    <figcaption className={styles.note}>{t.markedNote}</figcaption>
                  </figure>
                )}
                <ul className={styles.reasons}>
                  {result.reasons.map((reason) => (
                    <li key={reason.ruleId} className={result.verdict === "bahaya" ? styles.reason : styles.reasonBerhati}>
                      <span className={result.verdict === "bahaya" ? styles.reasonIcon : styles.reasonIconBerhati}>
                        <VerdictIcon verdict={result.verdict === "tiada_tanda" ? "berhati_hati" : result.verdict} />
                      </span>
                      <div>
                        <strong>{reason.title}</strong>
                        <br />
                        <span className={styles.muted}>{reason.detail}</span>
                      </div>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {result.links.length > 0 && (
              <section id="pautan" className={`${styles.card} ${styles.o4}`}>
                <CardHead icon={<LinkIcon size={22} />}>{fromQr ? t.linksHQr : t.linksH}</CardHead>
                <p className={styles.linksWarn}>{t.linksWarn}</p>
                {/* Shown as plain text, never as links (SECURITY.md §6.3). */}
                {result.links.map((link) => (
                  <div key={link.url} className={styles.link}>
                    <div className={styles.linkRow}>
                      <LinkIcon size={20} />
                      <span className={styles.linkText}>{link.url}</span>
                    </div>
                    {link.finalUrl && (
                      <p className={styles.linkFinal}>
                        {t.finalUrl}
                        <span className={styles.linkBox}>{link.finalUrl}</span>
                      </p>
                    )}
                    {link.flags.length > 0 && (
                      <div className={styles.chips}>
                        {link.flags.map((flag) => {
                          const signal = LINK_SIGNAL_BY_ID.get(flag);
                          return signal ? (
                            <span key={flag} className={result.verdict === "bahaya" ? styles.chip : styles.chipBerhati}>
                              {signal.chip[lang]}
                            </span>
                          ) : null;
                        })}
                      </div>
                    )}
                    {link.official && (
                      <p className={styles.official}>
                        <GlobeIcon size={22} />
                        <span>
                          {t.officialSite(link.official.name)}
                          <br />
                          <strong>{link.official.site}</strong>
                        </span>
                      </p>
                    )}
                  </div>
                ))}
              </section>
            )}

            {/* Pictures of the link's page and the real site; loads by itself after the verdict. */}
            {result.compare && (
              <CompareCard key={result.compare.token} offer={result.compare} lang={lang} className={styles.o4} />
            )}

            {showExtracted && (
              // Open on "Tiada tanda": the verdict rests on what ilmu-vision read, so the user should see it
              // and notice if part of their message is missing (a scam may try to hide from the reader).
              <details className={`${styles.details} ${styles.o6}`} open={result.verdict === "tiada_tanda"}>
                <summary className={styles.detailsSummary}>
                  <span>{t.extractedH}</span>
                  <ChevronDownIcon size={22} />
                </summary>
                {result.verdict === "tiada_tanda" && <p className={styles.extractedCheck}>{t.extractedCheck}</p>}
                {/* The user's own message: keep its original language for screen readers. */}
                <p className={styles.extracted} lang="ms">
                  {result.extractedText}
                </p>
              </details>
            )}
          </div>
        )}
      </div>

      <button type="button" className={`${styles.again} ${styles.o9}`} onClick={onCheckAnother}>
        {t.again}
      </button>
    </main>
  );
}
