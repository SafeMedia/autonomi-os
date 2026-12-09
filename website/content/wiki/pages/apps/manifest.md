---
title: The manifest
description: manifest.json, at the root of the pack, says what the app is, where it starts and what it asks for. Every field, with the rules the OS checks when it installs a pack.
---

## An example

```json manifest.json
{
  "sdk": 1,
  "id": "com.example.notes",
  "name": "Notes",
  "version": "1.2.0",
  "publisher": "Example Ltd",
  "entry": "index.html",
  "icon": "icon.svg",
  "permissions": [
    { "key": "storage", "reason": "Keeps your notes on this computer." },
    { "key": "files.types", "types": [".txt", ".md"], "reason": "Opens text files." },
    { "key": "autonomi.upload", "reason": "Publishes a note when you ask. The OS shows you the price first." }
  ],
  "window": {
    "defaultSize": { "width": 720, "height": 520 },
    "singleton": true
  }
}
```

## Fields

| Field | Needed | What it is, and the rule the OS checks |
| --- | --- | --- |
| `sdk` | Yes | The number `1` (not the text `"1"`). |
| `id` | Yes | The app's identity: 2 to 63 characters of `a-z`, `0-9`, dot and dash, starting with a letter or digit, without `__`. Its data, its folders and its publisher key are tied to it. |
| `name` | Yes | One line of 1 to 48 characters, with no invisible characters. Reserved, whatever the case, spaces or punctuation: Autonomi, Autonomi OS, OS, Settings, Wallet, System, App Store. |
| `version` | Yes | 1 to 32 letters, digits, dots, plus signs or dashes, starting with a letter or digit. Only dotted whole numbers (`1.2.10`) can be ordered, so only they are offered as updates. |
| `publisher` | Yes | One line of 1 to 48 characters, with no invisible characters. Shown beside the fingerprint of your key. The OS does not check it: your key is what identifies you. |
| `entry` | Yes | The path in the pack of the page the app starts from: an `.html` or `.htm` file. |
| `icon` | No | The path of the app's icon, shown in the Start Menu, the taskbar and the window's title bar when it is an AVIF, GIF, JPEG, PNG, SVG or WebP file of at most 512 KB; otherwise the OS shows a generic icon. |
| `adapter` | No | The path of a `.js` file the OS adds at the end of the entry page, after the page's own scripts: glue for an app whose page you would rather not change. |
| `permissions` | Yes | A list, `[]` for none: at most 64 entries, each key once. See [Permissions](/developers/apps/permissions/). |
| `window` | No | `defaultSize`: `width` and `height`, whole numbers from 100 to 4096, the window's first size. `lockAspectRatio`: `true` keeps the window's proportions when it is resized. `singleton`: `true` keeps one window; opening the app again brings it forward, and a file opened with it arrives as an `open-file` event. |
| `eval` | No | `true` if the app runs generated code (`eval`, `new Function`). The policy blocks it otherwise. |
| `wasm` | No | `true` if the app uses WebAssembly. The policy blocks it otherwise. |
| `bootstrap` | No | `{ "emscripten": true }` gives an Emscripten app a `Module.locateFile` that finds its files in the pack, and allows WebAssembly. `{ "idbfs": "memfs" }` keeps Emscripten's IDBFS in memory, since an app cannot use IndexedDB. |
| `catalogs` | No | Up to 32 catalogs of the app's own, each `{ "id", "title", "kind", "path" }`. See [Default catalogs](/developers/apps/catalogs/). |

Fields the OS does not know are left out of the manifest it keeps, without an error.

## Permission entries

Each entry of `permissions` is an object:

```json
{ "key": "internet.hosts", "hosts": ["api.example.com"], "reason": "Looks up the weather.", "required": true }
```

- `key`: one of the [permission keys](/developers/apps/permissions/#the-permissions).
- `reason`: at most 140 characters. The install screen shows it under the permission as "The app says: …". Always give one.
- `required`: `true` means the user cannot switch it off; they can only accept or deny the whole app. Use it only for what the app cannot work without.
- Options of some keys: `hosts` (`internet.hosts`), `types` (`files.types`), `quota` (`storage`), `suggested` (`files.folder`), and `chains` (`wallet.sign`, `wallet.transact`). An option on any other key is an error.

## Paths

Every path in the manifest, and every file in the zip, follows the same rules:

- relative to the root of the pack, with `/` between folders, and at most 256 characters;
- no `.` or `..` part, and none of `\ : * ? " < > |` or a control character;
- matched exactly, case included: `Icon.svg` is not `icon.svg`.

A pack holds at most 20,000 files and 2 GiB, and its `manifest.json` at most 256 KB.

## What the OS checks at install

The OS reads `manifest.json` after it has checked the pack's signature. It must be UTF-8 JSON (a byte order mark is allowed). When a field breaks a rule, the install fails with every problem at once, for example:

```text
The app in that file cannot be installed: manifest.json: id must be 2 to 63 characters of a-z, 0-9, dot or dash, starting with a letter or digit; name "App Store" is reserved
```

Every file the manifest names (`entry`, `icon`, `adapter` and each catalog's `path`) must be in the pack:

```text
manifest.json names files that are not in the pack: "icon.png"
```

`pack.mjs build` runs the same checks before it signs. The OS's word is final: its folder check for `files.folder` is stricter than the tool's.

## Choosing an id

- No one registers ids. What ties an id to you is your key: in each browser, the first pack installed with an id pins its key, and a pack of that id signed with another key cannot replace it ("Notes is already installed from a different publisher.").
- The ids of the apps that come with the OS are taken: a pack with one of them must be signed with the OS's own key ("… comes with the OS, and this pack is signed by another publisher."). They are `automusic`, `autotube`, `classicube`, `cube-racer`, `dbviewer`, `dx-ball`, `kiwi-irc`, `monaco`, `paint`, `penguin-glide`, `pinball`, `ruffle`, `sandspiel`, `snake`, `supertux`, `tic80`, `tinymce` and `vim`.
- An id in the form of a domain you own, such as `com.example.notes`, keeps clear of other people's. This is a convention, not a rule of the OS.
- The app's window process is `app-<id>`: `?app=app-com.example.notes` in the OS's address opens the installed app.
