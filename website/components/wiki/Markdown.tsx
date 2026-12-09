import Link from "next/link";
import { Fragment, type ReactNode } from "react";

import { CommandBox } from "@/components/CommandBox";
import type { Block, CalloutKind, Inline } from "@/lib/wiki-types";

import styles from "./Wiki.module.css";

const SHELL = new Set(["sh", "shell", "bash", "zsh", "console"]);

const CALLOUT_TITLES: Record<CalloutKind, string> = {
  caution: "Caution",
  important: "Important",
  note: "Note",
  tip: "Tip",
  unclear: "Not confirmed",
  warning: "Warning",
};

const isSitePage = (href: string) =>
  href.startsWith("/") && !href.startsWith("//") && !href.startsWith("/autonomi-os") && !/\.[a-z0-9]+(?:#.*)?$/i.test(href.split("#")[0]);

function textOf(nodes: Inline[]): string {
  return nodes.map((node) => ("value" in node ? node.value : textOf(node.children))).join("");
}

function Inlines({ nodes }: { nodes: Inline[] }) {
  return (
    <>
      {nodes.map((node, i) => {
        switch (node.type) {
          case "text":
            return <Fragment key={i}>{node.value}</Fragment>;
          case "code":
            return <code key={i}>{node.value}</code>;
          case "strong":
            return (
              <strong key={i}>
                <Inlines nodes={node.children} />
              </strong>
            );
          case "em":
            return (
              <em key={i}>
                <Inlines nodes={node.children} />
              </em>
            );
          case "link":
            return isSitePage(node.href) ? (
              <Link key={i} href={node.href}>
                <Inlines nodes={node.children} />
              </Link>
            ) : (
              <a key={i} href={node.href}>
                <Inlines nodes={node.children} />
              </a>
            );
        }
      })}
    </>
  );
}

function ListItem({ blocks, tight }: { blocks: Block[]; tight: boolean }) {
  if (tight && blocks[0]?.type === "paragraph") {
    return (
      <li>
        <Inlines nodes={blocks[0].children} />
        <Blocks blocks={blocks.slice(1)} />
      </li>
    );
  }
  return (
    <li>
      <Blocks blocks={blocks} />
    </li>
  );
}

function BlockView({ block }: { block: Block }): ReactNode {
  switch (block.type) {
    case "heading": {
      const Tag = `h${block.depth}` as "h2" | "h3" | "h4";
      return (
        <Tag id={block.id} className={styles.heading}>
          <Inlines nodes={block.children} />
          <a className={styles.anchor} href={`#${block.id}`} aria-label={`Link to this section: ${textOf(block.children)}`}>
            #
          </a>
        </Tag>
      );
    }
    case "paragraph":
      return (
        <p>
          <Inlines nodes={block.children} />
        </p>
      );
    case "code": {
      const label = block.label || (SHELL.has(block.lang) ? "command" : block.lang ? `${block.lang} code` : "code");
      return (
        <CommandBox
          code={block.value}
          label={label}
          showLabel={Boolean(block.label)}
          prompt={SHELL.has(block.lang)}
          wrap={block.lang === "text"}
        />
      );
    }
    case "list": {
      const items = block.items.map((item, i) => <ListItem key={i} blocks={item} tight={block.tight} />);
      return block.ordered ? (
        <ol className={styles.list} start={block.start === 1 ? undefined : block.start}>
          {items}
        </ol>
      ) : (
        <ul className={styles.list}>{items}</ul>
      );
    }
    case "table":
      return (
        <div className={styles.tableWrap} role="region" aria-label="Table" tabIndex={0}>
          <table className={`${styles.table} ${block.head.length >= 3 ? styles.tableWide : ""}`}>
            <thead>
              <tr>
                {block.head.map((cell, i) => (
                  <th key={i} scope="col" style={block.align[i] ? { textAlign: block.align[i] ?? undefined } : undefined}>
                    <Inlines nodes={cell} />
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {block.rows.map((row, r) => (
                <tr key={r}>
                  {row.map((cell, i) => (
                    <td key={i} style={block.align[i] ? { textAlign: block.align[i] ?? undefined } : undefined}>
                      <Inlines nodes={cell} />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    case "callout":
      return (
        <aside className={`${styles.callout} ${styles[`callout-${block.kind}`] ?? ""}`}>
          <p className={styles.calloutTitle}>{CALLOUT_TITLES[block.kind]}</p>
          <Blocks blocks={block.children} />
        </aside>
      );
    case "quote":
      return (
        <blockquote className={styles.quote}>
          <Blocks blocks={block.children} />
        </blockquote>
      );
    case "rule":
      return <hr className={styles.rule} />;
  }
}

export function Blocks({ blocks }: { blocks: Block[] }) {
  return (
    <>
      {blocks.map((block, i) => (
        <BlockView key={i} block={block} />
      ))}
    </>
  );
}
