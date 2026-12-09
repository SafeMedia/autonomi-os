import { CONNECTIONS_STORAGE_KEY, type ConnectionsLevel } from "utils/settings";


const LOCAL_SOURCES = "'self' blob: data:";

const LOCAL_DIRECTIVES = [
  "img-src",
  "media-src",
  "font-src",
  "worker-src",
  "child-src",
  "frame-src",
  "connect-src",
  "manifest-src",
  "object-src",
];

export const CONNECTIONS_PAGE_POLICY = [
  `default-src ${LOCAL_SOURCES}`,
  "script-src 'self' 'unsafe-inline' 'unsafe-eval' 'wasm-unsafe-eval' blob: data:",
  "style-src 'self' 'unsafe-inline' blob: data:",
  ...LOCAL_DIRECTIVES.map((directive) => `${directive} ${LOCAL_SOURCES}`),
].join("; ");

export const PAGE_POLICY_ATTRIBUTE = "data-connections";

export const pagePolicyFor = (level: ConnectionsLevel): string | undefined =>
  level === "all" ? undefined : CONNECTIONS_PAGE_POLICY;

export const CONNECTIONS_POLICY_SCRIPT = `try{var l=localStorage.getItem(${JSON.stringify(
  CONNECTIONS_STORAGE_KEY
)});if(l==="autonomi"||l==="none"){var m=document.createElement("meta");m.httpEquiv="Content-Security-Policy";m.content=${JSON.stringify(
  CONNECTIONS_PAGE_POLICY
)};m.setAttribute(${JSON.stringify(
  PAGE_POLICY_ATTRIBUTE
)},l);document.head.appendChild(m)}}catch(e){}`;

export const pagePolicyLevel = (): ConnectionsLevel => {
  if (typeof document === "undefined") return "all";

  const level = document.head
    ?.querySelector(`meta[${PAGE_POLICY_ATTRIBUTE}]`)
    ?.getAttribute(PAGE_POLICY_ATTRIBUTE);

  return level === "autonomi" || level === "none" ? level : "all";
};

export const pagePolicyPending = (level: ConnectionsLevel): boolean =>
  pagePolicyFor(pagePolicyLevel()) !== pagePolicyFor(level);
