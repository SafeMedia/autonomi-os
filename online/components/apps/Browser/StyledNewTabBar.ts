import styled from "styled-components";

export const NEW_TAB_BAR_HEIGHT = 40;

const StyledNewTabBar = styled.div`
  align-items: center;
  background-color: rgb(255 248 220);
  border-bottom: 1px solid rgb(222 205 150);
  box-sizing: border-box;
  color: rgb(51 51 51);
  display: flex;
  flex-shrink: 0;
  font-family: ${({ theme }) => theme.formats.systemFont};
  font-size: 12px;
  gap: 8px;
  height: ${NEW_TAB_BAR_HEIGHT}px;
  padding: 0 4px 0 8px;
  width: 100%;

  p {
    -webkit-box-orient: vertical;
    display: -webkit-box;
    flex: 1;
    -webkit-line-clamp: 2;
    line-height: 16px;
    margin: 0;
    overflow: hidden;
  }

  button {
    background-color: rgb(255 255 255);
    border: 1px solid rgb(180 180 180);
    border-radius: 3px;
    color: inherit;
    cursor: pointer;
    flex-shrink: 0;
    font: inherit;
    height: 22px;
    padding: 0 8px;

    &:hover {
      background-color: rgb(240 240 240);
    }

    &:focus-visible {
      outline: 2px solid rgb(0 120 215);
      outline-offset: 1px;
    }

    &.close {
      background-color: transparent;
      border: 0;
      display: grid;
      height: 24px;
      padding: 0;
      place-items: center;
      width: 24px;

      svg {
        fill: currentcolor;
        height: 10px;
        width: 10px;
      }

      &:hover {
        background-color: rgb(0 0 0 / 8%);
      }
    }

    &.link {
      background-color: transparent;
      border: 0;
      color: rgb(0 90 180);
      padding: 0 4px;
      text-decoration: underline;

      &:hover {
        background-color: transparent;
        color: rgb(0 60 130);
      }
    }
  }
`;

export default StyledNewTabBar;
