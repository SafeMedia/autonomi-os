import { memo } from "react";
import AutonomiForm from "components/apps/VideoPlayer/AutonomiForm";
import { useVideoPlayerContext } from "components/apps/VideoPlayer/VideoPlayerContext";
import StyledButton from "components/system/Dialogs/StyledButton";

const OpenPanel: FC = () => {
  const { openLocalFile } = useVideoPlayerContext();

  return (
    <section aria-label="Open a video" className="open-panel">
      <div className="column">
        <StyledButton onClick={openLocalFile} type="button">
          Open local file
        </StyledButton>
        <AutonomiForm />
      </div>
    </section>
  );
};

export default memo(OpenPanel);
