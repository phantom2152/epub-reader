export interface BookMeta {
  id: string;
  title: string;
  author: string;
  cover: Blob | null;
  addedAt: number;
  location: string | null; // last reading position
  progress?: number; // 0-100
  lastReadAt?: number;
  finished?: boolean;
}

export interface BookStore {
  listBooks(): Promise<BookMeta[]>;
  saveBook(meta: BookMeta, data: ArrayBuffer): Promise<void>;
  getBookFile(id: string): Promise<ArrayBuffer | undefined>;
  getBookMeta(id: string): Promise<BookMeta | undefined>;
  deleteBook(id: string): Promise<void>;
  saveLocation(id: string, location: string, progress?: number): Promise<void>;
  getLocations(id: string): Promise<string | undefined>;
  saveLocations(id: string, json: string): Promise<void>;
  setFinished(id: string, finished: boolean): Promise<void>;
}
