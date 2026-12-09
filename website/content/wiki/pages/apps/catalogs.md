---
title: Default catalogs
nav: Default catalogs
description: Catalogs are lists of files on the network that apps show. An app can bring its own, which it shows until the user makes or picks one, and the user can hide them.
---

## Catalogs in the OS

In Autonomi OS, a catalog is a JSON file that lists files on the Autonomi network (videos, songs, games, apps, addresses) for an app to show. People make them in the OS's Catalog Crafter, keep them in their folders, upload them and share them. The OS's own media apps show the catalogs that come with the OS until the user picks their own.

An app can do the same with **default catalogs**: catalogs of its own, files of its pack listed in its manifest, which it shows before the user has made or chosen any, until the user hides them. They need no permission.

## In the manifest

```json
"catalogs": [
  { "id": "starter-songs", "title": "Songs to start with", "kind": "music", "path": "catalogs/starter.json" }
]
```

| Field | Rule |
| --- | --- |
| `id` | 1 to 64 characters of `a-z`, `0-9` and dash, once in the manifest. |
| `title` | One line of at most 80 characters. |
| `kind` | A catalog kind as the Catalog Crafter names them (`"music"`, `"videos"`, one of the app's own): a lower-case letter, then 1 to 39 letters, digits or dashes. |
| `path` | The pack path of the catalog's `.json` file, which the pack must hold. |

Up to 32 catalogs. The signature covers them like any file, and an update of the app brings their new versions.

## In the app

- `os.catalogs.defaults()` answers the app's default catalogs: `[{ id, title, kind, text, hidden, from, address? }]`, where `text` is the catalog file's JSON as text, `hidden` whether the user hid it, `from` either `"os"` (catalogs the OS has for the app's id, which only the OS's own apps have) or `"pack"`, and `address`, for one of the OS's, its lasting address on the Autonomi network (a pointer the OS moves to each new version), to share it with `os.share.open({ playlist: address, title })`. A file that is not JSON, or is larger than 16 MB, is left out.
- `os.catalogs.hide(id)` and `os.catalogs.show(id)` hide one or show it again; both answer `{ ok: true }`, or `not-found` for an id that is not one of the app's. The user can do the same in the app's details in the App Store.
- `os.catalogs.onChange(listener)` calls `listener({ hidden })` with the ids hidden now, whenever they change (here, in the App Store, in another window or tab), and returns the function that stops it.
- `os.catalogs.edit(handle)`, after a user gesture, opens the OS's Catalog Crafter at a catalog file the app holds a handle to (a `.json` file from `pick.open`, `fs.create` or a folder's `fileHandle`), under the permission `fs.read` needs for that handle. Any other file answers `denied`.

```js
const catalogs = (await os.catalogs.defaults()).filter((catalog) => !catalog.hidden);
const lists = catalogs.map((catalog) => ({ ...catalog, items: JSON.parse(catalog.text) }));
```

The OS checks only that a pack's catalog is JSON: what is inside it is for the app to read. A default catalog is read-only. What the user changes belongs in the user's own catalog, a file in a folder the app holds.
