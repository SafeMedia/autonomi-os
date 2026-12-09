import styled from "styled-components";
import StyledButton from "components/system/Dialogs/StyledButton";

const StyledFilePicker = styled.div`
  background-color: rgb(240 240 240);
  color: #000;
  display: flex;
  flex-direction: column;
  font-family: ${({ theme }) => theme.formats.systemFont};
  font-size: 12px;
  height: 100%;
  position: relative;
  width: 100%;

  nav.places {
    align-items: center;
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
    padding: 8px 10px 4px;

    ${StyledButton} {
      height: 22px;
      padding: 0 8px;
      width: auto;
    }

    output {
      flex: 1;
      min-width: 120px;
      overflow: hidden;
      padding: 0 4px;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
  }

  p.reason {
    margin: 2px 10px 0;
    overflow-wrap: anywhere;
  }

  ul.entries {
    background-color: #fff;
    border: 1px solid rgb(173 173 173);
    flex: 1;
    margin: 4px 10px;
    min-height: 80px;
    overflow: hidden auto;

    li {
      white-space: nowrap;

      button {
        align-items: center;
        background-color: transparent;
        border: 1px solid transparent;
        color: #000;
        display: flex;
        font-family: ${({ theme }) => theme.formats.systemFont};
        font-size: 12px;
        gap: 6px;
        height: 22px;
        padding: 0 6px;
        text-align: left;
        user-select: none;
        width: 100%;

        picture,
        img {
          flex-shrink: 0;
        }

        span.name {
          flex: 1;
          overflow: hidden;
          text-overflow: ellipsis;
        }

        span.size {
          color: rgb(96 96 96);
          padding-left: 8px;
        }

        &:hover {
          background-color: rgb(229 243 255);
        }

        &:focus-visible {
          border-color: rgb(0 120 215);
          outline: none;
        }
      }

      &.selected button {
        background-color: rgb(204 232 255);
      }
    }

    li.empty {
      color: rgb(96 96 96);
      padding: 4px 6px;
    }
  }

  form {
    display: grid;
    gap: 6px 8px;
    grid-template-columns: auto 1fr;
    padding: 4px 10px 8px;

    label {
      align-self: center;
    }

    input,
    select {
      background-color: #fff;
      border: 1px solid rgb(122 122 122);
      border-radius: 0;
      color: #000;
      font-family: ${({ theme }) => theme.formats.systemFont};
      font-size: 12px;
      height: 23px;
      padding: 0 5px;
      width: 100%;

      &:focus {
        border-color: rgb(0 120 215);
        outline: none;
      }
    }

    input:read-only {
      background-color: rgb(240 240 240);
    }
  }

  p.hint {
    color: rgb(96 96 96);
    margin: 0 10px 4px;
  }

  p.notice {
    color: rgb(164 38 44);
    margin: 0 10px 6px;
    min-height: 15px;
  }

  nav.actions {
    display: flex;
    gap: 8px;
    justify-content: flex-end;
    padding: 0 10px 10px;

    ${StyledButton} {
      width: 86px;
    }

    ${StyledButton}.choose {
      padding: 0 10px;
      width: auto;
    }
  }

  div.replace {
    background-color: rgb(240 240 240);
    border: 1px solid rgb(173 173 173);
    box-shadow: 0 2px 8px rgb(0 0 0 / 25%);
    left: 50%;
    max-width: 90%;
    padding: 16px;
    position: absolute;
    top: 50%;
    translate: -50% -50%;
    width: 340px;

    h2 {
      font-size: 13px;
      font-weight: 600;
      margin-bottom: 8px;
    }

    p {
      margin-bottom: 14px;
      overflow-wrap: anywhere;
    }

    nav {
      display: flex;
      gap: 8px;
      justify-content: flex-end;
    }
  }

  div.new-folder {
    align-items: center;
    display: flex;
    gap: 6px;
    margin: 4px 10px 0;

    input {
      background-color: #fff;
      border: 1px solid rgb(0 120 215);
      border-radius: 0;
      color: #000;
      flex: 1;
      font-family: ${({ theme }) => theme.formats.systemFont};
      font-size: 12px;
      height: 23px;
      min-width: 0;
      padding: 0 5px;

      &:focus {
        outline: none;
      }
    }

    ${StyledButton} {
      height: 23px;
      padding: 0 8px;
      width: auto;
    }
  }
`;

export default StyledFilePicker;
