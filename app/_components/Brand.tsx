import Link from "next/link";
import styles from "./Brand.module.css";
import { ShieldSearchIcon } from "./icons";

// The SemakDulu logo + name in page headers. Always leads home: a link when `href` is given
// (e.g. on /statistik), a button when `onClick` is given (the check screens, which are one page).
export function Brand({ href, onClick, label }: { href?: string; onClick?: () => void; label?: string }) {
  const content = (
    <>
      <span className={styles.logo}>
        <ShieldSearchIcon size={26} />
      </span>
      SemakDulu
    </>
  );
  if (href) {
    return (
      <Link href={href} className={styles.brand} aria-label={label}>
        {content}
      </Link>
    );
  }
  if (onClick) {
    return (
      <button type="button" className={`${styles.brand} ${styles.brandButton}`} onClick={onClick} aria-label={label}>
        {content}
      </button>
    );
  }
  return <span className={styles.brand}>{content}</span>;
}
