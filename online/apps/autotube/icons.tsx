import { useId } from "react";


type GlyphProps = { size?: number };

const Glyph: FC<GlyphProps> = ({ children, size = 24 }) => (
  <svg
    aria-hidden="true"
    fill="none"
    focusable="false"
    height={size}
    stroke="currentColor"
    strokeLinecap="round"
    strokeLinejoin="round"
    strokeWidth={2}
    viewBox="0 0 24 24"
    width={size}
  >
    {children}
  </svg>
);

export const MenuIcon: FC = () => (
  <Glyph>
    <path d="M4 7h16M4 12h16M4 17h16" />
  </Glyph>
);

export const BackIcon: FC = () => (
  <Glyph>
    <path d="M19 12H5M11 6l-6 6 6 6" />
  </Glyph>
);

export const ForwardIcon: FC = () => (
  <Glyph>
    <path d="M5 12h14M13 6l6 6-6 6" />
  </Glyph>
);

export const SearchIcon: FC<GlyphProps> = ({ size }) => (
  <Glyph size={size}>
    <circle cx="11" cy="11" r="6.5" />
    <path d="m16 16 4 4" />
  </Glyph>
);

export const SortIcon: FC = () => (
  <Glyph>
    <path d="M4 7h16M7 12h10M10 17h4" />
  </Glyph>
);

export const SunIcon: FC = () => (
  <Glyph>
    <circle cx="12" cy="12" r="4" />
    <path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4" />
  </Glyph>
);

export const MoonIcon: FC = () => (
  <Glyph>
    <path d="M20 14.5A8 8 0 0 1 9.5 4 8 8 0 1 0 20 14.5Z" />
  </Glyph>
);

export const HomeIcon: FC = () => (
  <Glyph>
    <path d="M4 11 12 4l8 7v8a1 1 0 0 1-1 1h-4v-6H9v6H5a1 1 0 0 1-1-1Z" />
  </Glyph>
);

export const PlaylistsIcon: FC = () => (
  <Glyph>
    <path d="M4 6h11M4 11h11M4 16h7" />
    <path d="M16 14.5v5l4-2.5Z" fill="currentColor" />
  </Glyph>
);

export const ImportIcon: FC = () => (
  <Glyph>
    <path d="M12 4v11M7 10l5 5 5-5M5 19h14" />
  </Glyph>
);

export const SettingsIcon: FC = () => (
  <Glyph>
    <circle cx="12" cy="12" r="3" />
    <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z" />
  </Glyph>
);

export const CloseIcon: FC = () => (
  <Glyph>
    <path d="M6 6l12 12M18 6 6 18" />
  </Glyph>
);

export const PlayGlyph: FC<GlyphProps> = ({ size }) => (
  <Glyph size={size}>
    <path
      d="M8.5 5.6v12.8a1 1 0 0 0 1.5.86l10.2-6.4a1 1 0 0 0 0-1.72L10 4.74a1 1 0 0 0-1.5.86Z"
      fill="currentColor"
      stroke="none"
    />
  </Glyph>
);

export const AutoTubeMark: FC<GlyphProps> = ({ size = 20 }) => {
  const gradientId = `autotube${useId().replace(/[^\w-]/g, "")}`;

  return (
    <svg
      aria-hidden="true"
      focusable="false"
      height={size}
      viewBox="0 0 32 32"
      width={size}
    >
      <defs>
        <linearGradient
          gradientUnits="userSpaceOnUse"
          id={gradientId}
          x1="1"
          x2="31"
          y1="1"
          y2="31"
        >
          <stop stopColor="#2FB7C9" />
          <stop offset="1" stopColor="#1B3F9A" />
        </linearGradient>
      </defs>
      <rect
        fill={`url(#${gradientId})`}
        height="30"
        rx="6.6"
        width="30"
        x="1"
        y="1"
      />
      <path
        d="M12.4 10.9V21.1L21.23 16Z"
        fill="#FFFFFF"
        stroke="#FFFFFF"
        strokeLinejoin="round"
        strokeWidth="2.4"
      />
    </svg>
  );
};
