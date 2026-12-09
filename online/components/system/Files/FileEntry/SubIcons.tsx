import {
  FileEntryIconSize,
  type FileManagerViewNames,
} from "components/system/Files/Views";
import Icon, { type IconProps as IconSize } from "styles/common/Icon";
import { SYNC_BADGES } from "utils/apps/fileSyncState";
import {
  AUTONOMI_BADGE_ICON,
  FOLDER_BACK_ICON,
  FOLDER_FRONT_ICON,
  ICON_CACHE,
  SHORTCUT_ICON,
  SYNC_CHANGED_ICON,
  SYNC_PENDING_ICON,
  YT_ICON_CACHE,
} from "utils/constants";

type IconProps = {
  alt: string;
  icon: string;
  view: FileManagerViewNames;
};

type SharedSubIconProps = {
  imgSize?: 16 | 32 | 64 | 8;
  isDesktop?: boolean;
  overlaySize?: Pick<IconSize, "displaySize" | "imgSize">;
};

type SubIconProps = SharedSubIconProps &
  IconProps & {
    baseIcon: string;
    isFirstImage: boolean;
    isHidden: boolean;
    totalSubIcons: number;
  };

type SubIconsProps = SharedSubIconProps &
  IconProps & {
    loadedIcon?: string;
    showShortcutIcon: boolean;
    subIcons?: string[];
  };

const WIDE_IMAGE_TRANSFORM = "matrix(0.5, 0.05, 0, 0.7, 2, 1)";
const WIDE_IMAGE_TRANSFORM_16 = "matrix(0.5, 0.05, 0, 0.8, 3.5, 2)";
const SHORT_IMAGE_TRANSFORM = "matrix(0.4, 0.14, 0, 0.7, -4, 2)";
const SHORT_IMAGE_TRANSFORM_16 = "matrix(0.4, 0.14, 0, 0.8, -0.5, 2)";

const NON_SUB_ICONS = new Set([
  AUTONOMI_BADGE_ICON,
  FOLDER_FRONT_ICON,
  SHORTCUT_ICON,
  SYNC_CHANGED_ICON,
  SYNC_PENDING_ICON,
]);
const OVERLAY_ICONS = new Set([
  AUTONOMI_BADGE_ICON,
  SHORTCUT_ICON,
  SYNC_CHANGED_ICON,
  SYNC_PENDING_ICON,
]);
const BADGE_TEXTS = new Map(
  Object.values(SYNC_BADGES).map(({ icon, text }) => [icon, text])
);
const BADGE_HOVER: React.CSSProperties = {
  clipPath: "circle(17% at 82.8% 17.2%)",
  pointerEvents: "auto",
};

const getBaseStyle = (
  baseIcon: string,
  icon: string,
  imgSize: SharedSubIconProps["imgSize"],
  isFirstImage: boolean,
  totalSubIcons: number
): React.CSSProperties | undefined => {
  if (icon === FOLDER_FRONT_ICON) return { zIndex: 3 };

  if (baseIcon === FOLDER_BACK_ICON) {
    const hasMultipleSubIcons = totalSubIcons - 1 > 1;
    const isSmallImage = imgSize === 16;
    const shortTransform = isSmallImage
      ? SHORT_IMAGE_TRANSFORM_16
      : SHORT_IMAGE_TRANSFORM;
    const wideTransform = isSmallImage
      ? WIDE_IMAGE_TRANSFORM_16
      : WIDE_IMAGE_TRANSFORM;
    const transform = isFirstImage
      ? hasMultipleSubIcons
        ? shortTransform
        : wideTransform
      : wideTransform;

    return {
      objectFit: "cover",
      transform: `${transform} translateZ(0px)`,
      zIndex: isFirstImage ? 2 : 1,
    };
  }

  return undefined;
};

const getIconView = (
  icon: string,
  view: FileManagerViewNames,
  overlaySize?: SharedSubIconProps["overlaySize"]
): (typeof FileEntryIconSize)[keyof typeof FileEntryIconSize] => {
  const isSub =
    !NON_SUB_ICONS.has(icon) &&
    !icon.startsWith("blob:") &&
    !icon.startsWith(ICON_CACHE) &&
    !icon.startsWith(YT_ICON_CACHE);

  if (OVERLAY_ICONS.has(icon) && overlaySize) return overlaySize;
  if (OVERLAY_ICONS.has(icon) && view === "details") {
    return {
      displaySize: 16,
      imgSize: 48,
    };
  }

  return FileEntryIconSize[
    isSub ? (view === "details" ? "detailsSub" : "sub") : view
  ];
};

const SubIcon: FC<SubIconProps> = ({
  alt,
  baseIcon,
  icon,
  imgSize,
  isDesktop,
  isFirstImage,
  isHidden,
  overlaySize,
  totalSubIcons,
  view,
}) => {
  const iconView = getIconView(icon, view, overlaySize);
  const baseStyle = getBaseStyle(
    baseIcon,
    icon,
    imgSize,
    isFirstImage,
    totalSubIcons
  );
  const badgeText = BADGE_TEXTS.get(icon);
  const shown = badgeText ? { ...baseStyle, ...BADGE_HOVER } : baseStyle;
  const style = isHidden ? { ...shown, visibility: "hidden" as const } : shown;

  return (
    <Icon
      $eager={isDesktop || OVERLAY_ICONS.has(icon)}
      alt={alt}
      src={icon}
      style={style}
      title={badgeText}
      {...iconView}
    />
  );
};

const SubIcons: FC<SubIconsProps> = ({
  alt,
  icon,
  imgSize,
  isDesktop,
  loadedIcon = icon,
  overlaySize,
  showShortcutIcon,
  subIcons,
  view,
}) => {
  const icons = showShortcutIcon
    ? subIcons?.filter((iconEntry) => iconEntry !== SHORTCUT_ICON)
    : subIcons;
  const iconsLength = icons?.length;
  const filteredSubIcons =
    iconsLength &&
    view === "details" &&
    icons[iconsLength - 1] === FOLDER_FRONT_ICON
      ? []
      : icons || [];

  return (
    <>
      {filteredSubIcons.map((entryIcon, subIconIndex) => (
        <SubIcon
          key={entryIcon}
          alt={alt}
          baseIcon={icon}
          icon={entryIcon}
          imgSize={imgSize}
          isDesktop={isDesktop}
          isFirstImage={subIconIndex === 0}
          isHidden={
            !loadedIcon || entryIcon === icon || entryIcon === loadedIcon
          }
          overlaySize={overlaySize}
          totalSubIcons={filteredSubIcons.length}
          view={view}
        />
      ))}
    </>
  );
};

export default SubIcons;
