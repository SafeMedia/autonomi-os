import styled, { css, type RuleSet } from "styled-components";
import StyledButton from "components/system/Dialogs/StyledButton";
import ScrollBars from "styles/common/ScrollBars";
import { DEFAULT_SCROLLBAR_WIDTH } from "utils/constants";


const BAR_TEXT = "rgb(240 240 240)";
const PAGE_BACKGROUND = "#f9f9f9";
const SEARCH_INK = "#202124";
const SEARCH_MUTED = "#70757a";
const SEARCH_RULE = "#dfe1e5";
const LOGO_INK = "#1a56db";
const MONOSPACE =
  'SFMono-Regular, Consolas, "Liberation Mono", Menlo, Courier, monospace';

export const pageStyles = (elements = "*"): RuleSet<object> => css`
  ${elements} {
    all: revert;
    user-select: text;
  }

  a {
    color: #0366d6;
    cursor: pointer;
    text-decoration: none;

    &:hover {
      text-decoration: underline;
    }

    &[aria-disabled="true"] {
      color: #6a737d;
      cursor: not-allowed;
      text-decoration: underline dotted;
    }
  }

  img {
    max-width: 100%;
  }

  h1,
  h2 {
    border-bottom: 1px solid #ccc;
    margin: 10px 0;
  }

  h1 {
    font-size: 2em;
    padding: 9px 0;

    &:first-child {
      margin-top: 0;
    }
  }

  h2 {
    font-size: 1.5em;
    padding: 7px 0;
  }

  h3 {
    font-size: 1em;
    padding: 5px 0;
  }

  ul {
    line-height: 1.6;
    padding-inline-start: 30px;
  }

  table {
    border: 1px solid #ddd;
    border-collapse: collapse;
    border-spacing: 0;

    td,
    th {
      border: 1px solid #ddd;
      padding: 5px;
    }
  }

  pre {
    background-color: #f6f8fa;
    border-radius: 3px;
    font-family: ${MONOSPACE};
    font-size: 85%;
    line-height: 1.45;
    overflow: auto;
    padding: 16px;
  }

  code:not([class]) {
    background-color: rgb(27 31 35 / 5%);
    border-radius: 3px;
    font-size: 85%;
    margin: 0;
    padding: 0.2em 0.4em;
  }
`;

const StyledAutonomiBrowser = styled.div`
  background-color: ${PAGE_BACKGROUND};
  display: flex;
  flex: 1;
  flex-direction: column;
  min-height: 0;

  &[hidden] {
    display: none;
  }

  nav {
    background-color: rgb(87 87 87);
    display: flex;
    flex-shrink: 0;
    padding: 4px 0;
    place-content: center;
    place-items: center;

    div {
      display: flex;
      justify-content: space-around;
      margin-right: 2px;
      min-width: 132px;
      padding-left: 4px;
      width: 142px;
    }


    .bookmarking {
      flex-shrink: 0;
      gap: 2px;
      margin: 0 8px 0 0;
      min-width: auto;
      padding: 0;
      width: auto;

      .star[aria-pressed="true"] svg {
        fill: rgb(168 199 250);
      }
    }

    button {
      border-radius: 50%;
      display: flex;
      flex-shrink: 0;
      height: 28px;
      place-content: center;
      place-items: center;
      transition: background 0.2s ease-in-out;
      width: 28px;

      /* stylelint-disable-next-line no-descending-specificity */
      svg {
        fill: ${BAR_TEXT};
        height: 20px;
        width: 20px;
      }

      &:hover {
        background-color: rgb(103 103 103);
      }

      &:active {
        background-color: rgb(110 110 110);
      }

      &:disabled {
        background-color: inherit;

        /* stylelint-disable-next-line no-descending-specificity */
        svg {
          fill: rgb(152 152 152);
        }
      }
    }

    input {
      background-color: rgb(64 62 65);
      border-radius: 18px;
      color: rgb(255 255 255);
      font-family: ${({ theme }) => theme.formats.systemFont};
      font-size: 13px;
      height: 34px;
      letter-spacing: 0.2px;
      margin: 0 10px 0 6px;
      min-width: 0;
      padding: 0 13px;
      padding-bottom: 2px;
      width: 100%;

      &:focus {
        outline: 2px solid rgb(168 199 250);
      }

      &[aria-invalid="true"] {
        outline: 2px solid rgb(255 128 128);
      }

      &::placeholder {
        color: rgb(180 180 180);
      }

      &::selection {
        background-color: rgb(0 74 119);
      }
    }

    &.bookmarks {
      border-bottom: 1px solid rgb(118 115 118);
      gap: 4px;
      height: 37px;
      justify-content: left;
      overflow: hidden;
      padding: 0 8px 4px;

      .list {
        align-items: center;
        align-self: stretch;
        display: flex;
        flex: 1 1 auto;
        gap: 4px;
        min-width: 0;
        overflow: hidden;
      }

      .behind,
      .behind * {
        visibility: hidden;
      }

      .hint {
        color: rgb(180 180 180);
        font-family: ${({ theme }) => theme.formats.systemFont};
        font-size: 12px;
        padding: 0 2px;
        white-space: nowrap;
      }

      button {
        border-radius: 14px;
        color: ${BAR_TEXT};
        font-family: ${({ theme }) => theme.formats.systemFont};
        font-size: 12px;
        gap: 6px;
        padding: 0 10px 0 8px;
        white-space: nowrap;
        width: auto;
      }

      .more {
        padding: 0;
        width: 28px;
      }
    }
  }

  .status {
    align-items: center;
    background-color: rgb(64 62 65);
    color: ${BAR_TEXT};
    display: flex;
    flex-shrink: 0;
    font-family: ${({ theme }) => theme.formats.systemFont};
    font-size: 12px;
    gap: 12px;
    min-height: 26px;
    padding: 4px 12px;

    p {
      flex: 1;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    [role="alert"] {
      color: rgb(255 170 170);
      white-space: normal;
    }

    progress {
      flex: 0 1 160px;
      height: 10px;
      min-width: 60px;
    }
  }

  .lasting {
    background-color: rgb(64 62 65);
    color: ${BAR_TEXT};
    flex-shrink: 0;
    font-family: ${({ theme }) => theme.formats.systemFont};
    font-size: 12px;
    min-height: 26px;
    padding: 4px 12px;

    p {
      overflow: hidden;
      text-overflow: ellipsis;
      user-select: text;
      white-space: nowrap;
    }

    a {
      color: rgb(168 199 250);
      cursor: pointer;
      font-family:
        SFMono-Regular, Consolas, "Liberation Mono", Menlo, Courier, monospace;
      text-decoration: none;

      &:hover {
        text-decoration: underline;
      }
    }
  }

  > article {
    ${ScrollBars(DEFAULT_SCROLLBAR_WIDTH, 0, 0, "light")};
    background-color: ${PAGE_BACKGROUND};
    box-sizing: border-box;
    flex: 1;
    font-size: 16px;
    line-height: 1.5;
    min-height: 0;
    overflow-wrap: break-word;
    overflow-y: auto;
    padding: 16px 32px;
    width: 100%;

    ${pageStyles()}
  }

  .picture {
    ${ScrollBars(DEFAULT_SCROLLBAR_WIDTH, 0, 0, "light")};
    display: flex;
    flex: 1;
    min-height: 0;
    overflow: auto;
    padding: 16px;

    img {
      margin: auto;
      max-height: 100%;
      max-width: 100%;
      object-fit: contain;
    }
  }

  .about {
    ${ScrollBars(DEFAULT_SCROLLBAR_WIDTH, 0, 0, "light")};
    align-items: flex-start;
    color: #000;
    display: flex;
    flex: 1;
    flex-direction: column;
    font-family: ${({ theme }) => theme.formats.systemFont};
    gap: 10px;
    min-height: 0;
    overflow-y: auto;
    padding: 24px 32px;

    h1 {
      font-size: 20px;
      font-weight: 600;
    }

    p {
      font-size: 13px;
      line-height: 1.5;
      overflow-wrap: anywhere;
      user-select: text;
    }

    .address {
      color: #555;
      font-family:
        SFMono-Regular, Consolas, "Liberation Mono", Menlo, Courier, monospace;
      font-size: 12px;
    }

    .actions {
      align-items: center;
      display: flex;
      flex-wrap: wrap;
      gap: 8px 12px;
    }

    &.manifest ul {
      display: flex;
      flex-direction: column;
      font-size: 13px;
      gap: 8px;
      margin: 0;
      padding: 0;
      width: 100%;

      li {
        column-gap: 12px;
        display: grid;
        grid-template-columns: 1fr auto;
        list-style: none;
      }

      .link {
        background: none;
        border: 0;
        color: rgb(0 102 204);
        cursor: pointer;
        font: inherit;
        padding: 0;
        text-align: left;
        text-decoration: underline;
        user-select: text;
      }

      .size {
        color: #555;
        text-align: right;
      }

      .address,
      .private {
        grid-column: 1 / -1;
      }

      .private {
        color: #555;
        font-style: italic;
      }
    }

    &.bookmarks ul {
      display: flex;
      flex-direction: column;
      font-size: 13px;
      gap: 10px;
      margin: 0;
      padding: 0;
      width: 100%;

      li {
        align-items: center;
        display: grid;
        gap: 2px 12px;
        grid-template-columns: 1fr auto;
        list-style: none;
      }

      .name {
        align-items: center;
        display: flex;
        gap: 6px;
        min-width: 0;

        .text {
          min-width: 0;
          overflow-wrap: anywhere;
        }
      }

      .description {
        color: #555;
      }

      .address,
      .built-in {
        grid-column: 1;
      }

      .built-in {
        color: #555;
        font-size: 12px;
      }

      .actions {
        grid-column: 2;
        grid-row: 1 / span 2;
      }
    }

    ${StyledButton} {
      padding: 0 12px;
      place-items: center;
      white-space: nowrap;
      width: auto;
    }

    &.catalogs {
      .count {
        color: #555;
      }

      ul {
        display: flex;
        flex-direction: column;
        font-size: 13px;
        gap: 12px;
        margin: 0;
        padding: 0;
        width: 100%;

        li {
          align-items: center;
          display: grid;
          gap: 2px 12px;
          grid-template-columns: 1fr auto;
          list-style: none;
        }

        .name {
          align-items: center;
          display: flex;
          gap: 6px;
          min-width: 0;

          .text {
            min-width: 0;
            overflow-wrap: anywhere;
          }
        }

        .where,
        .state {
          color: #555;
          font-size: 12px;
          grid-column: 1;
          overflow-wrap: anywhere;
        }

        .actions {
          grid-column: 2;
          grid-row: 1 / span 3;
        }

        .question {
          align-items: center;
          background-color: #fff;
          border: 1px solid #ddd;
          border-radius: 4px;
          display: flex;
          flex-wrap: wrap;
          gap: 8px 12px;
          grid-column: 1 / -1;
          margin-top: 4px;
          padding: 8px 12px;

          p {
            flex: 1 1 240px;
          }

          .actions {
            grid-column: auto;
            grid-row: auto;
          }
        }
      }

      .hidden-catalogs {
        display: flex;
        flex-direction: column;
        gap: 10px;
        width: 100%;
      }
    }
  }

  .catalog-import {
    display: flex;
    flex-direction: column;
    gap: 6px;
    width: 100%;

    .row {
      align-items: center;
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
    }

    input {
      border: 1px solid ${SEARCH_RULE};
      border-radius: 4px;
      color: ${SEARCH_INK};
      flex: 1 1 240px;
      font-family: ${({ theme }) => theme.formats.systemFont};
      font-size: 13px;
      height: 32px;
      max-width: 520px;
      min-width: 0;
      padding: 0 10px;

      &:focus {
        border-color: #4285f4;
        outline: none;
      }
    }

    ${StyledButton} {
      padding: 0 12px;
      place-items: center;
      white-space: nowrap;
      width: auto;
    }

    /* stylelint-disable-next-line no-descending-specificity */
    p {
      color: ${SEARCH_MUTED};
      font-size: 13px;
      line-height: 1.5;
      margin: 0;
      overflow-wrap: anywhere;
      user-select: text;

      &.problem {
        color: #c5221f;
      }
    }
  }

  .search {
    ${ScrollBars(DEFAULT_SCROLLBAR_WIDTH, 0, 0, "light")};
    background-color: #fff;
    color: ${SEARCH_INK};
    display: flex;
    flex: 1;
    flex-direction: column;
    font-family: ${({ theme }) => theme.formats.systemFont};
    min-height: 0;
    overflow-y: auto;

    .corner {
      align-items: center;
      background: none;
      display: flex;
      flex-shrink: 0;
      flex-wrap: wrap;
      font-size: 13px;
      gap: 16px;
      justify-content: flex-end;
      padding: 14px 20px;

      a,
      button {
        background: none;
        border: 0;
        border-radius: 0;
        color: ${SEARCH_INK};
        cursor: pointer;
        font: inherit;
        height: auto;
        padding: 0;
        text-decoration: none;
        transition: none;
        white-space: nowrap;
        width: auto;

        &:hover,
        &:active {
          background: none;
          text-decoration: underline;
        }
      }

      button[aria-expanded="true"] {
        text-decoration: underline;
      }
    }

    .logo {
      align-items: center;
      color: ${LOGO_INK};
      display: inline-flex;
      font-size: 64px;
      font-weight: 600;
      gap: 0.22em;
      letter-spacing: -0.035em;
      line-height: 1;
      margin: 0;
      user-select: none;
      white-space: nowrap;

      button {
        align-items: center;
        background: none;
        border: 0;
        color: inherit;
        cursor: pointer;
        display: inline-flex;
        font: inherit;
        gap: inherit;
        letter-spacing: inherit;
        padding: 0;
      }

      .mark {
        fill: none;
        height: 0.78em;
        stroke: currentColor;
        stroke-linecap: round;
        stroke-width: 5.5;
        width: 0.78em;
      }

      .word-auto {
        font-weight: 700;
      }

      .word-search {
        font-weight: 400;
      }
    }

    .box {
      align-items: center;
      border: 1px solid ${SEARCH_RULE};
      border-radius: 24px;
      display: flex;
      flex-shrink: 0;
      height: 44px;
      margin: 0 auto;
      max-width: 584px;
      padding: 0 8px 0 14px;
      width: 100%;

      &:hover,
      &:focus-within {
        border-color: rgb(223 225 229 / 0%);
        box-shadow: 0 1px 6px rgb(32 33 36 / 28%);
      }

      /* stylelint-disable-next-line no-descending-specificity */
      svg {
        fill: #9aa0a6;
        flex-shrink: 0;
        height: 20px;
        width: 20px;
      }

      input {
        background: none;
        border: 0;
        color: ${SEARCH_INK};
        flex: 1;
        font-family: inherit;
        font-size: 16px;
        height: 100%;
        margin: 0 8px 0 12px;
        min-width: 0;
        outline: none;
      }

      .clear {
        background: none;
        border: 0;
        border-radius: 50%;
        color: ${SEARCH_MUTED};
        cursor: pointer;
        font-size: 22px;
        height: 28px;
        line-height: 1;
        padding: 0;
        width: 28px;

        &:hover {
          background-color: #f1f3f4;
        }
      }
    }

    .catalog-import {
      max-width: 584px;
      width: 100%;
    }

    &.home {
      .middle {
        align-items: center;
        display: flex;
        flex: 1;
        flex-direction: column;
        gap: 26px;
        justify-content: center;
        padding: 0 20px 100px;
      }

      .buttons {
        display: flex;
        gap: 12px;

        button {
          background-color: #f8f9fa;
          border: 1px solid #f8f9fa;
          border-radius: 4px;
          color: #3c4043;
          cursor: pointer;
          font-family: inherit;
          font-size: 14px;
          height: 36px;
          padding: 0 16px;

          &:hover {
            border-color: #dadce0;
            box-shadow: 0 1px 1px rgb(0 0 0 / 10%);
          }

          &:disabled {
            border-color: #f8f9fa;
            box-shadow: none;
            color: #9aa0a6;
            cursor: default;
          }
        }
      }

      .count {
        color: ${SEARCH_MUTED};
        font-size: 13px;
        margin: -10px 0 0;
        min-height: 1.5em;
        text-align: center;
      }
    }

    &.results {
      header + * {
        height: auto;
      }

      header {
        align-items: center;
        border-bottom: 1px solid #ebebeb;
        display: flex;
        flex-shrink: 0;
        flex-wrap: wrap;
        gap: 16px 24px;
        padding: 16px 20px 14px 28px;

        .logo {
          font-size: 24px;
        }

        .box {
          flex: 1 1 320px;
          margin: 0;
          max-width: 690px;
        }

        .corner {
          margin-left: auto;
          padding: 0;
        }
      }

      > .catalog-import {
        padding: 12px 28px 0;
      }

      .count {
        color: ${SEARCH_MUTED};
        font-size: 14px;
        margin: 0;
        padding: 12px 28px 0;
      }

      ol.results {
        display: flex;
        flex-direction: column;
        gap: 28px;
        list-style: none;
        margin: 0;
        max-width: 652px;
        padding: 12px 28px 40px;

        li {
          display: flex;
          flex-direction: column;
          gap: 4px;
        }

        .site {
          align-items: baseline;
          color: #4d5156;
          display: flex;
          flex-wrap: wrap;
          font-size: 12px;
          gap: 0 8px;
          margin: 0;

          .website {
            color: ${SEARCH_INK};
            font-size: 14px;
          }

          .address {
            color: #4d5156;
            font-family: ${MONOSPACE};
            overflow-wrap: anywhere;
            text-decoration: none;

            &:hover {
              text-decoration: underline;
            }
          }
        }

        h3 {
          font-size: 20px;
          font-weight: 400;
          line-height: 1.3;
          margin: 0;

          a {
            color: #1a0dab;
            text-decoration: none;

            &:hover {
              text-decoration: underline;
            }
          }
        }

        .snippet {
          color: #4d5156;
          font-size: 14px;
          line-height: 1.58;
          margin: 0;
          overflow-wrap: anywhere;
        }

        .meta {
          color: ${SEARCH_MUTED};
          font-size: 12px;
          margin: 0;
        }
      }

      .none {
        font-size: 14px;
        line-height: 1.5;
        padding: 20px 28px;

        /* stylelint-disable-next-line no-descending-specificity */
        p {
          margin: 0 0 8px;
        }
      }
    }
  }

  .media {
    display: flex;
    flex: 1;
    min-height: 0;
    padding: 16px;

    video {
      margin: auto;
      max-height: 100%;
      max-width: 100%;
    }

    &.sound {
      align-items: center;
      flex-direction: column;
      gap: 12px;
      justify-content: center;

      /* stylelint-disable-next-line no-descending-specificity */
      p {
        color: #000;
        font-family: ${({ theme }) => theme.formats.systemFont};
        font-size: 13px;
        max-width: 100%;
        overflow-wrap: anywhere;
        user-select: text;
      }

      audio {
        max-width: 100%;
        width: 480px;
      }
    }
  }
`;

export default StyledAutonomiBrowser;
