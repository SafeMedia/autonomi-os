import styled from "styled-components";
import StyledButton from "components/system/Dialogs/StyledButton";
import ScrollBars from "styles/common/ScrollBars";
import { DEFAULT_SCROLLBAR_WIDTH } from "utils/constants";

const PAGE = "#f9f9f9";
const MUTED = "#555";
const LINK = "#0366d6";

const StyledMarked = styled.div`
  display: flex;
  flex-direction: column;

  .start {
    background-color: ${PAGE};
    color: ${MUTED};
    display: flex;
    flex: 1;
    font-family: ${({ theme }) => theme.formats.systemFont};
    font-size: 12px;
    min-height: 0;
    overflow: auto;
    padding: 16px;

    .column {
      align-items: center;
      display: flex;
      flex-direction: column;
      gap: 10px;
      margin: auto;
    }

    ${StyledButton} {
      min-width: 120px;
      padding: 0 12px;
      place-items: center;
      white-space: nowrap;
      width: auto;
    }

    p {
      margin-top: 4px;
    }

    .credits {
      background-color: transparent;
      color: ${LINK};
      cursor: pointer;
      font: inherit;
      text-decoration: underline;

      &:focus-visible {
        outline: 1px solid ${LINK};
        outline-offset: 2px;
      }
    }
  }

  article {
    ${ScrollBars(DEFAULT_SCROLLBAR_WIDTH, 0, 0, "light")};
    background-color: ${PAGE};
    box-sizing: border-box;
    flex: 1;
    font-size: 16px;
    line-height: 1.5;
    min-height: 0;
    overflow-wrap: break-word;
    overflow-y: auto;
    padding: 16px 32px;
    width: 100%;

    * {
      all: revert;
      user-select: text;
    }

    a {
      color: #0366d6;
      text-decoration: none;

      &:hover {
        text-decoration: underline;
      }
    }

    header {
      display: flex;
    }

    h1,
    h2 {
      border-bottom: 1px solid #ccc;
      margin: 10px 0;
    }

    h1 {
      font-size: 2em;
      padding: 9px 0;

      header & {
        margin: 0;
      }

      &:first-of-type {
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

    nav {
      background: #fff;
      border: 1px solid #ddd;
      border-radius: 3px;
      margin-right: 10px;

      > ul {
        font-size: 14px;
        list-style-type: none;
        margin: 10px 0;
        padding: 0;
        position: sticky;
        top: 5px;

        > li {
          min-width: 125px;
          padding: 0 15px;

          > ul {
            padding-left: 25px;

            > li {
              font-size: 0.8em;
            }
          }
        }
      }

      .selected {
        color: #111;
        font-weight: 700;

        &:hover {
          text-decoration: none;
        }
      }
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
      font-family:
        SFMono-Regular, Consolas, "Liberation Mono", Menlo, Courier, monospace;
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
  }
`;

export default StyledMarked;
