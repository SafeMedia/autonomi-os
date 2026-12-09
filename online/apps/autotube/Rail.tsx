import { memo } from "react";
import {
  HomeIcon,
  ImportIcon,
  PlaylistsIcon,
  SettingsIcon,
} from "apps/autotube/icons";


export type Section = "home" | "import" | "playlists" | "settings";

const SECTIONS: readonly { icon: FC; label: string; section: Section }[] = [
  { icon: HomeIcon, label: "Home", section: "home" },
  { icon: PlaylistsIcon, label: "Playlists", section: "playlists" },
  { icon: ImportIcon, label: "Import", section: "import" },
  { icon: SettingsIcon, label: "Settings", section: "settings" },
];

type RailProps = {
  current?: Section;
  onGo: (section: Section) => void;
};

const Rail: FC<RailProps> = ({ current, onGo }) => (
  <nav aria-label="AutoTube" className="rail">
    {SECTIONS.map(({ icon: Icon, label, section }) => (
      <button
        key={section}
        aria-current={current === section ? "page" : undefined}
        onClick={() => onGo(section)}
        type="button"
      >
        <span className="rail-pill">
          <Icon />
        </span>
        {label}
      </button>
    ))}
  </nav>
);

export default memo(Rail);
