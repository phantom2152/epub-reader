import {
  BaseDirectory,
  exists,
  mkdir,
  readDir,
  readFile,
  readTextFile,
  remove,
  rename,
  writeFile,
  writeTextFile,
} from "@tauri-apps/plugin-fs";
import type { BookMeta, BookStore } from "./types";

const baseDir = BaseDirectory.AppData;
const validId = (id: string) => /^[\w-]+$/.test(id);

type DiskMeta = Omit<BookMeta, "cover"> & { coverType: string | null };

function dir(id: string) {
  // ids can come from the URL, so never let one escape the books folder
  if (!validId(id)) throw new Error("Invalid book id");
  return `books/${id}`;
}

// run writes for one book one at a time
const queues = new Map<string, Promise<unknown>>();
function queued<T>(id: string, task: () => Promise<T>): Promise<T> {
  const next = (queues.get(id) ?? Promise.resolve()).catch(() => {}).then(task);
  queues.set(id, next);
  return next;
}

// write to a temp file first, so a crash can't leave half a file
async function writeSafe(path: string, text: string) {
  await writeTextFile(`${path}.tmp`, text, { baseDir });
  await rename(`${path}.tmp`, path, {
    oldPathBaseDir: baseDir,
    newPathBaseDir: baseDir,
  });
}

async function readMeta(id: string): Promise<DiskMeta | undefined> {
  try {
    return JSON.parse(await readTextFile(`${dir(id)}/meta.json`, { baseDir }));
  } catch {
    return undefined;
  }
}

async function toBook({ coverType, ...meta }: DiskMeta): Promise<BookMeta> {
  let cover: Blob | null = null;
  if (coverType !== null) {
    try {
      const bytes = await readFile(`${dir(meta.id)}/cover`, { baseDir });
      cover = new Blob([new Uint8Array(bytes)], { type: coverType });
    } catch {
      // missing cover, show the title instead
    }
  }
  return { ...meta, cover };
}

const update = (id: string, patch: Partial<DiskMeta>) =>
  queued(id, async () => {
    const meta = await readMeta(id);
    if (!meta) return;
    await writeSafe(
      `${dir(id)}/meta.json`,
      JSON.stringify({ ...meta, ...patch }),
    );
  });

export const tauriStore: BookStore = {
  async listBooks() {
    if (!(await exists("books", { baseDir }))) return [];
    const entries = await readDir("books", { baseDir });
    const metas = await Promise.all(
      entries
        .filter((e) => e.isDirectory && validId(e.name))
        .map((e) => readMeta(e.name)),
    );
    const books = await Promise.all(
      metas.filter((m): m is DiskMeta => !!m).map(toBook),
    );
    return books.sort(
      (a, b) => (b.lastReadAt ?? b.addedAt) - (a.lastReadAt ?? a.addedAt),
    );
  },

  async saveBook({ cover, ...meta }, data) {
    const path = dir(meta.id);
    await mkdir(path, { baseDir, recursive: true });
    await writeFile(`${path}/book.epub`, new Uint8Array(data), { baseDir });
    if (cover) {
      const bytes = new Uint8Array(await cover.arrayBuffer());
      await writeFile(`${path}/cover`, bytes, { baseDir });
    }
    // written last: a folder without meta.json is ignored
    const disk: DiskMeta = { ...meta, coverType: cover ? cover.type : null };
    await writeSafe(`${path}/meta.json`, JSON.stringify(disk));
  },

  async getBookFile(id) {
    if (!validId(id)) return undefined;
    const path = `${dir(id)}/book.epub`;
    if (!(await exists(path, { baseDir }))) return undefined;
    return new Uint8Array(await readFile(path, { baseDir })).buffer;
  },

  async getBookMeta(id) {
    const meta = await readMeta(id);
    return meta && toBook(meta);
  },

  deleteBook: (id) =>
    queued(id, () => remove(dir(id), { baseDir, recursive: true })),

  saveLocation: (id, location, progress) =>
    update(id, {
      location,
      lastReadAt: Date.now(),
      ...(progress !== undefined ? { progress } : {}),
    }),

  async getLocations(id) {
    try {
      return await readTextFile(`${dir(id)}/locations.json`, { baseDir });
    } catch {
      return undefined;
    }
  },

  saveLocations: (id, json) =>
    queued(id, () => writeSafe(`${dir(id)}/locations.json`, json)),

  setFinished: (id, finished) => update(id, { finished }),
};
