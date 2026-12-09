import { memo, useCallback, useEffect, useState } from "react";
import StyledConnectWallet from "components/system/Desktop/ConnectWallet/StyledConnectWallet";
import { SignInDialog } from "components/system/SignInDialog";
import { useCurrentUser } from "hooks/useCurrentUser";
import Icon from "styles/common/Icon";
import { ICON_PATH } from "utils/constants";


export const CONNECT_WALLET_LABEL = "Connect wallet";
export const WALLET_ICON = `${ICON_PATH}/wallet.webp`;

const keepBrowserMenuClosed = (event: React.MouseEvent): void =>
  event.preventDefault();

const ConnectWallet: FC = () => {
  const signedIn = Boolean(useCurrentUser());
  const [mounted, setMounted] = useState(false);
  const [signInOpen, setSignInOpen] = useState(false);
  const openSignIn = useCallback(() => setSignInOpen(true), []);

  useEffect(() => setMounted(true), []);

  return (
    <>
      {mounted && !signedIn && (
        <StyledConnectWallet>
          <button
            onClick={openSignIn}
            onContextMenu={keepBrowserMenuClosed}
            title="Connect your Ethereum wallet to sign in"
            type="button"
          >
            <figure>
              <Icon alt="" imgSize={48} src={WALLET_ICON} $eager />
              <figcaption>{CONNECT_WALLET_LABEL}</figcaption>
            </figure>
          </button>
        </StyledConnectWallet>
      )}
      <SignInDialog open={signInOpen} setOpen={setSignInOpen} />
    </>
  );
};

export default memo(ConnectWallet);
