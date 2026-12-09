import { type MouseEvent } from "react";
import { type SiteMakerState } from "components/apps/SiteMaker/useSiteMaker";
import StyledButton from "components/system/Dialogs/StyledButton";
import { insertRule } from "utils/apps/pageEditing";
import { type HeadingLevel } from "utils/apps/pageModel";


const keepFocus = (event: MouseEvent<HTMLButtonElement>): void =>
  event.preventDefault();

const Command: FC<{
  disabled?: boolean;
  label: string;
  onClick: () => void;
  pressed?: boolean;
  title?: string;
}> = ({ disabled = false, label, onClick, pressed, title }) => (
  <StyledButton
    aria-pressed={pressed}
    disabled={disabled}
    onClick={onClick}
    onMouseDown={keepFocus}
    title={title}
  >
    {label}
  </StyledButton>
);

const Toolbar: FC<{ state: SiteMakerState }> = ({ state }) => {
  const { blockKind, marks, open, selection } = state;
  const kindValue =
    blockKind?.kind === "heading" ? String(blockKind.level) : "paragraph";
  const inText =
    blockKind === undefined ||
    blockKind.kind === "code" ||
    blockKind.kind === "html" ||
    blockKind.kind === "cell";
  const top =
    open && selection ? open.page.blocks[selection.start.path[0]] : undefined;

  return (
    <div aria-label="Formatting" className="toolbar row" role="toolbar">
      <select
        aria-label="Block kind"
        disabled={inText}
        onChange={({ target }) =>
          state.setBlock(
            target.value === "paragraph"
              ? "paragraph"
              : (Number(target.value) as HeadingLevel)
          )
        }
        value={kindValue}
      >
        <option value="paragraph">Paragraph</option>
        {[1, 2, 3].map((level) => (
          <option key={level} value={level}>
            {`Heading ${level}`}
          </option>
        ))}
        {blockKind?.kind === "heading" && blockKind.level > 3 && (
          <option
            value={blockKind.level}
          >{`Heading ${blockKind.level}`}</option>
        )}
      </select>
      <Command
        label="Bold"
        onClick={() => state.toggle("bold")}
        pressed={marks.includes("bold")}
        title="Ctrl+B"
      />
      <Command
        label="Italic"
        onClick={() => state.toggle("italic")}
        pressed={marks.includes("italic")}
        title="Ctrl+I"
      />
      <Command
        label="Strikethrough"
        onClick={() => state.toggle("strike")}
        pressed={marks.includes("strike")}
      />
      <Command
        label="Code"
        onClick={() => state.toggle("code")}
        pressed={marks.includes("code")}
      />
      <Command
        label="Link…"
        onClick={() => state.openDialog("link")}
        title="Ctrl+K"
      />
      <Command label="Picture…" onClick={() => state.openDialog("picture")} />
      <Command
        label="Bulleted list"
        onClick={() => state.toggle("bullets")}
        pressed={top?.kind === "list" && !top.ordered}
      />
      <Command
        label="Numbered list"
        onClick={() => state.toggle("numbers")}
        pressed={top?.kind === "list" && top.ordered}
      />
      <Command
        label="Quote"
        onClick={() => state.toggle("quote")}
        pressed={top?.kind === "quote"}
      />
      <Command
        label="Code block"
        onClick={() => state.toggle("codeBlock")}
        pressed={top?.kind === "code"}
      />
      <Command label="Table…" onClick={() => state.openDialog("table")} />
      <Command
        label="Rule"
        onClick={() =>
          state.run((page, range) => insertRule(page, range.start))
        }
      />
      <Command
        disabled={!state.canUndo}
        label="Undo"
        onClick={state.undo}
        title="Ctrl+Z"
      />
      <Command
        disabled={!state.canRedo}
        label="Redo"
        onClick={state.redo}
        title="Ctrl+Shift+Z"
      />
    </div>
  );
};

export default Toolbar;
