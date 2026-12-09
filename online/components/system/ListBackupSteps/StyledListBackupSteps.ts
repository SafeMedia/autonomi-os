import styled from "styled-components";

const StyledListBackupSteps = styled.ol`
  display: flex;
  flex-wrap: wrap;
  font-size: 11.5px;
  gap: 2px 12px;
  list-style: none;
  margin: 4px 0 0;
  padding: 0;

  li::before {
    content: "○ ";
  }

  li.done::before {
    content: "✓ ";
  }

  li.current {
    font-weight: 600;
  }

  li.current::before {
    content: "● ";
  }

  li.ahead {
    opacity: 60%;
  }
`;

export default StyledListBackupSteps;
