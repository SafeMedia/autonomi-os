import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  CANNOT_PLAY_STREAM_TEXT,
  firstFrame,
  isDecodeError,
  localSource,
  STREAM_STOPPED_TEXT,
} from "components/apps/VideoPlayer/functions";
import {
  type SourceKey,
  type VideoSource,
} from "components/apps/VideoPlayer/types";
import { useProcess } from "contexts/process";
import {
  type AutonomiVideoProgress,
  openAutonomiVideo,
  openFailureText,
} from "utils/apps/autonomiMedia";
import {
  invalidAutonomiAddressError,
  normalizeAutonomiAddress,
} from "utils/apps/autonomiSource";
import { PREVENT_SCROLL } from "utils/constants";

export type SourceStatus =
  | { key: SourceKey; state: "failed"; text: string }
  | { key: SourceKey; state: "starting" };

export type VideoPlayerState = {
  addressInputRef: React.RefObject<HTMLInputElement | null>;
  addressText: string;
  cancel: () => void;
  changeAddress: (text: string) => void;
  closeAddressBar: () => void;
  fileButtonRef: React.RefObject<HTMLButtonElement | null>;
  fileChosen: (event: React.ChangeEvent<HTMLInputElement>) => void;
  fileInputRef: React.RefObject<HTMLInputElement | null>;
  invalidAddress: boolean;
  loadAutonomiFile: () => void;
  notice?: string;
  openCount: () => number;
  openFromAutonomi: (text: string) => Promise<void>;
  openLocalFile: () => void;
  progress?: AutonomiVideoProgress;
  releaseSources: (keep?: VideoSource, stopOpening?: boolean) => void;
  reportFailure: (key: SourceKey, text: string) => void;
  reportReady: (key: SourceKey) => void;
  showAddressBar: boolean;
  showPanel: boolean;
  source?: VideoSource;
  status?: SourceStatus;
};

const CANCELLED_TEXT = "Opening the video was cancelled.";

const useOpenVideo = (id: string): VideoPlayerState => {
  const { autonomiAddress, closing = false, url = "" } = useProcess(id);
  const [source, setSource] = useState<VideoSource>();
  const [status, setStatus] = useState<SourceStatus>();
  const [progress, setProgress] = useState<AutonomiVideoProgress>();
  const [notice, setNotice] = useState<string>();
  const [addressText, setAddressText] = useState("");
  const [invalidAddress, setInvalidAddress] = useState(false);
  const [addressBarOpen, setAddressBarOpen] = useState(false);
  const sourcesRef = useRef(new Set<VideoSource>());
  const openingRef = useRef<AbortController>(undefined);
  const opensRef = useRef(0);
  const mountedRef = useRef(false);
  const handedAddressRef = useRef("");
  const addressInputRef = useRef<HTMLInputElement>(null);
  const fileButtonRef = useRef<HTMLButtonElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const currentKey: SourceKey | undefined = source ?? (url || undefined);
  const currentStatus = status?.key === currentKey ? status : undefined;
  const showPanel = !closing && (!currentKey || currentStatus !== undefined);
  const showAddressBar = !closing && !showPanel && addressBarOpen;
  const showPanelRef = useRef(showPanel);
  const currentKeyRef = useRef(currentKey);

  showPanelRef.current = showPanel;
  currentKeyRef.current = currentKey;

  const letGo = useCallback((handed: VideoSource): void => {
    sourcesRef.current.delete(handed);
    handed.close();
  }, []);
  const dropOpening = useCallback((): void => {
    const opening = openingRef.current;

    openingRef.current = undefined;
    opening?.abort();
    setProgress(undefined);
  }, []);
  const give = useCallback((next: VideoSource, starting: boolean): void => {
    sourcesRef.current.add(next);
    setSource(next);
    setStatus(starting ? { key: next, state: "starting" } : undefined);
    setNotice(undefined);
    setInvalidAddress(false);
    setAddressBarOpen(false);
  }, []);
  const openLocalFile = useCallback(
    (): void => fileInputRef.current?.click(),
    []
  );
  const fileChosen = useCallback(
    (event: React.ChangeEvent<HTMLInputElement>): void => {
      const [file] = event.target.files ?? [];

      if (fileInputRef.current) fileInputRef.current.value = "";
      if (file) {
        dropOpening();
        give(localSource(file), false);
      }
    },
    [dropOpening, give]
  );
  const openFromAutonomi = useCallback(
    async (text: string): Promise<void> => {
      const address = normalizeAutonomiAddress(text);

      if (!address) {
        setInvalidAddress(true);
        setNotice(`${invalidAutonomiAddressError().message}.`);

        return;
      }

      const controller = new AbortController();

      opensRef.current += 1;
      dropOpening();
      openingRef.current = controller;
      setInvalidAddress(false);
      setNotice(undefined);
      setProgress({ phase: "connecting" });

      try {
        const video = await openAutonomiVideo(address, {
          onProgress: (step) => {
            if (openingRef.current === controller) setProgress(step);
          },
          signal: controller.signal,
        });

        if (!mountedRef.current || openingRef.current !== controller) {
          video.close();

          return;
        }

        if (!showPanelRef.current) {
          let code: number | undefined;

          try {
            code = await firstFrame(video.src, controller.signal);
          } catch (error) {
            video.close();

            throw error;
          }

          if (!mountedRef.current || openingRef.current !== controller) {
            video.close();

            return;
          }
          if (code !== undefined && !(video.file && isDecodeError(code))) {
            video.close();
            setNotice(
              video.streamed && code === MediaError.MEDIA_ERR_NETWORK
                ? STREAM_STOPPED_TEXT
                : CANNOT_PLAY_STREAM_TEXT
            );

            return;
          }
        }

        give({ ...video, audio: video.mime.startsWith("audio/") }, true);
        setAddressText("");
      } catch (error) {
        if (mountedRef.current && openingRef.current === controller) {
          setNotice(openFailureText(error));
        }
      } finally {
        if (openingRef.current === controller) {
          openingRef.current = undefined;
          if (mountedRef.current) setProgress(undefined);
        }
      }
    },
    [dropOpening, give]
  );
  const changeAddress = useCallback((text: string): void => {
    setAddressText(text);
    setInvalidAddress(false);
    setNotice(undefined);
  }, []);
  const focusAddress = useCallback((): void => {
    addressInputRef.current?.focus(PREVENT_SCROLL);
    addressInputRef.current?.select();
  }, []);
  const loadAutonomiFile = useCallback((): void => {
    if (!showPanelRef.current) setAddressBarOpen(true);

    focusAddress();
  }, [focusAddress]);
  const closeAddressBar = useCallback((): void => {
    dropOpening();
    setAddressBarOpen(false);
    fileButtonRef.current?.focus(PREVENT_SCROLL);
  }, [dropOpening]);
  const cancel = useCallback((): void => {
    if (openingRef.current) {
      openingRef.current.abort();
    } else if (
      currentStatus?.state === "starting" &&
      typeof currentStatus.key !== "string"
    ) {
      const { address } = currentStatus.key;

      letGo(currentStatus.key);
      setStatus({
        key: currentStatus.key,
        state: "failed",
        text: CANCELLED_TEXT,
      });
      if (address) setAddressText((typed) => typed || address);
    }

    focusAddress();
  }, [currentStatus, focusAddress, letGo]);
  const releaseSources = useCallback(
    (keep?: VideoSource, stopOpening = true): void => {
      sourcesRef.current.forEach((handed) => {
        if (handed !== keep) letGo(handed);
      });

      if (!keep) {
        if (stopOpening) dropOpening();
        setSource(undefined);
      }
    },
    [dropOpening, letGo]
  );
  const openCount = useCallback((): number => opensRef.current, []);
  const reportFailure = useCallback(
    (key: SourceKey, text: string): void => {
      setStatus((current) =>
        current?.key === key && current.state === "failed"
          ? current
          : { key, state: "failed", text }
      );
      if (key === currentKeyRef.current) setNotice(undefined);

      if (typeof key !== "string") {
        letGo(key);

        const { address } = key;

        if (address) setAddressText((typed) => typed || address);
      }
    },
    [letGo]
  );
  const reportReady = useCallback((key: SourceKey): void => {
    setStatus((current) =>
      current?.key === key && current.state === "starting" ? undefined : current
    );
  }, []);
  const closeAll = useCallback((): void => {
    dropOpening();
    sourcesRef.current.forEach(letGo);
  }, [dropOpening, letGo]);

  useEffect(() => {
    if (closing) closeAll();
  }, [closeAll, closing]);

  useEffect(() => {
    mountedRef.current = true;

    return () => {
      mountedRef.current = false;
      setTimeout(() => {
        if (!mountedRef.current) closeAll();
      }, 0);
    };
  }, [closeAll]);

  useEffect(() => {
    if (autonomiAddress && autonomiAddress !== handedAddressRef.current) {
      handedAddressRef.current = autonomiAddress;
      setAddressText(autonomiAddress);
      openFromAutonomi(autonomiAddress);
    }
  }, [autonomiAddress, openFromAutonomi]);

  return useMemo(
    () => ({
      addressInputRef,
      addressText,
      cancel,
      changeAddress,
      closeAddressBar,
      fileButtonRef,
      fileChosen,
      fileInputRef,
      invalidAddress,
      loadAutonomiFile,
      notice,
      openCount,
      openFromAutonomi,
      openLocalFile,
      progress,
      releaseSources,
      reportFailure,
      reportReady,
      showAddressBar,
      showPanel,
      source,
      status: currentStatus,
    }),
    [
      addressText,
      cancel,
      changeAddress,
      closeAddressBar,
      currentStatus,
      fileChosen,
      invalidAddress,
      loadAutonomiFile,
      notice,
      openCount,
      openFromAutonomi,
      openLocalFile,
      progress,
      releaseSources,
      reportFailure,
      reportReady,
      showAddressBar,
      showPanel,
      source,
    ]
  );
};

export default useOpenVideo;
