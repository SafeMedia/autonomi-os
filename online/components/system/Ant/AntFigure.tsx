
export const ANT_COLORS = Object.freeze({
  band: "#f59e0b",
  body: "#1c1917",
  eye: "#fff",
  halo: "rgb(255 255 255 / 85%)",
  thorax: "#292524",
});

export const ANT_FIGURE_SIZE = 56;

const LEGS = [
  "M22 36 L13 40 L9 48",
  "M24 38 L17 45 L15 53",
  "M27 40 L27 48 L22 55",
  "M29 40 L33 49 L31 56",
  "M32 38 L40 46 L46 54",
  "M33 36 L44 42 L52 48",
];
const ANTENNA_LEFT = "M12 23 C 6 18, 5 12, 9 8";
const ANTENNA_RIGHT = "M17 23 C 17 16, 21 11, 27 9";
const haloed = {
  paintOrder: "stroke",
  stroke: ANT_COLORS.halo,
  strokeWidth: 1.8,
} as const;

type AntFigureProps = {
  size?: number;
};

const AntFigure: FC<AntFigureProps> = ({ size = ANT_FIGURE_SIZE }) => (
  <svg
    className="ant-figure"
    focusable="false"
    height={size}
    viewBox="0 0 64 64"
    width={size}
    aria-hidden
  >
    <g
      className="legs-halo"
      fill="none"
      stroke={ANT_COLORS.halo}
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth="5"
    >
      {LEGS.map((d, index) => (
        <path key={d} className={index === 0 ? "foreleg" : undefined} d={d} />
      ))}
    </g>
    <g
      className="legs"
      fill="none"
      stroke={ANT_COLORS.body}
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth="2.4"
    >
      {LEGS.map((d, index) => (
        <path key={d} className={index === 0 ? "foreleg" : undefined} d={d} />
      ))}
    </g>
    <ellipse
      className="abdomen"
      cx="45"
      cy="40"
      fill={ANT_COLORS.body}
      rx="13"
      ry="9.5"
      transform="rotate(-14 45 40)"
      {...haloed}
    />
    <circle cx="33.5" cy="37" fill={ANT_COLORS.body} r="3.2" {...haloed} />
    <ellipse
      className="thorax"
      cx="26"
      cy="34"
      fill={ANT_COLORS.thorax}
      rx="7.5"
      ry="6.5"
      {...haloed}
    />
    <path
      className="band"
      d="M38 43.5 q5 2.6 10 0"
      fill="none"
      stroke={ANT_COLORS.band}
      strokeLinecap="round"
      strokeWidth="2.2"
    />
    <g className="head">
      <g className="antenna left" fill="none" strokeLinecap="round">
        <path d={ANTENNA_LEFT} stroke={ANT_COLORS.halo} strokeWidth="4.6" />
        <path d={ANTENNA_LEFT} stroke={ANT_COLORS.body} strokeWidth="2.2" />
      </g>
      <g className="antenna right" fill="none" strokeLinecap="round">
        <path d={ANTENNA_RIGHT} stroke={ANT_COLORS.halo} strokeWidth="4.6" />
        <path d={ANTENNA_RIGHT} stroke={ANT_COLORS.body} strokeWidth="2.2" />
      </g>
      <circle cx="14" cy="29" fill={ANT_COLORS.body} r="7" {...haloed} />
      <circle
        className="eye"
        cx="11.5"
        cy="27.5"
        fill={ANT_COLORS.eye}
        r="2.2"
      />
    </g>
  </svg>
);

type AntGlyphProps = {
  color?: string;
};

export const AntGlyph: FC<AntGlyphProps> = ({ color = "#fff" }) => (
  <svg className="ant-glyph" focusable="false" viewBox="0 0 64 64" aria-hidden>
    <ellipse
      cx="45"
      cy="40"
      fill={color}
      rx="13"
      ry="9.5"
      transform="rotate(-14 45 40)"
    />
    <circle cx="33.5" cy="37" fill={color} r="3.2" />
    <ellipse cx="26" cy="34" fill={color} rx="7.5" ry="6.5" />
    <circle cx="14" cy="29" fill={color} r="7" />
  </svg>
);

export default AntFigure;
