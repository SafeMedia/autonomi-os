import { basename, dirname, extname, join } from "path";
import { useEffect, useRef, useState } from "react";
import {
  ExitFullscreen,
  Fullscreen,
  ZoomIn,
  ZoomOut,
} from "components/apps/Photos/PhotoIcons";
import StyledPhotos from "components/apps/Photos/StyledPhotos";
import usePanZoom, { panZoomConfig } from "components/apps/Photos/usePanZoom";
import { type ComponentProcessProps } from "components/system/Apps/RenderComponent";
import useFileDrop from "components/system/Files/FileManager/useFileDrop";
import useTitle from "components/system/Window/useTitle";
import { useFileSystemActions } from "contexts/fileSystem";
import { useProcess, useProcessesActions } from "contexts/process";
import { useViewport } from "contexts/viewport";
import useDoubleClick from "hooks/useDoubleClick";
import Button from "styles/common/Button";
import { shortAddress } from "utils/apps/autonomiLinks";
import {
  downloadFromAutonomi,
  isAutonomiDownloadError,
  normalizeAutonomiAddress,
} from "utils/apps/autonomiSource";
import { AUTONOMI_OFF_TEXT, autonomiAllowed } from "utils/connections";
import {
  HIGH_PRIORITY_ELEMENT,
  IMAGE_FILE_EXTENSIONS,
  NATIVE_IMAGE_FORMATS,
} from "utils/constants";
import {
  bufferToUrl,
  getExtension,
  getMimeType,
  haltEvent,
  label,
} from "utils/functions";
import { loadImageDecoder } from "utils/loaders";
import { headFormat } from "utils/mediaSignature";

const { maxScale, minScale, step } = panZoomConfig;

export const MAX_REMOTE_IMAGE_BYTES = 64 * 1024 ** 2;
export const ADDRESS_LABEL = "Autonomi address of an image";
export const VIEW_LABEL = "View";
export const NOT_ADDRESS_TEXT =
  "That is not an Autonomi address: 64 hex digits, or an autonomi:// link.";
export const LOADING_TEXT = "Downloading the image from Autonomi…";
export const NOT_IMAGE_TEXT = "The file at that address is not an image.";
export const NOT_LOADED_TEXT = "The image could not be downloaded.";

const addressOf = (text: string): string | undefined =>
  normalizeAutonomiAddress(
    text.replace(/^\s*(?:autonomi|ant):\/\//i, "").replace(/\/\s*$/, "")
  );

type RemoteImage = { address: string; key: string; overUrl: string };

const ZOOM_KEYS = new Set(["-", "+", "="]);

const PAN_STEPS: Record<string, [number, number]> = {
  ArrowDown: [0, -1],
  ArrowLeft: [1, 0],
  ArrowRight: [-1, 0],
  ArrowUp: [0, 1],
};

const Photos: FC<ComponentProcessProps> = ({ id }) => {
  const { url: setUrl } = useProcessesActions();
  const { closing = false, componentWindow, url = "" } = useProcess(id);
  const [src, setSrc] = useState<Record<string, string>>({});
  const [brokenImage, setBrokenImage] = useState(false);
  const { prependFileToTitle } = useTitle(id);
  const { readdir, readFile } = useFileSystemActions();
  const [container, setContainer] = useState<HTMLDivElement | null>();
  const [image, setImage] = useState<HTMLImageElement | null>();
  const [imageContainer, setImageContainer] = useState<HTMLElement | null>();
  const { pan, reset, scale, zoomIn, zoomOut, zoomToPoint } = usePanZoom(
    id,
    image,
    imageContainer
  );
  const { fullscreenElement, toggleFullscreen } = useViewport();
  const [remote, setRemote] = useState<RemoteImage>();
  const [addressText, setAddressText] = useState("");
  const [remoteText, setRemoteText] = useState("");
  const [fetching, setFetching] = useState(false);
  const shown = remote && remote.overUrl === url ? remote.key : url;
  const remoteRef = useRef(remote);
  const srcUrls = useRef<Record<string, string>>({});
  const loadRemote = async (): Promise<void> => {
    const address = addressOf(addressText);

    if (!address) {
      setRemoteText(NOT_ADDRESS_TEXT);
      return;
    }
    if (!autonomiAllowed()) {
      setRemoteText(AUTONOMI_OFF_TEXT);
      return;
    }

    setFetching(true);
    setRemoteText(LOADING_TEXT);

    try {
      const bytes = await downloadFromAutonomi(address, {
        maxBytes: MAX_REMOTE_IMAGE_BYTES,
      });
      const format = headFormat(bytes);

      if (format?.kind !== "image") {
        setRemoteText(NOT_IMAGE_TEXT);
        setFetching(false);
        return;
      }

      let contents: Buffer = Buffer.from(bytes);

      if (!NATIVE_IMAGE_FORMATS.has(format.ext)) {
        const { decodeImageToBuffer } = await loadImageDecoder();
        const decoded = await decodeImageToBuffer(format.ext, contents);

        if (decoded) contents = decoded;
      }

      const key = `autonomi://${address}`;

      reset?.();
      setBrokenImage(false);
      setSrc({ [key]: bufferToUrl(contents, format.mime) });
      setRemote({ address, key, overUrl: url });
      setRemoteText("");
      setAddressText("");
      setFetching(false);
      prependFileToTitle(shortAddress(address));
    } catch (error) {
      setRemoteText(
        isAutonomiDownloadError(error) ? `${error.message}.` : NOT_LOADED_TEXT
      );
      setFetching(false);
    }
  };
  const loadPhoto = async (): Promise<void> => {
    const ext = getExtension(url);
    const isNative = NATIVE_IMAGE_FORMATS.has(ext);
    const [initialContents, decoder] = await Promise.all([
      readFile(url),
      isNative
        ? Promise.resolve()
        : loadImageDecoder().then((m) => m.decodeImageToBuffer),
    ]);
    let fileContents = initialContents;

    if (!isNative && decoder) {
      const decodedData = await decoder(ext, fileContents);

      if (decodedData) fileContents = decodedData;
    }

    setSrc((currentSrc) => {
      if (currentSrc[url]) return currentSrc;

      const overThisFile = remoteRef.current?.overUrl === url;
      const remoteKey = remoteRef.current?.key ?? "";

      if (!overThisFile && Object.keys(currentSrc).length > 0) reset?.();

      return {
        ...(overThisFile && currentSrc[remoteKey]
          ? { [remoteKey]: currentSrc[remoteKey] }
          : {}),
        [url]: bufferToUrl(fileContents, getMimeType(url)),
      };
    });
    prependFileToTitle(basename(url));
  };
  const onKeyDown = async (event: KeyboardEvent): Promise<void> => {
    const { altKey, ctrlKey, key, metaKey } = event;
    const panStep = PAN_STEPS[key];

    if (
      shown &&
      !brokenImage &&
      !altKey &&
      !ctrlKey &&
      !metaKey &&
      ZOOM_KEYS.has(key)
    ) {
      haltEvent(event);
      if (key === "-") zoomOut?.();
      else zoomIn?.();
      return;
    }

    if (panStep && scale && scale >= minScale + step) {
      const [stepX, stepY] = panStep;
      const distance = (container?.clientWidth || 0) / 10 / scale;

      haltEvent(event);
      pan?.(stepX * distance, stepY * distance, { relative: true });
      return;
    }

    // eslint-disable-next-line default-case
    switch (key) {
      case "ArrowRight":
      case "ArrowLeft": {
        const directory = await readdir(dirname(url));
        const currentIndex = directory.indexOf(basename(url));
        const nextPhoto = (index: number, next: boolean): void => {
          if (index === -1) return;

          const nextIndex = index + (next ? 1 : -1);

          if (nextIndex === -1 || nextIndex === directory.length) {
            return;
          }

          const nextUrl = directory[nextIndex];

          if (IMAGE_FILE_EXTENSIONS.has(getExtension(nextUrl))) {
            setUrl(id, join(dirname(url), nextUrl));
          } else {
            nextPhoto(nextIndex, next);
          }
        };

        nextPhoto(currentIndex, key === "ArrowRight");

        break;
      }
    }
  };
  const isFullscreen = Boolean(container) && fullscreenElement === container;

  useEffect(() => {
    if (url && shown === url && !src[url] && !closing) loadPhoto();
  }, [closing, loadPhoto, shown, src, url]);

  useEffect(() => {
    remoteRef.current = remote;
  }, [remote]);

  useEffect(() => {
    const kept = new Set(Object.values(src));

    Object.values(srcUrls.current).forEach((objectUrl) => {
      if (!kept.has(objectUrl)) URL.revokeObjectURL(objectUrl);
    });
    srcUrls.current = src;
  }, [src]);

  useEffect(
    () => () =>
      Object.values(srcUrls.current).forEach((objectUrl) =>
        URL.revokeObjectURL(objectUrl)
      ),
    []
  );

  useEffect(() => {
    componentWindow?.addEventListener("keydown", onKeyDown);

    return () => componentWindow?.removeEventListener("keydown", onKeyDown);
  }, [componentWindow, onKeyDown]);

  return (
    <StyledPhotos
      ref={setContainer}
      $showImage={Boolean(src[shown] && !brokenImage)}
      className={shown ? "" : "drop"}
      onContextMenu={haltEvent}
      {...useFileDrop({ id })}
    >
      <nav className="top" role="presentation">
        <form
          className="address"
          onSubmit={(event) => {
            event.preventDefault();
            loadRemote();
          }}
        >
          <input
            aria-label={ADDRESS_LABEL}
            disabled={fetching}
            onChange={({ target }) => setAddressText(target.value)}
            placeholder="Autonomi Address"
            spellCheck={false}
            type="text"
            value={addressText}
          />
          <button
            className="view"
            disabled={fetching || !addressText.trim()}
            type="submit"
          >
            {VIEW_LABEL}
          </button>
        </form>
        <Button
          disabled={!shown || scale === maxScale || brokenImage}
          onClick={zoomIn}
          {...label("Zoom in")}
        >
          <ZoomIn />
        </Button>
        <Button
          disabled={!shown || scale === minScale || brokenImage}
          onClick={zoomOut}
          {...label("Zoom out")}
        >
          <ZoomOut />
        </Button>
      </nav>
      <figure
        ref={setImageContainer}
        {...useDoubleClick((event) => {
          if (scale === minScale) {
            zoomToPoint?.(minScale * 2, event, { animate: true });
          } else {
            reset?.();
          }
        })}
      >
        <img
          ref={setImage}
          alt={
            remote && shown === remote.key
              ? shortAddress(remote.address)
              : basename(url, extname(url))
          }
          decoding="async"
          loading="eager"
          onError={() => setBrokenImage(true)}
          onLoad={() => setBrokenImage(false)}
          src={src[shown]}
          {...HIGH_PRIORITY_ELEMENT}
        />
        {remoteText && (
          <p className="remote-status" role="status">
            {remoteText}
          </p>
        )}
        {brokenImage && (
          <div>
            {remote && shown === remote.key
              ? shortAddress(remote.address)
              : basename(url)}
            <br />
            Sorry, Photos can&apos;t open this file because the format is
            currently unsupported, or the file is corrupted
          </div>
        )}
      </figure>
      <nav className="bottom" role="presentation">
        <Button
          disabled={!shown}
          onClick={() => toggleFullscreen(container, "show")}
          {...label(isFullscreen ? "Exit full-screen" : "Full-screen")}
        >
          {isFullscreen ? <ExitFullscreen /> : <Fullscreen />}
        </Button>
      </nav>
    </StyledPhotos>
  );
};

export default Photos;
