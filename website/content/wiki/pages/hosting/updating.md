---
title: Updating, domains and sub-paths
nav: Updating and paths
description: Replace the served folder with a new build and check it, and serve the OS at the root of a domain or under another sub-path.
---

## Updating

Rebuild the OS, replace the contents of the served folder with the new `out/`, and hard-reload the page. Then check it:

- The desktop shows its icons and wallpaper.
- File Explorer, Paint and a game such as Pinball open.
- The browser's Network tab shows no failed requests. A request to `/System/…` or `/Program Files/…` without `/autonomi-os` means a path is missing its prefix. (`/favicon.ico` at the root of the domain can be ignored.)

```sh Check the headers
curl -sI https://example.com/autonomi-os/ | grep -i cross-origin
curl -sI https://example.com/autonomi-os/ | grep -i cache-control
```

## Your own domain or sub-path

- **The root of a domain or subdomain:** no sub-path is needed. Build with `yarn build` instead of `yarn build:hosted`.
- **Another sub-path:** change `/autonomi-os` in the `build:hosted` script of {{repo:package.json}}, and in your server's configuration.
- **Link previews, the sitemap and the RSS feed** use the public address in `author.url` of {{repo:package.json}} and in {{repo:utils/constants.ts}} (`PACKAGE_DATA.author.url`).
