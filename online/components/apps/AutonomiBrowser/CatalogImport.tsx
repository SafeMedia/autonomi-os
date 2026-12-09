import { basename, dirname } from "path";
import { useCallback, useEffect, useRef, useState } from "react";
import { SEARCH_KIND } from "components/apps/AutonomiBrowser/searchCatalogs";
import { CATALOGS_FOLDER } from "components/apps/CatalogCrafter/kinds";
import { ADDRESS_INPUT_PROPS } from "components/apps/FileExplorer/AddressBar";
import useFilePicker from "components/system/Dialogs/FilePicker/useFilePicker";
import StyledButton from "components/system/Dialogs/StyledButton";
import { NOT_ADDRESS_TEXT } from "components/system/Library/texts";
import { useFileSystemActions } from "contexts/fileSystem";
import {
  isAutonomiDownloadError,
  normalizeAutonomiAddress,
} from "utils/apps/autonomiSource";
import {
  CATALOG_IMPORTING_TEXT,
  CATALOG_NOT_DOWNLOADED_TEXT,
  CATALOG_NOT_SAVED_TEXT,
  type CatalogImport,
  importCatalogFromAddress,
  importCatalogFromFile,
  importedText,
} from "utils/apps/catalogImport";
import { AUTONOMI_OFF_TEXT, autonomiAllowed } from "utils/connections";


export const IMPORT_LABEL = "Import";
export const CHOOSE_FILE_LABEL = "Choose file…";
export const IMPORT_ADDRESS_LABEL = "Autonomi address of a catalog";
export const IMPORT_FILE_TITLE = "Choose the address catalog to import";

export type ImportNote = { problem?: boolean; text: string };

export const listedNoteText = (path: string): string =>
  `${basename(path)} is in the OS already, in ${dirname(path)}: AutoSearch searches it.`;

export type CatalogImportState = {
  addressText: string;
  busy: boolean;
  importAddress: (address: string) => Promise<void>;
  importFromAddress: () => Promise<void>;
  importFromFile: () => Promise<void>;
  note?: ImportNote;
  setAddressText: (text: string) => void;
};

const addressOf = (text: string): string | undefined =>
  normalizeAutonomiAddress(
    text.replace(/^\s*(?:autonomi|ant):\/\//i, "").replace(/\/\s*$/, "")
  );

export const importNoteOf = (done: CatalogImport): ImportNote => {
  switch (done.state) {
    case "imported":
      return { text: importedText(done) };
    case "listed":
      return { text: listedNoteText(done.path) };
    default:
      return { problem: true, text: done.problem };
  }
};

export const useCatalogImport = (
  onImported?: () => void
): CatalogImportState => {
  const fs = useFileSystemActions();
  const pickFile = useFilePicker();
  const [addressText, setAddressText] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<ImportNote>();
  const mountedRef = useRef(false);

  useEffect(() => {
    mountedRef.current = true;

    return () => {
      mountedRef.current = false;
    };
  }, []);

  const done = useCallback(
    (result: CatalogImport): void => {
      if (!mountedRef.current) return;

      setBusy(false);
      setNote(importNoteOf(result));
      if (result.state !== "refused") {
        setAddressText("");
        onImported?.();
      }
    },
    [onImported]
  );

  const importAddress = useCallback(
    async (text: string): Promise<void> => {
      const address = addressOf(text);

      if (!address) {
        setNote({ problem: true, text: NOT_ADDRESS_TEXT });
        return;
      }
      if (!autonomiAllowed()) {
        setNote({ problem: true, text: AUTONOMI_OFF_TEXT });
        return;
      }

      setBusy(true);
      setNote({ text: CATALOG_IMPORTING_TEXT });

      try {
        done(await importCatalogFromAddress(fs, address, SEARCH_KIND));
      } catch (error) {
        if (!mountedRef.current) return;

        setBusy(false);
        setNote({
          problem: true,
          text: isAutonomiDownloadError(error)
            ? `${error.message}.`
            : error instanceof Error && error.message
              ? error.message
              : CATALOG_NOT_DOWNLOADED_TEXT,
        });
      }
    },
    [done, fs]
  );

  const importFromAddress = useCallback(
    (): Promise<void> => importAddress(addressText),
    [addressText, importAddress]
  );

  const importFromFile = useCallback(async (): Promise<void> => {
    const [path] =
      (await pickFile({
        directory: CATALOGS_FOLDER,
        mode: "open",
        title: IMPORT_FILE_TITLE,
        types: [".json"],
      })) ?? [];

    if (!path || !mountedRef.current) return;

    setBusy(true);
    setNote(undefined);

    try {
      done(await importCatalogFromFile(fs, path, SEARCH_KIND));
    } catch (error) {
      if (!mountedRef.current) return;

      setBusy(false);
      setNote({
        problem: true,
        text:
          error instanceof Error && error.message
            ? error.message
            : CATALOG_NOT_SAVED_TEXT,
      });
    }
  }, [done, fs, pickFile]);

  return {
    addressText,
    busy,
    importAddress,
    importFromAddress,
    importFromFile,
    note,
    setAddressText,
  };
};

export const CatalogImportRow: FC<{ state: CatalogImportState }> = ({
  state,
}) => (
  <div className="catalog-import">
    <div className="row">
      <input
        aria-label={IMPORT_ADDRESS_LABEL}
        disabled={state.busy}
        onChange={({ target }) => state.setAddressText(target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            state.importFromAddress().catch(() => {
              // empty
            });
          }
        }}
        placeholder="Autonomi Address"
        value={state.addressText}
        {...ADDRESS_INPUT_PROPS}
      />
      <StyledButton
        disabled={state.busy || state.addressText.trim() === ""}
        onClick={state.importFromAddress}
        type="button"
      >
        {IMPORT_LABEL}
      </StyledButton>
      <StyledButton
        disabled={state.busy}
        onClick={state.importFromFile}
        type="button"
      >
        {CHOOSE_FILE_LABEL}
      </StyledButton>
    </div>
    {state.note && (
      <p
        className={state.note.problem ? "problem" : "note"}
        role={state.note.problem ? "alert" : "status"}
      >
        {state.note.text}
      </p>
    )}
  </div>
);
