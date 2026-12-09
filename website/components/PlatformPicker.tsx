"use client";

import Link from "next/link";

import { ALL_BUILDS, buildsFor, describe, FAMILIES} from "@/lib/platform";
import { DOWNLOADS, type PlatformId } from "@/site.config";

import { DownloadButton } from "./Button";
import { usePlatform } from "./PlatformContext";
import styles from "./PlatformPicker.module.css";

const SOON_TEXT = "Not available yet — try the online version above, or come back soon.";

function BuildPill({ id }: { id: PlatformId }) {
  const { label, url } = DOWNLOADS[id];
  return url ? (
    <a className={styles.build} href={url}>
      {label} <span aria-hidden="true">↓</span>
    </a>
  ) : (
    <span className={styles.build}>
      {label} <span className={styles.soon}>Coming soon</span>
    </span>
  );
}

export function PlatformPicker({ showAllLink = true, soonText = SOON_TEXT }: { showAllLink?: boolean; soonText?: string }) {
  const { ready, detected, chosen, choose } = usePlatform();
  const anyAvailable = Object.values(DOWNLOADS).some((d) => d.url);

  const arch = chosen && chosen === detected.family ? detected.arch : null;
  const builds = chosen ? buildsFor(chosen, arch) : [];
  const main = builds[0] ? DOWNLOADS[builds[0]] : null;

  const switcher = ready ? (
    <p className={styles.switch}>
      {chosen ? "Not your system? " : "Choose your system: "}
      {FAMILIES.map((f, i) => (
        <span key={f.id} className={styles.nowrap}>
          {i > 0 ? (
            <span className={styles.sep} aria-hidden="true">
              ·
            </span>
          ) : null}
          <button
            type="button"
            className={styles.switchBtn}
            aria-pressed={chosen === f.id}
            onClick={() => choose(f.id)}
          >
            {f.name}
          </button>
        </span>
      ))}
    </p>
  ) : null;

  const allLink = showAllLink ? (
    <Link href="/download/" className={styles.switch}>
      All downloads <span aria-hidden="true">→</span>
    </Link>
  ) : null;

  return (
    <div className={styles.picker}>
      <p className={styles.detected} aria-live="polite">
        <span className={styles.dot} aria-hidden="true" />
        {ready ? (
          <>
            Detected · <strong>{describe(detected)}</strong>
            {chosen && chosen !== detected.family ? (
              <>
                {" "}
                · Showing <strong>{FAMILIES.find((f) => f.id === chosen)?.name}</strong>
              </>
            ) : null}
          </>
        ) : (
          "Every system"
        )}
      </p>

      {chosen && main ? (
        <>
          <DownloadButton url={main.url} label="Download local version" />
          <p className={styles.for}>
            For {main.label}.
          </p>
          {builds.length > 1 ? (
            <div className={styles.also}>
              <span>Also:</span>
              {builds.slice(1).map((id) => (
                <BuildPill key={id} id={id} />
              ))}
            </div>
          ) : null}
          {!main.url ? <p className={styles.note}>{soonText}</p> : null}
        </>
      ) : (
        <>
          <ul className={styles.rows}>
            {FAMILIES.map((f) => (
              <li key={f.id} className={styles.row}>
                <span className={styles.rowName}>{f.name}</span>
                <span className={styles.builds}>
                  {ALL_BUILDS[f.id].map((id) => (
                    <BuildPill key={id} id={id} />
                  ))}
                </span>
              </li>
            ))}
          </ul>
          {!anyAvailable ? <p className={styles.note}>{soonText}</p> : null}
        </>
      )}

      {switcher}
      {allLink}
    </div>
  );
}
