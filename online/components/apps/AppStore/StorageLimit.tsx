import {
  memo,
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";
import { describeStorageUsage } from "components/apps/AppStore/functions";
import { type AppStoreRequest } from "components/apps/AppStore/types";
import { type StorageUsage } from "components/apps/AppStore/useAppStore";
import StyledButton from "components/system/Dialogs/StyledButton";
import {
  formatStorageSize,
  isSettableStorageLimit,
  storageLimitBounds,
  storageSlider,
  storageSliderLimit,
  storageSliderPositionOf,
} from "utils/apps/storageLimit";
import { PREVENT_SCROLL } from "utils/constants";


type StorageLimitProps = {
  busy: boolean;
  defaultLimit: number;
  focusRequest?: AppStoreRequest;
  limit: number;
  onChange: (limit: number | undefined) => void;
  onFocused?: () => void;
  usage?: StorageUsage;
  userSet: boolean;
};

const StorageLimit: FC<StorageLimitProps> = ({
  busy,
  defaultLimit,
  focusRequest,
  limit,
  onChange,
  onFocused,
  usage,
  userSet,
}) => {
  const headingId = useId();
  const sliderId = useId();
  const usageId = useId();
  const roomId = useId();
  const sectionRef = useRef<HTMLElement>(null);
  const sliderRef = useRef<HTMLInputElement>(null);
  const focusedFor = useRef<AppStoreRequest>(undefined);
  const [draft, setDraft] = useState<number>();
  const measured = usage?.measured ? usage : undefined;
  const bounds = useMemo(
    () =>
      measured ? storageLimitBounds(measured.used, measured.free) : undefined,
    [measured]
  );
  const scale = useMemo(
    () => (bounds ? storageSlider(bounds, limit) : undefined),
    [bounds, limit]
  );
  const value = draft ?? limit;
  const changed = draft !== undefined && draft !== limit;
  const canSave =
    changed && bounds !== undefined && isSettableStorageLimit(draft, bounds);
  const valueText =
    draft === undefined && scale?.current !== undefined
      ? `${formatStorageSize(limit)}, ${userSet ? "the limit you set" : "the app's default"}`
      : formatStorageSize(value);

  useEffect(() => {
    setDraft(undefined);
  }, [  limit]);

  useEffect(() => {
    const section = sectionRef.current;
    const slider = sliderRef.current;

    if (
      !focusRequest ||
      focusedFor.current === focusRequest ||
      !bounds ||
      !section ||
      !slider
    ) {
      return;
    }

    focusedFor.current = focusRequest;
    if (typeof section.scrollIntoView === "function") {
      section.scrollIntoView({ block: "nearest" });
    }
    slider.focus(PREVENT_SCROLL);
    onFocused?.();
  }, [bounds, focusRequest, onFocused]);

  const save = useCallback((): void => {
    if (canSave && !busy) onChange(draft);
  }, [busy, canSave, draft, onChange]);
  const cancel = useCallback((): void => setDraft(undefined), []);
  const reset = useCallback((): void => {
    setDraft(undefined);
    onChange(undefined);
  }, [onChange]);

  let usageText = "Measuring what it keeps…";

  if (measured) {
    usageText = describeStorageUsage(measured.used, limit, measured.complete);
  } else if (usage) {
    usageText =
      "What it keeps could not be measured, so its limit cannot be changed now.";
  }

  return (
    <section
      ref={sectionRef}
      aria-labelledby={headingId}
      className="storage-limit"
    >
      <h3 id={headingId}>Storage limit</h3>
      <div className="slider">
        <input
          ref={sliderRef}
          aria-describedby={
            bounds?.browserLimited ? `${usageId} ${roomId}` : usageId
          }
          aria-labelledby={headingId}
          aria-valuetext={valueText}
          disabled={!scale}
          id={sliderId}
          max={scale ? scale.first + scale.limits.length - 1 : 1}
          min={scale?.first ?? 1}
          onChange={({ target }) => {
            if (!scale || busy) return;

            const next = storageSliderLimit(scale, Number(target.value));

            setDraft(next === limit ? undefined : next);
          }}
          onKeyDown={(event) => {
            if (event.key === "Enter" && canSave) {
              event.preventDefault();
              save();
            } else if (event.key === "Escape" && changed) {
              event.preventDefault();
              event.stopPropagation();
              cancel();
            }
          }}
          step={1}
          type="range"
          value={scale ? storageSliderPositionOf(scale, value) : 1}
        />
        <output htmlFor={sliderId}>{valueText}</output>
      </div>
      <p
        className={measured ? "usage" : "note"}
        id={usageId}
        role={measured ? undefined : "status"}
      >
        {usageText}
      </p>
      {bounds?.browserLimited && (
        <p className="note" id={roomId}>
          {`The browser has room for at most ${formatStorageSize(bounds.max)} for this app, so the limit cannot go higher.`}
        </p>
      )}
      {userSet && (
        <p className="note">
          {`You set this limit. The app's default is ${formatStorageSize(defaultLimit)}.`}
        </p>
      )}
      <nav aria-label="Storage limit" className="actions">
        <StyledButton disabled={busy || !canSave} onClick={save}>
          Save
        </StyledButton>
        <StyledButton disabled={busy || !changed} onClick={cancel}>
          Cancel
        </StyledButton>
        <StyledButton disabled={busy || !userSet} onClick={reset}>
          Reset to the app&apos;s default
        </StyledButton>
      </nav>
    </section>
  );
};

export default memo(StorageLimit);
