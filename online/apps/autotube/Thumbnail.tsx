import {
  memo,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import {
  type AutoThumbnailAsks,
  AutoThumbnailsContext,
} from "apps/autotube/autoThumbnailsContext";
import {
  type CatalogVideo,
  type ImageRef,
  sourceKey,
} from "apps/autotube/catalog";
import { folderPictureUrl, useWindowFolder } from "apps/autotube/folder";
import { PlayGlyph } from "apps/autotube/icons";
import { cachedPicture, watchKeptPicture } from "apps/autotube/thumbnailCache";
import useInView from "apps/autotube/useInView";


const addressOf = (image?: ImageRef): string | undefined =>
  typeof image === "object" && "address" in image ? image.address : undefined;

const pathOf = (image?: ImageRef): string | undefined =>
  typeof image === "object" && "path" in image ? image.path : undefined;

const showKept = (
  address: string,
  setKept: (kept: { address: string; url?: string }) => void
): (() => void) => {
  const read = (): void => setKept({ address, url: cachedPicture(address) });

  read();

  return watchKeptPicture(address, read);
};

export const useImageUrl = (image?: ImageRef): string | undefined => {
  const address = addressOf(image);
  const path = pathOf(image);
  const folder = useWindowFolder();
  const [kept, setKept] = useState<{ address: string; url?: string }>();
  const [read, setRead] = useState<{ path: string; url?: string }>();

  useEffect(
    () => (address ? showKept(address, setKept) : undefined),
    [address]
  );

  useEffect((): (() => void) | undefined => {
    if (!path || !folder) return undefined;

    let live = true;

    folderPictureUrl(path).then((url) => {
      if (live) setRead({ path, url });
    });

    return () => {
      live = false;
    };
  }, [folder, path]);

  if (typeof image === "string") return image;
  if (path) return read?.path === path ? read.url : undefined;

  return address && kept?.address === address ? kept.url : undefined;
};

const askFor = (
  auto: AutoThumbnailAsks,
  address?: string,
  video?: CatalogVideo
): (() => void) | undefined => {
  if (address) return auto.pictures.want(address);

  return video ? auto.frames.want(video) : undefined;
};

type ThumbnailProps = {
  image?: ImageRef;
  video?: CatalogVideo;
};

const Thumbnail: FC<ThumbnailProps> = ({ image, video }) => {
  const url = useImageUrl(image);
  const [failed, setFailed] = useState(false);
  const [placeholder, setPlaceholder] = useState<HTMLDivElement>();
  const placeholderRef = useCallback(
    (element: HTMLDivElement | null): void =>
      setPlaceholder(element ?? undefined),
    []
  );
  const inView = useInView(placeholder);
  const auto = useContext(AutoThumbnailsContext);
  const shown = Boolean(url) && !failed;
  const address = addressOf(image);
  const frameKey =
    video && image === undefined ? sourceKey(video.source) : undefined;
  const videoRef = useRef(video);

  videoRef.current = video;

  useEffect(() => setFailed(false), [  url]);

  useEffect(
    () =>
      auto && inView
        ? askFor(auto, address, frameKey ? videoRef.current : undefined)
        : undefined,
    [address, auto, frameKey, inView]
  );

  return shown ? (
    <img alt="" decoding="async" onError={() => setFailed(true)} src={url} />
  ) : (
    <div ref={placeholderRef} className="placeholder" data-placeholder>
      <PlayGlyph size={36} />
    </div>
  );
};

export default memo(Thumbnail);
