import Link from "next/link";
import styles from "./Brand.module.css";
import { ShieldSearchIcon } from "./icons";

// The SemakDulu logo + name in page headers. A link home when `href` is given (e.g. on /statistik).
export function Brand({ href }: { href?: string }) {
  const content = (
    <>
      <span className={styles.logo}>
        <ShieldSearchIcon size={26} />
      </span>
      SemakDulu
    </>
  );
  return href ? (
    <Link href={href} className={styles.brand}>
      {content}
    </Link>
  ) : (
    <span className={styles.brand}>{content}</span>
  );
}
