---
title: "Example: Notes"
description: A complete app that keeps notes as you type, opens and saves text files, publishes a note to the Autonomi network and opens one by its address. Every file, and what each part shows.
---

## What it shows

| Feature | How | Permission |
| --- | --- | --- |
| Notes kept as you type | `localStorage`, `os.window.setUnsaved`, the `closing` event | `storage` |
| Open… a text file | `os.request("pick.open")` | `files` |
| Save to file…, and save back to the same file | `os.request("pick.save")`, with the file's handle | `files` |
| Open with, for `.txt` and `.md` files | the `launch` and `open-file` events (a singleton window) | `files.types` |
| Files dropped on the window | the `drop` event | none |
| Publish… a note, paid by the user | `os.autonomi.upload`, its progress, a `requestId`, `os.autonomi.ack` | `autonomi.upload` |
| Uploads that ended while the app was closed | the `launch` event's `uploads` | `autonomi.upload` |
| Open a note from an Autonomi address | `os.autonomi.download` with `maxBytes` and an `AbortController` | `autonomi.read` |
| Copy a published note's address | `navigator.clipboard.writeText` | `clipboard.write` |
| Open a published note in the Autonomi Browser | `os.request("shell.open")` with `autonomi://` | `links` |
| Say which permissions are off | `os.grants` | none |

## Try it

The files are in the skill's zip, with the pack tool:

```sh Build the example
curl -fsSLO {{site}}/developers/skill/autonomi-os-apps.zip
unzip autonomi-os-apps.zip
node autonomi-os-apps/scripts/pack.mjs build autonomi-os-apps/assets/notes-pack --key ~/my-pack-key.json
```

Install `example.notes-1.0.0.zip` with the App Store's **Choose a pack file…** (see the [Quick start](/developers/apps/quick-start/) for the key). Everything works without paying, except Publish…: it makes the OS show a real price, and Pay makes a real payment, for a note that is then public for good.

## manifest.json

```json notes-pack/manifest.json
{{file:assets/notes-pack/manifest.json}}
```

Each permission has the reason the install screen shows. `singleton` keeps one window, so a second text file opened with Notes arrives as `open-file` in the window that is open.

## index.html

```html notes-pack/index.html
{{file:assets/notes-pack/index.html}}
```

The address input has the placeholder "Autonomi Address", as every address input in the OS has. The form is handled by the script: an app cannot submit a form anywhere.

## app.js

```js notes-pack/app.js
{{file:assets/notes-pack/app.js}}
```

### Starting

The script runs in an `async` function, checks for `window.os`, and waits for `os.ready` for the permissions the user gave and the app's name. It lists the permissions that are off (`missing`), so that the user knows why a button only answers with advice.

### Keeping notes

Notes live in `localStorage` as one JSON list. Each keystroke calls `saveSoon`, which tells the OS there is unsaved work (`os.window.setUnsaved(true, title)`) and saves 600 milliseconds later; `saveNow` writes and clears it. `closing` saves at once, since the window gives a quarter of a second. Without `storage`, everything still works until the window closes.

### Files

Open… asks the OS's dialog for a `.txt` or `.md` file in the click handler itself, as pickers need a user gesture; `null` means the user canceled. `openFile` keeps the file's handle for the window, so that Save to file… saves back to it (the OS asks "Replace …?" the first time, since a handle from opening is read-only) instead of asking where to save. `launch`, `open-file` and `drop` hand over files the same way.

### Publishing

Publish… sends the note as `bytes`, with a `requestId` made of the note's id and the time, and turns each phase into words. The OS shows the price in its own window; the app learns only the result. `cancelled` means nothing was paid, and `retained` that it was paid for and waits in the OS's Uploads window. After a success, the app records the address and acknowledges the upload (`os.autonomi.ack`), so that it does not come back at the next launch.

### Uploads that ended while the app was closed

If the window closed during an upload, the OS keeps how it ended. `launch` brings those outcomes as `uploads`; `settle` finds each one's note by its `requestId`, records the address, and acknowledges every outcome but a `retained` one, which comes back as uploaded once the user resumes it.

### Opening a note by address

The form strips an `autonomi://` or `ant://` prefix, checks for 64 hexadecimal characters, and downloads the note with `maxBytes` set to 1 MB, so that a large file is refused before it is downloaded (`too-large`). Cancel aborts the download through its `AbortController`.

### Errors

Every failure shows the OS's message, which is written for people, except a refusal for a switched-off permission, whose message is meant for developers: `problem` then names the switch to turn on in the App Store.

## style.css

```css notes-pack/style.css
{{file:assets/notes-pack/style.css}}
```

The page has a background of its own and a layout that stacks below 560 pixels, since the window can be any size.
