import styled, { createGlobalStyle } from "styled-components";
import { SYSTEM_FONT, THEME_TOKENS } from "apps/dbviewer/theme";


export const COMPACT_WIDTH = 900;
export const NARROW_WIDTH = 640;
export const RESULTS_WIDTH = 652;
export const BOX_WIDTH = 584;
export const BAR_HEIGHT = 64;
export const TREE_WIDTH = 240;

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
    background: #fff;
    color: #202124;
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

const StyledDBViewer = styled.div`
  ${tokens("light")}

  &[data-theme="dark"] {
    ${tokens("dark")}
  }

  background: var(--dv-page);
  color: var(--dv-text);
  display: flex;
  flex-direction: column;
  font-size: 14px;
  height: 100%;
  overflow: hidden;
  position: relative;

  a {
    color: var(--dv-link);
  }

  button {
    cursor: pointer;
  }

  button:disabled {
    cursor: default;
    opacity: 55%;
  }

  :focus-visible {
    outline: 2px solid var(--dv-focus);
    outline-offset: 2px;
  }

  .visually-hidden {
    clip-path: inset(50%);
    height: 1px;
    overflow: hidden;
    position: absolute;
    white-space: nowrap;
    width: 1px;
  }

  @media (prefers-reduced-motion: reduce) {
    * {
      transition: none !important;
    }
  }


  .wordmark {
    background: transparent;
    border: 0;
    color: var(--dv-text);
    font-weight: 700;
    letter-spacing: -0.02em;
    line-height: 1;
    padding: 0;
    text-decoration: none;
    white-space: nowrap;
  }

  .wordmark-db {
    color: var(--dv-accent);
  }

  .wordmark.large {
    font-size: 92px;
    letter-spacing: -0.04em;
  }

  .wordmark.small {
    font-size: 22px;
  }


  .start {
    align-items: center;
    display: flex;
    flex: 1;
    flex-direction: column;
    min-height: 0;
    overflow: auto;
    padding: 0 24px;
  }

  .start-top {
    display: flex;
    justify-content: flex-end;
    padding: 12px 4px;
    width: 100%;
  }

  .start-main {
    align-items: center;
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: 28px;
    justify-content: center;
    max-width: ${BOX_WIDTH}px;
    padding-bottom: 48px;
    width: 100%;
  }

  .start-form,
  .start-more {
    display: flex;
    flex-direction: column;
    gap: 14px;
    width: 100%;
  }

  .box {
    align-items: center;
    background: var(--dv-page);
    border: 1px solid var(--dv-border);
    border-radius: 24px;
    display: flex;
    gap: 10px;
    height: 48px;
    padding: 0 6px 0 18px;
    transition: box-shadow 150ms ease-out;
  }

  .box:hover,
  .box:focus-within {
    box-shadow: var(--dv-shadow);
  }

  .box-input {
    background: transparent;
    border: 0;
    color: var(--dv-text);
    flex: 1;
    font-size: 16px;
    min-width: 0;
    outline: 0;
  }

  .box-input::placeholder {
    color: var(--dv-muted);
  }

  .box-button {
    background: var(--dv-accent);
    border: 0;
    border-radius: 18px;
    color: var(--dv-on-accent);
    font-weight: 600;
    height: 36px;
    padding: 0 18px;
  }

  .kinds {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    justify-content: center;
  }

  .kind-chip {
    align-items: center;
    background: var(--dv-surface);
    border: 1px solid var(--dv-border);
    border-radius: 14px;
    color: var(--dv-text);
    display: inline-flex;
    font-size: 13px;
    height: 28px;
    padding: 0 12px;
  }

  .hint {
    color: var(--dv-muted);
    font-size: 13px;
    line-height: 1.6;
    margin: 0;
    text-align: center;
  }

  .hint strong {
    color: var(--dv-text);
    font-weight: 500;
  }

  .start-links {
    display: flex;
    flex-wrap: wrap;
    font-size: 13px;
    gap: 10px;
    justify-content: center;
    margin: 0;
  }

  .link-button {
    background: transparent;
    border: 0;
    color: var(--dv-accent);
    padding: 0;
    text-decoration: none;
  }

  .link-button:hover {
    text-decoration: underline;
  }

  .start-sample {
    align-items: center;
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .recent {
    width: 100%;
  }

  .recent-title {
    color: var(--dv-muted);
    font-size: 12px;
    font-weight: 600;
    letter-spacing: 0.05em;
    margin: 0 0 10px;
    text-transform: uppercase;
  }

  .recent-list {
    display: flex;
    flex-direction: column;
    gap: 6px;
    list-style: none;
    margin: 0;
    padding: 0;
  }

  .recent-card {
    align-items: center;
    background: transparent;
    border: 1px solid var(--dv-border);
    border-radius: 8px;
    color: var(--dv-text);
    display: flex;
    gap: 12px;
    justify-content: space-between;
    min-width: 0;
    padding: 10px 14px;
    text-align: left;
    transition: background 150ms ease-out;
    width: 100%;
  }

  .recent-card:hover {
    background: var(--dv-surface);
  }

  .recent-name {
    align-items: center;
    display: flex;
    font-weight: 600;
    gap: 8px;
    min-width: 0;
  }

  .recent-name span {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .recent-sub {
    color: var(--dv-muted);
    flex-shrink: 0;
    font-size: 12px;
    text-align: right;
  }

  .start-foot {
    border-top: 1px solid var(--dv-surface-2);
    color: var(--dv-muted);
    display: flex;
    font-size: 12px;
    gap: 16px;
    justify-content: space-between;
    padding: 12px 4px;
    width: 100%;
  }


  .pill {
    align-items: center;
    background: var(--dv-page);
    border: 1px solid var(--dv-border);
    border-radius: 4px;
    color: var(--dv-text);
    display: inline-flex;
    font-size: 13px;
    gap: 6px;
    height: 34px;
    padding: 0 14px;
    transition: background 150ms ease-out;
  }

  .pill:hover:not(:disabled) {
    background: var(--dv-surface);
  }

  .pill.primary {
    background: var(--dv-accent);
    border-color: var(--dv-accent);
    color: var(--dv-on-accent);
    font-weight: 600;
  }

  .pill.primary:hover:not(:disabled) {
    background: var(--dv-accent);
    filter: brightness(0.95);
  }

  .pill.accent {
    color: var(--dv-accent);
    font-weight: 600;
  }

  .pill.danger {
    color: var(--dv-danger);
  }

  .icon-button {
    align-items: center;
    background: transparent;
    border: 0;
    border-radius: 18px;
    color: var(--dv-muted);
    display: inline-flex;
    height: 36px;
    justify-content: center;
    transition: background 150ms ease-out, color 150ms ease-out;
    width: 36px;
  }

  .icon-button:hover:not(:disabled) {
    background: var(--dv-surface-2);
    color: var(--dv-text);
  }

  .icon-button[aria-pressed="true"] {
    color: var(--dv-accent);
  }


  .empty {
    align-items: center;
    display: flex;
    flex-direction: column;
    gap: 12px;
    margin: 64px auto;
    max-width: 480px;
    padding: 0 24px;
    text-align: center;
  }

  .empty h2 {
    font-size: 22px;
    font-weight: 500;
    margin: 0;
  }

  .empty p {
    color: var(--dv-muted);
    margin: 0;
  }

  .empty .buttons {
    display: flex;
    flex-wrap: wrap;
    gap: 12px;
    justify-content: center;
    margin-top: 8px;
  }

  .toast {
    align-items: center;
    background: var(--dv-text);
    border-radius: 8px;
    bottom: 24px;
    box-shadow: var(--dv-shadow);
    color: var(--dv-page);
    display: flex;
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
    color: var(--dv-accent-ink);
    font-weight: 700;
    text-decoration: underline;
  }

  &[data-theme="light"] .toast button {
    color: #8ab4f8;
  }


  .menu {
    background: var(--dv-page);
    border: 1px solid var(--dv-border);
    border-radius: 6px;
    box-shadow: var(--dv-shadow);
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
    color: var(--dv-text);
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
    background: var(--dv-surface-2);
    outline: none;
  }

  .menu-item.danger {
    color: var(--dv-danger);
  }

  .menu-item .hint {
    color: var(--dv-muted);
    font-size: 12px;
  }

  .menu-heading {
    color: var(--dv-muted);
    font-size: 12px;
    font-weight: 700;
    letter-spacing: 0.06em;
    padding: 8px 12px 4px;
    text-transform: uppercase;
  }

  .menu hr {
    border: 0;
    border-top: 1px solid var(--dv-border);
    margin: 4px 0;
  }

  .scrim {
    align-items: center;
    background: rgb(32 33 36 / 50%);
    display: flex;
    inset: 0;
    justify-content: center;
    padding: 24px;
    position: absolute;
    z-index: 10;
  }

  .sheet {
    background: var(--dv-page);
    border-radius: 8px;
    box-shadow: var(--dv-shadow);
    display: flex;
    flex-direction: column;
    max-height: 100%;
    overflow: hidden;
    width: 640px;
  }

  .sheet:focus {
    outline: none;
  }

  .sheet-head {
    align-items: center;
    border-bottom: 1px solid var(--dv-border);
    display: flex;
    justify-content: space-between;
    padding: 16px 20px;
  }

  .sheet-head h2 {
    font-size: 20px;
    font-weight: 500;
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
    border-top: 1px solid var(--dv-border);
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

  .field-label {
    color: var(--dv-muted);
    font-size: 13px;
    font-weight: 600;
  }

  .field-input {
    background: var(--dv-page);
    border: 1px solid var(--dv-border);
    border-radius: 4px;
    color: var(--dv-text);
    padding: 9px 12px;
  }

  .field-input:focus {
    border-color: var(--dv-accent);
    outline: none;
  }

  .alert {
    color: var(--dv-danger);
    font-size: 13px;
    margin: 0;
    text-align: center;
  }

  .dim {
    color: var(--dv-muted);
  }


  .progress {
    align-items: center;
    display: flex;
    flex-direction: column;
    gap: 10px;
    width: 100%;
  }

  .progress progress {
    accent-color: var(--dv-accent);
    height: 6px;
    width: 100%;
  }

  .progress-row {
    align-items: center;
    display: flex;
    gap: 12px;
    justify-content: center;
    width: 100%;
  }


  .bar {
    align-items: center;
    border-bottom: 1px solid var(--dv-border);
    display: flex;
    flex-shrink: 0;
    gap: 16px;
    height: ${BAR_HEIGHT}px;
    padding: 0 20px;
  }

  .bar .box {
    flex: 1;
    height: 44px;
    max-width: 692px;
  }

  .history-buttons {
    display: flex;
    flex-shrink: 0;
    gap: 2px;
  }

  .bar-actions {
    align-items: center;
    display: flex;
    gap: 8px;
    margin-left: auto;
  }

  .box-clear {
    align-items: center;
    background: transparent;
    border: 0;
    border-radius: 14px;
    color: var(--dv-muted);
    display: inline-flex;
    height: 28px;
    justify-content: center;
    width: 28px;
  }

  .box-clear:hover {
    background: var(--dv-surface-2);
    color: var(--dv-text);
  }


  .chips {
    align-items: center;
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    padding: 12px 20px 0;
  }

  .chip {
    align-items: center;
    background: var(--dv-surface);
    border: 1px solid var(--dv-border);
    border-radius: 16px;
    color: var(--dv-text);
    display: inline-flex;
    font-size: 13px;
    gap: 2px;
    height: 32px;
    max-width: 280px;
    padding: 0 4px 0 10px;
  }

  .chip.off {
    background: transparent;
    border-style: dashed;
    color: var(--dv-muted);
  }

  .chip.failed {
    border-color: var(--dv-danger);
    color: var(--dv-danger);
  }

  .chip.add {
    background: transparent;
    border-style: dashed;
    color: var(--dv-accent);
    gap: 6px;
    padding-right: 12px;
  }

  .chip-toggle {
    align-items: center;
    background: transparent;
    border: 0;
    color: inherit;
    display: inline-flex;
    gap: 6px;
    min-width: 0;
    padding: 0;
  }

  .chip-name {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .chip-state {
    color: var(--dv-muted);
    font-size: 12px;
    font-variant-numeric: tabular-nums;
  }

  .chip-more {
    align-items: center;
    background: transparent;
    border: 0;
    border-radius: 12px;
    color: var(--dv-muted);
    display: inline-flex;
    height: 24px;
    justify-content: center;
    width: 24px;
  }

  .chip-more:hover {
    background: var(--dv-surface-2);
    color: var(--dv-text);
  }

  .filter-row {
    align-items: center;
    color: var(--dv-muted);
    display: flex;
    font-size: 13px;
    gap: 8px;
    padding: 10px 20px 0;
  }

  .select {
    background: var(--dv-page);
    border: 1px solid var(--dv-border);
    border-radius: 4px;
    color: var(--dv-text);
    font-size: 13px;
    max-width: 260px;
    padding: 5px 8px;
  }


  .search {
    display: flex;
    flex: 1;
    flex-direction: column;
    min-height: 0;
  }

  .search-body {
    flex: 1;
    overflow: auto;
    padding: 8px 20px 32px;
  }

  .results {
    max-width: ${RESULTS_WIDTH}px;
  }

  .count {
    color: var(--dv-muted);
    font-size: 13px;
    margin: 8px 0 18px;
  }

  .result {
    margin: 0 0 26px;
  }

  .crumbs {
    color: var(--dv-crumb);
    font-size: 12px;
    margin: 0 0 2px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .result-title {
    background: transparent;
    border: 0;
    color: var(--dv-link);
    font-size: 20px;
    line-height: 1.3;
    padding: 0;
    text-align: left;
  }

  .result-title:hover {
    text-decoration: underline;
  }

  .snippet {
    font-size: 14px;
    line-height: 1.58;
    margin: 4px 0 0;
    overflow-wrap: anywhere;
  }

  .snippet b {
    font-weight: 700;
  }

  .result-cols {
    color: var(--dv-muted);
    font-size: 12px;
    margin: 4px 0 0;
  }

  .hints {
    color: var(--dv-muted);
    font-size: 13px;
    line-height: 1.7;
    margin: 8px 0 0;
    padding-left: 18px;
    text-align: left;
  }

  .pager {
    align-items: center;
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
    margin-top: 24px;
  }

  .page-button {
    background: transparent;
    border: 0;
    border-radius: 4px;
    color: var(--dv-accent);
    padding: 6px 8px;
  }

  .page-button[aria-current="page"] {
    color: var(--dv-text);
    font-weight: 700;
  }

  .page-button:hover:not(:disabled) {
    background: var(--dv-surface);
  }


  .overview {
    display: grid;
    gap: 16px;
    grid-template-columns: repeat(auto-fill, minmax(280px, 1fr));
    max-width: 980px;
    padding-top: 8px;
  }

  .source-card {
    border: 1px solid var(--dv-border);
    border-radius: 8px;
    display: flex;
    flex-direction: column;
    gap: 6px;
    min-width: 0;
    padding: 14px 16px;
  }

  .source-card h3 {
    align-items: center;
    display: flex;
    font-size: 16px;
    font-weight: 600;
    gap: 8px;
    margin: 0;
    min-width: 0;
  }

  .source-card h3 span {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .source-card p {
    color: var(--dv-muted);
    font-size: 13px;
    margin: 0;
  }

  .source-card .alert {
    text-align: left;
  }

  .card-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    margin-top: 6px;
  }

  .badge {
    background: var(--dv-modified-bg);
    border-radius: 4px;
    color: var(--dv-modified-ink);
    font-size: 12px;
    font-weight: 600;
    padding: 2px 6px;
  }


  .sheet-tabs {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    padding: 12px 20px 0;
  }

  .tab {
    background: transparent;
    border: 1px solid var(--dv-border);
    border-radius: 16px;
    color: var(--dv-text);
    font-size: 13px;
    height: 32px;
    padding: 0 14px;
  }

  .tab[aria-selected="true"] {
    background: var(--dv-accent-soft);
    border-color: var(--dv-accent);
    color: var(--dv-accent-ink);
    font-weight: 600;
  }

  .check {
    display: flex;
    gap: 8px;
  }

  .check .field-input {
    flex: 1;
    min-width: 0;
  }


  .raw {
    display: flex;
    flex: 1;
    flex-direction: column;
    min-height: 0;
  }

  .raw-head {
    align-items: center;
    border-bottom: 1px solid var(--dv-border);
    display: flex;
    gap: 16px;
    padding: 10px 20px;
  }

  .raw-head .dim {
    font-size: 14px;
  }

  .raw-body {
    display: flex;
    flex: 1;
    min-height: 0;
  }

  .tree {
    background: var(--dv-surface);
    border-right: 1px solid var(--dv-border);
    display: flex;
    flex: 0 0 ${TREE_WIDTH}px;
    flex-direction: column;
    font-size: 13px;
    gap: 2px;
    overflow: auto;
    padding: 12px 8px;
  }

  .tree-source {
    align-items: center;
    display: flex;
    font-weight: 600;
    gap: 8px;
    margin: 12px 8px 6px;
    min-width: 0;
  }

  .tree-group:first-child .tree-source {
    margin-top: 4px;
  }

  .tree .tree-source span {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .tree-item {
    background: transparent;
    border: 0;
    border-radius: 4px;
    color: var(--dv-text);
    display: flex;
    font-size: 13px;
    gap: 8px;
    justify-content: space-between;
    padding: 7px 10px 7px 32px;
    text-align: left;
    width: 100%;
  }

  .tree-item:hover {
    background: var(--dv-surface-2);
  }

  .tree-item[aria-current="true"] {
    background: var(--dv-accent-soft);
    color: var(--dv-accent-ink);
    font-weight: 600;
  }

  .tree-item .dim {
    font-weight: 400;
  }

  .tree-add {
    background: transparent;
    border: 1px dashed var(--dv-muted);
    border-radius: 4px;
    color: var(--dv-muted);
    flex-shrink: 0;
    font-size: 13px;
    height: 34px;
    margin-top: auto;
  }

  .tree-select {
    margin: 10px 16px 0;
    max-width: none;
  }

  .pane {
    display: flex;
    flex: 1;
    flex-direction: column;
    min-width: 0;
  }

  .toolbar {
    align-items: center;
    border-bottom: 1px solid var(--dv-border);
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    padding: 10px 16px;
  }

  .toolbar h1 {
    font-size: 16px;
    font-weight: 600;
    margin: 0 8px 0 0;
  }

  .toolbar h1 .dim {
    font-size: 13px;
    font-weight: 400;
  }

  .spacer {
    flex: 1;
  }

  .divider {
    background: var(--dv-border);
    height: 24px;
    margin: 0 4px;
    width: 1px;
  }

  .raw .toolbar .pill {
    height: 32px;
    padding: 0 12px;
  }

  .raw .toolbar .pill[aria-pressed="true"] {
    background: var(--dv-accent-soft);
    border-color: var(--dv-accent);
    color: var(--dv-accent-ink);
    font-weight: 600;
  }

  .filter {
    align-items: center;
    color: var(--dv-muted);
    display: inline-flex;
    font-size: 13px;
    gap: 6px;
  }

  .filter input {
    background: var(--dv-page);
    border: 1px solid var(--dv-border);
    border-radius: 4px;
    color: var(--dv-text);
    font-size: 13px;
    height: 32px;
    padding: 0 10px;
    width: 220px;
  }

  .grid-wrap {
    flex: 1;
    overflow: auto;
    padding: 0 16px;
  }

  .grid {
    border-collapse: collapse;
    font-size: 13px;
    width: 100%;
  }

  .grid th {
    background: var(--dv-page);
    border-bottom: 2px solid var(--dv-border);
    font-weight: 600;
    padding: 0;
    position: sticky;
    text-align: left;
    top: 0;
    white-space: nowrap;
    z-index: 1;
  }

  .raw .grid th button {
    align-items: center;
    background: transparent;
    border: 0;
    color: inherit;
    display: flex;
    font-weight: 600;
    gap: 4px;
    padding: 10px 8px;
    width: 100%;
  }

  .raw .grid th.num button {
    justify-content: flex-end;
  }

  .type-badge {
    border: 1px solid var(--dv-border);
    border-radius: 3px;
    color: var(--dv-muted);
    font-size: 10px;
    font-weight: 600;
    margin-left: 4px;
    padding: 0 4px;
  }

  .grid td {
    border-bottom: 1px solid var(--dv-surface-2);
    max-width: 280px;
    overflow: hidden;
    padding: 9px 8px;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .grid td.num {
    font-variant-numeric: tabular-nums;
    text-align: right;
  }

  .grid td.null {
    color: var(--dv-muted);
    font-style: italic;
  }

  .grid td.blob {
    color: var(--dv-muted);
  }

  .grid td.editing {
    overflow: visible;
    white-space: normal;
  }

  .grid tbody tr:nth-child(even) {
    background: var(--dv-surface);
  }

  .grid tbody tr.selected {
    background: var(--dv-accent-soft);
  }

  .grid tbody tr.highlight {
    background: var(--dv-accent-soft);
    outline: 2px solid var(--dv-accent);
    outline-offset: -2px;
  }

  .cell-editor {
    align-items: center;
    display: flex;
    gap: 4px;
  }

  .cell-editor input {
    background: var(--dv-page);
    border: 2px solid var(--dv-accent);
    border-radius: 3px;
    color: var(--dv-text);
    font-size: 13px;
    min-width: 80px;
    padding: 4px 6px;
    width: 100%;
  }

  .raw .grid td .cell-editor button {
    background: var(--dv-page);
    border: 1px solid var(--dv-border);
    border-radius: 3px;
    color: var(--dv-muted);
    font-size: 11px;
    height: 26px;
    padding: 0 8px;
    white-space: nowrap;
  }

  .grid-foot {
    align-items: center;
    border-top: 1px solid var(--dv-surface-2);
    color: var(--dv-muted);
    display: flex;
    font-size: 13px;
    gap: 12px;
    padding: 8px 16px;
  }

  .console {
    background: var(--dv-surface);
    border-top: 1px solid var(--dv-border);
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 10px 16px;
  }

  .console label {
    color: var(--dv-muted);
    font-size: 12px;
    font-weight: 600;
    letter-spacing: 0.05em;
    text-transform: uppercase;
  }

  .console textarea {
    background: var(--dv-page);
    border: 1px solid var(--dv-border);
    border-radius: 4px;
    color: var(--dv-text);
    font-family: ui-monospace, Menlo, Consolas, monospace;
    font-size: 13px;
    padding: 8px 10px;
    resize: vertical;
    width: 100%;
  }

  .console-row {
    align-items: center;
    display: flex;
    flex-wrap: wrap;
    gap: 12px;
  }

  .console-out {
    max-height: 240px;
    overflow: auto;
  }

  .schema {
    border-top: 1px solid var(--dv-border);
    display: flex;
    flex-direction: column;
    gap: 12px;
    max-height: 40%;
    overflow: auto;
    padding: 12px 16px;
  }

  .schema-entry h4 {
    font-size: 13px;
    margin: 0 0 4px;
  }

  .schema pre {
    background: var(--dv-surface);
    border-radius: 4px;
    font-size: 12px;
    margin: 0 0 6px;
    overflow: auto;
    padding: 8px 10px;
    white-space: pre-wrap;
  }

  .status {
    align-items: center;
    border-top: 1px solid var(--dv-border);
    color: var(--dv-muted);
    display: flex;
    flex-wrap: wrap;
    font-size: 12px;
    gap: 16px;
    padding: 6px 16px;
  }

  .status .alert {
    font-size: 12px;
    text-align: left;
  }

  &.compact .tree {
    display: none;
  }


  .settings {
    display: flex;
    flex: 1;
    flex-direction: column;
    min-height: 0;
  }

  .settings-title {
    font-size: 20px;
    font-weight: 600;
    margin: 0;
  }

  .settings-body {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: 28px;
    max-width: 760px;
    overflow: auto;
    padding: 20px 24px 40px;
  }

  .settings-section {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }

  .settings-section h2 {
    border-bottom: 1px solid var(--dv-border);
    font-size: 15px;
    font-weight: 600;
    margin: 0;
    padding-bottom: 6px;
  }

  .settings-section p {
    margin: 0;
  }

  .setting-row {
    align-items: center;
    display: flex;
    gap: 12px;
    justify-content: space-between;
  }

  .setting-value {
    overflow-wrap: anywhere;
  }

  .source-list {
    display: flex;
    flex-direction: column;
    gap: 10px;
    list-style: none;
    margin: 0;
    padding: 0;
  }

  .source-row {
    align-items: center;
    border: 1px solid var(--dv-border);
    border-radius: 8px;
    display: flex;
    flex-wrap: wrap;
    gap: 10px;
    justify-content: space-between;
    padding: 10px 14px;
  }

  .source-words {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
  }

  .settings .source-words .dim {
    font-size: 12px;
    overflow-wrap: anywhere;
  }

  .radio-row {
    display: flex;
    flex-wrap: wrap;
    gap: 16px;
  }

  .radio {
    align-items: center;
    display: inline-flex;
    gap: 6px;
  }

  .details {
    display: grid;
    gap: 8px 16px;
    grid-template-columns: max-content minmax(0, 1fr);
    margin: 0;
  }

  .details dt {
    color: var(--dv-muted);
    font-size: 13px;
  }

  .details dd {
    margin: 0;
    min-width: 0;
    overflow-wrap: anywhere;
  }

  .address-row {
    align-items: center;
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }

  .address-row code {
    font-size: 12px;
    overflow-wrap: anywhere;
  }

  .versions {
    display: flex;
    flex-direction: column;
    gap: 6px;
    list-style: none;
    margin: 0;
    padding: 0;
  }


  &.narrow .recent-card {
    align-items: flex-start;
    flex-direction: column;
    gap: 4px;
  }

  &.narrow .wordmark.large {
    font-size: 64px;
  }

  &.narrow .bar {
    flex-wrap: wrap;
    gap: 10px;
    height: auto;
    padding: 10px 16px;
  }

  &.narrow .bar .box {
    flex-basis: 100%;
    max-width: none;
    order: 3;
  }

  &.narrow .results {
    max-width: none;
  }

  &.narrow .sheet {
    width: 100%;
  }
`;

export default StyledDBViewer;
