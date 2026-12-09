import styled from "styled-components";
import StyledAutonomiAddFile from "components/apps/AutonomiAddFile/StyledAutonomiAddFile";


const MUTED = "#6b7280";
const ACCENT = "rgb(0 120 215)";

const StyledAutonomiDownload = styled(StyledAutonomiAddFile)`
  .address-field {
    display: flex;
    flex-direction: column;
    gap: 6px;
    margin-bottom: 12px;

    label {
      color: ${MUTED};
    }
  }

  .chosen {
    .kind {
      color: ${MUTED};
    }

    .address {
      border: 1px solid #cfd4da;
      border-radius: 6px;
      font-family: monospace;
      font-size: 11px;
      height: 28px;
      margin: 4px 0;
      padding: 0 8px;
      width: 100%;
    }

    .actions {
      align-items: center;
      flex-flow: row wrap;
      gap: 8px;
      margin-top: 4px;
    }

    .link {
      background: none;
      border: 0;
      color: ${ACCENT};
      cursor: pointer;
      font: inherit;
      padding: 0;
      text-decoration: underline;
    }
  }

  .folder {
    align-items: center;
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    margin-top: 8px;

    .path {
      flex: 1 1 160px;
      overflow-wrap: anywhere;
    }
  }
`;

export default StyledAutonomiDownload;
