import { memo, useState } from "react";
import { MAX_TAG_LENGTH, MAX_TAGS, normalizeTags } from "apps/autotube/catalog";
import { CloseIcon } from "apps/autotube/icons";


type TagInputProps = {
  disabled?: boolean;
  id: string;
  onChange: (tags: string[]) => void;
  tags: readonly string[];
};

const TagInput: FC<TagInputProps> = ({
  disabled = false,
  id,
  onChange,
  tags,
}) => {
  const [typed, setTyped] = useState("");
  const add = (text: string): void => {
    onChange(normalizeTags([...tags, ...text.split(",")]));
    setTyped("");
  };

  return (
    <div className="tag-input">
      {tags.map((tag) => (
        <span key={tag} className="chip tag-chip">
          {tag}
          <button
            aria-label={`Remove the tag ${tag}`}
            className="chip-remove"
            disabled={disabled}
            onClick={() => onChange(tags.filter((other) => other !== tag))}
            type="button"
          >
            <CloseIcon />
          </button>
        </span>
      ))}
      <input
        disabled={disabled || tags.length >= MAX_TAGS}
        id={id}
        maxLength={MAX_TAG_LENGTH * 2}
        onBlur={() => {
          if (typed.trim()) add(typed);
        }}
        onChange={({ target }) => {
          if (target.value.includes(",")) {
            add(target.value);
          } else {
            setTyped(target.value);
          }
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            if (typed.trim()) add(typed);
          } else if (event.key === "Backspace" && !typed && tags.length > 0) {
            onChange(tags.slice(0, -1));
          }
        }}
        placeholder={tags.length >= MAX_TAGS ? "" : "Add a tag"}
        spellCheck={false}
        type="text"
        value={typed}
      />
    </div>
  );
};

export default memo(TagInput);
