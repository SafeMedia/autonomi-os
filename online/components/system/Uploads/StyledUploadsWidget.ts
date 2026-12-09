import styled from "styled-components";


const ACCENT = "rgb(0 120 215)";
const LINK = "rgb(153 204 255)";
const FAILED = "rgb(255 153 153)";
const RULE = "hsl(0 0% 100% / 12%)";

const StyledUploadsWidget = styled.section`
  animation: uploads-in 0.2s ease-out;
  background-color: hsl(0 0% 13% / 95%);
  border: 1px solid hsl(0 0% 40% / 75%);
  box-shadow: 0 0 10px 0 hsl(0 0% 0% / 50%);
  color: #fff;
  font-family: ${({ theme }) => theme.formats.systemFont};
  font-size: 12px;
  max-width: 100%;
  pointer-events: auto;
  user-select: none;
  width: 340px;

  button {
    font: inherit;
  }

  p {
    line-height: 16px;
    margin: 0;
    overflow-wrap: anywhere;
  }

  .cancel {
    background-color: transparent;
    border: 0;
    color: #fff;
    display: grid;
    flex-shrink: 0;
    height: 20px;
    padding: 0;
    place-items: center;
    width: 20px;

    svg {
      fill: currentcolor;
      height: 9px;
      width: 9px;
    }

    &:hover {
      background-color: hsl(0 0% 100% / 15%);
    }
  }

  > header {
    align-items: center;
    display: flex;

    .title {
      background-color: transparent;
      border: 0;
      color: #fff;
      flex: 1;
      font-size: 13px;
      font-weight: 600;
      padding: 8px 12px;
      text-align: left;
    }

    .toggle {
      background-color: transparent;
      border: 0;
      color: #fff;
      display: grid;
      height: 34px;
      padding: 0;
      place-items: center;
      width: 34px;

      svg {
        fill: currentcolor;
        height: 10px;
        transition: transform 0.15s ease-out;
        width: 10px;
      }

      &[aria-expanded="false"] svg {
        transform: rotate(180deg);
      }
    }

    .title:hover,
    .toggle:hover {
      background-color: hsl(0 0% 100% / 8%);
    }
  }

  ul {
    border-top: 1px solid ${RULE};
    list-style: none;
    margin: 0;
    padding: 0 12px;
  }

  .upload {
    border-bottom: 1px solid ${RULE};
    display: flex;
    flex-direction: column;
    gap: 4px;
    padding: 8px 0;

    &:last-child {
      border-bottom: 0;
    }
  }

  .head {
    align-items: center;
    display: flex;
    gap: 8px;
    min-height: 20px;
  }

  .name {
    flex: 1;
    font-weight: 600;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  progress {
    accent-color: ${ACCENT};
    height: 6px;
    width: 100%;
  }

  .status {
    color: hsl(0 0% 100% / 80%);
  }

  .failed .status {
    color: ${FAILED};
  }

  .where {
    color: hsl(0 0% 100% / 60%);
    font-size: 11px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .actions,
  .address {
    align-items: center;
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }

  .short,
  .full {
    font-family: monospace;
  }

  .full {
    user-select: all;
  }

  .private {
    border: 1px solid hsl(0 0% 100% / 35%);
    border-radius: 3px;
    color: hsl(0 0% 100% / 80%);
    font-size: 11px;
    line-height: 17px;
    padding: 0 6px;
  }

  .actions button,
  .address button {
    background-color: hsl(0 0% 100% / 10%);
    border: 1px solid hsl(0 0% 100% / 25%);
    color: #fff;
    height: 21px;
    padding: 0 10px;

    &:hover {
      background-color: hsl(0 0% 100% / 20%);
    }
  }

  .actions .pay {
    background-color: ${ACCENT};
    border-color: ${ACCENT};

    &:hover {
      background-color: rgb(16 110 190);
    }
  }

  .more {
    background-color: transparent;
    border: 0;
    border-top: 1px solid ${RULE};
    color: ${LINK};
    display: block;
    padding: 8px 12px;
    text-align: left;
    width: 100%;

    &:hover {
      text-decoration: underline;
    }
  }

  button:focus-visible {
    outline: 2px solid #fff;
    outline-offset: -2px;
  }

  @keyframes uploads-in {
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
    animation: none;

    > header .toggle svg {
      transition: none;
    }
  }
`;

export default StyledUploadsWidget;
