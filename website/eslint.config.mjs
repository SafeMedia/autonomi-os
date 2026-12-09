import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const config = [
  ...nextVitals,
  ...nextTs,
  {
    ignores: [".next/**", "out/**", "node_modules/**", ".screens/**", ".shots/**", ".wiki/**", "public/developers/**", "next-env.d.ts"],
  },
  {
    rules: { "@next/next/no-img-element": "off" },
  },
];

export default config;
