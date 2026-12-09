---
title: Serve it
description: Three settings are required and two are for speed, with the parts of a Caddy and an nginx configuration that serve the OS.
---

## The settings

Three things are required, two are for speed:

| What | Value | Why |
| --- | --- | --- |
| Content-Type of `.mjs` | `text/javascript` | Required. pdf.js 5 is loaded as a module, and browsers refuse a module of any other type. |
| `Cross-Origin-Opener-Policy` | `same-origin` | Required for cross-origin isolation, with the next one. The OS loads without them; Chess then uses its single-threaded engine. |
| `Cross-Origin-Embedder-Policy` | `credentialless` | See the line above. |
| `/autonomi-os` | `301` to `/autonomi-os/`, with the query | Required. The relative paths some games use resolve only with the trailing slash, and a link that opens an app (`?app=autotube&address=…`) needs its query kept. |
| `Cache-Control` of `/autonomi-os/_next/static/` | `public, max-age=31536000, immutable` | Speed. These files are named by their hash and never change. |
| `Cache-Control` of every other file | `no-cache` | So that a new deploy shows on the next load: the page, and the files a build changes without renaming them. A CDN in front keeps its copy but asks the server before serving it. |

## Caddy

The part of this website's `Caddyfile` that serves the OS, with the build in `/srv/autonomi-os`:

```caddyfile Caddyfile
{{caddyfile}}
```

## nginx

The same for nginx, with the build in `/srv/autonomi-os`. Without a `map`, a `location` of its own for the cache headers would need the other headers repeated, since nginx does not inherit `add_header` into a block that sets its own.

```nginx nginx.conf
{{nginx}}
```
