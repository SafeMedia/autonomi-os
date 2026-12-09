---
title: Windows and events
description: The app's window (its title, size, unsaved work, full screen and taskbar picture), the events the OS sends, and what happens as a window opens and closes.
---

## The title

`document.title` is the window's title; `os.window.setTitle(title)` does the same. The OS shows "*title* - *app name*", or the app's name alone when the title is empty, and the title as it is when it already starts with "*name* - " or ends with " - *name*". It keeps at most 200 characters, and leaves out invisible characters.

```js
document.title = `${note.title || "Untitled"}${note.unsaved ? " •" : ""}`;
```

## The size

The window opens at the manifest's `window.defaultSize`, and the user moves and resizes it from there. `lockAspectRatio` keeps its proportions; `singleton` keeps one window for the app. `os.window.resize(width, height)` asks for the page to be that size: the OS sizes the window around it, within the screen and the window's smallest size, while the window is in front and neither maximized, minimized nor full screen. It answers `{ applied: true, width, height }`, the size the page got, or `{ applied: false }` when it left the window as it was. An older OS answers `undefined` and leaves the window as it is. Lay the page out with flexible CSS all the same: the window can be small, and the OS also runs on phones.

```js
const sized = await os.window.resize(800, 600);

if (!sized?.applied) {
  // The window kept its size: the page fits itself to it
}
```

## Unsaved work

`os.window.setUnsaved(unsaved, what)` tells the OS whether the app holds work the user has not saved, and a short name of it (`"notes.txt"`, `"3 notes"`; one line of at most 120 characters). It answers `{ ok: true }`. While there is unsaved work:

- closing the window, whichever way, makes the OS ask "*window title* has unsaved changes to *what*. Close without saving?" (without a name: "… has unsaved changes. Close without saving?"); Cancel keeps the window open;
- the browser warns before the page is reloaded or left.

Call it again whenever what is unsaved changes, and with `false` after saving. `os.window.close()` resolves even when the user chooses to keep the window open.

## Full screen

With the `fullscreen` permission, after a click, `element.requestFullscreen()` (or `os.request("window.setFullscreen", { on: true })`) makes the OS fill the screen with the app's window, never the frame alone. A strip at the top names the app and offers "Exit full screen"; Esc leaves too. `window.setFullscreen` answers whether the window fills the screen; `requestFullscreen()` always resolves.

The `fullscreen` event, `{ on }`, tells each change. Before the OS shows a window of its own for the app (a file picker, the price of an upload, "storage is full"), it leaves full screen, so that the user sees it.

## The taskbar picture

`os.window.setPeekImage(image)` sets the picture shown when the pointer rests on the app's taskbar button, in place of a capture of the window: a `data:` URL of a PNG, JPEG, WebP or GIF in base64, of at most 2,097,152 characters. An empty string goes back to the capture.

```js
os.window.setPeekImage(canvas.toDataURL("image/webp", 0.8));
```

## Events

### launch

Once per window, right after the app's page is built: `{ file?, arguments?, link?, uploads? }`.

- `file`: the file the window was opened with (from Open with, or a double click on a file of a type the app opens), as `{ name, bytes, handle }`: its name, its bytes in an `ArrayBuffer`, and a read-only handle. Writing back through the handle makes the OS ask the user first, and needs `files`.
- `arguments`: `["autonomi://<address>"]` when the window was opened at an Autonomi address. An app with `autonomi.read` opens so from a link to the OS such as `?app=<id>&address=<address>`.
- `link`: what the [share link](/developers/apps/links-and-dialogs/#share-links) that opened the window names, checked by the OS, for an app with `autonomi.read`: `{ address?, playlist?, start?, title? }`. `address` is a file and `playlist` a catalog an app shared, each 64 lower-case hexadecimal characters (one or both); `start` is where to start in whole seconds, and `title` the name the link gives it, plain text of at most 200 characters, only to show. The address is in `arguments` too, for an app written before links named more; an older OS sends no `link`. Download nothing before the user asks: a link may arrive on a phone's data.
- `uploads`: how the app's uploads ended that it has not acknowledged yet, with `autonomi.upload`. See [Upload outcomes](/developers/apps/autonomi-network/#upload-outcomes).

### open-file

`{ file, arguments? }`: another file for a window that is open already, which happens to singleton apps. The same file again sends nothing.

### link

`{ link }`: a share link names something for a window that is open already, which happens to singleton apps: a link clicked in one of the OS's pages, say. `link` is as the launch's. An older OS never sends it.

### drop

`{ files }`: files dropped on the window, each `{ name, bytes, handle }` with a read-only handle; up to 16, of at most 64 MB each. A file dropped from the computer, outside the OS, is first saved to the OS's Desktop, and its handle names that copy. Folders and files an app may not use are left out. Receiving them needs no permission.

### focus and blur

`{}`: the window came to the front, or another window did. The event can repeat. While the window is in the background, the first click on it only brings it to the front and does not reach the app.

### closing

`{ deadlineMs }`: the window has started to close. Today `deadlineMs` is 250: the bootstrap waits for the app's handlers (a handler may return a promise) until 200 milliseconds before that, sends the storage writes still waiting, and the frame is removed. That is too short to ask anything or save much: save as the user works, and use `setUnsaved` for what is not saved.

```js
os.on("closing", () => {
  localStorage.setItem("draft", editor.value);
});
```

### The others

- `fullscreen`, `{ on }`: see [Full screen](#full-screen).
- `autonomi.progress`, `{ requestId, phase, loaded?, total? }`: see [Progress and canceling](/developers/apps/autonomi-network/#progress-and-canceling).
- `media.event`, `{ id, name, state }`: see [Video and sound](/developers/apps/media/).
- `catalogs.change`, `{ hidden }`: see [Default catalogs](/developers/apps/catalogs/).
- `storage-limit`, `{ limit }`: the app's new storage limit in bytes, once the user changes it in the App Store. The new limit applies at once; an older OS applies it without telling the app. See [The limit](/developers/apps/files-and-storage/#the-limit).

The OS sends no event for the theme, the language or the window's size: the page can watch its own size (`ResizeObserver`, a `resize` listener).

## From opening to closing

1. The window opens, empty; the OS hands the pack's files to the frame.
2. The bootstrap builds the app's page, `os.ready` resolves, the page's scripts run, and the window shows the app.
3. `launch` arrives; `focus` and `blur` follow the user from window to window.
4. When the window closes: the question about unsaved work, if there is any; then `closing`; then, a quarter of a second later, the frame goes. Its file and folder handles stop working, and its network requests are stopped, except an upload the user has already paid for, which goes on.

When an app breaks a limit of the bridge, the window says "*App* was stopped: *reason*." When it has not started after 20 seconds, it says "*App* did not start." (a late start still shows the app).
