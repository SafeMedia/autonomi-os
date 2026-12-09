import { cpSync, readFileSync, writeFileSync } from "fs";
import { join } from "path";
import * as builder from "scripts/buildPacks";

const { ADDRESSES_FILE_NAME, PUBLISHING_FILE_NAME } = builder as unknown as {
  ADDRESSES_FILE_NAME: string;
  PUBLISHING_FILE_NAME: string;
};

export const onePackDir = (
  packsDir: string,
  id: string,
  into: string
): string | undefined => {
  cpSync(join(packsDir, id), join(into, id), { recursive: true });
  cpSync(
    join(packsDir, PUBLISHING_FILE_NAME),
    join(into, PUBLISHING_FILE_NAME)
  );

  const listed = JSON.parse(
    readFileSync(join(packsDir, ADDRESSES_FILE_NAME), "utf8")
  ) as Record<string, unknown>;
  const address = listed[id];

  if (typeof address !== "string") return undefined;
  writeFileSync(
    join(into, ADDRESSES_FILE_NAME),
    JSON.stringify({ [id]: address })
  );

  return address;
};
