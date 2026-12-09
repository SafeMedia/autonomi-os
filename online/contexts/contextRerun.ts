
type ContextsGlobal = typeof globalThis & { __osContextsMade?: Set<string> };

const contextsMade = (): Set<string> => {
  const page = globalThis as ContextsGlobal;

  page.__osContextsMade ??= new Set<string>();

  return page.__osContextsMade;
};

export const madeBefore = (
  name: string,
  made: Set<string> = contextsMade()
): boolean => {
  if (!name) return false;
  if (made.has(name)) return true;

  made.add(name);

  return false;
};

export const reloadIfMadeBefore = (
  name: string,
  reload: () => void = () => window.location.reload()
): void => {
  if (
    process.env.NODE_ENV === "development" &&
    typeof window === "object" &&
    madeBefore(name)
  ) {
    reload();
  }
};
