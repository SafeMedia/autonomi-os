import { PrimaryButton, SecondaryButton } from "@/components/Button";
import { OS_URL } from "@/site.config";

export default function NotFound() {
  return (
    <section className="container" style={{ paddingBlock: "clamp(96px, 16vh, 180px)", display: "grid", gap: 24, justifyItems: "start" }} aria-labelledby="nf-title">
      <p className="eyebrow">404 / Not found</p>
      <h1 id="nf-title" style={{ fontSize: "clamp(40px, 6vw, 72px)", letterSpacing: "-0.03em" }}>
        This address leads nowhere.
      </h1>
      <p style={{ color: "var(--text-2)", maxWidth: "52ch" }}>
        The page you asked for is not on this site. The OS is at its own address, and the rest of the site starts at the
        home page.
      </p>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 16 }}>
        <PrimaryButton href={OS_URL}>Try Autonomi OS now</PrimaryButton>
        <SecondaryButton href="/">Home</SecondaryButton>
      </div>
    </section>
  );
}
