---
title: Publishing and updates
description: Upload the signed pack as a public file, and people install it by its Autonomi address or from an app catalog you publish. Updates are new uploads signed with the same key.
---

## Upload the pack

A pack is published by uploading its zip to the Autonomi network as a **public** file. Uploading costs a one-time payment in ANT, with a little ETH on Arbitrum One for the network's fee; reading it costs nobody anything. The upload is permanent: check the pack before it goes up (install it from the file, run `node pack.mjs verify`), since it cannot be deleted or changed.

**In Autonomi OS**, which shows the price before anything is paid:

1. Open Add files to Autonomi and choose the zip, a file of your computer or one in the OS; or right-click a file in the OS's File Explorer and choose Autonomi › Upload File.
2. Keep **Public** (a private file has no address others can read), press Upload to Autonomi, read the price ("Uploading costs …") and press Pay, then approve the payment in the wallet.
3. Copy the address the window shows. A file can be up to 1 GB this way.

**With Autonomi's command-line tool `ant`**, for a larger pack or a script: `ant file cost <zip>` gives the price, and `ant file upload <zip> --public` uploads it and prints its address. It pays from the wallet whose key it is given; see Autonomi's own documentation for installing `ant` and giving it a wallet.

> [!UNCLEAR]
> This site has not run `ant`: the two commands are those of Autonomi's documentation for `ant` 0.3, and its options may have changed since.

Then check the upload: install the pack in a fresh browser profile by its address (below), or download it back (`ant file download <address> -o check.zip`) and compare its SHA-256 with the zip's.

## Install by address

Share the address. People open the App Store and, under **Install from an Autonomi address** (an input whose placeholder is "Autonomi Address"), paste it and press Install. The App Store shows "Connecting to the Autonomi network…", "Finding the app on the Autonomi network…" and "Downloading the app from the Autonomi network: *x* of *y*", with Cancel, and then the install screen: your app's name, "*publisher* · key *fingerprint*", "Not in your app list: check the publisher key before installing", the version and size, "From the Autonomi network" with the address, and the permissions it asks for, each with its reason. Nothing is installed before Accept.

- The address must be the zip's own: not a pointer, not a catalog, not a private file. The box takes the 64 hexadecimal characters (a `0x` in front is allowed).
- The App Store downloads up to 2 GB, in ten minutes at most.
- Publish your key's fingerprint beside the address, so that people can compare it with the install screen's.

## App catalogs

An app catalog lists apps by address. People add it to their App Store once, and then see its apps, and their updates, under Imported apps.

**Make one in the OS's Catalog Crafter**: a new catalog of the kind Apps; Choose pack… fills in an app's id, version, publisher, SHA-256, size, key, icon and permissions from its pack file; give the pack's address; save. Then upload the catalog, or publish it at a lasting address (Publish at a lasting address), so that the people who added it get its new versions by themselves.

**People add it** in the App Store, under Imported apps: Add an app catalog, with its address (placeholder "Autonomi Address") and Add, or From a file…. The App Store warns that these apps do not come from Autonomi OS ("any of them might be malicious: install only what you trust"), and an install screen from a catalog says so again, with the publisher key to check.

### The format

A catalog the Catalog Crafter makes:

```json apps.json
{
  "version": 1,
  "kind": "apps",
  "title": "Example apps",
  "apps": [
    {
      "title": "Notes",
      "appId": "com.example.notes",
      "version": "1.2.0",
      "publisher": "Example Ltd",
      "source": { "address": "<the pack's 64-character address>" },
      "sha256": "<the zip's SHA-256>",
      "size": 48213,
      "publicKey": "<your 43-character public key>",
      "description": "Notes kept on this computer, published to Autonomi when you ask."
    }
  ]
}
```

A plain JSON array of entries works too, for a catalog written by hand: `[{ "id", "name", "version", "publisher", "autonomi" (the address), "sha256", "size", "publicKey", "description", "permissions", "icon" }]`.

| Field | Needed | What the App Store does with it |
| --- | --- | --- |
| `appId` (`id`) | Yes | The pack's id must match. |
| `title` (`name`) | Yes | The app's name in the list. |
| `version` | Yes | The pack must be this exact version. |
| `source.address` (`autonomi`) | Yes | Where the pack is downloaded from. |
| `publicKey` | For updates | The pack must be signed with it, and only a catalog that names the key of an installed app can offer that app's updates. |
| `sha256`, `size` | Recommended | The pack must match them; `size` also caps the download. |
| `publisher`, `description` | No | Shown in the list (`description` up to 1,000 characters). |
| `icon` | No | A `data:image/png`, `jpeg` or `webp` URL of up to 64 KB. |
| `permissions` | No | Shown in the list; the install screen shows what the pack itself asks for. |

A catalog file may hold up to 4 MB and 500 apps. An entry that fails a check is left out; of two entries with one id, the first counts. A catalog followed at a lasting address must be one the Catalog Crafter made, not a plain list.

## Updates

1. Raise `version`, in dotted whole numbers (`1.2.0` → `1.2.1`). A version such as `1.3.0-beta` cannot be ordered, so it is never offered as an update.
2. Build and sign with **the same key**.
3. Upload the new zip: it gets a new address. The old one stays readable for good.
4. Put the new address, version, SHA-256 and size in your catalog, and publish it again.

People who added the catalog see "Update *version*" on the app's row and in its details, and a notice, "*Name* *version* is ready to install from the App Store." (the OS looks 20 seconds after it starts, then every six hours). Update all updates several apps in a row, and stops at the install screen of an imported app, of one that asks for a new permission, or of one signed with a new key. Someone who installed by address alone hears of no update, unless a catalog they added lists the app; installing the new address by hand shows "Update 1.2.0 to 1.2.1".

An update keeps the app's settings, data folder, folders and storage limit, and the switches of the permissions that did not change. A new permission, or one that grew (more hosts, more file types, a larger quota), is marked "New" on the install screen, switched on until the user switches it off.

## Who can publish

Anyone with a key and a little ANT: there is no registration, and no review. The OS marks no other publisher's app as "Official"; people decide by your name, your key's fingerprint and where they found your app.

> [!UNCLEAR]
> The App Store's own list of apps, the one people see first, is built from the OS's source by its maintainers. No process for adding an app of another publisher to it is published yet: share your app by its address or a catalog.

## Uninstalling

Uninstalling an app ("Uninstall *Name*? Its app data, permissions and Start Menu entry are removed too.") removes its settings, its data folder, its switches, its pinned key and its folder grants. The files it saved in the user's folders stay, and so do its uploads, which are permanent. Afterwards the id is free for a pack signed with any key, in that browser.
