import { basename } from "path";
import { useEffect, useRef } from "react";
import {
  FRESH_LABEL,
  freshQuestion,
  V86_LIBRARY,
} from "components/apps/V86/library";
import StyledV86 from "components/apps/V86/StyledV86";
import useV86 from "components/apps/V86/useV86";
import { ACTUAL_SIZE_LABEL } from "components/apps/V86/useV86ScreenSize";
import AppContainer, {
  useAppContainer,
} from "components/system/Apps/AppContainer";
import { type ComponentProcessProps } from "components/system/Apps/RenderComponent";
import CopyShareLink from "components/system/Library/CopyShareLink";
import Library, { CANCEL_LABEL } from "components/system/Library/Library";
import StyledShell, { BACK_LABEL } from "components/system/Library/StyledShell";
import useLibraryFile from "components/system/Library/useLibraryFile";
import useLibraryLink from "components/system/Library/useLibraryLink";
import { useProcess } from "contexts/process";
import { haltEvent } from "utils/functions";


const V86: FC<ComponentProcessProps> = ({ id }) => {
  const containerProps = useAppContainer(id);
  const { defaultSize, libraryItem, maximized } = useProcess(id);
  const { catalog, file: image } = useLibraryFile(containerProps.url);
  const link = useLibraryLink(id, V86_LIBRARY);
  const {
    actualSize,
    askFresh,
    askingFresh,
    cancelFresh,
    showLibrary,
    sizeWindow,
    startFresh,
    userSized,
  } = useV86({ ...containerProps, url: image });
  const libraryShown = useRef(false);

  useEffect(() => {
    if (image) {
      libraryShown.current = false;
    } else if (!libraryShown.current && defaultSize) {
      libraryShown.current = true;
      if (!maximized) {
        sizeWindow(Number(defaultSize.height), Number(defaultSize.width));
      }
    }
  }, [defaultSize, image, maximized, sizeWindow]);

  return (
    <StyledShell>
      {image ? (
        <>
          <div className="top">
            <nav className="playbar">
              <button onClick={showLibrary} type="button">
                {BACK_LABEL}
              </button>
              <button disabled={askingFresh} onClick={askFresh} type="button">
                {FRESH_LABEL}
              </button>
              { }
              <button disabled={!userSized} onClick={actualSize} type="button">
                {ACTUAL_SIZE_LABEL}
              </button>
              <CopyShareLink config={V86_LIBRARY} file={image} id={id} />
              <span>{basename(image)}</span>
            </nav>
            {askingFresh && (
              <div
                aria-label={FRESH_LABEL}
                className="question"
                role="alertdialog"
              >
                <p>{freshQuestion(basename(image))}</p>
                <div className="row">
                  <button onClick={startFresh} type="button">
                    {FRESH_LABEL}
                  </button>
                  <button onClick={cancelFresh} type="button">
                    {CANCEL_LABEL}
                  </button>
                </div>
              </div>
            )}
          </div>
          <AppContainer {...containerProps} StyledComponent={StyledV86}>
            <div
              aria-label="Text screen"
              onContextMenuCapture={haltEvent}
              role="group"
            />
            <canvas
              aria-label="Screen"
              onContextMenuCapture={haltEvent}
              role="img"
            />
          </AppContainer>
        </>
      ) : (
        <Library
          catalog={catalog}
          config={V86_LIBRARY}
          id={id}
          link={link}
          request={libraryItem}
        />
      )}
    </StyledShell>
  );
};

export default V86;
