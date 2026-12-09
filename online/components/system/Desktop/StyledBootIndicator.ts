import styled, { keyframes } from "styled-components";

const appear = keyframes`
  from {
    opacity: 0;
  }

  to {
    opacity: 1;
  }
`;

const spin = keyframes`
  to {
    transform: rotate(360deg);
  }
`;

const StyledBootIndicator = styled.div`
  align-items: center;
  animation: ${appear} 0.3s ease-in;
  background-color: rgb(0 0 0 / 55%);
  border-radius: 8px;
  color: #fff;
  display: flex;
  font-family: ${({ theme }) => theme.formats.systemFont};
  font-size: 14px;
  gap: 10px;
  left: 50%;
  padding: 12px 16px;
  pointer-events: none;
  position: absolute;
  top: 50%;
  transform: translate(-50%, -50%);
  user-select: none;

  .spinner {
    animation: ${spin} 0.9s linear infinite;
    border: 2px solid rgb(255 255 255 / 30%);
    border-radius: 50%;
    border-top-color: #fff;
    height: 16px;
    width: 16px;
  }

  @media (prefers-reduced-motion: reduce) {
    animation: none;

    .spinner {
      animation: none;
    }
  }
`;

export default StyledBootIndicator;
