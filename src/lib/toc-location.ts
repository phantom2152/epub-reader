import { EpubCFI, type Book } from "epubjs";

export interface TocItemLike {
  href: string;
  subitems?: TocItemLike[];
}

export interface TocBoundary<T extends TocItemLike> {
  item: T;
  spineIndex: number;
  cfi: string;
}

interface SpineSection {
  index: number;
  href: string;
  document?: Document;
  load: (request?: Function) => Promise<unknown>;
  cfiFromElement: (element: Element) => string;
}

interface Spine {
  get: (target: string | number) => SpineSection | null;
}

interface TocEntry<T extends TocItemLike> {
  item: T;
  spineIndex: number;
  fragment: string | null;
  order: number;
}

interface ResolvedEntry<T extends TocItemLike> extends TocEntry<T> {
  cfi: string;
}

function fragmentFromHref(href: string) {
  const hash = href.indexOf("#");
  if (hash < 0 || hash === href.length - 1) return null;
  const fragment = href.slice(hash + 1);
  try {
    return decodeURIComponent(fragment);
  } catch {
    return fragment;
  }
}

export class TocLocationResolver<T extends TocItemLike> {
  private readonly book: Book;
  private readonly spine: Spine;
  private readonly entries: TocEntry<T>[] = [];
  private readonly entriesByItem = new Map<T, TocEntry<T>>();
  private readonly entriesByIndex = new Map<number, TocEntry<T>[]>();
  private readonly sectionCache = new Map<
    number,
    Promise<ResolvedEntry<T>[]>
  >();
  private readonly cfi = new EpubCFI();

  constructor(book: Book, items: readonly T[]) {
    this.book = book;
    this.spine = book.spine as unknown as Spine;

    let order = 0;
    const visit = (nodes: readonly TocItemLike[]) => {
      for (const node of nodes) {
        const item = node as T;
        const section = this.spine.get(item.href);
        if (section) {
          const entry = {
            item,
            spineIndex: section.index,
            fragment: fragmentFromHref(item.href),
            order: order++,
          };
          this.entries.push(entry);
          this.entriesByItem.set(item, entry);
          const entries = this.entriesByIndex.get(section.index) ?? [];
          entries.push(entry);
          this.entriesByIndex.set(section.index, entries);
        }
        if (item.subitems?.length) visit(item.subitems);
      }
    };
    visit(items);
  }

  async resolveCurrent(spineIndex: number, cfi: string): Promise<T | null> {
    const entries = await this.resolveSection(spineIndex);
    let current: ResolvedEntry<T> | null = null;
    for (const entry of entries) {
      if (this.cfi.compare(entry.cfi, cfi) > 0) break;
      current = entry;
    }
    if (current) return current.item;

    const previous = this.entries.filter(
      (entry) => entry.spineIndex < spineIndex,
    );
    previous.sort(
      (a, b) => a.spineIndex - b.spineIndex || a.order - b.order,
    );
    return previous[previous.length - 1]?.item ?? null;
  }

  spineIndexOf(item: T) {
    return this.entriesByItem.get(item)?.spineIndex ?? null;
  }

  async resolveBoundary(item: T): Promise<TocBoundary<T> | null> {
    const entry = this.entriesByItem.get(item);
    if (!entry) return null;
    const resolved = await this.resolveSection(entry.spineIndex);
    const boundary = resolved.find((candidate) => candidate.item === item);
    if (boundary) {
      return {
        item,
        spineIndex: entry.spineIndex,
        cfi: boundary.cfi,
      };
    }

    const section = this.spine.get(entry.spineIndex);
    if (!section) return null;
    const document = await this.loadSection(section);
    return {
      item,
      spineIndex: entry.spineIndex,
      cfi: this.sectionStart(section, document),
    };
  }

  private resolveSection(index: number) {
    const cached = this.sectionCache.get(index);
    if (cached) return cached;

    const entries = this.entriesByIndex.get(index);
    if (!entries?.length) return Promise.resolve([]);

    const request = this.loadAndResolveSection(index, entries);
    this.sectionCache.set(index, request);
    return request.catch((error: unknown) => {
      if (this.sectionCache.get(index) === request) {
        this.sectionCache.delete(index);
      }
      throw error;
    });
  }

  private async loadAndResolveSection(
    index: number,
    entries: TocEntry<T>[],
  ): Promise<ResolvedEntry<T>[]> {
    const section = this.spine.get(index);
    if (!section) return [];
    const document = await this.loadSection(section);
    const startCfi = this.sectionStart(section, document);
    const resolved: ResolvedEntry<T>[] = [];

    for (const entry of entries) {
      if (!entry.fragment) {
        resolved.push({ ...entry, cfi: startCfi });
        continue;
      }

      const target =
        document.getElementById(entry.fragment) ??
        document.getElementsByName(entry.fragment).item(0);
      if (target) {
        resolved.push({
          ...entry,
          cfi: section.cfiFromElement(target),
        });
      }
    }

    if (entries.length === 1 && resolved.length === 0) {
      resolved.push({ ...entries[0], cfi: startCfi });
    }

    resolved.sort(
      (a, b) => this.cfi.compare(a.cfi, b.cfi) || a.order - b.order,
    );
    return resolved;
  }

  private async loadSection(section: SpineSection) {
    if (!section.document) {
      await section.load(this.book.load.bind(this.book));
    }
    if (!section.document) {
      throw new Error(`Could not load EPUB section: ${section.href}`);
    }
    return section.document;
  }

  private sectionStart(section: SpineSection, document: Document) {
    const root = document.body ?? document.documentElement;
    if (!root) {
      throw new Error(`EPUB section has no document root: ${section.href}`);
    }
    return section.cfiFromElement(root);
  }
}
