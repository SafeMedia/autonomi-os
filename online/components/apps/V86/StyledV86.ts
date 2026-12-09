import styled from "styled-components";


const StyledV86 = styled.div`
  align-items: center;
  background-color: #000;
  display: flex;
  flex: 1;
  justify-content: center;
  min-height: 0;

  canvas {
    background-color: #000;
    flex-shrink: 0;
  }

  > div {
    flex-shrink: 0;
    width: max-content;
  }

  div {
    font-family:
      "Liberation Mono", "DejaVu Sans Mono", "Courier New", monospace;
    font-size: 14px;
    font-weight: 700;
    line-height: normal;
    position: relative;
    white-space: pre;
  }
`;

export default StyledV86;
