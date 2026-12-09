import styled from "styled-components";


const StyledSwitch = styled.button`
  background-color: var(--switch-off, rgb(153 153 153));
  border: 0;
  border-radius: 10px;
  cursor: pointer;
  flex-shrink: 0;
  height: 20px;
  padding: 0;
  position: relative;
  transition: background-color 0.15s ease;
  width: 40px;

  span {
    background-color: var(--switch-knob, #fff);
    border-radius: 50%;
    height: 14px;
    left: 3px;
    position: absolute;
    top: 3px;
    transition: left 0.15s ease;
    width: 14px;
  }

  &.on {
    background-color: var(--switch-on, rgb(0 120 215));

    span {
      left: 23px;
    }
  }

  &:focus-visible {
    outline: 2px solid var(--switch-on, rgb(0 120 215));
    outline-offset: 2px;
  }

  &:disabled {
    cursor: default;
    opacity: 50%;
  }

  @media (prefers-reduced-motion: reduce) {
    &,
    span {
      transition: none;
    }
  }
`;

export default StyledSwitch;
