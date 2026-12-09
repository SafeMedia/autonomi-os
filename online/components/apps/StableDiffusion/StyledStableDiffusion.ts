import styled from "styled-components";
import StyledButton from "components/system/Dialogs/StyledButton";

const FG_COLOR = "hsl(270, 100%, 20%)";
const FG_LIGHT_COLOR = "hsl(270, 100%, 30%)";
const BG_COLOR = "#fff";
const DISABLED_COLOR = "#ccc";

const BORDER_RADIUS = "4px";
const INNER_SPACING_PX = 5;
const OUTER_SPACING_PX = 13;
const INNER_SPACING = `${INNER_SPACING_PX}px`;
const OUTER_SPACING = `${OUTER_SPACING_PX}px`;
const MAX_IMAGE_DIMENTION = "512px";

export const ACTION_BUTTON_HEIGHT = 23;
export const ACTION_STATUS_HEIGHT = 48;
export const ACTIONS_HEIGHT =
  ACTION_BUTTON_HEIGHT +
  INNER_SPACING_PX +
  ACTION_STATUS_HEIGHT +
  OUTER_SPACING_PX;

const StyledStableDiffusion = styled.div`
  display: flex;
  flex-direction: column;
  place-items: center;

  nav {
    display: flex;
    gap: ${INNER_SPACING};
    padding: ${OUTER_SPACING};
    width: 100%;

    .prompts {
      display: flex;
      flex-direction: column;
      gap: ${INNER_SPACING};
      min-width: 0;
      width: 100%;

      textarea {
        border: 1px solid ${FG_COLOR};
        border-radius: ${BORDER_RADIUS};
        font-family: ${({ theme }) => theme.formats.systemFont};
        font-size: 12px;
        padding: ${INNER_SPACING};
        resize: none;
      }
    }

    button {
      background: linear-gradient(
        to bottom right,
        ${FG_LIGHT_COLOR} 0%,
        ${FG_COLOR} 100%
      );
      border: 1px solid ${FG_COLOR};
      border-radius: ${BORDER_RADIUS};
      color: ${BG_COLOR};
      font-size: 14px;
      font-weight: 600;
      padding: 10px 15px;

      &:disabled {
        background: ${DISABLED_COLOR};
      }

      &:active:not(:disabled) {
        background: ${BG_COLOR};
        color: ${FG_COLOR};
      }
    }
  }

  .image {
    display: flex;
    margin: ${OUTER_SPACING};
    margin-top: 0;
    max-height: ${MAX_IMAGE_DIMENTION};
    max-width: ${MAX_IMAGE_DIMENTION};
    overflow: auto;
    place-content: center;
    place-items: center;
    position: relative;

    .status {
      &:empty {
        display: none;
      }

      background-color: ${BG_COLOR};
      border: 1px solid ${FG_COLOR};
      border-radius: ${BORDER_RADIUS};
      box-shadow: rgb(0 0 0 / 20%) 4px 4px 4px;
      margin: 10px;
      padding: 10px;
      position: absolute;
      text-align: center;
    }

    canvas {
      background-color: ${BG_COLOR};
      border: 1px solid ${FG_COLOR};
      border-radius: ${BORDER_RADIUS};
      max-height: 100%;
      max-width: 100%;
    }
  }

  .actions {
    display: flex;
    flex-direction: column;
    flex-shrink: 0;
    gap: ${INNER_SPACING};
    margin-top: auto;
    padding: 0 ${OUTER_SPACING} ${OUTER_SPACING};
    width: 100%;

    ${StyledButton} {
      flex-shrink: 0;
      padding: 0 12px;
      place-items: center;
      white-space: nowrap;
      width: auto;
    }

    .buttons {
      display: flex;
      gap: ${INNER_SPACING};
      height: ${ACTION_BUTTON_HEIGHT}px;

      ${StyledButton} {
        flex: 1;
        min-width: 0;
      }
    }

    .action-status {
      display: flex;
      flex-direction: column;
      font-family: ${({ theme }) => theme.formats.systemFont};
      font-size: 12px;
      gap: 3px;
      height: ${ACTION_STATUS_HEIGHT}px;
      overflow-y: auto;

      p {
        line-height: 16px;
        min-width: 0;
        overflow-wrap: anywhere;
      }

      .row {
        align-items: center;
        display: flex;
        gap: ${INNER_SPACING};
        min-height: ${ACTION_BUTTON_HEIGHT}px;

        p {
          flex: 1;
        }
      }

      .link {
        color: rgb(0 102 204);
        cursor: pointer;
        font: inherit;
        text-decoration: underline;
      }

      .address {
        border: 1px solid rgb(173 173 173);
        font-family: monospace;
        font-size: 11px;
        height: 20px;
        min-height: 20px;
        padding: 0 3px;
        width: 100%;
      }
    }
  }
`;

export default StyledStableDiffusion;
