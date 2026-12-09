
let asked: readonly string[] | undefined;
const listeners = new Set<() => void>();

export const chooseInFilesToUpdate = (paths: readonly string[]): void => {
  asked = [...paths];
  listeners.forEach((listener) => listener());
};

export const takeFilesToChoose = (): readonly string[] | undefined => {
  const paths = asked;

  asked = undefined;

  return paths;
};

export const subscribeFilesToChoose = (listener: () => void): (() => void) => {
  listeners.add(listener);

  return () => {
    listeners.delete(listener);
  };
};
