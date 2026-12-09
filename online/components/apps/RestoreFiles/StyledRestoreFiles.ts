import styled from "styled-components";
import StyledButton from "components/system/Dialogs/StyledButton";
import ScrollBars from "styles/common/ScrollBars";
import { DEFAULT_SCROLLBAR_WIDTH } from "utils/constants";

const ACCENT = "rgb(0 120 215)";
const RULE = "rgb(225 225 225)";
const FAINT_RULE = "rgb(240 240 240)";
const MUTED = "#555";
const FAILED = "rgb(176 32 32)";
const SPACING = "12px";

const StyledRestoreFiles = styled.div`
  background-color: #fff;
  color: #000;
  display: flex;
  flex-direction: column;
  font-family: ${({ theme }) => theme.formats.systemFont};
  font-size: 12px;
  height: 100%;
  width: 100%;

  p {
    line-height: 16px;
    margin: 0;
    overflow-wrap: anywhere;
  }

  ${StyledButton} {
    min-width: 73px;
    padding: 0 12px;
    place-items: center;
    white-space: nowrap;
    width: auto;
  }

  > header + * {
    height: auto;
  }

  > header {
    align-items: center;
    border-bottom: 1px solid ${RULE};
    display: flex;
    flex-shrink: 0;
    gap: 8px;
    padding: 8px ${SPACING};

    .intro {
      flex: 1;
    }
  }

  .notes {
    color: ${MUTED};
    display: flex;
    flex-direction: column;
    flex-shrink: 0;
    gap: 2px;
    padding: 6px ${SPACING} 0;

    &:empty {
      display: none;
    }
  }

  .all {
    align-items: center;
    border-bottom: 1px solid ${FAINT_RULE};
    display: flex;
    flex-shrink: 0;
    gap: 6px;
    margin: 4px ${SPACING} 0;
    padding: 4px 0;
  }

  .list {
    ${ScrollBars(DEFAULT_SCROLLBAR_WIDTH, 0, 0, "light")};
    flex: 1;
    list-style: none;
    margin: 0;
    overflow-y: auto;
    padding: 0 ${SPACING};
  }

  .empty {
    color: ${MUTED};
    padding: 24px 0;
    text-align: center;
  }

  .file {
    align-items: center;
    border-bottom: 1px solid ${FAINT_RULE};
    display: grid;
    gap: 8px;
    grid-template-columns: auto 32px minmax(0, 1fr) auto auto auto auto;
    padding: 6px 0;
  }

  .what {
    display: flex;
    flex-direction: column;
    min-width: 0;

    span {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
  }

  .name {
    font-weight: 600;
  }

  .folder {
    color: ${MUTED};
  }

  .status {
    color: ${MUTED};
    overflow-wrap: anywhere;

    progress {
      display: block;
      height: 6px;
      margin-top: 3px;
      max-width: 200px;
      width: 100%;
    }

    &.failed {
      color: ${FAILED};
    }
  }

  .when,
  .address {
    color: ${MUTED};
    white-space: nowrap;
  }

  .address {
    font-family: monospace;
    font-size: 11.5px;
    user-select: text;
  }

  .size {
    color: ${MUTED};
    min-width: 56px;
    text-align: right;
    white-space: nowrap;
  }

  .file button,
  .link {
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

  .link {
    margin-left: 6px;
  }

  input[type="checkbox"] {
    accent-color: ${ACCENT};
    margin: 0;
  }

  > footer {
    border-top: 1px solid ${RULE};
    display: flex;
    flex-direction: column;
    flex-shrink: 0;
    gap: 8px;
    padding: 8px ${SPACING};

    .bar {
      align-items: center;
      display: flex;
      gap: 8px;
      justify-content: space-between;
    }

    .ended {
      color: ${MUTED};
    }

    .question {
      background-color: rgb(229 241 251);
      border: 1px solid rgb(180 210 240);
      display: flex;
      flex-direction: column;
      gap: 6px;
      padding: 8px;

      .note {
        color: ${MUTED};
      }

      .buttons {
        display: flex;
        gap: 8px;
        justify-content: flex-end;
      }
    }
  }

  .what .question {
    background-color: rgb(229 241 251);
    border: 1px solid rgb(180 210 240);
    display: flex;
    flex-direction: column;
    gap: 6px;
    margin-top: 4px;
    padding: 6px 8px;

    .buttons {
      display: flex;
      gap: 8px;
      justify-content: flex-end;
    }
  }
`;

export default StyledRestoreFiles;
