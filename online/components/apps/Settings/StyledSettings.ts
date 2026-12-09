import styled from "styled-components";
import StyledButton from "components/system/Dialogs/StyledButton";
import ScrollBars from "styles/common/ScrollBars";
import { DEFAULT_SCROLLBAR_WIDTH } from "utils/constants";

const ACCENT = "rgb(0 120 215)";
const RULE = "rgb(217 217 217)";
const FAINT_RULE = "rgb(240 240 240)";
const MUTED = "#555";
const PROBLEM = "rgb(176 32 32)";

const StyledSettings = styled.div`
  background-color: #fff;
  color: #000;
  display: flex;
  font-family: ${({ theme }) => theme.formats.systemFont};
  font-size: 12px;
  height: 100%;
  width: 100%;

  ${StyledButton} {
    flex-shrink: 0;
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

  .sections {
    background-color: ${FAINT_RULE};
    border-right: 1px solid ${RULE};
    display: flex;
    flex-direction: column;
    flex-shrink: 0;
    gap: 2px;
    padding: 8px 0;
    width: 150px;

    button {
      background-color: transparent;
      border: 0;
      border-left: 3px solid transparent;
      color: inherit;
      font: inherit;
      padding: 8px 12px 8px 9px;
      text-align: left;

      &:hover {
        background-color: rgb(229 241 251);
      }

      &[aria-selected="true"] {
        background-color: #fff;
        border-left-color: ${ACCENT};
        font-weight: 600;
      }

      &:focus-visible {
        outline: 1px solid ${ACCENT};
        outline-offset: -2px;
      }
    }
  }

  .pane {
    ${ScrollBars(DEFAULT_SCROLLBAR_WIDTH, 0, 0, "light")};
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: 6px;
    min-width: 0;
    overflow-y: auto;
    padding: 12px 16px 16px;

    h2 {
      font-size: 15px;
      font-weight: 600;
      margin: 0 0 6px;
    }

    h3 {
      font-size: 13px;
      font-weight: 600;
      margin: 4px 0 0;
    }
  }

  .setting {
    align-items: center;
    border-bottom: 1px solid ${FAINT_RULE};
    display: flex;
    gap: 16px;
    justify-content: space-between;
    padding: 8px 0 10px;
  }

  .words {
    display: flex;
    flex-direction: column;
    gap: 3px;
    min-width: 0;
  }

  .label {
    font-weight: 600;
  }

  .help,
  .later {
    color: ${MUTED};
  }

  .address {
    font-family: monospace;
    font-size: 11.5px;
    user-select: text;
  }

  .problem {
    color: ${PROBLEM};
  }

  .confirm {
    background-color: rgb(229 241 251);
    border: 1px solid rgb(180 210 240);
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 8px;

    .buttons {
      display: flex;
      gap: 8px;
      justify-content: flex-end;
    }
  }

  .name {
    font-size: 13px;
    font-weight: 600;
  }

  .link {
    align-self: flex-start;
    background-color: transparent;
    border: 0;
    color: ${ACCENT};
    cursor: pointer;
    font: inherit;
    padding: 0;
    text-decoration: underline;

    &:focus-visible {
      outline: 1px solid ${ACCENT};
      outline-offset: 1px;
    }
  }

  .connections,
  .places,
  .radio-group {
    border-bottom: 1px solid ${FAINT_RULE};
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 8px 0 10px;

    .level {
      align-items: flex-start;
      display: flex;
      gap: 8px;
      line-height: 16px;

      input {
        accent-color: ${ACCENT};
        flex-shrink: 0;
        margin: 1px 0 0;
      }
    }

    .name {
      font-weight: 600;
    }
  }

  .ant-models {
    display: flex;
    flex-direction: column;
    margin: 0;
    padding: 0;

    .label .help {
      font-weight: 400;
    }
  }

  .model-notice,
  .privacy {
    padding: 4px 0;
  }

  .knowledge {
    display: flex;
    flex-direction: column;
    gap: 4px;
    padding: 8px 0 10px;
  }

  .folders {
    border-bottom: 1px solid ${FAINT_RULE};
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 8px 0 10px;

    .folder {
      align-items: center;
      display: flex;
      gap: 8px;
      line-height: 16px;

      input {
        accent-color: ${ACCENT};
        flex-shrink: 0;
        margin: 0;
      }
    }
  }

  .actions {
    display: flex;
    flex-shrink: 0;
    gap: 8px;
  }

  .pending {
    display: flex;
    flex-direction: column;
    gap: 3px;

    .link {
      align-self: auto;
    }
  }
`;

export default StyledSettings;
