import Link from "next/link";

import { OS_URL, REPO_PUBLIC, REPO_URL, SITE_NAME } from "@/site.config";

import styles from "./Footer.module.css";
import { Mark } from "./Mark";

export function Footer() {
  return (
    <footer className={styles.footer}>
      <div className="container">
        <div className={styles.cols}>
          <section className={styles.aboutCol} aria-labelledby="footer-about">
            <h2 id="footer-about" className="sr-only">
              About
            </h2>
            <p className={styles.brand}>
              <Mark size={24} />
              {SITE_NAME}
            </p>
            <p className={styles.about}>
              A desktop that runs in a browser tab, with its files and apps on the Autonomi network.
            </p>
          </section>
          <nav aria-labelledby="footer-links">
            <h2 id="footer-links" className={`eyebrow ${styles.heading}`}>
              Links
            </h2>
            <ul className={styles.list}>
              <li>
                <a href={OS_URL}>Try Autonomi OS</a>
              </li>
              <li>
                <Link href="/#features">Features</Link>
              </li>
              <li>
                <Link href="/download/">Download</Link>
              </li>
              <li>
                <Link href="/developers/">Developers</Link>
              </li>
              {REPO_PUBLIC && REPO_URL ? (
                <li>
                  <a href={REPO_URL}>Source code</a>
                </li>
              ) : null}
            </ul>
          </nav>
          <section aria-labelledby="footer-legal">
            <h2 id="footer-legal" className={`eyebrow ${styles.heading}`}>
              Legal
            </h2>
            <ul className={styles.list}>
              <li>
                <Link href="/credits/">Credits</Link>
              </li>
              <li>
                <span className={styles.about}>MIT License</span>
              </li>
              <li>
                <span className={styles.about}>No cookies, no analytics, no trackers on this site</span>
              </li>
            </ul>
          </section>
        </div>
        <p className={styles.small}>Autonomi OS is open source (MIT).</p>
      </div>
    </footer>
  );
}
