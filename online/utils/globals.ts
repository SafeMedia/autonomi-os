declare global {
  interface Window {
    Module: {
      arguments?: string[];
      canvas: HTMLCanvasElement;
      postRun: () => void;
      SDL2?: {
        audioContext: AudioContext;
      };
      windowElement?: HTMLElement;
    };
  }
}

export const cleanUpGlobals = (globals: string[]): void =>
  globals.forEach((globalKey) => {
    const resetKey = (): void => {
      Object.assign(window, { [globalKey]: undefined });
    };

    if (globalKey in window) {
      try {
        delete (window as never)[globalKey];
      } finally {
        resetKey();
      }
    }
  });
