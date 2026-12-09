import { memo, useCallback, useEffect, useId, useRef, useState } from "react";
import {
  endNotice,
  NOTICE_RESUME_MS,
  NOTICE_TIMEOUT_MS,
} from "components/system/Notices/functions";
import {
  type NoticeEnd,
  type NoticeRequest,
} from "components/system/Notices/types";
import { CloseIcon } from "components/system/Window/Titlebar/WindowActionIcons";
import Icon from "styles/common/Icon";
import { PREVENT_SCROLL } from "utils/constants";
import { label } from "utils/functions";


type NoticeProps = {
  notice: NoticeRequest;
};

const isInside = (element: Element | null, target: unknown): boolean =>
  Boolean(element && target instanceof Node && element.contains(target));

const Notice: FC<NoticeProps> = ({ notice }) => {
  const { action, icon, id, persistent, progress, secondAction, text, title } =
    notice;
  const titleId = useId();
  const textId = useId();
  const noticeRef = useRef<HTMLDivElement>(null);
  const cameFromRef = useRef<HTMLElement>(undefined);
  const timeLeftRef = useRef(NOTICE_TIMEOUT_MS);
  const timedRef = useRef(notice);
  const [pointedAt, setPointedAt] = useState(false);
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    if (timedRef.current !== notice) {
      timedRef.current = notice;
      timeLeftRef.current = NOTICE_TIMEOUT_MS;
    }

    const startedAt = Date.now();
    const timer =
      pointedAt || focused || persistent
        ? undefined
        : window.setTimeout(
            () => endNotice(id, "timeout"),
            timeLeftRef.current
          );

    return () => {
      if (timer === undefined) return;

      window.clearTimeout(timer);
      timeLeftRef.current = Math.max(
        NOTICE_RESUME_MS,
        timeLeftRef.current - (Date.now() - startedAt)
      );
    };
  }, [focused, id, notice, persistent, pointedAt]);

  const end = useCallback(
    (how: NoticeEnd): void => {
      const hadFocus = isInside(noticeRef.current, document.activeElement);
      const cameFrom = cameFromRef.current;

      endNotice(id, how);
      if (hadFocus && how === "closed" && cameFrom?.isConnected) {
        cameFrom.focus(PREVENT_SCROLL);
      }
    },
    [id]
  );
  const takeAction = useCallback((): void => {
    end("action");
    action?.onClick();
  }, [action, end]);
  const takeSecondAction = useCallback((): void => {
    end("action");
    secondAction?.onClick();
  }, [end, secondAction]);

  return (
    // eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions
    <div
      ref={noticeRef}
      aria-describedby={text ? textId : undefined}
      aria-labelledby={titleId}
      className="notice"
      onBlur={({ relatedTarget }) => {
        if (!isInside(noticeRef.current, relatedTarget)) setFocused(false);
      }}
      onClick={(event) => event.stopPropagation()}
      onFocus={({ relatedTarget }) => {
        if (!isInside(noticeRef.current, relatedTarget)) {
          cameFromRef.current =
            relatedTarget instanceof HTMLElement ? relatedTarget : undefined;
        }
        setFocused(true);
      }}
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.stopPropagation();
          end("closed");
        }
      }}
      onMouseDown={(event) => event.preventDefault()}
      onPointerEnter={() => setPointedAt(true)}
      onPointerLeave={() => setPointedAt(false)}
      role="group"
    >
      {icon && <Icon alt="" imgSize={32} src={icon} />}
      <div className="words">
        <p className="title" id={titleId}>
          {title}
        </p>
        {text && <p id={textId}>{text}</p>}
        {progress !== undefined && (
          <progress
            aria-labelledby={titleId}
            max={1}
            value={Math.min(1, Math.max(0, progress))}
          />
        )}
        {(action || secondAction) && (
          <div className="actions">
            {action && (
              <button className="action" onClick={takeAction} type="button">
                {action.label}
              </button>
            )}
            {secondAction && (
              <button
                className="action second"
                onClick={takeSecondAction}
                type="button"
              >
                {secondAction.label}
              </button>
            )}
          </div>
        )}
      </div>
      <button
        className="close"
        onClick={() => end("closed")}
        type="button"
        {...label("Close")}
      >
        <CloseIcon />
      </button>
    </div>
  );
};

export default memo(Notice);
