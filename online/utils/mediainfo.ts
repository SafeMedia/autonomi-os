import { type FormatType, type Media, type MediaInfo } from "mediainfo.js";
import { withBasePath } from "utils/basePath";

const getMediaInfo = async <T extends FormatType>(
  format: T
): Promise<MediaInfo<T>> => {
  const { default: MediaInfoFactory } = await import("mediainfo.js");

  return MediaInfoFactory<T>({
    format,
    locateFile: (wasmFile: string) =>
      withBasePath(`/System/mediainfo.js/${wasmFile}`),
  });
};

export const analyzeFileToText = async (file: Buffer): Promise<string> =>
  (await getMediaInfo("text")).analyzeData(
    () => file.length,
    () => file
  );

export const analyzeFileToObject = async (
  file: Buffer
): Promise<Media | undefined> =>
  (
    await (
      await getMediaInfo("object")
    ).analyzeData(
      () => file.length,
      () => file
    )
  ).media;
