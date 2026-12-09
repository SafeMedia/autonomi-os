import { basename, extname } from "path";
import { useEffect, useState, useSyncExternalStore } from "react";
import { systemWordOf } from "components/system/Library/items";
import { copyLink, shareLinkOf } from "components/system/Library/linked";
import { recentTitleOf } from "components/system/Library/recent";
import { recognizeOnAutonomi } from "components/system/Library/recognize";
import {
  LINK_COPIED_TEXT,
  LINK_NOT_COPIED_TEXT,
  LOOKING_FOR_COPY_TEXT,
} from "components/system/Library/texts";
import { type LibraryConfig } from "components/system/Library/types";
import { useFileSystemActions } from "contexts/fileSystem";
import { subscribeSync, syncRecordOf } from "utils/apps/fileSync";
import { MILLISECONDS_IN_SECOND } from "utils/constants";


export const COPY_SHARE_LINK_LABEL = "Copy share link";
const SAID_FOR_MS = 2 * MILLISECONDS_IN_SECOND;
export const RECOGNIZE_DELAY_MS = 2 * MILLISECONDS_IN_SECOND;

const noAddress = (): undefined => undefined;

const sharedTitleOf = (config: LibraryConfig, path: string): string =>
  recentTitleOf(config.recentKey, path) ?? basename(path, extname(path));

const CopyShareLink: FC<{
  config: LibraryConfig;
  file: string;
  id: string;
}> = ({ config, file, id }) => {
  const address = useSyncExternalStore(
    subscribeSync,
    () => syncRecordOf(file)?.address,
    noAddress
  );
  const { readFile, stat } = useFileSystemActions();
  const [shared, setShared] = useState<{ copied: boolean; file: string }>();
  const [lookingFor, setLookingFor] = useState<string>();
  const said =
    shared?.file === file
      ? shared.copied
        ? LINK_COPIED_TEXT
        : LINK_NOT_COPIED_TEXT
      : undefined;

  useEffect(() => {
    const timer = shared
      ? window.setTimeout(() => setShared(undefined), SAID_FOR_MS)
      : undefined;

    return () => window.clearTimeout(timer);
  }, [shared]);

  useEffect(() => {
    const controller = new AbortController();
    const timer = address
      ? undefined
      : window.setTimeout(() => {
          setLookingFor(file);
          recognizeOnAutonomi({ readFile, stat }, file, controller.signal)
            .catch(() => {
              // empty
            })
            .finally(() =>
              setLookingFor((current) =>
                current === file ? undefined : current
              )
            );
        }, RECOGNIZE_DELAY_MS);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [address, file, readFile, stat]);

  return (
    <>
      <button
        className="share"
        disabled={!address}
        onClick={() => {
          if (address) {
            copyLink(
              shareLinkOf(id, {
                address,
                system: systemWordOf(config, file),
                title: sharedTitleOf(config, file),
              })
            ).then((copied) => setShared({ copied, file }));
          }
        }}
        title={
          address
            ? undefined
            : lookingFor === file
              ? LOOKING_FOR_COPY_TEXT
              : config.texts.noShareLink
        }
        type="button"
      >
        {said ?? COPY_SHARE_LINK_LABEL}
      </button>
      {
}
      <p className="said" role="status">
        {said}
      </p>
    </>
  );
};

export default CopyShareLink;
