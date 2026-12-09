import { Fragment } from "react";

import { PrimaryButton, SecondaryButton } from "@/components/Button";
import { FeatureSection } from "@/components/FeatureSection";
import { InstallCommand } from "@/components/InstallCommand";
import { LocalSteps } from "@/components/LocalSteps";
import { PlatformProvider } from "@/components/PlatformContext";
import { PlatformPicker } from "@/components/PlatformPicker";
import { FEATURES } from "@/content/features";
import { INSTALL_COMMANDS_READY, OS_URL } from "@/site.config";

import styles from "./page.module.css";

export default function Home() {
  return (
    <>
      { }
      <section className={styles.hero} aria-labelledby="hero-title">
        <div className={`container ${styles.heroText}`}>
          <p className="eyebrow">A desktop for the Autonomi network</p>
          <h1 id="hero-title" className={styles.h1}>
            Your computer, on a network that <span className="gradient-text">never forgets.</span>
          </h1>
          <p className={styles.lead}>
            Autonomi OS is a full desktop that runs in a browser tab: windows, files, a store of apps, players, games,
            tools. Your files and apps live on the Autonomi network — paid for once, stored for good, readable by anyone
            you give the address to — and everything else stays in your browser. Nothing to install.
          </p>
          <div className={styles.actions}>
            <PrimaryButton href={OS_URL}>Try Autonomi OS now</PrimaryButton>
            <SecondaryButton href="#features" arrow="↓">
              See what it does
            </SecondaryButton>
          </div>
        </div>
      </section>

      { }
      <section id="download" className={styles.install} aria-labelledby="install-title">
        <div className="container">
          <PlatformProvider>
            <div className={`${styles.panel} reveal`}>
              <div className={styles.installText}>
                <p className="eyebrow">Run it locally</p>
                <h2 id="install-title">Or run it from your own machine</h2>
                <p>
                  The local version is a small helper that serves Autonomi OS from your computer at a fixed address and
                  talks to the network directly, so it works offline from its cache and loads faster. It is on its way;
                  the online version works today.
                </p>
                <PlatformPicker />
              </div>
              <div className={styles.aside}>{INSTALL_COMMANDS_READY ? <InstallCommand /> : <LocalSteps />}</div>
            </div>
          </PlatformProvider>
        </div>
      </section>

      { }
      <div id="features" role="region" aria-label="Features">
        <div className={`container ${styles.featuresHead}`}>
          <p className="eyebrow">What it does</p>
          <h2>Everything here runs in one browser tab.</h2>
          <p>Every app below runs inside Autonomi OS, in the tab. Open it and try any of them.</p>
        </div>
        {FEATURES.map((feature, i) => (
          <Fragment key={feature.slug}>
            {i > 0 ? (
              <div className="container" aria-hidden="true">
                <div className={styles.divider} />
              </div>
            ) : null}
            <FeatureSection feature={feature} index={i} />
          </Fragment>
        ))}
      </div>

      { }
      <section className={styles.closing} aria-labelledby="closing-title">
        <div className="container">
          <div className={`${styles.closingInner} reveal`}>
            <p className="eyebrow">Autonomi OS</p>
            <h2 id="closing-title">Open it. Nothing to install.</h2>
            <p>A desktop, a store of apps and your files, in one browser tab.</p>
            <PrimaryButton href={OS_URL}>Try Autonomi OS now</PrimaryButton>
          </div>
        </div>
      </section>
    </>
  );
}
