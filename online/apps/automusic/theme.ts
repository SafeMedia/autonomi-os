import { createContext, useContext, useEffect, useState } from "react";


export type Theme = "dark" | "light";

export type AutoMusicTheme = "dark" | "light" | "system";

export const THEME_TOKENS: Readonly<
  Record<Theme, Readonly<Record<`--am-${string}`, string>>>
> = {
  dark: {
    "--am-accent": "#1ED760",
    "--am-bg": "#121212",
    "--am-border": "rgba(255,255,255,.10)",
    "--am-danger": "#F15E6C",
    "--am-elevated": "#282828",
    "--am-focus": "#FFFFFF",
    "--am-liked": "linear-gradient(135deg,#450AF5,#8E8EE5)",
    "--am-muted": "#B3B3B3",
    "--am-on-accent": "#000000",
    "--am-page": "#000000",
    "--am-scrim": "rgba(0,0,0,.6)",
    "--am-shadow": "0 8px 24px rgba(0,0,0,.5)",
    "--am-surface": "#181818",
    "--am-surface-2": "#282828",
    "--am-text": "#FFFFFF",
    "--am-track": "#4D4D4D",
  },
  light: {
    "--am-accent": "#1DB954",
    "--am-bg": "#FFFFFF",
    "--am-border": "rgba(0,0,0,.10)",
    "--am-danger": "#C8102E",
    "--am-elevated": "#FFFFFF",
    "--am-focus": "#1DB954",
    "--am-liked": "linear-gradient(135deg,#450AF5,#8E8EE5)",
    "--am-muted": "#5E5E5E",
    "--am-on-accent": "#121212",
    "--am-page": "#E9E9E9",
    "--am-scrim": "rgba(0,0,0,.4)",
    "--am-shadow": "0 8px 24px rgba(0,0,0,.15)",
    "--am-surface": "#F5F5F5",
    "--am-surface-2": "#E8E8E8",
    "--am-text": "#121212",
    "--am-track": "#C4C4C4",
  },
};

export const SYSTEM_FONT =
  "'Segoe UI', system-ui, Roboto, 'Helvetica Neue', sans-serif";

const DARK_QUERY = "(prefers-color-scheme: dark)";

export const systemTheme = (): Theme =>
  typeof window.matchMedia === "function" &&
  window.matchMedia(DARK_QUERY).matches
    ? "dark"
    : "light";

const follow = (
  query: MediaQueryList,
  setTheme: (theme: Theme) => void
): (() => void) => {
  const changed = (): void => setTheme(query.matches ? "dark" : "light");

  query.addEventListener("change", changed);
  changed();

  return () => query.removeEventListener("change", changed);
};

export const useSystemTheme = (): Theme => {
  const [theme, setTheme] = useState<Theme>(systemTheme);

  useEffect(
    () =>
      typeof window.matchMedia === "function"
        ? follow(window.matchMedia(DARK_QUERY), setTheme)
        : undefined,
    []
  );

  return theme;
};

export const themeOf = (setting: AutoMusicTheme, system: Theme): Theme =>
  setting === "system" ? system : setting;

export type ThemeState = {
  setting: AutoMusicTheme;
  theme: Theme;
};

export const ThemeContext = createContext<ThemeState>({
  setting: "dark",
  theme: "dark",
});

export const useTheme = (): ThemeState => useContext(ThemeContext);

export const PLACEHOLDER_GRADIENTS: readonly string[] = [
  "linear-gradient(135deg,#7C2D12,#F59E0B)",
  "linear-gradient(135deg,#0F766E,#14532D)",
  "linear-gradient(135deg,#1E3A8A,#60A5FA)",
  "linear-gradient(135deg,#312E81,#A78BFA)",
  "linear-gradient(135deg,#831843,#F472B6)",
  "linear-gradient(135deg,#14532D,#84CC16)",
  "linear-gradient(135deg,#7F1D1D,#FB7185)",
  "linear-gradient(135deg,#1E293B,#64748B)",
  "linear-gradient(135deg,#713F12,#FACC15)",
  "linear-gradient(135deg,#164E63,#22D3EE)",
  "linear-gradient(135deg,#4C1D95,#C084FC)",
  "linear-gradient(135deg,#365314,#A3E635)",
];

export const placeholderGradient = (name: string): string => {
  let hash = 0;

  for (let index = 0; index < name.length; index += 1) {
    hash = (hash * 31 + (name.codePointAt(index) ?? 0)) % 0x7fffffff;
  }

  return PLACEHOLDER_GRADIENTS[hash % PLACEHOLDER_GRADIENTS.length];
};

export const LIKED_COLOUR = "#450AF5";

export const pageColour = (name: string): string =>
  /#[\da-f]{6}/i.exec(placeholderGradient(name))?.[0] ?? "#3a3a3a";
