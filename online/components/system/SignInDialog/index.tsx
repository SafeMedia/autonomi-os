import { memo, useEffect, useRef, useState } from "react";
import { Button } from "components/ui/button";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "components/ui/dialog";
import { connectWallet } from "utils/wallet";

const OPENING_CLICK_MS = 500;

interface SignInDialogProps {
  onSignedIn?: () => void;
  open: boolean;
  setOpen: (open: boolean) => void;
}

export const SignInDialog = ({
  onSignedIn,
  open,
  setOpen,
}: SignInDialogProps): React.ReactElement => {
  const [connecting, setConnecting] = useState(false);
  const [error, setError] = useState<string>("");
  const openedAt = useRef(0);

  useEffect(() => {
    if (open) openedAt.current = Date.now();
  }, [open]);

  const keepOpenRightAfterOpening = (event: Event): void => {
    if (Date.now() - openedAt.current < OPENING_CLICK_MS) {
      event.preventDefault();
    }
  };

  const handleConnect = async (): Promise<void> => {
    setError("");
    setConnecting(true);

    try {
      await connectWallet();
      setOpen(false);
      onSignedIn?.();
    } catch (connectError) {
      setError(
        connectError instanceof Error
          ? connectError.message
          : "Could not connect to the wallet."
      );
    } finally {
      setConnecting(false);
    }
  };

  const handleOpenChange = (isOpen: boolean): void => {
    setOpen(isOpen);
    if (!isOpen) {
      setError("");
    }
  };

  return (
    <Dialog onOpenChange={handleOpenChange} open={open}>
      <DialogContent
        className="sm:max-w-[425px]"
        onPointerDownOutside={keepOpenRightAfterOpening}
      >
        <DialogHeader>
          <DialogTitle>Sign In</DialogTitle>
        </DialogHeader>
        <DialogBody>
          <DialogDescription>
            Connect your Ethereum wallet to sign in to Autonomi OS.
          </DialogDescription>
          {error && <p className="text-red-400">{error}</p>}
        </DialogBody>
        <DialogFooter>
          <Button disabled={connecting} onClick={handleConnect}>
            {connecting ? "Connecting..." : "Connect MetaMask"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

export default memo(SignInDialog);
