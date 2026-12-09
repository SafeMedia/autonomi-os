import { createContext, useContext, useEffect, useState } from "react";


export type Theme = "dark" | "light";

export type DBViewerTheme = "dark" | "light" | "system";

export const THEME_TOKENS: Readonly<
  Record<Theme, Readonly<Record<`--dv-${string}`, string>>>
> = {
  dark: {
    "--dv-accent": "#8AB4F8",
    "--dv-accent-ink": "#AECBFA",
    "--dv-accent-soft": "#28344A",
    "--dv-border": "#3C4043",
    "--dv-crumb": "#BDC1C6",
    "--dv-danger": "#F28B82",
    "--dv-focus": "#8AB4F8",
    "--dv-link": "#8AB4F8",
    "--dv-modified-bg": "#3C2F00",
    "--dv-modified-ink": "#FDD663",
    "--dv-muted": "#9AA0A6",
    "--dv-on-accent": "#202124",
    "--dv-page": "#202124",
    "--dv-shadow": "0 1px 6px rgba(0,0,0,.6)",
    "--dv-surface": "#303134",
    "--dv-surface-2": "#3C4043",
    "--dv-text": "#E8EAED",
    "--dv-visited": "#C58AF9",
  },
  light: {
    "--dv-accent": "#1A73E8",
    "--dv-accent-ink": "#174EA6",
    "--dv-accent-soft": "#E8F0FE",
    "--dv-border": "#DADCE0",
    "--dv-crumb": "#4D5156",
    "--dv-danger": "#D93025",
    "--dv-focus": "#1A73E8",
    "--dv-link": "#1A0DAB",
    "--dv-modified-bg": "#FEF7E0",
    "--dv-modified-ink": "#B06000",
    "--dv-muted": "#5F6368",
    "--dv-on-accent": "#FFFFFF",
    "--dv-page": "#FFFFFF",
    "--dv-shadow": "0 1px 6px rgba(32,33,36,.28)",
    "--dv-surface": "#F8F9FA",
    "--dv-surface-2": "#F1F3F4",
    "--dv-text": "#202124",
    "--dv-visited": "#681DA8",
  },
};

export const SYSTEM_FONT =
  "'Segoe UI', system-ui, Roboto, 'Helvetica Neue', Arial, sans-serif";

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

export const themeOf = (setting: DBViewerTheme, system: Theme): Theme =>
  setting === "system" ? system : setting;

export type ThemeState = {
  setting: DBViewerTheme;
  theme: Theme;
};

export const ThemeContext = createContext<ThemeState>({
  setting: "light",
  theme: "light",
});

export const useTheme = (): ThemeState => useContext(ThemeContext);
