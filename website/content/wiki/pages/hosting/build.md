---
title: Get the build
description: Build the hosted OS from its source, signed with a pack key of your own, or copy the folder of an existing deployment.
---

## Build it

{{cloneIntro}} on Node **22.22+, 24.15+ or 26+** (`node -v`; an older Node stops `yarn install` with an "engine is incompatible" error).

```sh Build the hosted OS
{{clone}}
cd autonomi-os
yarn install
PACK_SIGNING_KEY=/path/to/pack-signing-key.json yarn build:hosted
```

`yarn build:hosted` is `yarn build` with `BASE_PATH=/autonomi-os`. It runs `yarn build:prebuild` first (the packs, the catalogs and the search indexes), takes about a minute, and writes the site to `out/`.

> [!IMPORTANT]
> **The key signs the packs.** Without `PACK_SIGNING_KEY` the build signs every pack with the development key and drops the Autonomi addresses from `packs/index.json`: such a build is for development and must never be published. Do not publish the output of plain `yarn build` under a sub-path either: it expects the root of a domain.

## Make a signing key

The packs of your build are signed with your key, once you have one:

```sh Make a pack signing key, once
yarn keys:generate --out /path/to/pack-signing-key.json
```

It writes a new Ed25519 key file that only you can read, never over a file that is there already, and refuses a path inside the repository. Keep it outside the repository, back it up, and never publish it. The file has the same format as the one the [pack tool](/developers/apps/packaging/#the-pack-tool) makes for an app of your own.

## Or copy a deployment

Copy the folder of an existing deployment: it is the same set of files.
