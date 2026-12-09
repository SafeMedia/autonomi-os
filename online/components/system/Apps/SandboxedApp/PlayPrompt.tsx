import { useEffect, useId, useState } from "react";
import StyledPlayPrompt from "components/system/Apps/SandboxedApp/StyledPlayPrompt";


export const PLAY_PROMPT_DELAY_MS = 400;

export const playPromptText = (name: string): string =>
  `${name} wants to play sound: your browser asks for a click first.`;

type PlayPromptProps = {
  element: HTMLVideoElement;
  name: string;
  onDone: () => void;
  returnToApp: () => void;
};

const isNotAllowed = (error: unknown): boolean =>
  (error as Partial<Error> | undefined)?.name === "NotAllowedError";

const PlayPrompt: FC<PlayPromptProps> = ({
  element,
  name,
  onDone,
  returnToApp,
}) => {
  const [shownFor, setShownFor] = useState<HTMLVideoElement>();
  const textId = useId();

  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (element.paused) setShownFor(element);
      else onDone();
    }, PLAY_PROMPT_DELAY_MS);

    element.addEventListener("play", onDone);

    return () => {
      window.clearTimeout(timer);
      element.removeEventListener("play", onDone);
    };
  }, [element, onDone]);

  // eslint-disable-next-line unicorn/no-null
  if (shownFor !== element) return null;

  const play = (): void => {
    Promise.resolve(element.play()).catch((error: unknown) => {
      if (!isNotAllowed(error)) onDone();
    });
    returnToApp();
  };
  const notNow = (): void => {
    onDone();
    returnToApp();
  };

  return (
    <StyledPlayPrompt>
      <div
        aria-describedby={textId}
        aria-label={`${name}: Play`}
        className="card"
        role="group"
      >
        <button className="play" onClick={play} type="button">
          <svg aria-hidden="true" viewBox="0 0 24 24">
            <path d="M8 5v14l11-7z" />
          </svg>
          Play
        </button>
        <p id={textId}>{playPromptText(name)}</p>
        <button className="not-now" onClick={notNow} type="button">
          Not now
        </button>
      </div>
    </StyledPlayPrompt>
  );
};

export default PlayPrompt;
