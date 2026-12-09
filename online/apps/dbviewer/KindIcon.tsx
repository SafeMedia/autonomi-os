import { memo } from "react";
import { BracesIcon, DatabaseIcon, TableIcon } from "apps/dbviewer/icons";
import { type SourceKind } from "apps/dbviewer/kinds";


type KindIconProps = { kind: SourceKind; size?: number };

const KindIcon: FC<KindIconProps> = ({ kind, size = 16 }) => {
  switch (kind) {
    case "sqlite":
      return <DatabaseIcon size={size} />;
    case "json":
    case "jsonl":
      return <BracesIcon size={size} />;
    default:
      return <TableIcon size={size} />;
  }
};

export default memo(KindIcon);
