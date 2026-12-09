import { basename } from "path";
import { memo, useCallback, useRef, useState } from "react";
import {
  keepUploadedFile,
  readOriginal,
} from "components/apps/AutonomiAddFile/functions";
import useAutonomiPriceDialog from "components/system/Dialogs/AutonomiPrice/useAutonomiPriceDialog";
import { useFileSystemActions } from "contexts/fileSystem";
import { resumeLeftUpload } from "utils/apps/autonomiUpload";
import { isLeftBatchItem, resumeLeftBatch } from "utils/apps/batchUpload";
import { blake3Hex } from "utils/apps/fileSyncState";
import { type UploadedFile } from "utils/apps/uploadedFile";
import { discardUpload, type UploadItem } from "utils/apps/uploads";


const ASKED_IN = "the OS's own window";

const LeftUploadActions: FC<{ item: UploadItem }> = ({ item }) => {
  const { id, name, path, source } = item;
  const { readFile, stat } = useFileSystemActions();
  const askPrice = useAutonomiPriceDialog();
  const inputRef = useRef<HTMLInputElement>(null);
  const [problem, setProblem] = useState<string>();

  const resumeWith = useCallback(
    (
      input: Blob,
      keep?: (
        uploaded: UploadedFile,
        file: { contentType: string; name: string }
      ) => void
    ): void => {
      const ending = new AbortController();
      const started = resumeLeftUpload(id, input, {
        askedIn: ASKED_IN,
        confirm: (cost) =>
          askPrice(
            { appName: source, cost, name, size: input.size },
            ending.signal
          ),
        onUploaded: keep,
      });

      if (started && "refused" in started) {
        ending.abort();
        setProblem(started.refused);

        return;
      }

      setProblem(undefined);
      started?.outcome
        .finally(() => ending.abort())
        .catch(() => {
          // empty
        });
    },
    [askPrice, id, name, source]
  );

  const keepRecordOf = useCallback(
    async (
      at: string
    ): Promise<
      | ((
          uploaded: UploadedFile,
          file: { contentType: string; name: string }
        ) => void)
      | undefined
    > => {
      const original = await readOriginal({ readFile, stat }, at);

      if ("text" in original) return undefined;

      const hashing = blake3Hex(original.bytes);

      hashing.catch(() => {
        // empty
      });

      return (uploaded, { contentType, name: uploadedAs }) => {
        keepUploadedFile(
          {
            contentType,
            file: original.file,
            fs: { stat },
            hashing,
            name: uploadedAs,
          },
          uploaded
        ).catch(() => {
          // empty
        });
      };
    },
    [readFile, stat]
  );
  const resumeBatch = useCallback(async (): Promise<void> => {
    const ending = new AbortController();

    setProblem(undefined);

    const ended = await resumeLeftBatch(id, {
      confirm: (cost) =>
        askPrice(
          { appName: source, cost, name, size: item.size },
          ending.signal
        ),
      onFile: (_key, outcome) => {
        if (outcome.status !== "uploaded" || outcome.path === undefined) return;

        const { contentType, path: at, uploaded } = outcome;

        keepRecordOf(at)
          .then((keep) => keep?.(uploaded, { contentType, name: basename(at) }))
          .catch(() => {
            // empty
          });
      },
      onPhase: () => {
        // empty
      },
    }).finally(() => ending.abort());

    if (ended?.text && ended.retained > 0) setProblem(ended.text);
  }, [askPrice, id, item.size, keepRecordOf, name, source]);
  const resume = useCallback(async (): Promise<void> => {
    if (isLeftBatchItem(id)) {
      await resumeBatch();

      return;
    }

    if (!path) {
      inputRef.current?.click();

      return;
    }

    const original = await readOriginal({ readFile, stat }, path);

    if ("text" in original) {
      setProblem(original.text);

      return;
    }

    const hashing = blake3Hex(original.bytes);

    hashing.catch(() => {
      // empty
    });
    resumeWith(
      new Blob([new Uint8Array(original.bytes)]),
      (uploaded, { contentType, name: uploadedAs }) => {
        keepUploadedFile(
          {
            contentType,
            file: original.file,
            fs: { stat },
            hashing,
            name: uploadedAs,
          },
          uploaded
        ).catch(() => {
          // empty
        });
      }
    );
  }, [id, path, readFile, resumeBatch, resumeWith, stat]);

  return (
    <>
      <div className="actions">
        <button
          onClick={() => {
            resume().catch(() => {
              // empty
            });
          }}
          title={
            isLeftBatchItem(id)
              ? "Finish the batch from its prepared records: nothing is paid twice"
              : path
                ? "Finish the upload with the file at its place: nothing is paid twice"
                : "Choose the same file again to finish the upload: nothing is paid twice"
          }
          type="button"
        >
          Resume
        </button>
        <button onClick={() => discardUpload(id)} type="button">
          Discard
        </button>
      </div>
      <input
        ref={inputRef}
        aria-label={`The file of ${name}, to finish its upload`}
        onChange={() => {
          const input = inputRef.current;
          const [file] = input?.files ?? [];

          if (input) input.value = "";
          if (file) resumeWith(file);
        }}
        type="file"
        hidden
      />
      {problem && (
        <p className="refused" role="alert">
          {problem}
        </p>
      )}
    </>
  );
};

export default memo(LeftUploadActions);
