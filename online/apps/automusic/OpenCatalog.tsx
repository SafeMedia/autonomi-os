import {
  type ChangeEvent,
  memo,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import {
  autonomiAddressOf,
  INVALID_ADDRESS_TEXT,
} from "apps/automusic/format";
import { type CatalogHandle } from "apps/automusic/useCatalog";
import useLoadCatalog, {
  busyText,
  CATALOG_FILE_TYPES,
  loadQuestionText,
} from "apps/automusic/useLoadCatalog";


export const OPEN_CATALOG_LABEL = "Open a catalog…";
export const OS_FILE_LABEL = "A file of the OS…";
export const BY_ADDRESS_LABEL = "By Autonomi address";
export const COMPUTER_FILE_LABEL = "A file of this computer…";
export const CATALOGS_LABEL = "Catalogs in Settings";
export const OPEN_LABEL = "Open";
export const WAYS_LABEL = "Ways to open a catalog";
export const ADDRESS_FIELD_LABEL = "Address of a catalog to open";
export const FILE_FIELD_LABEL = "Catalog file of this computer";

export type OpenWay = "address";

type OpenCatalogProps = {
  catalog: CatalogHandle;
  expanded?: boolean;
  label?: string;
  onCatalogs?: () => void;
  onOpenFile: () => void;
  primary?: boolean;
  way?: OpenWay;
};

const OpenCatalog: FC<OpenCatalogProps> = ({
  catalog,
  expanded = false,
  label = OPEN_CATALOG_LABEL,
  onCatalogs,
  onOpenFile,
  primary = false,
  way,
}) => {
  const load = useLoadCatalog(catalog);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [shown, setShown] = useState(expanded);
  const [pressed, setPressed] = useState<OpenWay | undefined>(way);
  const [addressText, setAddressText] = useState("");
  const { loading } = load;
  const busy = busyText(loading);
  const address = autonomiAddressOf(addressText);
  const invalidAddress = addressText.trim() !== "" && !address;

  useEffect(() => {
    if (expanded) setShown(true);
  }, [expanded]);

  const openAddress = useCallback((): void => {
    if (!address) return;

    load.askToLoad(address).catch(() => {
      // empty
    });
  }, [address, load]);
  const chooseOnComputer = useCallback(
    async (event: ChangeEvent<HTMLInputElement>): Promise<void> => {
      const [file] = [...(event.target.files ?? [])];

      if (fileInputRef.current) fileInputRef.current.value = "";
      if (file) await load.openFile(file);
    },
    [load]
  );

  if (!shown) {
    return (
      <button
        className={primary ? "pill primary" : "pill"}
        onClick={() => setShown(true)}
        type="button"
      >
        {label}
      </button>
    );
  }

  return (
    <div aria-label={WAYS_LABEL} className="open-ways" role="group">
      <div className="buttons">
        <button className="pill" onClick={onOpenFile} type="button">
          {OS_FILE_LABEL}
        </button>
        <button
          aria-pressed={pressed === "address"}
          className={pressed === "address" ? "pill primary" : "pill"}
          onClick={() => setPressed("address")}
          type="button"
        >
          {BY_ADDRESS_LABEL}
        </button>
        <button
          className="pill"
          onClick={() => fileInputRef.current?.click()}
          type="button"
        >
          {COMPUTER_FILE_LABEL}
        </button>
        {onCatalogs && (
          <button className="pill" onClick={onCatalogs} type="button">
            {CATALOGS_LABEL}
          </button>
        )}
        <input
          ref={fileInputRef}
          accept={CATALOG_FILE_TYPES}
          aria-label={FILE_FIELD_LABEL}
          onChange={(event) => {
            chooseOnComputer(event).catch(() => {
              // empty
            });
          }}
          type="file"
          hidden
        />
      </div>
      {pressed === "address" && (
        <div className="check">
          <input
            aria-label={ADDRESS_FIELD_LABEL}
            className="field-input"
            onChange={(event) => {
              setAddressText(event.target.value);
              load.cancel();
            }}
            placeholder="Autonomi Address"
            type="text"
            value={addressText}
          />
          <button
            className="pill primary"
            disabled={!address || busy !== undefined}
            onClick={openAddress}
            type="button"
          >
            {OPEN_LABEL}
          </button>
        </div>
      )}
      {invalidAddress && <p role="alert">{INVALID_ADDRESS_TEXT}</p>}
      {loading.state === "asking" && (
        <>
          <p>{loadQuestionText(loading.name, loading.size)}</p>
          <div className="buttons">
            <button className="pill ghost" onClick={load.cancel} type="button">
              Cancel
            </button>
            <button
              className="pill primary"
              onClick={() => {
                load.load(true).catch(() => {
                  // empty
                });
              }}
              type="button"
            >
              Download
            </button>
          </div>
        </>
      )}
      {busy && (
        <p className="dim" role="status">
          {busy}
        </p>
      )}
      {loading.state === "failed" && <p role="alert">{loading.text}</p>}
      {loading.state === "done" && <p role="status">{loading.text}</p>}
    </div>
  );
};

export default memo(OpenCatalog);
