export type FilePickerMode = "folder" | "open" | "save";

export type FilePickerOptions = {
  defaultName?: string;
  directory?: string;
  mode: FilePickerMode;
  multiple?: boolean;
  reason?: string;
  title?: string;
  types?: string[];
};

export type FilePickerRequest = FilePickerOptions & {
  resolve: (paths: null | string[]) => void;
};

export type PickFile = (options: FilePickerOptions) => Promise<null | string[]>;

export type PickerEntry = {
  isDirectory: boolean;
  modified: number;
  name: string;
  path: string;
  size: number;
};
