import { memo } from "react";
import { useMarkedContext } from "components/apps/Marked/MarkedContext";
import StyledButton from "components/system/Dialogs/StyledButton";

const StartScreen: FC = () => {
  const { openCredits, openFile, openLocalFile } = useMarkedContext();

  return (
    <section aria-label="Open a Markdown file" className="start">
      <div className="column">
        <StyledButton
          onClick={({ currentTarget }) => openFile(currentTarget)}
          type="button"
        >
          Open file
        </StyledButton>
        <StyledButton onClick={openLocalFile} type="button">
          Open local file
        </StyledButton>
        <p>or drop a Markdown file here</p>
        <button className="credits" onClick={openCredits} type="button">
          Credits
        </button>
      </div>
    </section>
  );
};

export default memo(StartScreen);
