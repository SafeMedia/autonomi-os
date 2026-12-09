import { CopyButton } from "./CopyButton";
import styles from "./CommandBox.module.css";

type Props = {
  code: string;
  label?: string;
  showLabel?: boolean;
  prompt?: boolean;
  wrap?: boolean;
};

export function CommandBox({ code, label = "command", showLabel = false, prompt = true, wrap = false }: Props) {
  const lines = code.split("\n");
  return (
    <figure className={styles.box}>
      <div className={styles.wrap}>
        {showLabel ? <figcaption className={`eyebrow ${styles.label}`}>{label}</figcaption> : null}
        <pre className={`${styles.pre} ${wrap ? styles.wrapLines : ""}`} tabIndex={0} aria-label={label}>
          <code>
            {lines.map((line, i) => (
              <span key={i}>
                {prompt && line && !line.startsWith("#") ? (
                  <span className={styles.prompt} aria-hidden="true">
                    ${" "}
                  </span>
                ) : null}
                {line}
                {i < lines.length - 1 ? "\n" : null}
              </span>
            ))}
          </code>
        </pre>
      </div>
      <CopyButton text={code} label={label} />
    </figure>
  );
}
