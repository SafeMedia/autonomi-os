export const BASE_PATH = process.env.BASE_PATH ?? "";

export const withBasePath = (url: string): string =>
  BASE_PATH &&
  url.startsWith("/") &&
  !url.startsWith("//") &&
  !url.startsWith(`${BASE_PATH}/`)
    ? `${BASE_PATH}${url}`
    : url;

export const srcSetWithBasePath = (srcSet: string): string =>
  BASE_PATH ? srcSet.split(", ").map(withBasePath).join(", ") : srcSet;

export const stripBasePath = (url: string): string =>
  BASE_PATH && url.startsWith(`${BASE_PATH}/`)
    ? url.slice(BASE_PATH.length)
    : url;
