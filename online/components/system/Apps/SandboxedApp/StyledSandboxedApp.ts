import styled from "styled-components";

type StyledSandboxedAppProps = {
  $background: boolean;
  $booted: boolean;
  $fullscreen?: boolean;
};

const STRIP_HEIGHT = 28;

const StyledSandboxedApp = styled.div<StyledSandboxedAppProps>`
  background-color: #000;
  contain: strict;
  height: 100%;
  position: relative;
  width: 100%;

  iframe {
    border: 0;
    height: ${({ $fullscreen }) =>
      $fullscreen ? `calc(100% - ${STRIP_HEIGHT}px)` : "100%"};
    inset: ${({ $fullscreen }) => ($fullscreen ? `${STRIP_HEIGHT}px 0 0` : 0)};
    pointer-events: ${({ $background }) => ($background ? "none" : "auto")};
    position: absolute;
    visibility: ${({ $booted }) => ($booted ? "visible" : "hidden")};
    width: 100%;
  }

  .media-layer {
    inset: ${({ $fullscreen }) => ($fullscreen ? `${STRIP_HEIGHT}px 0 0` : 0)};
    overflow: hidden;
    pointer-events: none;
    position: absolute;
    z-index: 1;

    video {
      background-color: #000;
      pointer-events: ${({ $background }) => ($background ? "none" : "auto")};
      position: absolute;
    }
  }

  .failure {
    color: #fff;
    font-size: 12px;
    line-height: 1.5;
    overflow-wrap: anywhere;
    padding: 24px;
    position: absolute;
    text-align: center;
    width: 100%;
  }

  .fullscreen-strip {
    align-items: center;
    background-color: rgb(32 32 32);
    color: #fff;
    display: flex;
    font-size: 12px;
    gap: 12px;
    height: ${STRIP_HEIGHT}px;
    inset: 0 0 auto;
    justify-content: space-between;
    padding: 0 8px;
    position: absolute;
    z-index: 2;

    span {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    button {
      background-color: rgb(64 64 64);
      border: 1px solid rgb(96 96 96);
      color: #fff;
      cursor: pointer;
      font-size: 12px;
      height: 24px;
      padding: 0 10px;
    }
  }

  .drop-catcher {
    inset: 0;
    outline: 2px dashed rgb(0 120 215 / 70%);
    outline-offset: -2px;
    position: absolute;
    z-index: 1;
  }
`;

export default StyledSandboxedApp;
