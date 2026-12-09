import { css } from "styled-components";

const FocusRing = css`
  box-shadow: inset 0 0 0 3px var(--focus-inner, rgb(0 0 0));
  outline: 2px solid var(--focus-outer, rgb(255 255 255));
  outline-offset: -2px;
`;

export default FocusRing;
