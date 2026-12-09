const notInTests = (): never => {
  throw new Error("The SDK's staging is not available in tests");
};

export const newStagingSessionId = (): string => notInTests();
export const assertStagingSupported = (): void => notInTests();
export const requestPersistentStaging = (): Promise<void> =>
  Promise.reject(new Error("The SDK's staging is not available in tests"));
export const stagingBudget = (): Promise<number> =>
  Promise.reject(new Error("The SDK's staging is not available in tests"));
export const openStagingSession = (): never => notInTests();
export const loadStagedRecord = (): Promise<Uint8Array> =>
  Promise.reject(new Error("The SDK's staging is not available in tests"));
