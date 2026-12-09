---
title: The os object
description: window.os is an app's only way to the OS. Its members and events, os.request and the bridge methods behind it, the errors a request can end with, and the limits that stop an app.
---

## Before the app's scripts run

The OS defines `window.os` before the scripts of the entry page run, and `os.ready` has resolved by then. Outside the OS, in a browser tab, `window.os` is missing: check for it and say what the page is.

```js
const { os } = window;

if (!os) throw new Error("Open this page as an app in Autonomi OS.");

const { appId, grants, name } = await os.ready;
```

The examples on these pages run inside an `async` function, or in a module script.

## Members

| Member | What it is |
| --- | --- |
| `os.ready` | A promise of `{ appId, grants, name }`. |
| `os.appId`, `os.name` | The manifest's `id` and `name`. |
| `os.grants` | The permissions as the window opened: `{ "storage": true, "files": false, … }`, and `folders`, the folders the user granted the app, ready to use. |
| `os.on(type, handler)` | Listens to an event, and returns the function that stops listening. |
| `os.request(method, params, transfer)` | Sends any bridge method: a promise of its result. |
| `os.window` | `setTitle`, `setUnsaved`, `setPeekImage`, `close`, `resize`. [Windows and events](/developers/apps/windows-and-events/) |
| `os.storage` | `get`, `set`, `remove`, `keys`, each a promise. [Files, folders and storage](/developers/apps/files-and-storage/#settings) |
| `os.files` | The pack's own files: `list`, `read`, `text`, `url`. [Files, folders and storage](/developers/apps/files-and-storage/#the-packs-own-files) |
| `os.loader` | `url(path)` and `locateFile(path)`: a URL the frame can load for a pack path (Emscripten apps use `locateFile`). |
| `os.folders` | `pick`, `granted`. [Folders](/developers/apps/files-and-storage/#folders) |
| `os.autonomi` | `head`, `download`, `downloadFiles`, `frame`, `upload`, `uploadFiles`, `outcomes`, `ack`, `pointer`. [The Autonomi network](/developers/apps/autonomi-network/) |
| `os.media` | `open`. [Video and sound](/developers/apps/media/) |
| `os.catalogs` | `defaults`, `hide`, `show`, `onChange`, `edit`. [Default catalogs](/developers/apps/catalogs/) |
| `os.share` | `open`, `link`. [Share links](/developers/apps/links-and-dialogs/#share-links) |
| `os.notices` | `show`, `close`. [Notices](/developers/apps/links-and-dialogs/#notices) |
| `os.diagnostics` | `misses` (pack files the loader looked for and did not find) and `blocked` (what it refused), each `{ kind, detail }`. |

## Events

`os.on(type, handler)` calls `handler(event)` for each event of that type; `event.type` is the type.

| Event | What it carries | When |
| --- | --- | --- |
| `launch` | `file?`, `arguments?`, `link?`, `uploads?` | Once, after the app's page is built: what the window was opened with. |
| `open-file` | `file`, `arguments?` | Another file for a window that is open already (a singleton app). |
| `link` | `link` | A share link names something for a window that is open already (a singleton app). |
| `drop` | `files` | Files dropped on the window. |
| `focus`, `blur` | | The window came to the front, or another one did. |
| `fullscreen` | `on` | The window went full screen, or left it. |
| `closing` | `deadlineMs` | The window is closing. The handler may return a promise. |
| `autonomi.progress` | `requestId`, `phase`, `loaded?`, `total?`, `file?` | How a network request is going (`file`: which file of a request of several). |
| `media.event` | `id`, `name`, `state` | What a video or song the OS plays for the app does. |
| `catalogs.change` | `hidden` | The user hid or showed one of the app's default catalogs. |
| `notice` | `id`, `end` | One of the app's notices went: its button pressed (`action`), closed, `replaced` by the app's next, or its time up (`timeout`). |

The OS keeps `launch`, `open-file`, `drop` and `link` until the app listens for them, so nothing is lost when the app adds its handler late. [Windows and events](/developers/apps/windows-and-events/) has the details.

## os.request

`os.request(method, params, transfer)` sends one request to the OS and returns a promise of its result. `transfer` is an optional list of `ArrayBuffer`s to move to the OS instead of copying (each one is empty in the app afterwards); the `os` helpers transfer their bytes themselves.

```js
const buffer = new TextEncoder().encode("Hello").buffer;
const saved = await os.request("pick.save", { name: "hello.txt", bytes: buffer }, [buffer]);
```

The methods an app may call:

| Area | Methods | Permission | Details |
| --- | --- | --- | --- |
| Window | `window.setTitle`, `window.setUnsaved`, `window.setPeekImage`, `window.close`, `window.resize` | none | [Windows and events](/developers/apps/windows-and-events/) |
| Full screen | `window.setFullscreen` | `fullscreen` | [Windows and events](/developers/apps/windows-and-events/#full-screen) |
| Settings | `storage.get`, `storage.set`, `storage.remove`, `storage.keys`, `storage.estimate` | `storage` | [Settings](/developers/apps/files-and-storage/#settings) |
| The app's data folder | `fs.create`, `fs.delete` | `storage` | [The data folder](/developers/apps/files-and-storage/#the-apps-data-folder) |
| The pack | `pack.read` | none | [The pack's own files](/developers/apps/files-and-storage/#the-packs-own-files) |
| The user's files | `pick.open`, `pick.save`, `fs.read`, `fs.stat`, `fs.write` | `files` | [Files the user opens and saves](/developers/apps/files-and-storage/#files-the-user-opens-and-saves) |
| Folders | `pick.folder`, `folder.granted`, `folder.list`, `folder.read`, `folder.stat`, `folder.write`, `folder.create`, `folder.delete`, `folder.fileHandle` | `files.folder` | [Folders](/developers/apps/files-and-storage/#folders) |
| Reading the network | `autonomi.head`, `autonomi.download`, `autonomi.frame`, `autonomi.pointer.resolve`, `autonomi.antFile` | `autonomi.read` | [The Autonomi network](/developers/apps/autonomi-network/) |
| Downloads the OS runs | `autonomi.downloadFiles` | `autonomi.read`, and `downloads` or `files.folder` for where the files go | [Downloads the OS runs](/developers/apps/autonomi-network/#downloads-the-os-runs) |
| Uploading | `autonomi.upload`, `autonomi.uploadFiles`, `autonomi.outcomes`, `autonomi.ack`, `autonomi.pointer.create`, `autonomi.pointer.update` | `autonomi.upload` | [Uploads](/developers/apps/autonomi-network/#uploads) |
| Stopping a request | `autonomi.cancel` | none | [Progress and canceling](/developers/apps/autonomi-network/#progress-and-canceling) |
| Media | `media.open`, `media.place`, `media.play`, `media.pause`, `media.seek`, `media.set`, `media.state`, `media.frame`, `media.close` | `autonomi.read` | [Video and sound](/developers/apps/media/) |
| Media full screen | `media.fullscreen` | `fullscreen` | [Video and sound](/developers/apps/media/) |
| Links | `shell.open` | `links` | [Links](/developers/apps/links-and-dialogs/#links) |
| Share links | `share.link`, `share.open` | none | [Share links](/developers/apps/links-and-dialogs/#share-links) |
| Clipboard | `clipboard.write` | `clipboard.write` | [Clipboard](/developers/apps/links-and-dialogs/#clipboard) |
| Downloads | `download.save` | `downloads` | [Downloads](/developers/apps/links-and-dialogs/#downloads) |
| Dialogs | `dialog.alert`, `dialog.confirm`, `dialog.prompt` | `dialogs` | [Dialogs](/developers/apps/links-and-dialogs/#dialogs) |
| Notices | `notice.show`, `notice.close` | `dialogs` | [Notices](/developers/apps/links-and-dialogs/#notices) |
| Catalogs | `catalogs.defaults`, `catalogs.hide`, `catalogs.show`, `catalogs.edit` | none (`edit`: the handle's) | [Default catalogs](/developers/apps/catalogs/) |

A method the OS does not know, or does not offer, answers `unsupported` ("… is not available"). `hello` is the bootstrap's own: an app never sends it.

## Errors

A refused or failed request rejects with an `Error`:

- `error.code`: what happened, from the list below;
- `error.message`: a sentence for people, such as "Not found on the Autonomi network.", that the app can show;
- `error.size`: for `too-large`, the file's size in bytes.

| Code | Meaning |
| --- | --- |
| `bad-request` | The parameters are not what the method takes; the message says which. |
| `busy` | As many requests of this kind run for the app as it may have (network reads, uploads, downloads the OS runs, files playing, dialogs waiting). |
| `cancelled` | The request was cancelled: by the app's `AbortSignal`, or by the user, before anything was paid. |
| `denied` | Not allowed: the permission is missing or switched off, the call came without a recent user gesture, Connections are off, or the path or file is not one an app may use. |
| `failed` | The network or the OS could not do it; the message says why (the wallet refused the payment, the file is not a video). |
| `internal` | Something went wrong inside the OS ("the request failed"). |
| `invalid` | Not an Autonomi address: 64 characters, each 0-9 or a-f. |
| `not-found` | No such file, handle, pointer or catalog. |
| `quota` | Over a limit: the app's storage is full, a file is over 1 GB, the app has four folders already. |
| `rate-limited` | Too many of a kind in a while: more than 10 notices in a minute. |
| `retained` | An upload was paid for but did not finish: it waits in the OS's Uploads window, where the user can resume it. |
| `too-large` | The file is over the method's cap; `error.size` says how large it is. |
| `unreachable` | The Autonomi network could not be reached, took too long, or the nodes that hold the file were busy. |
| `unsupported` | The OS cannot do it here: an unknown method, or a page of the OS that cannot stream. |

When the user cancels a picker or answers no to one of the OS's questions, the request does not fail: pickers answer `null`, questions `false`.

A refusal for a missing permission carries a message for developers (`autonomi.upload needs the "autonomi.upload" permission`). Show your own words for it, naming the switch to turn on in the App Store.

## Limits

The OS stops an app that breaks these, rather than answering it: the window then says "*App* was stopped: *reason*."

| Limit | Value | Reason shown |
| --- | --- | --- |
| Size of one message | 32 MB. One `ArrayBuffer` under `bytes` may be larger: up to 1 GiB for `pick.save`, `fs.create` (32 MB on an older OS), `fs.write`, `folder.write` and `download.save`, and 1 GB for `autonomi.upload`, `autonomi.pointer.create` and `autonomi.pointer.update` (newer releases also take a `File` or `Blob` under `file` for `autonomi.upload`), while the app has the method's permission, and one such message per method at a time. The files of `autonomi.uploadFiles` may each be as large, their `ArrayBuffer`s 1 GB together. | message too large |
| What a message may hold | Plain data: `null`, booleans, numbers, text, arrays, plain objects, `ArrayBuffer`s and their views, `Blob`s. Not a `Date`, `Map`, `Set`, `RegExp`, `Error`, a class instance, a function, a `bigint` or a symbol. | unsupported value in message |
| Rate | 1,000 messages at once, then 200 a second. The bootstrap paces what the app sends below this, so the `os` helpers and `os.request` wait instead of failing. | rate-limited: too many messages |
| Requests waiting | 2,048 | too many pending requests |

Large files deserve care beyond the limits: the app holds a file it is handed whole, and so does the OS's page while it reads or writes it, so a file near 1 GB may not fit in a browser tab.

The OS answers an app's requests one at a time, in order, except the file and folder pickers, the app's dialogs, the network requests (downloads the OS runs among them) and `media.play` (answered once the sound starts), which run beside the others.

## User gestures

These requests need a recent click or key press in the app: `pick.open`, `pick.save`, `pick.folder`, `shell.open`, `share.open`, `clipboard.write`, `window.setFullscreen` (going full screen), `catalogs.edit` and `media.fullscreen`. The OS accepts one when the app's window is in front, the focus is in the app, and the browser counts the page as recently activated; it waits up to 300 milliseconds for that. Otherwise it answers `denied` ("… needs a recent user gesture").

Make the call in the click handler itself:

```js
openButton.addEventListener("click", async () => {
  const picked = await os.request("pick.open", { types: [".txt", ".md"] });

  if (picked) showText(picked.name, new TextDecoder().decode(picked.bytes));
});
```

An `await` of something slow before the call, a timer, or a promise chain started elsewhere loses the gesture.

## Standard browser features in an app

The bootstrap makes some browser features work through the OS and turns others off:

| Feature | In an app |
| --- | --- |
| `document.title` | The window's title. |
| `localStorage` | The app's settings, kept with `storage`. |
| `sessionStorage` | Kept in memory while the window is open, up to 10 MB. |
| `navigator.storage.estimate()` | The app's storage limit and use. |
| `navigator.clipboard.writeText`, `write` of text | `clipboard.write`. Reading is refused. |
| A click on an `http`, `https`, `autonomi://` or `ant://` link, `window.open` of one | `shell.open`. Other links and navigations are blocked; `window.open` returns `null`. |
| `<a download>` | `download.save`. |
| `window.close()` | Closes the window (the OS asks first if there is unsaved work). |
| `requestFullscreen()`, `exitFullscreen()` | The window full screen (`fullscreen`). |
| `fetch`, `XMLHttpRequest`, `Worker`, `Image`, `Audio`, `WebAssembly.instantiateStreaming` of a pack path | The pack's file. |
| `indexedDB` | Every open fails. |
| `document.cookie` | Always empty. |
| `navigator.serviceWorker` | Not there. |
| `Notification` | With `dialogs`, the OS's notices: [Notifications](/developers/apps/links-and-dialogs/#notifications). Without it, its permission is `"denied"`. |

> [!UNCLEAR]
> The bootstrap leaves the frame's own `alert`, `confirm` and `prompt` as they are. The frame may show modal dialogs, but whether a browser shows them from a sandboxed frame of an opaque origin is not settled by the OS's code, and where it does they stop the whole OS until answered. Use `dialog.alert`, `dialog.confirm` and `dialog.prompt`, which the OS draws in a window of its own, or the app's own interface.

## TypeScript

The skill's [os.d.ts](/developers/skill/assets/os.d.ts) declares `window.os`, its events and its errors, for editors and type checks.
