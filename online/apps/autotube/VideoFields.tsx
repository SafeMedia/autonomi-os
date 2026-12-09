import { memo, useId } from "react";
import {
  addToPlaylist,
  addVideo,
  type Catalog,
  type CatalogVideo,
  cleanDuration,
  cleanText,
  cleanThumbnail,
  MAX_DESCRIPTION_LENGTH,
  MAX_TITLE_LENGTH,
  newPlaylistId,
  normalizeTags,
  sourceKey,
  updateVideos,
  upsertPlaylist,
} from "apps/autotube/catalog";
import TagInput from "apps/autotube/TagInput";


export const NEW_PLAYLIST = "new";

export type VideoDetails = {
  description: string;
  playlist: string;
  playlistTitle: string;
  tags: string[];
  title: string;
};

export const NO_DETAILS: VideoDetails = {
  description: "",
  playlist: "",
  playlistTitle: "",
  tags: [],
  title: "",
};

const titleOf = (text: string): string => cleanText(text, MAX_TITLE_LENGTH);

export const detailsProblem = (details: VideoDetails): string | undefined => {
  if (!titleOf(details.title)) return "Give the video a title.";
  if (details.playlist === NEW_PLAYLIST && !titleOf(details.playlistTitle)) {
    return "Give the new playlist a title.";
  }

  return undefined;
};

export const addingVideo =
  (
    details: VideoDetails,
    {
      duration,
      thumbnail,
      ...fields
    }: Omit<CatalogVideo, "description" | "tags" | "title">
  ) =>
  (catalog: Catalog): Catalog => {
    const description = cleanText(
      details.description,
      MAX_DESCRIPTION_LENGTH,
      true
    );
    const length = cleanDuration(duration);
    const picture =
      typeof thumbnail === "string" ? cleanThumbnail(thumbnail) : thumbnail;
    const tags = normalizeTags(details.tags);
    const title = titleOf(details.title);
    const key = sourceKey(fields.source);
    const listed = catalog.videos.find(
      ({ source }) => sourceKey(source) === key
    );
    const withVideo = listed
      ? updateVideos(catalog, key, (other) =>
          other.id === listed.id
            ? {
                ...other,
                ...(fields.contentType && { contentType: fields.contentType }),
                ...(description && { description }),
                ...(length !== undefined && { duration: length }),
                ...(fields.size !== undefined && { size: fields.size }),
                ...(tags.length > 0 && { tags }),
                ...(picture && { thumbnail: picture }),
                title,
              }
            : other
        )
      : addVideo(catalog, {
          ...fields,
          ...(description && { description }),
          ...(length !== undefined && { duration: length }),
          tags,
          ...(picture && { thumbnail: picture }),
          title,
        });
    const id = listed?.id ?? withVideo.videos.at(-1)?.id ?? fields.id;

    if (details.playlist === NEW_PLAYLIST) {
      const playlistId = newPlaylistId();

      return addToPlaylist(
        upsertPlaylist(withVideo, {
          addedAt: fields.addedAt,
          id: playlistId,
          tags: [],
          title: titleOf(details.playlistTitle),
          videos: [],
        }),
        playlistId,
        id
      );
    }

    return details.playlist
      ? addToPlaylist(withVideo, details.playlist, id)
      : withVideo;
  };

type VideoFieldsProps = {
  catalog?: Catalog;
  details: VideoDetails;
  disabled?: boolean;
  onChange: (details: VideoDetails) => void;
};

const VideoFields: FC<VideoFieldsProps> = ({
  catalog,
  details,
  disabled = false,
  onChange,
}) => {
  const id = useId();
  const set = (changes: Partial<VideoDetails>): void =>
    onChange({ ...details, ...changes });

  return (
    <div className="fields">
      <label className="field" htmlFor={`${id}-title`}>
        Title
      </label>
      <input
        disabled={disabled}
        id={`${id}-title`}
        maxLength={MAX_TITLE_LENGTH}
        onChange={({ target }) => set({ title: target.value })}
        type="text"
        value={details.title}
      />
      <label className="field" htmlFor={`${id}-description`}>
        Description
      </label>
      <textarea
        disabled={disabled}
        id={`${id}-description`}
        maxLength={MAX_DESCRIPTION_LENGTH}
        onChange={({ target }) => set({ description: target.value })}
        rows={3}
        value={details.description}
      />
      <label className="field" htmlFor={`${id}-tags`}>
        Tags
      </label>
      <TagInput
        disabled={disabled}
        id={`${id}-tags`}
        onChange={(tags) => set({ tags })}
        tags={details.tags}
      />
      <label className="field" htmlFor={`${id}-playlist`}>
        Playlist
      </label>
      <select
        disabled={disabled}
        id={`${id}-playlist`}
        onChange={({ target }) => set({ playlist: target.value })}
        value={details.playlist}
      >
        <option value="">None</option>
        {catalog?.playlists.map((playlist) => (
          <option key={playlist.id} value={playlist.id}>
            {playlist.title}
          </option>
        ))}
        <option value={NEW_PLAYLIST}>New playlist…</option>
      </select>
      {details.playlist === NEW_PLAYLIST && (
        <>
          <label className="field" htmlFor={`${id}-new-playlist`}>
            New playlist&apos;s title
          </label>
          <input
            disabled={disabled}
            id={`${id}-new-playlist`}
            maxLength={MAX_TITLE_LENGTH}
            onChange={({ target }) => set({ playlistTitle: target.value })}
            type="text"
            value={details.playlistTitle}
          />
        </>
      )}
    </div>
  );
};

export default memo(VideoFields);
