import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Rnd } from "react-rnd";
import { useTheme } from "styled-components";
import useOpenAppStore from "components/apps/AppStore/useOpenAppStore";
import { readPdfText } from "components/apps/PDF/functions";
import { openSettingsAt } from "components/apps/Settings/settingsOpener";
import {
  noteAntQuestion,
  setAntPanelOpen,
  setAntPhase,
} from "components/system/Ant/activity";
import { AntGlyph } from "components/system/Ant/AntFigure";
import { ANT_Z_INDEX } from "components/system/Ant/StyledAnt";
import { subjectKey, subjectText } from "components/system/Ant/subject";
import useAntSubject from "components/system/Ant/useAntSubject";
import Actions from "components/system/Taskbar/AI/Actions";
import {
  createSession,
  createSummarizer,
  readStream,
  summarize,
  summarizeWithSession,
  toPrompt,
} from "components/system/Taskbar/AI/builtInAI";
import {
  CHATS_FORGOTTEN_EVENT,
  forgetChats,
  keepChat,
  keptChat,
} from "components/system/Taskbar/AI/chats";
import {
  ABOUT_LABEL,
  AI_WORKER,
  CHAT_MENU_LABEL,
  CONVO_STYLE_LABEL,
  DEFAULT_CONVO_STYLE,
  EMPTY_CHAT_TEXT,
  FILES_OFF_LEAD,
  FORGET_CHATS_LABEL,
  GENERATE_RESPONSE,
  INPUT_LABEL,
  INPUT_PLACEHOLDER,
  INSTALL_AGAIN_LABEL,
  MODEL_MISSING_TEXT,
  NEEDS_MODEL_TEXT,
  NEW_CHAT_LABEL,
  NO_FILE_MATCHED_TEXT,
  NOT_READ_LEAD,
  REMOVE_ABOUT_LABEL,
  SEND_LABEL,
  SENT_LABEL,
  SETTINGS_ANT_LABEL,
  STOP_LABEL,
} from "components/system/Taskbar/AI/constants";
import FirstRun from "components/system/Taskbar/AI/FirstRun";
import {
  escapeHtml,
  failureText,
  formatWebLlmProgress,
  messageHtml,
  speakMessage,
  splitThoughts,
  toChatHistory,
} from "components/system/Taskbar/AI/functions";
import {
  BackgroundIcon,
  CopyIcon,
  EditIcon,
  ImageIcon,
  SaveIcon,
  SendFilledIcon,
  SendIcon,
  SpeakIcon,
  StopIcon,
  WarningIcon,
} from "components/system/Taskbar/AI/icons";
import NeedsModel from "components/system/Taskbar/AI/NeedsModel";
import {
  desktopNow,
  PANEL_MIN_SIZE,
  type PanelRect,
  panelRect,
  windowStateOf,
} from "components/system/Taskbar/AI/panelRect";
import Sources from "components/system/Taskbar/AI/Sources";
import StyledAIChat from "components/system/Taskbar/AI/StyledAIChat";
import {
  type TruthModel,
  truthParts,
} from "components/system/Taskbar/AI/truth";
import {
  type AnswerNote,
  type ChatHistory,
  type ConvoStyles,
  type Message,
  type ResponseError,
  type WorkerResponse,
} from "components/system/Taskbar/AI/types";
import useAITransition from "components/system/Taskbar/AI/useAITransition";
import useInstalledModels from "components/system/Taskbar/AI/useInstalledModels";
import rndDefaults, {
  RESIZING_ENABLED,
} from "components/system/Window/RndWindow/rndDefaults";
import { CloseIcon } from "components/system/Window/Titlebar/WindowActionIcons";
import useFocusable from "components/system/Window/useFocusable";
import { useFileSystemActions } from "contexts/fileSystem";
import processDirectory from "contexts/process/directory";
import { useSessionActions, useWindowState } from "contexts/session";
import { useLinkHandler } from "hooks/useLinkHandler";
import { useSnapshots } from "hooks/useSnapshots";
import {
  getAvailability,
  IMAGE_EXPECTATIONS,
  useWindowAI,
} from "hooks/useWindowAI";
import useWorker from "hooks/useWorker";
import Button from "styles/common/Button";
import { chooseModel, workerModelFor } from "utils/apps/modelConfig";
import {
  modelInstaller,
  type ModelInstallSnapshot,
} from "utils/apps/modelInstall";
import { listInstalledModels } from "utils/apps/modelStore";
import { antIndexSnapshot, isAntIndexOn, useAntIndex } from "utils/assistant";
import { contextLine, retrieveAbout } from "utils/assistant/about";
import {
  type AntAction,
  type AntContext,
  nameableApps,
  offerActions,
} from "utils/assistant/actions";
import { OPEN_ANT_EVENT, takeAskedContext } from "utils/assistant/askAnt";
import { antDocsSnapshot, isAntDocsOn } from "utils/assistant/docs";
import {
  composeMessages,
  composeSystem,
  isAntDebugOn,
  trimHistory,
} from "utils/assistant/prompt";
import { type DocRef } from "utils/assistant/retrieve";
import { INTERNET_OFF_TEXT, internetAllowed } from "utils/connections";
import {
  AI_PROMPT_EVENT,
  AI_TITLE,
  AI_WINDOW_ID,
  DESKTOP_PATH,
  PREVENT_SCROLL,
  SAVE_PATH,
} from "utils/constants";
import {
  bufferToBlob,
  canvasToBuffer,
  clsx,
  getExtension,
  getMimeType,
  haltEvent,
  label,
  loadFiles,
  pxToNum,
} from "utils/functions";
import {
  isComposingKey,
  isKeyboardNavigating,
  restoreFocus,
  whenFocusLost,
} from "utils/keyboard";
import { getSettings, useSettings, useSettingsLoaded } from "utils/settings";


type AIChatProps = {
  firstRun?: boolean;
  toggleAI: () => void;
};

type Session = {
  controller: AbortController;
  imageInput: boolean;
  session: Promise<LanguageModel>;
};

const GENERATE_COMMAND = /^generate:(.+)$/is;
const SUMMARIZE_COMMAND = /^summarize:\s*(\/.+)$/i;
const SUPPORTED_IMAGE_TYPES = /^image\/(?:avif|bmp|gif|jpeg|png|webp)$/;
const MARKED_LIB = "/Program Files/Marked/marked.min.js";
const MAX_WEB_LLM_SUMMARIZE_LENGTH = 8000;
const NOTHING_TO_SUMMARIZE = "There's no text I can summarize in that file.";
const CONVO_STYLES: readonly { name: string; style: ConvoStyles }[] = [
  { name: "Creative", style: "creative" },
  { name: "Balanced", style: "balanced" },
  { name: "Precise", style: "precise" },
];
const NO_INSTALL: ModelInstallSnapshot = {};

const subscribeInstall = (listener: () => void): (() => void) =>
  modelInstaller().subscribe(listener);
const installSnapshot = (): ModelInstallSnapshot =>
  modelInstaller().getSnapshot();
const noInstall = (): ModelInstallSnapshot => NO_INSTALL;

const withSummarizer = async (
  summarizer: Summarizer | undefined,
  run: () => Promise<void>
): Promise<void> => {
  try {
    await run();
  } finally {
    summarizer?.destroy();
  }
};

const getDroppedFilePaths = (dataTransfer: DataTransfer): unknown => {
  try {
    return JSON.parse(
      dataTransfer.getData("application/json") || "[]"
    ) as unknown;
  } catch {
    // empty
  }

  return [];
};

const writeClipboardText = (text: string): boolean => {
  try {
    navigator.clipboard?.writeText(text);
  } catch {
    return false;
  }

  return true;
};

const transferCanvasToWorker = (
  canvas: HTMLCanvasElement,
  worker: React.RefObject<undefined | Worker>,
  id: number,
  imagePrompt: string
): void => {
  try {
    const offscreenCanvas = canvas.transferControlToOffscreen();

    worker.current?.postMessage({ id, imagePrompt, offscreenCanvas }, [
      offscreenCanvas,
    ]);
  } catch {
    // empty
  }
};

const markdownCache = new Map<string, string>();

const formatMarkdown = (
  markdown: string,
  markedLoaded: boolean,
  cache = true
): string => {
  const cachedHtml = markdownCache.get(markdown);

  if (cachedHtml !== undefined) return cachedHtml;
  if (!markedLoaded || !window.marked) return escapeHtml(markdown);

  const html = messageHtml(window.marked.parse(markdown, { breaks: true }));

  if (cache) markdownCache.set(markdown, html);

  return html;
};

const htmlToText = (html: string): string =>
  new DOMParser().parseFromString(html, "text/html").body.textContent || "";

const isSupportedImage = ({ type }: Blob): boolean =>
  SUPPORTED_IMAGE_TYPES.test(type);

const holdFrames = (hold: boolean): void =>
  document.querySelectorAll("iframe").forEach((iframe) => {
    // eslint-disable-next-line no-param-reassign
    iframe.style.pointerEvents = hold ? "none" : "";
  });

const appTitle = (pid?: string): string | undefined =>
  pid ? processDirectory[pid]?.title || undefined : undefined;

const BlobImage: FC<{ blob: Blob }> = ({ blob }) => {
  const [src, setSrc] = useState("");

  useEffect(() => {
    const url = URL.createObjectURL(blob);

    // eslint-disable-next-line react/set-state-in-effect -- The object URL lives only as long as this blob is shown
    setSrc(url);

    return () => URL.revokeObjectURL(url);
  }, [blob]);

  // eslint-disable-next-line unicorn/no-null
  return src ? <img alt="Attachment" src={src} /> : null;
};

const AIChat: FC<AIChatProps> = ({ firstRun = false, toggleAI }) => {
  const {
    colors: { taskbar: taskbarColor },
  } = useTheme();
  const aiTransition = useAITransition();
  const [convoStyle, setConvoStyle] = useState(DEFAULT_CONVO_STYLE);
  const [primaryColor, secondaryColor, tertiaryColor] =
    taskbarColor.ai[convoStyle];
  const [promptText, setPromptText] = useState("");
  const [attachments, setAttachments] = useState<Blob[]>([]);
  const textAreaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const sectionRef = useRef<HTMLDivElement>(null);
  const typing = promptText.length > 0 || attachments.length > 0;
  const [conversation, setConversation] = useState<Message[]>(() =>
    getSettings().antRememberChats ? keptChat() : []
  );
  const latestMessage = conversation[conversation.length - 1];
  const lastAiMessageIndex =
    conversation.length -
    [...conversation].reverse().findIndex(({ type }) => type === "ai") -
    1;
  const [responding, setResponding] = useState(false);
  const [responseError, setResponseError] = useState<ResponseError>();
  const [responseReason, setResponseReason] = useState<string>();
  const [progressMessage, setProgressMessage] = useState("");
  const [markedLoaded, setMarkedLoaded] = useState(false);
  const {
    antBuiltIn,
    antChip,
    antDocs,
    antFiles,
    antModel,
    antPlace,
    antRememberChats,
  } = useSettings();
  const windowAI = useWindowAI();
  const builtInAllowed = antBuiltIn && windowAI !== "unavailable";
  const { loaded: modelsRead, models } = useInstalledModels();
  const builtInAI = builtInAllowed && modelsRead && models.length === 0;
  const needsModel = !builtInAllowed && modelsRead && models.length === 0;
  const settingsRead = useSettingsLoaded();
  const filesOff = settingsRead && !antFiles;
  const openAppStore = useOpenAppStore();
  // eslint-disable-next-line react/hook-use-state
  const [welcoming] = useState(firstRun);
  const [imageAvailable, setImageAvailable] = useState(false);
  const imageInput = builtInAI && imageAvailable;
  const requestCountRef = useRef(0);
  const requestIdRef = useRef(0);
  const answerRef = useRef<{
    actions: AntAction[];
    docs: DocRef[];
    id: number;
    note?: AnswerNote;
    sources: string[];
  }>(undefined);
  const notReadToldRef = useRef(false);
  const requestAbortRef = useRef<AbortController>(undefined);
  const sessionRef = useRef<Session>(undefined);
  const subject = useAntSubject();
  const shownKey = subject ? subjectKey(subject) : "";
  const [removedKey, setRemovedKey] = useState("");
  const [frontKey, setFrontKey] = useState(shownKey);

  if (frontKey !== shownKey) {
    setFrontKey(shownKey);
    setRemovedKey("");
  }

  const chip =
    antChip && subject && shownKey !== removedKey ? subject : undefined;
  const antIndex = useAntIndex();
  const installState = useSyncExternalStore(
    subscribeInstall,
    installSnapshot,
    noInstall
  );
  const [docsSnapshotDate, setDocsSnapshotDate] = useState<string>();
  const usedModel = chooseModel(models, antModel);
  const installing = installState.active;
  let truthModel: TruthModel = { kind: "none" };

  if (usedModel) {
    truthModel = { kind: "model", name: usedModel.manifest.name };
  } else if (installing) {
    truthModel = {
      kind: "installing",
      name: installing.name,
      percent: Math.floor(
        (100 * installing.progress.bytesDone) /
          Math.max(1, installing.progress.totalBytes)
      ),
    };
  } else if (builtInAllowed) truthModel = { kind: "builtIn" };

  const truth = truthParts({
    docs: antDocs ? docsSnapshotDate : false,
    ...(antFiles && { files: antIndex.files }),
    model: truthModel,
  });
  const updateResponse = (id: number, text: string): void => {
    if (id !== requestIdRef.current) return;

    setAntPhase("talking");
    setProgressMessage("");
    setConversation((messages) => {
      const lastMessage = messages[messages.length - 1];

      if (lastMessage?.type === "ai" && !lastMessage.withCanvas) {
        return [...messages.slice(0, -1), { ...lastMessage, text }];
      }

      const answer =
        answerRef.current?.id === id ? answerRef.current : undefined;

      return [
        ...messages,
        {
          ...(answer &&
            answer.actions.length > 0 && { actions: answer.actions }),
          ...(answer && answer.docs.length > 0 && { docs: answer.docs }),
          ...(answer?.note && { note: answer.note }),
          ...(answer &&
            answer.sources.length > 0 && { sources: answer.sources }),
          text,
          type: "ai",
        },
      ];
    });
  };
  const finishResponse = (
    id: number,
    error?: ResponseError,
    reason?: string
  ): void => {
    if (id !== requestIdRef.current) return;

    requestIdRef.current = 0;
    setAntPhase("idle");
    setProgressMessage("");
    setResponding(false);
    if (error) {
      setResponseError(error);
      setResponseReason(reason);
    }
  };
  const onWorkerMessage = ({ data }: MessageEvent<WorkerResponse>): void => {
    if ("progress" in data) {
      setProgressMessage(formatWebLlmProgress(data.progress));
    } else if ("text" in data) updateResponse(data.id, data.text);
    else finishResponse(data.id, data.error, data.reason);
  };
  const aiWorker = useWorker(AI_WORKER, onWorkerMessage);
  const cancelResponse = (): void => {
    const id = requestIdRef.current;

    if (!id) return;

    requestIdRef.current = 0;
    requestAbortRef.current?.abort();
    aiWorker.current?.postMessage({ cancel: id });
    setAntPhase("idle");
    setProgressMessage("");
    setResponding(false);
  };
  const resetSession = (): void => {
    sessionRef.current?.controller.abort();
    sessionRef.current = undefined;
  };
  const getSession = (
    history: ChatHistory,
    withImages: boolean,
    system: string
  ): Promise<LanguageModel> => {
    if (sessionRef.current && withImages && !sessionRef.current.imageInput) {
      resetSession();
    }

    if (!sessionRef.current) {
      const controller = new AbortController();
      const session = createSession(
        convoStyle,
        withImages,
        history,
        controller.signal,
        setProgressMessage,
        system
      );

      sessionRef.current = { controller, imageInput: withImages, session };
      session.catch(() => {
        if (sessionRef.current?.session === session) {
          sessionRef.current = undefined;
        }
      });
    }

    return sessionRef.current.session;
  };
  const [hiddenThoughts, setHiddenThoughts] = useState<number[]>([]);
  const toggleThought = (index: number): void => {
    setHiddenThoughts((prevHiddenThoughts) => {
      if (prevHiddenThoughts.includes(index)) {
        return prevHiddenThoughts.filter((i) => i !== index);
      }

      return [...prevHiddenThoughts, index];
    });
  };
  // eslint-disable-next-line react/hook-use-state
  const [canvases] = useState(() => new Map<number, HTMLCanvasElement>());
  const newTopic = (): void => {
    cancelResponse();
    resetSession();
    markdownCache.clear();
    canvases.clear();
    notReadToldRef.current = false;
    setConversation([]);
    setHiddenThoughts([]);
    setResponseError(undefined);
  };
  const [chatMenu, setChatMenu] = useState(false);
  const chatMenuButtonRef = useRef<HTMLButtonElement>(null);
  const forgetButtonRef = useRef<HTMLButtonElement>(null);
  const closeChatMenu = (): void => {
    setChatMenu(false);
    chatMenuButtonRef.current?.focus(PREVENT_SCROLL);
  };
  const forgetAll = (): void => {
    setChatMenu(false);
    forgetChats();
    textAreaRef.current?.focus(PREVENT_SCROLL);
  };
  const changeConvoStyle = (newConvoStyle: ConvoStyles): void => {
    if (convoStyle !== newConvoStyle) {
      newTopic();
      setConvoStyle(newConvoStyle);
      textAreaRef.current?.focus(PREVENT_SCROLL);
    }
  };
  const [containerElement, setContainerElement] =
    useState<HTMLElement | null>();
  const [inFront, setInFront] = useState(false);

  useEffect(() => {
    whenFocusLost(() => {
      const textArea = textAreaRef.current;

      (textArea?.disabled ? textArea.closest("section") : textArea)?.focus(
        PREVENT_SCROLL
      );
    });
    // eslint-disable-next-line react/exhaustive-effect-dependencies
  }, [responding, responseError, removedKey]);
  const { removeFromStack, setWallpaper, setWindowStates } =
    useSessionActions();
  const { zIndex, ...focusableProps } = useFocusable(
    AI_WINDOW_ID,
    undefined,
    containerElement
  );
  const closeAI = (returnFocus = true): void => {
    if (returnFocus) restoreFocus(undefined, containerElement);
    toggleAI();
    removeFromStack(AI_WINDOW_ID);
  };
  const windowState = useWindowState(AI_WINDOW_ID);
  const [rect, setRect] = useState(() =>
    panelRect(windowState, antPlace, desktopNow())
  );
  const keepRect = (next: PanelRect): void => {
    const kept = panelRect(windowStateOf(next), antPlace, desktopNow());

    setRect(kept);
    setWindowStates((currentWindowStates) => ({
      ...currentWindowStates,
      [AI_WINDOW_ID]: windowStateOf(kept),
    }));
  };
  const [copiedIndex, setCopiedIndex] = useState(-1);
  const autoSizeText = (): void => {
    const textArea = textAreaRef.current;

    if (!textArea) return;

    textArea.style.height = "auto";
    textArea.style.height = `${textArea.scrollHeight}px`;
  };
  const clearPrompt = (): void => {
    if (textAreaRef.current) textAreaRef.current.value = "";
    setPromptText("");
    autoSizeText();
  };
  const { exists, readFile, stat } = useFileSystemActions();
  const readDocument = async (path: string): Promise<string> => {
    if (!(await exists(path)) || (await stat(path)).isDirectory()) return "";

    const contents = await readFile(path);
    const extension = getExtension(path);

    if (extension === ".pdf") return readPdfText(contents);
    if (![".htm", ".html", ".whtml"].includes(extension)) {
      return contents.toString();
    }

    const { body } = new DOMParser().parseFromString(
      contents.toString(),
      "text/html"
    );

    body
      .querySelectorAll("noscript, script, style, template")
      .forEach((element) => element.remove());

    return body.textContent || "";
  };
  const sendRequest = async (messages: Message[]): Promise<void> => {
    const { context, images = [], text } = messages[messages.length - 1];
    const history = messages.slice(0, -1);
    const imagePrompt = GENERATE_COMMAND.exec(text)?.[1].trim();
    const [, documentPath] = SUMMARIZE_COMMAND.exec(text) || [];
    const controller = new AbortController();
    const { signal } = controller;
    const id = ++requestCountRef.current;
    const onText = (newText: string): void => updateResponse(id, newText);

    if (imagePrompt && !internetAllowed()) {
      setConversation([...messages, { text: INTERNET_OFF_TEXT, type: "ai" }]);

      return;
    }

    noteAntQuestion();
    requestIdRef.current = id;
    requestAbortRef.current = controller;
    setResponding(true);
    setResponseError(undefined);

    if (imagePrompt) {
      resetSession();
      setConversation([
        ...messages,
        { text: imagePrompt, type: "ai", withCanvas: true },
      ]);

      return;
    }

    const respond = async (): Promise<void> => {
      const model = workerModelFor(
        await listInstalledModels(),
        getSettings().antModel
      );
      const builtIn =
        !model && getSettings().antBuiltIn && windowAI !== "unavailable";

      if (builtIn && documentPath) {
        resetSession();

        const summarizer = await createSummarizer(signal, setProgressMessage);

        await withSummarizer(summarizer, async () => {
          const documentText = await readDocument(documentPath);

          setProgressMessage("");

          if (!documentText) onText(NOTHING_TO_SUMMARIZE);
          else if (summarizer) {
            await summarize(summarizer, documentText, signal, onText);
          } else {
            await summarizeWithSession(
              await getSession(toChatHistory(history), false, composeSystem()),
              documentText,
              signal,
              onText
            );
          }
        });

        finishResponse(id);

        return;
      }

      const debug = isAntDebugOn();

      if (!builtIn && !model && !debug) {
        onText(NEEDS_MODEL_TEXT);
        finishResponse(id);

        return;
      }

      const documentText = documentPath ? await readDocument(documentPath) : "";

      if (documentPath && !documentText) {
        onText(NOTHING_TO_SUMMARIZE);
        finishResponse(id);

        return;
      }

      const filesOn = !documentText && isAntIndexOn();
      const docsOn = !documentText && isAntDocsOn();
      const retrieval =
        filesOn || docsOn
          ? await retrieveAbout(
              text,
              { docs: docsOn, files: filesOn },
              context?.file
            )
          : undefined;

      if (signal.aborted) return;

      const {
        docs,
        messages: sent,
        sources,
        system,
      } = composeMessages({
        ...(!documentText &&
          context && {
            context: contextLine({
              app: context.name ?? appTitle(context.app),
              file: context.file,
            }),
          }),
        history: toChatHistory(history),
        question: documentText
          ? `Summarize:\n\n${documentText.slice(0, MAX_WEB_LLM_SUMMARIZE_LENGTH)}`
          : text,
        retrieval,
      });
      const actions = documentPath
        ? []
        : offerActions({
            apps: nameableApps(processDirectory),
            context,
            filesOn,
            matched: retrieval?.matched,
            question: text,
            sources,
          });

      if (debug) {
        const question = messages.length - 1;

        setConversation((current) =>
          current.map((message, index) =>
            index === question && message.type === "user"
              ? { ...message, sent: { actions, docs, sources, system } }
              : message
          )
        );
      }

      if (!builtIn && !model) {
        onText(NEEDS_MODEL_TEXT);
        finishResponse(id);

        return;
      }

      let note: AnswerNote | undefined;

      if (!documentText && !filesOn && !notReadToldRef.current) {
        notReadToldRef.current = true;
        note = "not-read";
      } else if (
        filesOn &&
        !retrieval?.passages.some(({ source }) => source === "files") &&
        ["ready", "scanning"].includes(antIndexSnapshot().status)
      ) {
        note = "no-match";
      }

      answerRef.current = {
        actions,
        docs,
        id,
        ...(note && { note }),
        sources,
      };

      if (builtIn) {
        resetSession();

        const session = await getSession(
          trimHistory(toChatHistory(history)),
          images.length > 0,
          system
        );

        setProgressMessage("");
        await readStream(
          session.promptStreaming(toPrompt(text, images), { signal }),
          onText
        );
        finishResponse(id);
      } else {
        aiWorker.current?.postMessage({
          id,
          messages: sent,
          model,
          style: convoStyle,
        });
      }
    };

    try {
      await respond();
    } catch (error) {
      if (!signal.aborted) {
        console.error("Failed to create response.", error);
        finishResponse(
          id,
          (error as Error).name === "QuotaExceededError" ? "context" : "failed"
        );
      }
    }
  };
  const submitPrompt = (
    text: string,
    images: Blob[],
    history: Message[],
    context?: AntContext
  ): void => {
    const messages: Message[] = [
      ...history,
      {
        ...(context && { context }),
        ...(images.length > 0 && { images }),
        text,
        type: "user",
      },
    ];

    setConversation(messages);
    sendRequest(messages);
  };
  const addUserPrompt = (): void => {
    const text = promptText.trim();

    if (responding || (!text && attachments.length === 0)) return;

    submitPrompt(
      text,
      attachments,
      conversation,
      chip && {
        app: chip.pid,
        ...(chip.file && { file: chip.file }),
        name: chip.app,
      }
    );
    (textAreaRef.current as HTMLTextAreaElement).value = "";
    setPromptText("");
    setAttachments([]);
  };
  const retry = (): void => {
    const messages =
      latestMessage?.type === "ai" ? conversation.slice(0, -1) : conversation;

    if (messages.length === 0) return;

    setConversation(messages);
    sendRequest(messages);
  };
  const addImages = (images: Blob[]): void => {
    const supportedImages = images.filter(isSupportedImage);

    if (supportedImages.length > 0) {
      setAttachments((currentImages) => [...currentImages, ...supportedImages]);
    }
  };
  const dropImages = async ({
    dataTransfer,
  }: React.DragEvent<HTMLElement>): Promise<void> => {
    const filePaths = getDroppedFilePaths(dataTransfer);

    addImages([...dataTransfer.files]);

    if (Array.isArray(filePaths)) {
      addImages(
        await Promise.all(
          (filePaths as string[])
            .filter((filePath) =>
              SUPPORTED_IMAGE_TYPES.test(getMimeType(filePath))
            )
            .map(async (filePath) =>
              bufferToBlob(await readFile(filePath), getMimeType(filePath))
            )
        )
      );
    }
  };
  const openLink = useLinkHandler();
  const onConversationClick = ({
    nativeEvent,
    target,
  }: React.MouseEvent<HTMLElement>): void => {
    const link = (target as HTMLElement).closest("a");

    if (link) {
      openLink(nativeEvent, link.href, link.pathname, link.textContent || "");
    }
  };
  const { createSnapshot } = useSnapshots();
  const saveCanvasImage = async (
    index: number,
    saveName: string,
    savePath: string
  ): Promise<string> => {
    const canvas = canvases.get(index);

    if (canvas) {
      return createSnapshot(
        `${saveName}.png`,
        canvasToBuffer(canvas),
        undefined,
        false,
        savePath
      );
    }

    return "";
  };

  useEffect(() => {
    textAreaRef.current?.focus(PREVENT_SCROLL);
    loadFiles([MARKED_LIB]).then(() => setMarkedLoaded(true));
  }, []);

  useEffect(() => {
    setAntPanelOpen(true);

    return () => setAntPanelOpen(false);
  }, []);

  useEffect(() => {
    if (settingsRead && antRememberChats && !responding) {
      keepChat(conversation);
    }
  }, [antRememberChats, conversation, responding, settingsRead]);

  useEffect(() => {
    window.addEventListener(CHATS_FORGOTTEN_EVENT, newTopic);

    return () => window.removeEventListener(CHATS_FORGOTTEN_EVENT, newTopic);
  }, [newTopic]);

  useEffect(() => {
    if (chatMenu) forgetButtonRef.current?.focus(PREVENT_SCROLL);
  }, [chatMenu]);

  useEffect(() => {
    let current = true;

    antDocsSnapshot().then((snapshot) => {
      if (current) setDocsSnapshotDate(snapshot?.date);
    });

    return () => {
      current = false;
    };
  }, []);

  useEffect(() => {
    const focusInput = (): void => textAreaRef.current?.focus(PREVENT_SCROLL);

    window.addEventListener(OPEN_ANT_EVENT, focusInput);

    return () => window.removeEventListener(OPEN_ANT_EVENT, focusInput);
  }, []);

  useEffect(
    () => () => {
      requestAbortRef.current?.abort();
      resetSession();
      markdownCache.clear();
    },
    [resetSession]
  );

  useEffect(() => {
    if (builtInAI) {
      getAvailability(IMAGE_EXPECTATIONS).then((availability) =>
        setImageAvailable(availability !== "unavailable")
      );
    }
  }, [builtInAI]);

  useEffect(() => {
    const keepOnDesktop = (): void =>
      setRect((current) =>
        panelRect(windowStateOf(current), antPlace, desktopNow())
      );

    window.addEventListener("resize", keepOnDesktop);

    return () => window.removeEventListener("resize", keepOnDesktop);
  }, [antPlace]);

  useEffect(() => {
    if (conversation.length > 0 || responseError) {
      requestAnimationFrame(() => {
        sectionRef.current?.scrollTo({
          behavior: "smooth",
          top: sectionRef.current.scrollHeight,
        });
        autoSizeText();
      });
    }
  }, [autoSizeText, conversation, responseError]);

  useEffect(() => {
    requestAnimationFrame(autoSizeText);
    // eslint-disable-next-line react/exhaustive-effect-dependencies
  }, [attachments, autoSizeText]);

  useEffect(() => {
    let timer = 0;
    const runInitialPrompt = (): void => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        const prompt = window.initialAiPrompt;

        if (!prompt) return;

        const context = takeAskedContext();

        window.initialAiPrompt = "";
        newTopic();
        submitPrompt(prompt, [], [], context);
        textAreaRef.current?.focus(PREVENT_SCROLL);
      }, 0);
    };

    runInitialPrompt();
    window.addEventListener(AI_PROMPT_EVENT, runInitialPrompt);

    return () => {
      window.clearTimeout(timer);
      window.removeEventListener(AI_PROMPT_EVENT, runInitialPrompt);
    };
  }, [newTopic, submitPrompt]);

  return (
    <Rnd
      cancel="button, select"
      dragHandleClassName="ant-titlebar"
      enableResizing={RESIZING_ENABLED}
      minHeight={PANEL_MIN_SIZE.height}
      minWidth={PANEL_MIN_SIZE.width}
      onDragStart={() => holdFrames(true)}
      onDragStop={(_event, { x, y }) => {
        holdFrames(false);
        keepRect({ ...rect, x, y });
      }}
      onMouseDown={(event) => {
        if (!containerElement?.contains(event.target as Node)) {
          event.preventDefault();
          containerElement?.focus(PREVENT_SCROLL);
        }
      }}
      onResizeStart={() => holdFrames(true)}
      onResizeStop={(_event, _direction, { style }, _delta, { x, y }) => {
        holdFrames(false);
        keepRect({
          height: pxToNum(style.height),
          width: pxToNum(style.width),
          x,
          y,
        });
      }}
      position={{ x: rect.x, y: rect.y }}
      resizeHandleStyles={rndDefaults.resizeHandleStyles}
      size={{ height: rect.height, width: rect.width }}
      style={{ zIndex: inFront ? ANT_Z_INDEX + 1 : zIndex }}
    >
      <StyledAIChat
        ref={setContainerElement}
        $primaryColor={primaryColor}
        $secondaryColor={secondaryColor}
        $tertiaryColor={tertiaryColor}
        aria-label={AI_TITLE}
        id={AI_WINDOW_ID}
        onBlur={({ currentTarget, relatedTarget }) => {
          if (!currentTarget.contains(relatedTarget)) setInFront(false);
        }}
        onFocus={() => setInFront(true)}
        onKeyDown={(event) => {
          if (
            event.key !== "Escape" ||
            event.defaultPrevented ||
            isComposingKey(event.nativeEvent)
          ) {
            return;
          }

          event.preventDefault();

          if (event.target === textAreaRef.current && promptText) {
            clearPrompt();
          } else {
            closeAI();
          }
        }}
        role="dialog"
        {...(imageInput && {
          onDragOver: haltEvent,
          onDrop: (event) => {
            haltEvent(event);
            dropImages(event);
          },
        })}
        {...aiTransition}
        {...focusableProps}
      >
        <div className="header ant-titlebar">
          <header>
            <AntGlyph />
            {AI_TITLE}
          </header>
          <div className="tools">
            <button className="new-topic" onClick={newTopic} type="button">
              {NEW_CHAT_LABEL}
            </button>
            {antRememberChats && (
              <div
                className="chat-menu"
                onBlur={({ currentTarget, relatedTarget }) => {
                  if (!currentTarget.contains(relatedTarget)) {
                    setChatMenu(false);
                  }
                }}
              >
                <button
                  ref={chatMenuButtonRef}
                  aria-expanded={chatMenu}
                  aria-haspopup="menu"
                  aria-label={CHAT_MENU_LABEL}
                  className="chat-menu-button"
                  onClick={() => setChatMenu((open) => !open)}
                  onKeyDown={(event) => {
                    if (event.key === "Escape" && chatMenu) {
                      event.preventDefault();
                      closeChatMenu();
                    }
                  }}
                  title={CHAT_MENU_LABEL}
                  type="button"
                >
                  ▾
                </button>
                {chatMenu && (
                  <div
                    aria-label={CHAT_MENU_LABEL}
                    className="menu"
                    onKeyDown={(event) => {
                      if (event.key === "Escape") {
                        event.preventDefault();
                        closeChatMenu();
                      }
                    }}
                    role="menu"
                    tabIndex={-1}
                  >
                    <button
                      ref={forgetButtonRef}
                      className="forget"
                      onClick={forgetAll}
                      role="menuitem"
                      type="button"
                    >
                      {FORGET_CHATS_LABEL}
                    </button>
                  </div>
                )}
              </div>
            )}
            <select
              aria-label={CONVO_STYLE_LABEL}
              className="convo-style"
              onChange={({ target }) =>
                changeConvoStyle(target.value as ConvoStyles)
              }
              title={CONVO_STYLE_LABEL}
              value={convoStyle}
            >
              {CONVO_STYLES.map(({ name, style }) => (
                <option key={style} value={style}>
                  {name}
                </option>
              ))}
            </select>
          </div>
          <nav>
            <Button
              className="close"
              onClick={() => closeAI(isKeyboardNavigating())}
              {...label("Close")}
            >
              <CloseIcon />
            </Button>
          </nav>
        </div>
        {chip && (
          <p className="about">
            <span className="about-label">{ABOUT_LABEL}</span>
            <span className="chip" title={chip.file ?? chip.app}>
              <span className="chip-text">{subjectText(chip)}</span>
              <button
                aria-label={REMOVE_ABOUT_LABEL}
                className="chip-remove"
                onClick={() => setRemovedKey(subjectKey(chip))}
                title={REMOVE_ABOUT_LABEL}
                type="button"
              >
                ×
              </button>
            </span>
          </p>
        )}
        <section ref={sectionRef} className="body">
          {welcoming && <FirstRun />}
          {needsModel && !welcoming && <NeedsModel />}
          {filesOff && !welcoming && (
            <p className="files-off" role="note">
              {FILES_OFF_LEAD}
              <button
                className="link"
                onClick={() => openSettingsAt("Ant")}
                type="button"
              >
                {SETTINGS_ANT_LABEL}
              </button>
            </p>
          )}
          {conversation.length === 0 && (
            <p className="empty">{EMPTY_CHAT_TEXT}</p>
          )}
          { }
          <div className="reply-status" role="status">
            {!responding &&
            latestMessage?.type === "ai" &&
            !latestMessage.withCanvas
              ? htmlToText(
                  formatMarkdown(
                    splitThoughts(latestMessage.text).answer,
                    markedLoaded
                  )
                )
              : ""}
          </div>
          {/* eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions */}
          <div className="conversation" onClick={onConversationClick}>
            {conversation.map(
              (
                {
                  actions,
                  docs,
                  images,
                  note,
                  sent,
                  sources,
                  text,
                  type,
                  withCanvas,
                },
                index
              ) => {
                const isLast = index === conversation.length - 1;
                const isResponding = responding && isLast;
                const { answer, thinking, thoughts } =
                  type === "ai" && !withCanvas
                    ? splitThoughts(text)
                    : { answer: text };
                const showThoughts =
                  Boolean(thoughts) && !hiddenThoughts.includes(index);
                const canToggleThoughts =
                  Boolean(thoughts) && !(thinking && isResponding);

                return (
                  // eslint-disable-next-line react/no-array-index-key
                  <div key={index} className={type}>
                    {(index === 0 || conversation[index - 1].type !== type) && (
                      <span className="speaker">
                        {type === "user" ? "You" : AI_TITLE}
                      </span>
                    )}
                    {(thinking || thoughts) && (
                      <button
                        className={clsx({
                          thinking: true,
                          "thinking-responding": !canToggleThoughts,
                        })}
                        type="button"
                        {...(canToggleThoughts && {
                          "aria-expanded": showThoughts,
                          onClick: () => toggleThought(index),
                        })}
                      >
                        {thinking && isResponding ? "Thinking..." : "Thoughts"}
                      </button>
                    )}
                    {showThoughts && (
                      <div
                        // eslint-disable-next-line react/no-danger
                        dangerouslySetInnerHTML={{
                          __html: formatMarkdown(
                            thoughts as string,
                            markedLoaded,
                            !isResponding
                          ),
                        }}
                        className="thoughts markdown"
                      />
                    )}
                    {(answer || withCanvas) && (
                      <div
                        // eslint-disable-next-line react/no-danger
                        dangerouslySetInnerHTML={{
                          __html: withCanvas
                            ? GENERATE_RESPONSE
                            : type === "ai"
                              ? formatMarkdown(
                                  answer,
                                  markedLoaded,
                                  !isResponding
                                )
                              : escapeHtml(answer),
                        }}
                        className={clsx({
                          markdown: type === "ai",
                          message: true,
                        })}
                      />
                    )}
                    {type === "user" && sent && (
                      <details className="ant-sent">
                        <summary>{SENT_LABEL}</summary>
                        {(sent.sources.length > 0 || sent.docs.length > 0) && (
                          <Sources docs={sent.docs} paths={sent.sources} />
                        )}
                        {sent.actions.length > 0 && (
                          <Actions actions={sent.actions} />
                        )}
                        <pre>{sent.system}</pre>
                      </details>
                    )}
                    {type === "ai" &&
                      ((sources && sources.length > 0) ||
                        (docs && docs.length > 0)) && (
                        <Sources docs={docs} paths={sources ?? []} />
                      )}
                    {type === "ai" && actions && actions.length > 0 && (
                      <Actions actions={actions} />
                    )}
                    {type === "ai" && note === "no-match" && (
                      <p className="ant-note">{NO_FILE_MATCHED_TEXT}</p>
                    )}
                    {type === "ai" && note === "not-read" && (
                      <p className="ant-note">
                        {NOT_READ_LEAD}
                        <button
                          className="link"
                          onClick={() => openSettingsAt("Ant")}
                          type="button"
                        >
                          {SETTINGS_ANT_LABEL}
                        </button>
                      </p>
                    )}
                    {images && (
                      <div className="images">
                        {images.map((image, imageIndex) => (
                          // eslint-disable-next-line react/no-array-index-key
                          <BlobImage key={imageIndex} blob={image} />
                        ))}
                      </div>
                    )}
                    <div
                      className={clsx({
                        controls: true,
                        hidden: isResponding && !withCanvas,
                        invisible: responding && Boolean(withCanvas),
                        last: index === lastAiMessageIndex,
                      })}
                    >
                      <button
                        className="control"
                        onClick={() => {
                          if (writeClipboardText(answer)) {
                            setCopiedIndex(index);
                            setTimeout(() => setCopiedIndex(-1), 5000);
                          }
                        }}
                        type="button"
                        {...label(copiedIndex === index ? "Copied" : "Copy")}
                      >
                        <CopyIcon />
                      </button>
                      {type === "user" && (
                        <button
                          className="control"
                          onClick={() => {
                            if (textAreaRef.current) {
                              textAreaRef.current.value = text;
                              textAreaRef.current.focus(PREVENT_SCROLL);
                              setPromptText(text);
                              setAttachments(images || []);
                            }
                          }}
                          type="button"
                          {...label("Edit")}
                        >
                          <EditIcon />
                        </button>
                      )}
                      {"speechSynthesis" in window && type === "ai" && (
                        <button
                          className="control"
                          onClick={() =>
                            speakMessage(
                              htmlToText(formatMarkdown(answer, markedLoaded))
                            )
                          }
                          type="button"
                          {...label("Read aloud")}
                        >
                          <SpeakIcon />
                        </button>
                      )}
                      {type === "ai" && withCanvas && (
                        <>
                          <button
                            className="control"
                            onClick={() =>
                              saveCanvasImage(index, text, DESKTOP_PATH)
                            }
                            type="button"
                            {...label("Save")}
                          >
                            <SaveIcon />
                          </button>
                          <button
                            className="control"
                            onClick={() =>
                              saveCanvasImage(index, text, SAVE_PATH).then(
                                (newFileName) =>
                                  setWallpaper(`${SAVE_PATH}/${newFileName}`)
                              )
                            }
                            type="button"
                            {...label("Set as background")}
                          >
                            <BackgroundIcon />
                          </button>
                        </>
                      )}
                    </div>
                    {withCanvas && (
                      <div
                        className={clsx({
                          generating: isResponding,
                          "image-container": true,
                        })}
                      >
                        <canvas
                          ref={(canvas) => {
                            if (
                              !(canvas instanceof HTMLCanvasElement) ||
                              canvases.get(index) === canvas
                            ) {
                              return;
                            }

                            canvases.set(index, canvas);

                            transferCanvasToWorker(
                              canvas,
                              aiWorker,
                              requestIdRef.current,
                              text
                            );
                          }}
                          aria-label={text}
                          height={512}
                          role="img"
                          width={512}
                        />
                        <div className="prompt">&quot;{text}&quot;</div>
                        <div className="powered-by">
                          <div>Powered by Stable Diffusion 1.5</div>
                        </div>
                      </div>
                    )}
                  </div>
                );
              }
            )}
            {responseError === "missing" && (
              <div className="failed-session">
                <WarningIcon />
                {MODEL_MISSING_TEXT}
                <button
                  onClick={() => openAppStore({ section: "models" })}
                  type="button"
                >
                  {INSTALL_AGAIN_LABEL}
                </button>
              </div>
            )}
            {responseError && responseError !== "missing" && (
              <div className="failed-session">
                <WarningIcon />
                <span className="failure-text">
                  {failureText(responseError, responseReason)}
                </span>
                <button
                  onClick={responseError === "context" ? newTopic : retry}
                  type="button"
                >
                  {responseError === "context"
                    ? "Let's start over."
                    : "Try again."}
                </button>
              </div>
            )}
          </div>
        </section>
        <footer>
          {responding && progressMessage && (
            <p className="progress" role="status">
              {progressMessage}
            </p>
          )}
          {attachments.length > 0 && (
            <ol className="attachments">
              {attachments.map((image, index) => (
                // eslint-disable-next-line react/no-array-index-key
                <li key={index}>
                  <BlobImage blob={image} />
                  <button
                    className="remove"
                    onClick={() =>
                      setAttachments((currentImages) =>
                        currentImages.filter((_, i) => i !== index)
                      )
                    }
                    type="button"
                    {...label("Remove image")}
                  >
                    <CloseIcon />
                  </button>
                </li>
              ))}
            </ol>
          )}
          <div className="composer">
            <textarea
              ref={textAreaRef}
              aria-label={INPUT_LABEL}
              disabled={responseError === "context"}
              onBlur={autoSizeText}
              onChange={(event) => {
                setPromptText(event.target.value);
                autoSizeText();
              }}
              onFocus={autoSizeText}
              onKeyDown={(event) => {
                if (
                  event.key === "Enter" &&
                  !event.shiftKey &&
                  !isComposingKey(event.nativeEvent)
                ) {
                  event.preventDefault();
                  addUserPrompt();
                }

                autoSizeText();
              }}
              onPaste={({ clipboardData }) => {
                if (imageInput) addImages([...clipboardData.files]);
              }}
              placeholder={INPUT_PLACEHOLDER}
              rows={1}
            />
            {imageInput && (
              <>
                <button
                  className="add-image"
                  onClick={() => fileInputRef.current?.click()}
                  type="button"
                  {...label("Add an image")}
                >
                  <ImageIcon />
                </button>
                <input
                  ref={fileInputRef}
                  accept="image/*"
                  onChange={({ target: { files } }) => {
                    addImages([...(files || [])]);
                    if (fileInputRef.current) fileInputRef.current.value = "";
                  }}
                  tabIndex={-1}
                  type="file"
                  aria-hidden
                  hidden
                  multiple
                />
              </>
            )}
            {responding ? (
              <button
                aria-label={STOP_LABEL}
                className="stop"
                disabled={Boolean(progressMessage)}
                onClick={cancelResponse}
                title={STOP_LABEL}
                type="button"
              >
                <StopIcon />
                Stop
              </button>
            ) : (
              <button
                aria-disabled={!typing || undefined}
                className="submit"
                {...(typing && {
                  onClick: addUserPrompt,
                })}
                type="button"
                {...label(SEND_LABEL)}
              >
                {typing ? <SendFilledIcon /> : <SendIcon />}
              </button>
            )}
          </div>
          <p className="truth">
            <span className="part">{truth[0]}</span>
            <span className="separator"> · </span>
            <span className="part">{truth[1]}</span>
          </p>
        </footer>
      </StyledAIChat>
    </Rnd>
  );
};

export default AIChat;
