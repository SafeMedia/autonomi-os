
export const DOWNLOAD_WINDOW = "AutonomiDownload";
export const UPLOAD_FILE_LABEL = "Upload File";
export const DOWNLOAD_FILE_LABEL = "Download File";
export const DOWNLOAD_TITLE = "Download from Autonomi";
export const ADDRESS_LABEL = "Address";
export const ADDRESS_NOTE =
  "A file's address (64 hex digits), an autonomi:// link, a share link to the file, or a private link (ant://manifest/…).";
export const NOT_ADDRESS_TEXT =
  "That is not an Autonomi address: 64 hex digits, an autonomi:// link, a share link to the file, or a private link.";
export const NOT_LINK_TEXT =
  "This link could not be read: part of it may have been lost when it was copied.";
export const DROP_TEXT = "Or drop an Autonomi file here";
export const DROP_NOTE =
  "A .ant file, from this computer or from this OS, holds a file's address or a private file's key; or choose one:";
export const NOT_ANT_TEXT =
  "That is not an Autonomi file (.ant): drop one, or type the file's address.";
export const FOLDER_TEXT =
  "That is a folder: drop an Autonomi file, or choose one.";
export const ONE_FILE_TEXT =
  "One file at a time: the first one dropped is chosen.";
export const UNREADABLE_FILE_TEXT = "The file could not be read.";
export const APP_DATA_FOLDER_TEXT =
  "The OS keeps that folder for itself (AppData): choose another.";
export const COMPUTER_TEXT = "This computer";
export const TYPED_TEXT = "Address typed here";
export const LINK_TEXT = "From the link that opened the OS";
export const PUBLIC_FILE_TEXT =
  "Public file: anyone with its address can read it.";
export const PRIVATE_FILE_TEXT =
  "Private file: read with the key its Autonomi file holds, which the OS keeps with the copy.";
export const NAME_PLACEHOLDER = "By its address and its type, when left empty";
export const SLASH_NAME_TEXT = String.raw`A name cannot hold / or \.`;
export const BAD_NAME_TEXT =
  "That name cannot be used: at most 255 characters, not dots alone, no control characters.";
export const ANT_NAME_TEXT =
  "A file named .ant would be taken for an Autonomi file: give it another name.";
export const ACTIVE_NAME_TEXT =
  "A shortcut or settings file, which the OS acts on, cannot be saved here: give it another name.";
export const DESTINATIONS = ["os", "computer"] as const;
export type Destination = (typeof DESTINATIONS)[number];
export const DESTINATION_LABELS: Readonly<Record<Destination, string>> = {
  computer: "This computer",
  os: "This OS",
};
export const DESTINATION_NOTES: Readonly<Record<Destination, string>> = {
  computer:
    "Saved by the browser on this computer, outside the OS: where you choose in its save dialog, when it has one and the file comes within seconds of your click; else in its downloads.",
  os: "Saved in a folder of this OS with its address (a private file's key), so the OS knows it is on the network as it is: Copy address works, Files to update leaves it alone, and your OS snapshot lists it.",
};
export const CHANGE_FOLDER_LABEL = "Change folder";
export const FOLDER_PICKER_TITLE = "Where to save the file from Autonomi";
export const ANT_PICKER_TITLE = "Choose an Autonomi file (.ant)";
export const CHOOSE_ON_COMPUTER_LABEL = "Choose one on this computer";
export const CHOOSE_IN_OS_LABEL = "Choose one in this OS";
export const DOWNLOAD_LABEL = "Download from Autonomi";
export const CONNECTING_TEXT = "Connecting to the Autonomi network…";
export const LOCATING_TEXT = "Finding the file on the network…";
export const DOWNLOADING_TEXT = "Downloading from the Autonomi network…";
export const SAVING_TEXT = "Saving the file…";
export const NOT_DOWNLOADED_TEXT = "The file could not be downloaded.";
export const NOT_SAVED_TEXT = "The file was not saved.";
export const notSavedText = (error: unknown): string =>
  error instanceof Error && error.message
    ? `The file was not saved: ${error.message.replace(/^Error:\s*/, "").replace(/\.$/, "")}.`
    : NOT_SAVED_TEXT;
export const CANCELLED_TEXT = "The download was cancelled; nothing was saved.";
export const SAVE_CANCELLED_TEXT =
  "The browser's save dialog was cancelled; the file was not saved.";
export const OPEN_FOLDER_LABEL = "Open folder";
export const SIZE_UNKNOWN_TEXT = "Known once the download starts";
export const COPY_SHARE_LINK_LABEL = "Copy share link";
export const LINK_COPIED_TEXT = "Link copied.";
export const LINK_NOT_COPIED_TEXT = "The link could not be copied.";
export const SHARE_LINK_NOTE =
  "The link opens this window at the file, under this name, for anyone.";
