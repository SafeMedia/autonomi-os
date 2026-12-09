---
title: Docker and Caddy
description: Run the website and the OS behind Caddy with this site's Docker setup, which gets and renews the certificate, or run the OS alone from its image on Docker Hub.
---

## The website and the OS

This website ships a `docker-compose.yml` that runs Caddy with the website at `/` and the OS's build mounted read-only at `/autonomi-os/`. Caddy gets the certificate and renews it. On the Docker host, in the website's folder:

```sh Start the site
cp .env.example .env
# set SITE_DOMAIN, ACME_EMAIL and OS_BUILD_DIR in .env
docker compose up -d --build
```

- **DNS:** an A record (and AAAA, for IPv6) for `SITE_DOMAIN` pointing at the host.
- **Ports 80 and 443** open to the internet: Let's Encrypt checks the domain on port 80 before it issues the certificate.
- **Behind Cloudflare:** keep the record DNS-only (the gray cloud) while the first certificate is issued; after that the proxy can be turned on with SSL mode "Full (strict)". The `.mjs` type and the two headers come from the origin, so nothing needs setting at Cloudflare. One setting helps a deploy reach returning visitors at once: Cloudflare tells browsers to keep scripts, images and zips for 4 hours whatever the origin says, unless **Caching › Configuration › Browser Cache TTL** is **Respect Existing Headers**. The OS asks for its app bootstrap by a new address at each build, so apps never meet an old one either way.

## The OS alone

Just the OS, with no site around it: the image `safemedia/autonomi-os` on Docker Hub holds a build of the OS served by Caddy at `/` with the headers of [Serve it](/developers/hosting/serve/), for x64 and ARM64. Nothing is fetched from the network to start it.

```sh Run the OS alone
docker run -d -p 127.0.0.1:8080:80 {{osImage}}
```
