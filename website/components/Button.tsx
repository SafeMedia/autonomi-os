import Link from "next/link";
import type { ReactNode } from "react";

import styles from "./Button.module.css";

type Props = {
  href: string;
  children: ReactNode;
  arrow?: string;
  className?: string;
};

function isPage(href: string) {
  return href.startsWith("/") && !href.startsWith("/autonomi-os");
}

export function PrimaryButton({ href, children, arrow = "→", className }: Props) {
  const content = (
    <>
      <span>{children}</span>
      <span className={styles.arrow} aria-hidden="true">
        {arrow}
      </span>
    </>
  );
  const cls = [styles.primary, className].filter(Boolean).join(" ");
  return isPage(href) ? (
    <Link href={href} className={cls}>
      {content}
    </Link>
  ) : (
    <a href={href} className={cls}>
      {content}
    </a>
  );
}

export function SecondaryButton({ href, children, arrow, className }: Props) {
  const content = (
    <>
      <span>{children}</span>
      {arrow ? (
        <span aria-hidden="true">{arrow}</span>
      ) : null}
    </>
  );
  const cls = [styles.secondary, className].filter(Boolean).join(" ");
  return isPage(href) ? (
    <Link href={href} className={cls}>
      {content}
    </Link>
  ) : (
    <a href={href} className={cls}>
      {content}
    </a>
  );
}

export function DownloadButton({ url, label, small = false }: { url: string; label: string; small?: boolean }) {
  if (url) {
    return (
      <PrimaryButton href={url} arrow="↓" className={small ? styles.small : undefined}>
        {label}
      </PrimaryButton>
    );
  }
  return (
    <span className={styles.soonWrap}>
      <span className={[styles.disabled, small ? styles.small : ""].join(" ")} role="link" aria-disabled="true">
        {label}
        <span className="sr-only"> (coming soon)</span>
      </span>
      <span className={styles.tag} aria-hidden="true">
        Coming soon
      </span>
    </span>
  );
}
