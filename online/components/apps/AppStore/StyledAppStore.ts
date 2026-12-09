import styled from "styled-components";
import { ANT_FOOTPRINT, ANT_MARGIN } from "components/system/Ant/StyledAnt";
import StyledButton from "components/system/Dialogs/StyledButton";
import ScrollBars from "styles/common/ScrollBars";
import { DEFAULT_SCROLLBAR_WIDTH } from "utils/constants";

const ACCENT = "rgb(0 120 215)";
const RULE = "rgb(229 229 229)";
const FAINT_RULE = "rgb(240 240 240)";
const MUTED = "#555";
const OFFICIAL = "rgb(16 124 16)";

export const CONTENT_END_SPACE = ANT_MARGIN + ANT_FOOTPRINT;

const StyledAppStore = styled.div`
  background-color: #fff;
  color: #000;
  display: flex;
  flex-direction: column;
  font-family: ${({ theme }) => theme.formats.systemFont};
  font-size: 12px;
  height: 100%;
  width: 100%;

  ${StyledButton} {
    min-width: 73px;
    padding: 0 12px;
    place-items: center;
    white-space: nowrap;
    width: auto;
  }

  > header {
    align-items: center;
    border-bottom: 1px solid ${RULE};
    display: flex;
    gap: 8px;
    min-height: 40px;
    padding: 8px 12px;

    h2 {
      flex: 1;
      font-size: 14px;
      font-weight: 600;
      margin: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
  }

  .notice {
    align-items: flex-start;
    background-color: rgb(255 244 206);
    border-bottom: 1px solid rgb(240 220 150);
    display: flex;
    gap: 8px;
    height: auto;
    line-height: 16px;
    margin: 0;
    overflow-wrap: anywhere;
    padding: 6px 12px;

    &.error {
      background-color: rgb(253 231 231);
      border-bottom-color: rgb(235 180 180);
    }

    .dismiss {
      background-color: transparent;
      border: 0;
      color: inherit;
      cursor: pointer;
      font-size: 16px;
      line-height: 16px;
      margin-left: auto;
      padding: 0 4px;

      &:focus-visible {
        outline: 1px solid ${ACCENT};
      }
    }
  }

  .download {
    align-items: center;
    background-color: rgb(229 241 251);
    border-bottom: 1px solid rgb(180 210 240);
    display: flex;
    flex-wrap: wrap;
    gap: 6px 12px;
    height: auto;
    padding: 6px 12px;

    p {
      flex: 1 1 100%;
      line-height: 16px;
      margin: 0;
      overflow-wrap: anywhere;
    }

    progress {
      flex: 1;
      height: 12px;
      min-width: 0;
    }
  }

  .content {
    ${ScrollBars(DEFAULT_SCROLLBAR_WIDTH, 0, 0, "light")};
    flex: 1;
    overflow-y: auto;
    padding: 4px 12px ${CONTENT_END_SPACE}px;
    scroll-padding-bottom: ${CONTENT_END_SPACE}px;
  }

  .address {
    display: flex;
    flex-direction: column;
    gap: 4px;
    padding: 8px 0 4px;

    label {
      color: ${MUTED};
      font-size: 11px;
      font-weight: 600;
      letter-spacing: 0.04em;
      text-transform: uppercase;
    }

    div {
      display: flex;
      gap: 6px;
    }

    input {
      border: 1px solid rgb(173 173 173);
      flex: 1;
      font-family: inherit;
      font-size: 12px;
      height: 23px;
      min-width: 0;
      padding: 0 6px;

      &:focus {
        border-color: ${ACCENT};
        outline: none;
      }

      &:disabled {
        background-color: rgb(240 240 240);
      }
    }
  }

  .empty {
    color: ${MUTED};
    margin: 0;
    padding: 12px 0;
  }

  .hint {
    color: ${MUTED};
    font-size: 12px;
    margin: 4px 0 8px;
  }

  .dev button {
    margin-bottom: 8px;
  }

  .warning {
    background-color: rgb(255 244 206);
    border: 1px solid rgb(232 196 92);
    border-radius: 3px;
    color: #000;
    font-size: 12px;
    margin: 4px 0 8px;
    padding: 6px 8px;
  }

  ul.catalogs {
    list-style: none;
    margin: 8px 0 0;
    padding: 0;

    li {
      align-items: center;
      border-bottom: 1px solid ${FAINT_RULE};
      display: flex;
      gap: 8px;
      padding: 4px 0;
    }

    .text {
      display: flex;
      flex: 1;
      flex-direction: column;
      min-width: 0;
      overflow-wrap: anywhere;
    }

    .meta {
      color: ${MUTED};
      font-size: 11px;
    }
  }

  .add-catalog {
    padding-top: 10px;
  }

  progress.background {
    accent-color: ${ACCENT};
    flex-shrink: 0;
    height: 10px;
    width: 72px;
  }

  .group h3,
  .dev h3 {
    color: ${MUTED};
    font-size: 11px;
    font-weight: 600;
    letter-spacing: 0.04em;
    margin: 12px 0 4px;
    text-transform: uppercase;
  }

  .group .heading {
    align-items: center;
    display: flex;
    gap: 10px;
    margin: 12px 0 4px;

    h3 {
      margin: 0;
    }

    ${StyledButton} {
      height: 22px;
      min-width: 0;
      padding: 0 8px;
    }
  }

  ul.apps {
    list-style: none;
    margin: 0;
    padding: 0;

    li {
      align-items: center;
      border-bottom: 1px solid ${FAINT_RULE};
      display: flex;
      gap: 8px;
      padding: 4px 0;

      .row {
        align-items: center;
        background-color: transparent;
        border: 0;
        color: inherit;
        cursor: pointer;
        display: flex;
        flex: 1;
        font: inherit;
        gap: 10px;
        min-width: 0;
        padding: 4px;
        text-align: left;

        &:hover {
          background-color: rgb(243 243 243);
        }

        &:focus-visible {
          outline: 1px solid ${ACCENT};
        }

        &:disabled {
          cursor: default;
        }

        &.static {
          cursor: default;

          &:hover {
            background-color: transparent;
          }
        }

        picture {
          flex-shrink: 0;
        }

        .text {
          display: flex;
          flex-direction: column;
          gap: 2px;
          min-width: 0;
        }

        .name {
          font-size: 13px;
          font-weight: 600;
        }

        .meta {
          color: ${MUTED};
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
        }
      }
    }
  }

  .badge {
    background-color: ${RULE};
    border-radius: 3px;
    color: #333;
    font-size: 10px;
    font-style: normal;
    font-weight: 600;
    margin-left: 6px;
    padding: 1px 5px;
    text-transform: uppercase;
    vertical-align: middle;
    white-space: nowrap;

    &.new {
      background-color: ${ACCENT};
      color: #fff;
    }
  }

  .confirm {
    background-color: rgb(249 249 249);
    border: 1px solid ${RULE};
    margin: 12px 0;
    padding: 12px;

    p {
      line-height: 16px;
      margin: 0 0 10px;
    }

    footer {
      display: flex;
      gap: 6px;
    }
  }

  .screen {
    > header {
      align-items: center;
      display: flex;
      gap: 12px;
      padding: 10px 0 12px;

      h2 {
        font-size: 16px;
        font-weight: 600;
        margin: 0 0 2px;
      }

      p {
        color: ${MUTED};
        line-height: 16px;
        margin: 0;
      }

      .publisher,
      .source,
      .key {
        overflow-wrap: anywhere;
      }

      .official {
        color: ${OFFICIAL};
        font-weight: 600;
      }

      .unlisted,
      .unpublished,
      .owner-release,
      .from-snapshot {
        color: #000;
      }

      .older-version {
        color: #000;
        margin: 4px 0;
      }

      .key {
        font-family: Consolas, Menlo, monospace;
        user-select: text;
      }

      .key-toggle {
        background-color: transparent;
        border: 0;
        color: ${ACCENT};
        cursor: pointer;
        font: inherit;
        line-height: 16px;
        padding: 0;
        text-decoration: underline;

        &:focus-visible {
          outline: 1px solid ${ACCENT};
        }
      }
    }

    /* stylelint-disable-next-line no-descending-specificity */
    h3 {
      font-size: 12px;
      font-weight: 600;
      margin: 14px 0 6px;
    }

    .actions,
    footer {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
    }

    footer {
      margin-top: 16px;
    }

    .note {
      color: ${MUTED};
      line-height: 16px;
      margin: 8px 0 0;
    }

    .storage-limit {
      .slider {
        align-items: center;
        display: flex;
        gap: 10px;
      }

      input[type="range"] {
        accent-color: ${ACCENT};
        flex: 1;
        height: 20px;
        margin: 0;
        min-width: 0;

        &:focus-visible {
          outline: 2px solid ${ACCENT};
          outline-offset: 2px;
        }
      }

      output {
        font-variant-numeric: tabular-nums;
        font-weight: 600;
        min-width: 64px;
        text-align: right;
        white-space: nowrap;
      }

      .usage {
        color: ${MUTED};
        line-height: 16px;
        margin: 6px 0 0;
      }

      .actions {
        margin-top: 10px;
      }
    }
  }

  ul.default-catalogs {
    list-style: none;
    margin: 0;
    padding: 0;

    li {
      align-items: center;
      border-top: 1px solid ${FAINT_RULE};
      display: flex;
      gap: 12px;
      padding: 6px 0;

      &:last-child {
        border-bottom: 1px solid ${FAINT_RULE};
      }

      .catalog-title {
        flex: 1;
        min-width: 0;
        overflow-wrap: anywhere;
      }

      .catalog-state {
        color: ${MUTED};
      }

      ${StyledButton} {
        height: 22px;
        padding: 0 8px;
        width: auto;
      }
    }
  }

  ul.permissions {
    list-style: none;
    margin: 0;
    padding: 0;

    li {
      align-items: center;
      border-top: 1px solid ${FAINT_RULE};
      display: flex;
      gap: 12px;
      padding: 8px 0;

      &:last-child {
        border-bottom: 1px solid ${FAINT_RULE};
      }

      > div {
        display: flex;
        flex: 1;
        flex-direction: column;
        gap: 2px;
        min-width: 0;
      }

      .reason {
        color: ${MUTED};
      }

      .auto-accept {
        align-items: center;
        display: flex;
        gap: 6px;
        margin-top: 4px;

        &.off {
          opacity: 60%;
        }

        input {
          margin: 0;
        }
      }

      .folders {
        display: flex;
        flex-direction: column;
        gap: 4px;
        margin-top: 4px;

        &.off {
          opacity: 60%;
        }

        p {
          align-items: center;
          display: flex;
          flex-wrap: wrap;
          gap: 6px;
          margin: 0;

          .folder-text {
            overflow-wrap: anywhere;
          }

          ${StyledButton} {
            height: 22px;
            padding: 0 8px;
            width: auto;
          }
        }
      }
    }
  }

  .switch {
    background-color: rgb(153 153 153);
    border: 0;
    border-radius: 10px;
    cursor: pointer;
    flex-shrink: 0;
    height: 20px;
    padding: 0;
    position: relative;
    transition: background-color 0.15s ease;
    width: 40px;

    span {
      background-color: #fff;
      border-radius: 50%;
      height: 14px;
      left: 3px;
      position: absolute;
      top: 3px;
      transition: left 0.15s ease;
      width: 14px;
    }

    &.on {
      background-color: ${ACCENT};

      span {
        left: 23px;
      }
    }

    &:focus-visible {
      outline: 2px solid ${ACCENT};
      outline-offset: 2px;
    }

    &:disabled {
      cursor: default;
      opacity: 50%;
    }
  }

  .models-group {
    /* stylelint-disable-next-line no-descending-specificity */
    > h3 {
      color: ${MUTED};
      font-size: 11px;
      font-weight: 600;
      letter-spacing: 0.04em;
      margin: 12px 0 4px;
      text-transform: uppercase;

      &:focus-visible {
        outline: 1px solid ${ACCENT};
      }
    }

    .model-notice {
      align-items: flex-start;
      background-color: rgb(255 244 206);
      border: 1px solid rgb(240 220 150);
      display: flex;
      gap: 8px;
      line-height: 16px;
      margin: 4px 0 8px;
      padding: 6px 8px;

      .dismiss {
        background-color: transparent;
        border: 0;
        color: inherit;
        cursor: pointer;
        font-size: 16px;
        line-height: 16px;
        margin-left: auto;
        padding: 0 4px;
      }
    }

    .warning {
      color: rgb(160 60 0);
      line-height: 16px;
      margin: 4px 0;
    }

    ul.models {
      list-style: none;
      margin: 0;
      padding: 0;

      li.model {
        border-bottom: 1px solid ${FAINT_RULE};
        display: flex;
        flex-direction: column;
        gap: 4px;
        padding: 8px 0 10px;

        p {
          line-height: 16px;
          margin: 0;
          overflow-wrap: anywhere;
        }

        .model-name {
          font-size: 13px;
          font-weight: 600;
          margin: 0;
        }

        .publisher,
        .facts,
        .fitness {
          color: ${MUTED};
        }

        .official {
          color: ${OFFICIAL};
          font-weight: 600;
        }

        .fitness.unfit {
          color: rgb(160 60 0);
        }

        .link {
          background-color: transparent;
          border: 0;
          color: ${ACCENT};
          cursor: pointer;
          font: inherit;
          padding: 0;
          text-decoration: underline;

          &:focus-visible {
            outline: 1px solid ${ACCENT};
          }
        }

        progress {
          accent-color: ${ACCENT};
          height: 10px;
          width: 100%;
        }

        .actions {
          display: flex;
          flex-wrap: wrap;
          gap: 6px;
          margin-top: 4px;
        }

        .confirm {
          margin: 6px 0 0;
        }

        .licence {
          border: 1px solid ${RULE};
          margin-top: 6px;

          header {
            align-items: center;
            background-color: rgb(249 249 249);
            border-bottom: 1px solid ${RULE};
            display: flex;
            gap: 8px;
            justify-content: space-between;
            padding: 4px 8px;
          }

          h5 {
            font-size: 12px;
            font-weight: 600;
            margin: 0;
          }

          .hint,
          .warning {
            margin: 8px;
          }

          pre {
            font-family: Consolas, Menlo, monospace;
            font-size: 11px;
            margin: 0;
            max-height: 240px;
            overflow: auto;
            padding: 8px;
            user-select: text;
            white-space: pre-wrap;
          }
        }
      }
    }
  }

  .sources-group {
    /* stylelint-disable-next-line no-descending-specificity */
    > h3 {
      color: ${MUTED};
      font-size: 11px;
      font-weight: 600;
      letter-spacing: 0.04em;
      margin: 12px 0 4px;
      text-transform: uppercase;
    }

    /* stylelint-disable-next-line no-descending-specificity */
    .warning {
      color: rgb(160 60 0);
      line-height: 16px;
      margin: 4px 0;
    }

    ul.sources {
      list-style: none;
      margin: 0;
      padding: 0;

      li.source {
        border-bottom: 1px solid ${FAINT_RULE};
        display: flex;
        flex-direction: column;
        gap: 4px;
        padding: 8px 0 10px;

        p {
          line-height: 16px;
          margin: 0;
          overflow-wrap: anywhere;
        }

        .source-name {
          font-size: 13px;
          font-weight: 600;
          margin: 0;
        }

        .facts {
          color: ${MUTED};
        }

        .key {
          font-family: Consolas, Menlo, monospace;
          font-size: 11px;
          user-select: text;
        }

        .link {
          background-color: transparent;
          border: 0;
          color: ${ACCENT};
          cursor: pointer;
          font: inherit;
          padding: 0;
          text-decoration: underline;

          &:focus-visible {
            outline: 1px solid ${ACCENT};
          }
        }

        progress {
          accent-color: ${ACCENT};
          height: 10px;
          width: 100%;
        }

        .actions {
          display: flex;
          flex-wrap: wrap;
          gap: 6px;
          margin-top: 4px;
        }
      }
    }
  }
`;

export default StyledAppStore;
