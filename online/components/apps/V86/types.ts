import { type config } from "components/apps/V86/config";
import { type V86ImageConfig } from "components/apps/V86/image";

export type SizeCallback = (dimensions: number[]) => void;

export type ModeCallback = (graphical: boolean) => void;

type EventListener = (
  event: string,
  callback: ModeCallback | SizeCallback
) => void;

export type V86Starter = {
  add_listener: EventListener;
  destroy: () => void;
  keyboard_set_status: (status: boolean) => void;
  lock_mouse: () => void;
  remove_listener: EventListener;
  save_state: () => Promise<ArrayBuffer>;
  v86: {
    cpu: {
      devices: {
        vga: {
          graphical_mode: boolean;
        };
      };
    };
  };
};

export type V86Config = V86ImageConfig &
  Omit<typeof config, "network_relay_url"> & {
    boot_order: number;
    filesystem?: {
      basefs: string;
      baseurl: string;
    };
    initial_state?: { url: string };
    memory_size: number;
    network_relay_url?: string;
    screen_container: HTMLDivElement | null;
    vga_memory_size: number;
  };

type V86Constructor = new (v86Config: V86Config) => V86Starter;

declare global {
  interface Window {
    DEBUG?: boolean;
    V86Starter: V86Constructor;
  }
}

export type NavigatorWithMemory = Navigator & {
  deviceMemory?: number;
};
