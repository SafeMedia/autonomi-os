import { useEffect, useRef, useState } from "react";
import { openInBrowserTab } from "components/apps/Settings/connectionsNotice";
import processDirectory from "contexts/process/directory";
import {
  closeProcess,
  closeUnsavedText,
  hasUnsavedWork,
  maximizeProcess,
  minimizeProcess,
  openProcess,
  setIcon,
  setProcessArgument,
  setProcessElement,
  setTitle,
  setUnsaved,
  setUrl,
} from "contexts/process/functions";
import {
  type ProcessArguments,
  type ProcessElements,
  type Processes,
} from "contexts/process/types";
import {
  legacyAppPid,
  waitsForRegistry,
  whenAppsRegistered,
} from "utils/apps/registryState";
import { startCloseEffect } from "utils/closeEffect";
import { TRANSITIONS_IN_MILLISECONDS } from "utils/constants";

type ProcessContextState = {
  processes: Processes;
};

type ProcessContextActions = {
  argument: (
    id: string,
    name: keyof ProcessArguments,
    value: ProcessArguments[keyof ProcessArguments]
  ) => void;
  close: (id: string, closing?: boolean) => void;
  closeProcessesByUrl: (closeUrl: string) => void;
  closeWithTransition: (id: string) => boolean;
  icon: (id: string, newIcon: string) => void;
  linkElement: (
    id: string,
    name: keyof ProcessElements,
    element: HTMLElement
  ) => void;
  maximize: (id: string, maximized?: boolean) => void;
  minimize: (id: string) => void;
  open: (
    id: string,
    processArguments?: ProcessArguments,
    icon?: string
  ) => void;
  title: (id: string, newTitle: string) => void;
  unsaved: (id: string, work?: { what?: string }) => void;
  url: (id: string, newUrl: string) => void;
};

const useProcessContextState = (
  getState: () => ProcessContextState
): {
  actions: ProcessContextActions;
  state: ProcessContextState;
} => {
  const [processes, setProcesses] = useState<Processes>(
    Object.create(null) as Processes
  );
  const closingIdsRef = useRef<Set<string>>(new Set());

  const argument = (
    id: string,
    name: keyof ProcessArguments,
    value: ProcessArguments[keyof ProcessArguments]
  ): void => setProcesses(setProcessArgument(id, name, value));
  const close = (id: string, closing?: boolean): void =>
    setProcesses(closeProcess(id, closing));
  const icon = (id: string, newIcon: string): void =>
    setProcesses(setIcon(id, newIcon));
  const maximize = (id: string, maximized?: boolean): void =>
    setProcesses(maximizeProcess(id, maximized));
  const minimize = (id: string): void => setProcesses(minimizeProcess(id));
  const open = (
    id: string,
    processArguments?: ProcessArguments,
    initialIcon?: string
  ): void => {
    if (id === "ExternalURL") {
      const { url: externalUrl = "" } = processArguments || {};

      if (externalUrl.startsWith("http:") || externalUrl.startsWith("https:")) {
        openInBrowserTab(decodeURIComponent(externalUrl), "Shortcut");
      }
    } else {
      const pid = processDirectory[id] ? id : (legacyAppPid(id) ?? id);
      const run = (): void =>
        setProcesses(openProcess(pid, processArguments || {}, initialIcon));

      if (waitsForRegistry(pid, Boolean(processDirectory[pid]))) {
        whenAppsRegistered().then(run);
      } else {
        run();
      }
    }
  };
  const linkElement = (
    id: string,
    name: keyof ProcessElements,
    element: HTMLElement
  ): void => setProcesses(setProcessElement(id, name, element));
  const title = (id: string, newTitle: string): void =>
    setProcesses(setTitle(id, newTitle));
  const unsaved = (id: string, work?: { what?: string }): void =>
    setProcesses(setUnsaved(id, work));
  const url = (id: string, newUrl: string): void =>
    setProcesses(setUrl(id, newUrl));
  const closeWithTransition = (id: string): boolean => {
    if (closingIdsRef.current.has(id)) return true;

    const {
      componentWindow,
      hasWindow,
      title: windowTitle = "",
      unsaved: unsavedWork,
    } = getState().processes[id] || {};

    if (
      unsavedWork &&
      // eslint-disable-next-line no-alert
      !window.confirm(closeUnsavedText(windowTitle, unsavedWork.what))
    ) {
      return false;
    }

    closingIdsRef.current.add(id);

    let closeInitiated = false;
    const initClose = (): void => {
      if (closeInitiated) return;

      closeInitiated = true;
      close(id, true);
      window.setTimeout(() => {
        close(id);
        closingIdsRef.current.delete(id);
      }, TRANSITIONS_IN_MILLISECONDS.WINDOW);
    };

    if (componentWindow && hasWindow !== false) {
      startCloseEffect(componentWindow, initClose).catch(initClose);
    } else {
      initClose();
    }

    return true;
  };
  const closeProcessesByUrl = (closeUrl: string): void =>
    setProcesses((currentProcesses) => {
      Object.entries(currentProcesses).forEach(([id, { url: processUrl }]) => {
        if (processUrl === closeUrl) closeWithTransition(id);
      });

      return currentProcesses;
    });
  const anyUnsaved = hasUnsavedWork(processes);

  useEffect((): (() => void) | undefined => {
    if (!anyUnsaved) return undefined;

    const onBeforeUnload = (event: BeforeUnloadEvent): void => {
      event.preventDefault();
      // eslint-disable-next-line no-param-reassign, typescript/no-deprecated
      event.returnValue = true;
    };

    window.addEventListener("beforeunload", onBeforeUnload);

    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [anyUnsaved]);

  return {
    actions: {
      argument,
      close,
      closeProcessesByUrl,
      closeWithTransition,
      icon,
      linkElement,
      maximize,
      minimize,
      open,
      title,
      unsaved,
      url,
    },
    state: { processes },
  };
};

export default useProcessContextState;
