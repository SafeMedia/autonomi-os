import { memo } from "react";
import { type OsLink } from "apps/automusic/os";


export const OPENING_SONG_TEXT = "Opening the shared song…";
export const OPENING_PLAYLIST_TEXT = "Opening the shared playlist…";

export const openingText = ({ playlist }: OsLink): string =>
  playlist === undefined ? OPENING_SONG_TEXT : OPENING_PLAYLIST_TEXT;

const LinkLoading: FC<{ text: string }> = ({ text }) => (
  <div className="empty start link-loading">
    <span aria-hidden="true" className="spinner" />
    <p role="status">{text}</p>
  </div>
);

export default memo(LinkLoading);
