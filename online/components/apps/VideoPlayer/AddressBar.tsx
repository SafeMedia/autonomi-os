import { memo, useEffect, useRef } from "react";
import AutonomiForm from "components/apps/VideoPlayer/AutonomiForm";
import { useVideoPlayerContext } from "components/apps/VideoPlayer/VideoPlayerContext";

const AddressBar: FC = () => {
  const { closeAddressBar } = useVideoPlayerContext();
  const barRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const bar = barRef.current;
    const closeOnEscape = ({ key }: KeyboardEvent): void => {
      if (key === "Escape") closeAddressBar();
    };

    bar?.addEventListener("keydown", closeOnEscape);

    return () => bar?.removeEventListener("keydown", closeOnEscape);
  }, [closeAddressBar]);

  return (
    <section
      ref={barRef}
      aria-label="Open from the Autonomi network"
      className="address-bar"
    >
      <AutonomiForm focusOnMount />
      <button
        aria-label="Close"
        className="close"
        onClick={closeAddressBar}
        title="Close"
        type="button"
      >
        ×
      </button>
    </section>
  );
};

export default memo(AddressBar);
