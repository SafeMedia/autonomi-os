import { useState } from "react";
import { type ItemSource } from "components/apps/CatalogCrafter/kinds";
import { type CatalogCrafterState } from "components/apps/CatalogCrafter/useCatalogCrafter";
import useLasting from "components/apps/CatalogCrafter/useLasting";
import StyledButton from "components/system/Dialogs/StyledButton";
import { shortAddress } from "utils/apps/autonomiLinks";
import {
  type FollowedCatalog,
  type FollowedVersion,
} from "utils/apps/followedCatalogs";


const whereOf = (source: ItemSource): string =>
  "address" in source ? shortAddress(source.address) : source.path;

const dateOf = ({ published, seenAt }: FollowedVersion): string =>
  new Date(published ?? seenAt).toLocaleString("en-US", {
    dateStyle: "medium",
    timeStyle: "short",
  });

const standingOf = (followed: FollowedCatalog): string => {
  const version = followed.versions.find(
    ({ address }) => address === followed.address
  );
  const which = version ? `the version of ${dateOf(version)}` : "its version";
  const added = followed.newIds.length;

  return followed.mode === "follow"
    ? `Following its publisher: the file holds ${which}${added > 0 ? `, which added ${added} ${added === 1 ? "item" : "items"}` : ""}.`
    : `Staying on ${which} until you follow the publisher again.`;
};

const Lasting: FC<{ state: CatalogCrafterState }> = ({ state }) => {
  const lasting = useLasting(state);
  const [showVersions, setShowVersions] = useState(false);
  const { busy, followed } = lasting;
  const changes = followed?.changes ?? [];

  return (
    <section aria-label="Lasting address" className="lasting">
      <h3>Lasting address</h3>
      {lasting.lasting ? (
        <p className="address">
          <code>{lasting.lasting.address}</code>
          <StyledButton onClick={lasting.copyAddress}>Copy</StyledButton>
        </p>
      ) : (
        <p className="muted">
          None yet: Publish puts this catalog at one address that always leads
          to its newest version, for whoever follows it.
        </p>
      )}
      {followed ? (
        <>
          <p>{standingOf(followed)}</p>
          {followed.problem && <p className="problem">{followed.problem}</p>}
          <div className="row">
            <StyledButton disabled={busy} onClick={lasting.check}>
              Check now
            </StyledButton>
            {followed.mode === "follow" ? (
              <StyledButton disabled={busy} onClick={lasting.stay}>
                Stay on this version
              </StyledButton>
            ) : (
              <StyledButton disabled={busy} onClick={lasting.followPublisher}>
                Follow the publisher
              </StyledButton>
            )}
            <StyledButton onClick={() => setShowVersions((shown) => !shown)}>
              {`Versions (${followed.versions.length})`}
            </StyledButton>
            <StyledButton disabled={busy} onClick={lasting.unfollow}>
              Stop following
            </StyledButton>
          </div>
          {followed.mode === "stay" && followed.newer && (
            <p>A newer version is out.</p>
          )}
          {followed.changedHere && (
            <div aria-label="New version" className="question" role="group">
              <p>
                A new version is out, but this file was changed here since the
                OS wrote it. Replace it with the new version (the changes made
                here go), keep yours (that version is passed over), or save the
                new version as another file.
              </p>
              <div className="row">
                <StyledButton
                  disabled={busy}
                  onClick={() => lasting.resolve("replace")}
                >
                  Replace
                </StyledButton>
                <StyledButton
                  disabled={busy}
                  onClick={() => lasting.resolve("keep")}
                >
                  Keep mine
                </StyledButton>
                <StyledButton
                  disabled={busy}
                  onClick={() => lasting.resolve("saveAs")}
                >
                  Save as another file…
                </StyledButton>
              </div>
            </div>
          )}
          {changes.length > 0 && (
            <div aria-label="Changes waiting" className="changes" role="group">
              <p>
                {changes.length === 1
                  ? "The publisher changed an item listed before. Until you accept, it keeps the file you had:"
                  : `The publisher changed ${changes.length} items listed before. Until you accept, they keep the files you had:`}
              </p>
              <ul>
                {changes.map(({ after, before, kind }) => (
                  <li key={after.id}>
                    <span>
                      {kind === "key"
                        ? `${before.title}: another publisher key`
                        : `${before.title}: another file, ${whereOf(after.source)} instead of ${whereOf(before.source)}`}
                    </span>
                    <StyledButton
                      disabled={busy}
                      onClick={() => lasting.accept([after.id])}
                    >
                      Accept
                    </StyledButton>
                  </li>
                ))}
              </ul>
              {changes.length > 1 && (
                <StyledButton disabled={busy} onClick={() => lasting.accept()}>
                  Accept all
                </StyledButton>
              )}
            </div>
          )}
          {showVersions && (
            <div className="list">
              <ol aria-label="Versions">
                {followed.versions.map((version) => (
                  <li key={version.address}>
                    <span>
                      {`${dateOf(version)} · ${version.items} ${version.items === 1 ? "item" : "items"} · ${shortAddress(version.address)}`}
                    </span>
                    {version.address === followed.address ? (
                      <span className="muted">In the file</span>
                    ) : (
                      <StyledButton
                        disabled={busy}
                        onClick={() => lasting.takeVersion(version.address)}
                      >
                        Use this version
                      </StyledButton>
                    )}
                  </li>
                ))}
              </ol>
              <StyledButton disabled={busy} onClick={lasting.showOlder}>
                Find older versions
              </StyledButton>
            </div>
          )}
        </>
      ) : (
        <div className="row">
          <StyledButton
            disabled={busy || state.flow.busy}
            onClick={lasting.publish}
          >
            {lasting.lasting
              ? "Publish a new version"
              : "Publish at a lasting address"}
          </StyledButton>
          {lasting.lasting && (
            <StyledButton disabled={busy} onClick={lasting.follow}>
              Follow newer versions
            </StyledButton>
          )}
        </div>
      )}
      {busy && <StyledButton onClick={lasting.cancel}>Cancel</StyledButton>}
      <p className="muted" role="status">
        {lasting.status}
      </p>
    </section>
  );
};

export default Lasting;
