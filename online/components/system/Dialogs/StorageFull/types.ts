export type StorageFullChoice = "change-limit" | "close";

export type StorageFullRequest = {
  icon?: string;
  identity: string;
  limit: number;
  name: string;
  onClose?: (choice: StorageFullChoice) => void;
  used: number;
};
