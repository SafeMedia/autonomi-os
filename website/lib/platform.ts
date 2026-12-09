
import type { PlatformId } from "@/site.config";

export type Family = "macos" | "windows" | "linux";

export const FAMILIES: { id: Family; name: string }[] = [
  { id: "macos", name: "macOS" },
  { id: "windows", name: "Windows" },
  { id: "linux", name: "Linux" },
];

export type Detected = {
  family: Family | null;
  arch: "arm" | "x86" | null;
};

export const ALL_BUILDS: Record<Family, PlatformId[]> = {
  macos: ["macos-arm64", "macos-x64"],
  windows: ["windows-x64", "windows-arm64"],
  linux: ["linux-x64", "linux-arm64"],
};

export function buildsFor(family: Family, arch: Detected["arch"]): PlatformId[] {
  switch (family) {
    case "macos":
      return arch === "x86" ? ["macos-x64", "macos-arm64"] : ["macos-arm64", "macos-x64"];
    case "windows":
      return arch === "arm" ? ["windows-arm64", "windows-x64"] : ["windows-x64"];
    case "linux":
      return arch === "arm" ? ["linux-arm64", "linux-x64"] : ["linux-x64", "linux-arm64"];
  }
}

export function describe({ family, arch }: Detected): string {
  if (!family) return "your system";
  const name = FAMILIES.find((f) => f.id === family)?.name ?? "your system";
  if (family === "macos") return arch === "arm" ? `${name} · Apple silicon` : arch === "x86" ? `${name} · Intel` : name;
  if (arch === "arm") return `${name} · ARM64`;
  if (arch === "x86") return `${name} · x64`;
  return name;
}

function familyFrom(text: string): Family | null {
  const t = text.toLowerCase();
  if (/android|iphone|ipad|ipod/.test(t)) return null;
  if (/mac/.test(t)) return "macos";
  if (/win/.test(t)) return "windows";
  if (/linux|x11|cros/.test(t)) return /cros/.test(t) ? null : "linux";
  return null;
}

type UAData = {
  platform?: string;
  mobile?: boolean;
  getHighEntropyValues?: (hints: string[]) => Promise<{ architecture?: string }>;
};

export async function detect(): Promise<Detected> {
  const nav = navigator as Navigator & { userAgentData?: UAData };
  const data = nav.userAgentData;
  let family: Family | null = null;
  let arch: Detected["arch"] = null;

  if (data?.platform && !data.mobile) family = familyFrom(data.platform);
  if (!family && !data?.mobile) family = familyFrom(nav.userAgent);

  if (data?.getHighEntropyValues) {
    try {
      const { architecture } = await data.getHighEntropyValues(["architecture"]);
      if (architecture === "arm") arch = "arm";
      else if (architecture === "x86") arch = "x86";
    } catch {
      // empty
    }
  } else if (family === "linux" && /aarch64|arm64/i.test(nav.userAgent)) {
    arch = "arm";
  }

  return { family, arch };
}
