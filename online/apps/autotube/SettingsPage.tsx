import { memo, useCallback, useEffect, useId, useRef, useState } from "react";
import {
  CATALOG_VERSION,
  type CatalogVideo,
  cleanText,
  emptyCatalog,
  MAX_TITLE_LENGTH,
  serializeCatalog,
  sourceKey,
} from "apps/autotube/catalog";
import CatalogsSection from "apps/autotube/CatalogsSection";
import { autonomiAddressOf, getFormattedSize } from "apps/autotube/format";
import { type FrameMaker, FRAMES_PER_OPEN } from "apps/autotube/frameMaker";
import { catalogFileName, countsText } from "apps/autotube/functions";
import { confirmDialog, pickOpen, readFile } from "apps/autotube/os";
import { loadPictures, missingPictures } from "apps/autotube/pictures";
import Row from "apps/autotube/SettingRow";
import {
  AUTOTUBE_THEMES,
  type AutoTubeTheme,
  setSetting,
  useSettings,
} from "apps/autotube/settings";
import Switch from "apps/autotube/Switch";
import { cacheSize, clearCache } from "apps/autotube/thumbnailCache";
import { type CatalogHandle } from "apps/autotube/useCatalog";
import { type LibraryHandle } from "apps/autotube/useLibrary";
import useLoadCatalog, {
  dialogFailureText,
  DOWNLOADING_TEXT,
  loadQuestionText,
  nowUsingText,
} from "apps/autotube/useLoadCatalog";
import { type WatchHandle } from "apps/autotube/useWatchState";


export const THEME_LABELS: Readonly<Record<AutoTubeTheme, string>> = {
  dark: "Dark",
  light: "Light",
  system: "System",
};
export const AUTOPLAY_LABEL = "Autoplay next";
export const AUTOPLAY_HELP =
  "Plays the next video of a playlist when one ends.";
export const HISTORY_LABEL = "Remember where I stopped";
export const THUMBNAILS_LABEL = "Thumbnails from playback";
export const THUMBNAILS_HELP =
  "A video with no thumbnail gets the frame it shows a tenth of the way in, taken as it plays. Uses no network.";
export const CARD_FRAME_COST_MB = { high: 25, low: 20 } as const;
export const CARD_FRAMES_LABEL = "Thumbnails for cards";
export const CARD_FRAMES_HELP = `Reads about one or two records of each video, around its middle (roughly ${CARD_FRAME_COST_MB.low}–${CARD_FRAME_COST_MB.high} MB on the network per video). Off: cards without a thumbnail stay plain until you make thumbnails.`;
export const VOLUME_LABEL = "Default volume";
export const CLEAR_HISTORY_QUESTION =
  "Forget where each video was stopped, and the videos watched? The videos stay in the catalog.";
export const clearCacheQuestion = (count: number, bytes: number): string =>
  `Clear the thumbnail cache (${count} ${count === 1 ? "picture" : "pictures"}, ${getFormattedSize(bytes)})? Thumbnails on Autonomi are downloaded again as their cards are shown.`;
export const TITLE_HELP = "The name the library is shown and shared by.";
export const NEW_CATALOG_HELP =
  "An empty catalog of your own, saved where you choose and used from then on.";
export const NEW_FOLDER_CATALOG_HELP =
  "An empty catalog of your own, saved in AutoTube's folder and used from then on.";
export const NO_TITLE_TEXT = "Give the new catalog a title.";
export const FOLDER_ROW_HELP =
  "Where AutoTube keeps its catalog, and the catalogs it makes or loads. Change it in the App Store.";
export const SHARE_HELP =
  "Uploads the catalog as a public file, and gives the address to send to friends.";
export const PICTURES_HELP =
  "Thumbnails the catalog gives by an Autonomi address are downloaded as their cards are shown, and kept; Load thumbnails downloads the others.";

export const PICTURES_AT_ONCE = 100;
export const loadingPicturesText = (done: number, total: number): string =>
  `Loading ${done} of ${total}…`;
export const stoppedPicturesText = (kept: number, total: number): string =>
  `Stopped: loaded ${kept} of ${total}.`;

export const FRAMES_AT_ONCE = 12;
export const FRAMES_HELP = `Videos with no thumbnail get a frame of their own, from the middle of the video (the OS reads only the parts of it the frame needs, not the whole video): ${FRAMES_PER_OPEN} as their cards are shown while ${CARD_FRAMES_LABEL} is on, the others here. Uses the network.`;
export const makingFramesText = (done: number, total: number): string =>
  `Making ${done} of ${total}…`;
export const stoppedFramesText = (made: number, total: number): string =>
  `Stopped: made ${made} of ${total}.`;

const withoutThumbnail = (
  videos: readonly CatalogVideo[] = []
): CatalogVideo[] => {
  const seen = new Set<string>();

  return videos.filter((video) => {
    const key = sourceKey(video.source);

    if (video.thumbnail !== undefined || seen.has(key)) return false;

    seen.add(key);

    return true;
  });
};

type SettingsPageProps = {
  catalog: CatalogHandle;
  failedPictures: ReadonlySet<string>;
  frames: FrameMaker;
  library: LibraryHandle;
  onFailedPictures: React.Dispatch<React.SetStateAction<ReadonlySet<string>>>;
  onShare: () => void;
  section?: "catalogs";
  watch: WatchHandle;
};

const SettingsPage: FC<SettingsPageProps> = ({
  catalog,
  failedPictures,
  frames,
  library,
  onFailedPictures,
  onShare,
  section,
  watch,
}) => {
  const settings = useSettings();
  const id = useId();
  const mountedRef = useRef(false);
  const [loadText, setLoadText] = useState("");
  const {
    askToLoad,
    cancel: cancelLoad,
    load,
    loading,
    saveLoaded,
  } = useLoadCatalog(catalog);
  const [cleared, setCleared] = useState<string>();
  const [cache, setCache] = useState(cacheSize);
  const [missing, setMissing] = useState<string[]>([]);
  const [pictures, setPictures] = useState<string>();
  const [loadingPictures, setLoadingPictures] = useState<AbortController>();
  const [loadedSome, setLoadedSome] = useState(false);
  const loadingPicturesRef = useRef<AbortController>(undefined);
  const [framesText, setFramesText] = useState<string>();
  const [makingFrames, setMakingFrames] = useState<AbortController>();
  const [madeSomeFrames, setMadeSomeFrames] = useState(false);
  const makingFramesRef = useRef<AbortController>(undefined);
  const [exported, setExported] = useState<string>();
  const [chooseProblem, setChooseProblem] = useState<string>();
  const [titleText, setTitleText] = useState<string>();
  const [titleNote, setTitleNote] = useState<string>();
  const [newTitle, setNewTitle] = useState("");
  const [created, setCreated] = useState<{ failed: boolean; text: string }>();
  const shown = catalog.catalog;
  const pictured = library.catalog;
  const { checkFolder, open, openSaved, saveNew } = catalog;

  useEffect(() => {
    checkFolder();
  }, [checkFolder]);

  useEffect(() => {
    mountedRef.current = true;

    return () => {
      mountedRef.current = false;
      loadingPicturesRef.current?.abort();
      makingFramesRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    if (pictured) setMissing(missingPictures(pictured));
  }, [pictured]);

  useEffect(() => {
    if (!catalog.file) return;

    setTitleText(undefined);
    setTitleNote(undefined);
  }, [  catalog.file]);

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
    const name = catalogFileName(title);

    if (!title || !name) {
      setCreated({ failed: true, text: NO_TITLE_TEXT });
      return;
    }

    const bytes = new TextEncoder().encode(
      serializeCatalog({ ...emptyCatalog(), title })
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

  const chooseCatalog = useCallback(async (): Promise<void> => {
    try {
      const chosen = await pickOpen([".json"]);

      if (chosen) open(chosen);
      if (mountedRef.current) setChooseProblem(undefined);
    } catch (error) {
      if (mountedRef.current) {
        setChooseProblem(
          dialogFailureText("The catalog could not be opened", error)
        );
      }
    }
  }, [open]);

  const saveAndUse = useCallback(async (): Promise<void> => {
    if ((await saveLoaded()) && mountedRef.current) setLoadText("");
  }, [saveLoaded]);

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
      }
    } catch {
      if (mountedRef.current) setExported("The copy could not be saved.");
    }
  }, [catalog, saveNew, shown]);

  const clearHistory = useCallback(async (): Promise<void> => {
    if (!(await confirmDialog(CLEAR_HISTORY_QUESTION).catch(() => false))) {
      return;
    }

    const done = await watch.clear();

    if (mountedRef.current) {
      setCleared(
        done
          ? "Watch history cleared."
          : "The watch history could not be cleared."
      );
    }
  }, [watch]);

  const clearThumbnails = useCallback(async (): Promise<void> => {
    const now = cacheSize();
    const agreed = await confirmDialog(
      clearCacheQuestion(now.count, now.bytes)
    ).catch(() => false);

    if (!agreed) return;

    clearCache();
    if (mountedRef.current) {
      setCache(cacheSize());
      if (pictured) setMissing(missingPictures(pictured));
    }
  }, [pictured]);

  const loadThumbnails = useCallback(
    async (retry: boolean): Promise<void> => {
      if (loadingPicturesRef.current) return;

      const batch = missing
        .filter((address) => failedPictures.has(address) === retry)
        .slice(0, PICTURES_AT_ONCE);
      const total = batch.length;
      const controller = new AbortController();
      const failedNow: string[] = [];

      loadingPicturesRef.current = controller;
      setLoadingPictures(controller);
      setPictures(loadingPicturesText(0, total));

      const { failed, loaded: kept } = await loadPictures(batch, {
        onFailed: (address) => failedNow.push(address),
        onProgress: (done) => {
          if (mountedRef.current && !controller.signal.aborted) {
            setPictures(loadingPicturesText(done, total));
          }
        },
        signal: controller.signal,
      });
      const tried = new Set(batch.slice(0, kept + failed));

      loadingPicturesRef.current = undefined;
      onFailedPictures(
        (current) =>
          new Set([
            ...[...current].filter((address) => !tried.has(address)),
            ...failedNow,
          ])
      );

      if (!mountedRef.current) return;

      setLoadingPictures(undefined);
      setLoadedSome(true);

      if (controller.signal.aborted) {
        setPictures(stoppedPicturesText(kept, total));
      } else {
        setPictures(
          failed > 0
            ? `Loaded ${kept} of ${total}; ${failed} could not be.`
            : `Loaded ${kept} of ${total}.`
        );
      }
      if (pictured) setMissing(missingPictures(pictured));
      setCache(cacheSize());
    },
    [failedPictures, missing, onFailedPictures, pictured]
  );
  const bare = withoutThumbnail(pictured?.videos);
  const toMake = bare.filter((video) => !frames.hasFailed(video));

  const makeThumbnails = async (): Promise<void> => {
    if (makingFramesRef.current) return;

    const batch = toMake.slice(0, FRAMES_AT_ONCE);
    const total = batch.length;
    const controller = new AbortController();

    makingFramesRef.current = controller;
    setMakingFrames(controller);
    setFramesText(makingFramesText(0, total));

    const { failed, made, stopped } = await frames.make(batch, {
      onProgress: (done) => {
        if (mountedRef.current && !controller.signal.aborted) {
          setFramesText(makingFramesText(done, total));
        }
      },
      signal: controller.signal,
    });

    makingFramesRef.current = undefined;

    if (!mountedRef.current) return;

    setMakingFrames(undefined);
    setMadeSomeFrames(true);

    if (stopped) {
      setFramesText(stoppedFramesText(made, total));
    } else {
      setFramesText(
        failed > 0
          ? `Made ${made} of ${total}; ${failed} could not be.`
          : `Made ${made} of ${total}.`
      );
    }
  };

  const toTry = missing.filter(
    (address) => !failedPictures.has(address)
  ).length;
  const toRetry = missing.length - toTry;

  const videoCount = shown?.videos.length ?? 0;
  const playlistCount = shown?.playlists.length ?? 0;
  const positions = Object.keys(watch.state.positions).length;

  return (
    <div aria-label="Settings" className="settings-page" role="region">
      <h1 className="page-title page-heading">Settings</h1>
      <section
        aria-labelledby={`${id}-appearance`}
        className="settings-section"
      >
        <h2 className="section-title" id={`${id}-appearance`}>
          Appearance
        </h2>
        <Row
          help="System follows the light or dark mode of your computer."
          label="Theme"
        >
          <div aria-label="Theme" className="segmented" role="radiogroup">
            {AUTOTUBE_THEMES.map((theme) => (
              <button
                key={theme}
                aria-checked={settings.autoTubeTheme === theme}
                onClick={() => setSetting("autoTubeTheme", theme)}
                role="radio"
                type="button"
              >
                {THEME_LABELS[theme]}
              </button>
            ))}
          </div>
        </Row>
      </section>
      <section aria-labelledby={`${id}-playback`} className="settings-section">
        <h2 className="section-title" id={`${id}-playback`}>
          Playback
        </h2>
        <Switch
          checked={settings.autoTubeAutoplay}
          help={AUTOPLAY_HELP}
          label={AUTOPLAY_LABEL}
          onChange={(on) => setSetting("autoTubeAutoplay", on)}
        />
        <Switch
          checked={settings.autoTubeHistory}
          help="A video starts again where you stopped it, and Continue watching lists those you did not finish."
          label={HISTORY_LABEL}
          onChange={(on) => setSetting("autoTubeHistory", on)}
        />
        <Switch
          checked={settings.autoTubeThumbnailsFromPlayback}
          help={THUMBNAILS_HELP}
          label={THUMBNAILS_LABEL}
          onChange={(on) => setSetting("autoTubeThumbnailsFromPlayback", on)}
        />
        <Switch
          checked={settings.autoTubeCardFrames}
          help={CARD_FRAMES_HELP}
          label={CARD_FRAMES_LABEL}
          onChange={(on) => setSetting("autoTubeCardFrames", on)}
        />
        <Row help="The volume a video starts at." label={VOLUME_LABEL}>
          <input
            aria-label={VOLUME_LABEL}
            max={100}
            min={0}
            onChange={({ target }) =>
              setSetting("autoTubeVolume", Math.round(Number(target.value)))
            }
            step={5}
            type="range"
            value={settings.autoTubeVolume}
          />
          <span className="slider-value">{`${settings.autoTubeVolume}%`}</span>
        </Row>
      </section>
      <section aria-labelledby={`${id}-library`} className="settings-section">
        <h2 className="section-title" id={`${id}-library`}>
          Library
        </h2>
        <Row help={titleNote ?? TITLE_HELP} label="Title">
          <input
            aria-label="Title of the catalog"
            className="text-field"
            disabled={!shown}
            maxLength={MAX_TITLE_LENGTH}
            onChange={({ target }) => {
              setTitleText(target.value);
              setTitleNote(undefined);
            }}
            onKeyDown={(event) => {
              if (event.key === "Enter") saveTitle();
            }}
            placeholder="No title"
            type="text"
            value={titleText ?? shown?.title ?? ""}
          />
          <button
            className="pill"
            disabled={!titleChanged}
            onClick={saveTitle}
            type="button"
          >
            Save
          </button>
        </Row>
        {catalog.folder && (
          <Row
            help={FOLDER_ROW_HELP}
            label="Folder"
            value={catalog.folder.folder}
          />
        )}
        <Row
          help={countsText(videoCount, playlistCount)}
          label="Catalog file"
          note={chooseProblem}
          value={catalog.name ?? "None open"}
        >
          <button className="pill" onClick={chooseCatalog} type="button">
            Choose…
          </button>
        </Row>
        <Row
          help={catalog.folder ? NEW_FOLDER_CATALOG_HELP : NEW_CATALOG_HELP}
          label="New catalog…"
        >
          <input
            aria-label="Title of a new catalog"
            className="text-field"
            maxLength={MAX_TITLE_LENGTH}
            onChange={({ target }) => {
              setNewTitle(target.value);
              setCreated(undefined);
            }}
            onKeyDown={(event) => {
              if (event.key === "Enter") createCatalog();
            }}
            placeholder="Title"
            type="text"
            value={newTitle}
          />
          <button
            className="pill"
            disabled={!newTitle.trim()}
            onClick={createCatalog}
            type="button"
          >
            Create
          </button>
        </Row>
        {created && (
          <p
            className={created.failed ? "sheet-problem" : "note"}
            role="status"
          >
            {created.text}
          </p>
        )}
        <Row
          help="A catalog someone stored on Autonomi: its size is said before it is downloaded."
          label="Load from Autonomi address…"
        >
          <input
            aria-label="Address of a catalog"
            className="address-field"
            onChange={({ target }) => {
              setLoadText(target.value);
              cancelLoad();
            }}
            placeholder="Autonomi Address"
            spellCheck={false}
            type="text"
            value={loadText}
          />
          <button
            className="pill"
            disabled={
              !autonomiAddressOf(loadText) ||
              loading.state === "reading" ||
              loading.state === "downloading"
            }
            onClick={() => askToLoad(loadText)}
            type="button"
          >
            Load…
          </button>
        </Row>
        {loading.state === "asking" && (
          <div aria-label="Confirm" className="confirm" role="group">
            <p>{loadQuestionText(loading.name, loading.size)}</p>
            <div className="sheet-buttons end">
              <button className="pill primary" onClick={load} type="button">
                Download
              </button>
              <button className="pill" onClick={cancelLoad} type="button">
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
                onClick={saveAndUse}
                type="button"
              >
                Save…
              </button>
              <button className="pill" onClick={cancelLoad} type="button">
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
        <Row help={SHARE_HELP} label="Share on Autonomi…">
          <button
            className="pill"
            disabled={!shown}
            onClick={onShare}
            type="button"
          >
            Share…
          </button>
        </Row>
        <Row
          help="Reads the catalog file again, after it was changed by hand."
          label="Reload"
        >
          <button
            className="pill"
            disabled={!catalog.file}
            onClick={catalog.reload}
            type="button"
          >
            Reload
          </button>
        </Row>
        <Row help={exported} label="Export a copy…">
          <button
            className="pill"
            disabled={!catalog.file}
            onClick={exportCopy}
            type="button"
          >
            Export…
          </button>
        </Row>
      </section>
      <CatalogsSection
        catalog={catalog}
        headingId={`${id}-catalogs`}
        library={library}
        scrolledTo={section === "catalogs"}
      />
      <section aria-labelledby={`${id}-data`} className="settings-section">
        <h2 className="section-title" id={`${id}-data`}>
          Data
        </h2>
        <Row
          help={cleared}
          label="Watch history"
          value={`${watch.state.watched.length} watched, ${positions} ${positions === 1 ? "place" : "places"} kept`}
        >
          <button className="pill" onClick={clearHistory} type="button">
            Clear watch history…
          </button>
        </Row>
        <Row
          label="Thumbnail cache"
          value={`${cache.count} ${cache.count === 1 ? "picture" : "pictures"}, ${getFormattedSize(cache.bytes)}`}
        >
          <button
            className="pill"
            disabled={cache.count === 0}
            onClick={clearThumbnails}
            type="button"
          >
            Clear cache…
          </button>
        </Row>
        <Row
          help={pictures ?? PICTURES_HELP}
          label="Thumbnails on Autonomi"
          value={`${missing.length} not downloaded`}
        >
          {loadingPictures ? (
            <button
              className="pill"
              onClick={() => loadingPictures.abort()}
              type="button"
            >
              Cancel
            </button>
          ) : (
            <>
              <button
                className="pill"
                disabled={toTry === 0}
                onClick={() => loadThumbnails(false)}
                title={`At most ${PICTURES_AT_ONCE} at a time`}
                type="button"
              >
                {loadedSome && toTry > 0 ? "Load more" : "Load thumbnails"}
              </button>
              {toRetry > 0 && (
                <button
                  className="pill"
                  onClick={() => loadThumbnails(true)}
                  title={`${toRetry} could not be loaded: tried again, at most ${PICTURES_AT_ONCE} at a time`}
                  type="button"
                >
                  Retry failed
                </button>
              )}
            </>
          )}
        </Row>
        <Row
          help={framesText ?? FRAMES_HELP}
          label="Thumbnails from videos"
          value={`${bare.length} without a thumbnail`}
        >
          {makingFrames ? (
            <button
              className="pill"
              onClick={() => makingFrames.abort()}
              type="button"
            >
              Cancel
            </button>
          ) : (
            <button
              className="pill"
              disabled={toMake.length === 0}
              onClick={makeThumbnails}
              title={`At most ${FRAMES_AT_ONCE} at a time`}
              type="button"
            >
              {madeSomeFrames && toMake.length > 0
                ? "Make more"
                : "Make thumbnails"}
            </button>
          )}
        </Row>
      </section>
      <section
        aria-labelledby={`${id}-about`}
        className="settings-section about"
      >
        <h2 className="section-title" id={`${id}-about`}>
          About
        </h2>
        <p className="about-name">AutoTube</p>
        <p>Plays videos stored on the Autonomi network.</p>
        <p className="help">{`Catalog schema version ${CATALOG_VERSION}`}</p>
      </section>
    </div>
  );
};

export default memo(SettingsPage);
