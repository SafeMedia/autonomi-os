import styled from "styled-components";

type StyledSettingsButtonProps = {
  $clockWidth: number;
  $hasAI: boolean;
};

const StyledSettingsButton = styled.button.attrs({
  type: "button",
})<StyledSettingsButtonProps>`
  background-color: transparent;
  color: ${({ theme }) => theme.colors.text};
  contain: strict;
  display: flex;
  height: 100%;
  place-content: center;
  place-items: center;
  position: absolute;
  right: ${({ $clockWidth, $hasAI, theme }) =>
    `calc(${$clockWidth}px + ${theme.sizes.clock.padding * 2}px + ${$hasAI ? theme.sizes.taskbar.ai.buttonWidth : "0px"})`};
  width: ${({ theme }) => theme.sizes.taskbar.settings.buttonWidth};

  svg {
    fill: currentcolor;
    height: 16px;
    width: 16px;
  }

  &:hover {
    background-color: ${({ theme }) => theme.colors.taskbar.hover};
  }

  &:active {
    background-color: ${({ theme }) => theme.colors.taskbar.foreground};
  }

  &:focus-visible {
    outline: 1px solid ${({ theme }) => theme.colors.text};
    outline-offset: -2px;
  }

  .connections-mark {
    background-color: rgb(255 185 0);
    border-radius: 50%;
    box-shadow: 0 0 0 1px rgb(0 0 0 / 60%);
    height: 6px;
    position: absolute;
    right: calc(50% - 10px);
    top: calc(50% - 10px);
    width: 6px;
  }
`;

export default StyledSettingsButton;
