import { useEffect, useRef, useState } from "react";
import {
  AUTONOMI_BROWSER_NOTICE_TITLE,
  scrollToFragment,
} from "components/apps/AutonomiBrowser/functions";
import {
  type FollowLink,
  MarkdownPage,
} from "components/apps/AutonomiBrowser/PageView";
import { usePagePictures } from "components/apps/AutonomiBrowser/useAutonomiPage";
import { openInBrowserTab } from "components/apps/Settings/connectionsNotice";
import Dialogs from "components/apps/SiteMaker/Dialogs";
import Publishing from "components/apps/SiteMaker/Publishing";
import StyledSiteMaker from "components/apps/SiteMaker/StyledSiteMaker";
import Toolbar from "components/apps/SiteMaker/Toolbar";
import usePublishing from "components/apps/SiteMaker/usePublishing";
import useSiteMaker, {
  type ListedPage,
  NO_PAGES_TEXT,
  NO_SITES_TEXT,
  type SiteMakerHost,
  type SiteMakerState,
  UNSAVED_TEXT,
  type View,
} from "components/apps/SiteMaker/useSiteMaker";
import StyledButton from "components/system/Dialogs/StyledButton";
import { getFormattedSize } from "utils/functions";


export type SiteMakerProps = SiteMakerHost;

export const WELCOME_TEXT =
  "Choose a site on the left and a page of it to edit, start a page with New page, make a site with New site, or open a Markdown file from anywhere with Open…. A site is a folder of Documents/Websites; a page is written in Markdown and shown by the Autonomi Browser, and its first heading is its title.";
export const SITES_LABEL = "Sites";
export const NEW_SITE_LABEL = "New site";
export const NEW_PAGE_LABEL = "New page";
export const SITE_NAME_LABEL = "Site name";
export const CREATE_LABEL = "Create";
export const LOOSE_PAGES_LABEL = "Pages in no site";
export const pagesText = (count: number): string =>
  count === 0 ? "No pages" : `${count} ${count === 1 ? "page" : "pages"}`;
export const LOADING_TEXT = "Loading the page renderer…";
export const UPLOAD_LABEL = "Upload to Autonomi";
export const UPLOAD_TITLE =
  "Uploads this version of the page: its address always shows exactly this version.";
export const PUBLISH_LABEL = "Publish as upgradable website";
export const PUBLISH_TITLE =
  "Publishes the page at an address of your own that you can move to each new version: share it once, and readers always get the newest.";
export const PUBLISH_AGAIN_LABEL = "Publish a new version";
export const PUBLISH_AGAIN_TITLE =
  "Moves your upgradable address to the page as it is now: its address stays the same.";

const VIEWS: readonly [View, string][] = [
  ["design", "Design"],
  ["preview", "Preview"],
  ["markdown", "Markdown"],
];

const NO_PICTURES: readonly string[] = [];

const Editor: FC<{
  onOpen: SiteMakerHost["onOpen"];
  state: SiteMakerState;
}> = ({ onOpen, state }) => {
  const publishing = usePublishing(state, onOpen);
  const { open, surfaceRef } = state;
  const pictures = usePagePictures(
    state.preview?.autonomiImages ?? NO_PICTURES
  );
  const followPreviewLink: FollowLink = (link, _event, article) => {
    if (link.kind === "autonomi") {
      onOpen(link.address, link.name);
    } else if (link.kind === "fragment") {
      scrollToFragment(article, link.fragment);
    } else if (link.kind === "web") {
      openInBrowserTab(link.url, AUTONOMI_BROWSER_NOTICE_TITLE);
    }
  };

  if (!state.ready) {
    return (
      <div className="editor">
        <p className="welcome">{LOADING_TEXT}</p>
      </div>
    );
  }

  if (!open) {
    return (
      <div className="editor">
        <p className="welcome">{WELCOME_TEXT}</p>
      </div>
    );
  }

  const size = Buffer.byteLength(state.markdown, "utf8");
  const busy = publishing.busy || publishing.flow.busy || publishing.flow.held;
  const upgradable = Boolean(open.record?.lasting);

  return (
    <div className="editor">
      <header>
        <div className="row">
          <StyledButton
            disabled={!open.dirty && Boolean(open.path)}
            onClick={state.save}
          >
            Save
          </StyledButton>
          <StyledButton onClick={state.saveAs}>Save as…</StyledButton>
          <StyledButton
            disabled={busy}
            onClick={publishing.upload}
            title={UPLOAD_TITLE}
          >
            {UPLOAD_LABEL}
          </StyledButton>
          <StyledButton
            disabled={busy}
            onClick={publishing.publish}
            title={upgradable ? PUBLISH_AGAIN_TITLE : PUBLISH_TITLE}
          >
            {upgradable ? PUBLISH_AGAIN_LABEL : PUBLISH_LABEL}
          </StyledButton>
          {publishing.busy && (
            <StyledButton onClick={publishing.cancel}>Cancel</StyledButton>
          )}
          <div aria-label="View" className="row views" role="group">
            {VIEWS.map(([view, label]) => (
              <StyledButton
                key={view}
                aria-pressed={state.view === view}
                onClick={() => state.setView(view)}
              >
                {label}
              </StyledButton>
            ))}
          </div>
        </div>
        <p className="muted">
          {open.path || "Not saved yet"}
          {` · ${getFormattedSize(size)}`}
          {open.dirty && ` · ${UNSAVED_TEXT}`}
        </p>
        {state.view === "design" && <Toolbar state={state} />}
      </header>
      <Publishing publishing={publishing} state={state} />
      {state.view === "design" && <Dialogs state={state} />}
      <div className="page">
        <div
          ref={surfaceRef}
          aria-label="Page"
          aria-multiline="true"
          className="surface"
          hidden={state.view !== "design"}
          onClick={state.onSurfaceClick}
          onInput={state.onSurfaceInput}
          onKeyDown={state.onSurfaceKeyDown}
          onPaste={state.onSurfacePaste}
          role="textbox"
          tabIndex={0}
          contentEditable
          spellCheck
          suppressContentEditableWarning
        />
        {state.view === "preview" && state.preview && (
          <MarkdownPage
            className="preview"
            html={state.preview.html}
            images={pictures}
            label="Preview"
            onLink={followPreviewLink}
            tabIndex={-1}
          />
        )}
        {state.view === "markdown" && (
          <textarea
            aria-label="Markdown"
            className="source"
            onChange={({ target }) => state.setSource(target.value)}
            spellCheck={false}
            value={state.source}
          />
        )}
      </div>
    </div>
  );
};

type PageRowsProps = {
  empty?: string;
  pages: ListedPage[];
  state: SiteMakerState;
};

const PageRows: FC<PageRowsProps> = ({ empty, pages, state }) => (
  <ul aria-label="Pages">
    {pages.length === 0 && empty && <li className="empty">{empty}</li>}
    {pages.map((page) => (
      <li key={page.path}>
        <button
          aria-current={state.open?.path === page.path ? "true" : undefined}
          onClick={() => {
            state.openPage(page.path).catch(() => {
              // empty
            });
          }}
          type="button"
        >
          <span className="name">{page.title || page.name}</span>
          <span className="where">{page.name}</span>
        </button>
      </li>
    ))}
  </ul>
);

const Sites: FC<{ state: SiteMakerState }> = ({ state }) => {
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState("");
  const nameRef = useRef<HTMLInputElement>(null);
  const { site } = state;
  const loose = state.pages.filter(({ folder }) => folder === "");
  const stopNaming = (): void => {
    setNaming(false);
    setName("");
  };

  useEffect(() => {
    if (naming) nameRef.current?.focus();
  }, [naming]);

  return (
    <>
      { }
      <div aria-label="Breadcrumb" className="crumbs" role="navigation">
        {site === undefined ? (
          <span aria-current="page">{SITES_LABEL}</span>
        ) : (
          <>
            <button
              className="crumb"
              onClick={() => state.openSite()}
              type="button"
            >
              {SITES_LABEL}
            </button>
            <span aria-hidden="true">›</span>
            <span aria-current="page">{site}</span>
          </>
        )}
      </div>
      <div className="toolbar row">
        {site === undefined ? (
          <StyledButton onClick={() => setNaming(true)}>
            {NEW_SITE_LABEL}
          </StyledButton>
        ) : (
          <StyledButton onClick={state.newPage}>{NEW_PAGE_LABEL}</StyledButton>
        )}
        <StyledButton onClick={state.openOther}>Open…</StyledButton>
        <StyledButton onClick={state.refresh}>Refresh</StyledButton>
      </div>
      {naming && site === undefined && (
        <form
          aria-label={NEW_SITE_LABEL}
          className="naming"
          onSubmit={(event) => {
            event.preventDefault();
            state
              .newSite(name)
              .then((made) => {
                if (made) stopNaming();
              })
              .catch(() => {
                // empty
              });
          }}
        >
          <label>
            {SITE_NAME_LABEL}
            <input
              ref={nameRef}
              aria-label={SITE_NAME_LABEL}
              onChange={({ target }) => setName(target.value)}
              onKeyDown={({ key }) => {
                if (key === "Escape") stopNaming();
              }}
              value={name}
            />
          </label>
          <div className="row">
            <StyledButton type="submit">{CREATE_LABEL}</StyledButton>
            <StyledButton onClick={stopNaming} type="button">
              Cancel
            </StyledButton>
          </div>
        </form>
      )}
      <div className="lists">
        {site === undefined ? (
          <>
            <ul aria-label={SITES_LABEL}>
              {state.sites.length === 0 && loose.length === 0 && (
                <li className="empty">{NO_SITES_TEXT}</li>
              )}
              {state.sites.map((each) => (
                <li key={each.path}>
                  <button
                    onClick={() => state.openSite(each.name)}
                    type="button"
                  >
                    <span className="name">{each.name}</span>
                    <span className="where">{pagesText(each.pages)}</span>
                  </button>
                </li>
              ))}
            </ul>
            {loose.length > 0 && (
              <>
                <p className="group">{LOOSE_PAGES_LABEL}</p>
                <PageRows pages={loose} state={state} />
              </>
            )}
          </>
        ) : (
          <PageRows
            empty={NO_PAGES_TEXT}
            pages={state.pages.filter(({ folder }) => folder === site)}
            state={state}
          />
        )}
      </div>
    </>
  );
};

const SiteMaker: FC<SiteMakerProps> = (host) => {
  const state = useSiteMaker(host);

  return (
    <StyledSiteMaker>
      <aside className="pages">
        <Sites state={state} />
        {state.unsavedQuestion && (
          <div
            aria-label="Unsaved changes"
            className="unsaved"
            role="alertdialog"
          >
            <p>{state.unsavedQuestion}</p>
            <div className="row">
              {(
                [
                  ["save", "Save first"],
                  ["discard", "Discard"],
                  ["cancel", "Cancel"],
                ] as const
              ).map(([answer, label]) => (
                <StyledButton
                  key={answer}
                  onClick={() => {
                    state.answerUnsaved(answer).catch(() => {
                      // empty
                    });
                  }}
                >
                  {label}
                </StyledButton>
              ))}
            </div>
          </div>
        )}
        <p className="message" role="status">
          {state.message}
        </p>
      </aside>
      <Editor onOpen={host.onOpen} state={state} />
    </StyledSiteMaker>
  );
};

export default SiteMaker;
