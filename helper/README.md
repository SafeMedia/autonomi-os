# Autonomi OS local helper

`autonomi-os` runs Autonomi OS on your own computer. It downloads the OS from
the Autonomi network in signed parts, keeps them on your disk, serves the OS at
**http://127.0.0.1:27156** and opens your browser there. Later starts work
offline from what is kept. It only reads from the network: it holds no wallet,
and uploads are still paid from the wallet in your browser, the price shown
first.

## Use

```sh
autonomi-os                 # fetch what is new, serve the OS, open the browser
autonomi-os status          # what the running helper is doing
autonomi-os update          # ask it to look for new releases now
autonomi-os paths           # where it keeps its files
autonomi-os --help
```

The first start opens a progress page; the OS opens by itself once its first
parts are there (about 40 MB), and the rest (the programs, then the shipped
apps' packs) follows while you use it. A program opened before its part has
arrived waits for it. Later starts show the same page while the helper looks
for a newer release for a few seconds, then open the newer one or the copy on
your disk.

Files and settings you keep in the OS live in your browser, under the address
`http://127.0.0.1:27156`. That is why the port never changes, and why
`localhost` is sent to `127.0.0.1`.

Stop it with Ctrl-C. Start it again with the same command.

## With Docker, without installing anything

```sh
docker run -d --name autonomi-os -p 127.0.0.1:27156:27156 -v autonomi-os-data:/data safemedia/autonomi-os-helper:0.1.3
```

then open http://127.0.0.1:27156. The image (`safemedia/autonomi-os-helper`
on Docker Hub, for x64 and ARM64 hosts, Docker Desktop included) fetches the
OS from the network into the `autonomi-os-data` volume and serves it;
`docker logs -f autonomi-os` shows the download and
`docker exec autonomi-os autonomi-os status` says where it stands. Keep the
port 27156 on both sides of the mapping. `docker compose up -d --build` in
this folder builds the same image from source instead of pulling it.

The OS alone, as a fixed snapshot that needs no network to start: the image
`safemedia/autonomi-os` holds a build of the OS served by Caddy at `/` with
the headers the OS needs (`online/docker/hosted/`).
`docker run -d -p 127.0.0.1:8080:80 safemedia/autonomi-os:2026.11.30.4`, then
http://127.0.0.1:8080.

To serve a build of the OS you made yourself (`yarn build` in `online/`, with
`PACK_SIGNING_KEY`), as it is: `autonomi-os serve-dir <folder>`.

## What it does, and does not

- **Releases.** A pointer on the network (its address is compiled in) names the
  current release manifest, signed with the project's key (two public keys are
  compiled in: the pack signing key and a backup). The manifest lists each
  part's address, size and SHA-256; a part that does not match is thrown away.
  A manifest with a lower serial than one already seen is refused, so a stolen
  pointer key cannot send anyone back to an old release; past its date, the
  helper says it cannot confirm it is current.
- **Updates.** At each start with a release on this computer, the helper
  first asks the network for the newest release, for up to 15 seconds, while
  the browser shows the progress page. A newer one is downloaded there and
  opens as soon as its first parts are in place; the programs and the shipped
  apps follow while you use it, as at the first start. Without the network,
  when the pointer does not answer in time, or when those first parts take
  longer than two and a half minutes, the copy on this computer opens and the
  newer release goes on downloading. While the helper runs, it looks again
  every six hours and when `autonomi-os update` asks; after a check that
  failed, again after a minute, then after two, four and so on up to half an
  hour. A newer release found then is downloaded beside the one served and
  takes its place as soon as it is complete: the status says so, and
  reloading the tab opens it. A tab still open on the earlier release keeps
  working: the files only that release has (its build's own scripts) are
  still served from its folder, which is removed at the next start. What a
  new release shares with the one served (a part or a pack with the same
  SHA-256) is linked from it, or copied where the disk cannot link, rather
  than fetched again. A connection that reached no peer of the network is
  dropped and dialed afresh. A newer helper build for this platform is
  fetched, checked and swapped in for the next start, unless a package
  manager installed the helper, in which case it prints that manager's
  command. `--no-self-update` turns this off.
- **Gateway.** The OS can read the network through the helper, on the same
  origin: `GET /__autonomi/data/<address>` (whole or by `Range`) and
  `GET /__autonomi/pointer/<address>`. The native client reaches nodes a browser
  cannot. What it fetches goes out as plain data (`application/octet-stream`,
  `nosniff`, `attachment`) and never renders as a page on the OS's origin.
- **Only this computer.** It listens on 127.0.0.1. Every request must name a
  loopback host (`127.0.0.1`, `localhost`, `::1`), which keeps DNS-rebinding
  pages out; calls to `/__helper/` and `/__autonomi/` from another origin are
  refused; no CORS headers are ever sent; the one call that changes anything
  (`POST /__helper/update`) needs the secret the helper keeps in its folder.
  `--host 0.0.0.0` exists for containers and is unsafe anywhere else.
- **No wallet, no uploads, no tracking.** It dials out to the network's nodes
  and to nothing else.

## Folders

`AUTONOMI_OS_HOME` when set, else `%LOCALAPPDATA%\Autonomi OS` (Windows),
`~/Library/Application Support/Autonomi OS` (macOS) or
`~/.local/share/autonomi-os` (Linux):

| Path | What |
| --- | --- |
| `releases/<version>/manifest.json`, `root/` | A release's manifest and the OS's files |
| `releases/<version>/parts/` | Each part's SHA-256 once it is in place, and the files it put there |
| `current` | The release served, which a start opens unless a newer one comes in time |
| `seen.json` | The highest serial seen per kind |
| `secret` | The per-install secret for `POST /__helper/update` |
| `helper/<version>/` | A downloaded helper build before it is swapped in |
| `peers/cache.json` | Peers met, dialed first next time |

## Build

Rust 1.95 or newer (`rust-toolchain.toml` pins 1.95.0), then
`cargo build --release`. The binary is `target/release/autonomi-os`. On Linux
and macOS the build needs `perl`, `make` and `cmake` (OpenSSL and the network
library are compiled from source).

For development: `--source <folder>` reads a release from a folder made by
`online/scripts/releaseParts.js` instead of the network, `--home <folder>`
keeps everything elsewhere, `verify <manifest.json>` checks a manifest,
`fetch <address>` and `pointer <address>` read the network. `PLAN.md` holds
the design and the progress.
