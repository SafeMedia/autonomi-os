import styled from "styled-components";
import StyledButton from "components/system/Dialogs/StyledButton";
import ScrollBars from "styles/common/ScrollBars";
import { DEFAULT_SCROLLBAR_WIDTH } from "utils/constants";


const ACCENT = "rgb(0 120 215)";
const ACCENT_PRESSED = "rgb(16 110 190)";
const ACCENT_RING = "rgb(0 120 215 / 18%)";
const PAGE = "#f5f6f8";
const CARD_BORDER = "#e4e7eb";
const FIELD_BORDER = "#cfd4da";
const FIELD_DISABLED = "#f1f3f5";
const MUTED = "#6b7280";
const KEEP_KEY_BACKGROUND = "#fff8e6";
const KEEP_KEY_BORDER = "#f0d58c";
const SUBTLE = "#8a93a0";
const SPACING = "12px";
const INNER_SPACING = "8px";
const RADIUS = "10px";
const FIELD_RADIUS = "6px";

const StyledAutonomiAddFile = styled.div`
  ${ScrollBars(DEFAULT_SCROLLBAR_WIDTH, 0, 0, "light")};
  background-color: ${PAGE};
  color: #111827;
  display: flex;
  flex-direction: column;
  font-family: ${({ theme }) => theme.formats.systemFont};
  font-size: 12px;
  gap: ${SPACING};
  height: 100%;
  overflow: hidden auto;
  padding: ${SPACING};
  width: 100%;

  h2 {
    color: ${MUTED};
    font-size: 11px;
    font-weight: 600;
    letter-spacing: 0.06em;
    margin: 0 0 10px;
    text-transform: uppercase;
  }

  p {
    line-height: 16px;
    margin: 0;
    overflow-wrap: anywhere;
  }

  section,
  .upload {
    background-color: #fff;
    border: 1px solid ${CARD_BORDER};
    border-radius: ${RADIUS};
    padding: 14px 16px;
  }

  ${StyledButton} {
    background-color: #fff;
    border: 1px solid ${FIELD_BORDER};
    border-radius: ${FIELD_RADIUS};
    font-family: inherit;
    font-weight: 500;
    height: 30px;
    line-height: 28px;
    min-width: 73px;
    padding: 0 14px;
    place-items: center;
    white-space: nowrap;
    width: auto;

    &:hover {
      background-color: #f1f5f9;
      border-color: ${ACCENT};
    }

    &:focus,
    &.focus {
      border-width: 1px;
      line-height: 28px;
      outline: 2px solid ${ACCENT};
      outline-offset: 1px;
    }

    &:active {
      background-color: #e2e8f0;
      border-color: ${ACCENT_PRESSED};
    }

    &:disabled {
      background-color: ${FIELD_DISABLED};
      border-color: ${CARD_BORDER};
      color: ${SUBTLE};
    }

    &.primary {
      background-color: ${ACCENT};
      border-color: ${ACCENT};
      color: #fff;
      font-weight: 600;

      &:hover,
      &:active {
        background-color: ${ACCENT_PRESSED};
        border-color: ${ACCENT_PRESSED};
      }

      &:disabled {
        background-color: #c9d4df;
        border-color: #c9d4df;
        color: #fff;
      }
    }
  }

  .choose {
    display: flex;
    flex-wrap: wrap;
    gap: ${INNER_SPACING};

    ${StyledButton} {
      flex: 1 1 160px;
    }
  }

  .chosen {
    align-items: center;
    background-color: ${PAGE};
    border-radius: ${FIELD_RADIUS};
    display: flex;
    gap: 10px;
    margin-top: ${SPACING};
    padding: 10px 12px;

    div {
      display: flex;
      flex-direction: column;
      gap: 2px;
      min-width: 0;
    }

    .name {
      font-weight: 600;
    }

    .size,
    .from {
      color: ${MUTED};
    }
  }

  .files-head {
    align-items: center;
    display: flex;
    gap: ${INNER_SPACING};
    justify-content: space-between;
    margin-top: ${SPACING};

    .count {
      font-weight: 600;
    }
  }

  .files {
    display: flex;
    flex-direction: column;
    gap: 4px;
    list-style: none;
    margin: 6px 0 0;
    padding: 0;

    li {
      align-items: center;
      background-color: ${PAGE};
      border-radius: ${FIELD_RADIUS};
      display: grid;
      gap: 10px;
      grid-template-columns: 32px minmax(0, 1fr) auto;
      padding: 8px 12px;
    }

    .what {
      display: flex;
      flex-direction: column;
      gap: 2px;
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

    .size,
    .from,
    .state {
      color: ${MUTED};
    }

    .state.failed {
      color: #b02020;
    }

    .actions {
      align-items: center;
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
      justify-content: flex-end;
    }

    .address {
      border: 1px solid ${FIELD_BORDER};
      border-radius: ${FIELD_RADIUS};
      font-family: monospace;
      font-size: 11px;
      height: 26px;
      padding: 0 8px;
      width: 100%;
    }

    .actions ${StyledButton} {
      height: 26px;
      line-height: 24px;
      min-width: 0;
      padding: 0 10px;
    }
  }

  .remove {
    background: none;
    border: 0;
    color: ${MUTED};
    cursor: pointer;
    font: inherit;
    padding: 0 4px;

    &:hover {
      color: #b02020;
    }

    &:disabled {
      color: ${SUBTLE};
      cursor: default;
    }
  }

  dl {
    align-items: center;
    display: grid;
    gap: ${SPACING};
    grid-template-columns: 104px 1fr;
    margin: 0;
  }

  dt {
    color: ${MUTED};
  }

  dd {
    margin: 0;
    min-width: 0;
  }

  .visibility .choices {
    background-color: ${FIELD_DISABLED};
    border: 1px solid ${CARD_BORDER};
    border-radius: 8px;
    display: inline-flex;
    gap: 2px;
    padding: 2px;

    span {
      position: relative;
    }

    input[type="radio"] {
      cursor: pointer;
      inset: 0;
      margin: 0;
      opacity: 0%;
      position: absolute;

      &:disabled {
        cursor: default;
      }
    }

    label {
      border-radius: ${FIELD_RADIUS};
      display: block;
      line-height: 22px;
      padding: 0 14px;
    }

    input:checked + label {
      background-color: #fff;
      box-shadow: 0 1px 2px rgb(0 0 0 / 12%);
      font-weight: 600;
    }

    input:focus-visible + label {
      outline: 2px solid ${ACCENT};
      outline-offset: 1px;
    }

    input:disabled + label {
      color: ${SUBTLE};
    }
  }

  input[type="text"] {
    border: 1px solid ${FIELD_BORDER};
    border-radius: ${FIELD_RADIUS};
    color: inherit;
    font: inherit;
    height: 30px;
    padding: 0 10px;
    width: 100%;

    &:focus-visible {
      border-color: ${ACCENT};
      box-shadow: 0 0 0 3px ${ACCENT_RING};
      outline: 0;
    }

    &:disabled {
      background-color: ${FIELD_DISABLED};
      color: ${MUTED};
    }
  }

  .hint,
  .note {
    color: ${MUTED};
    margin-top: 4px;
  }

  .upload {
    display: flex;
    flex-direction: column;
    gap: ${INNER_SPACING};

    > ${StyledButton} {
      font-size: 13px;
      height: 36px;
      line-height: 34px;
      width: 100%;
    }
  }

  .status {
    display: flex;
    flex-direction: column;
    gap: ${INNER_SPACING};

    .row {
      align-items: center;
      display: flex;
      flex-wrap: wrap;
      gap: ${INNER_SPACING};

      p {
        flex: 1;
      }
    }

    progress {
      accent-color: ${ACCENT};
      height: 8px;
      width: 100%;
    }

    .address {
      border: 1px solid ${FIELD_BORDER};
      border-radius: ${FIELD_RADIUS};
      font-family: monospace;
      font-size: 11px;
      height: 28px;
      padding: 0 8px;
      width: 100%;
    }

    .link {
      background: none;
      border: 0;
      color: ${ACCENT};
      cursor: pointer;
      font: inherit;
      padding: 0;
      text-decoration: underline;
    }
  }

  .keep-key {
    background-color: ${KEEP_KEY_BACKGROUND};
    border: 1px solid ${KEEP_KEY_BORDER};
    border-radius: ${FIELD_RADIUS};
    display: flex;
    flex-direction: column;
    gap: ${INNER_SPACING};
    padding: 10px 12px;

    .row {
      align-items: center;
      display: flex;
      flex-wrap: wrap;
      gap: ${INNER_SPACING};

      p {
        flex: 1;
      }
    }
  }

  .drop-zone {
    background-color: #fafbfc;
    border: 1.5px dashed #c7ccd3;
    border-radius: ${RADIUS};
    display: flex;
    flex-direction: column;
    gap: 4px;
    padding: 18px 14px;
    text-align: center;

    .drop-icon {
      color: ${SUBTLE};
      margin: 0 auto 4px;
    }

    .choose {
      margin-top: ${SPACING};
    }

    .note {
      margin-top: 0;
    }

    &[data-empty] {
      justify-content: center;
      min-height: 200px;
    }

    &[data-over] {
      background-color: rgb(0 120 215 / 6%);
      border-color: ${ACCENT};

      .drop-icon {
        color: ${ACCENT};
      }
    }

    &[data-locked] {
      opacity: 60%;
    }
  }

  .drop-text {
    font-size: 14px;
    font-weight: 600;
  }
`;

export default StyledAutonomiAddFile;
