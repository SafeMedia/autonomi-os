import { useState } from "react";
import { useProcessesActions } from "contexts/process";

type History = {
  canGoBack: boolean;
  canGoForward: boolean;
  currentUrl: string;
  history: string[];
  moveHistory: (step: number) => void;
  position: number;
};

const ownEntry = (url: string): string => url;

const useHistory = (
  url: string,
  id: string,
  keyOf: (url: string) => string = ownEntry,
  navigate?: (url: string) => void
): History => {
  const { url: changeUrl } = useProcessesActions();
  const [currentUrl, setCurrentUrl] = useState(url);
  const [history, setHistory] = useState<string[]>(() => [url]);
  const [position, setPosition] = useState<number>(0);
  const moveHistory = (step: number): void => {
    const newPosition = position + step;

    setPosition(newPosition);
    setCurrentUrl(history[newPosition]);
    if (navigate) navigate(history[newPosition]);
    else changeUrl(id, history[newPosition]);
  };

  if (url !== currentUrl) {
    setCurrentUrl(url);

    if (keyOf(url) === keyOf(currentUrl)) {
      setHistory(
        history.map((entry, index) => (index === position ? url : entry))
      );
    } else {
      setPosition(position + 1);
      setHistory([...history.slice(0, position + 1), url]);
    }
  }

  return {
    canGoBack: position > 0,
    canGoForward: position < history.length - 1,
    currentUrl,
    history,
    moveHistory,
    position,
  };
};

export default useHistory;
