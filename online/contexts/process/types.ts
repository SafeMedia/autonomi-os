import type * as Monaco from "monaco-editor";
import { type AppStoreRequest } from "components/apps/AppStore/types";
import { type ComponentProcessProps } from "components/system/Apps/RenderComponent";
import { type AppDialogRequest } from "components/system/Dialogs/AppDialog/types";
import { type AutonomiPriceRequest } from "components/system/Dialogs/AutonomiPrice/types";
import { type FilePickerRequest } from "components/system/Dialogs/FilePicker/types";
import { type ShareLinkRequest } from "components/system/Dialogs/ShareLink/types";
import { type StorageFullRequest } from "components/system/Dialogs/StorageFull/types";
import {
  type FileReaders,
  type ObjectReaders,
  type Operation,
} from "components/system/Dialogs/Transfer/useTransferDialog";
import {
  type LibraryCatalogRequest,
  type LibraryRequest,
} from "components/system/Library/types";
import { type Size } from "components/system/Window/RndWindow/useResizable";
import { type LaunchLink } from "utils/apps/protocol";

type AutonomiAddFileProcessArguments = {
  autonomiFolder?: string;
  autonomiVisibility?: "private" | "public";
};

type AppStoreProcessArguments = {
  appStore?: AppStoreRequest;
};

type BrowserProcessArguments = {
  initialTitle?: string;
};

type DialogProcessArguments = {
  appDialog?: AppDialogRequest;
  autonomiPrice?: AutonomiPriceRequest;
  defaultSize?: Size;
  filePicker?: FilePickerRequest;
  fileReaders?: FileReaders | ObjectReaders;
  operation?: Operation;
  progress?: number;
  shareLink?: ShareLinkRequest;
  shortcutPath?: string;
  storageFull?: StorageFullRequest;
};

type FilesToUpdateProcessArguments = {
  snapshot?: boolean;
};

type LibraryProcessArguments = {
  libraryCatalog?: LibraryCatalogRequest;
  libraryItem?: LibraryRequest;
  libraryLinkedItem?: LibraryRequest;
};

type MarkedProcessArguments = {
  markedHeading?: { occurrence: number; text: string };
};

type MediaPlayerProcessArguments = {
  mute?: () => void;
  muted?: boolean;
  pause?: () => void;
  paused?: boolean;
  play?: () => void;
  unmute?: () => void;
};

type MonacoProcessArguments = {
  editor?: Monaco.editor.IStandaloneCodeEditor;
};

type PdfProcessArguments = {
  count?: number;
  page?: number;
  scale?: number;
  subTitle?: string;
};

type VideoPlayerProcessArguments = {
  autonomiAddress?: string;
  link?: LaunchLink;
};

type RelativePosition = {
  bottom?: number;
  left?: number;
  right?: number;
  top?: number;
};

type BaseProcessArguments = {
  allowResizing?: boolean;
  autoSizing?: boolean;
  backgroundBlur?: string;
  backgroundColor?: string;
  dependantLibs?: string[];
  hideMaximizeButton?: boolean;
  hideMinimizeButton?: boolean;
  hidePeek?: boolean;
  hideTaskbarEntry?: boolean;
  hideTitlebar?: boolean;
  hideTitlebarIcon?: boolean;
  initialRelativePosition?: RelativePosition;
  isLightBg?: boolean;
  libs?: string[];
  lockAspectRatio?: boolean;
  peekImage?: string;
  url?: string;
};

export type ProcessArguments = AppStoreProcessArguments &
  AutonomiAddFileProcessArguments &
  BaseProcessArguments &
  BrowserProcessArguments &
  DialogProcessArguments &
  FilesToUpdateProcessArguments &
  LibraryProcessArguments &
  MarkedProcessArguments &
  MediaPlayerProcessArguments &
  MonacoProcessArguments &
  PdfProcessArguments &
  VideoPlayerProcessArguments;

export type ProcessElements = {
  componentWindow?: HTMLElement;
  peekElement?: HTMLElement;
  taskbarEntry?: HTMLElement;
};

export type Process = ProcessArguments &
  ProcessElements & {
    closing?: boolean;
    Component: React.ComponentType<ComponentProcessProps>;
    defaultSize?: Size;
    dialogProcess?: boolean;
    hasWindow?: boolean;
    icon: string;
    maximized?: boolean;
    minimized?: boolean;
    opensAutonomiAddress?: boolean;
    preferProcessIcon?: boolean;
    singleton?: boolean;
    title: string;
    unsaved?: { what?: string };
  };

export type Processes = Record<string, Process>;
