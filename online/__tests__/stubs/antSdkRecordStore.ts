const refused = (): Promise<never> =>
  Promise.reject(new Error("The SDK's record store is not available in tests"));

export const putStagedRecord = (): Promise<never> => refused();
export const getStagedRecord = (): Promise<never> => refused();
export const deleteStagedRecordRange = (): Promise<never> => refused();
export const deleteStagedSession = (): Promise<never> => refused();
export const saveUploadCheckpoint = (): Promise<never> => refused();
export const storedUploadCheckpoints = (): Promise<never> => refused();
export const deleteUploadCheckpoint = (): Promise<never> => refused();
