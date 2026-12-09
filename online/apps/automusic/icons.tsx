import { memo } from "react";


type IconProps = { size?: number };

const svgProps = (size: number): Record<string, unknown> => ({
  "aria-hidden": true,
  fill: "none",
  height: size,
  stroke: "currentColor",
  strokeLinecap: "round",
  strokeLinejoin: "round",
  strokeWidth: 2,
  viewBox: "0 0 24 24",
  width: size,
});

export const HomeIcon = memo<IconProps>(({ size = 24 }) => (
  <svg {...svgProps(size)}>
    <path d="M3 11l9-8 9 8v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1z" />
  </svg>
));

export const SearchIcon = memo<IconProps>(({ size = 24 }) => (
  <svg {...svgProps(size)}>
    <circle cx="11" cy="11" r="7" />
    <path d="M20 20l-3.5-3.5" />
  </svg>
));

export const LibraryIcon = memo<IconProps>(({ size = 24 }) => (
  <svg {...svgProps(size)}>
    <path d="M4 4v16M9 4v16M14 6l5 14" />
  </svg>
));

export const PlusIcon = memo<IconProps>(({ size = 18 }) => (
  <svg {...svgProps(size)} strokeWidth={2.4}>
    <path d="M12 5v14M5 12h14" />
  </svg>
));

export const BackIcon = memo<IconProps>(({ size = 16 }) => (
  <svg {...svgProps(size)} strokeWidth={2.4}>
    <path d="M15 5l-7 7 7 7" />
  </svg>
));

export const ForwardIcon = memo<IconProps>(({ size = 16 }) => (
  <svg {...svgProps(size)} strokeWidth={2.4}>
    <path d="M9 5l7 7-7 7" />
  </svg>
));

export const CloseIcon = memo<IconProps>(({ size = 18 }) => (
  <svg {...svgProps(size)} strokeWidth={2.2}>
    <path d="M6 6l12 12M18 6L6 18" />
  </svg>
));

export const GearIcon = memo<IconProps>(({ size = 18 }) => (
  <svg {...svgProps(size)}>
    <circle cx="12" cy="12" r="3" />
    <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" />
  </svg>
));

export const MoonIcon = memo<IconProps>(({ size = 18 }) => (
  <svg {...svgProps(size)}>
    <path d="M21 13A8 8 0 1 1 11 3a6.5 6.5 0 0 0 10 10z" />
  </svg>
));

export const SunIcon = memo<IconProps>(({ size = 18 }) => (
  <svg {...svgProps(size)}>
    <circle cx="12" cy="12" r="4" />
    <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
  </svg>
));

export const PlayIcon = memo<IconProps>(({ size = 20 }) => (
  <svg {...svgProps(size)} fill="currentColor" stroke="none">
    <path d="M7 4.5v15l13-7.5z" />
  </svg>
));

export const PauseIcon = memo<IconProps>(({ size = 20 }) => (
  <svg {...svgProps(size)} fill="currentColor" stroke="none">
    <path d="M6 4h4v16H6zM14 4h4v16h-4z" />
  </svg>
));

export const PreviousIcon = memo<IconProps>(({ size = 18 }) => (
  <svg {...svgProps(size)} fill="currentColor" stroke="none">
    <path d="M6 5h2v14H6zM20 5v14L9 12z" />
  </svg>
));

export const NextIcon = memo<IconProps>(({ size = 18 }) => (
  <svg {...svgProps(size)} fill="currentColor" stroke="none">
    <path d="M16 5h2v14h-2zM4 5v14l11-7z" />
  </svg>
));

export const StopIcon = memo<IconProps>(({ size = 14 }) => (
  <svg {...svgProps(size)} fill="currentColor" stroke="none">
    <rect height="14" rx="2" width="14" x="5" y="5" />
  </svg>
));

export const ShuffleIcon = memo<IconProps>(({ size = 18 }) => (
  <svg {...svgProps(size)}>
    <path d="M16 3h5v5M4 20L21 3M21 16v5h-5M15 15l6 6M4 4l5 5" />
  </svg>
));

export const RepeatIcon = memo<IconProps>(({ size = 18 }) => (
  <svg {...svgProps(size)}>
    <path d="M17 2l4 4-4 4M3 11V9a4 4 0 0 1 4-4h14M7 22l-4-4 4-4M21 13v2a4 4 0 0 1-4 4H3" />
  </svg>
));

export const HeartIcon = memo<IconProps & { filled?: boolean }>(
  ({ filled = false, size = 18 }) => (
    <svg
      {...svgProps(size)}
      fill={filled ? "currentColor" : "none"}
      stroke={filled ? "none" : "currentColor"}
    >
      <path d="M12 21s-7.5-4.6-9.3-9A5.2 5.2 0 0 1 12 6.7 5.2 5.2 0 0 1 21.3 12c-1.8 4.4-9.3 9-9.3 9z" />
    </svg>
  )
);

export const QueueIcon = memo<IconProps>(({ size = 18 }) => (
  <svg {...svgProps(size)}>
    <path d="M4 6h16M4 12h10M4 18h7M17 13v7M14 16h6" />
  </svg>
));

export const VolumeIcon = memo<IconProps & { level?: number }>(
  ({ level = 1, size = 18 }) => (
    <svg {...svgProps(size)}>
      <path d="M11 5L6 9H3v6h3l5 4z" />
      {level > 0 && <path d="M15.5 8.5a5 5 0 0 1 0 7" />}
      {level > 0.5 && <path d="M18.5 5.5a9 9 0 0 1 0 13" />}
      {level === 0 && <path d="M16 9l5 6M21 9l-5 6" />}
    </svg>
  )
);

export const ExpandIcon = memo<IconProps>(({ size = 18 }) => (
  <svg {...svgProps(size)}>
    <path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7" />
  </svg>
));

export const MoreIcon = memo<IconProps>(({ size = 20 }) => (
  <svg {...svgProps(size)} fill="currentColor" stroke="none">
    <circle cx="5" cy="12" r="2" />
    <circle cx="12" cy="12" r="2" />
    <circle cx="19" cy="12" r="2" />
  </svg>
));

export const ClockIcon = memo<IconProps>(({ size = 16 }) => (
  <svg {...svgProps(size)}>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 7v5l3 2" />
  </svg>
));

export const NoteIcon = memo<IconProps>(({ size = 24 }) => (
  <svg {...svgProps(size)} strokeWidth={1.6}>
    <path d="M9 18V6l10-2v12" />
    <circle cx="6.5" cy="18" r="2.5" />
    <circle cx="16.5" cy="16" r="2.5" />
  </svg>
));

export const AddMusicIcon = memo<IconProps>(({ size = 24 }) => (
  <svg {...svgProps(size)}>
    <path d="M9.5 17V5l4 2.5" />
    <circle cx="7" cy="17" r="2.5" />
    <path d="M18 11v8M14 15h8" />
  </svg>
));

export const CheckIcon = memo<IconProps>(({ size = 16 }) => (
  <svg {...svgProps(size)} strokeWidth={2.4}>
    <path d="M5 12l5 5L20 7" />
  </svg>
));

export const UpIcon = memo<IconProps>(({ size = 16 }) => (
  <svg {...svgProps(size)}>
    <path d="M12 19V5M5 12l7-7 7 7" />
  </svg>
));

export const DownIcon = memo<IconProps>(({ size = 16 }) => (
  <svg {...svgProps(size)}>
    <path d="M12 5v14M5 12l7 7 7-7" />
  </svg>
));

export const FolderIcon = memo<IconProps>(({ size = 18 }) => (
  <svg {...svgProps(size)}>
    <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
  </svg>
));

export const LinkIcon = memo<IconProps>(({ size = 16 }) => (
  <svg {...svgProps(size)}>
    <path d="M10 14a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-1 1M14 10a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l1-1" />
  </svg>
));

export const DownloadIcon = memo<IconProps>(({ size = 16 }) => (
  <svg {...svgProps(size)}>
    <path d="M12 3v12M6 11l6 6 6-6M4 21h16" />
  </svg>
));
