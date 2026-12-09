import { memo } from "react";
import TrackList, { type ListActions, type TrackPlace } from "apps/automusic/TrackList";
import { type Player } from "apps/automusic/usePlayer";


export const QUEUE_TITLE = "Queue";
export const NOW_PLAYING_HEAD = "Now playing";
export const NEXT_IN_QUEUE_HEAD = "Next in queue";
export const QUEUE_EMPTY_TEXT =
  "The queue is empty: play a song, an album or a playlist, and what comes next shows here.";
export const nextFromText = (name: string): string => `Next from: ${name}`;

type QueueViewProps = {
  actions: ListActions;
  contextName?: string;
  player: Player;
};

const queuePlace = (offset: number) => (index: number): TrackPlace => ({
  index: offset + index,
  kind: "queue",
});

const QueueView: FC<QueueViewProps> = ({ actions, contextName, player }) => {
  const { clearQueue, current, jumpTo, toggle, upcoming } = player;
  const manual = upcoming.filter(({ manual: byHand }) => byHand);
  const rest = upcoming.filter(({ manual: byHand }) => !byHand);

  return (
    <>
      <section className="header">
        <h1 className="greeting">{QUEUE_TITLE}</h1>
      </section>
      {!current && <p className="dim section">{QUEUE_EMPTY_TEXT}</p>}
      {current && (
        <>
          <h2 className="queue-head">{NOW_PLAYING_HEAD}</h2>
          <TrackList
            actions={actions}
            onPlay={toggle}
            tracks={[current]}
            showAlbum
            showCover
          />
        </>
      )}
      {manual.length > 0 && (
        <>
          <div className="section-head queue-head">
            <h2 className="queue-head">{NEXT_IN_QUEUE_HEAD}</h2>
            <button className="show-all" onClick={clearQueue} type="button">
              Clear queue
            </button>
          </div>
          <TrackList
            actions={actions}
            onPlay={jumpTo}
            placeOf={queuePlace(0)}
            tracks={manual.map(({ track }) => track)}
            showAlbum
            showCover
          />
        </>
      )}
      {rest.length > 0 && (
        <>
          <h2 className="queue-head">
            {contextName ? nextFromText(contextName) : "Next"}
          </h2>
          <TrackList
            actions={actions}
            onPlay={(index) => jumpTo(manual.length + index)}
            placeOf={queuePlace(manual.length)}
            tracks={rest.map(({ track }) => track)}
            showAlbum
            showCover
          />
        </>
      )}
    </>
  );
};

export default memo(QueueView);
