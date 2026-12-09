import { createContext, useContext } from "react";
import { type VideoPlayerState } from "components/apps/VideoPlayer/useOpenVideo";

const VideoPlayerContext = createContext(
  Object.create(null) as VideoPlayerState
);

export const useVideoPlayerContext = (): VideoPlayerState =>
  useContext(VideoPlayerContext);

export default VideoPlayerContext;
