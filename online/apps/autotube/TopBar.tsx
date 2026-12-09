import { memo, useRef } from "react";
import { type SortOrder } from "apps/autotube/catalog";
import {
  AutoTubeMark,
  BackIcon,
  CloseIcon,
  ForwardIcon,
  MenuIcon,
  MoonIcon,
  SearchIcon,
  SortIcon,
  SunIcon,
} from "apps/autotube/icons";
import { AUTOTUBE_SORTS, type AutoTubeTheme } from "apps/autotube/settings";
import { useTheme } from "apps/autotube/theme";


export const LONG_PRESS_MS = 600;

export const SORT_LABELS: Readonly<Record<SortOrder, string>> = {
  latest: "Latest",
  longest: "Longest",
  oldest: "Oldest",
  shortest: "Shortest",
  title: "Title A–Z",
};

type TopBarProps = {
  canGoBack: boolean;
  canGoForward: boolean;
  onBack: () => void;
  onForward: () => void;
  onHome: () => void;
  onSearch: (text: string) => void;
  onSearching: (searching: boolean) => void;
  onSort: (sort: SortOrder) => void;
  onTheme: (theme: AutoTubeTheme) => void;
  onToggleRail: () => void;
  railShown: boolean;
  search: string;
  searchRef: React.RefObject<HTMLInputElement | null>;
  sort: SortOrder;
};

const TopBar: FC<TopBarProps> = ({
  canGoBack,
  canGoForward,
  onBack,
  onForward,
  onHome,
  onSearch,
  onSearching,
  onSort,
  onTheme,
  onToggleRail,
  railShown,
  search,
  searchRef,
  sort,
}) => {
  const { theme } = useTheme();
  const pressRef = useRef<{ long: boolean; timer?: number }>({ long: false });
  const endPress = (): void => window.clearTimeout(pressRef.current.timer);

  return (
    <div className="top-bar">
      <button
        aria-expanded={railShown}
        aria-label={railShown ? "Hide the menu" : "Show the menu"}
        className="icon-button menu"
        onClick={onToggleRail}
        title={railShown ? "Hide the menu" : "Show the menu"}
        type="button"
      >
        <MenuIcon />
      </button>
      <button
        aria-label="Back"
        className="icon-button"
        disabled={!canGoBack}
        onClick={onBack}
        title="Back"
        type="button"
      >
        <BackIcon />
      </button>
      <button
        aria-label="Forward"
        className="icon-button"
        disabled={!canGoForward}
        onClick={onForward}
        title="Forward"
        type="button"
      >
        <ForwardIcon />
      </button>
      <button
        aria-label="AutoTube home"
        className="wordmark"
        onClick={onHome}
        title="Home"
        type="button"
      >
        <AutoTubeMark size={20} />
        <span aria-hidden="true" className="wordmark-text">
          AutoTube
        </span>
      </button>
      <form
        className="search"
        onSubmit={(event) => event.preventDefault()}
        role="search"
      >
        <SearchIcon size={18} />
        <input
          ref={searchRef}
          aria-label="Search videos"
          onBlur={() => {
            if (!search) onSearching(false);
          }}
          onChange={({ target }) => onSearch(target.value)}
          onKeyDown={(event) => {
            if (event.key === "Escape" && search) {
              event.stopPropagation();
              onSearch("");
            }
          }}
          placeholder="Search videos…"
          spellCheck={false}
          type="search"
          value={search}
        />
        {search && (
          <button
            aria-label="Clear the search"
            className="icon-button small"
            onClick={() => {
              onSearch("");
              searchRef.current?.focus();
            }}
            title="Clear the search"
            type="button"
          >
            <CloseIcon />
          </button>
        )}
      </form>
      <button
        aria-label="Search videos"
        className="icon-button search-toggle"
        onClick={() => {
          onSearching(true);
          window.setTimeout(() => searchRef.current?.focus(), 0);
        }}
        title="Search videos"
        type="button"
      >
        <SearchIcon />
      </button>
      <label className="sort" title="Order of the videos">
        <span className="sort-label">Sort</span>
        <span className="sort-icon">
          <SortIcon />
        </span>
        <select
          aria-label="Sort videos"
          onChange={({ target }) => onSort(target.value as SortOrder)}
          value={sort}
        >
          {AUTOTUBE_SORTS.map((order) => (
            <option key={order} value={order}>
              {SORT_LABELS[order]}
            </option>
          ))}
        </select>
      </label>
      <button
        aria-label={
          theme === "dark"
            ? "Use the light theme (hold for the system's)"
            : "Use the dark theme (hold for the system's)"
        }
        className="icon-button theme-toggle"
        onClick={() => {
          if (pressRef.current.long) {
            pressRef.current.long = false;
          } else {
            onTheme(theme === "dark" ? "light" : "dark");
          }
        }}
        onPointerCancel={endPress}
        onPointerDown={() => {
          pressRef.current.long = false;
          pressRef.current.timer = window.setTimeout(() => {
            pressRef.current.long = true;
            onTheme("system");
          }, LONG_PRESS_MS);
        }}
        onPointerLeave={endPress}
        onPointerUp={endPress}
        title={
          theme === "dark"
            ? "Light theme (hold for the system's)"
            : "Dark theme (hold for the system's)"
        }
        type="button"
      >
        {theme === "dark" ? <SunIcon /> : <MoonIcon />}
      </button>
    </div>
  );
};

export default memo(TopBar);
