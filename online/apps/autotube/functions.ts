import {
  type Catalog,
  type CatalogPlaylist,
  type CatalogVideo,
  type ImageRef,
  sortVideos,
  sourceKey,
  videoById,
  videoTime,
} from "apps/autotube/catalog";
import { getFormattedSize, portableName } from "apps/autotube/format";


export const MAX_TAG_CHIPS = 12;
const CARD_TAGS = 2;

const SECOND = 1000;
const MINUTE = 60;
const HOUR = 60 * MINUTE;

const twoDigits = (value: number): string => String(value).padStart(2, "0");

export const formatDuration = (seconds: number): string => {
  const total = Math.max(0, Math.floor(seconds));
  const hours = Math.floor(total / HOUR);
  const minutes = Math.floor((total % HOUR) / MINUTE);
  const rest = total % MINUTE;

  return hours > 0
    ? `${hours}:${twoDigits(minutes)}:${twoDigits(rest)}`
    : `${minutes}:${twoDigits(rest)}`;
};

export const formatTotal = (seconds: number): string => {
  const total = Math.max(0, Math.round(seconds));

  if (total < MINUTE) return `${total} s`;

  const hours = Math.floor(total / HOUR);
  const minutes = Math.floor((total % HOUR) / MINUTE);

  return hours > 0 ? `${hours} h ${twoDigits(minutes)} min` : `${minutes} min`;
};

const RELATIVE_UNITS: [Intl.RelativeTimeFormatUnit, number][] = [
  ["year", 365 * 24 * HOUR],
  ["month", 30 * 24 * HOUR],
  ["week", 7 * 24 * HOUR],
  ["day", 24 * HOUR],
  ["hour", HOUR],
  ["minute", MINUTE],
];

const RELATIVE = new Intl.RelativeTimeFormat("en", { numeric: "auto" });

export const relativeTime = (time: number, now = Date.now()): string => {
  const seconds = (time - now) / SECOND;
  const unit = RELATIVE_UNITS.find(([, size]) => Math.abs(seconds) >= size);

  return unit
    ? RELATIVE.format(Math.round(seconds / unit[1]), unit[0])
    : "just now";
};

export const metaLine = (video: CatalogVideo, now = Date.now()): string => {
  const time = videoTime(video);

  return [
    time === undefined ? "" : relativeTime(time, now),
    video.size === undefined ? "" : getFormattedSize(video.size),
    ...video.tags.slice(0, CARD_TAGS),
  ]
    .filter(Boolean)
    .join(" · ");
};

export const UP_NEXT_COUNT = 8;

const DATE = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "long",
  year: "numeric",
});

export const pageMetaLine = (video: CatalogVideo): string => {
  const published = Date.parse(video.publishedAt ?? "");
  const added = Date.parse(video.addedAt ?? "");
  const date = Number.isNaN(published)
    ? Number.isNaN(added)
      ? ""
      : `Added ${DATE.format(added)}`
    : `Published ${DATE.format(published)}`;

  return [date, video.size === undefined ? "" : getFormattedSize(video.size)]
    .filter(Boolean)
    .join(" · ");
};

export type NextVideo = { at?: number; video: CatalogVideo };

export const upNext = (
  catalog: Catalog,
  video: CatalogVideo,
  order?: readonly string[],
  at?: number
): NextVideo[] => {
  if (order) {
    const from =
      at !== undefined && order[at] === video.id ? at : order.indexOf(video.id);

    return order.flatMap((id, place) => {
      const next = place > from ? videoById(catalog, id) : undefined;

      return next ? [{ at: place, video: next }] : [];
    });
  }

  const key = sourceKey(video.source);
  const others = catalog.videos.filter(
    (other) => other.id !== video.id && sourceKey(other.source) !== key
  );
  const shared = (other: CatalogVideo): number =>
    other.tags.filter((tag) => video.tags.includes(tag)).length;
  const latest = sortVideos(others, "latest");
  const sharing = latest
    .filter((other) => shared(other) > 0)
    .sort((a, b) => shared(b) - shared(a));

  return [...sharing, ...latest.filter((other) => shared(other) === 0)]
    .slice(0, UP_NEXT_COUNT)
    .map((next) => ({ video: next }));
};

export const videosText = (count: number): string =>
  `${count} ${count === 1 ? "video" : "videos"}`;

export const playlistsText = (count: number): string =>
  `${count} ${count === 1 ? "playlist" : "playlists"}`;

export const countsText = (videos: number, playlists: number): string =>
  `${videosText(videos)}, ${playlistsText(playlists)}`;

export const addedCountsText = (videos: number, playlists: number): string =>
  [
    videos > 0 ? videosText(videos) : "",
    playlists > 0 ? playlistsText(playlists) : "",
  ]
    .filter(Boolean)
    .join(" and ");

export const playlistSummary = (videos: readonly CatalogVideo[]): string => {
  const total = videos.reduce((sum, { duration }) => sum + (duration ?? 0), 0);

  return total > 0
    ? `${videosText(videos.length)} · ${formatTotal(total)}`
    : videosText(videos.length);
};

export const coverOf = (
  playlist: CatalogPlaylist,
  videos: readonly CatalogVideo[]
): ImageRef | undefined => playlist.cover ?? videos[0]?.thumbnail;

export const shuffled = (
  ids: readonly string[],
  random: () => number = Math.random
): string[] => {
  const order = [...ids];

  for (let index = order.length - 1; index > 0; index -= 1) {
    const other = Math.floor(random() * (index + 1));

    [order[index], order[other]] = [order[other], order[index]];
  }

  return order;
};

const MAX_FILE_STEM = 100;

const fileStemOf = (title: string): string | undefined =>
  portableName([...title.trim()].slice(0, MAX_FILE_STEM).join(""))?.replace(
    /^[\s.]+/,
    ""
  ) || undefined;

export const catalogFileName = (title: string): string | undefined => {
  const stem = fileStemOf(title);

  return stem && `${stem}.json`;
};

export const sharedFileName = (title: string): string =>
  `${fileStemOf(title) ?? "AutoTube"}.autotube.json`;

export const isLocal = (video: CatalogVideo): boolean => "path" in video.source;
