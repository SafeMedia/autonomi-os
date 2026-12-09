import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import BrowserTab, {
  type UnsavedPage,
} from "components/apps/AutonomiBrowser/BrowserTab";
import StyledBrowserWindow from "components/apps/AutonomiBrowser/StyledBrowserWindow";
import {
  activate,
  activeTab,
  addTab,
  closeOthers,
  closeRight,
  closeTab,
  duplicateTab,
  type FileRename,
  moveTab,
  navigateTab,
  openedWith,
  retitle,
  showHanded,
  type TabsState,
} from "components/apps/AutonomiBrowser/tabs";
import TabStrip from "components/apps/AutonomiBrowser/TabStrip";
import { type ComponentProcessProps } from "components/system/Apps/RenderComponent";
import { useProcess, useProcessesActions } from "contexts/process";
import { autonomiAddressOf } from "utils/apps/autonomiLinks";

export {
  AUTOMUSIC_CATALOG_NOT_KEPT_TEXT,
  AUTONOMI_BROWSER_NOTICE_TITLE,
  CATALOG_NOT_KEPT_TEXT,
  DATABASE_NOT_KEPT_TEXT,
} from "components/apps/AutonomiBrowser/BrowserTab";


const unsavedWhat = (
  unsavedTabs: ReadonlyMap<string, UnsavedPage>
): string | undefined => {
  const pages = [...unsavedTabs.values()];

  if (pages.length === 0) return undefined;

  return pages.length === 1 ? pages[0].name : `${pages.length} pages`;
};

const AutonomiBrowser: FC<ComponentProcessProps> = ({ id }) => {
  const { link, unsaved: windowUnsaved, url: handed = "" } = useProcess(id);
  const {
    argument,
    closeWithTransition,
    unsaved,
    url: changeUrl,
  } = useProcessesActions();
  const handedAddress = autonomiAddressOf(handed);
  const handedName =
    link?.rename && link.address === handedAddress ? link.rename : undefined;
  const handedRename = useMemo(
    (): FileRename | undefined =>
      handedAddress && handedName
        ? { address: handedAddress, name: handedName }
        : undefined,
    [handedAddress, handedName]
  );
  const [state, setState] = useState<TabsState>(() =>
    openedWith(handed, handedRename)
  );
  const [unsavedTabs, setUnsavedTabs] = useState<
    ReadonlyMap<string, UnsavedPage>
  >(() => new Map());
  const what = unsavedWhat(unsavedTabs);
  const pushedRef = useRef(handed);
  const active = activeTab(state);

  useEffect(() => {
    if (handed === pushedRef.current && !handedRename) return;

    pushedRef.current = handed;
    setState((now) => showHanded(now, handed, handedRename));
  }, [handed, handedRename]);

  useEffect(() => {
    if (link) argument(id, "link", undefined);
  }, [argument, id, link]);

  useEffect(() => {
    if (active && active.url !== pushedRef.current) {
      pushedRef.current = active.url;
      changeUrl(id, active.url);
    }
  }, [active, changeUrl, id]);

  useEffect(() => {
    unsaved(id, what === undefined ? undefined : { what });
  }, [id, unsaved, what]);

  useEffect(() => {
    if (state.tabs.length === 0 && !windowUnsaved) closeWithTransition(id);
  }, [closeWithTransition, id, state.tabs.length, windowUnsaved]);

  const onNavigate = useCallback(
    (tabId: string, url: string): void =>
      setState((now) => navigateTab(now, tabId, url)),
    []
  );
  const onOpenTab = useCallback(
    (_tabId: string, url: string, name?: string, shown = false): void =>
      setState((now) =>
        addTab(now, url, { behind: !shown, beside: true, title: name })
      ),
    []
  );
  const onUnsaved = useCallback(
    (tabId: string, unsavedPage?: UnsavedPage): void =>
      setUnsavedTabs((now) => {
        const was = now.get(tabId);

        if (
          was?.askFirst === unsavedPage?.askFirst &&
          was?.name === unsavedPage?.name
        ) {
          return now;
        }

        const next = new Map(now);

        if (unsavedPage) next.set(tabId, unsavedPage);
        else next.delete(tabId);

        return next;
      }),
    []
  );
  const closeAsked = useCallback(
    (tabIds: readonly string[], close: () => void): void => {
      const asking = tabIds.filter((tabId) => unsavedTabs.has(tabId));
      const askFrom = (index: number): void => {
        const tabId = index < asking.length ? asking[index] : undefined;
        const unsavedPage =
          tabId === undefined ? undefined : unsavedTabs.get(tabId);

        if (tabId === undefined || !unsavedPage) {
          close();
          return;
        }

        setState((now) => activate(now, tabId));
        unsavedPage
          .askFirst(() => askFrom(index + 1))
          .catch(() => {
            // empty
          });
      };

      askFrom(0);
    },
    [unsavedTabs]
  );
  const onTitle = useCallback(
    (tabId: string, title?: string): void =>
      setState((now) => retitle(now, tabId, title)),
    []
  );
  const onActivate = useCallback(
    (tabId: string): void => setState((now) => activate(now, tabId)),
    []
  );
  const onClose = useCallback(
    (tabId: string): void =>
      closeAsked([tabId], () => setState((now) => closeTab(now, tabId))),
    [closeAsked]
  );
  const onCloseOthers = useCallback(
    (tabId: string): void =>
      closeAsked(
        state.tabs.map((tab) => tab.id).filter((other) => other !== tabId),
        () => setState((now) => closeOthers(now, tabId))
      ),
    [closeAsked, state.tabs]
  );
  const onCloseRight = useCallback(
    (tabId: string): void => {
      const at = state.tabs.findIndex((tab) => tab.id === tabId);

      if (at === -1) return;

      closeAsked(
        state.tabs.slice(at + 1).map((tab) => tab.id),
        () => setState((now) => closeRight(now, tabId))
      );
    },
    [closeAsked, state.tabs]
  );
  const onDuplicate = useCallback(
    (tabId: string): void => setState((now) => duplicateTab(now, tabId)),
    []
  );
  const onMove = useCallback(
    (from: number, to: number): void =>
      setState((now) => moveTab(now, from, to)),
    []
  );
  const onNew = useCallback(
    (): void => setState((now) => addTab(now, "", { focusBar: true })),
    []
  );

  return (
    <StyledBrowserWindow>
      <TabStrip
        activeId={state.active}
        onActivate={onActivate}
        onClose={onClose}
        onCloseOthers={onCloseOthers}
        onCloseRight={onCloseRight}
        onDuplicate={onDuplicate}
        onMove={onMove}
        onNew={onNew}
        tabs={state.tabs}
      />
      {state.tabs.map((tab) => (
        <BrowserTab
          key={tab.id}
          active={tab.id === state.active}
          focusBar={tab.focusBar}
          id={id}
          name={tab.title}
          onNavigate={onNavigate}
          onOpenTab={onOpenTab}
          onTitle={onTitle}
          onUnsaved={onUnsaved}
          rename={tab.rename}
          tabId={tab.id}
          url={tab.url}
        />
      ))}
    </StyledBrowserWindow>
  );
};

export default memo(AutonomiBrowser);
