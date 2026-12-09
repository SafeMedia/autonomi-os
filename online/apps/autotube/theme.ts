import { createContext, useContext, useEffect, useState } from "react";


export type Theme = "dark" | "light";

export type AutoTubeTheme = "dark" | "light" | "system";

export const THEME_TOKENS: Readonly<
  Record<Theme, Readonly<Record<`--at-${string}`, string>>>
> = {
  dark: {
    "--at-accent": "#3CC5D6",
    "--at-accent-2": "#4C6FE0",
    "--at-bg": "#0F1115",
    "--at-border": "rgba(232,234,240,.08)",
    "--at-danger": "#FF8B7E",
    "--at-link": "#3CC5D6",
    "--at-muted": "#9AA3B2",
    "--at-on-accent": "#0F1115",
    "--at-shadow": "0 1px 2px rgba(0,0,0,.5), 0 8px 24px rgba(0,0,0,.45)",
    "--at-surface": "#171A21",
    "--at-surface-2": "#1F232C",
    "--at-text": "#E8EAF0",
  },
  light: {
    "--at-accent": "#2FB7C9",
    "--at-accent-2": "#1B3F9A",
    "--at-bg": "#F6F7F9",
    "--at-border": "rgba(20,23,28,.08)",
    "--at-danger": "#B42318",
    "--at-link": "#1B3F9A",
    "--at-muted": "#5B6472",
    "--at-on-accent": "#0F1115",
    "--at-shadow": "0 1px 2px rgba(0,0,0,.06), 0 8px 24px rgba(0,0,0,.08)",
    "--at-surface": "#FFFFFF",
    "--at-surface-2": "#EEF1F5",
    "--at-text": "#14171C",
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

export const themeOf = (setting: AutoTubeTheme, system: Theme): Theme =>
  setting === "system" ? system : setting;

export type ThemeState = {
  setting: AutoTubeTheme;
  theme: Theme;
};

export const ThemeContext = createContext<ThemeState>({
  setting: "system",
  theme: "light",
});

export const useTheme = (): ThemeState => useContext(ThemeContext);
