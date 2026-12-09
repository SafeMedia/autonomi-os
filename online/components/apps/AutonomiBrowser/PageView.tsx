import dynamic from "next/dynamic";
import { memo, useEffect, useRef, useState } from "react";
import { BUILT_IN_TEXT } from "components/apps/AutonomiBrowser/builtInPages";
import { useCatalogImport } from "components/apps/AutonomiBrowser/CatalogImport";
import {
  CATALOG_OFFERS,
  IMPORT_INTO_SEARCH_LABEL,
  listsText,
  offerLabel,
} from "components/apps/AutonomiBrowser/catalogOffers";
import CatalogsPage from "components/apps/AutonomiBrowser/CatalogsPage";
import {
  AUTONOMI_IMAGE_ATTRIBUTE,
  BOOKMARKS_TITLE,
  classifyLink,
  decoderText,
  describeFile,
  type FollowedLink,
  linkName,
  PRIVATE_FILE_TEXT,
  sentenceCase,
  shortAddress,
  tooLargeText,
  unloadMedia,
} from "components/apps/AutonomiBrowser/functions";
import { SEARCH_KIND } from "components/apps/AutonomiBrowser/searchCatalogs";
import SearchPage from "components/apps/AutonomiBrowser/SearchPage";
import {
  type ManifestPageEntry,
  type Page,
  type PageImage,
  type PageMedia,
  type SaveState,
} from "components/apps/AutonomiBrowser/useAutonomiPage";
import { AUTONOMI_LINK_ATTRIBUTE } from "components/apps/Marked/functions";
import { type SiteMakerProps } from "components/apps/SiteMaker/SiteMaker";
import StyledButton from "components/system/Dialogs/StyledButton";
import useHiddenCatalogs from "hooks/useHiddenCatalogs";
import Icon from "styles/common/Icon";
import { autonomiLink } from "utils/apps/autonomiLinks";
import { type CatalogKind } from "utils/apps/autoTubeFiles";
import {
  type Bookmark,
  bookmarkKey,
  isPageBookmark,
  missingExamplesOf,
  removeBookmark,
  restoreExamples,
  useBrowserBookmarks,
} from "utils/apps/browserBookmarks";
import { DATABASE_NAMES } from "utils/apps/dbViewerFiles";
import {
  catalogKey,
  defaultCatalogsFor,
  showCatalog,
} from "utils/apps/defaultCatalogs";
import { appMadeAutonomiFileText } from "utils/apps/fileOrigins";
import { askAnt } from "utils/assistant/askAnt";
import { getFormattedSize } from "utils/functions";
import { useSettings } from "utils/settings";

const SiteMaker = dynamic(() => import("components/apps/SiteMaker/SiteMaker"), {
  loading: () => <article aria-busy="true" />,
});

export type FollowLink = (
  link: FollowedLink,
  event: MouseEvent,
  article: HTMLElement
) => void;

type MarkdownPageProps = {
  className?: string;
  html: string;
  images: Record<string, PageImage>;
  label?: string;
  onLink: FollowLink;
  tabIndex?: number;
};

export const MarkdownPage: FC<MarkdownPageProps> = ({
  className,
  html,
  images,
  label,
  onLink,
  tabIndex,
}) => {
  const articleRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const article = articleRef.current;
    const onClick = (event: MouseEvent): void => {
      const link =
        event.target instanceof Element
          ? (event.target.closest("a") ?? undefined)
          : undefined;

      if (!article || !link || !article.contains(link)) return;
      if (event.type === "auxclick" && event.button !== 1) return;

      const href =
        link.getAttribute(AUTONOMI_LINK_ATTRIBUTE) ?? link.getAttribute("href");
      const target = href === null ? undefined : classifyLink(href);

      if (event.type === "auxclick" && target?.kind === "web") return;

      event.preventDefault();

      if (target) {
        onLink(
          target.kind === "autonomi"
            ? { ...target, name: linkName(link.textContent) }
            : target,
          event,
          article
        );
      }
    };

    article?.addEventListener("click", onClick);
    article?.addEventListener("auxclick", onClick);

    return () => {
      article?.removeEventListener("click", onClick);
      article?.removeEventListener("auxclick", onClick);
    };
  }, [onLink]);

  useEffect(() => {
    articleRef.current
      ?.querySelectorAll<HTMLImageElement>(`img[${AUTONOMI_IMAGE_ATTRIBUTE}]`)
      .forEach((image) => {
        const shown =
          images[image.getAttribute(AUTONOMI_IMAGE_ATTRIBUTE) ?? ""];

        if (!shown) return;

        if ("src" in shown) {
          if (image.getAttribute("src") !== shown.src) {
            // eslint-disable-next-line no-param-reassign
            image.src = shown.src;
          }
        } else {
          // eslint-disable-next-line no-param-reassign
          image.title = shown.error;
        }
      });
  }, [  html, images]);

  return (
    <article
      // eslint-disable-next-line react/no-danger
      dangerouslySetInnerHTML={{ __html: html }}
      ref={articleRef}
      aria-label={label}
      className={className}
      tabIndex={tabIndex}
    />
  );
};

type MediaPageProps = {
  media: PageMedia;
  onFailed: (media: PageMedia, code?: number) => void;
  onReady: (media: PageMedia) => void;
};

const playIn = (
  element: HTMLMediaElement,
  { media, onFailed, onReady }: MediaPageProps
): (() => void) => {
  const detach = media.attach(element);
  const loaded = (): void => onReady(media);
  const failed = (): void => onFailed(media, element.error?.code);

  element.addEventListener("loadeddata", loaded);
  element.addEventListener("error", failed);
  element.setAttribute("src", media.src);
  Promise.resolve(element.play()).catch((error: unknown) => {
    if ((error as Partial<Error> | undefined)?.name === "NotAllowedError") {
      onReady(media);
    }
  });

  return () => {
    element.removeEventListener("loadeddata", loaded);
    element.removeEventListener("error", failed);
    detach();
    unloadMedia(element);
  };
};

const MediaPage: FC<MediaPageProps> = ({ media, onFailed, onReady }) => {
  const audioRef = useRef<HTMLAudioElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const element = media.audio ? audioRef.current : videoRef.current;

    return element ? playIn(element, { media, onFailed, onReady }) : undefined;
  }, [media, onFailed, onReady]);

  return media.audio ? (
    <div className="media sound">
      <p>{media.name}</p>
      {/* eslint-disable-next-line jsx-a11y/media-has-caption */}
      <audio ref={audioRef} aria-label={media.name} autoPlay controls />
    </div>
  ) : (
    <div className="media">
      {/* eslint-disable-next-line jsx-a11y/media-has-caption */}
      <video
        ref={videoRef}
        aria-label={media.name}
        autoPlay
        controls
        playsInline
      />
    </div>
  );
};

export const ASK_ANT_ABOUT_LABEL = "Ask Ant about this";

export const askAntAboutText = (heading: string, text: string): string =>
  `The Autonomi Browser says: "${heading}. ${text}" What does this mean, and what can I do?`;

export const PRIVATE_ENTRY_TEXT = "Private file, which this list cannot open";
export const LOADING_TEXT = "Loading it from the Autonomi network…";

type ManifestPageProps = {
  entries: ManifestPageEntry[];
  onLink: FollowLink;
  title: string;
};

const ManifestPage: FC<ManifestPageProps> = ({ entries, onLink, title }) => {
  const sectionRef = useRef<HTMLElement>(null);
  const follow = (
    address: string,
    name: string,
    event: React.MouseEvent
  ): void => {
    if (event.type === "auxclick" && event.button !== 1) return;

    event.preventDefault();
    if (sectionRef.current) {
      onLink(
        { address, kind: "autonomi", name },
        event.nativeEvent,
        sectionRef.current
      );
    }
  };

  return (
    <section
      ref={sectionRef}
      aria-label="Autonomi file"
      className="about manifest"
    >
      <h1>{title}</h1>
      <p>
        {entries.length === 0
          ? "This Autonomi file lists no files."
          : `This Autonomi file lists ${entries.length} ${entries.length === 1 ? "file" : "files"}.`}
      </p>
      <ul>
        {entries.map(({ address, name, size }, index) => (
          // eslint-disable-next-line react/no-array-index-key
          <li key={`${index}:${name}`}>
            {address ? (
              <button
                className="link"
                onAuxClick={(event) => follow(address, name, event)}
                onClick={(event) => follow(address, name, event)}
                title={autonomiLink(address)}
                type="button"
              >
                {name}
              </button>
            ) : (
              <span className="name">{name}</span>
            )}
            {size !== undefined && (
              <span className="size">{getFormattedSize(Number(size))}</span>
            )}
            <span className={address ? "address" : "private"}>
              {address ? autonomiLink(address) : PRIVATE_ENTRY_TEXT}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
};

export const NO_BOOKMARKS_TEXT = "There are no bookmarks.";
export const BOOKMARKS_TEXT =
  "The star beside the address bar adds the page on show to the bookmarks, or removes it. Open opens a bookmark in this tab, or in a new one with Ctrl or a middle click.";
export const RESTORE_EXAMPLES_LABEL = "Restore the examples";
export const OPEN_LABEL = "Open";
export const REMOVE_LABEL = "Remove";

type BookmarksPageProps = {
  onLink: FollowLink;
};

const BookmarksPage: FC<BookmarksPageProps> = ({ onLink }) => {
  const sectionRef = useRef<HTMLElement>(null);
  const bookmarks = useBrowserBookmarks();
  const missing = missingExamplesOf(bookmarks);
  const follow = (bookmark: Bookmark, event: React.MouseEvent): void => {
    if (event.type === "auxclick" && event.button !== 1) return;

    event.preventDefault();
    if (sectionRef.current) {
      onLink(
        isPageBookmark(bookmark)
          ? { kind: "builtIn", name: bookmark.name, url: bookmark.url }
          : {
              address: bookmark.address,
              kind: "autonomi",
              name: bookmark.name,
            },
        event.nativeEvent,
        sectionRef.current
      );
    }
  };

  return (
    <section
      ref={sectionRef}
      aria-label="Bookmarks"
      className="about bookmarks"
    >
      <h1>{BOOKMARKS_TITLE}</h1>
      {bookmarks.length === 0 && <p>{NO_BOOKMARKS_TEXT}</p>}
      <p>{BOOKMARKS_TEXT}</p>
      {bookmarks.length > 0 && (
        <ul>
          {bookmarks.map((bookmark) => {
            const { description, icon, name } = bookmark;
            const key = bookmarkKey(bookmark);

            return (
              <li key={key}>
                <span className="name">
                  {icon && <Icon alt="" imgSize={16} src={icon} />}
                  <span className="text">
                    <strong>{name}</strong>
                    {description && (
                      <span className="description">{`, ${description}`}</span>
                    )}
                  </span>
                </span>
                {isPageBookmark(bookmark) ? (
                  <span className="built-in">{BUILT_IN_TEXT}</span>
                ) : (
                  <span
                    className="address"
                    title={autonomiLink(bookmark.address)}
                  >
                    {shortAddress(bookmark.address)}
                  </span>
                )}
                <span className="actions">
                  <StyledButton
                    aria-label={`${OPEN_LABEL} ${name}`}
                    onAuxClick={(event) => follow(bookmark, event)}
                    onClick={(event) => follow(bookmark, event)}
                    type="button"
                  >
                    {OPEN_LABEL}
                  </StyledButton>
                  <StyledButton
                    aria-label={`${REMOVE_LABEL} ${name}`}
                    onClick={() => removeBookmark(key)}
                    type="button"
                  >
                    {REMOVE_LABEL}
                  </StyledButton>
                </span>
              </li>
            );
          })}
        </ul>
      )}
      <div className="actions">
        <StyledButton
          disabled={missing.length === 0}
          onClick={restoreExamples}
          type="button"
        >
          {RESTORE_EXAMPLES_LABEL}
        </StyledButton>
      </div>
    </section>
  );
};

type PageViewProps = {
  images: Record<string, PageImage>;
  onLink: FollowLink;
  onMediaFailed: (media: PageMedia, code?: number) => void;
  onMediaReady: (media: PageMedia) => void;
  onOpenAppFile: () => void;
  onOpenDownloads: () => void;
  onOpenInCatalogApp: () => void;
  onOpenInCraftedApp: () => void;
  onOpenInCrafter: (path?: string) => void;
  onOpenInDatabaseApp: () => void;
  onOpenInVideoPlayer: (address: string) => void;
  onSave: () => void;
  onSearch: (text: string) => void;
  openingProblem?: string;
  page?: Page;
  saving?: SaveState;
  siteMaker: SiteMakerProps;
};

export const CATALOG_HEADING = "An AutoTube catalog";
export const CATALOG_TEXT =
  "A list of videos on the Autonomi network, to watch in AutoTube. Opening it keeps a copy in Videos.";
export const AUTOMUSIC_CATALOG_HEADING = "An AutoMusic catalog";
export const AUTOMUSIC_CATALOG_TEXT =
  "A list of songs on the Autonomi network, to play in AutoMusic. Opening it keeps a copy in Music.";

export const DATABASE_TEXT =
  "A database file on the Autonomi network, to search and browse in DBViewer. Opening it keeps a copy in Documents/Databases.";

const catalogApp = (kind: CatalogKind): string =>
  kind === "automusic" ? "AutoMusic" : "AutoTube";

const AddressLine: FC<{ address?: string; size?: number }> = ({
  address,
  size,
}) => (
  <p className="address">
    {address === undefined ? PRIVATE_FILE_TEXT : autonomiLink(address)}
    {size === undefined ? "" : ` · ${getFormattedSize(size)}`}
  </p>
);

export const builtInSearchText = (title: string, hidden: boolean): string =>
  hidden
    ? `${title} comes with the OS: you hid it from AutoSearch.`
    : `${title} comes with the OS: AutoSearch searches it already.`;
export const SHOW_IN_SEARCH_LABEL = "Show in AutoSearch";

const useBuiltInSearchCatalog = (
  address: string
): { key: string; title: string } | undefined => {
  const [found, setFound] = useState<{
    address: string;
    catalog?: { key: string; title: string };
  }>();

  useEffect(() => {
    let current = true;

    defaultCatalogsFor({ kind: SEARCH_KIND })
      .then((catalogs) => {
        const catalog = catalogs.find(({ autonomi }) => autonomi === address);

        if (current) {
          setFound({
            address,
            ...(catalog && {
              catalog: {
                key: catalogKey(catalog.app, catalog.id),
                title: catalog.title,
              },
            }),
          });
        }
      })
      .catch(() => {
        // empty
      });

    return () => {
      current = false;
    };
  }, [address]);

  return found?.address === address ? found.catalog : undefined;
};

const AddressCatalogImport: FC<{ address: string }> = ({ address }) => {
  const { busy, importAddress, note } = useCatalogImport();
  const builtIn = useBuiltInSearchCatalog(address);
  const hidden = useHiddenCatalogs();

  if (builtIn) {
    const isHidden = hidden.has(builtIn.key);

    return (
      <>
        {isHidden && (
          <StyledButton onClick={() => showCatalog(builtIn.key)} type="button">
            {SHOW_IN_SEARCH_LABEL}
          </StyledButton>
        )}
        <p role="status">{builtInSearchText(builtIn.title, isHidden)}</p>
      </>
    );
  }

  return (
    <>
      <StyledButton
        disabled={busy}
        onClick={() => {
          importAddress(address).catch(() => {
            // empty
          });
        }}
        type="button"
      >
        {IMPORT_INTO_SEARCH_LABEL}
      </StyledButton>
      {note && <p role={note.problem ? "alert" : "status"}>{note.text}</p>}
    </>
  );
};

const AskAntAbout: FC<{ heading: string; text: string }> = ({
  heading,
  text,
}) => {
  const { antOn } = useSettings();

  return antOn ? (
    <div className="actions">
      <StyledButton
        onClick={() =>
          askAnt(askAntAboutText(heading, text), {
            context: { app: "AutonomiBrowser" },
          })
        }
        type="button"
      >
        {ASK_ANT_ABOUT_LABEL}
      </StyledButton>
    </div>
  ) : // eslint-disable-next-line unicorn/no-null
  null;
};

const PageView: FC<PageViewProps> = ({
  images,
  onLink,
  onMediaFailed,
  onMediaReady,
  onOpenAppFile,
  onOpenDownloads,
  onOpenInCatalogApp,
  onOpenInCraftedApp,
  onOpenInCrafter,
  onOpenInDatabaseApp,
  onOpenInVideoPlayer,
  onSave,
  onSearch,
  openingProblem,
  page,
  saving,
  siteMaker,
}) => {
  if (!page) return <article aria-busy="true" />;

  if (page.kind === "search") {
    return (
      <SearchPage
        key={page.serial}
        onLink={onLink}
        onSearch={onSearch}
        query={page.query}
      />
    );
  }

  if (page.kind === "catalogs") {
    return (
      <CatalogsPage
        key={page.serial}
        note={page.note}
        onOpenInCrafter={onOpenInCrafter}
      />
    );
  }

  if (page.kind === "loading") {
    return (
      <section aria-busy="true" aria-label="Loading" className="about">
        <h1>{page.name}</h1>
        <AddressLine address={page.address} />
        <p>{LOADING_TEXT}</p>
      </section>
    );
  }

  if (page.kind === "madeBy") {
    return (
      <section aria-label="Made by an app" className="about">
        <h1>{`Made by ${page.appName}`}</h1>
        <p>{appMadeAutonomiFileText(page.appName, "Opening it")}</p>
        <div className="actions">
          <StyledButton onClick={onOpenAppFile} type="button">
            Open
          </StyledButton>
        </div>
      </section>
    );
  }

  if (page.kind === "bookmarks") {
    return <BookmarksPage key={page.serial} onLink={onLink} />;
  }

  if (page.kind === "siteMaker") {
    return <SiteMaker key={page.serial} {...siteMaker} />;
  }

  if (page.kind === "markdown") {
    return (
      <MarkdownPage
        key={page.serial}
        html={page.rendered.html}
        images={images}
        onLink={onLink}
      />
    );
  }

  if (page.kind === "image") {
    return (
      <div className="picture">
        <img alt={sentenceCase(describeFile(page.format))} src={page.src} />
      </div>
    );
  }

  if (page.kind === "media") {
    return (
      <MediaPage
        key={page.serial}
        media={page.media}
        onFailed={onMediaFailed}
        onReady={onMediaReady}
      />
    );
  }

  if (page.kind === "manifest") {
    return (
      <ManifestPage
        key={page.serial}
        entries={page.entries}
        onLink={onLink}
        title={page.title}
      />
    );
  }

  if (page.kind === "message") {
    return (
      <section aria-label="Message" className="about">
        <h1>{page.heading}</h1>
        <p>{page.text}</p>
        {(page.address !== undefined || page.private) && (
          <AddressLine address={page.address} />
        )}
        <AskAntAbout heading={page.heading} text={page.text} />
      </section>
    );
  }

  const { address, bytes, catalog, crafted, database, format, lasting, size } =
    page;

  return (
    <section aria-label="File" className="about">
      <h1>
        {catalog
          ? catalog === "automusic"
            ? AUTOMUSIC_CATALOG_HEADING
            : CATALOG_HEADING
          : crafted
            ? CATALOG_OFFERS[crafted.kind].heading
            : database
              ? DATABASE_NAMES[database]
              : sentenceCase(describeFile(format))}
      </h1>
      <AddressLine address={address} size={size} />
      {catalog && (
        <p>{catalog === "automusic" ? AUTOMUSIC_CATALOG_TEXT : CATALOG_TEXT}</p>
      )}
      {crafted && (
        <>
          <p>{listsText(crafted)}</p>
          <p>{CATALOG_OFFERS[crafted.kind].text}</p>
        </>
      )}
      {database && <p>{DATABASE_TEXT}</p>}
      {!catalog &&
        !crafted &&
        !database &&
        (format?.decoder ? (
          <p>{decoderText(format)}</p>
        ) : (
          bytes && (
            <p>
              This browser shows pages and pictures, and plays sound and video.
              Save this file to open it with another app.
            </p>
          )
        ))}
      {(format?.decoder || bytes) && (
        <div className="actions">
          {catalog && (
            <StyledButton onClick={onOpenInCatalogApp} type="button">
              Open in {catalogApp(catalog)}
            </StyledButton>
          )}
          {crafted?.kind === "addresses" && address !== undefined && (
            <AddressCatalogImport
              key={page.serial}
              address={lasting ?? address}
            />
          )}
          {crafted && crafted.kind !== "addresses" && (
            <StyledButton onClick={onOpenInCraftedApp} type="button">
              {offerLabel(crafted.kind)}
            </StyledButton>
          )}
          {database && bytes && (
            <StyledButton onClick={onOpenInDatabaseApp} type="button">
              Open in DBViewer
            </StyledButton>
          )}
          {format?.decoder && address !== undefined && (
            <StyledButton
              onClick={() => onOpenInVideoPlayer(address)}
              type="button"
            >
              Open in the Video Player
            </StyledButton>
          )}
          {bytes && (
            <StyledButton
              disabled={saving?.state === "saving"}
              onClick={onSave}
              type="button"
            >
              Save to Downloads
            </StyledButton>
          )}
          {saving?.state === "saved" && (
            <>
              <p role="status">Saved to Downloads as {saving.name}.</p>
              <StyledButton onClick={onOpenDownloads} type="button">
                Open Downloads
              </StyledButton>
            </>
          )}
          {saving?.state === "failed" && <p role="alert">{saving.text}</p>}
          {(catalog || database) && openingProblem && (
            <p role="alert">{openingProblem}</p>
          )}
        </div>
      )}
      {!bytes && <p>{tooLargeText(size)}</p>}
    </section>
  );
};

export default memo(PageView);
