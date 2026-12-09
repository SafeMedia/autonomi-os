import { sayConnectionsOff } from "components/apps/Settings/connectionsNotice";
import { withBasePath } from "utils/basePath";
import { internetAllowed } from "utils/connections";

export const BOOT_CD_FD_HD = 0x213;
export const BOOT_FD_CD_HD = 0x231;

export const config = {
  autostart: true,
  bios: { url: withBasePath("/Program Files/Virtual x86/bios/seabios.bin") },
  log_level: 0,
  network_relay_url: "wss://relay.widgetry.org/",
  vga_bios: {
    url: withBasePath("/Program Files/Virtual x86/bios/vgabios.bin"),
  },
  wasm_path: withBasePath("/Program Files/Virtual x86/v86.wasm"),
};

export const saveExtension = ".bin.save";

export const LINUX_ADDRESS =
  "59511d75442d3824b8f6fe6cdbdf49c94b67b6e8f1bbe1488d02e244526e3786";

export const LINUX_ITEM = {
  address: LINUX_ADDRESS,
  system: "bin",
  title: "Linux",
} as const;

export const linuxBootingText = (path: string): string =>
  `Booting Linux from ${path}.`;

export const linuxDownloadingText = (folder: string): string =>
  `Linux is not in ${folder} yet: Virtual x86 downloads it from the Autonomi network (5 MB) into that folder, then boots it. The download shows in its window.`;

export const V86_NOTICE_TITLE = "Virtual x86";

export const startConfig = (): Omit<typeof config, "network_relay_url"> & {
  network_relay_url?: string;
} => {
  if (internetAllowed()) return config;

  const { network_relay_url: _relay, ...offline } = config;

  sayConnectionsOff(V86_NOTICE_TITLE);

  return offline;
};
