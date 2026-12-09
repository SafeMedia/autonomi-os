# Autonomi OS website

The showcase website for Autonomi OS, with the OS itself served at
`/autonomi-os/`. The website is a Next.js static export (`out/`); the OS is the
hosted build of `../online` (`online/out`). In production one Caddy container
serves both and gets the HTTPS certificate.

`PLAN.md` keeps the brief and the progress, `DESIGN.md` the design,
`CONTENT.md` the words and the screenshots. Settings (the OS's address, the
download links, the install commands) are in `site.config.ts`.

## Local development

```sh
npm install
npm run dev            # http://localhost:3100
```

**The developer wiki** (`/developers/`) is written in Markdown, one file per page, in
`content/wiki/pages/`, ordered by `content/wiki/wiki.json`; the Agent Skill's own
files (the pack tool, the example packs, `os.d.ts`) are in `content/skill/`.
`npm run wiki` (which `dev` and `build` run first) parses the pages, checks every
link and anchor, and writes `.wiki/pages.json` (what the pages render), the search
index, each page as Markdown, the skill and its zip under `public/developers/`, and
`public/llms.txt`, `public/llms-full.txt` and `public/sitemap.xml`. These are
generated: edit the sources and run it again. `PLAN.md` (Decisions) has the
details.

`npm run build` writes the export to `out/` and checks it (`scripts/sweep.mjs`: nothing in it may name this machine or hold a text of `~/autonomi-build/private/forbidden-texts.txt`, a file kept outside the repository); `npm run typecheck` and
`npm run lint` check the code. Both `dev` and `build` first run
`scripts/placeholders.mjs`, which writes `public/screenshots/<slug>.svg` for a
screenshot whose `.webp` is not there yet (it never overwrites a file).
`npm run og` regenerates `public/og.png`.

`npm run credits` rewrites `content/credits.json`, the generated part of the
credits page: the software inside the OS (the OS's `public/CREDITS.md`), what
comes with it (its starter catalogs) and each song's credit line (the music
research ledgers). It reads the OS beside this folder (`--os <folder>`) and the
ledgers (`--music-ledgers <folder>`, kept outside both repositories); run it
after the OS's credits or catalogs change. The file is committed, so the site
builds without them.

**The OS in `next dev`.** The site's "Try it" buttons go to `/autonomi-os/`.
In development only, that path is rewritten to a preview of the OS's hosted
build, at `http://127.0.0.1:3002` unless `NEXT_PUBLIC_OS_PREVIEW` names
another. Start the preview from `../online`, after building the OS (next
section):

```sh
PREVIEW="$(mktemp -d)"; ln -s "$PWD/out" "$PREVIEW/autonomi-os"
node_modules/.bin/serve --symlinks -l tcp://127.0.0.1:3002 "$PREVIEW"
```

## Building the OS first

The website does not contain the OS. Build it in `../online` (Node 22.22+,
24.15+ or 26+):

```sh
cd ../online
yarn install
PACK_SIGNING_KEY="$HOME/autonomi-keys/pack-signing-key.json" yarn build:hosted
```

That writes `online/out` (about 250 MB, 1,300 files) for the sub-path
`/autonomi-os`. Without `PACK_SIGNING_KEY` the build is a development build that
must never be published (`online/HOSTING_PLAN.md`).

## Docker on the server

On the Docker host, with this folder and the OS's build on it:

1. `cp .env.example .env` and set the variables:
   - `SITE_DOMAIN`: the domain, such as `safemedia.com`.
   - `ACME_EMAIL`: the address Let's Encrypt writes to. **Required**: Caddy
     refuses to start with it empty.
   - `OS_BUILD_DIR`: the folder of the OS's build, relative to this folder or
     absolute (default `../online/out`).
   - `DOWNLOADS_DIR`: the folder of the local version's builds (default
     `./downloads`; below, "The local version's downloads").
2. DNS: an A record (and an AAAA record for IPv6) for `SITE_DOMAIN` pointing at
   the host.
3. Open ports 80 and 443 (TCP, and UDP 443 for HTTP/3). Let's Encrypt checks
   the domain on port 80 before issuing the certificate.
4. Start it:

   ```sh
   docker compose up -d --build
   ```

Caddy gets the certificate on the first request and renews it by itself; it
keeps its certificates in the `caddy_data` volume, so rebuilds do not ask for
new ones.

**Behind Cloudflare:** keep the record DNS-only (grey cloud) while the first
certificate is issued. After that the proxy can be turned on, with SSL mode
"Full (strict)". The `.mjs` type and the two cross-origin headers come from
the origin, so Cloudflare needs no settings for them.

## A small server that pulls instead of building

A 1 GB droplet serves the site well but cannot build it (`next build` is
killed for lack of memory). `docker-compose.hub.yml` runs the site from Docker
Hub instead: `safemedia/autonomi-os-website` (this site on Caddy, built here
and pushed) and `safemedia/autonomi-os-hosted` (the OS's hosted build as
files), which it copies into a volume at every start; nothing else goes to
the server. On a fresh Ubuntu 24.04 server booted with
`examples/cloud-init.yml` (Docker CE, the firewall for 22, 80 and 443, 2 GB of
swap, unattended security updates):

```sh
mkdir -p /opt/autonomi-os-website && cd /opt/autonomi-os-website
# docker-compose.hub.yml from this folder, and .env with SITE_DOMAIN and ACME_EMAIL
# (the downloads: copy downloads/ here, or set DOWNLOADS_DIR)
docker compose -f docker-compose.hub.yml pull
docker compose -f docker-compose.hub.yml up -d
```

Test it by IP first with `SITE_DOMAIN=:80` in `.env`; then point the DNS at
the server (behind Cloudflare: DNS-only, the grey cloud, until the first
certificate is issued), set `SITE_DOMAIN` to the domain and run `up -d`
again. A new version of the site or of the OS is a new image: `pull`, then
`up -d`.

## Updating

- **The OS:** rebuild it (above) and the container serves the new files, since
  the folder is mounted, not copied: no image rebuild. One catch: a bind mount
  follows the folder itself, and the OS's build deletes `out/` and makes it
  again, so a container started before the rebuild still sees the old, deleted
  folder. Either run `docker compose restart web` after the rebuild, or point
  `OS_BUILD_DIR` at a folder of its own and copy into it, which needs no
  restart:

  ```sh
  rsync -a --delete ../online/out/ /srv/autonomi-os-build/
  ```

  Then hard-reload the page in the browser.
- **The website:** after changing it, rebuild the image:
  `docker compose up -d --build`.
- **Caddy:** its image is pinned to a digest in the `Dockerfile`; a new Caddy
  is a new digest there (below, "What the container may do"), then
  `docker compose up -d --build`.
- **A server that pulls** (`docker-compose.hub.yml`): push the new image
  under a version tag, set that tag in the server's `.env`
  (`OS_HOSTED_IMAGE=safemedia/autonomi-os-hosted:<version>`,
  `WEBSITE_IMAGE=safemedia/autonomi-os-website:<version>`), then
  `docker compose -f docker-compose.hub.yml pull` and `up -d`: Compose
  recreates what changed, and the copy job runs again for a new OS. A
  version tag says exactly what runs, where `latest` moves with each push;
  in a zsh script, write a tag as `"${IMG}:latest"`, with the braces, as
  zsh reads `$IMG:l…` as a modifier of `$IMG`. Check that the page names
  a chunk of the new build. Behind a CDN, do not request a new build's
  files before the copy job has run: a 404 is cached at the edge for a
  while, and until 2026-11-30 the Caddyfile put the year-long immutable
  header on such a 404 as well (it now goes only on files that exist).

## The local version's downloads

The download page and the one-line installers (`/install.sh`, `/install.ps1`)
come from the files in `downloads/`: `autonomi-os-<version>-<platform>.tar.gz`
for macOS and Linux and `.zip` for Windows, built from `../helper/`. After
adding or replacing files there, run `npm run downloads`, which hashes them and
writes `content/downloads.json` and the two installers, then rebuild the site.
Caddy serves the folder at `/downloads/` (`DOWNLOADS_DIR` in `.env`, default
`./downloads`); the files themselves are never committed.

## Checking

```sh
curl -I https://DOMAIN/autonomi-os/        # Cross-Origin-Opener-Policy: same-origin
                                            # Cross-Origin-Embedder-Policy: credentialless
curl -I https://DOMAIN/autonomi-os         # 301 to /autonomi-os/
curl -sI "https://DOMAIN/autonomi-os/Program%20Files/PDF.js/pdf.min.mjs" \
  | grep -i content-type                   # text/javascript
```

Then open the OS: the desktop shows its icons and wallpaper; File Explorer,
Paint and a game such as Pinball open; the browser's Network tab shows no
failed requests.

## Logs

```sh
docker compose logs -f web      # Caddy: requests, certificates, errors
docker compose ps               # whether it is running
```

## What the container may do

The site is static files, so the container runs with as little as serving
needs; a flaw in Caddy, or a request that abuses one, is then contained in it.
The limits are in `Caddyfile`, `Dockerfile` and `docker-compose.yml`:

- **No admin API** (`admin off` in the Caddyfile): Caddy's local port 2019,
  through which a process in the container could change the running
  configuration, stays closed. The configuration comes from the Caddyfile
  alone, so `caddy reload` does not work; a change takes
  `docker compose up -d --build`.
- **A pinned Caddy** (`FROM caddy:2-alpine@sha256:…` in the Dockerfile): every
  build gets exactly that Caddy (v2.11.9 today), not whatever the tag points
  at on the day. To update Caddy, look up the new digest and put it there,
  then rebuild:

  ```sh
  docker buildx imagetools inspect caddy:2-alpine | head -2   # the index digest
  ```

  Check Caddy's releases now and then; the update is a deliberate change.
- **A read-only root filesystem** (`read_only: true`): nothing in the
  container can change its files, the Caddyfile and the site included. Caddy
  writes only its certificates and state, to the `caddy_data` and
  `caddy_config` volumes, and temporary files to a `tmpfs` at `/tmp`.
- **One capability** (`cap_drop: ALL`, `cap_add: NET_BIND_SERVICE`): of the
  root user's powers the process keeps only binding ports 80 and 443.
- **No new privileges** (`no-new-privileges:true`): nothing in the container
  can gain more than it started with, setuid binaries included.

The OS, served from the `/srv/autonomi-os` mount, runs in the visitor's
browser, not on the server: an app published for it never runs in the
container, and the container has nothing to run it with.

After a change to any of these, start the stack on your own machine first: a
limit that is too tight shows as Caddy not starting (`docker compose logs web`).
To see the limits on a running container:

```sh
docker compose exec web wget -qO- http://localhost:2019/config/   # Connection refused
docker compose exec web touch /srv/x                             # Read-only file system
docker compose exec web grep -E '^(CapEff|NoNewPrivs)' /proc/1/status
# CapEff: 0000000000000400 (NET_BIND_SERVICE only); NoNewPrivs: 1
```

## Files

| File | What it is |
| --- | --- |
| `Dockerfile` | Stage 1 (`node:24-alpine`) builds `out/`; stage 2 (`caddy:2-alpine`, pinned to a digest) serves it |
| `Caddyfile` | The site at `/`, the OS at `/autonomi-os/` with its headers, the downloads at `/downloads/`; `admin off` |
| `docker-compose.yml` | One service, ports 80/443, Caddy's volumes, the OS and the downloads mounted read-only, the container's limits |
| `.env.example` | `SITE_DOMAIN`, `ACME_EMAIL`, `OS_BUILD_DIR`, `DOWNLOADS_DIR` |
| `examples/nginx.conf` | The same headers for nginx (shown on `/developers/hosting/serve/`) |
| `site.config.ts` | `OS_URL`, `DOWNLOADS`, `INSTALL_COMMANDS`, `INSTALL_COMMANDS_READY` |
| `content/features.ts` | The 18 feature sections and the help sections they come from |
| `content/credits.ts` | The credits page's own words: built on, the packs, the models, this website |
| `downloads/`, `scripts/downloads.mjs`, `content/downloads.json` | The local version's builds, what lists them and writes `public/install.sh` and `public/install.ps1` (`npm run downloads`) |
| `content/credits.json`, `scripts/credits.mjs` | The generated part of the credits page, and what makes it (`npm run credits`) |
| `public/robots.txt` | Names `https://safemedia.com`: change it with `SITE_URL` |
| `content/wiki/` (`wiki.json`, `pages/`), `content/skill/` | The developer wiki's pages and the Agent Skill's own files: the one source of `/developers/`, the skill, `llms.txt` and `llms-full.txt` |
| `scripts/wiki.mjs`, `scripts/wiki/` | What turns them into `.wiki/pages.json` and the generated files of `public/` (`npm run wiki`); `siteUrl` in `wiki.json` names `https://safemedia.com` for the sitemap and the agents' files |
| `app/developers/`, `components/wiki/`, `lib/wiki.ts` | The wiki's home and pages, its layout (sidebar, search, breadcrumbs, table of contents) and its Markdown renderer |
