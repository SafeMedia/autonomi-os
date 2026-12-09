
import downloads from "./content/downloads.json";

export const SITE_NAME = "Autonomi OS";

export const SITE_URL = "https://safemedia.com";

export const OS_URL = "/autonomi-os/";

export const REPO_URL = "";

export const REPO_PUBLIC = false;

export type PlatformId =
  | "macos-arm64"
  | "macos-x64"
  | "windows-x64"
  | "windows-arm64"
  | "linux-x64"
  | "linux-arm64";

export type Download = {
  label: string;
  url: string;
  sha256: string;
};

const BUILDS = downloads.files as Partial<Record<PlatformId, { file: string; sha256: string; size: number }>>;

const LABELS: Record<PlatformId, string> = {
  "macos-arm64": "macOS · Apple silicon",
  "macos-x64": "macOS · Intel",
  "windows-x64": "Windows · x64",
  "windows-arm64": "Windows · ARM64",
  "linux-x64": "Linux · x64",
  "linux-arm64": "Linux · ARM64",
};

export const DOWNLOADS: Record<PlatformId, Download> = Object.fromEntries(
  (Object.keys(LABELS) as PlatformId[]).map((id) => [
    id,
    { label: LABELS[id], url: BUILDS[id] ? `/downloads/${BUILDS[id].file}` : "", sha256: BUILDS[id]?.sha256 ?? "" },
  ])
) as Record<PlatformId, Download>;

export const LOCAL_VERSION: string = downloads.version;

export const INSTALL_COMMANDS = {
  unix: `curl -fsSL ${SITE_URL}/install.sh | sh`,
  windows: `irm ${SITE_URL}/install.ps1 | iex`,
} as const;

export const INSTALL_COMMANDS_READY = Object.values(BUILDS).some((b) => b?.sha256);
