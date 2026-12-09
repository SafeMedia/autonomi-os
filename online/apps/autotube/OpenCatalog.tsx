import { useRef, useState } from "react";
import { autonomiAddressOf } from "apps/autotube/format";
import {
  CATALOG_FILE_INPUT_LABEL,
  COMPUTER_FILE_LABEL,
  INVALID_ADDRESS_TEXT,
  OS_FILE_LABEL,
} from "apps/autotube/ImportSheet";
import { type CatalogHandle } from "apps/autotube/useCatalog";
import useLoadCatalog, {
  DOWNLOADING_TEXT,
  loadQuestionText,
} from "apps/autotube/useLoadCatalog";


export const OPEN_CATALOG_LABEL = "Open a catalog…";
export const BY_ADDRESS_LABEL = "By Autonomi address";
export const CATALOG_ADDRESS_LABEL = "Address of a catalog";
export const OPEN_LABEL = "Open";
export const OPEN_WAYS_LABEL = "Ways to open a catalog";

type OpenCatalogProps = {
  onOpenFile: () => void;
  openSaved: CatalogHandle["openSaved"];
  primary?: boolean;
  saveNew: CatalogHandle["saveNew"];
};

const OpenCatalog: FC<OpenCatalogProps> = ({
  onOpenFile,
  openSaved,
  primary = false,
  saveNew,
}) => {
  const [shown, setShown] = useState(false);
  const [byAddress, setByAddress] = useState(false);
  const [text, setText] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);
  const { askToLoad, cancel, chooseFile, load, loading, saveLoaded } =
    useLoadCatalog({ openSaved, saveNew });
  const address = autonomiAddressOf(text);
  const invalid = text.trim() !== "" && !address;
  const busy = loading.state === "reading" || loading.state === "downloading";

  return (
    <>
      <button
        aria-expanded={shown}
        className={primary ? "pill primary" : "pill"}
        onClick={() => setShown((was) => !was)}
        type="button"
      >
        {OPEN_CATALOG_LABEL}
      </button>
      {shown && (
        <div aria-label={OPEN_WAYS_LABEL} className="open-ways" role="group">
          <div className="actions">
            <button
              className="pill"
              disabled={busy}
              onClick={onOpenFile}
              type="button"
            >
              {OS_FILE_LABEL}
            </button>
            <button
              aria-pressed={byAddress}
              className="pill"
              onClick={() => setByAddress((was) => !was)}
              type="button"
            >
              {BY_ADDRESS_LABEL}
            </button>
            <button
              className="pill"
              disabled={busy}
              onClick={() => fileRef.current?.click()}
              type="button"
            >
              {COMPUTER_FILE_LABEL}
            </button>
          </div>
          <input
            ref={fileRef}
            accept=".json,application/json"
            aria-label={CATALOG_FILE_INPUT_LABEL}
            onChange={({ target }) => {
              const [file] = target.files ?? [];

              if (file && !busy) chooseFile(file);
              Object.assign(target, { value: "" });
            }}
            type="file"
            hidden
          />
          {byAddress && (
            <div className="address-row">
              <input
                aria-invalid={invalid || undefined}
                aria-label={CATALOG_ADDRESS_LABEL}
                className="address-field"
                onChange={({ target }) => {
                  setText(target.value);
                  cancel();
                }}
                onKeyDown={(event) => {
                  if (event.key === "Enter" && address && !busy) {
                    askToLoad(text);
                  }
                }}
                placeholder="Autonomi Address"
                spellCheck={false}
                type="text"
                value={text}
              />
              <button
                className="pill"
                disabled={!address || busy}
                onClick={() => askToLoad(text)}
                type="button"
              >
                {OPEN_LABEL}
              </button>
            </div>
          )}
          {byAddress && invalid && (
            <p className="sheet-problem" role="alert">
              {INVALID_ADDRESS_TEXT}
            </p>
          )}
          {loading.state === "asking" && (
            <div aria-label="Confirm" className="confirm" role="group">
              <p>{loadQuestionText(loading.name, loading.size)}</p>
              <div className="sheet-buttons end">
                <button className="pill primary" onClick={load} type="button">
                  Download
                </button>
                <button className="pill" onClick={cancel} type="button">
                  Cancel
                </button>
              </div>
            </div>
          )}
          {loading.state === "ready" && (
            <div aria-label="Save" className="confirm" role="group">
              <p>{loading.text}</p>
              <div className="sheet-buttons end">
                <button
                  className="pill primary"
                  onClick={saveLoaded}
                  type="button"
                >
                  Save…
                </button>
                <button className="pill" onClick={cancel} type="button">
                  Cancel
                </button>
              </div>
            </div>
          )}
          {loading.state === "reading" && <p role="status">{loading.text}</p>}
          {loading.state === "downloading" && (
            <p role="status">{DOWNLOADING_TEXT}</p>
          )}
          {(loading.state === "done" || loading.state === "failed") && (
            <p
              className={loading.state === "failed" ? "sheet-problem" : "note"}
              role="status"
            >
              {loading.text}
            </p>
          )}
        </div>
      )}
    </>
  );
};

export default OpenCatalog;
