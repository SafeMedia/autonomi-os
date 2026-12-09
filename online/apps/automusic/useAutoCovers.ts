import { useEffect, useMemo, useRef } from "react";
import { PictureLoader } from "apps/automusic/autoCovers";


export type AutoCovers = {
  pictures: PictureLoader;
};

type AutoCoversOptions = {
  failedPictures: ReadonlySet<string>;
  onSetAside: (address: string) => void;
};

const useAutoCovers = ({
  failedPictures,
  onSetAside,
}: AutoCoversOptions): AutoCovers => {
  const latestRef = useRef({ failedPictures, onSetAside });

  latestRef.current = { failedPictures, onSetAside };

  const auto = useMemo<AutoCovers>(
    () => ({
      pictures: new PictureLoader({
        isSetAside: (address) => latestRef.current.failedPictures.has(address),
        onSetAside: (address) => latestRef.current.onSetAside(address),
      }),
    }),
    []
  );

  useEffect(() => () => auto.pictures.stop(), [auto]);

  return auto;
};

export default useAutoCovers;
