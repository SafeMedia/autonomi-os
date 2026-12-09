---
title: Links, clipboard, downloads and dialogs
nav: Links and dialogs
description: Opening web links and Autonomi addresses, putting text on the clipboard, saving downloads, asking questions and showing notices, each through the OS, which asks the user where it matters.
---

## Links

With `links`, a click on a link opens it through the OS, and so do `window.open(url)` and `os.request("shell.open", { url })`, which need a [user gesture](/developers/apps/os-api/#user-gestures).

- **A web link** (`http` or `https`): the OS asks first, "*App* wants to open a link to: *host* … Open it in a new tab?", showing the address (and "This link may carry data from the app." when its query is long). **Open** opens it in a new tab of the browser; `shell.open` answers `true`, or `false` when the user says no. No question comes where the app may reach the link's server itself, with `internet.any` or when the server is one of its `internet.hosts`: a link there carries nothing the app could not send anyway. Nor where the user lets the app open links without asking, with the switch under its links permission in the App Store.
- **An Autonomi address** (`autonomi://<address>` or `ant://<address>`, 64 hexadecimal characters): the OS opens it in its Autonomi Browser, without asking, and answers `true`.

```html
<a href="https://example.com/help">Help</a>
<a href="autonomi://a498aa8b3c89e98a80edd85a4609fbf870a12dabca68225e8908f0d1c16d22f8">Lighthouse</a>
```

The OS refuses, with `bad-request`, a link longer than 2,048 characters, with spaces or hidden characters, that is not absolute, of another scheme than `http` and `https`, that carries a user name or password, that leads to a local address (`localhost`, a private network), or that leads to the OS itself. While Connections keep the OS off the internet, a web link answers `denied` ("Internet connections are off in Settings › Network."). Links inside the app (`#section`) scroll the page as usual; a link to another page of the pack is blocked, since the app has one page.

## Share links

A share link opens the OS with an app at what it names, from anywhere: a message, a page on the web, another app. The OS writes it:

```text
https://safemedia.com/autonomi-os/?app=autotube&address=<address>&t=90&title=A+talk
```

`app` is the app's id (`flash` for the Flash Player, whose id is `ruffle`), `address` a file and `catalog` a catalog the app shared (`playlist` in AutoTube's and AutoMusic's links; the OS reads either; 64 hexadecimal characters each; one or both), `t` where to start in seconds, `system` the system a file runs on (beside an `address`: a short word, such as the Emulator's `nes`, `snes` or `gba`), `rename` the name the file is saved under once downloaded (beside an `address`: one file's name, such as `rename=myfiles.tar.gz`; a path, or a name of dots alone, is ignored), `title` a name to show. Without `app`, the Autonomi Browser opens the address, or the catalog; with `rename`, its tab and Save to Downloads use that name, and its Share passes it on. The OS's own apps take links too: `app=pdf` a PDF or a documents catalog; `emulator`, `v86` and `boxedwine` a game, a system or a program, shown first and run by a click (nothing is downloaded before), or their catalogs; each catalog shown first to import or not; `appstore` an app catalog, offered for Add; `upload` opens Add files to Autonomi, where files are chosen or dropped to be uploaded, several at once for one payment; and `download` opens Download from Autonomi at the file an `address` names, under its `rename`, to be saved into the OS or on the computer once Download is pressed. Each of the four has Copy share link for the file it has open, when the OS knows a public copy of it on the network, and Download from Autonomi has one for a public file. The app hears what the link names as its launch's `link` ([Windows and events](/developers/apps/windows-and-events/#launch)); an app the OS ships is installed first, and an app the OS does not have leaves the address to the Autonomi Browser. A link only ever opens: it never uploads, pays or changes a file.

`os.share.open(link)` shows the OS's Share window for a link to the app itself, after a [user gesture](/developers/apps/os-api/#user-gestures): the link in a field, Copy link, Share… (the device's share sheet, where the browser has one) and Close. A `start` is offered as "Start at 1:23", off at first. It answers `{ url }`, the link as the window shows it first; how the user leaves the window is not told. `os.share.link(link)` answers `{ url }` alone, with no window and no gesture, to show the link in the app.

```js
shareButton.addEventListener("click", () => {
  os.share.open({ address: video.address, start: Math.floor(player.currentTime), title: video.title });
});
```

`link` is `{ address?, playlist?, start?, title? }`, with `address` or `playlist` (a catalog, whichever word its link used); the OS writes the app's own id, so an app makes links to itself only, with `catalog=` for its `playlist`. Neither needs a permission: what a link names is public on the Autonomi network. An address that is not one answers `bad-request`. On the OS of the user's own computer (the local version), the link leads to the public OS at safemedia.com, and the window says so. An older OS has no `os.share`: check `typeof os.share?.open === "function"`.

## Clipboard

With `clipboard.write`, after a click, `navigator.clipboard.writeText(text)` puts text on the clipboard (`os.request("clipboard.write", { text })` does the same), up to 1,048,576 characters. Reading the clipboard is never possible: `readText` and `read` are refused.

```js
copyButton.addEventListener("click", () => navigator.clipboard.writeText(address));
```

## Downloads

With `downloads`, an app can save a file to the computer, as a download of the browser. A click on `<a download="name">` does it, and so does:

```js
const bytes = await blob.arrayBuffer();
const saved = await os.request("download.save", { name: "report.csv", bytes }, [bytes]);
```

The OS asks first, "*App* wants to save a file: *name* *size* Save it?", and answers `true` once the download starts, or `false`. No question comes where the user lets the app save without asking, with the switch under its downloads permission in the App Store. The file is saved under `name`, as plain bytes: give it the right extension. Up to 1 GiB, sent as one `ArrayBuffer`.

To save into the OS's own folders instead, use `pick.save` (the `files` permission): see [Files the user opens and saves](/developers/apps/files-and-storage/#files-the-user-opens-and-saves). To have the OS download files of the Autonomi network and save them itself, into its Downloads folder, onto the computer or into a granted folder, see [Downloads the OS runs](/developers/apps/autonomi-network/#downloads-the-os-runs).

## Dialogs

With `dialogs`, an app can show messages and ask questions in a window the OS draws, titled with the app's name and with its icon, its words headed "*App* says:":

| Request | Answer |
| --- | --- |
| `os.request("dialog.alert", { message })` | When the user has closed it. |
| `os.request("dialog.confirm", { message })` | `true` for OK, `false` for Cancel. |
| `os.request("dialog.prompt", { message, default })` | The text typed, or `null` for Cancel. |

A message may hold up to 2,000 characters, and its line breaks are kept. OK is in focus (a prompt's field, for its text), so Enter answers it; Escape and the window's close answer as Cancel. The rest of the OS goes on while one is open, and so do the app's other requests. The app's dialogs come one at a time, each once the one before it has been answered, as the browser's own did; at most 8 wait, and one more answers `busy`. A dialog still open when the app's window closes goes with it.

Older releases of the OS showed the browser's own boxes, which stopped the whole OS until they were answered. Questions inside the app's own page are friendlier still.

The OS's own questions about what the app asks for come in the same window: a web link to open, a file or files to save onto the computer. Each may be turned off for one app by the user, in its details in the App Store. Their yes is named for what it does (Open, Save, Replace, Download), Cancel is in focus, and the yes is off for its first moment, so a click timed for the moment the question shows lands on nothing.

## Notices

With `dialogs`, an app can show a notice in the desktop's corner, above the taskbar. It is titled with the app's name, has its icon, and has a button when the app gives one. It takes no focus from the window the user works in, and goes by itself after 15 seconds, longer while the pointer is on it.

```js
const { id } = await os.notices.show("3 songs added to your library.", { action: "Show" });

os.on("notice", (event) => {
  if (event.id === id && event.end === "action") showLibrary();
});
```

- `os.notices.show(text, { action })` answers `{ id }`. `text` is one line of 1 to 300 characters; `action`, the button's label, has 1 to 32. Pressing the button brings the app's window to the front, restored when it was minimized.
- The app hears how each notice went as a `notice` event, `{ id, end }`: `action` (its button was pressed), `closed` (its close button, Escape, or `os.notices.close`), `replaced` (the app's next notice took its place) or `timeout`.
- `os.notices.close(id)` takes a notice down, and answers `true` when it was on show.
- A window shows one notice at a time: a new one replaces the one on show. An app shows at most 10 notices a minute, and one more answers `rate-limited`. An app's notices go with its window.

An older OS has no `os.notices`: check `typeof os.notices?.show === "function"`.

## Notifications

`Notification` in an app's frame shows the OS's notices. With `dialogs`, `Notification.permission` is `"granted"`, and `Notification.requestPermission()` answers so. `new Notification(title, { body })` shows a notice that says "*title*: *body*", with a **Show** button that brings the window forward and fires the notification's `click`. Its `close` event comes when the notice goes, and `close()` takes it down. Without `dialogs` the permission is `"denied"` and nothing is shown, as on an older OS.
