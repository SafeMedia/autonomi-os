# Autonomi OS

A desktop operating system that runs in the browser and keeps its files and
apps on the Autonomi network.

- `online/` — the OS itself (Next.js). `yarn install`, then `yarn build:hosted`
  writes the site to `out/`; `online/README.md` has the details.
- `helper/` — the local version: a Rust program that downloads the OS release
  from the network, serves it on `http://127.0.0.1:27156` and acts as a local
  gateway to the network; `helper/README.md`.
- `website/` — the showcase website and the Docker/Caddy setup that hosts it
  together with the OS; `website/README.md`.

The helper's builds for the six platforms come from the workflow in
`.github/workflows/release.yml` (run it by hand, or push a `v*` tag for a
release with the archives attached; it does not run on ordinary pushes). The
OS's tests run from `.github/workflows/tests.yml` by hand. Two images are on
Docker Hub: `safemedia/autonomi-os-helper` (the local version in a container)
and `safemedia/autonomi-os` (the OS alone, served by Caddy).

Autonomi OS is open source under the MIT licence (`online/LICENSE`); the
third-party components it ships are listed with their licences in
`online/public/CREDITS.md`.
