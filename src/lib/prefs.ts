import { isTauri } from "@tauri-apps/api/core";
import {
  BaseDirectory,
  mkdir,
  readTextFile,
  rename,
  writeTextFile,
} from "@tauri-apps/plugin-fs";

const baseDir = BaseDirectory.AppData;
const FILE = "settings.json";

let data: Record<string, string> = {};
let queue: Promise<void> = Promise.resolve();

// call once before rendering
export async function initPrefs() {
  if (!isTauri()) return;
  try {
    data = JSON.parse(await readTextFile(FILE, { baseDir })) ?? {};
  } catch {
    // first run or unreadable file, use defaults
  }
}

async function write() {
  // also creates the app data folder on first run
  await mkdir("books", { baseDir, recursive: true });
  await writeTextFile(`${FILE}.tmp`, JSON.stringify(data), { baseDir });
  await rename(`${FILE}.tmp`, FILE, {
    oldPathBaseDir: baseDir,
    newPathBaseDir: baseDir,
  });
}

export const prefs = {
  getItem(key: string): string | null {
    return isTauri() ? (data[key] ?? null) : localStorage.getItem(key);
  },
  setItem(key: string, value: string) {
    if (!isTauri()) return localStorage.setItem(key, value);
    if (data[key] === value) return;
    data[key] = value;
    // one write at a time
    queue = queue
      .then(write)
      .catch((e) => console.error("settings save failed", e));
  },
};
