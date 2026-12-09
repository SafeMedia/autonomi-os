import initSqlJs, { type SqlJsStatic } from "sql.js";


export const WASM_PATH = "dist/sql-wasm.wasm";

export const ENGINE_NOT_LOADED_TEXT =
  "SQLite could not be loaded in this window: database files cannot be opened.";

let loading: Promise<SqlJsStatic> | undefined;

export const canLoadEngine = (): boolean => typeof WebAssembly === "object";

const inNode = (): boolean =>
  typeof process === "object" && typeof process.versions?.node === "string";

export const loadEngine = (): Promise<SqlJsStatic> => {
  if (!loading) {
    loading = initSqlJs(
      inNode()
        ? {}
        : {
            locateFile: (file: string) =>
              file.endsWith(".wasm") ? WASM_PATH : file,
          }
    ).catch((error: unknown) => {
      loading = undefined;
      throw error;
    });
  }

  return loading;
};

export const engineVersion = async (): Promise<string> => {
  const SQL = await loadEngine();
  const db = new SQL.Database();

  try {
    const [result] = db.exec("SELECT sqlite_version()");

    return String(result?.values[0]?.[0] ?? "");
  } finally {
    db.close();
  }
};
