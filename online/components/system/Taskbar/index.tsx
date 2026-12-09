import { AnimatePresence } from "motion/react";
import dynamic from "next/dynamic";
import { useEffect, useState } from "react";
import {
  useFilesToUpdateCount,
  useRemovedFilesCount,
} from "components/apps/FilesToUpdate/usePendingFiles";
import { SignInDialog } from "components/system/SignInDialog";
import Clock from "components/system/Taskbar/Clock";
import FilesButton from "components/system/Taskbar/Files/FilesButton";
import {
  importAIButton,
  importAIChat,
  importCalendar,
  importFiles,
  importSearch,
  importStartMenu,
} from "components/system/Taskbar/functions";
import SearchButton from "components/system/Taskbar/Search/SearchButton";
import SettingsButton from "components/system/Taskbar/SettingsButton";
import StartButton from "components/system/Taskbar/StartButton";
import StyledTaskbar from "components/system/Taskbar/StyledTaskbar";
import SyncWarning from "components/system/Taskbar/SyncWarning";
import TaskbarEntries from "components/system/Taskbar/TaskbarEntries";
import useTaskbarContextMenu from "components/system/Taskbar/useTaskbarContextMenu";
import { useCurrentUser } from "hooks/useCurrentUser";
import { useShowAI } from "hooks/useWindowAI";
import {
  ASK_ANT_EVENT,
  OPEN_ANT_EVENT,
  TOGGLE_ANT_EVENT,
} from "utils/assistant/askAnt";
import { CLOCK_CANVAS_BASE_WIDTH, FOCUSABLE_ELEMENT } from "utils/constants";
import { haltEvent } from "utils/functions";
import { focusByKey } from "utils/keyboard";
import { useSettings, useSettingsLoaded } from "utils/settings";
import { watchWallet } from "utils/wallet";

const AIButton = dynamic(importAIButton);
const AIChat = dynamic(importAIChat);
const Calendar = dynamic(importCalendar);
const Files = dynamic(importFiles);
const Search = dynamic(importSearch);
const StartMenu = dynamic(importStartMenu);

const Taskbar: FC = () => {
  const [startMenuVisible, setStartMenuVisible] = useState(false);
  const [filesVisible, setFilesVisible] = useState(false);
  const [searchVisible, setSearchVisible] = useState(false);
  const [calendarVisible, setCalendarVisible] = useState(false);
  const [aiVisible, setAIVisible] = useState(false);
  const [signInVisible, setSignInVisible] = useState(false);
  const [clockWidth, setClockWidth] = useState(CLOCK_CANVAS_BASE_WIDTH);
  const isSignedIn = Boolean(useCurrentUser());
  const hasAI = useShowAI();
  const { antWelcomed } = useSettings();
  const firstRun = useSettingsLoaded() && !antWelcomed;
  const filesToUpdate = useFilesToUpdateCount();
  const filesRemoved = useRemovedFilesCount();

  useEffect(() => watchWallet(), []);

  useEffect(() => {
    const openAnt = (): void => setAIVisible(true);
    const toggleAnt = (): void => setAIVisible((visible) => !visible);

    window.addEventListener(ASK_ANT_EVENT, openAnt);
    window.addEventListener(OPEN_ANT_EVENT, openAnt);
    window.addEventListener(TOGGLE_ANT_EVENT, toggleAnt);

    return () => {
      window.removeEventListener(ASK_ANT_EVENT, openAnt);
      window.removeEventListener(OPEN_ANT_EVENT, openAnt);
      window.removeEventListener(TOGGLE_ANT_EVENT, toggleAnt);
    };
  }, []);

  const toggleStartMenu = (showMenu?: boolean): void =>
    setStartMenuVisible((currentMenuState) => showMenu ?? !currentMenuState);
  const toggleFiles = (showFiles?: boolean): void => {
    if (isSignedIn || showFiles === false) {
      setFilesVisible((currentFilesState) => showFiles ?? !currentFilesState);
    } else {
      setSignInVisible(true);
    }
  };
  const toggleSearch = (showSearch?: boolean): void =>
    setSearchVisible((currentSearchState) => showSearch ?? !currentSearchState);
  const toggleCalendar = (showCalendar?: boolean): void =>
    setCalendarVisible(
      (currentCalendarState) => showCalendar ?? !currentCalendarState
    );
  const toggleAI = (showAI?: boolean): void =>
    setAIVisible((currentAIState) => showAI ?? !currentAIState);

  return (
    <>
      <AnimatePresence initial={false} presenceAffectsLayout={false}>
        {startMenuVisible && (
          <StartMenu key="startMenu" toggleStartMenu={toggleStartMenu} />
        )}
        {filesVisible && isSignedIn && (
          <Files key="files" toggleFiles={toggleFiles} />
        )}
        {searchVisible && <Search key="search" toggleSearch={toggleSearch} />}
      </AnimatePresence>
      <StyledTaskbar
        aria-label="Taskbar"
        onKeyDown={(event) => {
          if (
            focusByKey(
              event.key,
              [
                ...event.currentTarget.querySelectorAll<HTMLElement>(
                  ":scope > button, :scope > ol > li > button"
                ),
              ],
              { vertical: false }
            )
          ) {
            haltEvent(event);
          }
        }}
        {...useTaskbarContextMenu()}
        {...FOCUSABLE_ELEMENT}
      >
        <StartButton
          startMenuVisible={startMenuVisible}
          toggleStartMenu={toggleStartMenu}
        />
        <FilesButton filesVisible={filesVisible} toggleFiles={toggleFiles} />
        <SearchButton
          searchVisible={searchVisible}
          toggleSearch={toggleSearch}
        />
        <TaskbarEntries
          clockWidth={clockWidth}
          hasAI={hasAI}
          hasSyncWarning={filesToUpdate > 0 || filesRemoved > 0}
          isSignedIn
        />
        <SyncWarning clockWidth={clockWidth} hasAI={hasAI} />
        <SettingsButton clockWidth={clockWidth} hasAI={hasAI} />
        <Clock
          calendarVisible={calendarVisible}
          hasAI={hasAI}
          setClockWidth={setClockWidth}
          toggleCalendar={toggleCalendar}
          width={clockWidth}
        />
        {hasAI && <AIButton aiVisible={aiVisible} toggleAI={toggleAI} />}
      </StyledTaskbar>
      <AnimatePresence initial={false} presenceAffectsLayout={false}>
        {calendarVisible && (
          <Calendar key="calendar" toggleCalendar={toggleCalendar} />
        )}
        {aiVisible && (
          <AIChat key="aiChat" firstRun={firstRun} toggleAI={toggleAI} />
        )}
      </AnimatePresence>
      <SignInDialog open={signInVisible} setOpen={setSignInVisible} />
    </>
  );
};

export default Taskbar;
