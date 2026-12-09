import { memo } from "react";
import { useAntActivity } from "components/system/Ant/activity";
import StyledCorner from "components/system/Desktop/StyledCorner";
import Notices from "components/system/Notices";
import UploadsWidget from "components/system/Uploads/UploadsWidget";
import { useForegroundId } from "contexts/session";
import { AI_WINDOW_ID } from "utils/constants";
import { useSettings, useSettingsLoaded } from "utils/settings";

const Corner: FC = () => {
  const { antOn, antPlace } = useSettings();
  const loaded = useSettingsLoaded();
  const foregroundId = useForegroundId();
  const { open: panelOpen } = useAntActivity();
  const panelInFront = panelOpen && foregroundId === AI_WINDOW_ID;

  return (
    <StyledCorner
      $aboveAnt={loaded && antOn && antPlace === "right"}
      $giveWay={panelInFront}
    >
      <UploadsWidget />
      <Notices />
    </StyledCorner>
  );
};

export default memo(Corner);
