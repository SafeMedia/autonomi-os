import styled from "styled-components";
import { pageStyles } from "components/apps/AutonomiBrowser/StyledAutonomiBrowser";
import StyledButton from "components/system/Dialogs/StyledButton";
import ScrollBars from "styles/common/ScrollBars";
import { DEFAULT_SCROLLBAR_WIDTH } from "utils/constants";


const EDITED_ELEMENTS =
  ':where(:not([contenteditable="false"]):not([contenteditable="false"] *))';

const ACCENT = "rgb(0 120 215)";
const RULE = "rgb(225 225 225)";
const FAINT = "rgb(245 245 245)";
const MUTED = "#555";
const FAILED = "rgb(176 32 32)";
const PAGE_BACKGROUND = "#f9f9f9";
const MONOSPACE =
  'SFMono-Regular, Consolas, "Liberation Mono", Menlo, Courier, monospace';

const StyledSiteMaker = styled.div`
  background-color: #fff;
  color: #000;
  display: flex;
  flex: 1;
  flex-direction: row;
  font-family: ${({ theme }) => theme.formats.systemFont};
  font-size: 12px;
  height: 100%;
  min-height: 0;
  width: 100%;

  p,
  h3 {
    margin: 0;
    overflow-wrap: anywhere;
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

    &[aria-pressed="true"] {
      background-color: rgb(229 243 255);
      border-color: ${ACCENT};
    }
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

  .pages {
    border-right: 1px solid ${RULE};
    display: flex;
    flex-direction: column;
    flex-shrink: 0;
    width: 240px;

    .crumbs {
      align-items: center;
      display: flex;
      flex-wrap: wrap;
      font-weight: 600;
      gap: 6px;
      padding: 8px 8px 0;

      .crumb {
        background: none;
        border: 0;
        color: ${ACCENT};
        cursor: pointer;
        font: inherit;
        padding: 0;

        &:hover {
          text-decoration: underline;
        }

        &:focus-visible {
          outline: 1px solid ${ACCENT};
          outline-offset: 1px;
        }
      }
    }

    .toolbar {
      border-bottom: 1px solid ${RULE};
      padding: 8px;
    }

    .naming {
      border-bottom: 1px solid ${RULE};
      display: flex;
      flex-direction: column;
      gap: 6px;
      padding: 8px;

      label {
        display: flex;
        flex-direction: column;
        gap: 4px;
      }

      input {
        font: inherit;
        padding: 3px 4px;
      }
    }

    .lists {
      ${ScrollBars(DEFAULT_SCROLLBAR_WIDTH)};
      flex: 1;
      overflow-y: auto;
    }

    .group {
      color: ${MUTED};
      font-size: 11px;
      margin: 0;
      padding: 8px 10px 0;
      text-transform: uppercase;
    }

    ul {
      list-style: none;
      margin: 0;
      padding: 4px 0;
    }

    li {
      padding: 0;

      &.empty {
        color: ${MUTED};
        padding: 12px 10px;
      }
    }

    li > button {
      background: none;
      border: 0;
      border-left: 3px solid transparent;
      color: inherit;
      cursor: default;
      display: flex;
      flex-direction: column;
      font-family: inherit;
      font-size: inherit;
      gap: 2px;
      padding: 6px 8px;
      text-align: left;
      width: 100%;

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

      .name {
        font-weight: 600;
        overflow-wrap: anywhere;
      }

      .where {
        color: ${MUTED};
        font-size: 11px;
        overflow-wrap: anywhere;
      }
    }

    .unsaved {
      border-top: 1px solid ${RULE};
      display: flex;
      flex-direction: column;
      gap: 6px;
      padding: 8px;
    }

    .message {
      border-top: 1px solid ${RULE};
      min-height: 32px;
      padding: 8px;
    }
  }

  .editor {
    display: flex;
    flex: 1;
    flex-direction: column;
    min-width: 0;

    .welcome {
      color: ${MUTED};
      padding: 24px;
    }

    header {
      border-bottom: 1px solid ${RULE};
      display: flex;
      flex-direction: column;
      gap: 6px;
      padding: 8px 12px;

      .views ${StyledButton} {
        &[aria-pressed="true"] {
          font-weight: 600;
        }
      }

      .toolbar {
        border-top: 1px solid ${RULE};
        padding-top: 6px;
      }
    }

    .publishing {
      border-bottom: 1px solid ${RULE};
      display: flex;
      flex: 0 0 auto;
      flex-direction: column;
      gap: 6px;
      height: auto;
      min-height: 0;
      padding: 8px 12px;

      code {
        font-family: ${MONOSPACE};
        font-size: 11px;
        overflow-wrap: anywhere;
      }

      input.address {
        font-family: ${MONOSPACE};
        width: 100%;
      }

      progress {
        width: 100%;
      }

      ol {
        margin: 4px 0 0;
        padding-left: 18px;
      }

      summary {
        cursor: default;
      }
    }

    .dialog {
      background-color: ${FAINT};
      border-bottom: 1px solid ${RULE};
      display: grid;
      gap: 8px 12px;
      grid-template-columns: max-content 1fr;
      padding: 10px 12px;

      label {
        align-self: center;
        color: ${MUTED};
      }

      input,
      select {
        min-width: 0;
        width: 100%;
      }

      input.address {
        font-family: ${MONOSPACE};
      }

      .wide {
        grid-column: 1 / -1;
      }
    }

    .page {
      display: flex;
      flex: 1;
      flex-direction: column;
      min-height: 0;
    }

    .source {
      ${ScrollBars(DEFAULT_SCROLLBAR_WIDTH)};
      border: 0;
      border-radius: 0;
      flex: 1;
      font-family: ${MONOSPACE};
      font-size: 13px;
      line-height: 1.5;
      padding: 16px 32px;
      resize: none;
      white-space: pre;
    }
  }

  .surface,
  .preview {
    ${ScrollBars(DEFAULT_SCROLLBAR_WIDTH, 0, 0, "light")};
    background-color: ${PAGE_BACKGROUND};
    box-sizing: border-box;
    flex: 1;
    font-family: ${({ theme }) => theme.formats.systemFont};
    font-size: 16px;
    line-height: 1.5;
    min-height: 0;
    overflow-wrap: break-word;
    overflow-y: auto;
    padding: 16px 32px;
    user-select: text;
    width: 100%;

    &:focus {
      outline: none;
    }

    &[hidden] {
      display: none;
    }
  }

  .preview {
    ${pageStyles()}
  }

  .surface {
    ${pageStyles(EDITED_ELEMENTS)}
    a {
      cursor: text;

      &:hover {
        text-decoration: none;
      }
    }

    td[data-empty],
    th[data-empty] {
      min-width: 2em;
    }

    > p[data-empty]::before,
    > :is(h1, h2, h3, h4, h5, h6)[data-path="0"][data-empty]::before {
      color: #999;
      content: "Write here…";
      float: left;
      height: 0;
      pointer-events: none;
    }

    > :is(h1, h2, h3, h4, h5, h6)[data-path="0"][data-empty]::before {
      content: "Title of the page";
    }

    [data-loose="false"] > li > p {
      margin: 0;
    }

    li[data-checked] > input[type="checkbox"] {
      font-size: inherit;
      margin: 3px calc(3px + 0.26em) 3px 4px;

      + p {
        display: inline;
      }
    }

    [data-loose="true"] > li[data-checked] {
      margin-block: 1em;
    }

    img.network {
      background-color: #fff;
      border: 1px dashed #999;
      border-radius: 3px;
      color: ${MUTED};
      display: inline-block;
      font-size: 13px;
      min-height: 2em;
      min-width: 8em;
      padding: 8px 12px;
    }

    .tag {
      background-color: rgb(27 31 35 / 8%);
      border-radius: 3px;
      color: ${MUTED};
      font-family: ${MONOSPACE};
      font-size: 75%;
      padding: 0.1em 0.3em;
      user-select: none;
    }

    .code,
    .html {
      font-size: 85%;
      line-height: 1.45em;
      margin: 1em 0;
      position: relative;

      textarea {
        background-color: #f6f8fa;
        border: 0;
        border-radius: 3px;
        box-sizing: border-box;
        color: #000;
        display: block;
        font-family: monospace;
        font-size: 85%;
        line-height: inherit;
        min-height: 2.5em;
        padding: 16px calc(16px + 0.4em);
        resize: none;
        white-space: pre;
        width: 100%;
      }
    }

    .code textarea:not([data-language=""]) {
      font-size: 100%;
      padding-inline: 16px;
    }

    .html::before {
      color: ${MUTED};
      content: "HTML";
      font-family: ${({ theme }) => theme.formats.systemFont};
      font-size: 10px;
      letter-spacing: 0.04em;
      position: absolute;
      right: 8px;
      top: 4px;
    }

    /* stylelint-disable-next-line no-descending-specificity */
    .html textarea {
      border: 1px dashed #bbb;
    }
  }
`;

export default StyledSiteMaker;
