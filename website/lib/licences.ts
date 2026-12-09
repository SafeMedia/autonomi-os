
const SPDX: Record<string, string> = {
  "apache-2.0": "Apache-2.0",
  "bsd-2-clause": "BSD-2-Clause",
  "bsd-3-clause": "BSD-3-Clause",
  "gpl-2.0": "GPL-2.0",
  "gpl-2.0-only": "GPL-2.0-only",
  "gpl-2.0-or-later": "GPL-2.0-or-later",
  "gpl-3.0": "GPL-3.0",
  "gpl-3.0-only": "GPL-3.0-only",
  "gpl-3.0-or-later": "GPL-3.0-or-later",
  isc: "ISC",
  "lgpl-2.1-or-later": "LGPL-2.1-or-later",
  "lgpl-3.0-or-later": "LGPL-3.0-or-later",
  mit: "MIT",
  "mpl-2.0": "MPL-2.0",
  "ofl-1.1": "OFL-1.1",
  wtfpl: "WTFPL",
  zlib: "Zlib",
};

const CC = /^CC (BY(?:-NC)?(?:-SA|-ND)?) (\d\.\d)(?: (US))?$/i;
const CC0 = /^CC0[ -]1\.0$/i;

export function licenceHref(name?: string): string | undefined {
  if (!name) return undefined;
  if (CC0.test(name)) return "https://creativecommons.org/publicdomain/zero/1.0/";
  const cc = CC.exec(name);
  if (cc) {
    const port = cc[3] ? `${cc[3].toLowerCase()}/` : "";
    return `https://creativecommons.org/licenses/${cc[1].toLowerCase()}/${cc[2]}/${port}`;
  }
  const spdx = SPDX[name.toLowerCase()];
  return spdx ? `https://spdx.org/licenses/${spdx}.html` : undefined;
}
