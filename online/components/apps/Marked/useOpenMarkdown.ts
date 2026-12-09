import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CREDITS_PATH, MARKDOWN_TYPES } from "components/apps/Marked/config";
import useFilePicker from "components/system/Dialogs/FilePicker/useFilePicker";
import { useProcess, useProcessesActions } from "contexts/process";
import { PREVENT_SCROLL } from "utils/constants";

export type LocalMarkdown = {
  name: string;
  text: string;
};

export type MarkedState = {
  fileButtonRef: React.RefObject<HTMLButtonElement | null>;
  fileChosen: (event: React.ChangeEvent<HTMLInputElement>) => void;
  fileInputRef: React.RefObject<HTMLInputElement | null>;
  localFile?: LocalMarkdown;
  openCredits: () => void;
  openFile: (returnTo?: HTMLElement) => Promise<void>;
  openLocalFile: () => void;
  showStart: boolean;
};

const useOpenMarkdown = (id: string): MarkedState => {
  const { url = "" } = useProcess(id);
  const { url: changeUrl } = useProcessesActions();
  const pickFile = useFilePicker();
  const [chosenFile, setChosenFile] = useState<LocalMarkdown>();
  const fileButtonRef = useRef<HTMLButtonElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const mountedRef = useRef(false);
  const choicesRef = useRef(0);
  const urlRef = useRef(url);
  const localFile = url ? undefined : chosenFile;

  urlRef.current = url;

  const focusFile = useCallback(
    (): void => fileButtonRef.current?.focus(PREVENT_SCROLL),
    []
  );
  const openFile = useCallback(
    async (returnTo?: HTMLElement): Promise<void> => {
      const [path] =
        (await pickFile({ mode: "open", types: MARKDOWN_TYPES })) ?? [];

      if (!mountedRef.current) return;

      if (path) {
        changeUrl(id, path);
        focusFile();
      } else {
        (returnTo?.isConnected ? returnTo : fileButtonRef.current)?.focus(
          PREVENT_SCROLL
        );
      }
    },
    [changeUrl, focusFile, id, pickFile]
  );
  const openLocalFile = useCallback(
    (): void => fileInputRef.current?.click(),
    []
  );
  const fileChosen = useCallback(
    async (event: React.ChangeEvent<HTMLInputElement>): Promise<void> => {
      const [file] = event.target.files ?? [];

      if (fileInputRef.current) fileInputRef.current.value = "";
      if (!file) return;

      choicesRef.current += 1;

      const choice = choicesRef.current;
      let text: string;

      try {
        text = await file.text();
      } catch {
        return;
      }

      if (!mountedRef.current || choice !== choicesRef.current) return;

      setChosenFile({ name: file.name, text });
      if (urlRef.current) changeUrl(id, "");
      focusFile();
    },
    [changeUrl, focusFile, id]
  );
  const openCredits = useCallback((): void => {
    changeUrl(id, CREDITS_PATH);
    focusFile();
  }, [changeUrl, focusFile, id]);

  useEffect(() => {
    if (url) {
      choicesRef.current += 1;
      setChosenFile(undefined);
    }
  }, [url]);

  useEffect(() => {
    mountedRef.current = true;

    return () => {
      mountedRef.current = false;
    };
  }, []);

  return useMemo(
    () => ({
      fileButtonRef,
      fileChosen,
      fileInputRef,
      localFile,
      openCredits,
      openFile,
      openLocalFile,
      showStart: !url && !localFile,
    }),
    [fileChosen, localFile, openCredits, openFile, openLocalFile, url]
  );
};

export default useOpenMarkdown;
