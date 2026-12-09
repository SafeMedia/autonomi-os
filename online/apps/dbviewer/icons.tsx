
type IconProps = { size?: number };

const svgProps = (size: number): Record<string, unknown> => ({
  "aria-hidden": "true",
  fill: "none",
  height: size,
  stroke: "currentColor",
  strokeLinecap: "round",
  strokeLinejoin: "round",
  strokeWidth: 2,
  viewBox: "0 0 24 24",
  width: size,
});

export const DatabaseIcon: FC<IconProps> = ({ size = 20 }) => (
  <svg {...svgProps(size)}>
    <ellipse cx="12" cy="6" rx="8" ry="3" />
    <path d="M4 6v12c0 1.7 3.6 3 8 3s8-1.3 8-3V6M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3" />
  </svg>
);

export const TableIcon: FC<IconProps> = ({ size = 20 }) => (
  <svg {...svgProps(size)}>
    <path d="M4 4h16v16H4zM4 10h16M4 15h16M10 4v16" />
  </svg>
);

export const BracesIcon: FC<IconProps> = ({ size = 20 }) => (
  <svg {...svgProps(size)}>
    <path d="M8 4H6a2 2 0 0 0-2 2v4a2 2 0 0 1-2 2 2 2 0 0 1 2 2v4a2 2 0 0 0 2 2h2M16 4h2a2 2 0 0 1 2 2v4a2 2 0 0 0 2 2 2 2 0 0 0-2 2v4a2 2 0 0 1-2 2h-2" />
  </svg>
);

export const SearchIcon: FC<IconProps> = ({ size = 20 }) => (
  <svg {...svgProps(size)}>
    <circle cx="11" cy="11" r="7" />
    <path d="M20 20l-3.5-3.5" />
  </svg>
);

export const GearIcon: FC<IconProps> = ({ size = 20 }) => (
  <svg {...svgProps(size)}>
    <circle cx="12" cy="12" r="3" />
    <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" />
  </svg>
);

export const PlusIcon: FC<IconProps> = ({ size = 20 }) => (
  <svg {...svgProps(size)}>
    <path d="M12 5v14M5 12h14" />
  </svg>
);

export const CloseIcon: FC<IconProps> = ({ size = 20 }) => (
  <svg {...svgProps(size)}>
    <path d="M6 6l12 12M18 6L6 18" />
  </svg>
);

export const BackIcon: FC<IconProps> = ({ size = 20 }) => (
  <svg {...svgProps(size)}>
    <path d="M15 5l-7 7 7 7" />
  </svg>
);

export const ForwardIcon: FC<IconProps> = ({ size = 20 }) => (
  <svg {...svgProps(size)}>
    <path d="M9 5l7 7-7 7" />
  </svg>
);

export const SortIcon: FC<IconProps & { direction?: "asc" | "desc" }> = ({
  direction,
  size = 16,
}) => (
  <svg {...svgProps(size)}>
    {direction !== "desc" && <path d="M12 5v14M6 11l6-6 6 6" />}
    {direction !== "asc" && <path d="M12 5v14M6 13l6 6 6-6" />}
  </svg>
);

export const CheckIcon: FC<IconProps> = ({ size = 20 }) => (
  <svg {...svgProps(size)}>
    <path d="M5 12l5 5L20 7" />
  </svg>
);

export const MoreIcon: FC<IconProps> = ({ size = 20 }) => (
  <svg {...svgProps(size)}>
    <circle cx="5" cy="12" fill="currentColor" r="1.6" stroke="none" />
    <circle cx="12" cy="12" fill="currentColor" r="1.6" stroke="none" />
    <circle cx="19" cy="12" fill="currentColor" r="1.6" stroke="none" />
  </svg>
);

export const FolderIcon: FC<IconProps> = ({ size = 20 }) => (
  <svg {...svgProps(size)}>
    <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
  </svg>
);

export const LinkIcon: FC<IconProps> = ({ size = 20 }) => (
  <svg {...svgProps(size)}>
    <path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" />
  </svg>
);

export const DownloadIcon: FC<IconProps> = ({ size = 20 }) => (
  <svg {...svgProps(size)}>
    <path d="M12 4v11M7 10l5 5 5-5M5 20h14" />
  </svg>
);

export const UploadIcon: FC<IconProps> = ({ size = 20 }) => (
  <svg {...svgProps(size)}>
    <path d="M12 20V9M7 14l5-5 5 5M5 4h14" />
  </svg>
);

export const SaveIcon: FC<IconProps> = ({ size = 20 }) => (
  <svg {...svgProps(size)}>
    <path d="M5 4h11l3 3v13H5zM8 4v6h8V4M8 20v-6h8v6" />
  </svg>
);

export const RunIcon: FC<IconProps> = ({ size = 20 }) => (
  <svg {...svgProps(size)}>
    <path d="M7 5l12 7-12 7z" fill="currentColor" stroke="none" />
  </svg>
);

export const TerminalIcon: FC<IconProps> = ({ size = 20 }) => (
  <svg {...svgProps(size)}>
    <path d="M4 5h16v14H4zM7 9l3 3-3 3M12 15h5" />
  </svg>
);

export const SchemaIcon: FC<IconProps> = ({ size = 20 }) => (
  <svg {...svgProps(size)}>
    <path d="M5 6h14M5 12h14M5 18h10M3 6h.01M3 12h.01M3 18h.01" />
  </svg>
);

export const WarningIcon: FC<IconProps> = ({ size = 20 }) => (
  <svg {...svgProps(size)}>
    <path d="M12 3l10 18H2zM12 10v5M12 18h.01" />
  </svg>
);

export const TargetIcon: FC<IconProps> = ({ size = 20 }) => (
  <svg {...svgProps(size)}>
    <circle cx="12" cy="12" r="8" />
    <circle cx="12" cy="12" r="3" />
  </svg>
);
