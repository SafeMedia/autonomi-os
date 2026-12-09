import { useEffect, useState } from "react";
import StyledBootIndicator from "components/system/Desktop/StyledBootIndicator";


export const BOOT_TEXT = "Starting Autonomi OS\u2026";
export const BOOT_INDICATOR_DELAY_MS = 400;

type BootIndicatorProps = {
  booting: boolean;
};

const BootIndicator: FC<BootIndicatorProps> = ({ booting }) => {
  const [shown, setShown] = useState(false);

  useEffect(() => {
    const timer = booting
      ? window.setTimeout(() => setShown(true), BOOT_INDICATOR_DELAY_MS)
      : undefined;

    return () => window.clearTimeout(timer);
  }, [booting]);

  // eslint-disable-next-line unicorn/no-null
  if (!booting || !shown) return null;

  return (
    <StyledBootIndicator aria-live="polite" role="status">
      <span aria-hidden="true" className="spinner" />
      {BOOT_TEXT}
    </StyledBootIndicator>
  );
};

export default BootIndicator;
