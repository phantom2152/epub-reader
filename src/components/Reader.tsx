import { useEffect, useRef, useState, type CSSProperties } from "react";
import ePub, { type Book, type Rendition } from "epubjs";
import {
  Maximize,
  Menu,
  Minimize,
  Search,
  Settings as SettingsIcon,
} from "lucide-react";
import {
  getBookFile,
  getBookMeta,
  getLocations,
  saveLocation,
  saveLocations,
} from "../lib/storage";
import {
  applyLayout,
  applySettings,
  getTheme,
  isLightBg,
  layoutOptions,
  loadReaderUiState,
  loadSettings,
  pageMaxWidth,
  registerTypography,
  saveReaderUiState,
  saveSettings,
  type Layout,
  type ReaderUiState,
  type Settings,
} from "../lib/settings";
import { makeChapterLabeler, searchBook, type SearchHit } from "../lib/search";
import Toc, { type TocItem } from "./Toc";
import SettingsPanel from "./SettingsPanel";
import SearchPanel from "./SearchPanel";
import DownloadTray from "./DownloadTray";
import { INVERT_FILTER } from "../lib/fonts";

interface Progress {
  page: number;
  total: number;
  percent: number;
}

export default function Reader({
  bookId,
  onBack,
  onMissing,
}: {
  bookId: string;
  onBack: () => void;
  onMissing: () => void;
}) {
  const viewerRef = useRef<HTMLDivElement>(null);
  const renditionRef = useRef<Rendition | null>(null);
  const renditionReadyRef = useRef(false);
  const anchorCfiRef = useRef<string | null>(null);
  const isResizingRef = useRef(false);
  const bookRef = useRef<Book | null>(null);
  const settingsPopRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const highlightRef = useRef<string | null>(null);
  const [title, setTitle] = useState("");
  const [status, setStatus] = useState<"loading" | "ready" | "error">(
    "loading",
  );
  const [toc, setToc] = useState<TocItem[]>([]);
  const [activeHref, setActiveHref] = useState("");
  const [progress, setProgress] = useState<Progress | null>(null);
  const [readerUi, setReaderUi] = useState<ReaderUiState>(() =>
    loadReaderUiState(window.innerWidth >= 768),
  );
  const { sidebarOpen, focus } = readerUi;
  const [tab, setTab] = useState<"toc" | "search">("toc");
  const [settings, setSettings] = useState<Settings>(loadSettings);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [peek, setPeek] = useState(false); // header/footer temporarily shown in focus mode
  const settingsOpenRef = useRef(false);
  const settingsRef = useRef(settings);
  const layoutRef = useRef<Layout>(settings.layout); // layout the rendition currently uses
  const keyRef = useRef<(e: KeyboardEvent) => void>(() => {});

  const theme = getTheme(settings);
  const chromeLight = isLightBg(theme.bg) !== settings.invert;
  const chromeHidden = focus && !peek && !settingsOpen;

  // Load the book and render it
  useEffect(() => {
    let cancelled = false;
    let book: Book | null = null;

    async function init() {
      const [data, meta] = await Promise.all([
        getBookFile(bookId),
        getBookMeta(bookId),
      ]);
      if (cancelled) return;
      if (!data || !meta) {
        onMissing(); // book isn't in this browser's library, so send them home
        return;
      }
      if (!viewerRef.current) {
        setStatus("error");
        return;
      }

      setTitle(meta.title);
      const b = ePub(data);
      book = b;
      bookRef.current = b;
      b.spine.hooks.content.register((doc: Document) => {
        const meta = doc.createElement("meta");
        meta.setAttribute("http-equiv", "Content-Security-Policy");
        meta.setAttribute("content", "script-src 'none'");
        doc.querySelector("head")?.prepend(meta);
      });

      b.loaded.navigation.then((nav) => {
        if (!cancelled) setToc(nav.toc as unknown as TocItem[]);
      });

      const lo = layoutOptions(settingsRef.current.layout);
      layoutRef.current = settingsRef.current.layout;
      const rendition = b.renderTo(viewerRef.current, {
        width: "100%",
        height: "100%",
        flow: lo.flow,
        spread: lo.spread,
        minSpreadWidth: lo.minSpreadWidth,
        allowScriptedContent: true,
      });
      renditionReadyRef.current = false;
      renditionRef.current = rendition;
      registerTypography(rendition, () => settingsRef.current);
      applySettings(rendition, settingsRef.current);

      rendition.hooks.content.register((contents: { document: Document }) => {
        contents.document
          .querySelectorAll("a[href]")
          .forEach((a) => a.setAttribute("tabindex", "-1"));
      });

      let lastCfi = "";

      const percentOf = (cfi: string) =>
        b.locations.length()
          ? Math.round((Number(b.locations.percentageFromCfi(cfi)) || 0) * 100)
          : undefined;

      const updateProgress = () => {
        if (cancelled || !lastCfi || !b.locations.length()) return;
        const idx = Number(b.locations.locationFromCfi(lastCfi)) || 0;
        const pct = Number(b.locations.percentageFromCfi(lastCfi)) || 0;
        setProgress({
          page: Math.max(0, idx) + 1,
          total: b.locations.length(),
          percent: Math.round(pct * 100),
        });
      };

      rendition.on(
        "relocated",
        (loc: { start: { cfi: string; href: string } }) => {
          if (!isResizingRef.current) {
            anchorCfiRef.current = loc.start.cfi;
          }
          isResizingRef.current = false;
          lastCfi = loc.start.cfi;
          saveLocation(bookId, loc.start.cfi, percentOf(loc.start.cfi));
          setActiveHref(loc.start.href);
          updateProgress();
        },
      );

      rendition.on("keydown", (e: KeyboardEvent) => keyRef.current(e));

      // the book is in an iframe, so clicks/keys inside it need their own handlers
      rendition.on("click", () => {
        settingsPopRef.current?.hidePopover();
        setPeek(false);
      });

      await rendition.started;
      await rendition.display(meta.location ?? undefined);
      if (cancelled || renditionRef.current !== rendition) return;
      renditionReadyRef.current = true;
      const viewer = viewerRef.current;
      if (viewer) rendition.resize(viewer.clientWidth, viewer.clientHeight);
      // WebKit may still be laying out on the first jump, so jump again
      if (meta.location) {
        await new Promise((resolve) => setTimeout(resolve, 100));
        if (cancelled || renditionRef.current !== rendition) return;
        await rendition.display(meta.location);
      }
      setStatus("ready");

      // Build (or load cached) page locations in the background
      async function buildLocations() {
        const cached = await getLocations(bookId);
        if (cached) {
          b.locations.load(cached);
        } else {
          await b.ready;
          await b.locations.generate(1024);
          if (cancelled) return;
          await saveLocations(bookId, b.locations.save());
        }
        updateProgress();
        if (lastCfi) saveLocation(bookId, lastCfi, percentOf(lastCfi));
      }
      buildLocations().catch((e) => console.error("locations failed", e));
    }

    init().catch((e) => {
      console.error(e);
      if (!cancelled) setStatus("error");
    });

    return () => {
      cancelled = true;
      renditionReadyRef.current = false;
      renditionRef.current = null;
      bookRef.current = null;
      highlightRef.current = null;
      book?.destroy();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bookId]);

  // apply + persist settings whenever they change
  useEffect(() => {
    settingsRef.current = settings;
    saveSettings(settings);
    const r = renditionRef.current;
    if (!r) return;
    applySettings(r, settings);
    if (layoutRef.current !== settings.layout) {
      layoutRef.current = settings.layout;
      applyLayout(r, settings.layout);
    }
  }, [settings]);

  useEffect(() => {
    saveReaderUiState(readerUi);
  }, [readerUi]);

  // re-layout the book whenever its container changes size (sidebar toggle, layout change, etc.)
  useEffect(() => {
    const el = viewerRef.current;
    if (!el) return;
    let frame = 0;
    let disposed = false;
    const ro = new ResizeObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const rendition = renditionRef.current;
        if (!disposed && rendition && renditionReadyRef.current) {
          isResizingRef.current = true;
          (rendition.resize as (w: number, h: number, cfi?: string) => void)(
            el.clientWidth,
            el.clientHeight,
            anchorCfiRef.current ?? undefined,
          );
        }
      });
    });
    ro.observe(el);
    return () => {
      disposed = true;
      cancelAnimationFrame(frame);
      ro.disconnect();
    };
  }, []);

  // one handler for every shortcut; always call the latest version via keyRef
  useEffect(() => {
    keyRef.current = (e: KeyboardEvent) => {
      if (e.repeat) return;

      if (e.key === "Escape") {
        // settings open: close it, otherwise leave focus mode
        if (settingsOpenRef.current) settingsPopRef.current?.hidePopover();
        else setReaderUi((state) => ({ ...state, focus: false }));
        return;
      }

      if (e.ctrlKey || e.metaKey || e.altKey) return;

      // don't hijack keys while typing
      const t = e.target as HTMLElement | null;
      if (
        t &&
        (t.tagName === "INPUT" ||
          t.tagName === "TEXTAREA" ||
          t.tagName === "SELECT" ||
          t.isContentEditable)
      ) {
        return;
      }

      switch (e.key) {
        case "ArrowRight":
        case "l":
        case "L":
          // arrows move between sidebar tabs instead
          if (t?.closest('[role="tablist"]')) return;
          renditionRef.current?.next();
          break;
        case "ArrowLeft":
        case "j":
        case "J":
          // arrows move between sidebar tabs instead
          if (t?.closest('[role="tablist"]')) return;
          renditionRef.current?.prev();
          break;
        case "f":
        case "F":
          e.preventDefault();
          setReaderUi((state) => ({ ...state, focus: !state.focus }));
          setPeek(false);
          break;
        case "b":
        case "B":
          e.preventDefault();
          setReaderUi((state) => ({
            ...state,
            sidebarOpen: !state.sidebarOpen,
          }));
          break;
      }
    };
  });

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => keyRef.current(e);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    settingsOpenRef.current = settingsOpen;
  }, [settingsOpen]);

  async function goTo(href: string) {
    const rendition = renditionRef.current;
    const book = bookRef.current;
    if (!rendition || !book) return;

    try {
      await rendition.display(href);
    } catch {
      // TOC path didn't resolve, so match the chapter file against the real spine
      const [rawPath, fragment] = href.split("#");
      let path = rawPath;
      try {
        path = decodeURIComponent(rawPath);
      } catch {
        // keep the raw path
      }
      const fileName = path.split("/").pop();

      const items = (
        book.spine as unknown as { spineItems: { href: string }[] }
      ).spineItems;
      const match = items.find(
        (i) =>
          i.href === path ||
          i.href.endsWith("/" + path) ||
          path.endsWith("/" + i.href) ||
          i.href.split("/").pop() === fileName,
      );

      if (match) {
        try {
          await rendition.display(
            fragment ? `${match.href}#${fragment}` : match.href,
          );
        } catch {
          await rendition.display(match.href); // anchor missing, go to chapter start
        }
      } else {
        console.warn("No spine match for TOC href:", href);
      }
    }

    if (window.innerWidth < 768) {
      setReaderUi((state) => ({ ...state, sidebarOpen: false }));
    }
  }

  // ---- search ----

  async function runSearch(
    query: string,
    signal: AbortSignal,
    onProgress: (done: number, total: number, found: number) => void,
  ) {
    const book = bookRef.current;
    if (!book) throw new Error("Book is not ready yet");
    const { hits, truncated } = await searchBook(book, query, {
      signal,
      onProgress,
    });
    const labelFor = makeChapterLabeler(book, toc);
    return {
      hits: hits.map((h) => ({ ...h, chapter: labelFor(h.href) })),
      truncated,
    };
  }

  function clearHighlight() {
    const r = renditionRef.current;
    if (r && highlightRef.current) {
      try {
        r.annotations.remove(highlightRef.current, "highlight");
      } catch {
        // already gone, nothing to do
      }
    }
    highlightRef.current = null;
  }

  async function goToHit(hit: SearchHit) {
    const r = renditionRef.current;
    if (!r) return;
    clearHighlight();
    try {
      await r.display(hit.cfi);
    } catch (e) {
      console.warn("Could not jump to search result", e);
      return;
    }
    try {
      r.annotations.highlight(hit.cfi, {}, () => {}, "search-hit", {
        fill: "#facc15",
        "fill-opacity": "0.45",
      });
      highlightRef.current = hit.cfi;
    } catch (e) {
      console.warn("Could not highlight search result", e);
    }
    if (window.innerWidth < 768) {
      setReaderUi((state) => ({ ...state, sidebarOpen: false }));
    }
  }

  function onTabKey(e: React.KeyboardEvent) {
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) return;
    e.preventDefault();
    const next =
      e.key === "Home"
        ? "toc"
        : e.key === "End"
          ? "search"
          : tab === "toc"
            ? "search"
            : "toc";
    setTab(next);
    document.getElementById(`tab-${next}`)?.focus();
  }

  function openSearch() {
    setReaderUi((state) => ({ ...state, sidebarOpen: true }));
    setTab("search");
    requestAnimationFrame(() => searchInputRef.current?.focus());
  }

  return (
    <div
      className={`flex h-screen flex-col bg-zinc-950 text-zinc-100 ${
        chromeLight ? "chrome-light" : ""
      }`}
    >
      {
        <>
          <div
            onMouseEnter={() => setPeek(true)}
            onClick={() => setPeek(true)}
            className="fixed inset-x-0 top-0 z-20 h-3"
          />
          <div
            onMouseEnter={() => setPeek(true)}
            onClick={() => setPeek(true)}
            className="fixed inset-x-0 bottom-0 z-20 h-3"
          />
        </>
      }
      <header
        onMouseLeave={() => setPeek(false)}
        className={`flex items-center gap-4 border-b border-zinc-800 px-4 py-2 ${
          focus
            ? `fixed inset-x-0 top-0 z-30 bg-zinc-950 transition-transform duration-200 motion-reduce:transition-none ${
                chromeHidden ? "-translate-y-full" : "translate-y-0"
              }`
            : "relative"
        }`}
      >
        <button
          onClick={() =>
            setReaderUi((state) => ({
              ...state,
              sidebarOpen: !state.sidebarOpen,
            }))
          }
          aria-label="Toggle sidebar"
          className="rounded p-1 text-zinc-300 hover:text-white"
        >
          <Menu size={20} aria-hidden="true" />
        </button>
        <button
          onClick={onBack}
          className="text-sm text-indigo-400 hover:text-indigo-300"
        >
          ← Library
        </button>
        <h1 className="line-clamp-1 text-sm font-medium">{title}</h1>

        <div className="ml-auto flex items-center gap-4">
          <button
            onClick={openSearch}
            aria-label="Search in book"
            className="rounded p-1 text-zinc-300 hover:text-white"
          >
            <Search size={20} aria-hidden="true" />
          </button>
          <button
            onClick={() => {
              setReaderUi((state) => ({ ...state, focus: !state.focus }));
              setPeek(false);
            }}
            aria-label={focus ? "Exit focus mode" : "Enter focus mode"}
            title={focus ? "Exit focus mode (F)" : "Focus mode (F)"}
            className="rounded p-1 text-zinc-300 hover:text-white"
          >
            {focus ? (
              <Minimize size={20} aria-hidden="true" />
            ) : (
              <Maximize size={20} aria-hidden="true" />
            )}
          </button>
          <div style={{ "--anchor": "--settings-anchor" } as CSSProperties}>
            <button
              popoverTarget="settings-panel"
              aria-label="Settings"
              className="menu-trigger rounded p-1 text-zinc-300 hover:text-white"
            >
              <SettingsIcon size={20} aria-hidden="true" />
            </button>
            <SettingsPanel
              id="settings-panel"
              ref={settingsPopRef}
              settings={settings}
              onChange={setSettings}
              onOpenChange={setSettingsOpen}
            />
          </div>
        </div>
      </header>

      <div className="flex min-h-0 flex-1">
        {/* always mounted (just hidden), so search results and TOC state survive toggling */}
        <aside
          className={`w-72 shrink-0 flex-col border-r border-zinc-800 ${
            sidebarOpen ? "flex" : "hidden"
          }`}
        >
          <div
            role="tablist"
            aria-label="Sidebar"
            onKeyDown={onTabKey}
            className="flex border-b border-zinc-800 text-sm"
          >
            {(["toc", "search"] as const).map((t) => (
              <button
                key={t}
                id={`tab-${t}`}
                role="tab"
                aria-selected={tab === t}
                aria-controls={`panel-${t}`}
                tabIndex={tab === t ? 0 : -1}
                onClick={() => setTab(t)}
                className={`flex-1 px-3 py-2 ${
                  tab === t
                    ? "border-b-2 border-indigo-500 text-white"
                    : "text-zinc-400 hover:text-zinc-200"
                }`}
              >
                {t === "toc" ? "Chapters" : "Search"}
              </button>
            ))}
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto p-2">
            <div
              id="panel-toc"
              role="tabpanel"
              aria-labelledby="tab-toc"
              className={tab === "toc" ? "" : "hidden"}
            >
              <Toc items={toc} active={activeHref} onSelect={goTo} />
            </div>
            <div
              id="panel-search"
              role="tabpanel"
              aria-labelledby="tab-search"
              className={tab === "search" ? "" : "hidden"}
            >
              <SearchPanel
                search={runSearch}
                onGo={goToHit}
                onClear={clearHighlight}
                inputRef={searchInputRef}
              />
            </div>
          </div>
        </aside>

        <div
          className="relative min-w-0 flex-1"
          style={{
            backgroundColor: theme.bg,
            filter: settings.invert ? INVERT_FILTER : undefined,
          }}
        >
          <div
            className="absolute inset-0 mx-auto px-6 py-4"
            style={{ maxWidth: pageMaxWidth(settings) }}
          >
            <div ref={viewerRef} className="h-full w-full" />
          </div>
          {status === "loading" && (
            <p
              role="status"
              className="absolute inset-0 flex items-center justify-center text-zinc-400"
            >
              Loading…
            </p>
          )}
          {status === "error" && (
            <p
              role="alert"
              className="absolute inset-0 flex items-center justify-center text-red-500"
            >
              Could not open this book.
            </p>
          )}
        </div>
      </div>

      <footer
        onMouseLeave={() => setPeek(false)}
        className={`border-t border-zinc-800 ${
          focus
            ? `fixed inset-x-0 bottom-0 z-30 bg-zinc-950 transition-transform duration-200 motion-reduce:transition-none ${
                chromeHidden ? "translate-y-full" : "translate-y-0"
              }`
            : ""
        }`}
      >
        <div
          role="progressbar"
          aria-label="Reading progress"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={progress?.percent ?? 0}
          className="h-0.5 bg-zinc-800"
        >
          <div
            className="h-full bg-indigo-500 transition-[width] motion-reduce:transition-none"
            style={{ width: `${progress?.percent ?? 0}%` }}
          />
        </div>
        <div className="flex items-center justify-between px-4 py-2">
          <button
            onClick={() => renditionRef.current?.prev()}
            className="rounded bg-zinc-800 px-4 py-1.5 text-sm hover:bg-zinc-700"
          >
            ← Prev
          </button>
          <span className="text-xs text-zinc-400">
            {progress
              ? `Page ${progress.page} / ${progress.total} · ${progress.percent}%`
              : "Calculating pages…"}
          </span>
          <button
            onClick={() => renditionRef.current?.next()}
            className="rounded bg-zinc-800 px-4 py-1.5 text-sm hover:bg-zinc-700"
          >
            Next →
          </button>
        </div>
      </footer>
      <DownloadTray />
    </div>
  );
}
