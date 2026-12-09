export type AppStoreRequest = {
  app?: string;
  catalog?: string;
  catalogAddress?: string;
  reinstall?: string;
  section?: "models" | "storage";
};
