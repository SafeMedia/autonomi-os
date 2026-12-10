import { basename } from "path";
import {
  builtInTitle,
  isBuiltInUrl,
  SEARCH_TITLE,
} from "components/apps/AutonomiBrowser/builtInPages";
import {
  isCatalogPath,
  LINKED_FILE_NAME,
} from "components/apps/AutonomiBrowser/functions";
import { antDisplayName, isAntFile } from "utils/apps/antManifest";
import {
  autonomiAddressOf,
  isManifestLink,
  shortAddress,
} from "utils/apps/autonomiLinks";


export type FileRename = { address: string; name: string };

export type Tab = {
  focusBar?: true;
  id: string;
  rename?: FileRename;
  title?: string;
  url: string;
};

export type TabsState = { active: string; tabs: Tab[] };

let nextId = 1;

export const newTab = (url = ""): Tab => {
  const id = `tab-${nextId}`;

  nextId += 1;

  return { id, url };
};

export const resetTabIds = (): void => {
  nextId = 1;
};

const renameAt = (url: string, rename?: FileRename): FileRename | undefined =>
  rename && autonomiAddressOf(url) === rename.address ? rename : undefined;

export const openedWith = (url: string, rename?: FileRename): TabsState => {
  const named = renameAt(url, rename);
  const tab = {
    ...newTab(url),
    ...(named && { rename: named, title: named.name }),
  };

  return { active: tab.id, tabs: [tab] };
};

export const activeTab = (state: TabsState): Tab | undefined =>
  state.tabs.find(({ id }) => id === state.active);

const indexOf = (state: TabsState, id: string): number =>
  state.tabs.findIndex((tab) => tab.id === id);

const inserted = (state: TabsState, tab: Tab, at: number): Tab[] => [
  ...state.tabs.slice(0, at),
  tab,
  ...state.tabs.slice(at),
];

export const addTab = (
  state: TabsState,
  url: string,
  {
    behind = false,
    beside = false,
    focusBar = false,
    rename,
    title,
  }: {
    behind?: boolean;
    beside?: boolean;
    focusBar?: boolean;
    rename?: FileRename;
    title?: string;
  } = {}
): TabsState => {
  const named = renameAt(url, rename);
  const name = title ?? named?.name;
  const tab = {
    ...newTab(url),
    ...(focusBar && { focusBar: true as const }),
    ...(named && { rename: named }),
    ...(name && { title: name }),
  };
  const at = beside ? indexOf(state, state.active) + 1 : state.tabs.length;

  return {
    active: behind ? state.active : tab.id,
    tabs: inserted(state, tab, at),
  };
};

export const activate = (state: TabsState, id: string): TabsState =>
  state.active !== id && indexOf(state, id) >= 0
    ? { ...state, active: id }
    : state;

export const closeTab = (state: TabsState, id: string): TabsState => {
  const at = indexOf(state, id);

  if (at < 0) return state;

  const tabs = state.tabs.filter((tab) => tab.id !== id);

  if (state.active !== id) return { ...state, tabs };

  return { active: (tabs[at] ?? tabs[at - 1])?.id ?? "", tabs };
};

export const closeOthers = (state: TabsState, id: string): TabsState =>
  indexOf(state, id) < 0
    ? state
    : { active: id, tabs: state.tabs.filter((tab) => tab.id === id) };

export const closeRight = (state: TabsState, id: string): TabsState => {
  const at = indexOf(state, id);

  if (at < 0) return state;

  const tabs = state.tabs.slice(0, at + 1);

  return {
    active: tabs.some((tab) => tab.id === state.active) ? state.active : id,
    tabs,
  };
};

export const duplicateTab = (state: TabsState, id: string): TabsState => {
  const at = indexOf(state, id);

  if (at < 0) return state;

  const { rename, title, url } = state.tabs[at];
  const copy = {
    ...newTab(url),
    ...(rename && { rename }),
    ...(title !== undefined && { title }),
  };

  return { active: copy.id, tabs: inserted(state, copy, at + 1) };
};

export const moveTab = (
  state: TabsState,
  from: number,
  to: number
): TabsState => {
  const last = state.tabs.length - 1;

  if (from === to || from < 0 || to < 0 || from > last || to > last) {
    return state;
  }

  const tabs = [...state.tabs];
  const [moved] = tabs.splice(from, 1);

  tabs.splice(to, 0, moved);

  return { ...state, tabs };
};

export const navigateTab = (
  state: TabsState,
  id: string,
  url: string
): TabsState =>
  state.tabs.some((tab) => tab.id === id && tab.url !== url)
    ? {
        ...state,
        tabs: state.tabs.map((tab) => (tab.id === id ? { ...tab, url } : tab)),
      }
    : state;

export const retitle = (
  state: TabsState,
  id: string,
  title?: string
): TabsState =>
  title !== undefined &&
  state.tabs.some((tab) => tab.id === id && tab.title !== title)
    ? {
        ...state,
        tabs: state.tabs.map((tab) =>
          tab.id === id ? { ...tab, title } : tab
        ),
      }
    : state;

export const tabShowing = (state: TabsState, url: string): Tab | undefined => {
  const address = autonomiAddressOf(url);

  return state.tabs.find((tab) =>
    address ? autonomiAddressOf(tab.url) === address : tab.url === url
  );
};

export const showHanded = (
  state: TabsState,
  url: string,
  rename?: FileRename
): TabsState => {
  const shown = tabShowing(state, url);

  if (!shown) return addTab(state, url, { rename });

  const named = renameAt(url, rename);
  const renamed =
    named && shown.rename?.name !== named.name
      ? {
          ...state,
          tabs: state.tabs.map((tab) =>
            tab.id === shown.id ? { ...tab, rename: named } : tab
          ),
        }
      : state;

  return activate(renamed, shown.id);
};

export const tabLabel = ({ title, url }: Tab): string => {
  if (title) return title;

  const address = autonomiAddressOf(url);

  if (address) return shortAddress(address);
  if (isAntFile(url)) return antDisplayName(url);
  if (isManifestLink(url)) return LINKED_FILE_NAME;
  if (isBuiltInUrl(url)) return builtInTitle(url);
  if (isCatalogPath(url)) return basename(url);

  return url || SEARCH_TITLE;
};
