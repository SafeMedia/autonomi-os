import { memo, useEffect, useRef, useState } from "react";
import {
  type CatalogTrack,
  type CoverRef,
  MAX_GENRE_LENGTH,
  MAX_TITLE_LENGTH,
} from "apps/automusic/catalog";
import Cover from "apps/automusic/Cover";
import { CloseIcon } from "apps/automusic/icons";


export const EDIT_TITLE = "Edit details";
export const TITLE_NEEDED_TEXT = "A song needs a title.";
export const BAD_YEAR_TEXT = "The year is four digits.";
export const BAD_NUMBER_TEXT =
  "Track and disc numbers are whole numbers from 1.";
export const CHOOSE_PICTURE_LABEL = "Choose a picture…";
export const REMOVE_COVER_LABEL = "Remove cover";

type Fields = {
  album: string;
  albumArtist: string;
  artist: string;
  discNumber: string;
  genre: string;
  title: string;
  trackNumber: string;
  year: string;
};

const FIELD_LABELS: readonly { key: keyof Fields; label: string; max: number }[] = [
  { key: "title", label: "Title", max: MAX_TITLE_LENGTH },
  { key: "artist", label: "Artist", max: MAX_TITLE_LENGTH },
  { key: "album", label: "Album", max: MAX_TITLE_LENGTH },
  { key: "albumArtist", label: "Album artist", max: MAX_TITLE_LENGTH },
  { key: "year", label: "Year", max: 4 },
  { key: "trackNumber", label: "Track no.", max: 4 },
  { key: "discNumber", label: "Disc no.", max: 3 },
  { key: "genre", label: "Genre", max: MAX_GENRE_LENGTH },
];

const fieldsOf = (track: CatalogTrack): Fields => ({
  album: track.album ?? "",
  albumArtist: track.albumArtist ?? "",
  artist: track.artist ?? "",
  discNumber: track.discNumber?.toString() ?? "",
  genre: track.genre ?? "",
  title: track.title,
  trackNumber: track.trackNumber?.toString() ?? "",
  year: track.year?.toString() ?? "",
});

const numberOf = (
  text: string,
  min: number,
  max: number
): "bad" | number | undefined => {
  const clean = text.trim();

  if (!clean) return undefined;

  const value = Number(clean);

  return Number.isInteger(value) && value >= min && value <= max
    ? value
    : "bad";
};

const textOf = (text: string): string | undefined => text.trim() || undefined;

type EditDetailsSheetProps = {
  onClose: () => void;
  onPickCover: () => Promise<string | undefined>;
  onSave: (change: Partial<CatalogTrack>) => void;
  track: CatalogTrack;
};

const EditDetailsSheet: FC<EditDetailsSheetProps> = ({
  onClose,
  onPickCover,
  onSave,
  track,
}) => {
  const [fields, setFields] = useState<Fields>(() => fieldsOf(track));
  const [cover, setCover] = useState<CoverRef | undefined>(track.cover);
  const [picking, setPicking] = useState(false);
  const [problem, setProblem] = useState<string>();
  const titleRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    titleRef.current?.focus();
  }, []);

  const set = (key: keyof Fields, value: string): void =>
    setFields((now) => ({ ...now, [key]: value }));
  const pick = (): void => {
    setPicking(true);
    onPickCover()
      .then((picked) => {
        if (picked) setCover(picked);
      })
      .finally(() => setPicking(false));
  };
  const save = (): void => {
    const title = textOf(fields.title);
    const year = numberOf(fields.year, 1000, 2999);
    const trackNumber = numberOf(fields.trackNumber, 1, 9999);
    const discNumber = numberOf(fields.discNumber, 1, 999);

    if (!title) {
      setProblem(TITLE_NEEDED_TEXT);
      return;
    }
    if (year === "bad") {
      setProblem(BAD_YEAR_TEXT);
      return;
    }
    if (trackNumber === "bad" || discNumber === "bad") {
      setProblem(BAD_NUMBER_TEXT);
      return;
    }

    onSave({
      album: textOf(fields.album),
      albumArtist: textOf(fields.albumArtist),
      artist: textOf(fields.artist),
      cover,
      discNumber,
      genre: textOf(fields.genre),
      title,
      trackNumber,
      year,
    });
  };

  return (
    <div
      className="scrim"
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.stopPropagation();
          onClose();
        }
      }}
      role="presentation"
    >
      <div
        aria-labelledby="edit-details-title"
        aria-modal="true"
        className="sheet"
        role="dialog"
      >
        <div className="sheet-head">
          <h2 id="edit-details-title">{EDIT_TITLE}</h2>
          <button
            aria-label="Close"
            className="icon-button"
            onClick={onClose}
            type="button"
          >
            <CloseIcon />
          </button>
        </div>
        <div className="sheet-body">
          <div className="cover-row">
            <Cover cover={cover} name={fields.album || fields.title} size={92} />
            <div className="choices">
              <button
                className="pill"
                disabled={picking}
                onClick={pick}
                type="button"
              >
                {CHOOSE_PICTURE_LABEL}
              </button>
              {cover !== undefined && (
                <button
                  className="pill ghost"
                  onClick={() => setCover(undefined)}
                  type="button"
                >
                  {REMOVE_COVER_LABEL}
                </button>
              )}
            </div>
          </div>
          <div className="fields">
            {FIELD_LABELS.map(({ key, label, max }) => (
              <label
                key={key}
                className={`field${key === "title" ? " wide" : ""}`}
              >
                <span className="field-label">{label}</span>
                <input
                  ref={key === "title" ? titleRef : undefined}
                  aria-label={label}
                  className="field-input"
                  inputMode={max <= 4 ? "numeric" : undefined}
                  maxLength={max}
                  onChange={(event) => set(key, event.target.value)}
                  type="text"
                  value={fields[key]}
                />
              </label>
            ))}
          </div>
          {problem && <p role="alert">{problem}</p>}
        </div>
        <div className="sheet-foot">
          <button className="pill ghost" onClick={onClose} type="button">
            Cancel
          </button>
          <button className="pill primary" onClick={save} type="button">
            Save
          </button>
        </div>
      </div>
    </div>
  );
};

export default memo(EditDetailsSheet);
