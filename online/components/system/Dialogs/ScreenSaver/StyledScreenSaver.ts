import styled from "styled-components";
import { MAX_ZINDEX } from "utils/constants";

const StyledScreenSaver = styled.div`
  inset: 0;
  outline: none;
  position: absolute;
  z-index: ${MAX_ZINDEX};

  iframe {
    background-color: transparent;
    border: none;
    display: block;
    height: 100%;
    pointer-events: none;
    width: 100%;
  }
`;

export default StyledScreenSaver;
