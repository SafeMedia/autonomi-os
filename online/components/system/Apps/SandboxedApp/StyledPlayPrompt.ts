import styled, { keyframes } from "styled-components";

const appear = keyframes`
  from {
    opacity: 0;
    transform: translateY(4px);
  }

  to {
    opacity: 1;
    transform: none;
  }
`;

const StyledPlayPrompt = styled.div`
  align-items: center;
  display: flex;
  inset: 0;
  justify-content: center;
  pointer-events: none;
  position: absolute;
  z-index: 2;

  .card {
    align-items: center;
    animation: ${appear} 0.2s ease-out;
    background-color: rgb(24 24 24 / 94%);
    border: 1px solid rgb(255 255 255 / 12%);
    border-radius: 10px;
    box-shadow: 0 8px 24px rgb(0 0 0 / 45%);
    color: #fff;
    display: flex;
    flex-direction: column;
    font-family: ${({ theme }) => theme.formats.systemFont};
    gap: 10px;
    max-width: min(300px, calc(100% - 32px));
    padding: 18px 20px 12px;
    pointer-events: auto;
    text-align: center;
    user-select: none;
  }

  .play {
    align-items: center;
    background-color: #fff;
    border: 0;
    border-radius: 999px;
    color: #000;
    display: flex;
    font-family: inherit;
    font-size: 15px;
    font-weight: 600;
    gap: 6px;
    padding: 9px 22px 9px 16px;

    svg {
      fill: currentcolor;
      height: 18px;
      width: 18px;
    }

    &:hover {
      background-color: #e3e3e3;
    }

    &:focus-visible {
      outline: 2px solid #fff;
      outline-offset: 2px;
    }
  }

  p {
    color: rgb(255 255 255 / 80%);
    font-size: 12px;
    line-height: 1.45;
    margin: 0;
  }

  .not-now {
    background-color: transparent;
    border: 0;
    color: rgb(255 255 255 / 70%);
    font-family: inherit;
    font-size: 12px;
    padding: 2px 6px;

    &:hover {
      color: #fff;
      text-decoration: underline;
    }

    &:focus-visible {
      outline: 1px solid #fff;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .card {
      animation: none;
    }
  }
`;

export default StyledPlayPrompt;
