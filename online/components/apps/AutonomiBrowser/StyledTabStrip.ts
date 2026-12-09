import styled from "styled-components";


const TAB_TEXT = "rgb(240 240 240)";

const StyledTabStrip = styled.nav`
  align-items: flex-end;
  background-color: rgb(50 50 50);
  display: flex;
  flex-shrink: 0;
  gap: 4px;
  height: 36px;
  padding: 4px 6px 0;

  ul {
    display: flex;
    flex: 0 1 auto;
    gap: 2px;
    list-style: none;
    margin: 0;
    min-width: 0;
    overflow: hidden;
    padding: 0;

    &.dragging {
      overflow: visible;
    }
  }

  li {
    align-items: center;
    background-color: rgb(72 72 72);
    border-radius: 8px 8px 0 0;
    color: ${TAB_TEXT};
    cursor: default;
    display: flex;
    flex: 0 1 160px;
    font-family: ${({ theme }) => theme.formats.systemFont};
    font-size: 12px;
    gap: 4px;
    height: 32px;
    min-width: 56px;
    overflow: hidden;
    padding: 0 4px 0 12px;
    touch-action: none;
    transition: transform 0.15s ease;
    user-select: none;
    width: 160px;

    &:hover {
      background-color: rgb(80 80 80);
    }

    &[aria-selected="true"] {
      background-color: rgb(87 87 87);
    }

    &.dragging {
      box-shadow: 0 2px 8px rgb(0 0 0 / 40%);
      opacity: 95%;
      position: relative;
      z-index: 1;
    }

    &:focus-visible {
      outline: 2px solid rgb(168 199 250);
      outline-offset: -2px;
    }

    span {
      flex: 1;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .tab-close {
      align-items: center;
      background-color: transparent;
      border: 0;
      border-radius: 50%;
      color: inherit;
      cursor: pointer;
      display: flex;
      flex-shrink: 0;
      font-size: 16px;
      height: 20px;
      justify-content: center;
      line-height: 1;
      padding: 0;
      width: 20px;

      &:hover {
        background-color: rgb(120 120 120);
      }
    }
  }

  .new-tab {
    align-items: center;
    border-radius: 50%;
    color: ${TAB_TEXT};
    display: flex;
    flex-shrink: 0;
    font-size: 20px;
    height: 28px;
    justify-content: center;
    line-height: 1;
    margin-bottom: 2px;
    padding: 0 0 2px;
    width: 28px;

    &:hover {
      background-color: rgb(103 103 103);
    }
  }
`;

export default StyledTabStrip;
