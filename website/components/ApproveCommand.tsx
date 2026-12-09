"use client";

import { CommandBox } from "./CommandBox";
import { usePlatform } from "./PlatformContext";
import type { Family } from "@/lib/platform";

export const APPROVE: Record<Family, { command: string; prompt: boolean; words: string }> = {
  macos: {
    command: "xattr -d com.apple.quarantine ./autonomi-os",
    prompt: true,
    words:
      "A file saved by the browser carries a quarantine flag and macOS refuses to open it. In Terminal, in the folder you unpacked it to, take the flag off, then start it. If macOS still refuses, System Settings › Privacy & Security shows Open Anyway for an hour after the try.",
  },
  windows: {
    command: "Unblock-File .\\autonomi-os.exe",
    prompt: false,
    words:
      "Windows marks a file saved by the browser and shows “Windows protected your PC” for an unsigned program: More info, then Run anyway lets it run. Or take the mark off in PowerShell, in the folder you unpacked it to. Where Smart App Control is on, no unsigned program runs; a signed build is the next step.",
  },
  linux: {
    command: "chmod +x ./autonomi-os",
    prompt: true,
    words: "Nothing holds the file back; it only needs to be marked executable, in the folder you unpacked it to.",
  },
};

export function ApproveBlock({ family, compact = false }: { family: Family; compact?: boolean }) {
  const { command, prompt, words } = APPROVE[family];
  return (
    <div style={{ display: "grid", gap: 10 }}>
      {compact ? null : <p className="eyebrow">If you downloaded the file instead</p>}
      <p style={{ fontSize: 14 }}>{words}</p>
      <CommandBox code={command} label="Let it run" prompt={prompt} />
    </div>
  );
}

export function ApproveCommand() {
  const { chosen } = usePlatform();
  if (!chosen) return null;
  return (
    <div style={{ marginTop: 20 }}>
      <p className="eyebrow" style={{ marginBottom: 10 }}>
        Downloaded the file instead?
      </p>
      <ApproveBlock family={chosen} compact />
    </div>
  );
}
