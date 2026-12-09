import { useEffect, useState } from "react";
import { displayText } from "components/apps/AppStore/functions";
import StyledButton from "components/system/Dialogs/StyledButton";
import useHiddenCatalogs from "hooks/useHiddenCatalogs";
import {
  catalogKey,
  defaultCatalogsFor,
  hideCatalog,
  showCatalog,
} from "utils/apps/defaultCatalogs";
import { type AppManifest } from "utils/apps/manifest";


export const DEFAULT_CATALOGS_HEADING = "Default catalogs";
export const DEFAULT_CATALOGS_NOTE =
  "The app shows these before you make or choose a catalog of your own. Hide puts one away, in the app too; Show brings it back. Nothing is deleted.";
export const HIDDEN_TEXT = "Hidden";

type ListedCatalog = { id: string; title: string };

const DefaultCatalogs: FC<{ identity: string; manifest: AppManifest }> = ({
  identity,
  manifest,
}) => {
  const [shipped, setShipped] = useState<ListedCatalog[]>([]);
  const hidden = useHiddenCatalogs();

  useEffect(() => {
    let active = true;

    setShipped([]);
    defaultCatalogsFor({ app: identity })
      .then((catalogs) => {
        if (active) {
          setShipped(catalogs.map(({ id, title }) => ({ id, title })));
        }
      })
      .catch(() => {
        // empty
      });

    return () => {
      active = false;
    };
  }, [identity]);

  const listed = [
    ...shipped,
    ...(manifest.catalogs ?? []).filter(
      ({ id }) => !shipped.some((catalog) => catalog.id === id)
    ),
  ];

  // eslint-disable-next-line unicorn/no-null
  if (listed.length === 0) return null;

  return (
    <>
      <h3>{DEFAULT_CATALOGS_HEADING}</h3>
      <ul className="default-catalogs">
        {listed.map(({ id, title }) => {
          const key = catalogKey(identity, id);
          const isHidden = hidden.has(key);
          const name = displayText(title, 80);
          const action = isHidden ? "Show" : "Hide";

          return (
            <li key={id}>
              <span className="catalog-title">{name}</span>
              {isHidden && <span className="catalog-state">{HIDDEN_TEXT}</span>}
              <StyledButton
                aria-label={`${action} ${name}`}
                onClick={() => (isHidden ? showCatalog(key) : hideCatalog(key))}
              >
                {action}
              </StyledButton>
            </li>
          );
        })}
      </ul>
      <p className="note">{DEFAULT_CATALOGS_NOTE}</p>
    </>
  );
};

export default DefaultCatalogs;
