import {
  type AppManifest,
  type Grants,
  isGranted,
  normalizeHost,
} from "utils/apps/manifest";
import { internetAllowed } from "utils/connections";


const BASELINE_SANDBOX = ["allow-scripts", "allow-forms", "allow-modals"];

export const FORBIDDEN_SANDBOX_TOKENS = [
  "allow-same-origin",
  "allow-popups",
  "allow-popups-to-escape-sandbox",
  "allow-top-navigation",
  "allow-top-navigation-by-user-activation",
  "allow-top-navigation-to-custom-protocols",
  "allow-presentation",
  "allow-downloads",
  "allow-orientation-lock",
  "allow-storage-access-by-user-activation",
];

const DENIED_FEATURES = [
  "camera",
  "microphone",
  "geolocation",
  "fullscreen",
  "clipboard-read",
  "clipboard-write",
  "display-capture",
  "payment",
  "usb",
  "serial",
  "bluetooth",
  "hid",
  "midi",
  "screen-wake-lock",
  "picture-in-picture",
  "publickey-credentials-get",
  "identity-credentials-get",
  "idle-detection",
  "local-fonts",
];

export type FrameAttributes = {
  allow: string;
  sandbox: string;
};

export const frameAttributes = (
  manifest: AppManifest,
  grants: Grants,
  { crossOriginIsolated = false }: { crossOriginIsolated?: boolean } = {}
): FrameAttributes => {
  const sandbox = [...BASELINE_SANDBOX];

  if (isGranted(manifest, grants, "pointerLock")) {
    sandbox.push("allow-pointer-lock");
  }

  const allow = DENIED_FEATURES.map((feature) => `${feature} 'none'`);

  allow.push(
    isGranted(manifest, grants, "gamepad") ? "gamepad *" : "gamepad 'none'",
    isGranted(manifest, grants, "audio") ? "autoplay *" : "autoplay 'none'",
    crossOriginIsolated && isGranted(manifest, grants, "threads")
      ? "cross-origin-isolated *"
      : "cross-origin-isolated 'none'"
  );

  return { allow: allow.join("; "), sandbox: sandbox.join(" ") };
};

export const grantedHosts = (
  manifest: AppManifest,
  grants: Grants,
  internet = internetAllowed()
): string[] | undefined => {
  if (!internet) return [];
  if (isGranted(manifest, grants, "internet.any")) return undefined;
  if (!isGranted(manifest, grants, "internet.hosts")) return [];

  const permission = manifest.permissions.find(
    ({ key }) => key === "internet.hosts"
  );

  return (permission?.hosts ?? [])
    .map(normalizeHost)
    .filter((host): host is string => Boolean(host))
    .flatMap((host) => [`https://${host}`, `wss://${host}`]);
};

export const buildCsp = (
  manifest: AppManifest,
  grants: Grants,
  internet = internetAllowed()
): string => {
  const local = ["blob:", "data:"];
  const hosts = grantedHosts(manifest, grants, internet);
  const remote = hosts === undefined ? ["https:", "wss:"] : hosts;
  const remoteHttp = remote.filter((source) => !source.startsWith("wss:"));
  const scriptSources = [...local, "'unsafe-inline'"];

  if (manifest.eval) scriptSources.push("'unsafe-eval'");
  if (manifest.wasm || manifest.bootstrap?.emscripten) {
    scriptSources.push("'wasm-unsafe-eval'");
  }

  const directives: [string, string[]][] = [
    ["default-src", ["'none'"]],
    ["script-src", [...scriptSources, ...remoteHttp]],
    ["style-src", [...local, "'unsafe-inline'", ...remoteHttp]],
    ["img-src", [...local, ...remoteHttp]],
    ["media-src", [...local, ...remoteHttp]],
    ["font-src", [...local, ...remoteHttp]],
    ["connect-src", [...local, ...remote]],
    ["worker-src", local],
    ["child-src", ["'none'"]],
    ["frame-src", ["'none'"]],
    ["object-src", ["'none'"]],
    ["form-action", ["'none'"]],
    ["base-uri", ["'none'"]],
  ];

  const policy = directives
    .map(([name, sources]) => `${name} ${sources.join(" ")}`)
    .join("; ");

  if (
    policy.split(";").length !== directives.length ||
    /[\n\r,]/.test(policy)
  ) {
    throw new Error(
      "Content-Security-Policy assembled with an unexpected shape"
    );
  }

  return policy;
};
