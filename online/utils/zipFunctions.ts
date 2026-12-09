import { basename, extname, join } from "path";
import type SevenZip from "7z-wasm";
import {
  type AsyncZipOptions,
  type AsyncZippable,
  type AsyncZippableFile,
  type Unzipped,
} from "fflate";
import { BASE_ZIP_CONFIG } from "utils/constants";
import { loadFiles } from "utils/functions";

export const createZippable = (path: string, file: Uint8Array): AsyncZippable =>
  path
    .split("/")
    .reduceRight<AsyncZippable>((value, key) => ({ [key]: value }), [
      file,
      BASE_ZIP_CONFIG,
    ] as AsyncZippableFile as AsyncZippable);

export const addEntryToZippable = (
  oldZippable: AsyncZippable,
  newZippable: AsyncZippable
): AsyncZippable => {
  const [[key, value]] = Object.entries(newZippable);

  // eslint-disable-next-line no-param-reassign
  oldZippable[key] =
    key in oldZippable
      ? addEntryToZippable(
          oldZippable[key] as AsyncZippable,
          newZippable[key] as AsyncZippable
        )
      : value;

  return oldZippable;
};

const UNZIP_BATCH_SIZE = 64 * 1024 * 1024;

const unzipAsync = (zipFile: Buffer, names?: string[]): Promise<Unzipped> =>
  new Promise((resolve, reject) => {
    const batch = new Set(names);

    import("fflate").then(({ unzip }) =>
      unzip(
        zipFile,
        names ? { filter: ({ name }) => batch.has(name) } : {},
        (error, data) => (error ? reject(error) : resolve(data))
      )
    );
  });

export const getZipBatches = (zipFile: Buffer): Promise<string[][]> =>
  new Promise((resolve, reject) => {
    const batches: string[][] = [[]];
    let batchSize = 0;

    import("fflate").then(({ unzip }) =>
      unzip(
        zipFile,
        {
          filter: ({ name, originalSize }) => {
            if (batchSize > 0 && batchSize + originalSize > UNZIP_BATCH_SIZE) {
              batches.push([]);
              batchSize = 0;
            }

            batches[batches.length - 1].push(name);
            batchSize += originalSize;

            return false;
          },
        },
        (error) => (error ? reject(error) : resolve(batches))
      )
    );
  });

export const zipAsync = (
  data: AsyncZippable,
  opts: AsyncZipOptions = BASE_ZIP_CONFIG
): Promise<Uint8Array> =>
  new Promise((resolve, reject) => {
    import("fflate").then(({ zip }) =>
      zip(data, opts, (error, zipData) =>
        error ? reject(error) : resolve(zipData)
      )
    );
  });

export const addFileToZip = async (
  buffer: Buffer,
  filePath: string,
  zipFilePath: string,
  readFile: (path: string) => Promise<Buffer>
): Promise<Buffer> =>
  Buffer.from(
    await zipAsync(
      Object.entries({
        ...(buffer.length > 0 && (await unzipAsync(buffer))),
        [zipFilePath]: await readFile(filePath),
      }).reduce<AsyncZippable>(
        (zippable, [path, file]) =>
          addEntryToZippable(zippable, createZippable(path, file)),
        {}
      )
    )
  );

export const isFileInZip = (
  buffer: Buffer,
  zipFilePath: string
): Promise<boolean> =>
  new Promise((resolve, reject) => {
    import("fflate").then(({ unzip }) =>
      unzip(buffer, (unzipError, zipData) =>
        unzipError
          ? reject(unzipError)
          : resolve(Object.keys(zipData).includes(zipFilePath))
      )
    );
  });

export { unzipAsync as unzip };

export const readZipFiles = async (
  zipFile: Uint8Array
): Promise<Map<string, Uint8Array>> => {
  const { Unzip, UnzipInflate } = await import("fflate");
  const files = new Map<string, Uint8Array>();
  let failure: Error | undefined;
  const unzipper = new Unzip((file) => {
    if (file.name.endsWith("/")) return;

    const chunks: Uint8Array[] = [];

    // eslint-disable-next-line no-param-reassign -- fflate's way of taking a file's data
    file.ondata = (error, data, final) => {
      if (error) {
        failure ??= error;
        return;
      }

      chunks.push(data);

      if (final && !files.has(file.name)) {
        if (chunks.length === 1) {
          files.set(file.name, chunks[0]);
        } else {
          const joined = new Uint8Array(
            chunks.reduce((total, chunk) => total + chunk.length, 0)
          );
          let at = 0;

          chunks.forEach((chunk) => {
            joined.set(chunk, at);
            at += chunk.length;
          });
          files.set(file.name, joined);
        }
      }
    };
    file.start();
  });

  unzipper.register(UnzipInflate);
  unzipper.push(zipFile, true);

  if (failure) throw failure;

  return files;
};

declare global {
  interface Window {
    SevenZip: typeof SevenZip;
  }
}

const COMPRESSED_TAR =
  /\.(?:tar\.(?:bz2|gz|lz|lzma|xz|z|zst)|taz|tbz2?|tgz|tlz|txz|tzst)$/i;

export const unarchive = async (
  path: string,
  data: Buffer
): Promise<Unzipped> => {
  if (!window.SevenZip) {
    await loadFiles(["/System/7zip/7zz.umd.js"]);
  }

  if (!window.SevenZip) return {};

  const sevenZip = await window.SevenZip();
  const fileName = basename(path);
  const extractFolder = join("/", basename(path, extname(path)));

  sevenZip.FS.mkdir(extractFolder);
  sevenZip.FS.chdir(extractFolder);

  const stream = sevenZip.FS.open(fileName, "w+");

  sevenZip.FS.write(stream, data, 0, data.length);
  sevenZip.FS.close(stream);
  sevenZip.callMain(["-y", "x", fileName]);

  const extractedFiles = sevenZip.FS.readdir(extractFolder);
  const reduceFiles =
    (currentPath: string) =>
    (accFiles: Unzipped, file: string): Unzipped => {
      if ([".", "..", fileName].includes(file)) return accFiles;

      const filePath = join(currentPath, file);
      const extractPath = filePath.replace(extractFolder, "");

      try {
        sevenZip.FS.chmod(filePath, 0o777);
      } catch {
        // empty
      }

      Object.assign(
        accFiles,
        sevenZip.FS.isDir(sevenZip.FS.stat(filePath).mode)
          ? {
              [join(extractPath, "/")]: Buffer.from(""),
              ...sevenZip.FS.readdir(filePath).reduce(
                reduceFiles(filePath),
                {}
              ),
            }
          : {
              [extractPath]: sevenZip.FS.readFile(filePath, { flags: "r" }),
            }
      );

      return accFiles;
    };

  const files = extractedFiles.reduce(reduceFiles(extractFolder), {});
  const [only, ...others] = Object.keys(files);

  if (
    COMPRESSED_TAR.test(fileName) &&
    only?.toLowerCase().endsWith(".tar") &&
    others.length === 0
  ) {
    return unarchive(only, Buffer.from(files[only]));
  }

  return files;
};
