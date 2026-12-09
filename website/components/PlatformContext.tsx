"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";

import { detect, type Detected, type Family } from "@/lib/platform";

type State = {
  ready: boolean;
  detected: Detected;
  chosen: Family | null;
  choose: (family: Family) => void;
};

const PlatformContext = createContext<State>({
  ready: false,
  detected: { family: null, arch: null },
  chosen: null,
  choose: () => {},
});

export function PlatformProvider({ children }: { children: ReactNode }) {
  const [detected, setDetected] = useState<Detected>({ family: null, arch: null });
  const [chosen, setChosen] = useState<Family | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let live = true;
    detect().then((result) => {
      if (!live) return;
      setDetected(result);
      setChosen((current) => current ?? result.family);
      setReady(true);
    });
    return () => {
      live = false;
    };
  }, []);

  return (
    <PlatformContext.Provider value={{ ready, detected, chosen, choose: setChosen }}>
      {children}
    </PlatformContext.Provider>
  );
}

export function usePlatform() {
  return useContext(PlatformContext);
}
