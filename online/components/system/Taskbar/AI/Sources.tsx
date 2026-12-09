import { getProcessByFileExtension } from "components/system/Files/FileEntry/functions";
import useFile from "components/system/Files/FileEntry/useFile";
import {
  DOCS_SOURCE_PREFIX,
  HELP_SOURCE_PREFIX,
  SOURCES_LABEL,
} from "components/system/Taskbar/AI/constants";
import { useProcessesActions } from "contexts/process";
import processDirectory from "contexts/process/directory";
import { type DocRef, sourceLabel } from "utils/assistant/retrieve";
import { kindAllowed } from "utils/connections";
import { getExtension } from "utils/functions";
import { useSettings } from "utils/settings";


const appNameFor = (path: string): string | undefined => {
  const pid = getProcessByFileExtension(getExtension(path));

  return (pid && processDirectory[pid]?.title) || undefined;
};

const SourceChip: FC<{ path: string }> = ({ path }) => {
  const openFile = useFile(path, path);
  const app = appNameFor(path);

  return (
    <button
      aria-label={`Open ${sourceLabel(path)}${app ? ` in ${app}` : ""}`}
      className="source"
      onClick={() => openFile(getProcessByFileExtension(getExtension(path)))}
      title={path}
      type="button"
    >
      {sourceLabel(path)}
      {app && <span className="app">{` in ${app}`}</span>}
    </button>
  );
};

export const docSourceLabel = ({ heading, origin, title }: DocRef): string =>
  origin === "help"
    ? `${HELP_SOURCE_PREFIX} › ${heading}`
    : `${DOCS_SOURCE_PREFIX} › ${title}`;

const siteOf = (url: string): string | undefined => {
  try {
    const { hostname, protocol } = new URL(url);

    return protocol === "https:" ? hostname : undefined;
  } catch {
    return undefined;
  }
};

const DocChip: FC<{ doc: DocRef }> = ({ doc }) => {
  const { open } = useProcessesActions();
  const { file, heading, occurrence, url } = doc;
  const { connections } = useSettings();
  const site = url && kindAllowed("web", connections) ? siteOf(url) : undefined;
  const label = docSourceLabel(doc);
  const markdown = getExtension(file) === ".md";
  const openDoc = (): void =>
    markdown
      ? open("Marked", {
          markedHeading: { occurrence, text: heading },
          url: file,
        })
      : open(getProcessByFileExtension(getExtension(file)) || "Marked", {
          url: file,
        });

  return (
    <span className="doc-source">
      <button
        aria-label={`Open ${label}`}
        className="source doc"
        onClick={openDoc}
        title={file}
        type="button"
      >
        {label}
      </button>
      {site && url && (
        <button
          aria-label={`${label} on ${site}`}
          className="link web"
          onClick={() => open("Browser", { url })}
          title={url}
          type="button"
        >
          {`on ${site}`}
        </button>
      )}
    </span>
  );
};

const NO_DOCS: readonly DocRef[] = [];

const docKey = ({ file, heading, occurrence, title }: DocRef): string =>
  `${file}#${title}#${heading}#${occurrence}`;

const Sources: FC<{ docs?: readonly DocRef[]; paths: readonly string[] }> = ({
  docs = NO_DOCS,
  paths,
}) => (
  <div aria-label={SOURCES_LABEL} className="sources" role="group">
    <span className="sources-label">{SOURCES_LABEL}</span>
    {paths.map((path) => (
      <SourceChip key={path} path={path} />
    ))}
    {docs.map((doc) => (
      <DocChip key={docKey(doc)} doc={doc} />
    ))}
  </div>
);

export default Sources;
