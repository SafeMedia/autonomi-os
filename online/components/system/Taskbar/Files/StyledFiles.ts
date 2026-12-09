import { m as motion } from "motion/react";
import styled from "styled-components";
import TaskbarPanel from "components/system/Taskbar/TaskbarPanel";

const StyledFiles = styled(motion.div)`
  ${({ theme }) =>
    TaskbarPanel(
      theme.sizes.search.maxHeight,
      theme.sizes.search.size,
      theme.sizes.taskbar.button.width,
      true
    )}

  backdrop-filter: ${({ theme }) => `blur(${theme.sizes.taskbar.panelBlur})`};

  .container {
    display: flex;
    height: 100%;
    width: 100%;
  }

  .left-section {
    border-right: 1px solid hsl(0 0% 40% / 50%);
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    padding: 32px;

    .content-wrapper {
      display: flex;
      flex-direction: column;
      gap: 24px;

      h1 {
        color: #fff;
        font-size: 24px;
        font-weight: 600;
        margin: 0;
      }

      .info {
        color: rgb(200 200 200);
        display: flex;
        flex-direction: column;
        font-size: 15px;
        gap: 12px;

        p {
          margin: 0;
        }

        .label {
          color: rgb(150 150 150);
          font-size: 13px;
          margin-bottom: 4px;
        }

        .snapshot {
          .address {
            align-items: center;
            display: flex;
            gap: 8px;
          }

          .copy {
            background-color: transparent;
            border: 1px solid rgb(150 150 150);
            border-radius: 4px;
            color: rgb(200 200 200);
            cursor: pointer;
            font-size: 12px;
            padding: 2px 8px;

            &:hover {
              background-color: hsl(0 0% 25% / 50%);
              color: #fff;
            }
          }

          .saved {
            color: rgb(150 150 150);
            font-size: 12px;
            margin-top: 4px;
          }

          .refused {
            font-size: 12px;
            margin-top: 4px;
            max-width: 220px;
            overflow-wrap: anywhere;
          }
        }
      }
    }

    .sign-out-button {
      background-color: transparent;
      border: 1px solid rgb(150 150 150);
      border-radius: 4px;
      color: rgb(200 200 200);
      cursor: pointer;
      font-size: 14px;
      padding: 8px 16px;
      transition: all 0.2s;

      &:hover {
        background-color: hsl(0 0% 25% / 50%);
        border-color: rgb(200 200 200);
        color: #fff;
      }

      &:active {
        background-color: hsl(0 0% 20% / 70%);
      }
    }
  }

  .right-section {
    display: flex;
    flex: 1;
    padding: 32px;
  }
`;

export default StyledFiles;
