import { useEffect, useState } from "react";


export const SAMPLE_SIZE = 16;
export const BRIGHTEST = 150;

const colours = new Map<string, Promise<string | undefined>>();

const loadImage = (url: string): Promise<HTMLImageElement> =>
  new Promise((resolve, reject) => {
    const image = new Image();

    image.addEventListener("load", () => resolve(image));
    image.addEventListener("error", () =>
      reject(new Error("The picture could not be drawn"))
    );
    image.src = url;
  });

export const toned = (red: number, green: number, blue: number): string => {
  const scale = Math.min(1, BRIGHTEST / Math.max(red, green, blue, 1));
  const channel = (value: number): number => Math.round(value * scale);

  return `rgb(${channel(red)} ${channel(green)} ${channel(blue)})`;
};

const averageOf = (image: CanvasImageSource): string | undefined => {
  if (typeof document === "undefined") return undefined;

  const canvas = document.createElement("canvas");

  canvas.width = SAMPLE_SIZE;
  canvas.height = SAMPLE_SIZE;

  const context = canvas.getContext("2d", { willReadFrequently: true });

  if (!context) return undefined;

  context.drawImage(image, 0, 0, SAMPLE_SIZE, SAMPLE_SIZE);

  const { data } = context.getImageData(0, 0, SAMPLE_SIZE, SAMPLE_SIZE);
  let red = 0;
  let green = 0;
  let blue = 0;
  let counted = 0;

  for (let at = 0; at < data.length; at += 4) {
    if (data[at + 3] >= 128) {
      red += data[at];
      green += data[at + 1];
      blue += data[at + 2];
      counted += 1;
    }
  }

  return counted > 0 ? toned(red / counted, green / counted, blue / counted) : undefined;
};

export const coverColour = (url: string): Promise<string | undefined> => {
  const kept = colours.get(url);

  if (kept) return kept;

  const made = loadImage(url)
    .then(averageOf)
    .catch((): undefined => {
      // empty
    });

  colours.set(url, made);

  return made;
};

export const forgetCoverColours = (): void => colours.clear();

export const useCoverColour = (url?: string): string | undefined => {
  const [colour, setColour] = useState<string>();

  useEffect((): (() => void) | undefined => {
    let live = true;

    setColour(undefined);
    if (!url) return undefined;

    coverColour(url).then((read) => {
      if (live) setColour(read);
    });

    return () => {
      live = false;
    };
  }, [url]);

  return colour;
};
