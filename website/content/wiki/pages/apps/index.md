---
title: How an app runs
nav: Overview
description: An app for Autonomi OS is a pack, a signed zip of web files. The OS runs it in a sealed frame where it reaches the OS, the user's files and the Autonomi network only through the os object, as far as its permissions go.
---

## A pack

An app for Autonomi OS is a **pack**: one zip file that holds the app's web files (an HTML page, its scripts, styles, pictures, WebAssembly) with a `manifest.json` at the root of the zip, and a `signature.json` that signing adds. The manifest names the app, its first page and the permissions it asks for. The signature, made with the publisher's Ed25519 key, covers every file of the pack.

People install a pack from the OS's App Store: by its Autonomi address, from a catalog of apps they added, or, while you make one, from a pack file on their computer. The OS checks the signature and the manifest, shows what the app asks for, and installs it only when the user accepts. It keeps the pack's files in the browser.

## What happens when an app opens

1. The OS makes a sandboxed frame for the app's window. The frame has an opaque origin of its own (it is never the OS's origin), may run scripts, and may not open popups, navigate the OS's page or download files by itself.
2. The OS gives the frame a Content-Security-Policy made from the manifest and the user's switches. Nothing is allowed by default. The app's own files load as `blob:` and `data:` URLs made inside the frame; a server on the internet is reachable only with an internet permission, and only over HTTPS and WSS.
3. The OS's bootstrap script runs first in the frame. It receives the pack's files, points every relative URL of the app (in HTML, CSS, `fetch`, `XMLHttpRequest`, workers, pictures, sound, WebAssembly) at them, puts the app's own storage behind `localStorage`, and defines `window.os`.
4. The bootstrap writes the app's entry page, the page's scripts run, `os.ready` resolves, and a `launch` event brings what the window was opened with: a file, an Autonomi address, and how earlier uploads ended.
5. From then on, the app asks the OS for anything beyond its frame through `os`: its files, a folder, a download from the Autonomi network, an upload the user pays for, a link. The OS checks each request against the app's permissions as they are at that moment.
6. When the window closes, the app hears a `closing` event, with a quarter of a second to save, and the frame is removed.

Until the bootstrap says hello, the window shows nothing of the app. If an app has not started after 20 seconds, its window says "*App* did not start."

## What an app can and cannot do

| | Can | Cannot |
| --- | --- | --- |
| Its own files | Load any file of its pack by a relative URL. | Load files from anywhere else without a permission (no CDN). |
| The internet | Reach the servers its `internet.hosts` permission names, or any with `internet.any`, over HTTPS and WSS. | Use plain HTTP or WS, or any server while the user's Connections setting is "Autonomi network only" or "None". |
| The user's files | Read and write the files the user opens with it, picks in the OS's dialogs or drops on it, and a folder the user grants it. | See any other file of the OS. |
| Its data | Keep settings and files on this computer (`storage`), 50 MB unless it asks for more or the user changes it. | Use IndexedDB, cookies or service workers. |
| The Autonomi network | Read files by address, for free; upload files the user agrees to pay for in the OS's own dialog; keep documents at lasting addresses (pointers); play videos and songs through the OS. | See the user's wallet, its address or keys, or pay for anything itself. |
| The rest of the OS | Set its window's title, ask before closing with unsaved work, go full screen, open links and Autonomi addresses, put text on the clipboard, save a download. | Navigate the OS's page, open popups, read the clipboard, or use the camera, the microphone or the location. |

Each of these needs the permission the [Permissions](/developers/apps/permissions/) page names. A request without it is refused with the code `denied`.

## The os object

`window.os` is there before the app's scripts run. In a page opened outside the OS it is missing, so an app can check for it and say so.

| Member | What it is for |
| --- | --- |
| `os.ready`, `os.appId`, `os.name`, `os.grants` | Who the app is and what the user allowed. [The os object](/developers/apps/os-api/) |
| `os.on(type, handler)` | Events: launch, another file, files dropped, focus, closing, full screen, progress. [Windows and events](/developers/apps/windows-and-events/) |
| `os.window` | The window's title, unsaved work, its taskbar picture. [Windows and events](/developers/apps/windows-and-events/) |
| `os.storage`, `localStorage`, `os.files`, `os.folders` | Settings, the pack's own files, a folder the user grants. [Files, folders and storage](/developers/apps/files-and-storage/) |
| `os.autonomi` | Reading, uploading and pointers on the Autonomi network. [The Autonomi network](/developers/apps/autonomi-network/) |
| `os.media` | Video and sound from the network, played by the OS. [Video and sound](/developers/apps/media/) |
| `os.catalogs` | The catalogs an app shows before the user picks one. [Default catalogs](/developers/apps/catalogs/) |
| `os.request(method, params, transfer)` | Every other request: file dialogs, files by handle, links, downloads, dialogs. [The os object](/developers/apps/os-api/#osrequest) |

## Where to go next

- [Quick start](/developers/apps/quick-start/): a working app, installed in the OS, in a few minutes.
- [Essentials](/developers/apps/essentials/): the rules on one page; it is also what the [Agent Skill](/developers/ai-agents/) teaches an AI agent.
- [Example: Notes](/developers/apps/example/): a complete app that uses files, storage and the Autonomi network.
