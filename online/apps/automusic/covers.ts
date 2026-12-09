import { cleanCover, MAX_COVER_LENGTH } from "apps/automusic/catalog";
import { type TagPicture } from "apps/automusic/tags";


export const COVER_SIZE = 300;
export const COVER_QUALITIES: readonly number[] = [0.85, 0.75, 0.6, 0.45];

type Drawn = { canvas: HTMLCanvasElement; context: CanvasRenderingContext2D };

const drawn = (
  source: CanvasImageSource,
  width: number,
  height: number
): Drawn | undefined => {
  if (!(width > 0 && height > 0)) return undefined;

  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d");

  if (!context) return undefined;

  canvas.width = COVER_SIZE;
  canvas.height = COVER_SIZE;

  const side = Math.min(width, height);

  context.drawImage(
    source,
    (width - side) / 2,
    (height - side) / 2,
    side,
    side,
    0,
    0,
    COVER_SIZE,
    COVER_SIZE
  );

  return { canvas, context };
};

export const coverOf = (
  source: CanvasImageSource,
  width: number,
  height: number
): string | undefined => {
  const picture = drawn(source, width, height);

  if (!picture) return undefined;

  for (const quality of COVER_QUALITIES) {
    const url = picture.canvas.toDataURL("image/jpeg", quality);

    if (!url.startsWith("data:image/jpeg;base64,")) return undefined;
    if (url.length < MAX_COVER_LENGTH) return cleanCover(url);
  }

  return undefined;
};

type Drawable = CanvasImageSource & { height: number; width: number };

export const pictureCover = async (
  picture: Blob
): Promise<string | undefined> => {
  try {
    const drawable: Drawable & { close?: () => void } =
      await createImageBitmap(picture);

    try {
      return coverOf(drawable, drawable.width, drawable.height);
    } finally {
      drawable.close?.();
    }
  } catch {
    return undefined;
  }
};

export const tagCover = ({ bytes, type }: TagPicture): Promise<string | undefined> =>
  pictureCover(new Blob([bytes as BlobPart], { type }));
