import { type ConvoStyles } from "components/system/Taskbar/AI/types";

export const DEFAULT_CONVO_STYLE: ConvoStyles = "balanced";

export const GENERATE_RESPONSE = "I'll try to create that.";

export const NEEDS_MODEL_TEXT =
  "Ant needs a model to answer: about 1 to 2 GB, downloaded once from the Autonomi network (free) and kept by this browser.";

export const MODEL_MISSING_TEXT =
  "The model is no longer complete in this browser's storage. Install it again from the App Store › Models.";

export const OPEN_MODELS_LABEL = "Open the App Store";

export const NO_FILE_MATCHED_TEXT = "No file matched";

export const FILES_OFF_LEAD =
  "Ant can answer from your files, which stay on this device: turn on Your files in ";

export const SETTINGS_ANT_LABEL = "Settings › Ant";

export const NOT_READ_LEAD =
  "Ant has not read your files: turn on Your files in ";
export const NOT_READ_TEXT = `${NOT_READ_LEAD}${SETTINGS_ANT_LABEL}`;

export const SOURCES_LABEL = "Sources";

export const DOCS_SOURCE_PREFIX = "Autonomi docs";

export const HELP_SOURCE_PREFIX = "OS help";

export const ACTIONS_LABEL = "Actions";

export const SENT_LABEL = "What Ant was sent";

export const INSTALL_AGAIN_LABEL = "Install again";

export const NEW_CHAT_LABEL = "New chat";
export const CHAT_MENU_LABEL = "Chat menu";
export const FORGET_CHATS_LABEL = "Forget all chats";
export const CONVO_STYLE_LABEL = "Conversation style";

export const ABOUT_LABEL = "About:";
export const REMOVE_ABOUT_LABEL = "Remove the context";

export const INPUT_LABEL = "Ask me anything";
export const INPUT_PLACEHOLDER = "Ask Ant…";
export const SEND_LABEL = "Send";
export const STOP_LABEL = "Stop generating";

export const EMPTY_CHAT_TEXT =
  "Ask me about what is in front of you, this OS or Autonomi. Enter sends; Escape clears, then closes.";

export const AI_WORKER = (): Worker =>
  new Worker(
    new URL("components/system/Taskbar/AI/ai.worker", import.meta.url),
    { name: "AI" }
  );

export const FIRST_RUN_TITLE = "Hello — I'm Ant.";
export const FIRST_RUN_TEXT =
  "I can answer questions about this OS and about the Autonomi network, and — if you let me — about your own files. Everything runs on this device. Nothing you own leaves it.";
export const FIRST_RUN_FILES_HEADING = "Your files";
export const FIRST_RUN_FILES_TEXT =
  "May I read the files in Desktop, Documents and Downloads to answer questions about them? Pictures, music and videos are known by name only. The index stays in this OS's storage; you can change the folders or clear it in Settings › Ant.";
export const ALLOW_LABEL = "Allow";
export const NOT_NOW_LABEL = "Not now";
export const FILES_ALLOWED_TEXT =
  "Ant reads your files now, on this device: the line at the foot of this panel says how many it has read.";
export const FILES_NOT_NOW_TEXT =
  "Not now: Ant does not read your files. You can let it in Settings › Ant.";
export const FIRST_RUN_MODEL_HEADING = "A model to think with";
export const DOWNLOAD_MODEL_LABEL = "Download the model";
export const USE_BUILT_IN_LABEL = "Use the browser's built-in AI instead";
export const BUILT_IN_CHOSEN_TEXT =
  "Ant answers with the browser's built-in AI until a model is installed.";
export const MODEL_NOT_NOW_TEXT =
  "Not now: Ant needs a model to answer. The App Store › Models has them.";
export const NO_MODEL_LISTED_TEXT =
  "No model is published on the Autonomi network yet, so none can be downloaded: the App Store › Models lists them once they are.";
export const LOOKING_FOR_MODELS_TEXT = "Looking for the models the OS lists…";
export const FIRST_RUN_CLOSING =
  "You can change all of this later in Settings › Ant, or switch Ant off there.";

export const downloadingText = (name: string): string =>
  `Downloading ${name} from the Autonomi network: how far it is shows at the foot of this panel.`;

export const modelInstalledText = (name: string): string =>
  `${name} is installed: Ant answers with it.`;
