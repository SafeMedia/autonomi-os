import Head from "next/head";
import { useCursor } from "components/pages/hooks/useCursor";
import { useFaviconAndTitle } from "components/pages/hooks/useFaviconAndTitle";
import desktopIcons from "public/.index/desktopIcons.json";
import { srcSetWithBasePath, withBasePath } from "utils/basePath";
import { HIGH_PRIORITY_ELEMENT, PACKAGE_DATA } from "utils/constants";
import {
  getExtension,
  getMimeType,
  imageSrcs,
  isDynamicIcon,
} from "utils/functions";

const { author, description, displayName } = PACKAGE_DATA;

const OG_IMAGE_ALT = `${displayName}: a desktop for the Autonomi network, in a browser tab.`;

const PreloadIcons: FC = () => (
  <>
    {desktopIcons.map((icon) => {
      const isSubIcon = icon.includes("/16x16/");
      const dynamicIcon = !isSubIcon && isDynamicIcon(icon);
      const extension = getExtension(icon);

      return (
        <link
          key={icon}
          as="image"
          href={dynamicIcon || isSubIcon ? undefined : withBasePath(icon)}
          imageSrcSet={
            dynamicIcon
              ? srcSetWithBasePath(imageSrcs(icon, 48, extension))
              : isSubIcon
                ? srcSetWithBasePath(
                    imageSrcs(icon.replace("16x16/", ""), 16, extension)
                  )
                : undefined
          }
          rel="preload"
          type={getMimeType(extension)}
          {...HIGH_PRIORITY_ELEMENT}
        />
      );
    })}
  </>
);

const Metadata: FC = () => {
  const { Favicon, title } = useFaviconAndTitle();

  return (
    <Head>
      <title>{title}</title>
      {Favicon}
      <meta
        content="width=device-width, initial-scale=1, minimum-scale=1, maximum-scale=1, interactive-widget=resizes-content"
        name="viewport"
      />
      <meta content={description} name="description" />
      <meta content={displayName} property="og:title" />
      <meta content="website" property="og:type" />
      <meta content={author.url} property="og:url" />
      {
}
      <meta content={`${author.url}/og.png`} property="og:image" />
      <meta content="1200" property="og:image:width" />
      <meta content="630" property="og:image:height" />
      <meta content={OG_IMAGE_ALT} property="og:image:alt" />
      <meta content="summary_large_image" name="twitter:card" />
      <meta content={description} property="og:description" />
      <link
        href={`${author.url}/rss.xml`}
        rel="alternate"
        title={`RSS Feed for ${displayName}`}
        type="application/rss+xml"
      />
      <PreloadIcons />
      {useCursor()}
    </Head>
  );
};

export default Metadata;
