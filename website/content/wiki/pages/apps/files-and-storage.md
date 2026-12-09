---
title: Files, folders and storage
description: The pack's own files, the app's settings and data folder, the files the user opens and saves, Open with and drag and drop, and the folders a user grants an app.
---

## The pack's own files

The app loads the files of its pack by relative URLs, as from a web server: the bootstrap points each one at the file. It does so for HTML attributes (`src`, `href`, `srcset`, `poster`, `data`), CSS `url()` and `@import`, inline styles, `fetch`, asynchronous `XMLHttpRequest`, `new Worker`, `new Image`, `new Audio`, `WebAssembly.instantiateStreaming` and markup the app writes itself. A path is relative to the entry page's folder; one that starts with `/` is read from the pack's root. A query string or a `#fragment` does not change which file is read.

```js
const words = await (await fetch("data/words.json")).json();
const sprite = new Image();

sprite.src = "art/sprite.png";
```

A file that is not in the pack fails to load, and the console says `[os] missing pack file: data/word.json (from index.html)`; `os.diagnostics.misses` lists them.

- **Workers:** `new Worker("worker.js")` works, and inside a classic worker, pack paths work too. A module worker (`{ type: "module" }`) loads, but pack paths inside it are not mapped.
- **Frames:** a pack page in an `<iframe>` is written into it, up to three levels deep. Nothing from outside the pack can be framed.
- **`os.files`:** `list()` gives every path of the pack, sorted; `read(path)` an `ArrayBuffer`; `text(path)` its text; `url(path)` a URL the frame can load, or `undefined` when there is no such file. `os.request("pack.read", { path })` gives the bytes from the OS.

## Settings

With the `storage` permission, `localStorage` keeps the app's settings on this computer, its own and no other app's. It answers at once, from a copy in the frame, and every change goes to the OS right after it is made; the last ones go on `closing`.

```js
const settings = JSON.parse(localStorage.getItem("settings") ?? "{}");

localStorage.setItem("settings", JSON.stringify({ ...settings, theme: "dark" }));
```

- `os.storage.get(key)`, `set(key, value)`, `remove(key)` and `keys()` do the same, as promises.
- Without `storage`, `localStorage` still works while the window is open, and nothing is kept.
- `sessionStorage` lives in the window's memory, up to 10 MB, and is gone when it closes.
- `navigator.storage.estimate()` gives `{ quota, usage }`: the app's limit, and what its settings and data folder hold.
- IndexedDB and cookies are not available to an app.

### The limit

An app has one limit for its settings and its data folder together: the limit the user sets in the App Store (from 10 MB to 1 GB), else the `quota` the manifest's `storage` permission names, else 50 MB. Settings count two bytes for each character of every key and value, and one item may hold at most 30 MB.

Past the limit, `localStorage.setItem` throws a `QuotaExceededError` and a request answers `quota` ("the app's storage is full …"). The OS tells the user too: "Storage for *App* is full", with "Change storage limit". A change that adds nothing always goes through. When the user changes the limit, the new one applies at once, and the app hears a `storage-limit` event with it (`{ limit }`, in bytes).

## The app's data folder

With `storage`, an app also has a folder of its own in the OS, `/AppData/<id>`, inside the same limit:

- `fs.create` `{ path, bytes }` writes a file there and answers `{ handle }`, a writable handle. `path` is relative to the folder: plain names joined by `/`, at most 8 of them and 256 characters. It makes the folders on the way, and replaces a file that is there.
- `fs.read`, `fs.stat` and `fs.write` work on that handle (below), and `fs.delete` `{ handle }` deletes the file, for files in the data folder only.

```js
const bytes = new TextEncoder().encode(JSON.stringify(backup)).buffer;
const { handle } = await os.request("fs.create", { path: "backups/notes.json", bytes }, [bytes]);
```

> [!IMPORTANT]
> No request lists the data folder or opens a file in it by its path, and a handle lasts only as long as the window. Keep what the app must find again at its next launch in `localStorage`, or in a folder the user grants it. One `fs.create` may carry up to 1 GiB, as `fs.write` may, the bytes sent as one transferred `ArrayBuffer`; the app's storage limit still applies, and a file past it is refused with `quota`. An older OS takes at most 32 MB in one `fs.create` and stops the app for more: to work with both, create the file empty, then `fs.write` the bytes.

At most 10,000 files and folders fit in the data folder. Uninstalling the app deletes the folder, and so does Clear app data in the App Store.

The user's OS snapshot, which their wallet encrypts, keeps an app from another publisher than the OS with its settings and the small files of its data folder: up to 1 MB in all, none over 256 KB. Restoring the snapshot in another browser installs the app again and puts them back. Keep what the user would miss there, small; a larger file stays in this browser alone.

## Files the user opens and saves

With the `files` permission, an app reaches the files the user chooses in the OS's own dialogs. Both pickers need a [user gesture](/developers/apps/os-api/#user-gestures), and an app may have one open at a time.

### Open

`os.request("pick.open", { types, multiple })` shows "*App* wants to open a file", starting in Documents.

- `types`: extensions such as `[".txt", ".md"]` (up to 64), offered as the dialog's filter. The dialog also offers "All files", so check what you are given.
- `multiple: true` lets the user choose several files (the first 32 are kept), and the answer is then a list.
- The answer is `{ name, bytes, handle }` (and `inFolder: { folder, path }` when the file lies in a folder the app holds), or `null` when the user cancels.
- A file over 1 GiB answers `quota`; an OS file the app may not see answers `denied`.

### Save

`os.request("pick.save", { name, bytes, handle }, [bytes])`:

- without `handle`, it shows "*App* wants to save a file", with `name` filled in, and answers `{ handle, name }` (the user may have chosen another name) or `null`;
- with a handle the window holds, it saves there, a file the user opened with the app (from opening, a launch or a drop) too, without a question: the `files` permission is the user's consent, as a granted folder is. Older releases of the OS asked "Replace *name*?" the first time, and answered `null` when the user said no.

### By handle

| Method | Parameters | Answer |
| --- | --- | --- |
| `fs.read` | `{ handle }` | The file's bytes, an `ArrayBuffer` (up to 1 GiB). |
| `fs.stat` | `{ handle }` | `{ name, size, modified }`, `modified` in milliseconds since 1970. |
| `fs.write` | `{ handle, bytes }` | `{ ok: true }`, a file the user opened with the app included, without a question. Older releases asked "Replace *name*?" first, and answered `denied` when the user kept the file. |

A handle is 32 hexadecimal characters, belongs to the window, and stops working when the window closes; an unknown one answers `not-found` ("that file handle is not known"). A window keeps at most 4,096 handles, dropping its oldest.

## Open with, and drag and drop

- With `files.types`, the OS offers the app in Open with for those extensions, and for an extension no other app opens it becomes the app that opens it. The file the window was opened with arrives in the `launch` event as `{ name, bytes, handle }`, with a read-only handle; a singleton app's window that is open already gets `open-file` instead.
- Files dropped on the window arrive in the `drop` event: up to 16, each at most 64 MB, each with a read-only handle. A file dropped from the computer is saved to the OS's Desktop first, and the handle names that copy.
- Receiving them needs no permission; saving back through their handles needs `files`. See [Windows and events](/developers/apps/windows-and-events/#launch).

## Folders

With `files.folder`, the user can give the app a folder, which it then reads and writes with no question, at this launch and the next ones, until the user forgets it in the App Store (its Change… and Forget buttons). An app may hold four folders.

```js
pickButton.addEventListener("click", async () => {
  const folder = await os.folders.pick({ reason: "Keeps your notes as text files." });

  if (!folder) return;
  for (const entry of await folder.list()) console.log(entry.kind, entry.name, entry.size);
});
```

- `os.folders.pick({ reason, suggested })`, after a user gesture, shows the OS's folder picker, titled "*App* wants a folder", with "*App* says: *reason*" (one line, at most 200 characters). `suggested` is where it starts, a folder inside `/Users/Public` (otherwise the manifest's `suggested`). It answers a folder, or `null` when the user cancels. Only folders inside `/Users/Public` can be given, never the OS's own.
- `os.folders.granted()` gives the folders granted already; so does `os.grants.folders`, at launch.

A folder object has `folder` (its path, to show) and `handle`, and these methods, each with a `path` inside the folder (plain names joined by `/`, at most 1,024 characters and 32 names, never `..`):

| Method | Answer |
| --- | --- |
| `list(path?)` | Its entries, or those of a folder in it: `{ kind: "file" \| "folder", name, size, mtimeMs }`, by name, at most 10,000. Hidden files and the OS's own are left out. |
| `read(path)` | `{ bytes, size, mtimeMs }`, up to 1 GiB. |
| `stat(path?)` | One entry; without a path, the folder itself. |
| `write(path, bytes, { overwrite })` | `{ written }`. The folder it goes in must exist. With `overwrite: false`, an existing file stays as it is (`written: false`). Up to 1 GiB, and not counted in the app's storage. |
| `create(path)` | `{ created }`: makes the folder and those above it; `false` when it was there. |
| `delete(path)` | `{ deleted: true }`: a file, or an empty folder. |
| `fileHandle(path)` | `{ handle, name }`: a writable handle for `fs.read`, `fs.write` (no question) and `autonomi.upload`. |

The OS checks every path against the folder and the grant at every call. A folder the user has forgotten answers `denied` ("that folder is no longer given to the app …"), and a path outside it `denied` too.

## Limits at a glance

| What | Limit |
| --- | --- |
| Settings and data folder together | 50 MB by default; the manifest's `quota` up to 1 GB; the user's choice from 10 MB to 1 GB |
| One settings item | 30 MB |
| `sessionStorage` | 10 MB, in memory |
| A file read or written through the OS | 1 GiB (1,073,741,824 bytes) |
| A file dropped on the window | 64 MB, 16 files |
| Files chosen at once in `pick.open` | 32 |
| Folders an app holds | 4 |
| Entries `list` gives | 10,000 |
