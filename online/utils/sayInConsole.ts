
export const KEPT_CONSOLE_METHOD = "info";

export const sayInConsole = (line: string, ...details: unknown[]): void => {
  console.info(line, ...details);
};
