import styled from "styled-components";
import { ANT_FIGURE_SIZE } from "components/system/Ant/AntFigure";
import { TASKBAR_HEIGHT } from "utils/constants";
import { type AntPlace } from "utils/settings";


export const ANT_MARGIN = 12;
export const ANT_SIDE = 16;
export const ANT_FOOTPRINT = ANT_FIGURE_SIZE + 8;
export const ANT_Z_INDEX = 8500;

export const BUBBLE_COLORS = Object.freeze({
  accent: "#2563eb",
  background: "#fff",
  border: "#c9ccd3",
  muted: "#5b6270",
  text: "#1f2328",
});

type StyledAntProps = {
  $place: Exclude<AntPlace, "taskbar">;
};

const StyledAnt = styled.div<StyledAntProps>`
  bottom: ${TASKBAR_HEIGHT + ANT_MARGIN}px;
  height: ${ANT_FIGURE_SIZE}px;
  left: ${({ $place }) => ($place === "left" ? `${ANT_SIDE}px` : "auto")};
  position: absolute;
  right: ${({ $place }) => ($place === "left" ? "auto" : `${ANT_SIDE}px`)};
  width: ${ANT_FIGURE_SIZE}px;
  z-index: ${ANT_Z_INDEX};

  .ant {
    background-color: transparent;
    border: 0;
    border-radius: 50%;
    cursor: pointer;
    display: block;
    filter: drop-shadow(0 4px 6px rgb(0 0 0 / 45%));
    height: 100%;
    padding: 0;
    width: 100%;

    &:focus-visible {
      outline: 2px solid #fff;
      outline-offset: 4px;
    }
  }

  .ant-figure {
    display: block;
    overflow: visible;
  }

  .bubble {
    --focus-inner: rgb(255 255 255);
    --focus-outer: rgb(0 0 0);

    background-color: ${BUBBLE_COLORS.background};
    border-radius: 14px;
    bottom: 6px;
    box-shadow: 0 10px 30px rgb(0 0 0 / 40%);
    color: ${BUBBLE_COLORS.text};
    font-family: ${({ theme }) => theme.formats.systemFont};
    font-size: 13px;
    left: ${({ $place }) => ($place === "left" ? "calc(100% + 14px)" : "auto")};
    line-height: 1.45;
    max-width: calc(100vw - ${ANT_FIGURE_SIZE + ANT_SIDE + 30}px);
    padding: 12px 14px;
    position: absolute;
    right: ${({ $place }) => ($place === "left" ? "auto" : "calc(100% + 14px)")};
    width: 300px;

    &::before {
      content: "";
      inset: ${({ $place }) =>
        $place === "left" ? "0 auto 0 -14px" : "0 -14px 0 auto"};
      position: absolute;
      width: 14px;
    }

    &::after {
      border-bottom: 8px solid transparent;
      border-left: ${({ $place }) =>
        $place === "left" ? "0" : `8px solid ${BUBBLE_COLORS.background}`};
      border-right: ${({ $place }) =>
        $place === "left" ? `8px solid ${BUBBLE_COLORS.background}` : "0"};
      border-top: 8px solid transparent;
      bottom: 14px;
      content: "";
      left: ${({ $place }) => ($place === "left" ? "-8px" : "auto")};
      position: absolute;
      right: ${({ $place }) => ($place === "left" ? "auto" : "-8px")};
    }

    p {
      margin: 0;
    }

    .bubble-title {
      font-weight: 600;
      margin-bottom: 4px;
    }

    .bubble-note {
      color: ${BUBBLE_COLORS.muted};
      margin-bottom: 10px;
    }

    .bubble-buttons {
      display: flex;
      gap: 8px;
    }

    button {
      border: 1px solid ${BUBBLE_COLORS.border};
      border-radius: 6px;
      cursor: pointer;
      font-family: inherit;
      font-size: 13px;
      height: 30px;
      padding: 0 14px;
    }

    .ask {
      background-color: ${BUBBLE_COLORS.accent};
      border-color: transparent;
      color: #fff;
    }

    .not-now {
      background-color: ${BUBBLE_COLORS.background};
      color: ${BUBBLE_COLORS.text};
    }
  }

  .antenna,
  .eye,
  .foreleg,
  .head {
    transform-box: view-box;
  }

  .antenna.left {
    transform-origin: 12px 23px;
  }

  .antenna.right {
    transform-origin: 17px 23px;
  }

  .eye {
    transform-origin: 11.5px 27.5px;
  }

  .foreleg {
    transform-origin: 22px 36px;
  }

  .head {
    transform-origin: 19px 32px;
  }

  @media (prefers-reduced-motion: no-preference) {
    .ant-figure,
    .antenna,
    .eye {
      transition: transform 0.6s ease;
    }

    .antenna.left {
      animation: ant-twitch 7s ease-in-out infinite;
    }

    .antenna.right {
      animation: ant-twitch 9s ease-in-out -3s infinite;
    }

    .ant[data-pose="wave"] .foreleg {
      animation: ant-wave 1.1s ease-in-out infinite;
    }

    .ant[data-pose="wave"] .antenna.right {
      animation: ant-sway 1.1s ease-in-out infinite;
    }

    .ant[data-pose="think"] .antenna.left {
      animation: ant-circle 1.4s linear infinite;
    }

    .ant[data-pose="think"] .antenna.right {
      animation: ant-circle 1.4s linear -0.7s infinite;
    }

    .ant[data-pose="talk"] .head {
      animation: ant-nod 0.6s ease-in-out infinite;
    }

    .ant[data-pose="sleep"] .ant-figure {
      transform: translateY(4px);
    }

    .ant[data-pose="sleep"] .antenna {
      animation: none;
    }

    .ant[data-pose="sleep"] .antenna.left {
      transform: rotate(-55deg);
    }

    .ant[data-pose="sleep"] .antenna.right {
      transform: rotate(-75deg);
    }

    .ant[data-pose="sleep"] .eye {
      transform: scaleY(0.25);
    }
  }

  @keyframes ant-twitch {
    0%,
    88%,
    100% {
      transform: rotate(0deg);
    }

    92% {
      transform: rotate(-9deg);
    }

    96% {
      transform: rotate(6deg);
    }
  }

  @keyframes ant-wave {
    0%,
    100% {
      transform: rotate(0deg);
    }

    30%,
    70% {
      transform: rotate(40deg);
    }

    50% {
      transform: rotate(18deg);
    }
  }

  @keyframes ant-sway {
    0%,
    100% {
      transform: rotate(0deg);
    }

    50% {
      transform: rotate(-12deg);
    }
  }

  @keyframes ant-circle {
    0%,
    100% {
      transform: rotate(-8deg) translate(0, 0);
    }

    25% {
      transform: rotate(0deg) translate(1px, -1px);
    }

    50% {
      transform: rotate(8deg) translate(0, 0);
    }

    75% {
      transform: rotate(0deg) translate(-1px, 1px);
    }
  }

  @keyframes ant-nod {
    0%,
    100% {
      transform: rotate(0deg);
    }

    50% {
      transform: rotate(-7deg) translateY(1px);
    }
  }
`;

export default StyledAnt;
