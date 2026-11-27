import { isTauri } from "@tauri-apps/api/core";
import { tauriStore } from "./tauri";
import { webStore } from "./web";

export type { BookMeta } from "./types";

export const {
  listBooks,
  saveBook,
  getBookFile,
  getBookMeta,
  deleteBook,
  saveLocation,
  getLocations,
  saveLocations,
  setFinished,
} = isTauri() ? tauriStore : webStore;
