
export type Inline =
  | { type: "text"; value: string }
  | { type: "code"; value: string }
  | { children: Inline[]; type: "strong" }
  | { children: Inline[]; type: "em" }
  | { children: Inline[]; href: string; type: "link" };

export type CalloutKind = "caution" | "important" | "note" | "tip" | "unclear" | "warning";

export type Block =
  | { children: Inline[]; depth: 2 | 3 | 4; id: string; type: "heading" }
  | { children: Inline[]; type: "paragraph" }
  | { label: string; lang: string; type: "code"; value: string }
  | { items: Block[][]; ordered: boolean; start: number; tight: boolean; type: "list" }
  | {
      align: ("center" | "left" | "right" | null)[];
      head: Inline[][];
      rows: Inline[][][];
      type: "table";
    }
  | { children: Block[]; kind: CalloutKind; type: "callout" }
  | { children: Block[]; type: "quote" }
  | { type: "rule" };

export type TocEntry = { depth: 2 | 3; id: string; text: string };

export type PageLink = { title: string; url: string };

export type WikiPageSummary = {
  description: string;
  nav: string;
  section: string;
  slug: string;
  title: string;
  url: string;
};

export type WikiPage = WikiPageSummary & {
  blocks: Block[];
  markdownUrl: string;
  next: PageLink | null;
  prev: PageLink | null;
  toc: TocEntry[];
};

export type WikiSection = {
  description: string;
  id: string;
  pages: WikiPageSummary[];
  short: string;
  title: string;
  url: string;
};

export type WikiData = {
  pages: WikiPage[];
  sections: WikiSection[];
  skill: {
    name: string;
    path: string;
    urls: { llms: string; llmsFull: string; skill: string; skillFolder: string; zip: string };
    zip: string;
  };
};
