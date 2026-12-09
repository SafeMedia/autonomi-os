import { useId } from "react";
import {
  draftDefaults,
  type DraftField,
  keyOf,
  type KindDraft,
  kindPath,
  newDraftField,
} from "components/apps/CatalogCrafter/customKinds";
import { DEFAULT_KIND_ICON } from "components/apps/CatalogCrafter/kinds";
import { type CatalogCrafterState } from "components/apps/CatalogCrafter/useCatalogCrafter";
import StyledButton from "components/system/Dialogs/StyledButton";
import Icon from "styles/common/Icon";


export const KIND_EDITOR_NOTE =
  "A catalog of this kind carries the kind's definition in its file, so any OS opens it with these fields and an app reads it without the crafter. An app ships a kind of its own by putting a kind file in Documents/Catalogs/Kinds, or a catalog carrying its definition, which the crafter offers to keep.";
export const NO_KIND_FIELDS_TEXT =
  "No fields of its own yet. Every item has a title, description, tags, source, type, size and picture already; add what this kind needs besides, a year or a rating, say.";

const KindEditor: FC<{ state: CatalogCrafterState }> = ({ state }) => {
  const ids = useId();
  const draft = state.kindDraft as KindDraft;
  const defaults = draftDefaults(draft);
  const set = (patch: Partial<KindDraft>): void => state.changeKind(patch);
  const setField = (id: string, patch: Partial<DraftField>): void =>
    set({
      fields: draft.fields.map((field) =>
        field.id === id ? { ...field, ...patch } : field
      ),
    });
  const moveField = (id: string, by: -1 | 1): void => {
    const at = draft.fields.findIndex((field) => field.id === id);
    const to = at + by;

    if (at === -1 || to < 0 || to >= draft.fields.length) return;

    const fields = [...draft.fields];

    [fields[at], fields[to]] = [fields[to], fields[at]];
    set({ fields });
  };

  return (
    <div className="editor">
      <header>
        <div className="title">
          <Icon alt="" imgSize={32} src={draft.icon ?? DEFAULT_KIND_ICON} />
          <input
            aria-label="Kind name"
            onChange={({ target }) => set({ name: target.value })}
            placeholder="The kind's name: Recipes"
            type="text"
            value={draft.name}
          />
        </div>
        <p className="muted">
          {draft.existing
            ? `A kind of yours · ${kindPath({ kind: draft.existing })}`
            : "A new kind of catalog"}
          {defaults.id && ` · id ${defaults.id}`}
        </p>
        <div className="row">
          <StyledButton onClick={state.saveKind}>Save kind</StyledButton>
          {draft.existing && (
            <StyledButton onClick={state.deleteKind}>Delete kind</StyledButton>
          )}
          <StyledButton onClick={state.cancelKind}>Cancel</StyledButton>
        </div>
      </header>
      <div className="fields">
        <label htmlFor={`${ids}-item`}>One item is a</label>
        <input
          id={`${ids}-item`}
          onChange={({ target }) => set({ itemName: target.value })}
          placeholder="recipe"
          type="text"
          value={draft.itemName}
        />
        <label htmlFor={`${ids}-items`}>Several are</label>
        <input
          id={`${ids}-items`}
          onChange={({ target }) => set({ itemNamePlural: target.value })}
          placeholder={defaults.itemNamePlural || "recipes"}
          type="text"
          value={draft.itemNamePlural}
        />
        <label htmlFor={`${ids}-itemsKey`}>Items&apos; field in the file</label>
        <input
          id={`${ids}-itemsKey`}
          onChange={({ target }) => set({ itemsKey: target.value })}
          placeholder={defaults.itemsKey}
          spellCheck={false}
          type="text"
          value={draft.itemsKey}
        />
        <label htmlFor={`${ids}-imageKey`}>Picture&apos;s field</label>
        <input
          id={`${ids}-imageKey`}
          onChange={({ target }) => set({ imageKey: target.value })}
          placeholder={defaults.imageKey}
          spellCheck={false}
          type="text"
          value={draft.imageKey}
        />
        <label htmlFor={`${ids}-icon`}>Icon</label>
        <div className="picture">
          {draft.icon && <img alt="" src={draft.icon} />}
          <span id={`${ids}-icon`}>
            {draft.icon ? "Your picture" : "The crafter's"}
          </span>
          <StyledButton onClick={state.pickKindIcon}>
            Choose picture…
          </StyledButton>
          {draft.icon && (
            <StyledButton onClick={() => set({ icon: undefined })}>
              Remove
            </StyledButton>
          )}
        </div>
        <label htmlFor={`${ids}-app`}>Opens in</label>
        <div className="row">
          <input
            aria-label="The app's name"
            id={`${ids}-app`}
            onChange={({ target }) => set({ appName: target.value })}
            placeholder="The app's name, or blank"
            style={{ flex: 1 }}
            type="text"
            value={draft.appName}
          />
          <input
            aria-label="The app's process id"
            onChange={({ target }) => set({ appPid: target.value })}
            placeholder="Its process id: app-<pack id> for a pack"
            spellCheck={false}
            style={{ flex: 1 }}
            type="text"
            value={draft.appPid}
          />
        </div>
        <label htmlFor={`${ids}-folder`}>Files are picked from</label>
        <input
          id={`${ids}-folder`}
          onChange={({ target }) => set({ folder: target.value })}
          spellCheck={false}
          type="text"
          value={draft.folder}
        />
      </div>
      <section className="kind-fields">
        <div className="row">
          <h3>The kind&apos;s own fields</h3>
          <StyledButton
            onClick={() => set({ fields: [...draft.fields, newDraftField()] })}
          >
            Add field
          </StyledButton>
        </div>
        {draft.fields.length === 0 ? (
          <p className="muted">{NO_KIND_FIELDS_TEXT}</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Label</th>
                <th>Key in the file</th>
                <th>Type</th>
                <th>Choices (comma-separated)</th>
                <th>Placeholder</th>
                <th aria-label="Actions" />
              </tr>
            </thead>
            <tbody>
              {draft.fields.map((field, index) => (
                <tr key={field.id}>
                  <td>
                    <input
                      aria-label={`Field ${index + 1} label`}
                      onChange={({ target }) =>
                        setField(field.id, { label: target.value })
                      }
                      placeholder="Servings"
                      type="text"
                      value={field.label}
                    />
                  </td>
                  <td>
                    <input
                      aria-label={`Field ${index + 1} key`}
                      onChange={({ target }) =>
                        setField(field.id, { key: target.value })
                      }
                      placeholder={keyOf(field.label) || "servings"}
                      spellCheck={false}
                      type="text"
                      value={field.key}
                    />
                  </td>
                  <td>
                    <select
                      aria-label={`Field ${index + 1} type`}
                      onChange={({ target }) =>
                        setField(field.id, {
                          type: target.value === "number" ? "number" : "text",
                        })
                      }
                      value={field.type}
                    >
                      <option value="text">Text</option>
                      <option value="number">Number</option>
                    </select>
                  </td>
                  <td>
                    <input
                      aria-label={`Field ${index + 1} choices`}
                      onChange={({ target }) =>
                        setField(field.id, { optionsText: target.value })
                      }
                      placeholder="starter, main, dessert"
                      type="text"
                      value={field.optionsText}
                    />
                  </td>
                  <td>
                    <input
                      aria-label={`Field ${index + 1} placeholder`}
                      onChange={({ target }) =>
                        setField(field.id, { placeholder: target.value })
                      }
                      type="text"
                      value={field.placeholder}
                    />
                  </td>
                  <td className="actions">
                    <div className="row">
                      <StyledButton onClick={() => moveField(field.id, -1)}>
                        Up
                      </StyledButton>
                      <StyledButton onClick={() => moveField(field.id, 1)}>
                        Down
                      </StyledButton>
                      <StyledButton
                        onClick={() =>
                          set({
                            fields: draft.fields.filter(
                              ({ id }) => id !== field.id
                            ),
                          })
                        }
                      >
                        Remove
                      </StyledButton>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
      <p className="muted">{KIND_EDITOR_NOTE}</p>
    </div>
  );
};

export default KindEditor;
