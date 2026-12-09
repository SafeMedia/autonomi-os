---
title: Quick start
description: Make a small app, sign it and install it in Autonomi OS, step by step. You need Node.js and a browser; nothing is uploaded and nothing is paid.
---

## What you need

- **Node.js 18 or later**, for the pack tool, which signs your app and writes its zip. It has no dependencies.
- **Autonomi OS in a browser**: the online version at [safemedia.com/autonomi-os](/autonomi-os/), or the [local version](/download/). The OS checks a pack's signature with the browser's Web Crypto, which works only on a page opened over HTTPS or from localhost; both versions are.
- Nothing else. Trying an app you are making is free and stays on your computer: no wallet, no upload.

## 1. Make the folder

The app of this page counts your clicks and remembers them. Make a folder named `hello` with five files:

```text hello/
manifest.json   what the app is and what it asks for
index.html      the page the app starts from
style.css       its look
app.js          what it does
icon.svg        its icon in the Start Menu
```

The manifest names the app and its first page, and asks for one permission, `storage`, with the reason the install screen shows:

```json hello/manifest.json
{{file:assets/hello-pack/manifest.json}}
```

Choose an `id` of your own, such as `com.yourname.hello`: it is the app's identity for good (its data, its permissions and its publisher key are tied to it). The [manifest page](/developers/apps/manifest/) has every field.

The page loads its style and its script by relative paths, as on any web server: the OS points them at the pack's files.

```html hello/index.html
{{file:assets/hello-pack/index.html}}
```

The script waits for `os.ready`, which says who the app is and what the user allowed. `localStorage` keeps its value between launches because the app has the `storage` permission, and `document.title` becomes the window's title ("3 clicks - Hello").

```js hello/app.js
{{file:assets/hello-pack/app.js}}
```

```css hello/style.css
{{file:assets/hello-pack/style.css}}
```

```svg hello/icon.svg
{{file:assets/hello-pack/icon.svg}}
```

The icon may be an SVG, PNG, WebP, AVIF, GIF or JPEG file of up to 512 KB. Without one, the OS shows a generic icon.

## 2. Get the pack tool

Download [pack.mjs](/developers/skill/scripts/pack.mjs) beside the folder:

```sh Download the pack tool
curl -fsSLO {{site}}/developers/skill/scripts/pack.mjs
```

## 3. Make your signing key, once

```sh Make a signing key
node pack.mjs keygen ~/my-pack-key.json
```

It prints the key's public half and its fingerprint, the four groups of four characters the OS shows beside your publisher name. The file holds the private key: keep it outside the app's folder (the tool refuses to build a folder that holds it), make a backup, and never share it. Once someone has installed your app, only a pack signed with the same key can update it.

## 4. Build the pack

```sh Check, sign and zip the app
node pack.mjs build hello --key ~/my-pack-key.json
```

The tool checks the manifest and the files as the OS will, signs every file with your key, and writes `example.hello-1.0.0.zip` (the id and the version). Building the same files with the same key gives the same zip, byte for byte.

## 5. Install it in the OS

1. Open the **App Store**: from the Start Menu, or open [safemedia.com/autonomi-os/?app=AppStore](/autonomi-os/?app=AppStore).
2. At the bottom of its list, under **Dev**, press **Choose a pack file…** and choose the zip.
3. The install screen shows the app's name, "Your name · key" and your key's fingerprint, the note "Not in your app list: check the publisher key before installing", the version and size, and under "This app asks for" the storage permission with its reason.
4. Press **Accept**, then **Open**. The app also has an entry in the Start Menu now, in its Other Apps folder.

## 6. Change it and try again

Edit a file, build again and choose the new zip: the install screen says "Reinstall version 1.0.0", and Accept keeps the app's data and the permissions you set. Raise `version` to `1.0.1` and it says "Update 1.0.0 to 1.0.1". To start from nothing, uninstall the app in the App Store (its data goes with it), or use Clear app data, which keeps the app.

## If it does not work

| What you see | What to do |
| --- | --- |
| "The app in that file cannot be installed: the pack is not signed" | Build the zip with `pack.mjs build`. A zip made by hand has no `signature.json`, or holds the folder instead of its files. |
| "The app in that file cannot be installed: manifest.json: …" | Fix the field it names. `pack.mjs build` checks the manifest the same way before it signs. |
| "… was changed after the pack was signed" or "… is not covered by the pack's signature" | A file was changed or added after signing. Build again; do not edit the zip. |
| "Hello is already installed from a different publisher." | An app with this id is installed with another key. Uninstall it first, or use your own id. |
| The window stays empty, or says "Hello did not start." | Open the browser's developer tools. The console shows the OS's `[os]` messages: a missing file, a blocked navigation. See [Debugging](/developers/apps/packaging/#debugging). |

## Next

- [Essentials](/developers/apps/essentials/): the rules an app must follow, on one page.
- [Permissions](/developers/apps/permissions/) and [the os object](/developers/apps/os-api/): what an app may ask for, and how.
- [Example: Notes](/developers/apps/example/): files, storage and the Autonomi network in one app.
