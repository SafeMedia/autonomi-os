import styled from "styled-components";

type StyledSyncWarningProps = {
  $clockWidth: number;
  $hasAI: boolean;
};

const StyledSyncWarning = styled.button.attrs({
  type: "button",
})<StyledSyncWarningProps>`
  align-items: center;
  background-color: transparent;
  color: ${({ theme }) => theme.colors.text};
  column-gap: 4px;
  display: flex;
  font-family: inherit;
  font-size: ${({ theme }) => theme.sizes.clock.fontSize};
  height: 100%;
  justify-content: center;
  padding: 0 4px;
  position: absolute;
  right: ${({ $clockWidth, $hasAI, theme }) =>
    `calc(${$clockWidth}px + ${theme.sizes.clock.padding * 2}px + ${$hasAI ? theme.sizes.taskbar.ai.buttonWidth : "0px"} + ${theme.sizes.taskbar.settings.buttonWidth})`};
  white-space: nowrap;
  width: ${({ theme }) => theme.sizes.taskbar.syncWarning.buttonWidth};

  svg {
    flex-shrink: 0;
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
`;

export default StyledSyncWarning;
