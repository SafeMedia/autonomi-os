"use client";

import { useEffect } from "react";

const MOVED: Record<string, string> = {
  build: "/developers/hosting/build/",
  docker: "/developers/hosting/docker/",
  files: "/developers/hosting/#where-things-are",
  paths: "/developers/hosting/updating/#your-own-domain-or-sub-path",
  serve: "/developers/hosting/serve/",
  update: "/developers/hosting/updating/",
  what: "/developers/hosting/",
};

export function OldAnchors() {
  useEffect(() => {
    const target = MOVED[window.location.hash.slice(1)];
    if (target) window.location.replace(target);
  }, []);

  return null;
}
