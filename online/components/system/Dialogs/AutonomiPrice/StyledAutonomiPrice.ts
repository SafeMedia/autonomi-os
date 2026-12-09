import styled from "styled-components";
import StyledButton from "components/system/Dialogs/StyledButton";

const StyledAutonomiPrice = styled.div`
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
    padding: 16px 16px 12px;

    picture,
    img {
      flex-shrink: 0;
    }

    p {
      line-height: 16px;
      margin: 0;
      overflow-wrap: anywhere;
      user-select: text;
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

export default StyledAutonomiPrice;
