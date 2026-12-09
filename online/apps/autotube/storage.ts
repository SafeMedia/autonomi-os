
export const readStored = (key: string): string | undefined => {
  try {
    return window.localStorage.getItem(key) ?? undefined;
  } catch {
    return undefined;
  }
};

export const writeStored = (key: string, value: string): boolean => {
  try {
    window.localStorage.setItem(key, value);

    return true;
  } catch {
    return false;
  }
};

export const removeStored = (key: string): void => {
  try {
    window.localStorage.removeItem(key);
  } catch {
    // empty
  }
};

export const storedKeys = (): string[] => {
  try {
    return Object.keys(window.localStorage);
  } catch {
    return [];
  }
};

export const readStoredJson = <T>(
  key: string,
  parse: (value: unknown) => T
): T | undefined => {
  const text = readStored(key);

  if (text === undefined) return undefined;

  try {
    return parse(JSON.parse(text) as unknown);
  } catch {
    return undefined;
  }
};

export const writeStoredJson = (key: string, value: unknown): boolean =>
  writeStored(key, JSON.stringify(value));
