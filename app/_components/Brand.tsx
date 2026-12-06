import Link from "next/link";
import styles from "./Brand.module.css";
import { LogoMark } from "./icons";

export function Brand({ href, onClick, label }: { href?: string; onClick?: () => void; label?: string }) {
  const content = (
    <>
      <span className={styles.logo}>
        <LogoMark size={30} />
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
