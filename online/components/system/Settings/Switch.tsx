import { memo, useId } from "react";
import StyledSwitch from "components/system/Settings/StyledSwitch";


type SwitchProps = {
  checked: boolean;
  disabled?: boolean;
  help?: string;
  label: string;
  onChange: (on: boolean) => void;
};

const Switch: FC<SwitchProps> = ({
  checked,
  disabled = false,
  help,
  label,
  onChange,
}) => {
  const labelId = useId();
  const helpId = useId();

  return (
    <div className="setting">
      <div className="words">
        <span className="label" id={labelId}>
          {label}
        </span>
        {help && (
          <p className="help" id={helpId}>
            {help}
          </p>
        )}
      </div>
      <StyledSwitch
        aria-checked={checked}
        aria-describedby={help ? helpId : undefined}
        aria-labelledby={labelId}
        className={checked ? "switch on" : "switch"}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        role="switch"
        type="button"
      >
        <span />
      </StyledSwitch>
    </div>
  );
};

export default memo(Switch);
