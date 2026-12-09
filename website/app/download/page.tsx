import type { Metadata } from "next";

import { ApproveBlock } from "@/components/ApproveCommand";
import { DownloadButton, PrimaryButton } from "@/components/Button";
import { CommandBox } from "@/components/CommandBox";
import { LocalSteps } from "@/components/LocalSteps";
import { PlatformProvider } from "@/components/PlatformContext";
import { PlatformPicker } from "@/components/PlatformPicker";
import type { Family } from "@/lib/platform";
import { DOWNLOADS, INSTALL_COMMANDS, INSTALL_COMMANDS_READY, LOCAL_VERSION, OS_URL, type PlatformId } from "@/site.config";

import styles from "./page.module.css";

export const metadata: Metadata = {
  title: "Download the local version",
  description:
    "The local version of Autonomi OS serves the OS from your computer and talks to the Autonomi network directly. Every platform, and its status.",
  alternates: { canonical: "/download/" },
  openGraph: { url: "/download/", title: "Download the local version · Autonomi OS" },
};

const PLATFORMS: { id: PlatformId; system: string; family: Family; arch: string; unix: boolean }[] = [
  { id: "macos-arm64", system: "macOS", family: "macos", arch: "Apple silicon", unix: true },
  { id: "macos-x64", system: "macOS", family: "macos", arch: "Intel", unix: true },
  { id: "windows-x64", system: "Windows", family: "windows", arch: "x64", unix: false },
  { id: "windows-arm64", system: "Windows", family: "windows", arch: "ARM64", unix: false },
  { id: "linux-x64", system: "Linux", family: "linux", arch: "x64", unix: true },
  { id: "linux-arm64", system: "Linux", family: "linux", arch: "ARM64", unix: true },
];

export default function DownloadPage() {
  return (
    <>
      <div className={`container ${styles.head}`}>
        <p className="eyebrow">Local version</p>
        <h1 className={styles.h1}>Download the local version</h1>
        <p className={styles.lead}>
          {INSTALL_COMMANDS_READY ? (
            <>
              A small helper, <code>autonomi-os</code> {LOCAL_VERSION}, that serves Autonomi OS from your computer and
              talks to the Autonomi network directly. Install it with one command, or take the file for your system
              below. The online version works without it.
            </>
          ) : (
            <>
              A small helper that serves Autonomi OS from your computer and talks to the Autonomi network directly. It
              is on its way: every platform below says where it stands. The online version works today.
            </>
          )}
        </p>
      </div>

      <section className="container" aria-labelledby="detected-title">
        <h2 id="detected-title" className="sr-only">
          Your system
        </h2>
        <PlatformProvider>
          <div className={`${styles.detectedPanel} reveal`}>
            <PlatformPicker
              showAllLink={false}
              soonText="Not available yet — try the online version, or come back soon."
            />
          </div>
        </PlatformProvider>
      </section>

      <section className={`container ${styles.section}`} aria-labelledby="platforms-title">
        <div className={styles.sectionHead}>
          <p className="eyebrow">Every platform</p>
          <h2 id="platforms-title">Six builds, one helper</h2>
        </div>
        <ul className={styles.platforms}>
          {PLATFORMS.map((p) => {
            const d = DOWNLOADS[p.id];
            return (
              <li key={p.id} className={`${styles.platform} reveal`}>
                <div>
                  <h3>{p.system}</h3>
                  <p className={styles.arch}>{p.arch}</p>
                </div>
                <DownloadButton url={d.url} label="Download" small />
                {INSTALL_COMMANDS_READY ? (
                  <CommandBox
                    code={p.unix ? INSTALL_COMMANDS.unix : INSTALL_COMMANDS.windows}
                    label={`Install on ${d.label}`}
                    prompt={p.unix}
                  />
                ) : null}
                <p className={styles.sum}>SHA-256 · {d.sha256 || "published with the release"}</p>
                {d.url ? <ApproveBlock family={p.family} /> : null}
              </li>
            );
          })}
          <li className={`${styles.platform} reveal`}>
            <div>
              <h3>Docker</h3>
              <p className={styles.arch}>x64 and ARM64, any system with Docker</p>
            </div>
            <CommandBox
              code="docker run -d --name autonomi-os -p 127.0.0.1:27156:27156 -v autonomi-os-data:/data safemedia/autonomi-os-helper"
              label="Run it, then open http://127.0.0.1:27156"
            />
            <p className={styles.sum}>safemedia/autonomi-os-helper on Docker Hub · the same helper, in a container</p>
          </li>
        </ul>
      </section>

      <section className={`container ${styles.section}`} aria-labelledby="what-title">
        <h2 id="what-title" className="sr-only">
          What the local version does, and why
        </h2>
        <div className={styles.two}>
          <div className={`${styles.card} reveal`}>
            <LocalSteps heading="What it does" />
          </div>
          <div className={`${styles.card} reveal`}>
            <p className="eyebrow">Why a helper</p>
            <h3>The browser reaches part of the network. The helper reaches it all.</h3>
            <p>
              In a browser tab, Autonomi OS reaches the network through the nodes that accept browser connections, so
              a file whose copies sit only on other nodes cannot be read from the tab. The helper will be a native
              program that talks to every node and answers the OS&apos;s reads on your own computer.
            </p>
            <p>It will only read: it holds no wallet, and uploads are still paid from your browser&apos;s wallet, the price shown first.</p>
          </div>
        </div>
      </section>

      <section className={`container ${styles.online}`} aria-labelledby="online-title">
        <div className={`${styles.onlineInner} reveal`}>
          <div>
            <h2 id="online-title">The online version needs nothing.</h2>
            <p>No download, no account: open it in your browser and it runs.</p>
          </div>
          <PrimaryButton href={OS_URL}>Try Autonomi OS now</PrimaryButton>
        </div>
      </section>
    </>
  );
}
