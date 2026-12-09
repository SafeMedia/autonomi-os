import styled from "styled-components";
import Message from "styles/common/Message";


export const StyledScreen = styled.div`
  flex: 1;
  min-height: 0;
  position: relative;

  .library > & {
    display: none;
  }

  &.drop {
    ${Message("Drop rom file here", "#f1f1f1")};
  }
`;
