## 🌌 **autonomi_os** 🌌

## _Decentralized operating system for the Autonomi Network_

### Feature Overview

Coming soon

### Getting Started

#### Requirements

- [Node.js](https://nodejs.org/en/download/) 22.22.2+, 24.15+ or 26+
- [Yarn](https://classic.yarnpkg.com/) 1.x
- [MetaMask](https://metamask.io/) in the browser, only needed to sign in

#### Development

`build:prebuild` generates the file system and search indexes the app loads at startup, so re-run it after adding or removing files in `public/`.

```sh
yarn install
yarn build:prebuild
yarn dev
```

Open http://localhost:3000. Changes to the code reload automatically.

`yarn build:prebuild` builds the file and search indexes from `public/`. They
are not kept in git, so run it after cloning and again whenever files under
`public/` change.

#### Production

```
yarn build
yarn serve
```

Open http://localhost:3000. The site is exported to `out/`.

This build is for the root of a domain. The build for
`safemedia.com/autonomi-os` is `yarn build:hosted`; see
[HOSTING_PLAN.md](HOSTING_PLAN.md).

#### Checks

| Command          | What it runs                                                                                                    |
| ---------------- | --------------------------------------------------------------------------------------------------------------- |
| `yarn test`      | Unit tests (Jest)                                                                                               |
| `yarn lint`      | Oxlint                                                                                                          |
| `yarn stylelint` | Stylelint, for the styled components                                                                            |
| `yarn prettier`  | Prettier, formatting every file                                                                                 |
| `yarn e2e`       | End-to-end tests (Playwright). Run `yarn playwright install` once first. It starts the dev server on port 3000. |

Committing runs Prettier, Stylelint and Oxlint on the staged files.

#### Docker

```
yarn docker:build
yarn docker:run
```

Open http://localhost:3000.

### Autonomi Network

Network access uses the
[Autonomi Browser SDK](https://github.com/WithAutonomi/ant-browser-sdk)
(`@withautonomi/ant-browser-sdk`), which connects the browser directly to
Autonomi nodes. It is pinned to version 0.1.5. The SDK is experimental, so
keep the version pinned and upgrade it on purpose; its media service worker,
`public/autonomi-stream-sw.js`, is a byte-for-byte copy of the one in its
`dist/` and must be copied again with every upgrade.
