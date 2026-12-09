import { memo, useEffect, useState, useSyncExternalStore } from "react";
import { useAutoCovers } from "apps/automusic/autoCoversContext";
import { type CoverRef } from "apps/automusic/catalog";
import { cachedPicture, watchKeptPicture } from "apps/automusic/coverCache";
import { folderPictureUrl } from "apps/automusic/folder";
import { NoteIcon } from "apps/automusic/icons";
import { placeholderGradient } from "apps/automusic/theme";


type CoverProps = {
  cover?: CoverRef;
  covers?: readonly (CoverRef | undefined)[];
  name: string;
  round?: boolean;
  size?: number;
};

export const useCoverUrl = (cover?: CoverRef): string | undefined => {
  const address =
    cover && typeof cover === "object" && "address" in cover
      ? cover.address
      : undefined;
  const path =
    cover && typeof cover === "object" && "path" in cover
      ? cover.path
      : undefined;
  const cached = useSyncExternalStore(
    (listener) => (address ? watchKeptPicture(address, listener) : () => {
  // empty
}),
    () => (address ? cachedPicture(address) : undefined),
    (): undefined => {
      // empty
    }
  );
  const [fromFolder, setFromFolder] = useState<{ path: string; url?: string }>();
  const covers = useAutoCovers();

  useEffect((): (() => void) | undefined => {
    if (!path) return undefined;

    let live = true;

    folderPictureUrl(path).then((url) => {
      if (live) setFromFolder({ path, url });
    });

    return () => {
      live = false;
    };
  }, [path]);

  useEffect(
    () => (address && !cached ? covers?.want(address) : undefined),
    [address, cached, covers]
  );

  if (typeof cover === "string") return cover;
  if (address) return cached;

  return path !== undefined && fromFolder?.path === path
    ? fromFolder.url
    : undefined;
};

const MosaicTile: FC<{ cover?: CoverRef; name: string }> = ({ cover, name }) => {
  const url = useCoverUrl(cover);

  return (
    <span
      className="mosaic-tile"
      style={
        url
          ? { backgroundImage: `url("${url}")`, backgroundSize: "cover" }
          : { background: placeholderGradient(name) }
      }
    />
  );
};

const Cover: FC<CoverProps> = ({ cover, covers, name, round = false, size }) => {
  const url = useCoverUrl(cover);
  const style = size ? { height: size, width: size } : undefined;
  const mosaic =
    !url && !cover && covers && covers.filter(Boolean).length >= 4
      ? covers.slice(0, 4)
      : undefined;

  if (url) {
    return (
      <span className={`cover${round ? " round" : ""}`} style={style}>
        <img alt="" src={url} />
      </span>
    );
  }
  if (mosaic) {
    return (
      <span className={`cover mosaic${round ? " round" : ""}`} style={style}>
        {mosaic.map((tile, index) => (
          // eslint-disable-next-line react/no-array-index-key
          <MosaicTile key={index} cover={tile} name={`${name} ${index}`} />
        ))}
      </span>
    );
  }

  return (
    <span
      aria-hidden="true"
      className={`cover placeholder${round ? " round" : ""}`}
      style={{ ...style, background: placeholderGradient(name) }}
    >
      <NoteIcon />
    </span>
  );
};


export default memo(Cover);
