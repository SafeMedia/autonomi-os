import styled from "styled-components";

export const ONLINE_IMAGES_BAR_HEIGHT = 30;

const StyledOnlineImagesBar = styled.div`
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
  height: ${ONLINE_IMAGES_BAR_HEIGHT}px;
  padding: 0 8px;
  width: 100%;

  p {
    flex: 1;
    margin: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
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
  }
`;

export default StyledOnlineImagesBar;
