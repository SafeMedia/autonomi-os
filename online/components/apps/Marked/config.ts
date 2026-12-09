export const CREDITS_PATH = "/CREDITS.md";

export const ANT_KNOWLEDGE_FOLDER = "/System/Ant/";

export const DOCUMENTATION_IMAGES_TEXT =
  "Pictures of the documentation are not loaded from the web.";

export const isAntKnowledgeFile = (path: string): boolean =>
  path.startsWith(ANT_KNOWLEDGE_FOLDER);

export const MARKDOWN_TYPES = [".md", ".markdown", ".txt"];

export const MARKDOWN_FILE_ACCEPT = [...MARKDOWN_TYPES, "text/markdown"].join(
  ","
);
