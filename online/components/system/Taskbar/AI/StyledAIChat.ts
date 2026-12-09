import { m as motion } from "motion/react";
import styled from "styled-components";
import VisuallyHidden from "styles/common/VisuallyHidden";


export const PANEL_COLORS = Object.freeze({
  background: "#f6f7f9",
  field: "#fff",
  fieldBorder: "#c9ccd3",
  muted: "#5b6270",
  rule: "#e3e5ea",
  text: "#1f2328",
});

export const CHIP_COLORS = Object.freeze({
  background: "#e8ebf1",
  remove: "#5b6270",
  text: "#1f2328",
});

const SOURCE_COLORS = Object.freeze({
  background: "#eef2ff",
  text: "#1e3a8a",
});

type StyledAIChatProps = {
  $primaryColor: string;
  $secondaryColor: string;
  $tertiaryColor: string;
};

const StyledAIChat = styled(motion.section)<StyledAIChatProps>`
  background-color: ${PANEL_COLORS.background};
  box-shadow: ${({ theme }) => theme.colors.window.shadow};
  color: ${PANEL_COLORS.text};
  display: flex;
  flex-direction: column;
  font-family: ${({ theme }) => theme.formats.systemFont};
  font-size: 13px;
  height: 100%;
  outline: ${({ theme }) =>
    `${theme.sizes.window.outline} solid ${theme.colors.window.outline}`};
  overflow: hidden;
  position: relative;
  width: 100%;

  .reply-status,
  .speaker,
  .truth .separator {
    ${VisuallyHidden};
  }

  .about,
  .body,
  footer {
    --focus-inner: rgb(255 255 255);
    --focus-outer: rgb(0 0 0);
  }

  footer {
    border-top: 1px solid ${PANEL_COLORS.rule};
    display: flex;
    flex-direction: column;
    flex-shrink: 0;
    gap: 6px;
    padding: 10px 14px 8px;

    .progress {
      color: ${PANEL_COLORS.muted};
      font-size: 12px;
      margin: 0;
    }

    .composer {
      align-items: flex-end;
      display: flex;
      gap: 6px;
    }

    textarea {
      background-color: ${PANEL_COLORS.field};
      border: 1px solid ${PANEL_COLORS.fieldBorder};
      border-radius: 18px;
      color: ${PANEL_COLORS.text};
      flex: 1;
      font-family: inherit;
      font-size: 13px;
      line-height: 18px;
      max-height: 120px;
      min-height: 38px;
      min-width: 0;
      overflow: hidden auto;
      padding: 9px 14px;
      resize: none;

      &::placeholder {
        color: ${PANEL_COLORS.muted};
      }

      &:focus {
        border-color: ${({ $tertiaryColor }) => $tertiaryColor};
        outline: none;
      }
    }

    .add-image,
    .submit,
    .stop {
      align-items: center;
      border-radius: 6px;
      display: flex;
      flex-shrink: 0;
      height: 38px;
      justify-content: center;
    }

    .add-image,
    .submit {
      background-color: transparent;
      border: 0;
      width: 38px;

      &:hover {
        background-color: rgb(0 0 0 / 6%);
      }

      svg {
        height: 20px;
        pointer-events: none;
        width: 20px;
      }
    }

    .add-image svg {
      fill: ${PANEL_COLORS.muted};
    }

    .submit svg {
      fill: ${({ $tertiaryColor }) => $tertiaryColor};
    }

    .submit[aria-disabled] svg {
      fill: ${PANEL_COLORS.fieldBorder};
    }

    .stop {
      background-color: ${PANEL_COLORS.field};
      border: 1px solid ${PANEL_COLORS.fieldBorder};
      color: ${PANEL_COLORS.text};
      cursor: pointer;
      font-family: inherit;
      font-size: 13px;
      gap: 6px;
      padding: 0 12px;

      &:hover {
        background-color: ${CHIP_COLORS.background};
      }

      &:disabled {
        cursor: default;
        opacity: 60%;
      }

      .stop-icon {
        fill: ${({ $tertiaryColor }) => $tertiaryColor};
        height: 14px;
        width: 14px;
      }
    }

    .attachments {
      display: flex;
      gap: 6px;
      overflow: hidden;

      li {
        flex-shrink: 0;
        height: 54px;
        position: relative;
        width: 54px;
      }

      img {
        border: 1px solid ${PANEL_COLORS.fieldBorder};
        border-radius: 6px;
        height: 100%;
        object-fit: cover;
        width: 100%;
      }

      .remove {
        background-color: ${PANEL_COLORS.field};
        border: 1px solid ${PANEL_COLORS.fieldBorder};
        border-radius: 50%;
        display: flex;
        height: 18px;
        place-content: center;
        place-items: center;
        position: absolute;
        right: -5px;
        top: -5px;
        width: 18px;

        > svg {
          fill: ${PANEL_COLORS.text};
          width: 8px;
        }
      }
    }

    .truth {
      color: ${PANEL_COLORS.muted};
      column-gap: 12px;
      display: flex;
      flex-wrap: wrap;
      font-size: 11px;
      justify-content: space-between;
      line-height: 15px;
      margin: 0;
    }
  }

  .header {
    align-items: center;
    background-color: ${({ theme }) => theme.colors.titleBar.background};
    color: ${({ theme }) => theme.colors.titleBar.text};
    display: flex;
    flex-shrink: 0;
    gap: 6px;
    height: ${({ theme }) => theme.sizes.titleBar.height}px;
    padding-left: 8px;
    user-select: none;

    header {
      align-items: center;
      display: flex;
      font-size: ${({ theme }) => theme.sizes.titleBar.fontSize};
      gap: 6px;

      .ant-glyph {
        height: 16px;
        width: 16px;
      }
    }

    .tools {
      align-items: center;
      display: flex;
      gap: 6px;
      margin-left: 6px;
      min-width: 0;
    }

    .new-topic,
    .chat-menu-button,
    .convo-style {
      background-color: transparent;
      border: 1px solid rgb(255 255 255 / 35%);
      border-radius: 4px;
      color: inherit;
      cursor: pointer;
      font-family: inherit;
      font-size: 12px;
      height: 22px;
      padding: 0 8px;

      &:hover {
        background-color: rgb(255 255 255 / 12%);
      }
    }

    .chat-menu {
      display: flex;
      position: relative;

      .menu {
        background-color: ${PANEL_COLORS.field};
        border: 1px solid ${PANEL_COLORS.fieldBorder};
        border-radius: 6px;
        box-shadow: 0 6px 18px rgb(0 0 0 / 30%);
        display: flex;
        flex-direction: column;
        left: 0;
        padding: 4px;
        position: absolute;
        top: calc(100% + 6px);
        z-index: 1;
      }

      .forget {
        background-color: transparent;
        border: 0;
        border-radius: 4px;
        color: ${PANEL_COLORS.text};
        cursor: pointer;
        font-family: inherit;
        font-size: 12px;
        padding: 6px 10px;
        text-align: left;
        white-space: nowrap;

        &:hover {
          background-color: ${CHIP_COLORS.background};
        }
      }
    }

    .convo-style option {
      background-color: ${PANEL_COLORS.field};
      color: ${PANEL_COLORS.text};
    }

    nav {
      display: flex;
      height: 100%;
      margin-left: auto;

      .close {
        display: flex;
        height: 100%;
        place-content: center;
        place-items: center;
        transition: background-color 0.2s ease-in-out;
        width: ${({ theme }) => theme.sizes.titleBar.buttonWidth};

        > svg {
          fill: ${({ theme }) => theme.colors.titleBar.text};
          width: ${({ theme }) => theme.sizes.titleBar.buttonIconWidth};
        }

        &:hover {
          background-color: ${({ theme }) => theme.colors.titleBar.closeHover};
        }
      }
    }
  }

  .about {
    align-items: center;
    display: flex;
    flex-shrink: 0;
    gap: 6px;
    margin: 0;
    min-width: 0;
    padding: 10px 14px 0;

    .about-label {
      color: ${PANEL_COLORS.muted};
      font-size: 12px;
    }

    .chip {
      align-items: center;
      background-color: ${CHIP_COLORS.background};
      border-radius: 13px;
      color: ${CHIP_COLORS.text};
      display: inline-flex;
      font-size: 12px;
      gap: 4px;
      height: 26px;
      max-width: 100%;
      min-width: 0;
      padding: 0 4px 0 10px;
    }

    .chip-text {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .chip-remove {
      background-color: transparent;
      border: 0;
      border-radius: 50%;
      color: ${CHIP_COLORS.remove};
      cursor: pointer;
      flex-shrink: 0;
      font: inherit;
      font-size: 14px;
      height: 20px;
      line-height: 20px;
      padding: 0;
      width: 20px;

      &:hover {
        background-color: rgb(0 0 0 / 8%);
      }
    }
  }

  .body {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: 10px;
    min-height: 0;
    overflow: hidden auto;
    padding: 12px 14px;

    &::-webkit-scrollbar {
      width: 12px;
    }

    &::-webkit-scrollbar-track {
      background-color: transparent;
    }

    &::-webkit-scrollbar-thumb {
      background-clip: content-box;
      background-color: rgb(0 0 0 / 22%);
      border: 3px solid transparent;
      border-radius: 12px;
    }
  }

  .empty {
    color: ${PANEL_COLORS.muted};
    font-size: 12px;
    line-height: 17px;
    margin: 0;
  }

  .needs-model {
    background-color: ${PANEL_COLORS.field};
    border: ${({ $tertiaryColor }) => `1px solid ${$tertiaryColor}`};
    border-radius: 8px;
    display: flex;
    flex-direction: column;
    gap: 10px;
    line-height: 18px;
    padding: 12px 14px;
    place-items: flex-start;

    p {
      margin: 0;
    }

    .buttons {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
    }

    .download-model,
    .open-models {
      border-radius: 6px;
      cursor: pointer;
      font-family: inherit;
      font-size: 12.5px;
      min-height: 30px;
      padding: 4px 12px;

      &:disabled {
        cursor: default;
        opacity: 55%;
      }
    }

    .download-model {
      background-color: ${({ $tertiaryColor }) => $tertiaryColor};
      border: 1px solid transparent;
      color: #fff;

      &:hover:enabled {
        filter: brightness(1.1);
      }
    }

    .open-models {
      background-color: ${PANEL_COLORS.field};
      border: 1px solid ${PANEL_COLORS.fieldBorder};
      color: ${PANEL_COLORS.text};
    }

    .fit {
      color: #15803d;
    }

    .unfit {
      color: #b42318;
    }

    .notice {
      color: ${PANEL_COLORS.muted};
      font-size: 12px;
    }
  }

  .first-run {
    background-color: ${PANEL_COLORS.field};
    border: 1px solid ${PANEL_COLORS.rule};
    border-radius: 10px;
    display: flex;
    flex-direction: column;
    flex-shrink: 0;
    gap: 12px;
    line-height: 1.5;
    padding: 14px;

    .hello {
      align-items: flex-start;
      display: flex;
      gap: 12px;

      .ant-figure {
        flex-shrink: 0;
      }
    }

    h2 {
      font-size: 17px;
      font-weight: 600;
      margin: 0 0 4px;
    }

    p {
      margin: 0;
    }

    .block {
      border: 1px solid ${PANEL_COLORS.rule};
      border-radius: 8px;
      display: flex;
      flex-direction: column;
      gap: 8px;
      padding: 10px 12px;
    }

    h3 {
      color: ${PANEL_COLORS.muted};
      font-size: 11.5px;
      font-weight: 600;
      letter-spacing: 0.02em;
      margin: 0;
      text-transform: uppercase;
    }

    .buttons {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
    }

    .primary,
    .secondary {
      border-radius: 6px;
      cursor: pointer;
      font-family: inherit;
      font-size: 12.5px;
      min-height: 30px;
      padding: 4px 12px;

      &:disabled {
        cursor: default;
        opacity: 55%;
      }
    }

    .primary {
      background-color: ${({ $tertiaryColor }) => $tertiaryColor};
      border: 1px solid transparent;
      color: #fff;
    }

    .secondary {
      background-color: ${PANEL_COLORS.field};
      border: 1px solid ${PANEL_COLORS.fieldBorder};
      color: ${PANEL_COLORS.text};
    }

    .fit {
      color: #15803d;
    }

    .unfit {
      color: #b42318;
    }

    .closing,
    .notice {
      color: ${PANEL_COLORS.muted};
      font-size: 12px;
    }
  }

  .files-off,
  .ant-note {
    color: ${PANEL_COLORS.muted};
    font-size: 12px;
    line-height: 16px;
    margin: 0;

    .link {
      background-color: transparent;
      border: 0;
      color: inherit;
      cursor: pointer;
      font: inherit;
      padding: 0;
      text-decoration: underline;
    }
  }

  .conversation {
    display: flex;
    flex-direction: column;
    gap: 10px;
    letter-spacing: 0.1px;

    .message {
      border-radius: 12px;
      cursor: text;
      line-height: 1.5;
      overflow-wrap: anywhere;
      padding: 9px 12px;
      user-select: text;
      white-space: pre-line;

      pre {
        background-color: ${PANEL_COLORS.background};
        border: 1px solid ${PANEL_COLORS.rule};
        border-radius: 5px;
        overflow: auto;
        padding: 10px;
      }

      code {
        white-space: pre-wrap;
      }
    }

    .user,
    .ai {
      display: flex;
      flex-direction: column;
      max-width: 92%;
    }

    .user {
      align-self: flex-end;
      place-items: flex-end;

      .message {
        background-color: ${CHIP_COLORS.background};
      }
    }

    .ai {
      align-self: flex-start;

      .message {
        background-color: ${PANEL_COLORS.field};
        border: 1px solid ${PANEL_COLORS.rule};
      }
    }

    .thoughts,
    .message {
      * {
        cursor: text;
        user-select: text;
      }
    }

    .markdown {
      white-space: normal;

      > * + *,
      li > * + * {
        margin-top: 10px;
      }

      h1,
      h2,
      h3,
      h4,
      h5,
      h6 {
        font-size: 13px;
        font-weight: 600;
      }

      h1 {
        font-size: 17px;
      }

      h2 {
        font-size: 15px;
      }

      ol,
      ul {
        padding-left: 20px;
      }

      ol {
        list-style: decimal;
      }

      ul {
        list-style: disc;
      }

      li + li {
        margin-top: 4px;
      }

      a {
        color: ${({ $tertiaryColor }) => $tertiaryColor};
        cursor: pointer;
        text-decoration: underline;
      }

      blockquote {
        border-left: 2px solid ${PANEL_COLORS.rule};
        color: ${PANEL_COLORS.muted};
        padding-left: 10px;
      }

      :not(pre) > code {
        background-color: ${PANEL_COLORS.background};
        border-radius: 4px;
        padding: 1px 4px;
      }

      hr {
        border-top: 1px solid ${PANEL_COLORS.rule};
      }

      img {
        max-width: 100%;
      }

      table {
        border-collapse: collapse;
        display: block;
        overflow-x: auto;
      }

      td,
      th {
        border: 1px solid ${PANEL_COLORS.rule};
        padding: 4px 8px;
      }
    }

    .thoughts {
      border-left: 2px solid ${PANEL_COLORS.rule};
      color: ${PANEL_COLORS.muted};
      font-size: 12px;
      margin: 6px 0;
      overflow-wrap: anywhere;
      padding-left: 10px;
    }

    .thinking {
      align-self: flex-start;
      background-color: ${CHIP_COLORS.background};
      border: 0;
      border-radius: 6px;
      color: ${PANEL_COLORS.text};
      cursor: pointer;
      font-family: inherit;
      font-size: 12px;
      margin-bottom: 6px;
      padding: 5px 10px;

      &.thinking-responding {
        cursor: default;
      }
    }

    .images {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
      padding-top: 6px;

      img {
        border: 1px solid ${PANEL_COLORS.rule};
        border-radius: 8px;
        max-height: 160px;
        max-width: 100%;
        object-fit: contain;
      }
    }

    .sources,
    .ant-actions {
      align-items: center;
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
      padding-top: 6px;
    }

    .sources {
      .sources-label {
        color: ${PANEL_COLORS.muted};
        font-size: 12px;
      }

      .source {
        background-color: ${SOURCE_COLORS.background};
        border: 0;
        border-radius: 12px;
        color: ${SOURCE_COLORS.text};
        cursor: pointer;
        font-family: inherit;
        font-size: 12px;
        max-width: 100%;
        overflow: hidden;
        padding: 4px 10px;
        text-overflow: ellipsis;
        white-space: nowrap;

        &:hover {
          text-decoration: underline;
        }

        .app {
          color: ${PANEL_COLORS.muted};
        }
      }

      .doc-source {
        align-items: baseline;
        display: inline-flex;
        gap: 4px;
        max-width: 100%;
        min-width: 0;
      }

      .web {
        background-color: transparent;
        border: 0;
        color: ${PANEL_COLORS.muted};
        cursor: pointer;
        flex-shrink: 0;
        font: inherit;
        font-size: 11px;
        padding: 0;
        text-decoration: underline;
      }
    }

    .ant-actions .ant-action {
      background-color: ${({ $tertiaryColor }) => $tertiaryColor};
      border: 0;
      border-radius: 6px;
      color: #fff;
      cursor: pointer;
      font-family: inherit;
      font-size: 12px;
      max-width: 100%;
      overflow: hidden;
      padding: 6px 12px;
      text-overflow: ellipsis;
      white-space: nowrap;

      &:hover {
        filter: brightness(1.1);
      }
    }

    .ant-note {
      padding-top: 6px;
    }

    .ant-sent {
      color: ${PANEL_COLORS.muted};
      font-size: 12px;
      max-width: 100%;
      padding-top: 6px;

      summary {
        cursor: pointer;
      }

      pre {
        background-color: ${PANEL_COLORS.field};
        border: 1px solid ${PANEL_COLORS.rule};
        border-radius: 5px;
        max-height: 240px;
        overflow: auto;
        padding: 8px;
        text-align: left;
        user-select: text;
        white-space: pre-wrap;
      }
    }

    .controls {
      display: flex;
      gap: 2px;
      padding-top: 2px;

      &.hidden {
        display: none;
      }

      &.invisible {
        opacity: 0%;
        pointer-events: none;
      }

      .control {
        background-color: transparent;
        border: 0;
        border-radius: 5px;
        height: 26px;
        visibility: hidden;
        width: 26px;

        &:hover {
          background-color: rgb(0 0 0 / 8%);
        }

        .control-icon {
          fill: ${PANEL_COLORS.muted};
          height: 16px;
          width: 16px;
        }
      }

      &:hover,
      &.last,
      :root[data-keyboard] & {
        .control {
          visibility: visible;
        }
      }
    }

    .message:hover + .controls .control {
      visibility: visible;
    }

    .image-container {
      background-color: ${PANEL_COLORS.field};
      border: 1px solid ${PANEL_COLORS.rule};
      border-radius: 10px;
      margin-top: 6px;
      padding: 12px;

      canvas {
        @keyframes gradient {
          0% {
            background-position: 0% 50%;
          }

          50% {
            background-position: 100% 50%;
          }

          100% {
            background-position: 0% 50%;
          }
        }

        animation: gradient 15s ease infinite;
        background: linear-gradient(-45deg, #ee7752, #e73c7e, #23a6d5, #23d5ab);
        background-size: 400% 400%;
        border-radius: 10px;
        height: auto;
        max-width: 100%;
      }

      &:not(.generating) canvas {
        animation: unset;
        background: transparent;
        background-size: unset;
      }

      .prompt {
        font-size: 12px;
        overflow-wrap: anywhere;
        padding: 0 0 6px 6px;
      }

      .powered-by {
        color: ${PANEL_COLORS.muted};
        display: flex;
        font-size: 11.5px;
        place-content: end;
      }
    }

    .failed-session {
      align-items: center;
      display: flex;
      flex-wrap: wrap;
      font-size: 12px;
      gap: 4px;
      justify-content: center;

      button[type="button"] {
        background-color: transparent;
        border: 0;
        color: ${({ $tertiaryColor }) => $tertiaryColor};
        cursor: pointer;
        font-family: inherit;
        font-size: inherit;
        text-decoration: underline;
      }

      .warning-icon {
        fill: ${({ $tertiaryColor }) => $tertiaryColor};
        height: 16px;
        width: 16px;
      }

      .failure-text {
        flex: 0 1 auto;
        overflow-wrap: anywhere;
        text-align: center;
      }
    }
  }
`;

export default StyledAIChat;
