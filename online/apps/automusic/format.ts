
const bytesInKB = 1024;
const bytesInMB = 1_022_976;
const bytesInGB = 1_047_527_424;
const bytesInTB = 1_072_668_082_176;

const roundedNumberFormatter = new Intl.NumberFormat("en-US");
const nonRoundedNumberFormatterMax = new Intl.NumberFormat("en-US", {
  maximumSignificantDigits: 4,
  minimumSignificantDigits: 3,
});
const nonRoundedNumberFormatterMaxDouble = new Intl.NumberFormat("en-US", {
  maximumSignificantDigits: 2,
  minimumSignificantDigits: 2,
});

const formatNumber = (number: number, roundUpNumber = false): string => {
  const numberFormatter = roundUpNumber
    ? roundedNumberFormatter
    : number < 1
      ? nonRoundedNumberFormatterMaxDouble
      : nonRoundedNumberFormatterMax;
  const formattedNumber = numberFormatter.format(
    roundUpNumber ? Math.ceil(number) : Number(number.toFixed(4).slice(0, -2))
  );

  if (roundUpNumber) return formattedNumber;

  const [integer, decimal] = formattedNumber.split(".");

  if (integer.length === 3) return integer;
  if (integer.length === 2 && decimal.length === 2) {
    return `${integer}.${decimal[0]}`;
  }

  return formattedNumber;
};

export const getFormattedSize = (size = 0, asKB = false): string => {
  if (asKB) {
    if (size === 0) return "0 KB";
    if (size <= bytesInKB) return "1 KB";

    return `${formatNumber(size / bytesInKB, true)} KB`;
  }

  if (size === 1) return "1 byte";
  if (size < bytesInKB) return `${size} bytes`;
  if (size < bytesInMB) return `${formatNumber(size / bytesInKB)} KB`;
  if (size < bytesInGB) {
    return `${formatNumber(size / bytesInKB / bytesInKB)} MB`;
  }
  if (size < bytesInTB) {
    return `${formatNumber(size / bytesInKB / bytesInKB / bytesInKB)} GB`;
  }

  return `${size} bytes`;
};

const FORBIDDEN_CHARACTERS = new Set(["<", ">", ":", '"', "|", "?", "*", "\\"]);
const RESERVED_NAMES = new Set([
  "AUX",
  "CON",
  "CONIN$",
  "CONOUT$",
  "NUL",
  "PRN",
  ...[1, 2, 3, 4, 5, 6, 7, 8, 9, "¹", "²", "³"].flatMap((port) => [
    `COM${port}`,
    `LPT${port}`,
  ]),
]);
const REPLACEMENT = "_";
const MAX_NAME_BYTES = 255;

const utf8Length = (text: string): number =>
  new TextEncoder().encode(text).length;

const isForbidden = (character: string): boolean => {
  const code = character.codePointAt(0) ?? 0;

  return (
    code < 0x20 ||
    code === 0x7f ||
    character === "/" ||
    FORBIDDEN_CHARACTERS.has(character)
  );
};

const asciiUpper = (text: string): string =>
  text.replace(/[a-z]/g, (letter) => letter.toUpperCase());

const isReservedName = (name: string): boolean => {
  const [stem] = name.split(".");

  return RESERVED_NAMES.has(asciiUpper(stem.replace(/ +$/, "")));
};

export const portableName = (name: string): string | undefined => {
  const kept: string[] = [];
  let bytes = 0;

  for (const character of name) {
    const repaired = isForbidden(character) ? REPLACEMENT : character;
    const width = utf8Length(repaired);

    if (bytes + width > MAX_NAME_BYTES) break;

    kept.push(repaired);
    bytes += width;
  }

  const trimmed = kept.join("").replace(/[ .]+$/, "");

  if (!trimmed || trimmed === "." || trimmed === "..") return undefined;

  return isReservedName(trimmed) ? `${REPLACEMENT}${trimmed}` : trimmed;
};

const MAX_ADDRESS_INPUT_LENGTH = 256;
const ADDRESS_PATTERN = /^[\da-f]{64}$/;
const HEX_PREFIX_PATTERN = /^0x/i;
const AUTONOMI_LINK = /^(?:autonomi|ant):\/\/([^/?#]*)\/?$/i;

export const INVALID_ADDRESS_TEXT =
  "An Autonomi address is 64 hexadecimal characters (or an autonomi:// link).";

export const shortAddress = (address: string): string =>
  `${address.slice(0, 8)}…${address.slice(-8)}`;

export const autonomiAddressOf = (text: string): string | undefined => {
  const [, linked] = AUTONOMI_LINK.exec(text.trim()) ?? [];
  const value = linked ?? text;

  if (value.length > MAX_ADDRESS_INPUT_LENGTH) return undefined;

  const hex = value.trim().replace(HEX_PREFIX_PATTERN, "").toLowerCase();

  return ADDRESS_PATTERN.test(hex) ? hex : undefined;
};

const two = (value: number): string => value.toString().padStart(2, "0");

export const formatDuration = (seconds: number): string => {
  const whole = Math.max(0, Math.floor(Number.isFinite(seconds) ? seconds : 0));
  const hours = Math.floor(whole / 3600);
  const minutes = Math.floor((whole % 3600) / 60);
  const rest = whole % 60;

  return hours > 0
    ? `${hours}:${two(minutes)}:${two(rest)}`
    : `${minutes}:${two(rest)}`;
};

export const formatLength = (seconds: number): string => {
  const whole = Math.max(0, Math.round(Number.isFinite(seconds) ? seconds : 0));
  const hours = Math.floor(whole / 3600);
  const minutes = Math.floor((whole % 3600) / 60);
  const rest = whole % 60;

  if (hours >= 3) return `about ${hours} hr`;
  if (hours > 0) return `${hours} hr ${minutes} min`;
  if (minutes > 0) return `${minutes} min ${rest} sec`;

  return `${rest} sec`;
};

export const songCount = (count: number): string =>
  `${count} ${count === 1 ? "song" : "songs"}`;

export const plural = (count: number, noun: string): string =>
  `${count} ${noun}${count === 1 ? "" : "s"}`;

export const afterColon = (text: string): string =>
  text.replace(/^The /, "the ");

export const problemAfterColon = (problem: string): string =>
  problem.replace(/^[A-Z](?=[a-z]*\b)/, (first) => first.toLowerCase());
