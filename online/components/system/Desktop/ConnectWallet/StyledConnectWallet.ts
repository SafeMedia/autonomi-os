import styled from "styled-components";

const StyledConnectWallet = styled.div`
  position: absolute;
  right: 4px;
  top: 5px;
  width: ${({ theme }) => theme.sizes.fileManager.gridEntryWidth};

  button {
    cursor: default;
    display: flex;
    justify-content: center;
    outline-offset: -2px;
    padding: ${({ theme }) => theme.sizes.fileEntry.iconPadding};
    width: 100%;

    figure {
      display: flex;
      flex-direction: column;
      margin-bottom: -2px;
      place-items: center;

      figcaption {
        color: ${({ theme }) => theme.colors.fileEntry.text};
        font-size: ${({ theme }) => theme.sizes.fileEntry.fontSize};
        line-height: 1.2;
        margin: 1px 0;
        padding: 2px 0;
        text-align: center;
        text-shadow: ${({ theme }) => theme.colors.fileEntry.textShadow};
      }

      picture {
        height: ${({ theme }) => theme.sizes.fileEntry.iconSize};
        width: ${({ theme }) => theme.sizes.fileEntry.iconSize};
      }
    }

    &:hover {
      background-color: ${({ theme }) => theme.colors.fileEntry.background};
      outline: 1px solid ${({ theme }) => theme.colors.fileEntry.border};
    }

    &:focus-visible {
      background-color: ${({ theme }) =>
        theme.colors.fileEntry.backgroundFocused};
      outline: 1px solid ${({ theme }) => theme.colors.fileEntry.borderFocused};
    }
  }
`;

export default StyledConnectWallet;
