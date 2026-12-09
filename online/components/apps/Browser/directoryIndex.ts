import { basename } from "path";
import { indexLinkScript } from "components/apps/Browser/functions";
import extensions from "components/system/Files/FileEntry/extensions";
import { withBasePath } from "utils/basePath";
import { ROOT_NAME } from "utils/constants";
import { getExtension, getTZOffsetISOString } from "utils/functions";

export type DirectoryEntries = {
  alt?: string;
  description?: string;
  href: string;
  icon?: string;
  modified?: number;
  size?: number;
};

const DIRECTORY_INDEX_ICON_PATH = withBasePath(
  "/Program Files/Browser/directory/icons"
);

const iconExtMap = {
  ".7z": "compressed",
  ".gz": "compressed",
  ".ini": "text",
  ".js": "text",
  ".json": "text",
  ".pk3": "compressed",
  ".rar": "compressed",
  ".sh": "script",
  ".tar": "tar",
  ".tgz": "compressed",
  ".txt": "text",
  ".url": "link",
  ".wsz": "compressed",
};

const extensionIconToIndexIcon: Record<string, string> = {
  audio: "sound2",
  compressed: "compressed",
  emulator: "portal",
  executable: "binary",
  font: "a",
  "FutureSplash File": "portal",
  "HTML Document": "layout",
  image: "diskimg",
  jsdos: "compressed",
  marked: "layout",
  "Media Playlist File": "movie",
  pdf: "layout",
  "Picture File": "image2",
  python: "p",
  "Shockwave Flash File": "portal",
  tinymce: "layout",
  wapm: "binary",
};

const iconMap: Record<string, string> = {
  ...Object.fromEntries(
    Object.entries(extensions).map(([ext, { icon = "", type = "" }]) => [
      ext,
      extensionIconToIndexIcon[icon || type] || "generic",
    ])
  ),
  ...iconExtMap,
};

const altIconMap: Record<string, string> = {
  back: "PARENTDIR",
  folder: "DIR",
  image2: "IMG",
  movie: "VID",
  text: "TXT",
};

const formatSize = (size?: number): string => {
  if (size === undefined) return " - ";

  const units = ["", "K", "M", "G", "T"];

  let power = Math.floor((size ? Math.log(size) : 0) / Math.log(1024));
  power = Math.min(power, units.length - 1);
  let newSize = size / 1024 ** power;
  newSize =
    newSize >= 100 ? Math.round(newSize) : Math.round(newSize * 10) / 10;
  let newNumber = newSize.toString();

  if (newNumber.length > 3) {
    newNumber = Math.round(newSize).toString();
  }

  const addTrailingZero = newSize !== 0 && newSize < 10 && newSize % 1 === 0;

  return newNumber + (addTrailingZero ? ".0" : "") + units[power];
};

const formatDate = (timestamp?: number): string =>
  timestamp
    ? getTZOffsetISOString(timestamp)
        .replace("T", " ")
        .split(".")[0]
        .slice(0, -3)
    : "";

export type IndexLink =
  { kind: "file" | "folder"; path: string } | { kind: "sort"; search: string };

export type DirectoryIndex = {
  html: string;
  links: Map<string, IndexLink>;
};

const escapeHtml = (text: string): string =>
  text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

export const createDirectoryIndex = (
  url: string,
  origin: string,
  { C, O }: Record<string, string>,
  data: DirectoryEntries[],
  targetOrigin: string
): DirectoryIndex => {
  const links = new Map<string, IndexLink>();
  const sortLink = (column: string, ascending: boolean): string => {
    const search = `?C=${column};O=${ascending ? "A" : "D"}`;

    links.set(`${origin}${search}`, { kind: "sort", search });

    return escapeHtml(`${origin}${search}`);
  };
  const entryLink = (path: string, kind: "file" | "folder"): string => {
    links.set(`${origin}${path}`, { kind, path });

    return escapeHtml(`${origin}${path}`);
  };
  const html = `
  <!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0 Transitional//EN" "http://www.w3.org/TR/xhtml1/DTD/xhtml1-transitional.dtd">
  <html xmlns="http://www.w3.org/1999/xhtml">
    <head>
      <title>Index of ${escapeHtml(url)}</title>
      <style>
        a:visited { color: #00e; }
        img { display: block; }
      </style>
    </head>
    <body>
      <h1>Index of ${escapeHtml(url)}</h1>
      <table>
        <tr>
          <th valign="top"><img decoding="async" src="${DIRECTORY_INDEX_ICON_PATH}/blank.gif" alt="[ICO]" /></th>
          <th><a href="${sortLink("N", Boolean(C) && !(C === "N" && O === "A"))}">Name</a></th><th><a href="${sortLink("M", !(C === "M" && O === "A"))}">Last modified</a></th>
          <th><a href="${sortLink("S", !(C === "S" && O === "A"))}">Size</a></th><th><a href="${sortLink("D", !(C === "D" && O === "A"))}">Description</a></th>
        </tr>
        <tr>
          <th colspan="5"><hr /></th>
        </tr>
        ${data
          .map(({ alt, description, href, icon, modified, size }) => {
            const entryIcon = icon || iconMap[getExtension(href)] || "generic";
            const isBack = entryIcon === "back";
            const linkType =
              isBack || entryIcon === "folder" ? "folder" : "file";
            const name = isBack
              ? "Parent Directory"
              : href === "/"
                ? ROOT_NAME
                : basename(href);
            const link = entryLink(href, linkType);

            return `
              <tr>
                <td valign="top">
                  <a href="${link}" type=${linkType}>
                    <img decoding="async" src="${DIRECTORY_INDEX_ICON_PATH}/${entryIcon}.gif" alt="[${escapeHtml(altIconMap[entryIcon] || alt || "   ")}]">
                  </a>
                </td>
                <td>
                  <a href="${link}" type=${linkType}>${escapeHtml(name)}${entryIcon === "folder" ? "/" : ""}</a>
                </td>
                <td align="right">${formatDate(modified)}</td>
                <td align="right">${formatSize(size)}</td>
                <td>${description ? escapeHtml(description) : "&nbsp;"}</td>
              </tr>`;
          })
          .join("")}
          <tr><th colspan="5"><hr /></th></tr>
      </table>
      ${indexLinkScript(targetOrigin)}
    </body>
  </html>
`;

  return { html, links };
};
