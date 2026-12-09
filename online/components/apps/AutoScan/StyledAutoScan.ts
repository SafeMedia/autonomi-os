import styled, { keyframes } from "styled-components";
import StyledButton from "components/system/Dialogs/StyledButton";
import ScrollBars from "styles/common/ScrollBars";
import { DEFAULT_SCROLLBAR_WIDTH } from "utils/constants";


const ACCENT = "rgb(0 120 215)";
const ACCENT_PRESSED = "rgb(16 110 190)";
const PAGE = "#f5f6f8";
const CARD_BORDER = "#e4e7eb";
const FIELD_BORDER = "#cfd4da";
const FIELD_DISABLED = "#f1f3f5";
const MUTED = "#6b7280";
const SUBTLE = "#8a93a0";
const FOUND = "#0f7b3f";
const FOUND_BACKGROUND = "#eaf7ef";
const PRIVATE_COLOR = "#7a5a00";
const PRIVATE_BACKGROUND = "#fff8e6";
const SPACING = "12px";
const INNER_SPACING = "8px";
const RADIUS = "10px";
const FIELD_RADIUS = "6px";

const slide = keyframes`
  from {
    transform: translateX(-100%);
  }

  to {
    transform: translateX(300%);
  }
`;

const StyledAutoScan = styled.div`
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
    margin: 0;
    text-transform: uppercase;
  }

  p {
    line-height: 16px;
    margin: 0;
    overflow-wrap: anywhere;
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

    &:focus {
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
  }

  .intro {
    color: ${MUTED};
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

    .drop-text {
      font-size: 14px;
      font-weight: 600;
    }

    .note {
      color: ${MUTED};
    }

    .choose {
      display: flex;
      flex-wrap: wrap;
      gap: ${INNER_SPACING};
      margin-top: ${SPACING};

      ${StyledButton} {
        flex: 1 1 160px;
      }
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
  }

  .results {
    display: flex;
    flex-direction: column;
    gap: ${INNER_SPACING};

    .results-head {
      align-items: center;
      display: flex;
      gap: ${INNER_SPACING};
      justify-content: space-between;
    }

    ol {
      display: flex;
      flex-direction: column;
      gap: ${INNER_SPACING};
      list-style: none;
      margin: 0;
      padding: 0;
    }
  }

  .scan {
    background-color: #fff;
    border: 1px solid ${CARD_BORDER};
    border-radius: ${RADIUS};
    display: flex;
    flex-direction: column;
    gap: ${INNER_SPACING};
    padding: 12px 14px;

    .head {
      align-items: baseline;
      display: flex;
      gap: ${INNER_SPACING};
      justify-content: space-between;

      .name {
        font-size: 13px;
        font-weight: 600;
        overflow-wrap: anywhere;
      }

      .size {
        color: ${MUTED};
        flex-shrink: 0;
      }
    }

    .where,
    .step,
    .note {
      color: ${MUTED};
    }

    .meter {
      align-items: center;
      display: flex;
      gap: ${INNER_SPACING};

      progress {
        accent-color: ${ACCENT};
        flex: 1;
        height: 6px;
        min-width: 0;
      }

      .working {
        background-color: ${CARD_BORDER};
        border-radius: 3px;
        flex: 1;
        height: 6px;
        overflow: hidden;
        position: relative;

        &::before {
          animation: ${slide} 1.2s ease-in-out infinite;
          background-color: ${ACCENT};
          border-radius: 3px;
          content: "";
          inset: 0 auto 0 0;
          position: absolute;
          width: 33%;
        }
      }

      .elapsed {
        color: ${MUTED};
        flex-shrink: 0;
        font-variant-numeric: tabular-nums;
      }
    }

    .verdict {
      border-radius: ${FIELD_RADIUS};
      font-weight: 600;
      padding: 8px 10px;
    }

    &[data-outcome="found"] .verdict {
      background-color: ${FOUND_BACKGROUND};
      color: ${FOUND};
    }

    &[data-outcome="private"] .verdict {
      background-color: ${PRIVATE_BACKGROUND};
      color: ${PRIVATE_COLOR};
    }

    &[data-outcome="absent"] .verdict {
      background-color: ${PAGE};
    }

    .row {
      align-items: center;
      display: flex;
      flex-wrap: wrap;
      gap: ${INNER_SPACING};
    }

    .address {
      border: 1px solid ${FIELD_BORDER};
      border-radius: ${FIELD_RADIUS};
      flex: 1 1 100%;
      font-family: monospace;
      font-size: 11px;
      height: 28px;
      padding: 0 8px;
      width: 100%;
    }

    dl {
      display: grid;
      gap: 4px 12px;
      grid-template-columns: max-content 1fr;
      margin: 0;
    }

    dt {
      color: ${MUTED};
    }

    dd {
      margin: 0;
      overflow-wrap: anywhere;
    }

    .hash {
      font-family: monospace;
      font-size: 11px;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .scan .meter .working::before {
      animation-duration: 4s;
    }
  }
`;

export default StyledAutoScan;
