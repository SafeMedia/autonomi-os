import styles from "./LocalSteps.module.css";

const STEPS = [
  {
    title: "Serves the OS from your computer",
    text: (
      <>
        At a fixed address, <code>http://127.0.0.1:27156</code>, reachable from your computer only.
      </>
    ),
  },
  {
    title: "Talks to the network directly",
    text: <>The browser reaches part of the Autonomi network; the helper reaches all of it.</>,
  },
  {
    title: "Works offline, updates itself",
    text: <>The OS loads from its cache, and new versions come as signed releases.</>,
  },
];

export function LocalSteps({ heading = "What the local version does" }: { heading?: string }) {
  return (
    <div>
      <p className="eyebrow" style={{ marginBottom: 20 }}>
        {heading}
      </p>
      <ol className={styles.steps}>
        {STEPS.map((s, i) => (
          <li key={s.title} className={styles.step}>
            <span className={styles.num} aria-hidden="true">
              {String(i + 1).padStart(2, "0")}
            </span>
            <span className={styles.title}>{s.title}</span>
            <span className={styles.text}>{s.text}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}
