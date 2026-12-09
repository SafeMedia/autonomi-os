---
title: Window and UI conventions
nav: UI conventions
description: How an app fits into Autonomi OS: its window and look, inputs for Autonomi addresses, costs, progress, errors and gestures. What the OS does, and the conventions its own apps keep.
---

What the OS does is stated as fact on this page; the rest are conventions the OS's own apps keep, which an app is free to break.

## The window

- **Size.** Pick a `window.defaultSize` at which the app looks right on a laptop; the user resizes the window from there, so lay the page out with flexible CSS, down to a small window. The OS also runs on phones.
- **Proportions.** `lockAspectRatio` suits a game drawn at a fixed ratio; `singleton` suits an app that holds one library or player, which then takes another file through `open-file`.
- **Title.** Name what is open, not the app: the OS adds the app's name, so `document.title = "notes.txt"` shows "notes.txt - Notes".
- **Unsaved work.** Tell the OS with `os.window.setUnsaved(true, "notes.txt")` and clear it after saving: the OS then asks before the window closes. Save as the user works anyway: the window gives a quarter of a second once it closes.

## The look

- The window is black until the page paints: give `html` or `body` a background of its own.
- The OS tells an app nothing of a theme. Choose a look of your own; `prefers-color-scheme` follows the computer's setting.
- Bundle fonts in the pack, or use the system's: a font from the web needs an internet permission, and the user may have the internet off.

## Autonomi addresses

- Give every input that takes an address the placeholder **"Autonomi Address"**, as every such input in the OS has.
- Accept what people paste: strip `autonomi://` or `ant://`, check for 64 hexadecimal characters, and say "That is not an Autonomi address" before asking the network.
- Show an address in a monospace font. Where room is short, shorten its middle, as the OS's install screen does ("1a2b3c4d…5e6f7a8b"), and keep the whole address in its tooltip and in what Copy copies.
- Next to an address, offer Copy (`clipboard.write`) and Open (a link to `autonomi://<address>`, which opens the Autonomi Browser).

## Costs

- Reading the network is free; uploading is paid once, by the user, in the OS. Never show a price of your own: label the action ("Publish…", "Upload to Autonomi") and say that the OS shows the price before anything is paid.
- Say before an upload that it is public and permanent.
- After an upload, show the address. For `retained`, tell the user that it was paid for and waits in the OS's Uploads window, where Resume finishes it.

## Progress and waiting

- Turn `onProgress` phases into words, as the OS's App Store does while it downloads an app: "Connecting to the Autonomi network…", "Finding the app on the Autonomi network…", "Downloading the app from the Autonomi network: *x* of *y*". For uploads, `awaitingConfirmation` is the moment the OS shows the price: say that the user confirms in the OS.
- Offer Cancel for anything that reads or writes the network, through an `AbortController`. An upload can be canceled until the user presses Pay.
- When the OS answers `busy`, wait for the request that is running, or say that one is.

## Errors

- The `message` of a network, storage or file error is a sentence for people: show it.
- A `denied` for a missing permission carries a note for developers. Name the switch instead, in the App Store's words: "Switch on “Autonomi uploads” for this app in the App Store." (The [Permissions](/developers/apps/permissions/#the-permissions) table has every permission's words.)
- When Connections are off, the OS's own message says so ("… are off in Settings › Network."). An app that needs the network should say that it does, and not wait forever.

## Gestures and focus

- Open pickers, links, the clipboard and full screen from the click handler itself, before any slow `await`.
- A window in the background does not get the first click; `focus` and `blur` say when the window comes and goes. A game pauses on `blur`.
- The OS gives the focus back to the app after its own dialogs: keep the app usable with the keyboard, with visible focus and labeled controls.

## Files

- Use the OS's own dialogs (`pick.open`, `pick.save`) for Open and Save as, and keep the handle a file came with for Save.
- Keep the names of recent files, not their handles: a handle stops working when the window closes. For files the app must reach at every launch, ask for a folder (`os.folders.pick`).

## Sound and games

- Without `audio`, the browser plays sound only after a click in the app.
- Games may ask for `fullscreen`, `pointerLock` and `gamepad`, and should go on working without them.
