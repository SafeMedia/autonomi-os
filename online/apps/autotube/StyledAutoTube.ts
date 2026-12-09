import styled, { createGlobalStyle, css, keyframes } from "styled-components";
import { SYSTEM_FONT, type Theme, THEME_TOKENS } from "apps/autotube/theme";


const MOTION = "160ms ease-out";

const tokens = (theme: Theme): string =>
  Object.entries(THEME_TOKENS[theme])
    .map(([name, value]) => `${name}: ${value};`)
    .join("\n");

const shimmer = keyframes`
  from {
    background-position: 100% 0;
  }

  to {
    background-position: -100% 0;
  }
`;

const addedRing = keyframes`
  from {
    box-shadow: 0 0 0 3px var(--at-accent);
  }

  to {
    box-shadow: 0 0 0 3px transparent;
  }
`;

const linkAppear = keyframes`
  from {
    opacity: 0%;
  }

  to {
    opacity: 100%;
  }
`;

const spin = keyframes`
  to {
    transform: rotate(360deg);
  }
`;

export const pill = css`
  align-items: center;
  background-color: var(--at-surface-2);
  border: 1px solid var(--at-border);
  border-radius: 999px;
  color: var(--at-text);
  cursor: pointer;
  display: inline-flex;
  flex-shrink: 0;
  font: inherit;
  font-weight: 600;
  gap: 8px;
  height: 36px;
  justify-content: center;
  padding: 0 16px;
  transition:
    background-color ${MOTION},
    transform ${MOTION};
  white-space: nowrap;

  &:disabled {
    cursor: default;
    opacity: 50%;
  }

  &:hover:not(:disabled) {
    background-color: var(--at-border);
  }

  &:active:not(:disabled) {
    transform: scale(0.97);
  }

  &.primary {
    background-color: var(--at-accent);
    border-color: transparent;
    color: var(--at-on-accent);

    &:hover:not(:disabled) {
      background-color: var(--at-accent);
      filter: brightness(1.06);
    }
  }
`;

export const GlobalStyle = createGlobalStyle`
  html,
  body,
  #root {
    height: 100%;
    margin: 0;
  }

  body {
    overflow: hidden;
  }
`;

const StyledAutoTube = styled.div`
  background-color: var(--at-bg);
  color: var(--at-text);
  display: grid;
  font-family: ${SYSTEM_FONT};
  font-size: 14px;
  grid-template:
    "top top" 56px
    "rail main" minmax(0, 1fr) / 72px minmax(0, 1fr);
  height: 100%;
  line-height: 1.4;
  overflow: hidden;
  position: relative;
  width: 100%;

  --switch-knob: #fff;
  --switch-off: var(--at-muted);
  --switch-on: var(--at-accent);

  &[data-theme="light"] {
    ${tokens("light")}
    color-scheme: light;
  }

  &[data-theme="dark"] {
    ${tokens("dark")}
    color-scheme: dark;
  }

  button,
  input,
  select,
  textarea {
    font: inherit;
  }

  button:focus-visible,
  input:focus-visible,
  select:focus-visible,
  textarea:focus-visible,
  [role="link"]:focus-visible,
  [tabindex]:focus-visible {
    outline: 2px solid var(--at-accent);
    outline-offset: 2px;
  }

  p,
  h1,
  h2,
  h3 {
    margin: 0;
  }

  .icon-button {
    align-items: center;
    background-color: transparent;
    border: 0;
    border-radius: 999px;
    color: var(--at-text);
    cursor: pointer;
    display: inline-flex;
    flex-shrink: 0;
    height: 36px;
    justify-content: center;
    padding: 0;
    transition: background-color ${MOTION};
    width: 36px;

    &.small {
      height: 30px;
      width: 30px;
    }

    &:disabled {
      cursor: default;
      opacity: 40%;
    }

    &:hover:not(:disabled) {
      background-color: var(--at-surface-2);
    }
  }

  .pill {
    ${pill}
  }

  .top-bar {
    align-items: center;
    background-color: var(--at-surface);
    border-bottom: 1px solid var(--at-border);
    display: flex;
    gap: 4px;
    grid-area: top;
    min-width: 0;
    padding: 0 12px;
  }

  .wordmark {
    align-items: center;
    background-color: transparent;
    border: 0;
    cursor: pointer;
    display: inline-flex;
    flex-shrink: 1;
    gap: 8px;
    margin: 0 8px 0 4px;
    min-width: 0;
    padding: 4px;

    svg {
      flex-shrink: 0;
    }
  }

  .wordmark-text {
    background-clip: text;
    background-image: linear-gradient(
      135deg,
      var(--at-accent),
      var(--at-accent-2)
    );
    color: transparent;
    font-size: 18px;
    font-weight: 700;
    letter-spacing: -0.2px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .search {
    align-items: center;
    background-color: var(--at-surface-2);
    border: 1px solid var(--at-border);
    border-radius: 999px;
    color: var(--at-muted);
    display: flex;
    flex: 1;
    gap: 8px;
    height: 40px;
    margin: 0 auto;
    max-width: 520px;
    min-width: 0;
    padding: 0 6px 0 14px;

    &:focus-within {
      outline: 2px solid var(--at-accent);
      outline-offset: 2px;
    }

    input {
      background-color: transparent;
      border: 0;
      color: var(--at-text);
      flex: 1;
      min-width: 0;
      outline: none;

      &::placeholder {
        color: var(--at-muted);
      }

      &::-webkit-search-cancel-button {
        display: none;
      }
    }
  }

  .search-toggle {
    display: none;
  }

  .sort {
    align-items: center;
    color: var(--at-muted);
    display: inline-flex;
    flex-shrink: 0;
    gap: 6px;
    margin-left: 8px;

    select {
      background-color: var(--at-surface-2);
      border: 1px solid var(--at-border);
      border-radius: 10px;
      color: var(--at-text);
      cursor: pointer;
      height: 36px;
      max-width: 140px;
      padding: 0 8px;
    }
  }

  .sort-icon {
    display: none;
  }

  .rail {
    background-color: var(--at-surface);
    border-right: 1px solid var(--at-border);
    display: flex;
    flex-direction: column;
    gap: 4px;
    grid-area: rail;
    height: auto;
    min-height: 0;
    padding: 12px 0;

    button {
      align-items: center;
      background-color: transparent;
      border: 0;
      border-radius: 12px;
      color: var(--at-muted);
      cursor: pointer;
      display: flex;
      flex-direction: column;
      font-size: 11px;
      gap: 4px;
      padding: 6px 0;

      &[aria-current="page"] {
        color: var(--at-text);
        font-weight: 600;
      }
    }
  }

  .rail-pill {
    align-items: center;
    border-radius: 999px;
    color: var(--at-text);
    display: flex;
    height: 32px;
    isolation: isolate;
    justify-content: center;
    position: relative;
    width: 48px;

    &::before {
      background-color: var(--at-accent);
      border-radius: inherit;
      content: "";
      inset: 0;
      opacity: 0%;
      position: absolute;
      transition: opacity ${MOTION};
      z-index: -1;
    }
  }

  .rail button:hover .rail-pill::before {
    opacity: 10%;
  }

  .rail button[aria-current="page"] .rail-pill::before {
    opacity: 22%;
  }

  .content {
    grid-area: main;
    min-height: 0;
    min-width: 0;
    overflow: hidden auto;
    padding: 24px;
    scrollbar-color: var(--at-muted) transparent;
  }

  .section-title {
    font-size: 18px;
    font-weight: 600;
    margin-bottom: 12px;
  }

  .page-title {
    font-size: 22px;
    font-weight: 700;
  }

  .tags {
    display: flex;
    gap: 8px;
    margin-bottom: 16px;
    overflow-x: auto;
    padding: 2px 2px 6px;
    scrollbar-width: thin;
  }

  .chip {
    background-color: var(--at-surface-2);
    border: 1px solid var(--at-border);
    border-radius: 999px;
    color: var(--at-text);
    cursor: pointer;
    flex-shrink: 0;
    font-size: 13px;
    height: 32px;
    padding: 0 12px;
    transition: background-color ${MOTION};
    white-space: nowrap;

    &:hover {
      background-color: var(--at-border);
    }

    &[aria-pressed="true"] {
      background-color: var(--at-accent);
      border-color: transparent;
      color: var(--at-on-accent);
      font-weight: 600;
    }
  }

  .grid {
    display: grid;
    gap: 16px;
    grid-template-columns: repeat(var(--columns, 3), minmax(0, 1fr));
    list-style: none;
    margin: 0;
    padding: 0;
  }

  .thumb {
    aspect-ratio: 16 / 9;
    background-color: var(--at-surface-2);
    border-radius: 12px;
    overflow: hidden;
    position: relative;
    transition: box-shadow ${MOTION};

    img {
      display: block;
      height: 100%;
      object-fit: cover;
      width: 100%;
    }
  }

  .placeholder {
    align-items: center;
    color: var(--at-muted);
    display: flex;
    inset: 0;
    isolation: isolate;
    justify-content: center;
    position: absolute;

    &::before {
      background-image: linear-gradient(
        135deg,
        var(--at-accent),
        transparent 70%
      );
      content: "";
      inset: 0;
      opacity: 18%;
      position: absolute;
      z-index: -1;
    }
  }

  .badges {
    align-items: center;
    bottom: 8px;
    display: flex;
    gap: 6px;
    left: 8px;
    position: absolute;
    right: 8px;
  }

  .badge {
    background-color: rgb(0 0 0 / 72%);
    border-radius: 999px;
    color: #fff;
    font-size: 12px;
    font-weight: 600;
    line-height: 1;
    padding: 4px 8px;

    &.duration {
      margin-left: auto;
    }
  }

  .play-circle {
    align-items: center;
    background-color: rgb(0 0 0 / 55%);
    border-radius: 50%;
    color: #fff;
    display: flex;
    height: 52px;
    inset: 0;
    justify-content: center;
    margin: auto;
    opacity: 0%;
    position: absolute;
    transition: opacity ${MOTION};
    width: 52px;
  }

  .progress {
    background-color: rgb(255 255 255 / 35%);
    bottom: 0;
    height: 4px;
    left: 0;
    position: absolute;
    right: 0;

    ~ .badges {
      bottom: 12px;
    }
  }

  .progress-fill {
    background-color: var(--at-accent);
    display: block;
    height: 100%;
  }

  .skeleton {
    .thumb,
    .line {
      animation: ${shimmer} 1.4s linear infinite;
      background-image: linear-gradient(
        90deg,
        var(--at-surface-2) 25%,
        var(--at-surface) 50%,
        var(--at-surface-2) 75%
      );
      background-size: 200% 100%;
    }

    .line {
      border-radius: 6px;
      height: 14px;
      margin-top: 8px;
      width: 80%;

      &.short {
        width: 50%;
      }
    }
  }

  .card-link {
    border-radius: 12px;
    cursor: pointer;
    display: flex;
    flex-direction: column;
    gap: 8px;
    transition: transform ${MOTION};

    &:hover {
      transform: translateY(-2px);

      .thumb {
        box-shadow: var(--at-shadow);
      }

      .play-circle {
        opacity: 100%;
      }
    }

    &[data-added] {
      animation: ${addedRing} 1.6s ease-out forwards;
    }
  }

  .added-toast {
    align-items: center;
    background-color: rgb(0 0 0 / 80%);
    border-radius: 999px;
    bottom: 24px;
    color: #fff;
    display: flex;
    font-size: 13px;
    gap: 12px;
    left: 50%;
    max-width: calc(100% - 32px);
    padding: 8px 16px;
    position: absolute;
    transform: translateX(-50%);
    white-space: nowrap;
    z-index: 5;
  }

  .card-title {
    -webkit-box-orient: vertical;
    display: -webkit-box;
    font-size: 15px;
    font-weight: 600;
    -webkit-line-clamp: 2;
    line-height: 1.35;
    overflow: hidden;
    overflow-wrap: anywhere;
  }

  .meta {
    color: var(--at-muted);
    font-size: 13px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .catalog-name {
    color: var(--at-muted);
    font-size: 13px;
    font-weight: 500;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .card-link .catalog-name + .meta {
    margin-top: -6px;
  }

  .catalog-line {
    align-items: baseline;
    color: var(--at-muted);
    display: flex;
    flex-wrap: wrap;
    font-size: 13px;
    gap: 4px 12px;
    margin-top: 4px;

    .text-button {
      margin-top: 0;
    }
  }

  .catalog-title {
    color: var(--at-text);
    font-weight: 600;
    overflow-wrap: anywhere;
  }

  .home-note {
    align-items: center;
    background-color: var(--at-surface);
    border: 1px solid var(--at-border);
    border-radius: 12px;
    display: flex;
    flex-wrap: wrap;
    gap: 8px 16px;
    justify-content: space-between;
    margin-bottom: 20px;
    padding: 12px 16px;

    .section-title {
      flex-basis: 100%;
    }

    p {
      color: var(--at-muted);
      flex: 1 1 260px;
    }

    [role="alert"] {
      color: var(--at-text);
      flex-basis: 100%;
    }
  }

  .empty {
    align-items: center;
    display: flex;
    flex-direction: column;
    gap: 12px;
    justify-content: center;
    min-height: 100%;
    padding: 32px 16px;
    text-align: center;

    p {
      color: var(--at-muted);
      max-width: 420px;
    }
  }

  .link-opening {
    animation: ${linkAppear} 0.2s ease-out 150ms both;
  }

  .link-opening .spinner {
    animation: ${spin} 0.9s linear infinite;
    border: 3px solid var(--at-surface-2);
    border-radius: 50%;
    border-top-color: var(--at-accent);
    box-sizing: border-box;
    height: 32px;
    width: 32px;
  }

  .more {
    display: flex;
    justify-content: center;
    padding: 24px 0 8px;
  }

  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    justify-content: center;
  }

  .open-ways {
    align-items: center;
    display: flex;
    flex-basis: 100%;
    flex-direction: column;
    gap: 8px;

    .address-row,
    .confirm {
      box-sizing: border-box;
      max-width: 560px;
      text-align: left;
      width: 100%;
    }

    .confirm {
      margin: 0;
    }
  }

  .home-note .actions:has(.open-ways) {
    flex-basis: 100%;
  }

  .shelf {
    display: grid;
    gap: 16px;
    grid-auto-columns: minmax(200px, 260px);
    grid-auto-flow: column;
    list-style: none;
    margin: 0;
    overflow-x: auto;
    padding: 2px 2px 8px;
    scrollbar-width: thin;
  }

  .row {
    margin-bottom: 24px;
  }

  .video-page {
    align-items: start;
    display: grid;
    gap: 24px;
    grid-template-columns: minmax(0, 1fr) 360px;
    margin: 0 auto;
    max-width: 1504px;
    outline: none;

    &[data-narrow] {
      grid-template-columns: minmax(0, 1fr);
    }

    &:focus-visible {
      outline: none;
    }
  }

  .watch {
    max-width: 1120px;
    min-width: 0;
  }

  .player {
    aspect-ratio: 16 / 9;
    background-color: #000;
    border-radius: 14px;
    outline: none;
    overflow: hidden;
    position: relative;
    width: 100%;

    &:focus-visible {
      outline: none;
    }

    video {
      background-color: #000;
      display: block;
      height: 100%;
      width: 100%;
    }
  }

  .video-page[data-alone] {
    grid-template-columns: minmax(0, 1fr);
    max-width: none;

    .watch {
      max-width: none;
    }

    .player {
      margin: 0 auto;
      max-width: 1120px;
    }
  }

  .video-page[data-filled] .player {
    aspect-ratio: auto;
    border-radius: 0;
    inset: 0;
    margin: 0;
    max-width: none;
    position: fixed;
    width: auto;
    z-index: 20;
  }

  .download-state {
    align-items: center;
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    margin-bottom: 12px;

    p {
      color: var(--at-muted);
      font-size: 13px;
    }
  }

  .overlay {
    align-items: center;
    background-color: rgb(0 0 0 / 72%);
    color: #fff;
    display: flex;
    flex-direction: column;
    gap: 12px;
    inset: 0;
    justify-content: center;
    padding: 16px;
    position: absolute;
    text-align: center;

    p {
      max-width: 480px;
    }

    .pill:not(.primary):hover:not(:disabled) {
      background-color: var(--at-surface-2);
      filter: brightness(1.06);
    }
  }

  .toast {
    align-items: center;
    background-color: rgb(0 0 0 / 80%);
    border-radius: 999px;
    bottom: 64px;
    color: #fff;
    display: flex;
    font-size: 13px;
    gap: 8px;
    left: 50%;
    padding: 8px 16px;
    position: absolute;
    transform: translateX(-50%);
    white-space: nowrap;
  }

  .toast-action {
    background-color: transparent;
    border: 0;
    color: #fff;
    cursor: pointer;
    font-weight: 600;
    padding: 0;
    text-decoration: underline;
  }

  .toast.sound {
    bottom: auto;
    top: 16px;
  }

  .player-notes {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    justify-content: center;
    margin-top: 10px;

    .toast {
      position: static;
      transform: none;
    }
  }

  .watch-title {
    margin-top: 16px;
    overflow-wrap: anywhere;
  }

  .watch-meta {
    margin-top: 4px;
  }

  .watch-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    margin: 16px 0;
  }

  .note {
    color: var(--at-muted);
    font-size: 13px;
    margin-bottom: 12px;
  }

  .description {
    background-color: var(--at-surface);
    border: 1px solid var(--at-border);
    border-radius: 12px;
    margin-bottom: 16px;
    padding: 12px 16px;
  }

  .description-text {
    overflow-wrap: anywhere;
    white-space: pre-wrap;
  }

  .description[data-clamped] .description-text {
    -webkit-box-orient: vertical;
    display: -webkit-box;
    -webkit-line-clamp: 4;
    overflow: hidden;
  }

  .text-button {
    background-color: transparent;
    border: 0;
    color: var(--at-link);
    cursor: pointer;
    font-weight: 600;
    margin-top: 8px;
    padding: 0;
  }

  .watch-tags {
    flex-wrap: wrap;
  }

  .up-next {
    min-width: 0;
  }

  .video-page:not([data-narrow]) .up-next {
    max-height: calc(100vh - 104px);
    overflow-y: auto;
    overscroll-behavior: contain;
    position: sticky;
    scrollbar-color: var(--at-muted) transparent;
    scrollbar-width: thin;
    top: 0;
  }

  .rows {
    display: flex;
    flex-direction: column;
    gap: 8px;
    list-style: none;
    margin: 0;
    padding: 0;
  }

  .video-row {
    align-items: start;
    border-radius: 12px;
    cursor: pointer;
    display: grid;
    gap: 8px;
    grid-template-columns: 160px minmax(0, 1fr);
    padding: 4px;
    transition: background-color ${MOTION};

    &.with-index {
      grid-template-columns: 24px 160px minmax(0, 1fr);
    }

    &:hover {
      background-color: var(--at-surface-2);
    }

    &[aria-current="true"] {
      background-color: var(--at-surface-2);
      box-shadow: inset 3px 0 0 var(--at-accent);
    }
  }

  .row-index {
    align-self: center;
    color: var(--at-muted);
    font-size: 13px;
    text-align: center;
  }

  .row-thumb {
    width: 160px;
  }

  .row-words {
    display: flex;
    flex-direction: column;
    gap: 4px;
    min-width: 0;
  }

  .row-title {
    -webkit-box-orient: vertical;
    display: -webkit-box;
    font-weight: 600;
    -webkit-line-clamp: 2;
    overflow: hidden;
    overflow-wrap: anywhere;
  }

  .page-heading {
    margin-bottom: 16px;
  }

  .stack {
    isolation: isolate;
    margin-top: 8px;
    position: relative;

    &::before,
    &::after {
      background-color: var(--at-surface-2);
      border: 1px solid var(--at-border);
      border-radius: 12px;
      content: "";
      height: 100%;
      left: 12px;
      position: absolute;
      right: 12px;
      top: -8px;
      z-index: -1;
    }

    &::after {
      left: 6px;
      right: 6px;
      top: -4px;
    }
  }

  .playlist-page {
    margin: 0 auto;
    max-width: 1120px;
  }

  .playlist-header {
    background-color: var(--at-surface);
    border: 1px solid var(--at-border);
    border-radius: 12px;
    box-shadow: var(--at-shadow);
    display: flex;
    flex-wrap: wrap;
    gap: 24px;
    margin-bottom: 24px;
    padding: 16px;
  }

  .playlist-cover {
    align-self: flex-start;
    flex-shrink: 0;
    width: 240px;
  }

  .playlist-words {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: 8px;
    min-width: 220px;

    .tags {
      flex-wrap: wrap;
      margin-bottom: 0;
    }
  }

  .playlist-title {
    font-size: 28px;
    font-weight: 700;
    line-height: 1.2;
    overflow-wrap: anywhere;
  }

  .playlist-description[data-clamped] .description-text {
    -webkit-box-orient: vertical;
    display: -webkit-box;
    -webkit-line-clamp: 3;
    overflow: hidden;
  }

  .playlist-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    margin-top: 4px;
  }

  .up-next-from {
    margin: -8px 0 12px;
  }

  .add-to-playlist {
    position: relative;
  }

  .popover {
    background-color: var(--at-surface);
    border: 1px solid var(--at-border);
    border-radius: 12px;
    box-shadow: var(--at-shadow);
    display: flex;
    flex-direction: column;
    gap: 4px;
    left: 0;
    max-height: 320px;
    min-width: 240px;
    overflow-y: auto;
    padding: 8px;
    position: absolute;
    top: calc(100% + 8px);
    z-index: 2;
  }

  .popover-list {
    display: flex;
    flex-direction: column;
    gap: 2px;
    list-style: none;
    margin: 0;
    padding: 0;
  }

  .popover-item {
    align-items: center;
    background-color: transparent;
    border: 0;
    border-radius: 10px;
    color: var(--at-text);
    cursor: pointer;
    display: flex;
    gap: 8px;
    justify-content: space-between;
    padding: 8px 12px;
    text-align: left;
    width: 100%;

    &:disabled {
      cursor: default;
      opacity: 70%;
    }

    &:hover:not(:disabled) {
      background-color: var(--at-surface-2);
    }
  }

  .new-playlist {
    display: flex;
    gap: 8px;
    padding: 4px;

    input {
      background-color: var(--at-surface-2);
      border: 1px solid var(--at-border);
      border-radius: 10px;
      color: var(--at-text);
      flex: 1;
      min-width: 0;
      padding: 0 10px;
    }
  }

  .popover-status {
    color: var(--at-muted);
    font-size: 13px;
    padding: 4px 8px;
  }

  .layer {
    display: contents;
  }

  .scrim {
    align-items: flex-start;
    background-color: rgb(0 0 0 / 45%);
    display: flex;
    inset: 0;
    justify-content: center;
    overflow-y: auto;
    padding: 32px 16px;
    position: absolute;
    z-index: 10;
  }

  .sheet {
    background-color: var(--at-surface);
    border-radius: 12px;
    box-shadow: var(--at-shadow);
    display: flex;
    flex-direction: column;
    gap: 12px;
    max-width: 560px;
    padding: 16px 24px 24px;
    width: 100%;

    input[type="text"],
    textarea,
    select {
      background-color: var(--at-surface-2);
      border: 1px solid var(--at-border);
      border-radius: 10px;
      color: var(--at-text);
      min-width: 0;
      padding: 8px 10px;
    }

    textarea {
      resize: vertical;
    }

    input[type="range"] {
      accent-color: var(--at-accent);
    }

    [aria-invalid="true"] {
      border-color: var(--at-danger);
    }
  }

  .sheet-header {
    align-items: center;
    display: flex;
    justify-content: space-between;

    .section-title {
      margin: 0;
    }
  }

  .sheet-tabs {
    border-bottom: 1px solid var(--at-border);
    display: flex;
    gap: 4px;

    button {
      background-color: transparent;
      border: 0;
      border-bottom: 2px solid transparent;
      color: var(--at-muted);
      cursor: pointer;
      padding: 8px 12px;

      &[aria-selected="true"] {
        border-bottom-color: var(--at-accent);
        color: var(--at-text);
        font-weight: 600;
      }
    }
  }

  .sheet-subtabs button {
    font-size: 13px;
    padding: 6px 10px;
  }

  .sheet-level,
  .sheet-panel {
    display: flex;
    flex-direction: column;
    gap: 8px;

    &[hidden] {
      display: none;
    }
  }

  .fields {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .field {
    color: var(--at-muted);
    font-size: 13px;
    font-weight: 600;
    margin-top: 4px;
  }

  .address-row {
    display: flex;
    gap: 8px;

    input {
      flex: 1;
      font-family: monospace;
    }
  }

  .tag-input {
    align-items: center;
    background-color: var(--at-surface-2);
    border: 1px solid var(--at-border);
    border-radius: 10px;
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    padding: 6px;
  }

  .tag-input input[type="text"] {
    background-color: transparent;
    border: 0;
    flex: 1;
    min-width: 80px;
    padding: 2px 4px;
  }

  .tag-chip {
    align-items: center;
    display: inline-flex;
    gap: 2px;
    height: 28px;
    padding: 0 4px 0 10px;
  }

  .chip-remove {
    align-items: center;
    background-color: transparent;
    border: 0;
    border-radius: 999px;
    color: inherit;
    cursor: pointer;
    display: flex;
    height: 22px;
    justify-content: center;
    padding: 0;
    width: 22px;

    svg {
      height: 14px;
      width: 14px;
    }
  }

  .sheet-buttons {
    align-items: center;
    display: flex;
    flex-wrap: wrap;
    gap: 8px;

    &.end {
      justify-content: flex-end;
    }
  }

  .share-list {
    display: grid;
    gap: 4px 16px;
    grid-template-columns: max-content minmax(0, 1fr);
    margin: 0;

    dt {
      color: var(--at-muted);
    }

    dd {
      margin: 0;
      overflow-wrap: anywhere;
    }
  }

  .share-local {
    background-color: var(--at-surface-2);
    border: 1px solid var(--at-border);
    border-radius: 12px;
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 12px;

    ul {
      color: var(--at-muted);
      margin: 0;
      max-height: 120px;
      overflow-y: auto;
      padding-left: 20px;
    }
  }

  .share-address {
    font-family: monospace;
    overflow-wrap: anywhere;
    user-select: all;
  }

  .sheet-problem {
    color: var(--at-danger);
    font-size: 13px;
  }

  .sheet-checked {
    color: var(--at-muted);
    font-size: 13px;
  }

  .picture-chooser,
  .chosen-video {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .chosen-video video {
    aspect-ratio: 16 / 9;
    background-color: #000;
    border-radius: 12px;
    width: 100%;
  }

  .thumbnail-preview {
    aspect-ratio: 16 / 9;
    border-radius: 8px;
    object-fit: cover;
    width: 160px;
  }

  .upload-state {
    display: flex;
    flex-direction: column;
    gap: 8px;

    progress {
      accent-color: var(--at-accent);
      width: 100%;
    }
  }

  .upload-buttons {
    align-items: center;
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }

  .upload-video {
    align-items: flex-start;
    display: flex;
    flex-direction: column;
    gap: 8px;
    margin-bottom: 16px;
  }

  .settings-page {
    margin: 0 auto;
    max-width: 760px;
  }

  .settings-section {
    background-color: var(--at-surface);
    border: 1px solid var(--at-border);
    border-radius: 12px;
    margin-bottom: 24px;
    padding: 16px 16px 4px;

    .section-title {
      margin-bottom: 4px;
    }

    > [role="status"] {
      margin: 4px 0 12px;
    }
  }

  .setting {
    align-items: center;
    border-bottom: 1px solid var(--at-border);
    display: flex;
    flex-wrap: wrap;
    gap: 12px 16px;
    justify-content: space-between;
    padding: 12px 0;

    &:last-child {
      border-bottom: 0;
    }
  }

  .words {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: 2px;
    min-width: 200px;
  }

  .label {
    font-weight: 600;
  }

  .help,
  .value {
    color: var(--at-muted);
    font-size: 13px;
    overflow-wrap: anywhere;
  }

  .value {
    color: var(--at-text);
  }

  .controls {
    align-items: center;
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    justify-content: flex-end;

    input[type="range"] {
      accent-color: var(--at-accent);
      width: 160px;
    }
  }

  .slider-value {
    color: var(--at-muted);
    font-size: 13px;
    min-width: 40px;
    text-align: right;
  }

  .text-field {
    background-color: var(--at-surface-2);
    border: 1px solid var(--at-border);
    border-radius: 10px;
    color: var(--at-text);
    min-width: 0;
    padding: 8px 10px;
    width: 240px;
  }

  .address-field {
    background-color: var(--at-surface-2);
    border: 1px solid var(--at-border);
    border-radius: 10px;
    color: var(--at-text);
    font-family: monospace;
    min-width: 0;
    padding: 8px 10px;
    width: 240px;
  }

  .segmented {
    background-color: var(--at-surface-2);
    border: 1px solid var(--at-border);
    border-radius: 999px;
    display: inline-flex;
    padding: 2px;

    button {
      background-color: transparent;
      border: 0;
      border-radius: 999px;
      color: var(--at-muted);
      cursor: pointer;
      padding: 6px 14px;

      &[aria-checked="true"] {
        background-color: var(--at-accent);
        color: var(--at-on-accent);
        font-weight: 600;
      }
    }
  }

  .hidden-catalogs {
    border-bottom: 1px solid var(--at-border);
    padding: 12px 0;

    &:last-child {
      border-bottom: 0;
    }

    summary {
      color: var(--at-link);
      cursor: pointer;
      font-weight: 600;
    }

    .setting:last-child {
      border-bottom: 0;
    }
  }

  .confirm {
    background-color: var(--at-surface-2);
    border: 1px solid var(--at-border);
    border-radius: 12px;
    display: flex;
    flex-direction: column;
    gap: 8px;
    margin: 4px 0 12px;
    padding: 12px;
  }

  .about {
    display: flex;
    flex-direction: column;
    gap: 4px;
    padding-bottom: 16px;

    .text-button {
      align-self: flex-start;
    }
  }

  .about-name {
    font-size: 18px;
    font-weight: 700;
  }

  &[data-rail="hidden"] {
    grid-template:
      "top" 56px
      "main" minmax(0, 1fr) / minmax(0, 1fr);

    .rail {
      display: none;
    }
  }

  &[data-narrow] {
    grid-template:
      "top" 56px
      "main" minmax(0, 1fr)
      "rail" 56px / minmax(0, 1fr);

    .rail {
      border-right: 0;
      border-top: 1px solid var(--at-border);
      flex-direction: row;
      justify-content: space-around;
      padding: 0;
    }

    .menu {
      display: none;
    }

    .content {
      padding: 16px;
    }

    .added-toast {
      bottom: 72px;
    }
  }

  &[data-compact] {
    .sort-label {
      display: none;
    }

    .sort-icon {
      display: inline-flex;
    }

    .sort select {
      max-width: 112px;
    }
  }

  &[data-tiny] {
    .search {
      display: none;
    }

    .search-toggle {
      display: inline-flex;
      margin-left: auto;
    }
  }

  &[data-tiny][data-searching] {
    .search {
      display: flex;
    }

    .search-toggle,
    .wordmark-text {
      display: none;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    *,
    *::before,
    *::after {
      animation: none !important;
      transition: none !important;
    }

    .card-link:hover {
      transform: none;
    }

    .card-link[data-added] {
      box-shadow: 0 0 0 3px var(--at-accent);
    }
  }
`;

export default StyledAutoTube;
