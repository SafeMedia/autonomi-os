---
title: Essentials
description: The rules of an Autonomi OS app on one page, for people and AI agents alike: what to build, how to sign and test it, what the sandbox refuses, and how to call the OS.
---

## What you are building

An Autonomi OS app is a **pack**: a zip with `manifest.json` at its root, an HTML entry page and every file the page loads, signed with an Ed25519 key (the signature is `signature.json`, written by the pack tool). The OS runs it in a sandboxed iframe with an opaque origin. The app is an ordinary web page that reaches the OS only through `window.os`, which the OS defines before the page's scripts run. See [How an app runs](/developers/apps/).

## Workflow

1. **Start from a template.** [The hello pack](/developers/skill/assets/hello-pack/manifest.json) (`assets/hello-pack/`) for a small app, [the notes pack](/developers/skill/assets/notes-pack/manifest.json) (`assets/notes-pack/`) for one that opens and saves files and uses the Autonomi network. Give the app an `id` of its own, such as `com.example.notes`: it is its identity for good.
2. **Write `manifest.json`**: `sdk` 1, `id`, `name`, `version`, `publisher`, `entry`, `icon`, `permissions` (each with a `reason` the install screen shows) and `window.defaultSize`. Ask only for what the code uses. See [The manifest](/developers/apps/manifest/) and [Permissions](/developers/apps/permissions/).
3. **Write the app** in plain HTML, CSS and JavaScript, or bundle it into plain scripts (rules below). Check that `window.os` exists, `await os.ready`, and use the `os` helpers or `os.request(method, params, transfer)`. See [The os object](/developers/apps/os-api/).
4. **Build it** with [pack.mjs](/developers/skill/scripts/pack.mjs) (Node.js 18 or later): `node pack.mjs keygen <key-file>` once, with the key file outside the app's folder; then `node pack.mjs build <folder> --key <key-file>`, which checks the manifest and files as the OS does and writes `<id>-<version>.zip`. `node pack.mjs verify <zip>` checks any pack. See [Packaging, signing and testing](/developers/apps/packaging/).
5. **Test it** in Autonomi OS (`https://safemedia.com/autonomi-os/` or the local version): App Store, then under Dev, **Choose a pack file…**, the install screen, **Accept**, **Open**. Choosing a rebuilt zip again reinstalls it and keeps its data. Read the browser console: the OS's messages start with `[os]`, and `os.diagnostics` lists missing files and blocked loads.
6. **Publish it**, which costs money and so is the user's to do: upload the zip as a **public** file (the OS's Add files to Autonomi, or `ant file upload <zip> --public`), then share its 64-character address, which people paste into the App Store's "Install from an Autonomi address", or list it in an app catalog. An update is a higher dotted version (1.0.1), signed with the same key. See [Publishing and updates](/developers/apps/publishing/).

An agent that builds an app for someone makes the signing key on that person's computer and never shows the key's contents; it does not upload or pay; the person does both in the OS, which shows the price first.

## Rules the sandbox enforces

- **Everything the app loads is in the pack.** Relative URLs work in HTML attributes, CSS `url()` and `@import`, `fetch`, asynchronous `XMLHttpRequest`, classic `new Worker`, `Image`, `Audio` and `WebAssembly.instantiateStreaming`. A server on the internet is reachable only with `internet.hosts` (or `internet.any`), over HTTPS or WSS, and never while the user's Connections setting is "Autonomi network only" or "None": say so instead of hanging.
- **No relative imports between ES modules.** Each pack file is loaded from a `blob:` URL, against which `import "./other.js"` cannot resolve. One module file with no imports works; anything more must be bundled into one file, for example `esbuild src/main.js --bundle --format=iife --outfile=app.js`. Module workers have the same limit.
- **Not available:** synchronous `XMLHttpRequest` for pack files, IndexedDB (it fails: use `localStorage`, `os.storage` or files in the app's data folder), cookies, service workers, popups, navigating the page, form submissions, `<base>`, notifications, camera, microphone, location, and reading the clipboard.
- **Declare** `"eval": true` for `eval` or `new Function`, and `"wasm": true` for WebAssembly, or the policy blocks them.
- **A user gesture** must start these calls, inside a click or key handler and not after a long wait: file and folder pickers, opening a link, writing the clipboard, full screen, and handing a catalog to the Catalog Crafter. Without one the OS answers `denied` ("… needs a recent user gesture").
- **Messages hold plain data** (no `Date`, `Map`, `Set`, `Error`, class instances or functions), at most 32 MB each, except one `ArrayBuffer` sent under `bytes` and transferred, up to 1 GiB (1 GB for uploads, which newer releases also take as a `File` under `file`). More than 1,000 messages at once, or 200 a second, stops the app: the `os` helpers pace themselves. Breaking these rules stops the app ("*App* was stopped: …") instead of failing one request.
- **Closing is quick.** The `closing` event leaves about a quarter of a second, so save as the user works. `os.window.setUnsaved(true, what)` makes the OS ask before the window closes.

## Calling the OS

| To | Call | Permission |
| --- | --- | --- |
| Learn who you are and what is allowed | `await os.ready`, `os.grants` | none |
| Keep settings | `localStorage`, `os.storage.get/set/remove/keys` | `storage` |
| Open and save the user's files | `os.request("pick.open", …)`, `os.request("pick.save", …)`, `fs.read`/`fs.write` by handle | `files` |
| Be offered in Open with | the `launch` and `open-file` events | `files.types` |
| Read and write a folder the user picks | `os.folders.pick()`, then the folder's `list`, `read`, `write` | `files.folder` |
| Read a file of the Autonomi network | `os.autonomi.head`, `os.autonomi.download` | `autonomi.read` |
| Have the OS download files and save them, its own download | `os.autonomi.downloadFiles(files, { to })` | `autonomi.read`, and `downloads` or `files.folder` |
| Upload, paid by the user in the OS's dialog | `os.autonomi.upload` | `autonomi.upload` |
| Upload several files for one payment | `os.autonomi.uploadFiles(files)` | `autonomi.upload` |
| Keep a document at a lasting address | `os.autonomi.pointer.create/update/resolve` | `autonomi.upload`, `autonomi.read` |
| Play a video or a song from the network | `os.media.open(address)` | `autonomi.read` |
| Open a web link or an Autonomi address | a link click, `window.open`, `os.request("shell.open", { url })` | `links` |
| Put text on the clipboard | `navigator.clipboard.writeText` | `clipboard.write` |
| Save a download | `<a download>`, `os.request("download.save", …)` | `downloads` |
| Ask a question in the OS's window | `os.request("dialog.confirm", { message })` | `dialogs` |
| Show a notice in the desktop's corner | `os.notices.show(text, { action })`, `new Notification(title)` | `dialogs` |
| Set the window title | `document.title` | none |
| Ask before closing with unsaved work | `os.window.setUnsaved(true, "notes.txt")` | none |

A refused or failed request rejects with an `Error` whose `code` is one of `bad-request`, `busy`, `cancelled`, `denied`, `failed`, `internal`, `invalid`, `not-found`, `quota`, `rate-limited`, `retained`, `too-large`, `unreachable` or `unsupported`, and whose `message` is a sentence for people. When the user says no, pickers answer `null` and the OS's questions `false`: that is not an error. See [Errors and limits](/developers/apps/os-api/#errors).

```js The start of an app
(async () => {
  const { os } = window;

  if (!os) {
    document.body.textContent = "Open this page as an app in Autonomi OS.";
    return;
  }

  const { appId, grants } = await os.ready;

  os.on("launch", ({ file, uploads }) => {
    if (file) showFile(file.name, file.bytes, file.handle);
    if (uploads) recordUploads(uploads);
  });
})();
```

`showFile` and `recordUploads` stand for the app's own code. The OS holds `launch`, `open-file` and `drop` until the app listens for them, so a handler added after `await os.ready` still gets them.

## The Autonomi network in brief

- An address is 64 hex characters. `os.autonomi` takes the bare address: strip an `autonomi://` or `ant://` prefix from what people paste, and give every address input the placeholder "Autonomi Address".
- Reading is free: `os.autonomi.head(address)` gives the size and type, `os.autonomi.download(address, { maxBytes, onProgress, signal })` the whole file, up to 1 GB.
- An upload is public and permanent. `os.autonomi.upload({ bytes, name, contentType }, { onProgress, signal, requestId })` makes the OS show the price in its own dialog; the user pays or cancels; the app gets `{ address, size }` or an error (`cancelled` means nothing was paid; `retained` means it was paid and waits to be resumed in the OS's Uploads window). The app never sees the wallet. Newer OS releases also take a `file` (a `File` or `Blob`); an older one answers `bad-request`, and the app sends `bytes` then.
- The OS keeps how each upload ended for seven days: `launch` brings them as `uploads`, and the app calls `os.autonomi.ack(requestId)` once it has recorded one.
- See [The Autonomi network](/developers/apps/autonomi-network/) and [Video and sound](/developers/apps/media/).

## Conventions

- Size the window with `window.defaultSize`, and lay the page out so that it works at any size the user gives the window; give it a background of its own.
- Before an upload, say that the OS will show the price; after it, show the address with a way to copy and open it.
- Show progress and offer Cancel for anything that reads or writes the network, and handle `busy`.
- Show the OS's `message` for failures, except for `denied` caused by a switched-off permission, whose message is meant for developers: say which permission to switch on in the App Store instead.
- Leave out the permissions the OS accepts but does not use yet (`wallpaper`, `openApps`, `background` and the `wallet.*` keys).
- See [Window and UI conventions](/developers/apps/ui-conventions/).

## Before you hand over a pack

- `node pack.mjs build` succeeds, and every note it prints is expected; `node pack.mjs verify` passes on the zip.
- The pack installs with Choose a pack file…, opens, and every feature works, with each permission switched on and off in the App Store.
- An app that uses the internet or the network says what is wrong when Settings › Network › Connections is set to "None".
- The signing key is backed up, outside the app's folder, and not in the zip.
