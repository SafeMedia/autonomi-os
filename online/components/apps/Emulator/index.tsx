import { basename } from "path";
import { EMULATOR_LIBRARY } from "components/apps/Emulator/library/config";
import { StyledScreen } from "components/apps/Emulator/StyledEmulator";
import useEmulator from "components/apps/Emulator/useEmulator";
import AppContainer, {
  useAppContainer,
} from "components/system/Apps/AppContainer";
import { type ComponentProcessProps } from "components/system/Apps/RenderComponent";
import CopyShareLink from "components/system/Library/CopyShareLink";
import Library from "components/system/Library/Library";
import StyledShell, { BACK_LABEL } from "components/system/Library/StyledShell";
import useLibraryFile from "components/system/Library/useLibraryFile";
import useLibraryLink from "components/system/Library/useLibraryLink";
import { useProcess, useProcessesActions } from "contexts/process";


const Emulator: FC<ComponentProcessProps> = ({ id }) => {
  const containerProps = useAppContainer(id);
  const { argument } = useProcessesActions();
  const { libraryItem } = useProcess(id);
  const { catalog, file } = useLibraryFile(containerProps.url);
  const link = useLibraryLink(id, EMULATOR_LIBRARY);

  useEmulator({ ...containerProps, url: file });

  return (
    <StyledShell className={file ? undefined : "library"}>
      {file ? (
        <nav className="playbar">
          <button onClick={() => argument(id, "url", "")} type="button">
            {BACK_LABEL}
          </button>
          <CopyShareLink config={EMULATOR_LIBRARY} file={file} id={id} />
          <span>{basename(file)}</span>
        </nav>
      ) : (
        <Library
          catalog={catalog}
          config={EMULATOR_LIBRARY}
          id={id}
          link={link}
          request={libraryItem}
        />
      )}
      {
}
      <AppContainer
        {...containerProps}
        loading={Boolean(file) && containerProps.loading}
        StyledComponent={StyledScreen}
        url={file}
      />
    </StyledShell>
  );
};

export default Emulator;
