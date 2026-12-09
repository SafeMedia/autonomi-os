import { normalizeAutonomiAddress } from "utils/apps/autonomiSource";


const AUTONOMI_LINK = /^(?:autonomi|ant):\/\/([^/?#]*)\/?$/i;
const AUTONOMI_SCHEME = /^\s*(?:autonomi|ant):/i;

export const autonomiLink = (address: string): string =>
  `autonomi://${address}`;

export const shortAddress = (address: string): string =>
  `${address.slice(0, 8)}…${address.slice(-8)}`;

export const isAutonomiScheme = (link: string): boolean =>
  AUTONOMI_SCHEME.test(link);

export const autonomiAddressOf = (text: unknown): string | undefined => {
  if (typeof text !== "string") return undefined;

  const [, linked] = AUTONOMI_LINK.exec(text.trim()) ?? [];

  return normalizeAutonomiAddress(linked ?? text);
};
