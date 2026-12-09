import styled from "styled-components";
import { PAGE_GAP_PX } from "components/apps/PDF/layout";
import Message from "styles/common/Message";
import ScrollBars from "styles/common/ScrollBars";


const StyledPDF = styled.div`
  ${ScrollBars()};

  contain: strict;
  display: block;
  overflow: auto;
  position: relative;
  top: 40px;

  && {
    height: ${({ theme }) =>
      `calc(100% - ${theme.sizes.titleBar.height}px - 40px)`};
  }

  ol.pages {
    margin: 0;
    padding: 0 0 ${PAGE_GAP_PX}px;
  }

  li {
    margin: 0;
    padding: ${PAGE_GAP_PX}px ${PAGE_GAP_PX}px 0;
  }

  .sheet {
    background-color: #fff;
    box-shadow: 0 0 5px hsl(0 0% 10% / 50%);
    margin: 0 auto;
    position: relative;
  }

  canvas {
    height: 100%;
    inset: 0;
    position: absolute;
    width: 100%;
  }

  &.drop {
    ${Message("Drop PDF file here", "#fff")};
  }
`;

export default StyledPDF;
