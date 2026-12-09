import { type LaunchLink } from "utils/apps/protocol";

export type ShareLinkRequest = {
  icon?: string;
  identity?: string;
  link: LaunchLink;
  name: string;
  onClose?: () => void;
};
