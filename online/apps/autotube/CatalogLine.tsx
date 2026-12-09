import { memo, useState } from "react";
import { errorText } from "apps/autotube/os";


export const HIDE_LABEL = "Hide";
export const hideLabel = (title: string): string => `Hide ${title}`;
export const HIDE_HELP =
  "Hides the videos and playlists of this default catalog. Settings shows them again.";
export const notHiddenText = (error: unknown): string =>
  `The catalog could not be hidden: ${errorText(error) || "the OS refused it"}.`;

type CatalogLineProps = {
  onHide: () => Promise<void>;
  title: string;
};

const CatalogLine: FC<CatalogLineProps> = ({ onHide, title }) => {
  const [problem, setProblem] = useState<string>();

  return (
    <>
      <p className="catalog-line">
        <span className="catalog-title">{title}</span>
        <button
          aria-label={hideLabel(title)}
          className="text-button"
          onClick={() => {
            setProblem(undefined);
            onHide().catch((error: unknown) =>
              setProblem(notHiddenText(error))
            );
          }}
          title={HIDE_HELP}
          type="button"
        >
          {HIDE_LABEL}
        </button>
      </p>
      {problem && (
        <p className="note" role="alert">
          {problem}
        </p>
      )}
    </>
  );
};

export default memo(CatalogLine);
