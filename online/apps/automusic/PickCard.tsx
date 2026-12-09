import { memo, type MouseEvent } from "react";
import Card from "apps/automusic/Card";
import { type Catalog } from "apps/automusic/catalog";
import {
  coverOf,
  coversOf,
  isPickPlaying,
  nameOf,
  type Pick,
  subOf,
  viewOf,
} from "apps/automusic/picks";
import { type View } from "apps/automusic/useViewHistory";


type PickCardProps = {
  catalog: Catalog;
  go: (view: View) => void;
  nowPlaying?: View;
  onMenu: (pick: Pick, event: MouseEvent) => void;
  onPlay: (pick: Pick) => void;
  pick: Pick;
};

const PickCard: FC<PickCardProps> = ({
  catalog,
  go,
  nowPlaying,
  onMenu,
  onPlay,
  pick,
}) => (
  <Card
    cover={coverOf(pick)}
    covers={coversOf(pick, catalog)}
    liked={pick.kind === "liked"}
    name={nameOf(pick)}
    onContextMenu={(event) => {
      event.preventDefault();
      onMenu(pick, event);
    }}
    onOpen={() => go(viewOf(pick))}
    onPlay={() => onPlay(pick)}
    playing={isPickPlaying(pick, nowPlaying)}
    round={pick.kind === "artist"}
    sub={subOf(pick, catalog)}
  />
);

export default memo(PickCard);
