import styled from "styled-components";
import StyledButton from "components/system/Dialogs/StyledButton";
import ScrollBars from "styles/common/ScrollBars";
import { DEFAULT_SCROLLBAR_WIDTH } from "utils/constants";


const ACCENT = "rgb(0 120 215)";
const RULE = "rgb(225 225 225)";
const FAINT = "rgb(245 245 245)";
const MUTED = "#555";
const FAILED = "rgb(176 32 32)";
const CHANGED = "rgb(176 92 0)";
const UPLOADED = "rgb(16 124 16)";

const StyledCatalogCrafter = styled.div`
  background-color: #fff;
  color: #000;
  display: flex;
  flex-direction: row;
  font-family: ${({ theme }) => theme.formats.systemFont};
  font-size: 12px;
  height: 100%;
  width: 100%;

  p,
  h2,
  h3 {
    margin: 0;
    overflow-wrap: anywhere;
  }

  h2 {
    font-size: 15px;
    font-weight: 600;
  }

  h3 {
    color: ${MUTED};
    font-size: 11px;
    font-weight: 600;
    letter-spacing: 0.04em;
    text-transform: uppercase;
  }

  ${StyledButton} {
    font-size: 12px;
    height: 26px;
    min-width: 0;
    padding: 0 10px;
    white-space: nowrap;
    width: auto;
  }

  input,
  select,
  textarea {
    border: 1px solid rgb(170 170 170);
    border-radius: 2px;
    font-family: inherit;
    font-size: 12px;
    padding: 4px 6px;

    &:focus {
      border-color: ${ACCENT};
      outline: none;
    }
  }

  textarea {
    min-height: 56px;
    resize: vertical;
  }

  .muted {
    color: ${MUTED};
  }

  .problem {
    color: ${FAILED};
  }

  .row {
    align-items: center;
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }

  .catalogs {
    border-right: 1px solid ${RULE};
    display: flex;
    flex-direction: column;
    flex-shrink: 0;
    width: 300px;

    ul {
      ${ScrollBars(DEFAULT_SCROLLBAR_WIDTH)};
      flex: 1;
      list-style: none;
      margin: 0;
      overflow-y: auto;
      padding: 4px 0;
    }

    li {
      padding: 0;

      &.empty {
        padding: 12px 10px;
      }
    }

    li > button {
      align-items: flex-start;
      background: none;
      border: 0;
      border-left: 3px solid transparent;
      color: inherit;
      cursor: default;
      display: flex;
      font-family: inherit;
      font-size: inherit;
      gap: 8px;
      padding: 6px 8px;
      text-align: left;
      width: 100%;

      > * {
        flex-shrink: 0;
      }

      .text {
        display: flex;
        flex: 1;
        flex-direction: column;
        gap: 2px;
        min-width: 0;
      }

      &:hover {
        background-color: ${FAINT};
      }

      &:focus-visible {
        outline: 1px solid ${ACCENT};
        outline-offset: -1px;
      }

      &[aria-current="true"] {
        background-color: rgb(229 243 255);
        border-left-color: ${ACCENT};
      }

      img {
        height: 24px;
        width: 24px;
      }

      .name {
        font-weight: 600;
      }

      .where,
      .state {
        color: ${MUTED};
        font-size: 11px;
      }

      .state.uploaded {
        color: ${UPLOADED};
      }

      .state.changed {
        color: ${CHANGED};
      }

      .state.followed {
        color: ${UPLOADED};
      }

      .state.followed.waiting {
        color: ${CHANGED};
      }
    }

    .download {
      border-top: 1px solid ${RULE};
      display: flex;
      flex-direction: column;
      gap: 6px;
      padding: 8px;

      input {
        font-family: ui-monospace, Menlo, Consolas, monospace;
        min-width: 0;
        width: 100%;
      }
    }

    .message {
      border-top: 1px solid ${RULE};
      min-height: 32px;
      padding: 8px;
    }

    .unsaved {
      border-top: 1px solid ${RULE};
      display: flex;
      flex-direction: column;
      gap: 6px;
      padding: 8px;
    }

    .toolbar {
      border-bottom: 1px solid ${RULE};
      padding: 8px;
    }

    .new {
      position: relative;

      .kinds {
        background-color: #fff;
        border: 1px solid ${RULE};
        box-shadow: 0 4px 12px rgb(0 0 0 / 15%);
        display: flex;
        flex-direction: column;
        left: 0;
        padding: 4px;
        position: absolute;
        top: 100%;
        z-index: 2;

        button {
          align-items: center;
          background: none;
          border: 0;
          cursor: pointer;
          display: flex;
          font-family: inherit;
          font-size: 12px;
          gap: 8px;
          padding: 6px 10px;
          text-align: left;
          white-space: nowrap;

          &:hover {
            background-color: ${FAINT};
          }
        }

        hr {
          border: 0;
          border-top: 1px solid ${RULE};
          margin: 4px 0;
        }
      }
    }
  }

  .editor {
    ${ScrollBars(DEFAULT_SCROLLBAR_WIDTH)};

    .row > ${StyledButton} {
      flex-shrink: 0;
    }

    display: flex;
    flex: 1;
    flex-direction: column;
    gap: 12px;
    min-width: 0;
    overflow-y: auto;
    padding: 12px;

    .welcome {
      color: ${MUTED};
      padding: 24px;
    }

    /* stylelint-disable-next-line no-descending-specificity */
    > header + * {
      height: auto;
    }

    header {
      display: flex;
      flex-direction: column;
      gap: 8px;

      .title {
        align-items: center;
        display: flex;
        gap: 10px;

        img {
          height: 32px;
          width: 32px;
        }
      }
    }

    .title input {
      flex: 1;
      font-size: 15px;
      font-weight: 600;
    }

    table {
      border-collapse: collapse;
      width: 100%;

      th,
      td {
        border-bottom: 1px solid ${RULE};
        overflow: hidden;
        padding: 5px 6px;
        text-align: left;
        text-overflow: ellipsis;
        white-space: nowrap;
      }

      th {
        color: ${MUTED};
        font-weight: 600;
      }

      tbody tr {
        cursor: default;

        &:hover {
          background-color: ${FAINT};
        }

        &[aria-selected="true"] {
          background-color: rgb(229 243 255);
        }
      }
    }

    table.items {
      table-layout: fixed;

      th:first-child {
        width: 34%;
      }

      td:first-child {
        overflow-wrap: anywhere;
        white-space: normal;
      }
    }

    .fields {
      border: 1px solid ${RULE};
      display: grid;
      gap: 8px 12px;
      grid-template-columns: max-content 1fr;
      padding: 12px;

      label {
        align-self: center;
        color: ${MUTED};
      }

      input,
      select,
      textarea {
        width: 100%;
      }

      .wide {
        grid-column: 1 / -1;
      }

      .picture {
        align-items: center;
        display: flex;
        gap: 10px;

        img {
          border: 1px solid ${RULE};
          height: 48px;
          object-fit: cover;
          width: 84px;
        }
      }
    }

    .kind-fields {
      /* stylelint-disable-next-line no-descending-specificity */
      td {
        overflow: visible;
        white-space: normal;
      }

      input {
        width: 100%;
      }

      select {
        min-width: 96px;
      }

      .actions {
        white-space: nowrap;
        width: 1%;

        .row {
          flex-wrap: nowrap;
        }
      }
    }

    .lasting {
      border: 1px solid ${RULE};
      display: flex;
      flex-direction: column;
      gap: 6px;
      padding: 8px 12px;

      p {
        margin: 0;
      }

      .address {
        align-items: center;
        display: flex;
        flex-wrap: wrap;
        gap: 8px;
      }

      code {
        font-family: ui-monospace, Menlo, Consolas, monospace;
        font-size: 11px;
        overflow-wrap: anywhere;
      }

      .problem {
        color: rgb(200 60 40);
      }

      .question,
      .changes,
      .list {
        border-top: 1px solid ${RULE};
        display: flex;
        flex-direction: column;
        gap: 6px;
        padding-top: 6px;
      }

      ul,
      ol {
        display: flex;
        flex-direction: column;
        gap: 4px;
        margin: 0;
        padding-left: 18px;
      }

      li {
        align-items: center;
        display: flex;
        flex-wrap: wrap;
        gap: 8px;
        justify-content: space-between;
      }
    }

    .versions {
      border: 1px solid ${RULE};
      padding: 8px 12px;

      ol {
        margin: 6px 0 0;
        padding-left: 18px;
      }

      code {
        font-family: ui-monospace, Menlo, Consolas, monospace;
        font-size: 11px;
      }
    }

    .upload {
      border-top: 1px solid ${RULE};
      display: flex;
      flex-direction: column;
      gap: 6px;
      padding-top: 10px;

      input.address {
        font-family: ui-monospace, Menlo, Consolas, monospace;
        width: 100%;
      }

      progress {
        width: 100%;
      }
    }
  }
`;

export default StyledCatalogCrafter;
