import styled from "styled-components";
import VisuallyHidden from "styles/common/VisuallyHidden";


export const BACK_LABEL = "◀ Library";

const StyledShell = styled.div`
  background-color: #000;
  display: flex;
  flex-direction: column;
  height: 100%;
  width: 100%;

  .top {
    flex-shrink: 0;
    position: relative;

    > .question {
      background-color: rgb(11 16 32 / 96%);
      border-bottom: 1px solid rgb(255 255 255 / 12%);
      box-shadow: 0 8px 24px rgb(0 0 0 / 50%);
      color: #e2e8f0;
      display: flex;
      flex-direction: column;
      font-family: ${({ theme }) => theme.formats.systemFont};
      font-size: 12px;
      gap: 8px;
      left: 0;
      padding: 10px 12px;
      position: absolute;
      right: 0;
      top: 100%;
      z-index: 1;

      p {
        line-height: 18px;
        margin: 0;
      }

      .row {
        display: flex;
        gap: 8px;
      }
    }
  }

  .playbar {
    align-items: center;
    background-color: #0b1020;
    border-bottom: 1px solid rgb(255 255 255 / 12%);
    color: #e2e8f0;
    display: flex;
    flex-shrink: 0;
    font-family: ${({ theme }) => theme.formats.systemFont};
    font-size: 12px;
    gap: 10px;
    padding: 4px 8px;

    span {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .said {
      ${VisuallyHidden};
    }
  }

  .playbar,
  .top > .question {
    button {
      background-color: rgb(255 255 255 / 6%);
      border: 1px solid rgb(255 255 255 / 12%);
      border-radius: 6px;
      color: inherit;
      cursor: pointer;
      font-family: inherit;
      font-size: 12px;
      padding: 3px 8px;
      white-space: nowrap;

      &:disabled {
        cursor: default;
        opacity: 50%;
      }

      &:hover:not(:disabled) {
        background-color: rgb(255 255 255 / 12%);
      }
    }
  }
`;

export default StyledShell;
