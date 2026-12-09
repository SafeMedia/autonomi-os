import { useEffect, useEffectEvent, useRef, useState } from "react";
import { useTheme } from "styled-components";
import {
  type ModeCallback,
  type SizeCallback,
  type V86Starter,
} from "components/apps/V86/types";
import { minMaxSize } from "components/system/Window/functions";
import { type Size } from "components/system/Window/RndWindow/useResizable";
import useWindowActions from "components/system/Window/Titlebar/useWindowActions";
import { useProcess } from "contexts/process";
import { useSessionActions, useWindowState } from "contexts/session";
import { haltEvent, pxToNum } from "utils/functions";


const SET_SCREEN_GFX = "screen-set-size-graphical";
const SET_SCREEN_MODE = "screen-set-mode";
const SET_SCREEN_TXT = "screen-set-size-text";

export const ACTUAL_SIZE_LABEL = "Actual size";

type ScreenSize = { height: number; width: number };

type Screens = {
  emulator?: V86Starter;
  graphical: boolean;
  graphicalSize?: ScreenSize;
  textSize?: ScreenSize;
};

export type ScreenSizeControls = {
  actualSize: () => void;
  sizeWindow: (height: number, width: number) => void;
  userSized: boolean;
};

const heightAbove = (screen: HTMLDivElement | null): number => {
  const frame = screen?.parentElement;

  return screen && frame
    ? Math.max(0, frame.clientHeight - screen.clientHeight)
    : 0;
};

const canvasSize = (
  canvas: HTMLCanvasElement,
  width: number,
  height: number
): ScreenSize =>
  canvas.style.height && canvas.style.width
    ? {
        height: pxToNum(canvas.style.height),
        width: pxToNum(canvas.style.width),
      }
    : { height, width };

const textSize = (container: HTMLDivElement): ScreenSize | undefined => {
  const text = container.querySelector("div");

  return text?.offsetHeight && text.offsetWidth
    ? { height: text.offsetHeight, width: text.offsetWidth }
    : undefined;
};

const sameSize = (size?: Size, other?: Size): boolean =>
  size === other ||
  (Number(size?.height) === Number(other?.height) &&
    Number(size?.width) === Number(other?.width));

const fitScale = (screen: ScreenSize, room: ScreenSize): number => {
  const scale = Math.min(
    room.width / screen.width,
    room.height / screen.height
  );
  const whole = Math.round(scale);

  return whole >= 1 &&
    Math.abs(scale - whole) * Math.max(screen.height, screen.width) < 1
    ? whole
    : scale;
};

const isCrisp = (devicePixels: number): boolean =>
  devicePixels >= 2 ||
  (Math.round(devicePixels) >= 1 &&
    Math.abs(devicePixels - Math.round(devicePixels)) < 0.01);

const placeScreen = (
  container: HTMLDivElement | null,
  { graphical, graphicalSize, textSize: text }: Screens
): void => {
  const screen = graphical ? graphicalSize : text;
  const room = {
    height: container?.clientHeight ?? 0,
    width: container?.clientWidth ?? 0,
  };

  if (!container || !screen || !room.height || !room.width) return;

  const scale = fitScale(screen, room);

  if (graphical) {
    const canvas = container.querySelector("canvas");

    if (!canvas?.width) return;

    const width = screen.width * scale;

    canvas.style.height = `${screen.height * scale}px`;
    canvas.style.width = `${width}px`;

    if (isCrisp((width / canvas.width) * (window.devicePixelRatio || 1))) {
      canvas.style.imageRendering = "crisp-edges";
      canvas.style.imageRendering = "pixelated";
    } else {
      canvas.style.imageRendering = "";
    }
  } else {
    const textScreen = container.querySelector("div");

    if (textScreen) {
      textScreen.style.transform = scale === 1 ? "" : `scale(${scale})`;
    }
  }
};

const useV86ScreenSize = (
  id: string,
  screenContainer: React.RefObject<HTMLDivElement | null>,
  emulator?: V86Starter
): ScreenSizeControls => {
  const { maximized = false, minimized = false } = useProcess(id);
  const { size } = useWindowState(id);
  const { setWindowStates } = useSessionActions();
  const { onMaximize } = useWindowActions(id);
  const {
    sizes: { titleBar },
  } = useTheme();
  const screens = useRef<Screens>({ graphical: false });
  const pending = useRef<Size>(undefined);
  const [given, setGiven] = useState(size);
  const [userMaximized, setUserMaximized] = useState(maximized);
  const [wasMaximized, setWasMaximized] = useState(maximized);

  if (maximized !== wasMaximized) {
    setWasMaximized(maximized);
    if (maximized) setUserMaximized(true);
  }

  const userSized = maximized || userMaximized || !sameSize(size, given);
  const sizeWindow = (height: number, width: number): void => {
    const windowSize = minMaxSize(
      { height: height + titleBar.height, width },
      false,
      titleBar.height
    );

    pending.current = maximized || minimized ? windowSize : undefined;
    setGiven(windowSize);
    setUserMaximized(false);
    setWindowStates((currentWindowStates) => ({
      ...currentWindowStates,
      [id]: { ...currentWindowStates?.[id], size: windowSize },
    }));
  };
  const followScreen = (): void => {
    const { graphical, graphicalSize, textSize: text } = screens.current;
    const screen = graphical ? graphicalSize : text;

    if (screen) {
      sizeWindow(
        screen.height + heightAbove(screenContainer.current),
        screen.width
      );
    }
  };
  const onScreenSet = useEffectEvent((): void => {
    placeScreen(screenContainer.current, screens.current);
    if (!userSized) followScreen();
  });

  useEffect(() => {
    const container = screenContainer.current;
    const setScreenGfx: SizeCallback = ([width, height]) => {
      const canvas = container?.querySelector("canvas");

      if (canvas) {
        screens.current.graphical = true;
        screens.current.graphicalSize = canvasSize(canvas, width, height);
        onScreenSet();
      }
    };
    const setScreenText: SizeCallback = () => {
      const text = container ? textSize(container) : undefined;

      screens.current.graphical = false;
      if (text) screens.current.textSize = text;
      onScreenSet();
    };
    const setScreenMode: ModeCallback = (graphical) => {
      screens.current.graphical = graphical;
      onScreenSet();
    };

    emulator?.add_listener(SET_SCREEN_GFX, setScreenGfx);
    emulator?.add_listener(SET_SCREEN_MODE, setScreenMode);
    emulator?.add_listener(SET_SCREEN_TXT, setScreenText);

    if (emulator && container) {
      if (screens.current.emulator !== emulator) {
        const canvas = container.querySelector("canvas");

        screens.current = {
          emulator,
          graphical: emulator.v86.cpu.devices.vga.graphical_mode,
          graphicalSize:
            canvas?.width && canvas.height
              ? canvasSize(canvas, canvas.width, canvas.height)
              : undefined,
          textSize: textSize(container),
        };
      }

      onScreenSet();
    }

    return () => {
      emulator?.remove_listener(SET_SCREEN_GFX, setScreenGfx);
      emulator?.remove_listener(SET_SCREEN_MODE, setScreenMode);
      emulator?.remove_listener(SET_SCREEN_TXT, setScreenText);
    };
  }, [emulator, screenContainer]);

  useEffect(() => {
    const container = emulator ? screenContainer.current : undefined;
    const observer =
      container && typeof ResizeObserver === "function"
        ? new ResizeObserver(() => placeScreen(container, screens.current))
        : undefined;

    if (container) {
      observer?.observe(container);
      container.addEventListener("contextmenu", haltEvent);
    }

    return () => {
      observer?.disconnect();
      container?.removeEventListener("contextmenu", haltEvent);
    };
  }, [emulator, screenContainer]);

  useEffect(() => {
    const windowSize = pending.current;

    if (!maximized && !minimized && windowSize) {
      pending.current = undefined;
      setWindowStates((currentWindowStates) => ({
        ...currentWindowStates,
        [id]: { ...currentWindowStates?.[id], size: { ...windowSize } },
      }));
    }
  }, [id, maximized, minimized, setWindowStates]);

  return {
    actualSize: () => {
      if (maximized) onMaximize();
      followScreen();
    },
    sizeWindow,
    userSized,
  };
};

export default useV86ScreenSize;
