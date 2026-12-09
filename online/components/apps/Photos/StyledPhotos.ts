import styled from "styled-components";
import Message from "styles/common/Message";

const buttonSize = "48px";
const paddingSize = "32px";

type StyledPhotosProps = {
  $showImage: boolean;
};

const StyledPhotos = styled.div<StyledPhotosProps>`
  background-color: #222;
  display: flex;
  height: 100%;
  padding-bottom: ${paddingSize};
  padding-top: ${buttonSize};
  position: relative;

  svg {
    fill: #fff;
  }

  figure {
    display: flex;
    height: 100%;
    margin: 0 ${paddingSize} ${paddingSize};
    overflow: hidden;
    place-content: center;
    place-items: center;
    width: 100%;

    .remote-status {
      bottom: 8px;
      color: rgb(220 220 220);
      font-size: 12px;
      left: 0;
      margin: 0;
      position: absolute;
      text-align: center;
      width: 100%;
    }

    div {
      color: rgb(167 167 167);
      font-size: 13px;
      padding: 0 38px;
      text-align: center;
    }

    img {
      display: ${({ $showImage }) => ($showImage ? "block" : "none")};
      max-height: 100%;
      max-width: 100%;
    }
  }

  nav {
    display: flex;
    height: ${buttonSize};
    place-content: center;
    place-items: center;
    position: absolute;

    &.top {
      place-content: flex-start;
      top: 0;
      width: 100%;

      .address {
        display: flex;
        flex-shrink: 1;
        gap: 6px;
        margin: 0 12px;
        min-width: 0;

        input {
          background-color: rgb(0 0 0 / 35%);
          border: 1px solid rgb(255 255 255 / 20%);
          border-radius: 4px;
          color: #fff;
          font-family: ui-monospace, Menlo, Consolas, monospace;
          font-size: 12px;
          min-width: 0;
          padding: 4px 6px;
          width: 180px;
        }

        .view {
          background-color: rgb(255 255 255 / 10%);
          border: 1px solid rgb(255 255 255 / 20%);
          border-radius: 4px;
          color: #fff;
          font-size: 12px;
          height: auto;
          padding: 4px 10px;
          width: auto;
        }
      }

      svg {
        height: 16px;
      }
    }

    &.bottom {
      bottom: 0;
      right: 0;

      svg {
        height: 20px;
        margin-top: 2px;
      }
    }

    button {
      height: ${buttonSize};
      width: ${buttonSize};

      &:disabled {
        pointer-events: none;

        svg {
          fill: rgb(125 125 125);
        }
      }

      &:hover {
        background-color: rgb(75 75 75 / 50%);
      }

      &:active {
        background-color: rgb(100 100 100 / 50%);
      }
    }
  }

  &.drop {
    ${Message("Drop photo file here", "#fff")};
  }
`;

export default StyledPhotos;
