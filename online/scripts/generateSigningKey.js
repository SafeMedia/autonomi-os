const {
  createHash,
  createPrivateKey,
  createPublicKey,
  generateKeyPairSync,
  sign,
} = require("crypto");
const {
  chmodSync,
  existsSync,
  readFileSync,
  realpathSync,
  statSync,
  writeFileSync,
} = require("fs");
const { dirname, join, resolve, sep } = require("path");

const ROOT = join(__dirname, "..");
const KEY_ALGORITHM = "ed25519";
const KEY_FILE_MODE = 0o600;
const PUBLIC_KEY_BYTES = 32;
const OFFICIAL_KEYS_FILE = "utils/apps/officialKeys.ts";
const SIGNING_KEY_ENV = "PACK_SIGNING_KEY";
const USAGE = "Usage: yarn keys:generate --out <file>";

const fail = (message) => {
  throw new Error(message);
};

const isRecord = (value) =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const keyFingerprint = (publicKey) => {
  const raw =
    typeof publicKey === "string"
      ? Buffer.from(publicKey, "base64url")
      : undefined;

  if (
    !raw ||
    raw.length !== PUBLIC_KEY_BYTES ||
    raw.toString("base64url") !== publicKey
  ) {
    fail("a public key is 32 bytes in base64url");
  }

  const hex = createHash("sha256").update(raw).digest("hex");

  return [0, 4, 8, 12].map((start) => hex.slice(start, start + 4)).join(" ");
};

const generateKey = () => {
  const { privateKey, publicKey } = generateKeyPairSync(KEY_ALGORITHM);

  return {
    algorithm: KEY_ALGORITHM,
    publicKey: publicKey.export({ format: "jwk" }).x,
    privateKeyPkcs8: privateKey
      .export({ format: "der", type: "pkcs8" })
      .toString("base64"),
  };
};

const writeKeyFile = (path) => {
  const key = generateKey();

  writeFileSync(path, `${JSON.stringify(key, undefined, 2)}\n`, {
    flag: "wx",
    mode: KEY_FILE_MODE,
  });
  chmodSync(path, KEY_FILE_MODE);

  return {
    fingerprint: keyFingerprint(key.publicKey),
    publicKey: key.publicKey,
  };
};

const readKeyFile = (path) => {
  let data;

  try {
    data = JSON.parse(readFileSync(path, "utf8"));
  } catch {
    fail(`the signing key file ${path} cannot be read as JSON`);
  }

  if (
    !isRecord(data) ||
    data.algorithm !== KEY_ALGORITHM ||
    typeof data.publicKey !== "string" ||
    typeof data.privateKeyPkcs8 !== "string"
  ) {
    fail(`${path} is not an ${KEY_ALGORITHM} signing key file`);
  }

  let privateKey;

  try {
    privateKey = createPrivateKey({
      format: "der",
      key: Buffer.from(data.privateKeyPkcs8, "base64"),
      type: "pkcs8",
    });
  } catch {
    fail(`the private key in ${path} cannot be read`);
  }

  if (privateKey.asymmetricKeyType !== KEY_ALGORITHM) {
    fail(`the private key in ${path} is not an ${KEY_ALGORITHM} key`);
  }

  const publicKey = createPublicKey(privateKey).export({ format: "jwk" }).x;

  if (publicKey !== data.publicKey) {
    fail(`the public key in ${path} does not belong to its private key`);
  }

  return {
    fingerprint: keyFingerprint(publicKey),
    publicKey,
    sign: (bytes) => sign(null, bytes, privateKey),
  };
};

const parseArguments = (argv) => {
  let out;

  for (let index = 0; index < argv.length; index++) {
    const argument = argv[index];

    if (out !== undefined) fail(`only one --out <file> is accepted\n${USAGE}`);

    if (argument === "--out") {
      out = argv[index + 1];
      index += 1;
    } else if (argument.startsWith("--out=")) {
      out = argument.slice("--out=".length);
    } else {
      fail(`unexpected argument (only --out <file> is accepted)\n${USAGE}`);
    }
  }

  if (!out) fail(`--out <file> is required\n${USAGE}`);

  return resolve(out);
};

const isInside = (path, folder) =>
  path === folder ||
  path.startsWith(folder.endsWith(sep) ? folder : `${folder}${sep}`);

const assertOutsideRepository = (path, root) => {
  const folder = dirname(path);

  if (!existsSync(folder) || !statSync(folder).isDirectory()) {
    fail(`the folder ${folder} does not exist`);
  }
  if (isInside(realpathSync(folder), realpathSync(root))) {
    fail(
      `${path} is inside the repository; keep the signing key outside it (for example in your home folder)`
    );
  }
};

const main = (
  argv = process.argv.slice(2),
  { print = console.info, root = ROOT } = {}
) => {
  const path = parseArguments(argv);

  if (existsSync(path)) {
    fail(`${path} already exists; a key file is never overwritten`);
  }

  assertOutsideRepository(path, root);

  const { fingerprint, publicKey } = writeKeyFile(path);

  print(`Public key:  ${publicKey}`);
  print(`Fingerprint: ${fingerprint}`);
  print(
    `Add the public key to OFFICIAL_PACK_KEYS in ${OFFICIAL_KEYS_FILE} so packs signed with it show as Official.`
  );
  print(
    `Keep ${path} private (mode 600) and never put it in the repository; builds sign with it through ${SIGNING_KEY_ENV}=${path}.`
  );
};

module.exports = {
  KEY_ALGORITHM,
  KEY_FILE_MODE,
  SIGNING_KEY_ENV,
  keyFingerprint,
  main,
  readKeyFile,
  writeKeyFile,
};

if (require.main === module) {
  try {
    main();
  } catch (error) {
    console.error(`keys:generate: ${error.message}`);
    process.exitCode = 1;
  }
}
