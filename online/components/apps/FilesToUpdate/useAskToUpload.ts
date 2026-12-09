import { useEffect } from "react";
import { startAskingToUpload } from "components/apps/FilesToUpdate/askToUpload";
import useOpenFilesToUpdate from "components/apps/FilesToUpdate/useOpenFilesToUpdate";

const useAskToUpload = (): void => {
  const openFilesToUpdate = useOpenFilesToUpdate();

  useEffect(() => startAskingToUpload(openFilesToUpdate), [openFilesToUpdate]);
};

export default useAskToUpload;
