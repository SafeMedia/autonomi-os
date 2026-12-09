import { getShot, type ShotSlug } from "@/lib/screenshots";

import styles from "./Screenshot.module.css";

type Props = {
  slug: ShotSlug;
  priority?: boolean;
  className?: string;
};

export function Screenshot({ slug, priority = false, className }: Props) {
  const shot = getShot(slug);
  return (
    <figure className={[styles.frame, className].filter(Boolean).join(" ")}>
      <img
        className={styles.img}
        src={shot.src}
        width={shot.width}
        height={shot.height}
        alt={shot.alt}
        loading={priority ? "eager" : "lazy"}
        decoding="async"
        fetchPriority={priority ? "high" : undefined}
      />
    </figure>
  );
}
