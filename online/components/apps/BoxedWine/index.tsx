import { basename } from "path";
import { BOXEDWINE_LIBRARY } from "components/apps/BoxedWine/library";
import StyledBoxedWine from "components/apps/BoxedWine/StyledBoxedWine";
import useBoxedWine from "components/apps/BoxedWine/useBoxedWine";
import AppContainer, {
  useAppContainer,
} from "components/system/Apps/AppContainer";
import { type ComponentProcessProps } from "components/system/Apps/RenderComponent";
import CopyShareLink from "components/system/Library/CopyShareLink";
import Library from "components/system/Library/Library";
import StyledShell, { BACK_LABEL } from "components/system/Library/StyledShell";
import useLibraryFile from "components/system/Library/useLibraryFile";
import useLibraryLink from "components/system/Library/useLibraryLink";
import { useProcessesActions } from "contexts/process";
import { haltEvent } from "utils/functions";


const BoxedWine: FC<ComponentProcessProps> = ({ id }) => {
  const containerProps = useAppContainer(id);
  const { argument } = useProcessesActions();
  const { catalog, file } = useLibraryFile(containerProps.url);
  const link = useLibraryLink(id, BOXEDWINE_LIBRARY);

  useBoxedWine({ ...containerProps, url: file });

  return (
    <StyledShell>
      {file ? (
        <>
          <nav className="playbar">
            <button onClick={() => argument(id, "url", "")} type="button">
              {BACK_LABEL}
            </button>
            <CopyShareLink config={BOXEDWINE_LIBRARY} file={file} id={id} />
            <span>{basename(file)}</span>
          </nav>
          <AppContainer
            {...containerProps}
            StyledComponent={StyledBoxedWine}
            url={file}
          >
            <canvas
              aria-label="BoxedWine"
              id="boxedWineCanvas"
              onContextMenu={haltEvent}
              role="img"
            />
          </AppContainer>
        </>
      ) : (
        <Library
          catalog={catalog}
          config={BOXEDWINE_LIBRARY}
          id={id}
          link={link}
        />
      )}
    </StyledShell>
  );
};

export default BoxedWine;
