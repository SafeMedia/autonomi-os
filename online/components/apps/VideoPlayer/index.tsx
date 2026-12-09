import AddressBar from "components/apps/VideoPlayer/AddressBar";
import { VIDEO_FILE_ACCEPT } from "components/apps/VideoPlayer/config";
import MenuBar from "components/apps/VideoPlayer/MenuBar";
import OpenPanel from "components/apps/VideoPlayer/OpenPanel";
import StyledVideoPlayer from "components/apps/VideoPlayer/StyledVideoPlayer";
import useOpenVideo from "components/apps/VideoPlayer/useOpenVideo";
import useVideoPlayer from "components/apps/VideoPlayer/useVideoPlayer";
import VideoPlayerContext from "components/apps/VideoPlayer/VideoPlayerContext";
import AppContainer, {
  useAppContainer,
} from "components/system/Apps/AppContainer";
import { type ComponentProcessProps } from "components/system/Apps/RenderComponent";

const SPACES = /\s/g;

const VideoPlayer: FC<ComponentProcessProps> = ({ id }) => {
  const videoPlayer = useOpenVideo(id);
  const { fileChosen, fileInputRef, showAddressBar, showPanel } = videoPlayer;
  const containerProps = useAppContainer(id);
  const elementId = id.replace(SPACES, "_");

  useVideoPlayer(containerProps, videoPlayer);

  return (
    <VideoPlayerContext value={videoPlayer}>
      <AppContainer {...containerProps} StyledComponent={StyledVideoPlayer}>
        <MenuBar />
        <input
          ref={fileInputRef}
          accept={VIDEO_FILE_ACCEPT}
          aria-label="Video file"
          onChange={fileChosen}
          type="file"
          hidden
        />
        <div className="stage">
          {showAddressBar && <AddressBar />}
          {showPanel && <OpenPanel />}
          <div data-vjs-player>
            {/* eslint-disable-next-line jsx-a11y/media-has-caption */}
            <video
              aria-label="Video Player"
              className="video-js vjs-big-play-centered"
              id={elementId}
              autoPlay
            />
          </div>
          <canvas aria-hidden="true" id={`${elementId}_canvas`} />
        </div>
      </AppContainer>
    </VideoPlayerContext>
  );
};

export default VideoPlayer;
