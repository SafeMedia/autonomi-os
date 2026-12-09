import { memo, useCallback, useEffect, useRef, useState } from "react";
import {
  type Catalog,
  cleanText,
  emptyCatalog,
  MAX_TITLE_LENGTH,
  serializeCatalog,
} from "apps/automusic/catalog";
import CatalogsSection from "apps/automusic/CatalogsSection";
import { cacheSize, clearCache } from "apps/automusic/coverCache";
import {
  autonomiAddressOf,
  getFormattedSize,
  plural,
  portableName,
  songCount,
} from "apps/automusic/format";
import { confirmDialog, readFile } from "apps/automusic/os";
import { loadPictures, missingPictures } from "apps/automusic/pictures";
import { clearPlayState } from "apps/automusic/playState";
import {
  AUTOMUSIC_THEMES,
  type AutoMusicTheme,
  MAX_VOLUME,
  setSetting,
  useSettings,
} from "apps/automusic/settings";
import Switch from "apps/automusic/Switch";
import { type CatalogHandle } from "apps/automusic/useCatalog";
import { type DefaultCatalogs } from "apps/automusic/useDefaultCatalogs";
import useLoadCatalog, {
  busyText,
  dialogFailureText,
  loadQuestionText,
  nowUsingText,
} from "apps/automusic/useLoadCatalog";
import { type SettingsSection } from "apps/automusic/useViewHistory";


export const APP_VERSION = "1.0.6";
export const CATALOG_SCHEMA_VERSION = 1;
export const SETTINGS_TITLE = "Settings";
export const THEME_LABELS: Readonly<Record<AutoMusicTheme, string>> = {
  dark: "Dark",
  light: "Light",
  system: "System",
};
export const NO_FOLDER_TEXT = "None: AutoMusic opens only the files you choose.";
export const CLEAR_HISTORY_QUESTION =
  "Clear the play history? Recently played, the play counts and the last song are forgotten.";
export const CLEAR_CACHE_QUESTION =
  "Clear the cover cache? Covers on Autonomi are downloaded again as they are shown.";
export const ABOUT_TEXT =
  "Plays music stored on the Autonomi network, and the songs in a folder of this OS, from a catalog you keep and the catalogs the OS gives it.";
export const TITLE_HELP = "The name the library is shown and shared by.";
export const NEW_CATALOG_HELP =
  "An empty catalog of this title, made in the folder (or saved where you choose) and used from then on.";
export const NO_TITLE_TEXT = "Give the new catalog a title.";
export const LOAD_HELP =
  "A catalog a friend shared: the OS reads its size first, then downloads it; it is saved in the folder and used.";
export {
  loadQuestionText,
  notACatalogText,
  nowUsingText,
  TOO_LARGE_FILE_TEXT,
} from "apps/automusic/useLoadCatalog";
export const SHARE_HELP =
  "Uploads the songs on Autonomi as a catalog a friend can load by its address (the OS asks the price).";
export const EXPORT_HELP = "A copy of the catalog file, saved under a free name.";
export const ADD_MUSIC_HELP =
  "Songs from the Music folder, files of this computer, or songs by their Autonomi address.";
export const PICTURES_HELP =
  "Covers at Autonomi addresses are downloaded as their cards are shown; here they can be loaded all at once, into the cache.";
export const PICTURES_AT_ONCE = 100;
export const loadingPicturesText = (done: number, total: number): string =>
  `Loading ${done} of ${total}…`;
export const loadedPicturesText = (loaded: number, failed: number): string =>
  `Loaded ${loaded}${failed > 0 ? `; ${failed} could not be` : ""}.`;
export const failedPicturesText = (count: number): string =>
  `${count} ${count === 1 ? "cover" : "covers"} could not be loaded and ${count === 1 ? "is" : "are"} set aside while AutoMusic is open.`;
export const catalogFileName = (title: string): string | undefined => {
  const stem = portableName(title);

  return stem && `${stem}.json`;
};

type SettingsPageProps = {
  catalog: CatalogHandle;
  counts: { albums: number; artists: number; playlists: number; songs: number };
  defaults: DefaultCatalogs;
  failedPictures: ReadonlySet<string>;
  library?: Catalog;
  onAddMusic: () => void;
  onChooseFolder: () => void;
  onFailedPictures: (failed: ReadonlySet<string>) => void;
  onOpenCatalog: () => void;
  onShare: () => void;
  openProblem?: string;
  section?: SettingsSection;
};

const Row: FC<{
  children: React.ReactNode;
  help?: string;
  label: string;
}> = ({ children, help, label }) => (
  <div className="setting">
    <div className="words">
      <span className="label">{label}</span>
      {help && <p className="help">{help}</p>}
    </div>
    <div className="choices">{children}</div>
  </div>
);

const SettingsPage: FC<SettingsPageProps> = ({
  catalog,
  counts,
  defaults,
  failedPictures,
  library,
  onAddMusic,
  onChooseFolder,
  onFailedPictures,
  onOpenCatalog,
  onShare,
  openProblem,
  section,
}) => {
  const settings = useSettings();
  const mountedRef = useRef(false);
  const loadingPicturesRef = useRef<AbortController>(undefined);
  const [cache, setCache] = useState(() => cacheSize());
  const [cleared, setCleared] = useState<string>();
  const [titleText, setTitleText] = useState<string>();
  const [titleNote, setTitleNote] = useState<string>();
  const [newTitle, setNewTitle] = useState("");
  const [created, setCreated] = useState<{ failed: boolean; text: string }>();
  const [loadText, setLoadText] = useState("");
  const load = useLoadCatalog(catalog);
  const { loading } = load;
  const [exported, setExported] = useState<string>();
  const [pictures, setPictures] = useState<string>();
  const [loadingPictures, setLoadingPictures] = useState(false);
  const [folderVersion, setFolderVersion] = useState(0);
  const shown = catalog.catalog;
  const { checkFolder, openSaved, saveNew } = catalog;
  const pictured = library ?? shown;
  const missing = pictured ? missingPictures(pictured) : [];

  useEffect(() => {
    checkFolder().catch(() => {
  // empty
});
  }, [checkFolder]);

  useEffect(() => {
    mountedRef.current = true;

    return () => {
      mountedRef.current = false;
      loadingPicturesRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    setTitleText(undefined);
    setTitleNote(undefined);
  }, [  catalog.file]);

  useEffect(() => {
    if (loading.state === "done") setLoadText("");
  }, [loading]);

  const cleanTitle = cleanText(titleText ?? "", MAX_TITLE_LENGTH);
  const titleChanged =
    titleText !== undefined && cleanTitle !== (shown?.title ?? "");

  const saveTitle = useCallback(async (): Promise<void> => {
    if (!titleChanged) return;

    const saved = await catalog.change((current) => {
      if ((current.title ?? "") === cleanTitle) return current;

      const { title: _before, ...rest } = current;

      return cleanTitle ? { ...rest, title: cleanTitle } : rest;
    });

    if (!mountedRef.current) return;

    if ("problem" in saved) {
      setTitleNote(`The title was not saved: ${saved.problem}`);
    } else {
      setTitleText(undefined);
      setTitleNote("Title saved.");
    }
  }, [catalog, cleanTitle, titleChanged]);

  const createCatalog = useCallback(async (): Promise<void> => {
    const title = cleanText(newTitle, MAX_TITLE_LENGTH);
    const name = title ? catalogFileName(title) : undefined;

    if (!title || !name) {
      setCreated({ failed: true, text: NO_TITLE_TEXT });
      return;
    }

    const bytes = new TextEncoder().encode(
      serializeCatalog(emptyCatalog(title))
    );

    try {
      const saved = await saveNew(name, bytes);

      if (!saved) return;

      openSaved(saved, bytes);
      if (mountedRef.current) {
        setNewTitle("");
        setCreated({ failed: false, text: nowUsingText(saved.name) });
      }
    } catch (error) {
      if (mountedRef.current) {
        setCreated({
          failed: true,
          text: dialogFailureText("The catalog was not made", error),
        });
      }
    }
  }, [newTitle, openSaved, saveNew]);

  const askToLoad = useCallback((): void => {
    const address = autonomiAddressOf(loadText);

    if (!address) return;

    load.askToLoad(address).catch(() => {
      // empty
    });
  }, [load, loadText]);

  const exportCopy = useCallback(async (): Promise<void> => {
    const { file } = catalog;

    if (!file) return;

    try {
      const bytes = await readFile(file.handle).catch(() =>
        new TextEncoder().encode(serializeCatalog(shown ?? emptyCatalog()))
      );
      const saved = await saveNew(file.name, bytes);

      if (saved && mountedRef.current) {
        setExported(`Saved a copy as ${saved.name}.`);
        setFolderVersion((version) => version + 1);
      }
    } catch {
      if (mountedRef.current) setExported("The copy could not be saved.");
    }
  }, [catalog, saveNew, shown]);

  const clearHistory = useCallback(async (): Promise<void> => {
    if (await confirmDialog(CLEAR_HISTORY_QUESTION).catch(() => false)) {
      clearPlayState();
      if (mountedRef.current) setCleared("The play history was cleared.");
    }
  }, []);
  const clearCovers = useCallback(async (): Promise<void> => {
    if (await confirmDialog(CLEAR_CACHE_QUESTION).catch(() => false)) {
      clearCache();
      if (mountedRef.current) {
        setCache(cacheSize());
        setCleared("The cover cache was cleared.");
      }
    }
  }, []);

  const loadCovers = useCallback(
    async (addresses: readonly string[]): Promise<void> => {
      if (addresses.length === 0 || loadingPictures) return;

      const controller = new AbortController();
      const wanted = addresses.slice(0, PICTURES_AT_ONCE);
      const failedNow = new Set<string>();

      loadingPicturesRef.current = controller;
      setLoadingPictures(true);
      setPictures(loadingPicturesText(0, wanted.length));

      const { failed, loaded } = await loadPictures(wanted, {
        onFailed: (address) => failedNow.add(address),
        onProgress: (done) => {
          if (mountedRef.current) setPictures(loadingPicturesText(done, wanted.length));
        },
        signal: controller.signal,
      });

      if (!mountedRef.current) return;

      onFailedPictures(
        new Set([
          ...[...failedPictures].filter((address) => !wanted.includes(address)),
          ...failedNow,
        ])
      );
      setCache(cacheSize());
      setLoadingPictures(false);
      setPictures(loadedPicturesText(loaded, failed));
    },
    [failedPictures, loadingPictures, onFailedPictures]
  );

  return (
    <>
      <section className="header">
        <h1 className="greeting">{SETTINGS_TITLE}</h1>
      </section>
      <div className="settings">
        <h2>Appearance</h2>
        <Row label="Theme">
          <div aria-label="Theme" className="choices" role="radiogroup">
            {AUTOMUSIC_THEMES.map((theme) => (
              <button
                key={theme}
                aria-checked={settings.theme === theme}
                className="chip"
                onClick={() => setSetting("theme", theme)}
                role="radio"
                type="button"
              >
                {THEME_LABELS[theme]}
              </button>
            ))}
          </div>
        </Row>
        <h2>Playback</h2>
        <Row help="The volume songs play at when AutoMusic opens." label="Volume">
          <input
            aria-label="Volume"
            className="slider"
            max={MAX_VOLUME}
            min={0}
            onChange={(event) => setSetting("volume", Number(event.target.value))}
            step={1}
            style={{ "--am-slider-value": `${settings.volume}%` } as React.CSSProperties}
            type="range"
            value={settings.volume}
          />
        </Row>
        <Switch
          checked={settings.rememberLast}
          help="The last song and where it stopped are kept: it is in the bar when AutoMusic opens again, ready to go on."
          label="Remember where I stopped"
          onChange={(on) => setSetting("rememberLast", on)}
        />
        <Switch
          checked={settings.autoplay}
          help="When a song ends, the rest of the album, playlist or list it was played from plays on."
          label="Autoplay the rest of the list"
          onChange={(on) => setSetting("autoplay", on)}
        />
        <h2>Library</h2>
        <Row help={titleNote ?? TITLE_HELP} label="Title">
          <input
            aria-label="Title of the catalog"
            className="field-input"
            disabled={!catalog.file}
            maxLength={MAX_TITLE_LENGTH}
            onChange={(event) => setTitleText(event.target.value)}
            type="text"
            value={titleText ?? shown?.title ?? ""}
          />
          <button
            className="pill"
            disabled={!titleChanged}
            onClick={() => {
              saveTitle().catch(() => {
  // empty
});
            }}
            type="button"
          >
            Save
          </button>
        </Row>
        <Row
          help={
            catalog.folder
              ? `${catalog.folder.folder}: AutoMusic opens its catalog there, and plays the songs you keep there. Change it in the App Store, or here.`
              : NO_FOLDER_TEXT
          }
          label="Folder"
        >
          <button className="pill" onClick={onChooseFolder} type="button">
            {catalog.folder ? "Change…" : "Choose folder"}
          </button>
        </Row>
        <Row
          help={`${catalog.name ?? "None open"}${
            shown
              ? ` · ${songCount(counts.songs)} · ${plural(counts.albums, "album")} · ${plural(counts.artists, "artist")} · ${plural(counts.playlists, "playlist")}`
              : ""
          }${openProblem ? ` · ${openProblem}` : ""}`}
          label="Catalog file"
        >
          <button className="pill" onClick={onOpenCatalog} type="button">
            Choose…
          </button>
          <button
            className="pill"
            disabled={!catalog.file}
            onClick={() => {
              catalog.reload().catch(() => {
  // empty
});
            }}
            type="button"
          >
            Reload
          </button>
        </Row>
        <Row help={ADD_MUSIC_HELP} label="Add music…">
          <button className="pill primary" onClick={onAddMusic} type="button">
            Add music
          </button>
        </Row>
        <Row help={created?.text ?? NEW_CATALOG_HELP} label="New catalog…">
          <input
            aria-label="Title of a new catalog"
            className="field-input"
            maxLength={MAX_TITLE_LENGTH}
            onChange={(event) => setNewTitle(event.target.value)}
            placeholder="Title"
            type="text"
            value={newTitle}
          />
          <button
            className="pill"
            disabled={!newTitle.trim()}
            onClick={() => {
              createCatalog().catch(() => {
  // empty
});
            }}
            type="button"
          >
            Create
          </button>
        </Row>
        <Row help={LOAD_HELP} label="Load from Autonomi address…">
          <input
            aria-label="Address of a catalog"
            className="field-input"
            onChange={(event) => {
              setLoadText(event.target.value);
              load.cancel();
            }}
            placeholder="Autonomi Address"
            type="text"
            value={loadText}
          />
          <button
            className="pill"
            disabled={
              !autonomiAddressOf(loadText) || busyText(loading) !== undefined
            }
            onClick={askToLoad}
            type="button"
          >
            Load
          </button>
        </Row>
        {loading.state === "asking" && (
          <div aria-label="Confirm" className="setting" role="group">
            <div className="words">
              <p className="help">{loadQuestionText(loading.name, loading.size)}</p>
            </div>
            <div className="choices">
              <button className="pill ghost" onClick={load.cancel} type="button">
                Cancel
              </button>
              <button
                className="pill primary"
                onClick={() => {
                  load.load().catch(() => {
  // empty
});
                }}
                type="button"
              >
                Download
              </button>
            </div>
          </div>
        )}
        {loading.state === "downloaded" && (
          <div aria-label="Save" className="setting" role="group">
            <div className="words">
              <p className="help">Downloaded: save it as {loading.name} and use it?</p>
            </div>
            <div className="choices">
              <button className="pill ghost" onClick={load.cancel} type="button">
                Cancel
              </button>
              <button
                className="pill primary"
                onClick={() => {
                  load.saveLoaded().catch(() => {
  // empty
});
                }}
                type="button"
              >
                Save and use
              </button>
            </div>
          </div>
        )}
        {busyText(loading) && (
          <p className="dim" role="status">
            {busyText(loading)}
          </p>
        )}
        {(loading.state === "failed" || loading.state === "done") && (
          <p role={loading.state === "failed" ? "alert" : "status"}>{loading.text}</p>
        )}
        <Row help={exported ?? EXPORT_HELP} label="Export a copy…">
          <button
            className="pill"
            disabled={!catalog.file}
            onClick={() => {
              exportCopy().catch(() => {
  // empty
});
            }}
            type="button"
          >
            Export
          </button>
        </Row>
        <Row help={SHARE_HELP} label="Share on Autonomi…">
          <button className="pill" disabled={!shown} onClick={onShare} type="button">
            Share…
          </button>
        </Row>
        <CatalogsSection
          catalog={catalog}
          counts={counts}
          defaults={defaults}
          scrolledTo={section === "catalogs"}
          version={folderVersion}
        />
        <h2>Data</h2>
        <Row help="Recently played, play counts and the last song, kept in AutoMusic's storage." label="Play history">
          <button
            className="pill"
            onClick={() => {
              clearHistory().catch(() => {
  // empty
});
            }}
            type="button"
          >
            Clear
          </button>
        </Row>
        <Row
          help={`${cache.count} ${cache.count === 1 ? "cover" : "covers"} on Autonomi kept, ${getFormattedSize(cache.bytes)}.`}
          label="Cover cache"
        >
          <button
            className="pill"
            disabled={cache.count === 0}
            onClick={() => {
              clearCovers().catch(() => {
  // empty
});
            }}
            type="button"
          >
            Clear
          </button>
        </Row>
        <Row
          help={`${pictures ?? PICTURES_HELP}${failedPictures.size > 0 ? ` ${failedPicturesText(failedPictures.size)}` : ""}`}
          label="Covers on Autonomi"
        >
          {loadingPictures ? (
            <button
              className="pill"
              onClick={() => loadingPicturesRef.current?.abort()}
              type="button"
            >
              Stop
            </button>
          ) : (
            <>
              <button
                className="pill"
                disabled={missing.length === 0}
                onClick={() => {
                  loadCovers(missing.filter((address) => !failedPictures.has(address))).catch(() => {
  // empty
});
                }}
                type="button"
              >
                {`Load ${missing.length}`}
              </button>
              {failedPictures.size > 0 && (
                <button
                  className="pill"
                  onClick={() => {
                    loadCovers([...failedPictures]).catch(() => {
  // empty
});
                  }}
                  type="button"
                >
                  Retry
                </button>
              )}
            </>
          )}
        </Row>
        {cleared && (
          <p className="dim" role="status">
            {cleared}
          </p>
        )}
        <h2>About</h2>
        <p className="dim">
          AutoMusic {APP_VERSION}. {ABOUT_TEXT} Catalog schema version{" "}
          {CATALOG_SCHEMA_VERSION}.
        </p>
      </div>
    </>
  );
};

export default memo(SettingsPage);
