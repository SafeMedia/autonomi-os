import { memo } from "react";
import {
  OFFICIAL_LABEL,
  type PublisherDescription,
} from "components/apps/AppStore/functions";

type PublisherLineProps = {
  signer: PublisherDescription;
};

const PublisherLine: FC<PublisherLineProps> = ({ signer }) => (
  <p className="publisher">
    {signer.official && (
      <>
        <strong className="official">{OFFICIAL_LABEL}</strong>
        {" · "}
      </>
    )}
    {signer.signer}
  </p>
);

export default memo(PublisherLine);
