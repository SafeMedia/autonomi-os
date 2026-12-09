import { memo } from "react";


export type OpeningKind = "playlist" | "video";

export const OPENING_VIDEO_TEXT = "Opening the shared video…";
export const OPENING_PLAYLIST_TEXT = "Opening the shared playlist…";

const LinkOpening: FC<{ kind: OpeningKind }> = ({ kind }) => (
  <section aria-busy="true" className="empty link-opening">
    <span aria-hidden="true" className="spinner" />
    <p role="status">
      {kind === "video" ? OPENING_VIDEO_TEXT : OPENING_PLAYLIST_TEXT}
    </p>
  </section>
);

export default memo(LinkOpening);
