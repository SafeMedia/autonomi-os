---
title: Host Autonomi OS yourself
nav: Overview
description: The OS is a folder of static files, with no database and no server code. Build it, serve it with three settings, and it runs on your own domain.
---

## What you serve

A hosted build of Autonomi OS is a folder of static files, about 250 MB in some 1,300 files, served at the sub-path `/autonomi-os/`. The OS is a single page that reads `?app=` and its own files. Nothing runs on the server: any web server that serves files and sets a few headers will do.

The OS runs in the visitor's browser, and so do its apps: an app published for it never runs on your server.

1. [Get the build](/developers/hosting/build/): build the OS from its source, signed with your own key, or copy an existing deployment's folder.
2. [Serve it](/developers/hosting/serve/): the headers and the redirect it needs, with examples for Caddy and nginx.
3. [Docker and Caddy](/developers/hosting/docker/): this website's own setup, which gets and renews the certificate.
4. [Updating, domains and sub-paths](/developers/hosting/updating/): a new build, the checks after it, and other places to serve it.

## Where things are

- {{repo:packs/}} and {{repo:scripts/buildPacks.js}}: the apps that come with the OS, as packs, and how the build makes, checks and signs them. To make an app of your own, see [Building apps for Autonomi OS](/developers/apps/).
- {{repo:public/catalogs/}}: the catalogs that come with the OS (videos, music, games, programs, systems, documents, Flash, addresses).
- {{repo:package.json}}: the build's scripts, `build`, `build:hosted` and `keys:generate` among them.
- The local version: a small helper that serves the OS from your own computer, at `http://127.0.0.1:27156`, and talks to the network directly. See [Download](/download/).
