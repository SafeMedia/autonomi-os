import styled from "styled-components";
import StyledButton from "components/system/Dialogs/StyledButton";
import ScrollBars from "styles/common/ScrollBars";
import { DEFAULT_SCROLLBAR_WIDTH } from "utils/constants";

const ACCENT = "rgb(0 120 215)";
const FAINT_RULE = "rgb(240 240 240)";
const RULE = "rgb(225 225 225)";
const BORDER = "rgb(173 173 173)";
const MUTED = "#555";
const FAILED = "rgb(176 32 32)";

const StyledUploads = styled.div`
  background-color: #fff;
  color: #000;
  display: flex;
  flex-direction: column;
  font-family: ${({ theme }) => theme.formats.systemFont};
  font-size: 12px;
  height: 100%;
  width: 100%;

  ${StyledButton} {
    min-width: 73px;
    padding: 0 12px;
    place-items: center;
    white-space: nowrap;
    width: auto;
  }

  p {
    line-height: 16px;
    margin: 0;
    overflow-wrap: anywhere;
  }

  > .notice {
    align-items: flex-start;
    background-color: rgb(255 244 206);
    border-bottom: 1px solid rgb(240 220 150);
    display: flex;
    flex-shrink: 0;
    gap: 8px;
    padding: 6px 12px;

    span {
      flex: 1;
    }

    .fix {
      background-color: rgb(225 225 225);
      border: 1px solid rgb(173 173 173);
      color: #000;
      flex-shrink: 0;
      font: inherit;
      height: 21px;
      padding: 0 10px;

      &:focus-visible {
        outline: 2px solid ${ACCENT};
        outline-offset: 1px;
      }
    }

    .dismiss {
      background-color: transparent;
      border: 0;
      color: inherit;
      cursor: pointer;
      font-size: 16px;
      line-height: 16px;
      padding: 0 4px;

      &:focus-visible {
        outline: 1px solid ${ACCENT};
      }
    }
  }

  > .tabs {
    border-bottom: 1px solid ${RULE};
    display: flex;
    flex-shrink: 0;
    gap: 4px;
    padding: 0 12px;

    button {
      background-color: transparent;
      border: 0;
      border-bottom: 2px solid transparent;
      color: ${MUTED};
      cursor: pointer;
      font: inherit;
      height: 32px;
      padding: 0 8px;

      &:hover {
        color: #000;
      }

      &[aria-selected="true"] {
        border-bottom-color: ${ACCENT};
        color: #000;
        font-weight: 600;
      }

      &:focus-visible {
        outline: 2px solid ${ACCENT};
        outline-offset: -2px;
      }
    }
  }

  > .pane {
    display: flex;
    flex: 1;
    flex-direction: column;
    min-height: 0;
  }

  .files-bar {
    align-items: center;
    display: flex;
    flex-shrink: 0;
    flex-wrap: wrap;
    gap: 6px 8px;
    padding: 8px 12px 4px;
  }

  .kinds {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;

    button {
      background-color: #fff;
      border: 1px solid ${BORDER};
      border-radius: 11px;
      color: #000;
      cursor: pointer;
      font: inherit;
      height: 22px;
      padding: 0 9px;

      &:hover {
        background-color: rgb(229 241 251);
        border-color: ${ACCENT};
      }

      &[aria-pressed="true"] {
        background-color: ${ACCENT};
        border-color: ${ACCENT};
        color: #fff;
      }

      &:focus-visible {
        outline: 2px solid ${ACCENT};
        outline-offset: 1px;
      }
    }

    .count {
      font-variant-numeric: tabular-nums;
      margin-left: 5px;
      opacity: 80%;
    }
  }

  .find {
    border: 1px solid ${BORDER};
    flex: 1 1 100px;
    font: inherit;
    height: 21px;
    max-width: 200px;
    min-width: 0;
    padding: 0 6px;
  }

  .refresh {
    margin-left: auto;
  }

  .looking,
  .note {
    color: ${MUTED};
    flex-shrink: 0;
    padding: 0 12px 4px;
  }

  .list {
    ${ScrollBars(DEFAULT_SCROLLBAR_WIDTH, 0, 0, "light")};
    flex: 1;
    overflow-y: auto;
    padding: 4px 12px 12px;
  }

  .empty {
    color: ${MUTED};
    padding: 24px 0;
    text-align: center;
  }

  section > header {
    align-items: center;
    display: flex;
    gap: 8px;
    justify-content: space-between;
  }

  h3 {
    color: ${MUTED};
    font-size: 11px;
    font-weight: 600;
    letter-spacing: 0.04em;
    margin: 12px 0 4px;
    text-transform: uppercase;
  }

  .confirm {
    background-color: rgb(229 241 251);
    border: 1px solid rgb(180 210 240);
    display: flex;
    flex-direction: column;
    gap: 8px;
    margin: 4px 0;
    padding: 8px;

    .buttons {
      display: flex;
      gap: 8px;
      justify-content: flex-end;
    }
  }

  ul {
    list-style: none;
    margin: 0;
    padding: 0;
  }

  .upload {
    border-bottom: 1px solid ${FAINT_RULE};
    display: flex;
    flex-direction: column;
    gap: 4px;
    padding: 8px 0;
  }

  .head {
    align-items: center;
    display: flex;
    gap: 8px;
    min-height: 20px;
  }

  .name {
    flex: 1;
    font-weight: 600;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .head .count {
    color: ${MUTED};
    flex-shrink: 0;
    font-size: 11px;
  }

  .cancel {
    background-color: transparent;
    border: 0;
    color: #000;
    display: grid;
    flex-shrink: 0;
    height: 20px;
    padding: 0;
    place-items: center;
    width: 20px;

    svg {
      fill: currentcolor;
      height: 9px;
      width: 9px;
    }

    &:hover {
      background-color: rgb(0 0 0 / 8%);
    }

    &:focus-visible {
      outline: 2px solid ${ACCENT};
    }
  }

  progress {
    accent-color: ${ACCENT};
    height: 8px;
    width: 100%;
  }

  .failed .status {
    color: ${FAILED};
  }

  .where {
    color: ${MUTED};
    font-size: 11px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .details {
    color: ${MUTED};
    font-size: 11px;

    span + span::before {
      content: " · ";
    }
  }

  .actions,
  .address {
    align-items: center;
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }

  .short,
  .full {
    font-family: monospace;
  }

  .full {
    user-select: all;
  }

  .places {
    display: flex;
    flex-direction: column;
    gap: 2px;

    li {
      align-items: center;
      display: flex;
      gap: 6px;
    }

    .where {
      flex: 1;
      min-width: 0;
    }
  }

  .unread {
    color: ${MUTED};
    font-size: 11px;
  }

  .private {
    border: 1px solid rgb(173 173 173);
    border-radius: 3px;
    color: ${MUTED};
    font-size: 11px;
    line-height: 17px;
    padding: 0 6px;
  }

  .actions button,
  .address button,
  .places button,
  .clear,
  .refresh,
  .more button {
    background-color: rgb(225 225 225);
    border: 1px solid rgb(173 173 173);
    color: #000;
    font: inherit;
    height: 21px;
    padding: 0 10px;

    &:hover {
      background-color: rgb(229 241 251);
      border-color: ${ACCENT};
    }

    &:focus-visible {
      outline: 2px solid ${ACCENT};
      outline-offset: 1px;
    }

    &:disabled {
      background-color: rgb(240 240 240);
      border-color: rgb(204 204 204);
      color: #808080;
    }
  }

  .actions .pay {
    background-color: ${ACCENT};
    border-color: ${ACCENT};
    color: #fff;

    &:hover {
      background-color: rgb(16 110 190);
    }
  }

  .more {
    display: flex;
    justify-content: center;
    padding: 8px 0;
  }
`;

export default StyledUploads;
