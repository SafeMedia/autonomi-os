import styled from "styled-components";

const StyledNotices = styled.section`
  display: flex;
  flex-direction: column;
  gap: 8px;
  max-width: 100%;
  pointer-events: none;
  width: 340px;

  &:not(:empty) {
    margin-top: 8px;
  }

  .notice {
    animation: notice-in 0.2s ease-out;
    background-color: hsl(0 0% 13% / 95%);
    border: 1px solid hsl(0 0% 40% / 75%);
    box-shadow: 0 0 10px 0 hsl(0 0% 0% / 50%);
    color: #fff;
    display: flex;
    font-family: ${({ theme }) => theme.formats.systemFont};
    font-size: 12px;
    gap: 12px;
    padding: 12px 6px 12px 12px;
    pointer-events: auto;
    user-select: none;

    picture,
    img {
      flex-shrink: 0;
    }
  }

  .words {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: 4px;
    min-width: 0;

    p {
      color: hsl(0 0% 100% / 80%);
      line-height: 16px;
      margin: 0;
      overflow-wrap: anywhere;
    }

    .title {
      color: #fff;
      font-size: 13px;
      font-weight: 600;
    }
  }

  progress {
    appearance: none;
    background-color: hsl(0 0% 100% / 15%);
    border: 0;
    height: 4px;
    margin-top: 4px;
    width: 100%;

    &::-webkit-progress-bar {
      background-color: hsl(0 0% 100% / 15%);
    }

    &::-webkit-progress-value {
      background-color: rgb(0 120 215);
    }

    &::-moz-progress-bar {
      background-color: rgb(0 120 215);
    }
  }

  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    margin-top: 6px;
  }

  .action {
    background-color: rgb(0 120 215);
    border: 1px solid transparent;
    color: #fff;
    font: inherit;
    padding: 3px 12px;

    &:hover {
      background-color: rgb(0 99 177);
    }

    &:focus-visible {
      outline: 2px solid #fff;
      outline-offset: 1px;
    }

    &.second {
      background-color: hsl(0 0% 100% / 12%);
      border-color: hsl(0 0% 100% / 25%);

      &:hover {
        background-color: hsl(0 0% 100% / 22%);
      }
    }
  }

  .close {
    align-self: flex-start;
    background-color: transparent;
    border: 0;
    color: #fff;
    display: grid;
    flex-shrink: 0;
    height: 24px;
    padding: 0;
    place-items: center;
    width: 24px;

    svg {
      fill: currentcolor;
      height: 10px;
      width: 10px;
    }

    &:hover {
      background-color: hsl(0 0% 100% / 15%);
    }

    &:focus-visible {
      outline: 2px solid #fff;
    }
  }

  @keyframes notice-in {
    from {
      opacity: 0%;
      transform: translateY(8px);
    }

    to {
      opacity: 100%;
      transform: none;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .notice {
      animation: none;
    }
  }
`;

export default StyledNotices;
