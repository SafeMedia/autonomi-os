import type { Feature } from "@/content/features";

import styles from "./FeatureSection.module.css";
import { Screenshot } from "./Screenshot";

export function FeatureSection({ feature, index }: { feature: Feature; index: number }) {
  const id = `feature-${feature.slug}`;
  const number = String(index + 1).padStart(2, "0");
  return (
    <section
      id={feature.slug}
      aria-labelledby={id}
      className={[styles.section, index % 2 === 1 ? styles.flip : ""].join(" ")}
    >
      <div className={`container ${styles.grid}`}>
        <div className={`${styles.text} reveal`}>
          <div className={styles.eyebrowRow}>
            <p className="eyebrow">
              <span className={styles.num}>{number}</span> / {feature.tag}
            </p>
            <span className={styles.group}>{feature.group}</span>
          </div>
          <h2 id={id} className={styles.title}>
            {feature.title}
          </h2>
          <div className={styles.body}>
            {feature.paragraphs.map((p) => (
              <p key={p.slice(0, 32)}>{p}</p>
            ))}
          </div>
          {feature.detail ? <p className={styles.detail}>{feature.detail}</p> : null}
        </div>
        <div className="reveal">
          <Screenshot slug={feature.slug} />
        </div>
      </div>
    </section>
  );
}
