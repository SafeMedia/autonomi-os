import styled from "styled-components";
import ScrollBars from "styles/common/ScrollBars";
import { DEFAULT_SCROLLBAR_WIDTH } from "utils/constants";


const INK = "#e2e8f0";
const MUTED = "#94a3b8";
const ACCENT = "#22d3ee";
const PANEL = "rgb(255 255 255 / 6%)";
const RULE = "rgb(255 255 255 / 12%)";

const StyledLibrary = styled.div`
  background: radial-gradient(
    circle at 20% 0%,
    #1e2a5a 0%,
    #0b1020 55%,
    #070a14 100%
  );
  color: ${INK};
  display: flex;
  flex-direction: column;
  font-family: ${({ theme }) => theme.formats.systemFont};
  font-size: 13px;
  height: 100%;
  overflow: hidden;
  width: 100%;

  h1,
  h2,
  p {
    margin: 0;
  }

  h1 {
    font-size: 15px;
    font-weight: 700;
    letter-spacing: 0.02em;
  }

  h2 {
    color: ${MUTED};
    font-size: 11px;
    font-weight: 600;
    letter-spacing: 0.08em;
    text-transform: uppercase;
  }

  button {
    background-color: ${PANEL};
    border: 1px solid ${RULE};
    border-radius: 6px;
    color: ${INK};
    cursor: pointer;
    font-family: inherit;
    font-size: 12px;
    padding: 6px 10px;
    white-space: nowrap;

    &:disabled {
      cursor: default;
      opacity: 50%;
    }

    &:focus-visible {
      outline: 2px solid ${ACCENT};
      outline-offset: 1px;
    }

    &:hover:not(:disabled) {
      background-color: rgb(255 255 255 / 12%);
    }

    &[aria-pressed="true"] {
      border-color: ${ACCENT};
      color: ${ACCENT};
    }
  }

  input {
    background-color: rgb(0 0 0 / 30%);
    border: 1px solid ${RULE};
    border-radius: 6px;
    color: ${INK};
    font-family: ui-monospace, Menlo, Consolas, monospace;
    font-size: 12px;
    min-width: 0;
    padding: 6px 8px;

    &:focus {
      border-color: ${ACCENT};
      outline: none;
    }
  }

  .bar {
    align-items: center;
    border-bottom: 1px solid ${RULE};
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    padding: 10px 14px;

    h1 {
      margin-right: auto;
    }
  }

  .screen {
    ${ScrollBars(DEFAULT_SCROLLBAR_WIDTH)};
    flex: 1;
    overflow-y: auto;
    padding: 14px;
  }

  .setup {
    display: flex;
    flex-direction: column;
    gap: 12px;
    margin: 40px auto;
    max-width: 440px;

    p {
      line-height: 18px;
    }

    .buttons {
      display: flex;
      gap: 8px;
    }
  }

  section {
    margin-bottom: 20px;

    h2 {
      margin-bottom: 8px;
    }

    .heading {
      align-items: center;
      display: flex;
      gap: 8px;
      margin-bottom: 8px;

      h2 {
        margin-bottom: 0;
      }
    }

    .empty {
      color: ${MUTED};
    }

    .note {
      color: ${MUTED};
      margin-bottom: 8px;
    }

    .problem {
      align-items: center;
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
    }
  }

  .hidden-catalogs {
    margin-bottom: 20px;

    ul {
      display: flex;
      flex-direction: column;
      gap: 6px;
      list-style: none;
      margin: 8px 0 0;
      padding: 0;
    }

    li {
      align-items: center;
      color: ${MUTED};
      display: flex;
      gap: 8px;
    }
  }

  .catalogs {
    ul {
      display: flex;
      flex-direction: column;
      gap: 6px;
      list-style: none;
      margin: 0;
      padding: 0;
    }

    li {
      align-items: center;
      background-color: ${PANEL};
      border: 1px solid ${RULE};
      border-radius: 8px;
      display: flex;
      gap: 10px;
      padding: 8px 10px;
    }

    .text {
      display: flex;
      flex: 1;
      flex-direction: column;
      gap: 2px;
      min-width: 0;
    }

    .name {
      font-size: 12px;
      font-weight: 600;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .where {
      color: ${MUTED};
      font-size: 11px;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .followed {
      background-color: ${ACCENT};
      border-radius: 4px;
      color: #0b1020;
      flex-shrink: 0;
      font-size: 10px;
      font-weight: 700;
      letter-spacing: 0.04em;
      padding: 2px 6px;
      text-transform: uppercase;
    }

    .actions {
      display: flex;
      flex-shrink: 0;
      gap: 6px;
    }

    &.hidden-rows li {
      color: ${MUTED};
    }
  }

  .small {
    font-size: 11px;
    padding: 2px 8px;
  }

  .tiles {
    display: grid;
    gap: 12px;
    grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
  }

  .item {
    display: flex;
    flex-direction: column;
    gap: 6px;
    min-width: 0;
  }

  .fresh {
    align-self: flex-start;
  }

  .tile {
    align-items: stretch;
    background: none;
    border: 0;
    border-radius: 8px;
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 0;
    text-align: left;
    transition: transform 0.12s ease;

    &:hover:not(:disabled) {
      background: none;
      transform: translateY(-2px);
    }

    .cover {
      align-items: flex-end;
      aspect-ratio: 4 / 3;
      border: 1px solid ${RULE};
      border-radius: 8px;
      box-shadow: 0 6px 16px rgb(0 0 0 / 40%);
      display: flex;
      justify-content: space-between;
      overflow: hidden;
      padding: 8px;
      position: relative;

      img {
        height: 100%;
        image-rendering: pixelated;
        left: 0;
        object-fit: cover;
        position: absolute;
        top: 0;
        width: 100%;
      }

      .letter {
        font-size: 40px;
        font-weight: 800;
        inset: 0;
        line-height: 1;
        opacity: 35%;
        place-content: center;
        position: absolute;
        text-align: center;
      }

      .kept {
        background-color: ${ACCENT};
        border-radius: 4px;
        color: #0b1020;
        font-size: 10px;
        font-weight: 700;
        letter-spacing: 0.04em;
        padding: 2px 6px;
        position: absolute;
        right: 8px;
        text-transform: uppercase;
        top: 8px;
      }

      .system {
        background-color: rgb(0 0 0 / 55%);
        border-radius: 4px;
        font-size: 10px;
        font-weight: 600;
        letter-spacing: 0.04em;
        max-width: 100%;
        overflow: hidden;
        padding: 2px 6px;
        position: relative;
        text-overflow: ellipsis;
        text-transform: uppercase;
        white-space: nowrap;
      }
    }

    .name {
      font-size: 12px;
      font-weight: 600;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .from {
      color: ${MUTED};
      font-size: 11px;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
  }

  table {
    border-collapse: collapse;
    width: 100%;

    th,
    td {
      border-bottom: 1px solid ${RULE};
      padding: 6px 8px;
      text-align: left;
    }

    th {
      color: ${MUTED};
      font-size: 11px;
      font-weight: 600;
      letter-spacing: 0.06em;
      text-transform: uppercase;
    }

    code {
      color: ${ACCENT};
      font-family: ui-monospace, Menlo, Consolas, monospace;
      font-size: 12px;
    }
  }

  footer {
    border-top: 1px solid ${RULE};
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 10px 14px;

    .row {
      align-items: center;
      display: flex;
      flex-wrap: wrap;
      gap: 8px;

      input {
        flex: 1;
      }
    }

    .message {
      color: ${MUTED};
      min-height: 16px;
    }

    .question {
      display: flex;
      flex-direction: column;
      gap: 6px;

      p {
        line-height: 18px;
      }
    }

    input.address {
      width: 100%;
    }

    progress {
      width: 100%;
    }

    .status {
      align-items: center;
      display: flex;
      flex-wrap: wrap;
      gap: 4px 12px;

      .message {
        flex: 1 1 12em;
        min-width: 0;
        overflow-wrap: anywhere;
      }
    }

    .download {
      align-items: center;
      display: flex;
      flex-wrap: wrap;
      gap: 4px 8px;
      justify-content: flex-end;
      margin-left: auto;
      min-width: 0;

      .amount {
        color: ${MUTED};
        font-variant-numeric: tabular-nums;
        white-space: nowrap;
      }

      progress {
        flex: 0 1 auto;
        height: 8px;
        min-width: 40px;
        width: 120px;
      }
    }
  }
`;

export default StyledLibrary;
