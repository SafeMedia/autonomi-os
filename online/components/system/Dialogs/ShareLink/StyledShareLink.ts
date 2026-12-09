import styled from "styled-components";
import StyledButton from "components/system/Dialogs/StyledButton";

const StyledShareLink = styled.div`
  background-color: #fff;
  color: #000;
  display: flex;
  flex-direction: column;
  font-family: ${({ theme }) => theme.formats.systemFont};
  font-size: 12px;
  height: 100%;
  width: 100%;

  figure {
    align-items: flex-start;
    display: flex;
    flex: 1;
    gap: 12px;
    margin: 0;
    min-height: 0;
    overflow: hidden auto;
    padding: 16px 16px 10px;

    picture,
    img {
      flex-shrink: 0;
    }

    figcaption {
      display: flex;
      flex: 1;
      flex-direction: column;
      gap: 8px;
      min-width: 0;
    }

    p {
      line-height: 16px;
      margin: 0;
      overflow-wrap: anywhere;
      user-select: text;
    }

    input[type="text"] {
      border: 1px solid rgb(122 122 122);
      color: #000;
      font-family: inherit;
      font-size: 12px;
      height: 24px;
      padding: 0 6px;
      width: 100%;

      &:focus {
        border-color: rgb(0 120 215);
        outline: 1px solid rgb(0 120 215);
      }
    }

    label {
      align-items: center;
      display: flex;
      gap: 6px;
      width: fit-content;
    }

    .note {
      color: rgb(80 80 80);
    }

    .refused {
      color: rgb(160 0 0);
    }
  }

  nav {
    background-color: rgb(240 240 240);
    display: flex;
    gap: 8px;
    justify-content: flex-end;
    padding: 10px 12px;

    ${StyledButton} {
      min-width: 86px;
      padding: 0 12px;
      place-items: center;
      white-space: nowrap;
      width: auto;
    }
  }
`;

export default StyledShareLink;
