import { memo, useSyncExternalStore } from "react";
import {
  getNotices,
  getServerNotices,
  subscribeNotices,
} from "components/system/Notices/functions";
import Notice from "components/system/Notices/Notice";
import StyledNotices from "components/system/Notices/StyledNotices";


const Notices: FC = () => {
  const notices = useSyncExternalStore(
    subscribeNotices,
    getNotices,
    getServerNotices
  );

  return (
    <StyledNotices aria-label="Notifications" aria-live="polite">
      {notices.map((notice) => (
        <Notice key={notice.id} notice={notice} />
      ))}
    </StyledNotices>
  );
};

export default memo(Notices);
