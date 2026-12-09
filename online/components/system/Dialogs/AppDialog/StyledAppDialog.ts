import styled from "styled-components";
import StyledButton from "components/system/Dialogs/StyledButton";

const StyledAppDialog = styled.div`
  background-color: #fff;
  color: #000;
  font-family: ${({ theme }) => theme.formats.systemFont};
  font-size: 12px;
  height: 100%;
  width: 100%;

  form {
    display: flex;
    flex-direction: column;
    height: 100%;
  }

  figure {
    align-items: flex-start;
    display: flex;
    flex: 1;
    gap: 12px;
    margin: 0;
    min-height: 0;
    overflow: hidden auto;
    padding: 16px 16px 12px;

    picture,
    img {
      flex-shrink: 0;
    }

    .words {
      display: flex;
      flex: 1;
      flex-direction: column;
      gap: 10px;
      min-width: 0;
    }

    p {
      line-height: 16px;
      margin: 0;
      overflow-wrap: anywhere;
      user-select: text;
      white-space: pre-wrap;
    }

    input {
      border: 1px solid rgb(122 122 122);
      border-radius: 0;
      font-family: inherit;
      font-size: 12px;
      height: 23px;
      padding: 0 5px 2px;
      width: 100%;

      &:focus {
        border-color: rgb(0 120 215);
        outline: 0;
      }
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

export default StyledAppDialog;
