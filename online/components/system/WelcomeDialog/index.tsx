import { useEffect, useState } from "react";
import { SignInDialog } from "components/system/SignInDialog";
import { SnapshotDialog } from "components/system/SnapshotDialog";
import { openSnapshotDialog } from "components/system/SnapshotDialog/snapshotDialogStore";
import {
  noteWelcomeAnswered,
  subscribeWelcome,
  welcomeAtStart,
} from "components/system/WelcomeDialog/welcomeStore";
import { Button } from "components/ui/button";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogEyebrow,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "components/ui/dialog";
import { useCurrentUser } from "hooks/useCurrentUser";
import { shortenAddress } from "utils/wallet";

export const LOAD_SNAPSHOT_LABEL = "Load an OS snapshot";
export const WELCOME_EYEBROW = "Pick up where you left off";
export const CONNECT_LABEL = "Connect wallet";
export const YOUR_SNAPSHOT_LABEL = "Your OS snapshot";
export const WELCOME_TEXT =
  "We hope you enjoy your stay. Connect a wallet to bring back the OS snapshot kept with it, or load an OS snapshot anyone made, by its address, without a wallet.";
export const connectedText = (wallet: string): string =>
  `We hope you enjoy your stay. Your wallet ${shortenAddress(wallet)} is connected: bring back the OS snapshot kept with it, or load an OS snapshot anyone made, by its address.`;

const handleSignedIn = (): void => {
  noteWelcomeAnswered();
  openSnapshotDialog({ from: "welcome" });
};

export const WelcomeDialog = (): React.ReactElement => {
  const [open, setOpen] = useState(false);
  const [signInOpen, setSignInOpen] = useState(false);
  const wallet = useCurrentUser();

  useEffect(() => {
    if (welcomeAtStart(window.location.search)) setOpen(true);

    return subscribeWelcome(() => setOpen(true));
  }, []);

  const handleDontShowAgain = (): void => {
    noteWelcomeAnswered();
    setOpen(false);
  };

  const handleLoadSnapshot = (): void => {
    noteWelcomeAnswered();
    setOpen(false);
    openSnapshotDialog({ from: "welcome" });
  };

  const handleConnectWallet = (): void => {
    setOpen(false);
    setSignInOpen(true);
  };

  return (
    <>
      <Dialog onOpenChange={setOpen} open={open}>
        <DialogContent className="sm:max-w-[560px]">
          <DialogHeader>
            <DialogTitle>Welcome to Autonomi OS</DialogTitle>
          </DialogHeader>
          <DialogBody>
            <DialogEyebrow>{WELCOME_EYEBROW}</DialogEyebrow>
            <DialogDescription>
              {wallet ? connectedText(wallet) : WELCOME_TEXT}
            </DialogDescription>
          </DialogBody>
          <DialogFooter>
            {wallet ? (
              <Button onClick={handleLoadSnapshot} variant="default">
                {YOUR_SNAPSHOT_LABEL}
              </Button>
            ) : (
              <Button onClick={handleConnectWallet} variant="default">
                {CONNECT_LABEL}
              </Button>
            )}
            <Button onClick={handleLoadSnapshot} variant="outline">
              {LOAD_SNAPSHOT_LABEL}
            </Button>
            <Button onClick={handleDontShowAgain} variant="outline">
              Don&apos;t show me again
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <SignInDialog
        onSignedIn={handleSignedIn}
        open={signInOpen}
        setOpen={setSignInOpen}
      />
      <SnapshotDialog />
    </>
  );
};
