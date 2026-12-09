import { useState } from "react";
import { MARKDOWN_FILE_ACCEPT } from "components/apps/Marked/config";
import MarkedContext from "components/apps/Marked/MarkedContext";
import MenuBar from "components/apps/Marked/MenuBar";
import OnlineImagesBar from "components/apps/Marked/OnlineImagesBar";
import StartScreen from "components/apps/Marked/StartScreen";
import StyledMarked from "components/apps/Marked/StyledMarked";
import useMarked, {
  type OnlineImagesNoticeState,
} from "components/apps/Marked/useMarked";
import useOpenMarkdown from "components/apps/Marked/useOpenMarkdown";
import AppContainer, {
  useAppContainer,
} from "components/system/Apps/AppContainer";
import { type ComponentProcessProps } from "components/system/Apps/RenderComponent";

const Marked: FC<ComponentProcessProps> = ({ id }) => {
  const [notice, setNotice] = useState<OnlineImagesNoticeState>();
  const marked = useOpenMarkdown(id);
  const { fileChosen, fileInputRef, localFile, showStart } = marked;
  const containerProps = useAppContainer(id);

  useMarked(containerProps, { localFile, setNotice });

  return (
    <MarkedContext value={marked}>
      <AppContainer {...containerProps} StyledComponent={StyledMarked}>
        <MenuBar />
        <input
          ref={fileInputRef}
          accept={MARKDOWN_FILE_ACCEPT}
          aria-label="Markdown file"
          onChange={fileChosen}
          type="file"
          hidden
        />
        {notice && (
          <OnlineImagesBar
            appName={notice.appName}
            notice={notice.notice}
            onLoadOnlineImages={notice.loadOnlineImages}
          />
        )}
        {showStart && <StartScreen />}
        {/* eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- Like a scrolling page, as it may not have a link to Tab to */}
        <article hidden={showStart} tabIndex={0} />
      </AppContainer>
    </MarkedContext>
  );
};

export default Marked;
