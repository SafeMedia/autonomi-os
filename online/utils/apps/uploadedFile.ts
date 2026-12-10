import {
  type AntManifest,
  type AntSource,
  decodeDataMap,
  encodeDataMap,
  portableAntName,
} from "utils/apps/antManifest";


export type UploadedFile =
  | { address: string; dataMap?: undefined }
  | { address?: undefined; dataMap: string };

export type PrivateUploadedFile = Extract<UploadedFile, { dataMap: string }>;

export const MAX_DATA_MAP_TEXT_LENGTH = 1_000_000;

const ADDRESS = /^[\da-f]{64}$/;
const BASE64 = /^[\d+/a-z]+={0,2}$/i;

export const isPrivateUpload = (
  file: UploadedFile
): file is PrivateUploadedFile => file.dataMap !== undefined;

export const uploadKeyOf = (file: UploadedFile): string =>
  file.dataMap === undefined ? file.address : file.dataMap;

export const uploadedFileOf = (file: UploadedFile): UploadedFile =>
  file.dataMap === undefined
    ? { address: file.address }
    : { dataMap: file.dataMap };

export const dataMapBytesOf = (dataMap: string): Uint8Array | undefined => {
  if (
    dataMap.length === 0 ||
    dataMap.length > MAX_DATA_MAP_TEXT_LENGTH ||
    dataMap.length % 4 !== 0 ||
    !BASE64.test(dataMap)
  ) {
    return undefined;
  }

  const bytes = Uint8Array.from(Buffer.from(dataMap, "base64"));

  return Buffer.from(bytes).toString("base64") === dataMap ? bytes : undefined;
};

export const privateUploadOf = (dataMap: Uint8Array): PrivateUploadedFile => ({
  dataMap: Buffer.from(dataMap).toString("base64"),
});

export const toUploadedFile = ({
  address,
  dataMap,
}: {
  address?: unknown;
  dataMap?: unknown;
}): undefined | UploadedFile => {
  if (dataMap === undefined) {
    return typeof address === "string" && ADDRESS.test(address)
      ? { address }
      : undefined;
  }

  return address === undefined &&
    typeof dataMap === "string" &&
    dataMapBytesOf(dataMap) !== undefined
    ? { dataMap }
    : undefined;
};

export const antSourceOf = (file: UploadedFile): AntSource => {
  if (file.dataMap === undefined) {
    return { address: file.address, kind: "public" };
  }

  const bytes = dataMapBytesOf(file.dataMap);

  if (!bytes) throw new TypeError("The private file's DataMap is not one");

  return decodeDataMap(bytes);
};

export const uploadedFileOfSource = (source: AntSource): UploadedFile =>
  source.kind === "public"
    ? { address: source.address }
    : privateUploadOf(encodeDataMap(source));

export const uploadedFileManifest = (
  name: string,
  size: number,
  uploaded: UploadedFile
): AntManifest => {
  const path =
    portableAntName(name) ?? (isPrivateUpload(uploaded) ? "file" : undefined);

  return {
    entries: [
      {
        ...(path !== undefined && { path }),
        size,
        source: antSourceOf(uploaded),
      },
    ],
  };
};
