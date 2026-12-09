/**
 * @jest-environment node
 */
import {
  BUSY_TEXT,
  DOWNLOAD_CANCELLED_TEXT,
  downloadFailureText,
  fileWords,
  nameOfType,
  NOT_DATABASE_TEXT,
  notDatabaseText,
  overBoundText,
  refusedByType,
  tooLargeText,
} from "apps/dbviewer/download";


const withCode = (
  code: string,
  message = `The request was refused (${code})`
): Error => Object.assign(new Error(message), { code });

describe("what the OS's head tells of a file", () => {
  it("refuses videos, sound, pictures, fonts, PDF, HTML and Markdown by their type, before any download", () => {
    expect(
      [
        "video/mp4",
        "audio/mpeg",
        "image/png",
        "font/woff2",
        "application/pdf",
        "text/html; charset=utf-8",
        "text/markdown",
      ].map((type) => refusedByType(type) !== undefined)
    ).toStrictEqual([true, true, true, true, true, true, true]);
    expect(
      [
        "text/csv",
        "application/json",
        "application/octet-stream",
        "application/zip",
        "text/plain",
        "",
      ].map(refusedByType)
    ).toStrictEqual([
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
    ]);
  });

  it("names what a file is, in words, where the type says", () => {
    expect(notDatabaseText("application/pdf")).toBe(
      "The file at that address is a PDF document, not a database file DBViewer reads."
    );
    expect(notDatabaseText("application/octet-stream")).toBe(NOT_DATABASE_TEXT);
    expect(fileWords("video/mp4")).toBe("an MP4 video");
    expect(fileWords("text/markdown")).toBe("a Markdown document");
  });

  it("lends the kind-sniffing a name from the type", () => {
    expect(nameOfType("text/csv")).toBe("file.csv");
    expect(
      nameOfType(
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
      )
    ).toBe("file.xlsx");
    expect(nameOfType("application/json; charset=utf-8")).toBe("file.json");
    expect(nameOfType("application/octet-stream")).toBe("file");
  });

  it("says a size over the bound in the bound's own units, never as less than it", () => {
    expect(tooLargeText(1_000_000_001)).toBe(
      "The file is 1,000,000,001 bytes, more than DBViewer opens (1 GB): open it in the Autonomi Browser, which saves files of any size."
    );
    expect(tooLargeText(1_200_000_000)).toBe(
      "The file is 1.2 GB, more than DBViewer opens (1 GB): open it in the Autonomi Browser, which saves files of any size."
    );
    expect(tooLargeText()).toBe(
      "The file is larger than 1 GB, more than DBViewer opens (1 GB): open it in the Autonomi Browser, which saves files of any size."
    );
    expect(overBoundText(300 * 1024 ** 2)).toBe("300 MB");
  });

  it("ends a failed download with the sentence to show", () => {
    const aborted = new AbortController();

    aborted.abort();

    expect(downloadFailureText(withCode("cancelled"))).toBe(
      DOWNLOAD_CANCELLED_TEXT
    );
    expect(downloadFailureText(new Error("anything"), aborted.signal)).toBe(
      DOWNLOAD_CANCELLED_TEXT
    );
    expect(
      downloadFailureText(
        Object.assign(withCode("too-large"), { size: 300 * 1024 ** 2 })
      )
    ).toBe(tooLargeText(300 * 1024 ** 2));
    expect(downloadFailureText(withCode("busy"))).toBe(BUSY_TEXT);
    expect(
      downloadFailureText(new Error("Not found on the Autonomi network"))
    ).toBe("Not found on the Autonomi network.");
  });
});
