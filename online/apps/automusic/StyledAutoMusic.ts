import styled, { createGlobalStyle } from "styled-components";
import { SYSTEM_FONT, THEME_TOKENS } from "apps/automusic/theme";


export const COMPACT_WIDTH = 900;
export const NARROW_WIDTH = 640;
export const SIDEBAR_WIDTH = 280;
export const RAIL_WIDTH = 72;
export const BAR_HEIGHT = 80;
export const COMPACT_BAR_HEIGHT = 56;
export const TOP_BAR_HEIGHT = 64;

const tokens = (theme: "dark" | "light"): string =>
  Object.entries(THEME_TOKENS[theme])
    .map(([name, value]) => `${name}: ${value};`)
    .join("\n");

export const GlobalStyle = createGlobalStyle`
  html, body, #root {
    height: 100%;
    margin: 0;
  }

  body {
    background: #000;
    color: #fff;
    font-family: ${SYSTEM_FONT};
    overflow: hidden;
  }

  * {
    box-sizing: border-box;
  }

  button, input, select, textarea {
    font: inherit;
  }
`;

const StyledAutoMusic = styled.div`
  ${tokens("dark")}

  &[data-theme="light"] {
    ${tokens("light")}
  }

  background: var(--am-page);
  color: var(--am-text);
  display: flex;
  flex-direction: column;
  font-family: ${SYSTEM_FONT};
  font-size: 14px;
  gap: 8px;
  height: 100%;
  line-height: 1.4;
  padding: 8px;
  width: 100%;

  a {
    color: inherit;
    text-decoration: none;
  }

  button {
    cursor: pointer;
  }

  button:disabled {
    cursor: default;
    opacity: 40%;
  }

  :focus-visible {
    outline: 2px solid var(--am-focus);
    outline-offset: 2px;
  }

  ::selection {
    background: var(--am-accent);
    color: var(--am-on-accent);
  }

  .visually-hidden {
    clip-path: inset(50%);
    height: 1px;
    overflow: hidden;
    position: absolute;
    width: 1px;
  }


  .body {
    display: flex;
    flex: 1;
    gap: 8px;
    min-height: 0;
  }

  .panel {
    background: var(--am-bg);
    border-radius: 8px;
  }

  .sidebar {
    display: flex;
    flex: none;
    flex-direction: column;
    gap: 8px;
    min-height: 0;
    width: ${SIDEBAR_WIDTH}px;
  }

  .sidebar.compact {
    width: ${RAIL_WIDTH}px;
  }

  .nav {
    display: flex;
    flex-direction: column;
    gap: 4px;
    padding: 8px 12px;
  }

  .nav-item {
    align-items: center;
    background: transparent;
    border: 0;
    border-radius: 6px;
    color: var(--am-muted);
    display: flex;
    font-size: 15px;
    font-weight: 700;
    gap: 16px;
    padding: 10px 12px;
    text-align: left;
    transition: color 150ms ease-out;
    width: 100%;
  }

  .nav-item:hover,
  .nav-item[aria-current="page"] {
    color: var(--am-text);
  }

  .sidebar.compact .nav {
    align-items: center;
    padding: 8px;
  }

  .sidebar.compact .nav-item {
    justify-content: center;
    padding: 12px;
    width: auto;
  }

  .sidebar.compact .label {
    display: none;
  }

  .library {
    display: flex;
    flex: 1;
    flex-direction: column;
    min-height: 0;
    overflow: hidden;
  }

  .library-head {
    align-items: center;
    display: flex;
    justify-content: space-between;
    padding: 12px 16px 8px 20px;
  }

  .library-title {
    align-items: center;
    color: var(--am-muted);
    display: flex;
    font-size: 15px;
    font-weight: 700;
    gap: 12px;
  }

  .sidebar.compact .library-head {
    justify-content: center;
    padding: 12px 8px;
  }

  .chips {
    display: flex;
    flex: none;
    flex-wrap: nowrap;
    gap: 8px;
    overflow-x: auto;
    padding: 4px 16px 12px;
    scrollbar-width: none;
  }

  .chips::-webkit-scrollbar {
    display: none;
  }

  .chip {
    background: var(--am-surface-2);
    border: 0;
    border-radius: 500px;
    color: var(--am-text);
    flex: none;
    font-size: 13px;
    padding: 6px 12px;
    transition: background 150ms ease-out, color 150ms ease-out;
    white-space: nowrap;
  }

  .chip:hover {
    filter: brightness(1.15);
  }

  .chip[aria-pressed="true"] {
    background: var(--am-text);
    color: var(--am-bg);
    font-weight: 600;
  }

  .sidebar.compact .chips {
    display: none;
  }

  .library-list {
    display: flex;
    flex-direction: column;
    gap: 2px;
    overflow: auto;
    padding: 0 8px 8px;
  }

  .sidebar.compact .library-list {
    align-items: center;
  }

  .library-item {
    align-items: center;
    background: transparent;
    border: 0;
    border-radius: 6px;
    color: var(--am-text);
    display: flex;
    gap: 12px;
    padding: 8px;
    text-align: left;
    transition: background 150ms ease-out;
    width: 100%;
  }

  .library-item:hover {
    background: rgb(255 255 255 / 10%);
  }

  .library-item[aria-current="page"] {
    background: var(--am-surface-2);
  }

  .library-name {
    display: block;
    font-size: 15px;
    font-weight: 600;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .library-sub {
    color: var(--am-muted);
    display: block;
    font-size: 13px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .library-item[aria-current="page"] .library-name {
    color: var(--am-accent);
  }

  .sidebar.compact .library-item {
    padding: 4px;
    width: auto;
  }

  .sidebar.compact .library-words {
    display: none;
  }


  .cover {
    align-items: center;
    background: var(--am-surface-2);
    border-radius: 4px;
    color: rgb(255 255 255 / 85%);
    display: inline-flex;
    flex: none;
    justify-content: center;
    overflow: hidden;
    position: relative;
  }

  .cover img {
    display: block;
    height: 100%;
    object-fit: cover;
    width: 100%;
  }

  .cover.round {
    border-radius: 50%;
  }

  .cover.mosaic {
    display: grid;
    grid-template-columns: 1fr 1fr;
  }

  .mosaic-tile {
    display: block;
  }

  .cover svg {
    height: 46%;
    width: 46%;
  }


  .main {
    display: flex;
    flex: 1;
    flex-direction: column;
    min-height: 0;
    min-width: 0;
    overflow: hidden;
    position: relative;
  }

  .top-bar {
    align-items: center;
    display: flex;
    flex: none;
    gap: 16px;
    height: ${TOP_BAR_HEIGHT}px;
    left: 0;
    padding: 0 24px;
    position: absolute;
    right: 0;
    top: 0;
    transition: background 150ms ease-out;
    z-index: 3;
  }

  .top-bar.solid {
    background: var(--am-bg);
    box-shadow: 0 1px 0 var(--am-border);
  }

  .round-button {
    align-items: center;
    background: rgb(0 0 0 / 60%);
    border: 0;
    border-radius: 50%;
    color: var(--am-text);
    display: inline-flex;
    flex: none;
    height: 32px;
    justify-content: center;
    transition: color 150ms ease-out, transform 150ms ease-out;
    width: 32px;
  }

  &[data-theme="light"] .round-button {
    background: rgb(0 0 0 / 8%);
  }

  .round-button:hover:not(:disabled) {
    transform: scale(1.04);
  }

  .round-button.muted {
    color: var(--am-muted);
  }

  .round-button.muted:hover:not(:disabled),
  .round-button[aria-pressed="true"] {
    color: var(--am-text);
  }

  .search-field {
    align-items: center;
    background: var(--am-surface-2);
    border: 2px solid transparent;
    border-radius: 500px;
    color: var(--am-muted);
    display: flex;
    flex: 1;
    gap: 10px;
    height: 40px;
    max-width: 420px;
    padding: 0 14px;
    transition: border-color 150ms ease-out;
  }

  .search-field:focus-within {
    border-color: var(--am-text);
    color: var(--am-text);
  }

  .search-field input {
    background: transparent;
    border: 0;
    color: var(--am-text);
    flex: 1;
    font-size: 14px;
    min-width: 0;
    outline: none;
  }

  .search-field input::placeholder {
    color: var(--am-muted);
  }

  .search-field input::-webkit-search-cancel-button {
    display: none;
  }

  .top-bar .right {
    display: flex;
    gap: 8px;
    margin-left: auto;
  }

  .page {
    flex: 1;
    min-height: 0;
    overflow: auto;
    scroll-behavior: smooth;
  }

  @media (prefers-reduced-motion: reduce) {
    .page {
      scroll-behavior: auto;
    }

    * {
      transition: none !important;
    }
  }

  .header {
    background: linear-gradient(
      180deg,
      var(--am-page-colour, #1f3a5f) 0%,
      var(--am-bg) 340px
    );
    padding: ${TOP_BAR_HEIGHT + 16}px 24px 24px;
  }

  .greeting {
    font-size: 32px;
    font-weight: 700;
    margin: 0 0 20px;
  }

  .section {
    padding: 8px 24px 24px;
    scroll-margin-top: ${TOP_BAR_HEIGHT}px;
  }

  .section-head {
    align-items: baseline;
    display: flex;
    justify-content: space-between;
    margin-bottom: 12px;
  }

  .section-title {
    font-size: 24px;
    font-weight: 700;
    margin: 0;
  }

  .show-all {
    background: transparent;
    border: 0;
    color: var(--am-muted);
    font-size: 13px;
    font-weight: 700;
    padding: 0;
  }

  .show-all:hover {
    color: var(--am-text);
    text-decoration: underline;
  }


  .quick-picks {
    display: grid;
    gap: 12px;
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }

  .quick-pick {
    align-items: center;
    background: rgb(255 255 255 / 10%);
    border: 0;
    border-radius: 6px;
    color: var(--am-text);
    display: flex;
    font-size: 15px;
    font-weight: 700;
    gap: 16px;
    height: 64px;
    overflow: hidden;
    padding: 0;
    position: relative;
    text-align: left;
    transition: background 150ms ease-out;
  }

  &[data-theme="light"] .quick-pick {
    background: rgb(0 0 0 / 6%);
  }

  .quick-pick:hover {
    background: rgb(255 255 255 / 20%);
  }

  .quick-pick .cover {
    border-radius: 0;
    height: 64px;
    width: 64px;
  }

  .quick-name {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .quick-play {
    margin-right: 12px;
    opacity: 0%;
    transition: opacity 150ms ease-out;
  }

  .quick-pick:hover .quick-play,
  .quick-pick:focus-within .quick-play,
  .quick-pick.playing .quick-play {
    opacity: 100%;
  }


  .shelf {
    display: grid;
    gap: 16px;
    grid-template-columns: repeat(var(--am-columns, 5), minmax(0, 1fr));
  }

  .card {
    background: var(--am-surface);
    border: 0;
    border-radius: 6px;
    color: var(--am-text);
    display: flex;
    flex-direction: column;
    gap: 12px;
    padding: 12px;
    position: relative;
    text-align: left;
    transition: background 150ms ease-out;
  }

  .card:hover {
    background: var(--am-surface-2);
  }

  .card .cover {
    aspect-ratio: 1;
    border-radius: 6px;
    box-shadow: var(--am-shadow);
    height: auto;
    width: 100%;
  }

  .card .cover.round {
    border-radius: 50%;
  }

  .card-title {
    display: block;
    font-size: 16px;
    font-weight: 700;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .card-sub {
    color: var(--am-muted);
    display: block;
    font-size: 14px;
    margin-top: -6px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .card-play {
    bottom: 96px;
    opacity: 0%;
    position: absolute;
    right: 20px;
    transform: translateY(8px);
    transition: opacity 150ms ease-out, transform 150ms ease-out;
  }

  .card:hover .card-play,
  .card:focus-within .card-play,
  .card.playing .card-play {
    opacity: 100%;
    transform: translateY(0);
  }

  .play-circle {
    align-items: center;
    background: var(--am-accent);
    border: 0;
    border-radius: 50%;
    box-shadow: 0 8px 16px rgb(0 0 0 / 40%);
    color: var(--am-on-accent);
    display: inline-flex;
    height: 48px;
    justify-content: center;
    transition: transform 150ms ease-out, filter 150ms ease-out;
    width: 48px;
  }

  .play-circle:hover:not(:disabled) {
    filter: brightness(1.06);
    transform: scale(1.04);
  }

  .play-circle.big {
    height: 56px;
    width: 56px;
  }

  .play-circle.small {
    box-shadow: none;
    height: 32px;
    width: 32px;
  }


  .hero {
    align-items: flex-end;
    background: linear-gradient(
      180deg,
      var(--am-page-colour, #3a3a3a) 0%,
      color-mix(in srgb, var(--am-page-colour, #3a3a3a) 60%, var(--am-bg)) 60%,
      var(--am-bg) 100%
    );
    display: flex;
    gap: 24px;
    padding: ${TOP_BAR_HEIGHT + 32}px 24px 24px;
  }

  .hero .cover {
    border-radius: 6px;
    box-shadow: 0 16px 48px rgb(0 0 0 / 60%);
    height: 232px;
    width: 232px;
  }

  .cover.liked {
    background: var(--am-liked);
    color: #fff;
  }

  .hero-words {
    display: flex;
    flex-direction: column;
    gap: 8px;
    min-width: 0;
  }

  .kind {
    font-size: 12px;
    font-weight: 700;
    letter-spacing: 0.08em;
    text-transform: uppercase;
  }

  .hero-title {
    font-weight: 900;
    letter-spacing: -0.02em;
    line-height: 1.05;
    margin: 0;
    overflow-wrap: anywhere;
  }

  .hero-title.size-l {
    font-size: 56px;
  }

  .hero-title.size-m {
    font-size: 40px;
  }

  .hero-title.size-s {
    font-size: 28px;
  }

  .hero-input {
    background: rgb(255 255 255 / 10%);
    border: 0;
    border-radius: 4px;
    color: inherit;
    font: inherit;
    padding: 4px 8px;
    width: 100%;
  }

  .hero .meta {
    align-items: center;
    display: flex;
    flex-wrap: wrap;
    font-size: 14px;
    gap: 6px;
  }

  .hero .meta .muted {
    color: var(--am-muted);
  }

  .hero .description {
    color: var(--am-muted);
    font-size: 14px;
    margin: 0;
    max-width: 720px;
  }

  .actions {
    align-items: center;
    display: flex;
    gap: 24px;
    padding: 16px 24px 0;
  }

  .icon-button {
    align-items: center;
    background: transparent;
    border: 0;
    color: var(--am-muted);
    display: inline-flex;
    justify-content: center;
    padding: 4px;
    position: relative;
    transition: color 150ms ease-out, transform 150ms ease-out;
  }

  .icon-button:hover:not(:disabled) {
    color: var(--am-text);
    transform: scale(1.04);
  }

  .icon-button[aria-pressed="true"],
  .icon-button.on {
    color: var(--am-accent);
  }

  .icon-button.on::after {
    background: var(--am-accent);
    border-radius: 50%;
    bottom: -2px;
    content: "";
    height: 4px;
    left: 50%;
    position: absolute;
    transform: translateX(-50%);
    width: 4px;
  }

  .icon-button .badge {
    align-items: center;
    background: var(--am-accent);
    border-radius: 50%;
    color: var(--am-on-accent);
    display: inline-flex;
    font-size: 9px;
    font-weight: 800;
    height: 14px;
    justify-content: center;
    position: absolute;
    right: -4px;
    top: -4px;
    width: 14px;
  }


  .tracks {
    display: flex;
    flex-direction: column;
    padding: 16px 24px 32px;
  }

  .track-head,
  .track {
    align-items: center;
    display: grid;
    gap: 16px;
    grid-template-columns: 40px minmax(0, 1fr) minmax(0, 0.7fr) 40px 64px 40px;
    padding: 0 16px;
  }

  .track-head {
    border-bottom: 1px solid var(--am-border);
    color: var(--am-muted);
    font-size: 12px;
    height: 36px;
    letter-spacing: 0.06em;
    margin-bottom: 8px;
    text-transform: uppercase;
  }

  .track {
    background: transparent;
    border: 0;
    border-radius: 4px;
    color: var(--am-text);
    height: 56px;
    text-align: left;
    transition: background 150ms ease-out;
    width: 100%;
  }

  .track:hover,
  .track:focus-within,
  .track.selected {
    background: rgb(255 255 255 / 10%);
  }

  &[data-theme="light"] .track:hover,
  &[data-theme="light"] .track:focus-within,
  &[data-theme="light"] .track.selected {
    background: rgb(0 0 0 / 6%);
  }

  .tracks.no-album .track-head,
  .tracks.no-album .track {
    grid-template-columns: 40px minmax(0, 1fr) 40px 64px 40px;
  }

  .track .index {
    color: var(--am-muted);
    font-size: 14px;
    font-variant-numeric: tabular-nums;
    text-align: center;
  }

  .track .index .play-glyph {
    display: none;
  }

  .track:hover .index .number,
  .track:focus-within .index .number {
    display: none;
  }

  .track:hover .index .play-glyph,
  .track:focus-within .index .play-glyph {
    color: var(--am-text);
    display: inline-flex;
  }

  .track .playing-bars {
    align-items: flex-end;
    display: inline-flex;
    gap: 2px;
    height: 16px;
    justify-content: center;
  }

  .track .playing-bars span {
    animation: am-bar 1s ease-in-out infinite alternate;
    background: var(--am-accent);
    width: 3px;
  }

  .track .playing-bars span:nth-child(1) {
    animation-delay: 0ms;
    height: 16px;
  }

  .track .playing-bars span:nth-child(2) {
    animation-delay: 200ms;
    height: 9px;
  }

  .track .playing-bars span:nth-child(3) {
    animation-delay: 400ms;
    height: 13px;
  }

  .track .playing-bars span:nth-child(4) {
    animation-delay: 100ms;
    height: 6px;
  }

  @keyframes am-bar {
    from {
      transform: scaleY(0.4);
    }

    to {
      transform: scaleY(1);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .track .playing-bars span {
      animation: none;
    }
  }

  .track-words {
    align-items: center;
    display: flex;
    gap: 12px;
    min-width: 0;
  }

  .track-words .cover {
    height: 40px;
    width: 40px;
  }

  .track-title {
    display: block;
    font-size: 15px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .track.current .track-title {
    color: var(--am-accent);
  }

  .track .artist,
  .track .album {
    color: var(--am-muted);
    display: block;
    font-size: 13px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .track .duration {
    color: var(--am-muted);
    font-size: 14px;
    font-variant-numeric: tabular-nums;
    text-align: right;
  }

  .track .more {
    opacity: 0%;
  }

  .track:hover .more,
  .track:focus-within .more {
    opacity: 100%;
  }

  .tag {
    background: rgb(255 255 255 / 14%);
    border-radius: 3px;
    color: var(--am-muted);
    display: inline-block;
    font-size: 11px;
    font-weight: 700;
    letter-spacing: 0.04em;
    margin-left: 6px;
    padding: 1px 6px;
    vertical-align: middle;
  }


  .now-playing {
    align-items: center;
    background: var(--am-page);
    color: var(--am-text);
    display: flex;
    flex: none;
    gap: 16px;
    height: ${BAR_HEIGHT}px;
    padding: 0 16px;
  }

  .now-playing .left,
  .now-playing .right {
    align-items: center;
    display: flex;
    gap: 14px;
    min-width: 0;
    width: 30%;
  }

  .now-playing .right {
    gap: 12px;
    justify-content: flex-end;
  }

  .now-playing .left .cover {
    height: 56px;
    width: 56px;
  }

  .np-words {
    min-width: 0;
  }

  .np-title {
    display: block;
    font-size: 14px;
    font-weight: 600;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .np-title.problem {
    color: var(--am-danger);
  }

  .np-artist {
    color: var(--am-muted);
    display: block;
    font-size: 12px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .now-playing .centre {
    align-items: center;
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: 8px;
    max-width: 722px;
    min-width: 0;
  }

  .now-playing .controls {
    align-items: center;
    display: flex;
    gap: 20px;
  }

  .play-pause {
    align-items: center;
    background: var(--am-text);
    border: 0;
    border-radius: 50%;
    color: var(--am-bg);
    display: inline-flex;
    height: 32px;
    justify-content: center;
    transition: transform 150ms ease-out;
    width: 32px;
  }

  .play-pause:hover:not(:disabled) {
    transform: scale(1.06);
  }

  .seek {
    align-items: center;
    color: var(--am-muted);
    display: flex;
    font-size: 12px;
    font-variant-numeric: tabular-nums;
    gap: 10px;
    width: 100%;
  }

  .slider {
    appearance: none;
    background: transparent;
    cursor: pointer;
    flex: 1;
    height: 16px;
    margin: 0;
    min-width: 0;
  }

  .slider::-webkit-slider-runnable-track {
    background: linear-gradient(
      to right,
      var(--am-slider-fill, var(--am-text)) var(--am-slider-value, 0%),
      var(--am-track) var(--am-slider-value, 0%)
    );
    border-radius: 2px;
    height: 4px;
  }

  .slider::-webkit-slider-thumb {
    appearance: none;
    background: var(--am-text);
    border: 0;
    border-radius: 50%;
    height: 12px;
    margin-top: -4px;
    opacity: 0%;
    transition: opacity 150ms ease-out;
    width: 12px;
  }

  .slider:hover::-webkit-slider-thumb,
  .slider:focus-visible::-webkit-slider-thumb {
    opacity: 100%;
  }

  .slider:hover::-webkit-slider-runnable-track,
  .slider:focus-visible::-webkit-slider-runnable-track {
    --am-slider-fill: var(--am-accent);
  }

  .slider::-moz-range-track {
    background: var(--am-track);
    border-radius: 2px;
    height: 4px;
  }

  .slider::-moz-range-progress {
    background: var(--am-slider-fill, var(--am-text));
    border-radius: 2px;
    height: 4px;
  }

  .slider::-moz-range-thumb {
    background: var(--am-text);
    border: 0;
    border-radius: 50%;
    height: 12px;
    width: 12px;
  }

  .slider.volume {
    width: 96px;
  }

  .progress {
    background: var(--am-track);
    border-radius: 2px;
    flex: 1;
    height: 4px;
    overflow: hidden;
    position: relative;
  }

  .progress-fill {
    background: var(--am-accent);
    border-radius: 2px;
    display: block;
    height: 100%;
    transition: width 150ms ease-out;
  }

  .progress.busy .progress-fill {
    animation: am-busy 1.2s ease-in-out infinite;
    width: 30%;
  }

  @keyframes am-busy {
    from {
      transform: translateX(-100%);
    }

    to {
      transform: translateX(340%);
    }
  }


  .tabs {
    background: var(--am-bg);
    border-top: 1px solid var(--am-border);
    display: flex;
    flex: none;
    height: ${COMPACT_BAR_HEIGHT}px;
    justify-content: space-around;
  }

  .tab {
    align-items: center;
    background: transparent;
    border: 0;
    color: var(--am-muted);
    display: flex;
    flex-direction: column;
    font-size: 11px;
    gap: 2px;
    justify-content: center;
    padding: 0 12px;
  }

  .tab[aria-current="page"] {
    color: var(--am-text);
  }


  .pill {
    align-items: center;
    background: var(--am-surface-2);
    border: 0;
    border-radius: 500px;
    color: var(--am-text);
    display: inline-flex;
    font-size: 14px;
    font-weight: 700;
    gap: 8px;
    height: 36px;
    padding: 0 16px;
    transition: filter 150ms ease-out, transform 150ms ease-out;
  }

  .pill:hover:not(:disabled) {
    filter: brightness(1.06);
    transform: scale(1.02);
  }

  .pill.primary {
    background: var(--am-accent);
    color: var(--am-on-accent);
  }

  .pill.ghost {
    background: transparent;
    border: 1px solid var(--am-border);
  }

  .pill.danger {
    color: var(--am-danger);
  }

  .menu {
    background: var(--am-elevated);
    border-radius: 6px;
    box-shadow: var(--am-shadow);
    display: flex;
    flex-direction: column;
    max-height: 60vh;
    min-width: 220px;
    overflow: auto;
    padding: 4px;
    position: fixed;
    z-index: 20;
  }

  .menu-item {
    background: transparent;
    border: 0;
    border-radius: 3px;
    color: var(--am-text);
    display: flex;
    font-size: 14px;
    gap: 12px;
    justify-content: space-between;
    padding: 10px 12px;
    text-align: left;
    width: 100%;
  }

  .menu-item:hover,
  .menu-item:focus-visible {
    background: rgb(255 255 255 / 10%);
    outline: none;
  }

  &[data-theme="light"] .menu-item:hover,
  &[data-theme="light"] .menu-item:focus-visible {
    background: rgb(0 0 0 / 6%);
  }

  .menu-item.danger {
    color: var(--am-danger);
  }

  .menu hr {
    border: 0;
    border-top: 1px solid var(--am-border);
    margin: 4px 0;
  }

  .scrim {
    align-items: center;
    background: var(--am-scrim);
    display: flex;
    inset: 0;
    justify-content: center;
    padding: 24px;
    position: absolute;
    z-index: 10;
  }

  .sheet {
    background: var(--am-elevated);
    border-radius: 8px;
    box-shadow: var(--am-shadow);
    display: flex;
    flex-direction: column;
    max-height: 100%;
    overflow: hidden;
    width: 600px;
  }

  .sheet-head {
    align-items: center;
    border-bottom: 1px solid var(--am-border);
    display: flex;
    justify-content: space-between;
    padding: 16px 20px;
  }

  .sheet-head h2 {
    font-size: 20px;
    font-weight: 700;
    margin: 0;
  }

  .sheet-body {
    display: flex;
    flex-direction: column;
    gap: 16px;
    overflow: auto;
    padding: 20px;
  }

  .sheet-foot {
    border-top: 1px solid var(--am-border);
    display: flex;
    gap: 12px;
    justify-content: flex-end;
    padding: 16px 20px;
  }

  .field {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .field label {
    color: var(--am-muted);
    font-size: 13px;
    font-weight: 600;
  }

  .field-input {
    background: var(--am-surface-2);
    border: 1px solid transparent;
    border-radius: 4px;
    color: var(--am-text);
    padding: 10px 12px;
  }

  .field-input:focus {
    border-color: var(--am-text);
    outline: none;
  }

  .sheet .field-input,
  .open-ways .field-input {
    border-color: var(--am-border);
    border-radius: 500px;
    padding: 9px 14px;
  }

  .sheet .field-input:focus,
  .open-ways .field-input:focus {
    border-color: var(--am-accent);
  }

  .toast {
    align-items: center;
    background: var(--am-accent);
    border-radius: 8px;
    bottom: ${BAR_HEIGHT + 24}px;
    box-shadow: var(--am-shadow);
    color: var(--am-on-accent);
    display: flex;
    font-weight: 600;
    gap: 16px;
    left: 50%;
    padding: 12px 20px;
    position: absolute;
    transform: translateX(-50%);
    z-index: 15;
  }

  .toast button {
    background: transparent;
    border: 0;
    color: inherit;
    font-weight: 800;
    text-decoration: underline;
  }

  .empty {
    align-items: center;
    display: flex;
    flex-direction: column;
    gap: 12px;
    margin: 64px auto;
    max-width: 420px;
    text-align: center;
  }

  .empty h2 {
    font-size: 24px;
    margin: 0;
  }

  .empty p {
    color: var(--am-muted);
    margin: 0;
  }

  .empty .buttons {
    display: flex;
    flex-wrap: wrap;
    gap: 12px;
    justify-content: center;
    margin-top: 8px;
  }

  .empty.start {
    box-sizing: border-box;
    justify-content: center;
    margin: 0 auto;
    max-width: 468px;
    min-height: 100%;
    padding: ${TOP_BAR_HEIGHT}px 24px 24px;
  }

  .skeleton {
    animation: am-shimmer 1.4s ease-in-out infinite;
    background: var(--am-surface-2);
    border-radius: 6px;
  }

  @keyframes am-shimmer {
    50% {
      opacity: 55%;
    }
  }

  .link-loading {
    animation: am-appear 0.2s ease-out 150ms both;
  }

  .link-loading .spinner {
    animation: am-spin 0.9s linear infinite;
    border: 4px solid var(--am-track);
    border-radius: 50%;
    border-top-color: var(--am-accent);
    height: 40px;
    width: 40px;
  }

  @keyframes am-spin {
    to {
      transform: rotate(360deg);
    }
  }

  @keyframes am-appear {
    from {
      opacity: 0%;
    }

    to {
      opacity: 100%;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .link-loading,
    .link-loading .spinner {
      animation: none;
    }
  }


  &.narrow .sidebar {
    display: none;
  }

  &.narrow .quick-picks {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  &.narrow .header,
  &.narrow .hero,
  &.narrow .section,
  &.narrow .tracks,
  &.narrow .actions {
    padding-left: 16px;
    padding-right: 16px;
  }

  &.narrow .hero {
    align-items: flex-start;
    flex-direction: column;
  }

  &.narrow .hero .cover {
    height: 160px;
    width: 160px;
  }

  &.narrow .now-playing {
    border-radius: 6px;
    gap: 10px;
    height: ${COMPACT_BAR_HEIGHT}px;
    margin: 0 0 -8px;
    padding: 0 8px;
  }

  &.narrow .now-playing .left {
    flex: 1;
    width: auto;
  }

  &.narrow .now-playing .left .cover {
    height: 40px;
    width: 40px;
  }

  &.narrow .now-playing .centre .seek,
  &.narrow .now-playing .controls > :not(.play-pause),
  &.narrow .now-playing .right > :not(.queue-button) {
    display: none;
  }

  &.narrow .now-playing .centre {
    flex: none;
  }

  &.narrow .now-playing .right {
    width: auto;
  }


  .history {
    display: flex;
    gap: 8px;
  }

  .card-open {
    background: transparent;
    border: 0;
    color: inherit;
    display: flex;
    flex-direction: column;
    gap: 12px;
    padding: 0;
    text-align: left;
    width: 100%;
  }

  .cover.placeholder {
    color: rgb(255 255 255 / 85%);
  }

  .menu-heading {
    color: var(--am-muted);
    font-size: 12px;
    font-weight: 700;
    letter-spacing: 0.06em;
    padding: 8px 12px 4px;
    text-transform: uppercase;
  }

  .menu-item .hint {
    color: var(--am-muted);
    font-size: 12px;
  }

  .track-head .duration {
    align-items: center;
    display: inline-flex;
    justify-content: flex-end;
  }

  .library-title.nav-item {
    padding: 0;
    width: auto;
  }


  .link-button {
    background: transparent;
    border: 0;
    color: inherit;
    display: block;
    font: inherit;
    max-width: 100%;
    overflow: hidden;
    padding: 0;
    text-align: left;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .link-button:hover {
    text-decoration: underline;
  }

  .strong {
    font-weight: 700;
  }

  .dim {
    color: var(--am-muted);
  }

  .quick-open {
    align-items: center;
    background: transparent;
    border: 0;
    color: inherit;
    display: flex;
    flex: 1;
    font: inherit;
    gap: 16px;
    height: 100%;
    min-width: 0;
    padding: 0;
    text-align: left;
  }

  .section.tight {
    padding-bottom: 0;
  }

  .page .hero.artist .cover {
    border-radius: 50%;
  }

  .hero .meta .link-button {
    display: inline;
  }

  .browse-tiles {
    display: grid;
    gap: 16px;
    grid-template-columns: repeat(var(--am-columns, 5), minmax(0, 1fr));
  }

  .browse-tile {
    aspect-ratio: 1.6;
    border: 0;
    border-radius: 8px;
    color: #fff;
    font-size: 20px;
    font-weight: 700;
    overflow: hidden;
    overflow-wrap: anywhere;
    padding: 16px;
    text-align: left;
    text-shadow: 0 1px 2px rgb(0 0 0 / 40%);
    transition: transform 150ms ease-out;
  }

  .browse-tile:hover {
    transform: scale(1.02);
  }

  .results-top {
    display: flex;
    flex-wrap: wrap;
    gap: 24px;
    padding-top: ${TOP_BAR_HEIGHT + 8}px;
  }

  .results-top > section {
    flex: 1 1 0;
    min-width: min(100%, 320px);
  }

  .results-top > section + section {
    flex-grow: 1.4;
    min-width: min(100%, 720px);
  }

  .results-top > section:only-child {
    flex-grow: 0;
  }

  .results-top .tracks {
    padding: 0;
  }

  .top-result {
    background: var(--am-surface);
    border-radius: 8px;
    display: flex;
    flex-direction: column;
    padding: 20px;
    position: relative;
    transition: background 150ms ease-out;
  }

  .top-result:hover {
    background: var(--am-surface-2);
  }

  .top-open {
    background: transparent;
    border: 0;
    color: inherit;
    display: flex;
    flex-direction: column;
    gap: 16px;
    padding: 0;
    text-align: left;
  }

  .result-title {
    display: block;
    font-size: 32px;
    font-weight: 700;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .result-sub {
    color: var(--am-muted);
    display: block;
    font-size: 14px;
  }

  .top-play {
    bottom: 20px;
    opacity: 0%;
    position: absolute;
    right: 20px;
    transform: translateY(8px);
    transition: opacity 150ms ease-out, transform 150ms ease-out;
  }

  .top-result:hover .top-play,
  .top-result:focus-within .top-play {
    opacity: 100%;
    transform: translateY(0);
  }

  .toolbar {
    align-items: center;
    display: flex;
    flex-wrap: wrap;
    gap: 12px;
    justify-content: space-between;
    padding: 0 24px 16px;
  }

  .toolbar-right {
    align-items: center;
    display: flex;
    gap: 8px;
  }

  .select {
    background: var(--am-surface-2);
    border: 0;
    border-radius: 4px;
    color: var(--am-text);
    font: inherit;
    font-size: 13px;
    padding: 6px 10px;
  }

  .page-list {
    display: flex;
    flex-direction: column;
    padding: 0 16px 32px;
  }

  .queue-head {
    font-size: 16px;
    font-weight: 700;
    margin: 0;
    padding: 16px 24px 0;
  }

  .section-head.queue-head {
    margin: 0;
  }

  .np-view {
    align-items: center;
    background: linear-gradient(
      180deg,
      var(--am-page-colour, #3a3a3a) 0%,
      var(--am-bg) 70%
    );
    display: flex;
    flex-direction: column;
    gap: 20px;
    min-height: 100%;
    padding: ${TOP_BAR_HEIGHT + 8}px 24px 32px;
  }

  .np-view-bar {
    align-items: center;
    display: flex;
    justify-content: space-between;
    width: 100%;
  }

  .page .np-view .np-view-cover .cover {
    border-radius: 8px;
    box-shadow: 0 16px 48px rgb(0 0 0 / 60%);
    height: min(480px, 45vh);
    width: min(480px, 45vh);
  }

  .np-view-words {
    align-items: center;
    display: flex;
    flex-direction: column;
    gap: 4px;
    max-width: 100%;
  }

  .np-view-title {
    font-size: 32px;
    font-weight: 700;
    text-align: center;
    white-space: normal;
  }

  .np-view-artist {
    color: var(--am-muted);
    font-size: 16px;
  }

  .np-view-problem {
    align-items: center;
    display: flex;
    flex-direction: column;
    gap: 12px;
    max-width: 640px;
    text-align: center;
  }

  .np-view-problem p {
    color: var(--am-danger);
    margin: 0;
  }

  .np-view-controls {
    align-items: center;
    display: flex;
    gap: 24px;
  }

  .np-view-play {
    height: 56px;
    width: 56px;
  }

  .np-view-seek {
    max-width: 640px;
  }

  .up-next {
    display: flex;
    flex-direction: column;
    gap: 4px;
    max-width: 640px;
    width: 100%;
  }

  .up-next-row {
    align-items: center;
    background: transparent;
    border: 0;
    border-radius: 6px;
    color: var(--am-text);
    display: flex;
    gap: 12px;
    padding: 6px 8px;
    text-align: left;
  }

  .up-next-row:hover {
    background: rgb(255 255 255 / 10%);
  }

  .settings {
    max-width: 760px;
    padding: 0 24px 32px;
  }

  .settings h2 {
    font-size: 20px;
    font-weight: 700;
    margin: 24px 0 4px;
    scroll-margin-top: ${TOP_BAR_HEIGHT + 8}px;
  }

  .setting {
    align-items: center;
    border-bottom: 1px solid var(--am-border);
    display: flex;
    gap: 16px;
    justify-content: space-between;
    padding: 12px 0;
  }

  .setting .words {
    min-width: 0;
  }

  .setting .words .label {
    display: block;
    font-weight: 600;
  }

  .setting .words .help {
    color: var(--am-muted);
    font-size: 13px;
    margin: 2px 0 0;
  }

  .setting .slider {
    width: 160px;
  }

  .choices {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    justify-content: flex-end;
  }

  .folder-notice {
    color: var(--am-muted);
    font-size: 13px;
    margin: 0;
    padding: 8px 24px 0;
  }

  .own-notice {
    align-items: center;
    background: var(--am-surface-2);
    border-radius: 8px;
    display: flex;
    flex-wrap: wrap;
    gap: 12px 24px;
    justify-content: space-between;
    margin: 0 24px 24px;
    padding: 16px 20px;
  }

  .own-notice .words {
    display: flex;
    flex: 1 1 320px;
    flex-direction: column;
    gap: 4px;
  }

  .own-notice p {
    color: var(--am-muted);
    margin: 0;
  }

  .own-notice strong {
    font-size: 16px;
  }

  .own-notice .buttons {
    display: flex;
    flex-wrap: wrap;
    gap: 12px;
  }

  .skeleton-page {
    display: grid;
    gap: 16px;
    grid-template-columns: repeat(var(--am-columns, 5), minmax(0, 1fr));
    padding: ${TOP_BAR_HEIGHT + 16}px 24px;
  }

  .skeleton-page .skeleton {
    aspect-ratio: 0.8;
  }

  .hero.artist {
    overflow: hidden;
    position: relative;
  }

  .hero-banner {
    background-position: center;
    background-size: cover;
    filter: blur(28px) brightness(0.55);
    inset: -56px;
    position: absolute;
    z-index: 0;
  }

  .hero.artist > * {
    position: relative;
    z-index: 1;
  }

  .cover-row {
    align-items: center;
    display: flex;
    gap: 16px;
  }

  .cover-row .choices {
    justify-content: flex-start;
  }

  .fields {
    display: grid;
    gap: 12px;
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .field.wide {
    grid-column: 1 / -1;
  }

  .field-label {
    color: var(--am-muted);
    font-size: 13px;
    font-weight: 600;
  }

  .sheet-tabs {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    padding: 12px 20px 0;
  }

  .file-list {
    display: flex;
    flex-direction: column;
    gap: 8px;
    max-height: 40vh;
    overflow: auto;
  }

  .file-row {
    align-items: center;
    display: grid;
    gap: 12px;
    grid-template-columns: auto minmax(0, 1fr) auto;
  }

  .file-row.done {
    opacity: 70%;
  }

  .file-words {
    min-width: 0;
  }

  .file-name {
    display: block;
    font-weight: 600;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .file-sub {
    color: var(--am-muted);
    display: block;
    font-size: 13px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .file-upload {
    grid-column: 1 / -1;
  }

  .upload-state {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .upload-buttons {
    align-items: center;
    display: flex;
    flex-wrap: wrap;
    gap: 12px;
  }

  .sheet progress {
    accent-color: var(--am-accent);
    width: 100%;
  }

  .sheet code {
    font-size: 12px;
    overflow-wrap: anywhere;
  }

  .check {
    align-items: center;
    display: flex;
    gap: 8px;
  }

  .check .field-input {
    flex: 1;
  }

  .open-ways {
    display: flex;
    flex: 1 1 100%;
    flex-direction: column;
    gap: 12px;
  }

  .empty .open-ways {
    align-items: center;
  }

  .open-ways .buttons {
    margin-top: 0;
  }

  .open-ways .check {
    width: 100%;
  }

  .open-ways .check .field-input {
    min-width: 0;
  }

  .open-ways p {
    margin: 0;
  }

  &.narrow .browse-tiles {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

`;

export default StyledAutoMusic;
