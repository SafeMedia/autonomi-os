import Link from "next/link";

import { OS_URL, REPO_PUBLIC, REPO_URL, SITE_NAME } from "@/site.config";

import { Mark } from "./Mark";
import { NavLink } from "./NavLink";
import styles from "./TopBar.module.css";

export function TopBar() {
  return (
    <header className={styles.bar}>
      <div className={`container ${styles.inner}`}>
        <Link href="/" className={styles.brand} aria-label={`${SITE_NAME}, home`}>
          <Mark size={28} />
          <span className={styles.name}>{SITE_NAME}</span>
        </Link>
        <nav className={styles.nav} aria-label="Main">
          <ul className={styles.links}>
            <li>
              <Link href="/#features">Features</Link>
            </li>
            <li>
              <NavLink href="/download/">Download</NavLink>
            </li>
            <li>
              <NavLink href="/developers/" section>Developers</NavLink>
            </li>
            {REPO_PUBLIC && REPO_URL ? (
              <li className={styles.hideNarrow}>
                <a href={REPO_URL}>GitHub</a>
              </li>
            ) : null}
          </ul>
          <a href={OS_URL} className={styles.try}>
            Try it <span aria-hidden="true">→</span>
          </a>
        </nav>
      </div>
    </header>
  );
}
