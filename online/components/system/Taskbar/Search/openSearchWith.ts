import { SEARCH_BUTTON_TITLE } from "components/system/Taskbar/functions";
import { updateInputValueOnReactElement } from "components/system/Taskbar/Search/functions";
import { getNavButtonByTitle } from "hooks/useGlobalKeyboardShortcuts";


const SEARCH_INPUT = "#searchMenu .search > input";
const LOOK_EVERY_MS = 50;
const LOOKS = 10;

export const openSearchWith = (text: string): void => {
  const typeIn = (): boolean => {
    const input = document.querySelector<HTMLInputElement>(SEARCH_INPUT);

    if (input) updateInputValueOnReactElement(input, text);

    return input !== null;
  };

  if (typeIn()) return;

  getNavButtonByTitle(SEARCH_BUTTON_TITLE)?.click();

  let looks = 0;
  const timer = window.setInterval(() => {
    looks += 1;
    if (typeIn() || looks >= LOOKS) window.clearInterval(timer);
  }, LOOK_EVERY_MS);
};
