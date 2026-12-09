import { memo, useEffect, useRef } from "react";
import {
  BackIcon,
  CloseIcon,
  ForwardIcon,
  GearIcon,
  MoonIcon,
  SearchIcon,
  SunIcon,
} from "apps/automusic/icons";
import { type Theme } from "apps/automusic/theme";


export const SEARCH_PLACEHOLDER = "What do you want to play?";

type TopBarProps = {
  back: () => void;
  canGoBack: boolean;
  canGoForward: boolean;
  focusSearch: number;
  forward: () => void;
  onSearch: (text: string) => void;
  onSettings: () => void;
  onTheme: () => void;
  searchText: string;
  settingsOpen: boolean;
  solid: boolean;
  theme: Theme;
};

const TopBar: FC<TopBarProps> = ({
  back,
  canGoBack,
  canGoForward,
  focusSearch,
  forward,
  onSearch,
  onSettings,
  onTheme,
  searchText,
  settingsOpen,
  solid,
  theme,
}) => {
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (focusSearch > 0) inputRef.current?.focus();
  }, [focusSearch]);

  return (
    <header className={`top-bar${solid ? " solid" : ""}`}>
      <div className="history">
        <button
          aria-label="Back"
          className="round-button"
          disabled={!canGoBack}
          onClick={back}
          type="button"
        >
          <BackIcon />
        </button>
        <button
          aria-label="Forward"
          className="round-button"
          disabled={!canGoForward}
          onClick={forward}
          type="button"
        >
          <ForwardIcon />
        </button>
      </div>
      <label className="search-field">
        <SearchIcon size={20} />
        <span className="visually-hidden">Search</span>
        <input
          ref={inputRef}
          onChange={(event) => onSearch(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Escape" && searchText) {
              event.stopPropagation();
              onSearch("");
            }
          }}
          placeholder={SEARCH_PLACEHOLDER}
          type="search"
          value={searchText}
        />
        {searchText && (
          <button
            aria-label="Clear the search"
            className="icon-button"
            onClick={() => onSearch("")}
            type="button"
          >
            <CloseIcon />
          </button>
        )}
      </label>
      <div className="right">
        <button
          aria-label="Settings"
          aria-pressed={settingsOpen}
          className="round-button muted"
          onClick={onSettings}
          title="Settings"
          type="button"
        >
          <GearIcon />
        </button>
        <button
          aria-label={theme === "dark" ? "Light theme" : "Dark theme"}
          className="round-button muted"
          onClick={onTheme}
          title={theme === "dark" ? "Light theme" : "Dark theme"}
          type="button"
        >
          {theme === "dark" ? <SunIcon /> : <MoonIcon />}
        </button>
      </div>
    </header>
  );
};

export default memo(TopBar);
