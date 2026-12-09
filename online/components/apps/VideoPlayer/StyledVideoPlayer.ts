import styled from "styled-components";
import { CONTROL_BAR_HEIGHT } from "components/apps/VideoPlayer/config";
import StyledButton from "components/system/Dialogs/StyledButton";
import { withBasePath } from "utils/basePath";

const ACCENT = "rgb(0 120 215)";
const TEXT_ON_BLACK = "rgb(220 220 220)";
const ERROR_ON_BLACK = "rgb(255 160 160)";
const LABEL_ON_BLACK = "rgb(190 190 190)";

const StyledVideoPlayer = styled.div`
  display: flex;
  flex-direction: column;
  height: 100%;
  width: 100%;

  .stage {
    display: flex;
    flex: 1;
    min-height: 0;
    position: relative;
  }

  .open-panel,
  .address-bar {
    color: ${TEXT_ON_BLACK};
    font-family: ${({ theme }) => theme.formats.systemFont};
    font-size: 12px;
    position: absolute;
    z-index: 10;

    ${StyledButton} {
      min-width: 73px;
      padding: 0 12px;
      place-items: center;
      white-space: nowrap;
      width: auto;
    }
  }

  .open-panel {
    background-color: #000;
    display: flex;
    inset: 0 0 ${CONTROL_BAR_HEIGHT}px;
    overflow: auto;
    padding: 12px;

    .column {
      align-items: center;
      display: flex;
      flex-direction: column;
      gap: 12px;
      margin: auto;
      width: min(100%, 480px);
    }
  }

  .address-bar {
    align-items: flex-start;
    background-color: rgb(24 24 24 / 94%);
    border-bottom: 1px solid rgb(70 70 70);
    display: flex;
    gap: 8px;
    inset: 0 0 auto;
    max-height: calc(100% - ${CONTROL_BAR_HEIGHT}px);
    overflow: auto;
    padding: 6px 8px;

    .close {
      background-color: transparent;
      border: 1px solid transparent;
      color: ${TEXT_ON_BLACK};
      flex: none;
      font-size: 16px;
      height: 23px;
      line-height: 21px;
      width: 23px;

      &:hover {
        background-color: rgb(232 17 35);
        color: #fff;
      }

      &:focus-visible {
        border-color: ${ACCENT};
      }
    }
  }

  .autonomi {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: 4px;
    min-width: 0;
    width: 100%;

    label {
      color: ${LABEL_ON_BLACK};
      font-size: 11px;
      font-weight: 600;
      letter-spacing: 0.04em;
      text-transform: uppercase;
    }

    .row {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
    }

    input {
      background-color: #fff;
      border: 1px solid rgb(173 173 173);
      color: #000;
      flex: 1 1 220px;
      font-family: inherit;
      font-size: 12px;
      height: 23px;
      min-width: 0;
      padding: 0 6px;

      &:focus {
        border-color: ${ACCENT};
      }

      &[aria-invalid="true"] {
        border-color: rgb(232 17 35);
      }

      &:read-only {
        background-color: rgb(225 225 225);
      }
    }

    .status {
      align-items: center;
      display: flex;
      flex-wrap: wrap;
      gap: 6px 12px;

      &:empty {
        display: none;
      }

      p {
        flex: 1 1 100%;
        line-height: 16px;
        overflow-wrap: anywhere;
        user-select: text;
      }

      [role="alert"] {
        color: ${ERROR_ON_BLACK};
      }

      progress {
        flex: 1;
        height: 12px;
        min-width: 0;
      }
    }
  }

  .video-js {
    height: 100%;
    width: 100%;

    .vjs-big-play-button {
      display: none;
    }

    &.play-prompt .vjs-big-play-button {
      display: block;
    }

    .vjs-control-bar {
      --focus-inner: rgb(255 255 255);
      --focus-outer: rgb(0 0 0);

      background-color: rgb(240 240 240);
      padding: 0 1px;
      z-index: 9999;

      &:not(.no-interaction) {
        display: flex !important;
        opacity: 100% !important;
      }

      .no-interaction {
        display: none !important;
        opacity: 0% !important;
        pointer-events: none !important;
      }
    }

    &.vjs-youtube,
    &.vjs-fullscreen.vjs-user-inactive {
      .vjs-control-bar {
        opacity: 0% !important;
      }
    }

    :root[data-keyboard] & .vjs-control-bar:focus-within {
      opacity: 100% !important;
    }

    .vjs-button {
      color: rgb(116 116 116);
      height: 28px;
      position: relative;
      width: 28px;
      z-index: 0;

      &::after {
        background-color: rgb(225 225 225);
        border: 1px solid rgb(173 173 173);
        content: "";
        height: calc(100% - 4px);
        left: 0;
        margin: 2px 0 0 2px;
        position: absolute;
        top: 1px;
        width: calc(100% - 4px);
        z-index: -1;
      }

      &:hover {
        &::after {
          background-color: rgb(229 241 251);
          border-color: rgb(0 120 215);
        }
      }

      &:active {
        &::after {
          background-color: rgb(204 228 247);
          border-color: rgb(0 84 153);
        }
      }
    }

    .vjs-current-time,
    .vjs-duration {
      display: block;
    }

    .vjs-current-time {
      padding-left: 8px;
      padding-right: 2px;
    }

    .vjs-duration {
      padding-left: 2px;
      padding-right: 8px;
    }

    .vjs-current-time-display,
    .vjs-duration-display {
      color: #000;
      font-family: sans-serif;
      font-size: 11px;
    }

    .vjs-picture-in-picture-control {
      margin: 0 -2px;
    }

    .vjs-load-progress {
      border-radius: 5px;

      div {
        background: linear-gradient(
          180deg,
          rgb(189 189 189) 0%,
          rgb(219 219 219) 100%
        );
        border-radius: 5px;
      }
    }

    .vjs-play-progress {
      background: linear-gradient(
        180deg,
        rgb(44 137 224) 0%,
        rgb(40 125 204) 100%
      );
      border-radius: 5px;

      &::before {
        color: rgb(237 237 237);
        text-shadow: 1px 2px 3px rgb(160 160 160);
        -webkit-text-stroke: 1px rgb(164 164 164 / 80%);
        top: 1px;
      }
    }

    .vjs-progress-control {
      display: flex !important;
      flex: auto !important;
    }

    .vjs-progress-holder {
      border-radius: 5px;
      font-size: 1.7em !important;
      height: 9px;
    }

    .vjs-volume-control {
      background-color: rgb(240 240 240);
      border-radius: 5px 5px 0 0;
      left: -28px !important;
      position: relative;

      .vjs-volume-bar {
        height: 5.5em;
        margin: 1.5em auto;
      }

      .vjs-volume-level {
        background: linear-gradient(
          180deg,
          rgb(247 76 100) 0%,
          rgb(125 210 125) 50%
        );
        border-radius: 5px;
        color: rgb(237 237 237);
        font-size: 1.5em;
        text-shadow: 1px 2px 3px rgb(160 160 160);
        -webkit-text-stroke: 1px rgb(164 164 164 / 80%);
      }
    }

    .vjs-volume-panel {
      width: 28px !important;
    }

    .vjs-fullscreen-control,
    .vjs-play-control {
      .vjs-icon-placeholder {
        &::before {
          font-size: 2.4em;
          top: -5px;
        }
      }

      &.vjs-ended {
        .vjs-icon-placeholder {
          &::before {
            font-size: 2.3em;
            top: -3px;
          }
        }
      }
    }

    .vjs-poster {
      background-size: contain;
    }

    video {
      padding-bottom: ${CONTROL_BAR_HEIGHT}px;
    }

    &.audio-file video {
      background-image: url("${withBasePath("/System/Icons/48x48/vlc.webp")}");
      background-position: center calc(50% - ${CONTROL_BAR_HEIGHT / 2}px);
      background-repeat: no-repeat;
    }
  }

  canvas {
    height: calc(100% - ${CONTROL_BAR_HEIGHT}px);
    left: 0;
    object-fit: contain;
    position: absolute;
    top: 0;
    visibility: hidden;
    width: 100%;
  }
`;

export default StyledVideoPlayer;
