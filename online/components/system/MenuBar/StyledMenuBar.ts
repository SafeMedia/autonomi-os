import styled from "styled-components";

export const MENU_BAR_HEIGHT = 22;

const ACCENT = "rgb(0 120 215)";

const StyledMenuBar = styled.nav`
  background-color: rgb(240 240 240);
  border-bottom: 1px solid rgb(229 229 229);
  display: flex;
  flex: none;
  height: ${MENU_BAR_HEIGHT}px;
  padding: 0 2px;

  button {
    background-color: transparent;
    border: 1px solid transparent;
    color: #000;
    font-family: ${({ theme }) => theme.formats.systemFont};
    font-size: 12px;
    padding: 0 8px;

    &:hover {
      background-color: rgb(229 241 251);
      border-color: ${ACCENT};
    }

    &[aria-expanded="true"] {
      background-color: rgb(204 228 247);
      border-color: rgb(0 84 153);
    }

    &:focus-visible {
      outline: 1px solid ${ACCENT};
      outline-offset: -2px;
    }
  }
`;

export default StyledMenuBar;
