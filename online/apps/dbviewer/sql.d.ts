
declare module "sql.js" {
  export type SqlValue = null | number | string | Uint8Array;

  export type ParamsObject = Record<string, SqlValue>;
  export type BindParams = ParamsObject | SqlValue[] | undefined;

  export type QueryExecResult = {
    columns: string[];
    values: SqlValue[][];
  };

  export type Statement = {
    bind: (params?: BindParams) => boolean;
    free: () => boolean;
    freemem: () => void;
    get: (params?: BindParams) => SqlValue[];
    getAsObject: (params?: BindParams) => ParamsObject;
    getColumnNames: () => string[];
    getNormalizedSQL: () => string;
    getSQL: () => string;
    reset: () => void;
    run: (params?: BindParams) => void;
    step: () => boolean;
  };

  export type AggregateFunctions = {
    finalize: (state: unknown) => SqlValue | undefined;
    init?: () => unknown;
    step: (state: unknown, ...args: SqlValue[]) => unknown;
  };

  export type Database = {
    close: () => void;
    create_aggregate: (name: string, functions: AggregateFunctions) => Database;
    create_function: (
      name: string,
      func: (...args: SqlValue[]) => SqlValue | undefined
    ) => Database;
    each: (
      sql: string,
      params: BindParams,
      callback: (row: ParamsObject) => void,
      done: () => void
    ) => Database;
    exec: (sql: string, params?: BindParams) => QueryExecResult[];
    export: () => Uint8Array;
    getRowsModified: () => number;
    iterateStatements: (sql: string) => Iterable<Statement>;
    prepare: (sql: string, params?: BindParams) => Statement;
    run: (sql: string, params?: BindParams) => Database;
  };

  export type SqlJsStatic = {
    Database: new (data?: ArrayLike<number> | null) => Database;
  };

  export type SqlJsConfig = {
    locateFile?: (file: string, scriptDirectory: string) => string;
    wasmBinary?: ArrayBuffer;
  };

  const initSqlJs: (config?: SqlJsConfig) => Promise<SqlJsStatic>;

  export default initSqlJs;
}
