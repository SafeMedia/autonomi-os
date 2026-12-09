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

const StyledFilesToUpdate = styled.div`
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

    svg {
      flex-shrink: 0;
    }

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
    justify-content: space-between;

    label {
      align-items: center;
      display: flex;
      gap: 6px;
    }

    margin: 4px ${SPACING} 0;
    padding: 4px 0;

    .find {
      border: 1px solid rgb(173 173 173);
      flex: 1 1 100px;
      font: inherit;
      height: 21px;
      max-width: 200px;
      min-width: 0;
      padding: 0 6px;
    }
  }

  .pager {
    align-items: center;
    color: ${MUTED};
    display: flex;
    flex-shrink: 0;
    gap: 8px;
    justify-content: flex-end;
    padding: 4px ${SPACING};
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
    grid-template-columns: auto 32px minmax(0, 1fr) auto auto auto;
    padding: 6px 0;
  }

  .file.removed {
    grid-template-columns: 32px minmax(0, 1fr) auto;
  }

  .file.for-snapshot {
    grid-template-columns: auto 32px minmax(0, 1fr) auto auto;
  }

  .groups {
    ${ScrollBars(DEFAULT_SCROLLBAR_WIDTH, 0, 0, "light")};
    flex: 1;
    overflow-y: auto;
    padding: 0 ${SPACING};

    .list {
      flex: none;
      overflow-y: visible;
      padding: 0;
    }
  }

  .group-head {
    align-items: center;
    border-bottom: 1px solid ${FAINT_RULE};
    display: flex;
    gap: 8px;
    justify-content: space-between;
    padding: 8px 0 4px;

    .heading {
      font-weight: 600;
    }

    .pager {
      margin-left: auto;
      padding: 0;
    }

    label {
      align-items: center;
      display: flex;
      gap: 6px;
    }
  }

  .removed-head {
    .heading {
      font-weight: 600;
    }

    .buttons {
      display: flex;
      gap: 8px;
    }
  }

  .removed-intro,
  .removed-link {
    color: ${MUTED};
    flex-shrink: 0;
    padding: 4px ${SPACING};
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

  .headline {
    align-items: center;
    display: flex;
    gap: 6px;

    .name {
      min-width: 0;
    }
  }

  /* stylelint-disable-next-line no-descending-specificity */
  .name {
    font-weight: 600;
  }

  .pills {
    border: 1px solid rgb(173 173 173);
    border-radius: 3px;
    display: inline-flex;
    flex-shrink: 0;
    overflow: hidden;
    position: relative;

    input {
      height: 0;
      opacity: 0%;
      position: absolute;
      width: 0;
    }

    .pill {
      color: ${MUTED};
      cursor: pointer;
      display: block;
      font-size: 10px;
      line-height: 14px;
      padding: 0 5px;
    }

    &.locked .pill {
      opacity: 75%;
    }

    input:checked + .pill {
      background-color: rgb(0 120 215);
      color: #fff;
    }

    input:focus-visible + .pill {
      outline: 2px solid rgb(0 120 215);
      outline-offset: -2px;
    }

    input:disabled + .pill {
      cursor: default;
    }
  }

  .folder {
    color: ${MUTED};
  }

  .status {
    color: ${MUTED};
    overflow-wrap: anywhere;

    &.failed {
      color: ${FAILED};
    }
  }

  .size {
    color: ${MUTED};
    min-width: 56px;
    text-align: right;
    white-space: nowrap;
  }

  .file button,
  .link,
  .pager button {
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

  button.trash {
    align-items: center;
    background-color: transparent;
    border: 1px solid transparent;
    color: ${MUTED};
    cursor: pointer;
    display: flex;
    height: 22px;
    justify-content: center;
    padding: 0;
    width: 22px;

    &:disabled {
      background-color: transparent;
      border-color: transparent;
      cursor: default;
      opacity: 40%;
    }

    &:hover:not(:disabled) {
      background-color: rgb(253 231 231);
      border-color: ${FAILED};
      color: ${FAILED};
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

    .visibility {
      display: flex;
      flex-direction: column;
      gap: 2px;

      label {
        align-items: center;
        display: flex;
        gap: 6px;
      }

      .note {
        color: ${MUTED};
      }
    }

    .snapshot-note {
      color: ${MUTED};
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
`;

export default StyledFilesToUpdate;
