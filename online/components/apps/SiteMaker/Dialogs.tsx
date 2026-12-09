import { type ChangeEvent, useId, useRef, useState } from "react";
import { headingSlug } from "components/apps/AutonomiBrowser/functions";
import { ADDRESS_INPUT_PROPS } from "components/apps/FileExplorer/AddressBar";
import { type SiteMakerState } from "components/apps/SiteMaker/useSiteMaker";
import useFilePicker from "components/system/Dialogs/FilePicker/useFilePicker";
import StyledButton from "components/system/Dialogs/StyledButton";
import { useFileSystemActions } from "contexts/fileSystem";
import { autonomiAddressOf, autonomiLink } from "utils/apps/autonomiLinks";
import {
  inlinePicture,
  networkPicture,
  NOT_A_PICTURE_TEXT,
  NOT_ADDRESS_TEXT,
  pageSizeProblem,
  PICTURE_READ_FAILED_TEXT,
  pictureWarning,
} from "utils/apps/pagePictures";


export const LINK_NOTE =
  "A link to a file of the OS, or a relative link, does not work on the network: the page's readers have neither. Link to a file on Autonomi by its address, to a heading of this page, or to a web page.";
export const NOT_WEB_TEXT = "A web address starts with https://.";
export const NEEDS_TEXT_TEXT = "Give the link a text.";
export const NO_HEADINGS_TEXT = "This page has no heading to link to yet.";
export const PICTURE_NOTE =
  "A picture of this computer or of the OS goes into the page itself, so the page shows it at once; one on the Autonomi network is fetched by its address when the page is read.";
export const ALT_HINT = "What the picture shows, for whoever cannot see it.";

const PICTURE_TYPES = [".gif", ".jpeg", ".jpg", ".png", ".svg", ".webp"];
const PICTURE_ACCEPT =
  "image/png,image/jpeg,image/webp,image/gif,image/svg+xml";
const PICTURES_FOLDER = "/Users/Public/Pictures";

type LinkKind = "autonomi" | "heading" | "web";

const kindOfHref = (href?: string): LinkKind =>
  href === undefined || autonomiAddressOf(href)
    ? "autonomi"
    : href.startsWith("#")
      ? "heading"
      : "web";

const LinkDialog: FC<{ state: SiteMakerState }> = ({ state }) => {
  const ids = useId();
  const { link, text: selected } = state.linkInPlace;
  const needsText = !link && selected === "";
  const [kind, setKind] = useState<LinkKind>(kindOfHref(link?.href));
  const [text, setText] = useState("");
  const [address, setAddress] = useState(
    link && kindOfHref(link.href) !== "heading" ? link.href : ""
  );
  const [heading, setHeading] = useState(
    state.headings.find((each) => `#${headingSlug(each)}` === link?.href) ??
      state.headings[0] ??
      ""
  );
  const [problem, setProblem] = useState<string>();

  const insert = (): void => {
    let href: string;

    if (kind === "autonomi") {
      const found = autonomiAddressOf(address);

      if (!found) {
        setProblem(NOT_ADDRESS_TEXT);
        return;
      }

      href = autonomiLink(found);
    } else if (kind === "heading") {
      if (!heading) {
        setProblem(NO_HEADINGS_TEXT);
        return;
      }

      href = `#${headingSlug(heading)}`;
    } else {
      let url: undefined | URL;

      try {
        url = new URL(address.trim());
      } catch {
        url = undefined;
      }

      if (url?.protocol !== "https:") {
        setProblem(NOT_WEB_TEXT);
        return;
      }

      href = url.href;
    }

    if (needsText && text.trim() === "") {
      setProblem(NEEDS_TEXT_TEXT);
      return;
    }

    state.insertLink({ href }, text.trim());
  };

  return (
    <div aria-label="Link" className="dialog" role="dialog">
      <label htmlFor={`${ids}-kind`}>Where it leads</label>
      <select
        id={`${ids}-kind`}
        onChange={({ target }) => setKind(target.value as LinkKind)}
        value={kind}
      >
        <option value="autonomi">A file on Autonomi</option>
        <option value="heading">A heading of this page</option>
        <option value="web">A web page</option>
      </select>
      {kind === "autonomi" && (
        <>
          <label htmlFor={`${ids}-address`}>Autonomi address</label>
          <input
            className="address"
            id={`${ids}-address`}
            onChange={({ target }) => setAddress(target.value)}
            placeholder="Autonomi Address"
            type="text"
            value={address}
            {...ADDRESS_INPUT_PROPS}
          />
        </>
      )}
      {kind === "heading" && (
        <>
          <label htmlFor={`${ids}-heading`}>Heading</label>
          <select
            id={`${ids}-heading`}
            onChange={({ target }) => setHeading(target.value)}
            value={heading}
          >
            {state.headings.map((each) => (
              <option key={each} value={each}>
                {each}
              </option>
            ))}
          </select>
        </>
      )}
      {kind === "web" && (
        <>
          <label htmlFor={`${ids}-web`}>Web address</label>
          <input
            className="address"
            id={`${ids}-web`}
            onChange={({ target }) => setAddress(target.value)}
            placeholder="https://"
            spellCheck={false}
            type="url"
            value={address}
          />
        </>
      )}
      {needsText && (
        <>
          <label htmlFor={`${ids}-text`}>Text</label>
          <input
            id={`${ids}-text`}
            onChange={({ target }) => setText(target.value)}
            type="text"
            value={text}
          />
        </>
      )}
      <p className="muted wide">{LINK_NOTE}</p>
      {problem && (
        <p className="problem wide" role="alert">
          {problem}
        </p>
      )}
      <div className="row wide">
        <StyledButton onClick={insert}>Insert link</StyledButton>
        {link && (
          <StyledButton onClick={() => state.insertLink(undefined, "")}>
            Remove link
          </StyledButton>
        )}
        <StyledButton onClick={state.closeDialog}>Cancel</StyledButton>
      </div>
    </div>
  );
};

const PictureDialog: FC<{ state: SiteMakerState }> = ({ state }) => {
  const ids = useId();
  const fs = useFileSystemActions();
  const pickFile = useFilePicker();
  const fileInput = useRef<HTMLInputElement>(null);
  const osButton = useRef<HTMLButtonElement>(null);
  const [alt, setAlt] = useState("");
  const [address, setAddress] = useState("");
  const [problem, setProblem] = useState<string>();

  const place = (bytes: Uint8Array): boolean => {
    const image = inlinePicture(bytes, alt.trim());

    if (!image) {
      setProblem(NOT_A_PICTURE_TEXT);
      return false;
    }

    const tooLarge = pageSizeProblem(
      Buffer.byteLength(state.markdown, "utf8") +
        image.src.length +
        alt.length +
        8
    );

    if (tooLarge) {
      setProblem(tooLarge);
      return false;
    }

    state.insertPicture(image);
    state.say(pictureWarning(bytes.length));

    return true;
  };

  const fromOs = async (): Promise<void> => {
    const [path] =
      (await pickFile({
        directory: PICTURES_FOLDER,
        mode: "open",
        title: "Choose a picture",
        types: PICTURE_TYPES,
      })) ?? [];
    let placed = false;

    if (path) {
      try {
        placed = place(new Uint8Array(await fs.readFile(path)));
      } catch {
        setProblem(PICTURE_READ_FAILED_TEXT);
      }
    }

    if (!placed) osButton.current?.focus({ preventScroll: true });
  };

  const fromComputer = async (
    event: ChangeEvent<HTMLInputElement>
  ): Promise<void> => {
    const [file] = event.target.files ?? [];

    if (fileInput.current) fileInput.current.value = "";
    if (!file) return;

    try {
      place(new Uint8Array(await file.arrayBuffer()));
    } catch {
      setProblem(PICTURE_READ_FAILED_TEXT);
    }
  };

  const fromAddress = (): void => {
    const image = networkPicture(address, alt.trim());

    if (!image) {
      setProblem(NOT_ADDRESS_TEXT);
      return;
    }

    state.insertPicture(image);
  };

  return (
    <div aria-label="Picture" className="dialog" role="dialog">
      <label htmlFor={`${ids}-alt`}>Alternative text</label>
      <input
        id={`${ids}-alt`}
        onChange={({ target }) => setAlt(target.value)}
        placeholder={ALT_HINT}
        type="text"
        value={alt}
      />
      <label htmlFor={`${ids}-address`}>Autonomi address</label>
      <div className="row">
        <input
          className="address"
          id={`${ids}-address`}
          onChange={({ target }) => setAddress(target.value)}
          placeholder="Autonomi Address"
          style={{ flex: 1 }}
          type="text"
          value={address}
          {...ADDRESS_INPUT_PROPS}
        />
        <StyledButton disabled={address.trim() === ""} onClick={fromAddress}>
          Insert from Autonomi
        </StyledButton>
      </div>
      <p className="muted wide">{PICTURE_NOTE}</p>
      {problem && (
        <p className="problem wide" role="alert">
          {problem}
        </p>
      )}
      <div className="row wide">
        <StyledButton
          ref={osButton}
          onClick={() => {
            fromOs().catch(() => setProblem(PICTURE_READ_FAILED_TEXT));
          }}
        >
          Choose a file of the OS…
        </StyledButton>
        <StyledButton onClick={() => fileInput.current?.click()}>
          Choose a file of this computer…
        </StyledButton>
        <input
          ref={fileInput}
          accept={PICTURE_ACCEPT}
          aria-label="Picture file"
          onChange={(event) => {
            fromComputer(event).catch(() =>
              setProblem(PICTURE_READ_FAILED_TEXT)
            );
          }}
          type="file"
          hidden
        />
        <StyledButton onClick={state.closeDialog}>Cancel</StyledButton>
      </div>
    </div>
  );
};

const TableDialog: FC<{ state: SiteMakerState }> = ({ state }) => {
  const ids = useId();
  const [columns, setColumns] = useState(3);
  const [rows, setRows] = useState(2);

  return (
    <div aria-label="Table" className="dialog" role="dialog">
      <label htmlFor={`${ids}-columns`}>Columns</label>
      <input
        id={`${ids}-columns`}
        max={20}
        min={1}
        onChange={({ target }) => setColumns(Number(target.value))}
        type="number"
        value={columns}
      />
      <label htmlFor={`${ids}-rows`}>Rows under the header</label>
      <input
        id={`${ids}-rows`}
        max={100}
        min={0}
        onChange={({ target }) => setRows(Number(target.value))}
        type="number"
        value={rows}
      />
      <div className="row wide">
        <StyledButton onClick={() => state.insertTableOf(columns, rows)}>
          Insert table
        </StyledButton>
        <StyledButton onClick={state.closeDialog}>Cancel</StyledButton>
      </div>
    </div>
  );
};

const Dialogs: FC<{ state: SiteMakerState }> = ({ state }) => {
  switch (state.dialog) {
    case "link":
      return <LinkDialog state={state} />;
    case "picture":
      return <PictureDialog state={state} />;
    case "table":
      return <TableDialog state={state} />;
    default:
      // eslint-disable-next-line unicorn/no-null
      return null;
  }
};

export default Dialogs;
