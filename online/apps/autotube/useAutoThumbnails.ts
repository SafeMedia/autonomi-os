import { useEffect, useMemo, useRef } from "react";
import { PictureLoader } from "apps/autotube/autoThumbnails";
import { FrameMaker } from "apps/autotube/frameMaker";
import { type CatalogHandle } from "apps/autotube/useCatalog";
import { type LibraryHandle } from "apps/autotube/useLibrary";


export type AutoThumbnails = {
  frames: FrameMaker;
  pictures: PictureLoader;
};

type AutoThumbnailsOptions = {
  catalog: CatalogHandle;
  failedPictures: ReadonlySet<string>;
  framesOn: boolean;
  library: Pick<LibraryHandle, "catalog" | "keepApart">;
  onSetAside: (address: string) => void;
  watching: boolean;
};

const useAutoThumbnails = ({
  catalog,
  failedPictures,
  framesOn,
  library,
  onSetAside,
  watching,
}: AutoThumbnailsOptions): AutoThumbnails => {
  const allowed = framesOn && !watching;
  const latestRef = useRef({
    allowed,
    catalog,
    failedPictures,
    library,
    onSetAside,
  });

  latestRef.current = { allowed, catalog, failedPictures, library, onSetAside };

  const auto = useMemo<AutoThumbnails>(
    () => ({
      frames: new FrameMaker({
        allowed: () => latestRef.current.allowed,
        catalog: () => ({
          catalog: latestRef.current.library.catalog,
          change: latestRef.current.catalog.change,
          keepApart: latestRef.current.library.keepApart,
        }),
      }),
      pictures: new PictureLoader({
        isSetAside: (address) => latestRef.current.failedPictures.has(address),
        onSetAside: (address) => latestRef.current.onSetAside(address),
      }),
    }),
    []
  );

  useEffect(
    () => auto.frames.allowedChanged(),
    [  allowed, auto]
  );

  useEffect(() => auto.frames.reset(), [auto,   catalog.file]);

  useEffect(
    () => () => {
      auto.frames.stop();
      auto.pictures.stop();
    },
    [auto]
  );

  return auto;
};

export default useAutoThumbnails;
