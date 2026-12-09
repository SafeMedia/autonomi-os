---
title: Packaging, signing and testing
nav: Packaging and testing
description: What goes into a pack's zip, how the pack tool checks and signs it, the signature's format for your own tools, installing a pack from a file to try it, and debugging it in the browser.
---

## What goes into the zip

- `manifest.json` at the top of the zip, not inside a folder. (A zip made of the folder itself holds the folder: the OS then finds no signature at the top and says "the pack is not signed".)
- Every file the app loads, and nothing it does not need.
- `signature.json`, which signing adds. The name is reserved.
- Good practice, though the OS does not read them: `LICENSE.txt` with your app's license, and `THIRD_PARTY_NOTICES.txt` with the licenses of the code you bundle. The signature covers them like any file.

A pack holds at most 20,000 files and 2 GiB unpacked; `manifest.json` at most 256 KB and `signature.json` 8 MB. The OS refuses an encrypted entry, a symbolic link, zip64, and compression other than stored or deflate. Paths follow [the manifest's rules](/developers/apps/manifest/#paths).

## Bundling

The OS loads each pack file from a `blob:` URL, so an ES module cannot import another file of the pack. An app made of modules, or of packages from npm, is bundled into plain scripts first. With esbuild, for example:

```sh Bundle an app into one script
npx esbuild src/main.js --bundle --format=iife --minify --outfile=hello/app.js
```

Load the result with a plain `<script src="app.js">`. With any bundler: one output file per entry, no code splitting or dynamic `import()` of other chunks, and assets referred to by relative paths. WebAssembly loads with `fetch` and `WebAssembly.instantiateStreaming` (declare `"wasm": true`); an Emscripten build wants `"bootstrap": { "emscripten": true }`.

## The pack tool

[pack.mjs](/developers/skill/scripts/pack.mjs) is one file with no dependencies, for Node.js 18 or later, under the MIT license. It is in the [skill's zip](/developers/skill/autonomi-os-apps.zip) as well.

```sh Get the pack tool
curl -fsSLO {{site}}/developers/skill/scripts/pack.mjs
node pack.mjs help
```

### keygen

```sh Make a signing key, once
node pack.mjs keygen ~/my-pack-key.json
```

It writes a new Ed25519 key file that only you can read (mode 600), never over a file that is there, and prints the public key and its fingerprint. The file holds `algorithm`, `publicKey` and `privateKeyPkcs8`: the same format as the key files of the OS's own build, so either works with either.

### build

```sh Check, sign and zip the app in a folder
node pack.mjs build hello --key ~/my-pack-key.json --out hello.zip
```

It checks the folder as the OS will check the pack (the manifest's fields, the files it names, the paths), leaves out every file and folder whose name starts with a dot (`.git`, `.DS_Store`, `.env`), refuses a symbolic link, a `signature.json`, and a signing key inside the folder, signs every file, and writes the zip, by default `<id>-<version>.zip` in the current folder. The entries are sorted and dated alike, so the same files and key give the same zip, byte for byte, and so the same Autonomi address once uploaded.

```text What build prints
Built hello.zip
  App:         Hello 1.0.0 (example.hello)
  Publisher:   Your name · key 2001 9c27 84ab 3a60
  Files:       5 and signature.json, 2.3 KB unpacked, 2.3 KB as a zip
  Permissions: storage
  SHA-256:     42f562013c097faac67dcfb68e20d3eed2954e673af2be6fbbd79948acaad205
```

It also notes what the OS will do that you may not expect: an icon it cannot show, permissions it does not use yet, an id the OS ships.

### verify

```sh Check a pack as the OS does
node pack.mjs verify hello.zip
```

It reads the zip and checks it as the OS does when it installs one: the zip's entries, the signature, every file's hash and the manifest. Use it on a zip made by other tools, and on a pack downloaded back after its upload.

## Your signing key

The key is your identity as the app's publisher. People see your publisher name next to its fingerprint ("Your name · key 2001 9c27 84ab 3a60"), and the App Store's details of the app show the whole key. Publish the fingerprint where your users can compare it, on your website for example.

- **An update must be signed with the same key.** In each browser, the first install of an id pins its key, and a pack of that id signed with another one is refused: "*Name* is already installed from a different publisher." A lost key means that users have to uninstall the app, and lose its data, to install a pack signed with a new one.
- **Anyone who has the key can sign packs that pass as yours.** Keep it out of the app's folder, out of repositories and out of chats; back it up in a password manager or on an encrypted drive.
- "Official" is shown only for the OS's own publisher key. Every other publisher is shown by name and key, and an app installed from a file or an address also shows "Not in your app list: check the publisher key before installing".

## The signature's format

For your own tools. `signature.json` holds exactly four fields:

```json signature.json
{
  "algorithm": "ed25519",
  "publicKey": "<the raw 32-byte public key, base64url without padding: 43 characters>",
  "signature": "<the 64-byte Ed25519 signature, base64url without padding>",
  "signed": {
    "files": { "app.js": "<sha256 hex>", "index.html": "<sha256 hex>", "manifest.json": "<sha256 hex>" },
    "manifest": "<sha256 hex of manifest.json>"
  }
}
```

- `signed.files` lists every file of the zip but `signature.json`, `manifest.json` included, each with the lower-case hexadecimal SHA-256 of its bytes. Folder entries are not listed.
- The signature is made over the UTF-8 bytes of the **canonical JSON** of `signed`: object keys sorted by UTF-16 code unit at every level, no whitespace, strings written as `JSON.stringify` writes them. The file itself may be laid out as you like.
- Base64url is the canonical form: no padding, no `+` or `/`.
- The fingerprint people see is the first 16 hexadecimal digits of the SHA-256 of the raw public key, in four groups of four.

The OS checks, in this order: the file's shape; that the browser can check Ed25519 signatures with Web Crypto (only on a page served over HTTPS or from localhost); the signature; that the zip holds exactly the files the signature lists; each file's hash; the manifest's hash. Each failure has its message, such as "the pack's signature does not verify" or `"app.js" was changed after the pack was signed`.

## Testing in the OS

Testing needs no upload. In Autonomi OS, online or the local version:

1. Open the App Store. At the bottom of its list, under **Dev** ("An app from a pack file (.zip) on this computer, to try one you are making. It must be signed; its install screen shows the key."), press **Choose a pack file…** and choose the zip.
2. The install screen shows the app's name, "*publisher* · key *fingerprint*", "Not in your app list: check the publisher key before installing", the version and size, "From a file on this computer · *file name*", and "This app asks for", with each permission, its switch and "The app says: *reason*".
3. **Accept** installs it ("*Name* is installed. It has an entry in the Start Menu, in Other Apps."), and **Open** opens it.

Then, as you work:

- Build again and choose the new zip: the install screen says "Reinstall version 1.0.0", or "Update 1.0.0 to 1.0.1" for a higher version, or "Older version: 1.0.0 replaces 1.0.1" for a lower one. The app keeps its data and its switches.
- To start from nothing, use Clear app data in the App Store (the app stays), or Uninstall (its data goes too).
- Try every feature with each permission switched off in the App Store, and with Settings › Network › Connections set to "None".
- Sign test builds with the key you will publish with, or test in a separate browser profile: the key you install with first is pinned to the id in that browser.

## Debugging

Open the browser's developer tools on the OS's page. The app runs in a frame inside a frame of the OS; choose the app's frame in the console's context menu to run code in it, where `window.os` is.

- The bootstrap's messages start with `[os]`: `missing pack file: <path> (from <file>)`, blocked navigations, `window.open` and downloads, `init rejected` and `could not build the app document`.
- `os.diagnostics` holds `misses` and `blocked` as lists of `{ kind, detail }`, and `initError` when the page could not be built.
- "*App* did not start." in the window: no page after 20 seconds. The console says why.
- "*App* was stopped: *reason*." in the window: the app broke a [limit of the bridge](/developers/apps/os-api/#limits), such as "message too large".

### When a pack does not install

| The App Store says | What it means |
| --- | --- |
| The app in that file cannot be installed: the pack is not signed | No `signature.json` at the top of the zip: an unsigned zip, or one that holds a folder. |
| … manifest.json is missing | No `manifest.json` at the top of the zip. |
| … manifest.json: *problems* | A field breaks a rule; every problem is listed. |
| … manifest.json names files that are not in the pack: … | `entry`, `icon`, `adapter` or a catalog's `path` names a file the zip does not have. |
| … "*file*" is not covered by the pack's signature | A file was added after signing. |
| … "*file*" was changed after the pack was signed | A file was changed after signing. |
| … the pack's signature does not verify | `signature.json` does not match its `signed` part: it was edited, or made another way. |
| … this browser cannot check Ed25519 signatures, so the pack cannot be verified | Use a browser whose Web Crypto has Ed25519. |
| … pack signatures cannot be checked on this page: … | The OS is not served over HTTPS or from localhost. |
| *Name* is already installed from a different publisher. | An app of this id is installed with another key. |
| … comes with the OS, and this pack is signed by another publisher | The id is one of the OS's own apps'. |
