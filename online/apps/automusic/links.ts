import {
  type CatalogTrack,
  cleanText,
  emptyCatalog,
  idFromText,
  MAX_TITLE_LENGTH,
} from "apps/automusic/catalog";
import { type DefaultMark, readOnlyLibrary } from "apps/automusic/defaults";
import { autonomiAddressOf, shortAddress } from "apps/automusic/format";
import { type HeldEntry } from "apps/automusic/held";
import { errorText, type OsLink } from "apps/automusic/os";


export type OpenedLink = OsLink & { serial: number };

export const LINKED_MARK: DefaultMark = { id: "linked", title: "Shared" };

export const notSharedText = (error: unknown): string =>
  `The link could not be shared: ${errorText(error) || "the OS refused it"}.`;

const LINK_ADDRESS = /^[\da-f]{64}$/;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

const linkedAddress = (value: unknown): string | undefined =>
  typeof value === "string" && LINK_ADDRESS.test(value) ? value : undefined;

const addressIn = (given?: unknown): string | undefined =>
  (Array.isArray(given) ? given : [])
    .map((argument) =>
      typeof argument === "string" ? autonomiAddressOf(argument) : undefined
    )
    .find((address) => address !== undefined);

export const linkOf = (link: unknown, told?: unknown): OsLink | undefined => {
  const given = isRecord(link) ? link : {};
  const address = linkedAddress(given.address);
  const playlist = linkedAddress(given.playlist);

  if (address === undefined && playlist === undefined) {
    const named = addressIn(told);

    return named === undefined ? undefined : { address: named };
  }

  const { start, title } = given;
  const name =
    typeof title === "string" ? cleanText(title, MAX_TITLE_LENGTH) : undefined;

  return {
    ...(address !== undefined && { address }),
    ...(playlist !== undefined && { playlist }),
    ...(Number.isSafeInteger(start) &&
      (start as number) >= 0 && { start: start as number }),
    ...(name !== undefined && { title: name }),
  };
};

export const songShareTitle = (track: CatalogTrack): string | undefined => {
  const artist = track.artist ?? track.albumArtist;

  if (
    !artist &&
    "address" in track.source &&
    track.title === shortAddress(track.source.address)
  ) {
    return undefined;
  }

  return cleanText(
    artist ? `${track.title} – ${artist}` : track.title,
    MAX_TITLE_LENGTH
  );
};

export const shareStart = (
  position: number,
  duration: number
): number | undefined => {
  const at = Math.floor(position);

  return at > 0 && (!(duration > 0) || at < duration) ? at : undefined;
};

export const linkedTrack = (
  address: string,
  title: string | undefined,
  held: readonly HeldEntry[]
): CatalogTrack => {
  const [entry] = readOnlyLibrary(
    {
      ...emptyCatalog(),
      tracks: [
        {
          id: idFromText("t", `link\n${address}`),
          source: { address },
          title: title ?? shortAddress(address),
        },
      ],
    },
    LINKED_MARK,
    held
  ).tracks;

  return entry;
};
