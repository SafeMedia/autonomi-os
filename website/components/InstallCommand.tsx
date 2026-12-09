"use client";

import { INSTALL_COMMANDS } from "@/site.config";

import { ApproveCommand } from "./ApproveCommand";
import { CommandBox } from "./CommandBox";
import { usePlatform } from "./PlatformContext";

export function InstallCommand() {
  const { chosen } = usePlatform();
  const unix = <CommandBox code={INSTALL_COMMANDS.unix} label="macOS and Linux" showLabel />;
  const windows = <CommandBox code={INSTALL_COMMANDS.windows} label="Windows (PowerShell)" showLabel prompt={false} />;
  if (chosen === "windows") {
    return (
      <div>
        {windows}
        <ApproveCommand />
      </div>
    );
  }
  if (chosen) {
    return (
      <div>
        {unix}
        <ApproveCommand />
      </div>
    );
  }
  return (
    <div style={{ display: "grid", gap: 16 }}>
      {unix}
      {windows}
    </div>
  );
}
