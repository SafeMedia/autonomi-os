---
title: Permissions
description: What an app may ask for, what each permission allows, how the user sees it, and what happens when it is switched off. Anything a manifest does not ask for is off.
---

## How permissions work

- An app asks for permissions in its manifest, each with a `reason`. The install screen lists them under "This app asks for", each with a switch and "The app says: *reason*". New ones in an update are marked "New".
- The user can switch any of them off before installing and at any time later in the App Store, except those marked `required`: "Required permissions cannot be switched off; deny the app instead."
- Two permissions also have the OS ask at each use: `links` before a web link opens, `downloads` before a file is saved onto the computer. In an installed app's details, a box under each, "Open web links without asking" and "Save files to this computer without asking", lets the app go ahead without the question. It is off at first, and changes nothing while the permission itself is off.
- A request that needs a permission the app does not have is refused with the code `denied` and a message for developers, such as `pick.open needs the "files" permission`. The OS checks the switches at every request, so a switch turned off takes effect at once.
- Some permissions are browser settings of the app's frame, fixed when the window opens: `pointerLock`, `gamepad`, `audio`, `threads`, `internet.hosts` and `internet.any`. A change to them applies the next time the app is opened.
- `os.grants` (and the `grants` of `os.ready`) tells the app what it was given when its window opened: an object of permission keys and `true` or `false`.

```js
const { grants } = await os.ready;

if (!grants["autonomi.upload"]) publishButton.title = "Switch on Autonomi uploads for this app in the App Store.";
```

## The user's Connections setting

Above every app's switches is the user's Settings › Network › Connections: All connections, Autonomi network only, or None.

- Under **Autonomi network only** and **None**, no app gets `internet.hosts` or `internet.any`, whatever its switches say: its frame is built without them, `os.grants` shows them off, and opening a website is refused with `denied` ("Internet connections are off in Settings › Network.").
- Under **None**, the Autonomi network is off too: `os.autonomi` requests are refused with `denied` ("Connections to the Autonomi network are off in Settings › Network.").
- A window keeps the policy it was opened with until the app is opened again.

An app that needs the internet or the network should say so when it is off, rather than wait for an answer that never comes.

## The permissions

| Key | What it allows | Options | The App Store says |
| --- | --- | --- | --- |
| `internet.hosts` | Connect to the listed servers, over HTTPS and WSS only: `fetch`, `WebSocket`, scripts, styles, pictures, sound and fonts from them. | `hosts`: 1 to 32 names such as `"api.example.com"` or `"example.org:8443"`, with no wildcard and no path. | Internet: *the hosts* |
| `internet.any` | Connect to any server, over HTTPS and WSS only. | | Internet: any server |
| `files` | Open and save the files the user picks in the OS's own dialogs, and save back to a file the app was opened with. | | Local files: files you open with it or save from it |
| `files.types` | Be offered in Open with for these file types; a type no other app opens gets this app as its own. | `types`: 1 to 64 extensions such as `".txt"`, lower case. | Opens *.txt* files |
| `files.folder` | Read and write a folder the user picks in the OS's folder picker, kept for the next launches until the user forgets it in the App Store, and have the OS download files of the Autonomi network into it. At most four folders. | `suggested`: where the picker starts, a folder inside `/Users/Public`, such as `"/Users/Public/Music"`. | Local files: a folder you choose, read and write |
| `storage` | Keep settings (`localStorage`, `os.storage`) and files in the app's data folder on this computer, within one limit. | `quota`: the limit in bytes, at most 1,073,741,824 (1 GB). Without it, 50 MB. The user may set another limit in the App Store. | App data: keeps its settings and files on this computer (up to 50 MB) |
| `fullscreen` | Fill the screen with the app's window (`requestFullscreen()`), and a video the OS plays for it. After a click. | | Full screen |
| `pointerLock` | Capture the mouse pointer (games). | | Captures the mouse (games) |
| `gamepad` | Use game controllers. | | Game controllers |
| `audio` | Play sound before the user has clicked in the app. | | Sound: can play sound without you clicking first |
| `clipboard.write` | Put text on the clipboard, after a click. Reading it is never possible. | | Clipboard: can put text on it |
| `downloads` | Save a file to the computer's downloads, and have the OS download files of the Autonomi network onto the computer, each after the OS has asked the user (unless the user turned the question off for the app), or into its Downloads folder, with no question. | | Downloads: can save files to your Downloads folder |
| `links` | Open web links, after the OS has shown the address and asked (no question for a server the app may reach itself, or when the user turned the question off for the app); open Autonomi addresses in the Autonomi Browser. After a click. | | Can open web links (you see the address first) |
| `dialogs` | Show messages and questions in a window the OS draws, and notices in the desktop's corner, headed with the app's name. | | Shows messages and notices, and asks questions |
| `threads` | Use `SharedArrayBuffer` and threads, where the server sends the cross-origin isolation headers. | | Uses several processor threads |
| `autonomi.read` | Read files of the Autonomi network by their address, through the OS; have the OS download and save them; pictures of a video's frames; video and sound the OS plays for the app; where a pointer leads. | | Autonomi network: reads files you ask it to from the Autonomi network |
| `autonomi.upload` | Upload files to the Autonomi network through the OS, one at a time or several for one payment, the user confirming each payment in the OS's own dialog; the app's pointers. The app never sees the wallet. | | Autonomi uploads: uploads files to the Autonomi network; you confirm each payment in the OS |

Each permission's page has the details: [files, folders and storage](/developers/apps/files-and-storage/), [the Autonomi network](/developers/apps/autonomi-network/), [video and sound](/developers/apps/media/), [links, clipboard, downloads and dialogs](/developers/apps/links-and-dialogs/), [windows and events](/developers/apps/windows-and-events/).

## Accepted, but not in use yet

A manifest may ask for these, and the install screen lists them, but no request of the OS uses them yet: asking for them only makes the list longer.

| Key | Meant for | Options | The App Store says |
| --- | --- | --- | --- |
| `wallpaper` | Changing the wallpaper | | Can change the wallpaper |
| `openApps` | Opening files in other apps | | Can open files in other apps |
| `background` | Running after the window is closed | | Keeps running when its window is closed |
| `wallet.read` | Public blockchain data through the user's wallet | | Wallet: can look up public blockchain data |
| `wallet.address` | The user's wallet address | | Wallet: can see your wallet address |
| `wallet.sign` | Asking the user to sign messages | `chains`: the chain ids, whole numbers | Wallet: can ask you to sign messages |
| `wallet.transact` | Asking the user to approve transactions | `chains`: the chain ids, whole numbers | Wallet: can ask you to approve transactions |

The bridge method `wallet.request` answers `unsupported`.

## What needs no permission

- The window: its title, unsaved work, its taskbar picture, closing it.
- The pack's own files, and the files the user opens the app with or drops on it (saving back to them needs `files`).
- The app's default catalogs (`os.catalogs`).
- Canceling the app's own network requests.
