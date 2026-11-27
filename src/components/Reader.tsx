import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import ePub, { EpubCFI, type Book, type Rendition } from "epubjs";
import {
  ChevronLeft,
  ChevronRight,
  Menu,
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
  loadSettings,
  pageMaxWidth,
  registerTypography,
  saveSettings,
  type Layout,
  type Settings,
} from "../lib/settings";
import { makeChapterLabeler, searchBook, type SearchHit } from "../lib/search";
import {
  TocLocationResolver,
  type TocBoundary,
} from "../lib/toc-location";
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

interface ReaderLocation {
  start: { index: number; href: string; cfi: string };
  end: { index: number; href: string; cfi: string };
}

type TocOverride = Omit<TocBoundary<TocItem>, "spineIndex" | "cfi"> & {
  spineIndex: number | null;
  cfi: string | null;
};

function mixColor(from: string, to: string, amount: number) {
  const a = [1, 3, 5].map((i) => parseInt(from.slice(i, i + 2), 16));
  const b = [1, 3, 5].map((i) => parseInt(to.slice(i, i + 2), 16));
  return `#${a
    .map((channel, i) =>
      Math.round(channel + (b[i] - channel) * amount)
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`;
}

function invertColor(color: string) {
  return `#${[1, 3, 5]
    .map((i) =>
      (255 - parseInt(color.slice(i, i + 2), 16)).toString(16).padStart(2, "0"),
    )
    .join("")}`;
}

function readerChromeStyle(bg: string, fg: string): CSSProperties {
  return {
    "--reader-chrome-surface": mixColor(bg, fg, 0.06),
    "--reader-chrome-border": mixColor(bg, fg, 0.24),
    "--reader-chrome-hover": mixColor(bg, fg, 0.12),
    "--reader-chrome-accent": mixColor(bg, fg, 0.68),
    "--reader-chrome-muted": mixColor(bg, fg, 0.54),
    "--reader-chrome-text": fg,
    "--color-zinc-950": bg,
    "--color-zinc-900": mixColor(bg, fg, 0.04),
    "--color-zinc-800": mixColor(bg, fg, 0.1),
    "--color-zinc-700": mixColor(bg, fg, 0.2),
    "--color-zinc-600": mixColor(bg, fg, 0.32),
    "--color-zinc-500": mixColor(bg, fg, 0.44),
    "--color-zinc-400": mixColor(bg, fg, 0.56),
    "--color-zinc-300": mixColor(fg, bg, 0.18),
    "--color-zinc-200": mixColor(fg, bg, 0.1),
    "--color-zinc-100": fg,
    "--color-white": fg,
    colorScheme: isLightBg(bg) ? "light" : "dark",
  } as CSSProperties;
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
  const sidebarRef = useRef<HTMLElement>(null);
  const sidebarToggleRef = useRef<HTMLButtonElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const highlightRef = useRef<string | null>(null);
  const [title, setTitle] = useState("");
  const [status, setStatus] = useState<"loading" | "ready" | "error">(
    "loading",
  );
  const [toc, setToc] = useState<TocItem[]>([]);
  const [activeTocItem, setActiveTocItem] = useState<TocItem | null>(null);
  const [progress, setProgress] = useState<Progress | null>(null);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const sidebarOpenRef = useRef(sidebarOpen);
  const tocResolverRef = useRef<TocLocationResolver<TocItem> | null>(null);
  const tocOverrideRef = useRef<TocOverride | null>(null);
  const locationRevisionRef = useRef(0);
  const tocActionRevisionRef = useRef(0);
  const cfiRef = useRef(new EpubCFI());
  const [tab, setTab] = useState<"toc" | "search">("toc");
  const [settings, setSettings] = useState<Settings>(loadSettings);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [controlsVisible, setControlsVisible] = useState(true);
  const controlsRef = useRef<HTMLDivElement>(null);
  const controlsTimerRef = useRef<number | null>(null);
  const panelsOpenRef = useRef(sidebarOpen || settingsOpen);
  const settingsOpenRef = useRef(false);
  const settingsRef = useRef(settings);
  const layoutRef = useRef<Layout>(settings.layout); // layout the rendition currently uses
  const keyRef = useRef<(e: KeyboardEvent) => void>(() => {});

  const theme = getTheme(settings);
  const chromeBg = settings.invert ? invertColor(theme.bg) : theme.bg;
  const chromeFg = settings.invert ? invertColor(theme.fg) : theme.fg;
  const chromeStyle = readerChromeStyle(chromeBg, chromeFg);
  panelsOpenRef.current = sidebarOpen || settingsOpen;
  sidebarOpenRef.current = sidebarOpen;

  const closeSidebar = useCallback(() => {
    setSidebarOpen(false);
  }, []);

  const clearTocSelection = useCallback((clearActive: boolean) => {
    tocActionRevisionRef.current += 1;
    tocOverrideRef.current = null;
    if (clearActive) setActiveTocItem(null);
  }, []);

  function clearControlsTimer() {
    if (controlsTimerRef.current === null) return;
    window.clearTimeout(controlsTimerRef.current);
    controlsTimerRef.current = null;
  }

  function hasKeyboardFocusInControls() {
    const active = document.activeElement;
    return (
      !!active &&
      !!controlsRef.current?.contains(active) &&
      active.matches(":focus-visible")
    );
  }

  function scheduleControlsFade() {
    clearControlsTimer();
    if (panelsOpenRef.current || hasKeyboardFocusInControls()) {
      setControlsVisible(true);
      return;
    }

    controlsTimerRef.current = window.setTimeout(() => {
      controlsTimerRef.current = null;
      if (panelsOpenRef.current || hasKeyboardFocusInControls()) {
        setControlsVisible(true);
        return;
      }
      setControlsVisible(false);
    }, 2600);
  }

  function revealControls() {
    setControlsVisible(true);
    scheduleControlsFade();
  }

  function pageTurnStarted() {
    clearTocSelection(false);
    revealControls();
  }

  function holdControlsVisible() {
    clearControlsTimer();
    setControlsVisible(true);
  }

  useEffect(() => {
    if (sidebarOpen || settingsOpen || hasKeyboardFocusInControls()) {
      holdControlsVisible();
    } else {
      scheduleControlsFade();
    }
    return clearControlsTimer;
  }, [sidebarOpen, settingsOpen]);

  useEffect(() => () => clearControlsTimer(), []);

  // Load the book and render it
  useEffect(() => {
    let cancelled = false;
    let book: Book | null = null;
    let activeTocRequest = 0;
    let lastLocation: ReaderLocation | null = null;
    let lastLocationSignature: string | null = null;

    setToc([]);
    setActiveTocItem(null);
    tocResolverRef.current = null;
    tocOverrideRef.current = null;
    locationRevisionRef.current = 0;
    tocActionRevisionRef.current += 1;

    function updateActiveToc(location: ReaderLocation) {
      const signature = [
        `${location.start.index}:${location.start.cfi}`,
        `${location.end.index}:${location.end.cfi}`,
      ].join("|");
      const positionChanged =
        lastLocationSignature !== null &&
        signature !== lastLocationSignature;
      if (signature !== lastLocationSignature) {
        locationRevisionRef.current += 1;
        lastLocationSignature = signature;
      }
      lastLocation = location;

      const override = tocOverrideRef.current;
      if (override) {
        const movedWhileResolving = override.cfi === null && positionChanged;
        const scrolledAway =
          override.cfi !== null &&
          settingsRef.current.layout === "scroll" &&
          (cfiRef.current.compare(location.start.cfi, override.cfi) > 0 ||
            cfiRef.current.compare(override.cfi, location.end.cfi) > 0);
        if (movedWhileResolving || scrolledAway) {
          clearTocSelection(false);
        } else {
          setActiveTocItem(override.item);
          return;
        }
      }

      const resolver = tocResolverRef.current;
      if (!resolver) return;
      const request = ++activeTocRequest;
      const actionRevision = tocActionRevisionRef.current;
      void resolver
        .resolveCurrent(location.start.index, location.start.cfi)
        .then((item) => {
          if (
            cancelled ||
            request !== activeTocRequest ||
            actionRevision !== tocActionRevisionRef.current ||
            tocOverrideRef.current
          ) {
            return;
          }
          setActiveTocItem(item);
        })
        .catch((error: unknown) => {
          if (
            cancelled ||
            request !== activeTocRequest ||
            actionRevision !== tocActionRevisionRef.current ||
            tocOverrideRef.current
          ) {
            return;
          }
          console.warn("Could not resolve the active TOC entry", error);
          setActiveTocItem(null);
        });
    }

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
      b.loaded.navigation.then((nav) => {
        if (cancelled) return;
        const items = nav.toc as unknown as TocItem[];
        tocResolverRef.current = new TocLocationResolver(b, items);
        setToc(items);
        if (lastLocation) updateActiveToc(lastLocation);
      });

      b.spine.hooks.content.register((doc: Document) => {
        const meta = doc.createElement("meta");
        meta.setAttribute("http-equiv", "Content-Security-Policy");
        meta.setAttribute("content", "script-src 'none'");
        doc.querySelector("head")?.prepend(meta);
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
        const doc = contents.document;
        doc
          .querySelectorAll("a[href]")
          .forEach((a) => a.setAttribute("tabindex", "-1"));
        doc.addEventListener(
          "pointermove",
          (event: PointerEvent) => {
            if (
              event.pointerType === "touch" &&
              settingsRef.current.layout === "scroll"
            ) {
              return;
            }
            revealControls();
          },
          { passive: true },
        );
        doc.addEventListener("pointerdown", revealControls, { passive: true });
        doc.addEventListener("touchstart", revealControls, { passive: true });
        doc.addEventListener("keydown", (event: KeyboardEvent) => {
          if (event.key === "Tab") revealControls();
        });
      });

      let swipeStart: { x: number; y: number } | null = null;
      rendition.on("touchstart", (event: TouchEvent) => {
        const touch = event.touches.length === 1 ? event.touches[0] : null;
        swipeStart = touch
          ? { x: touch.clientX, y: touch.clientY }
          : null;
      });
      rendition.on("touchmove", (event: TouchEvent) => {
        if (
          settingsRef.current.layout === "scroll" ||
          !swipeStart ||
          event.touches.length !== 1
        ) {
          return;
        }
        const touch = event.touches[0];
        if (!touch) return;

        const deltaX = touch.clientX - swipeStart.x;
        const deltaY = touch.clientY - swipeStart.y;
        if (Math.abs(deltaX) < 10 || Math.abs(deltaX) <= Math.abs(deltaY)) {
          return;
        }

        swipeStart = null;
        pageTurnStarted();
      });
      rendition.on("touchend", () => {
        swipeStart = null;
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
        (loc: ReaderLocation) => {
          if (!isResizingRef.current) {
            anchorCfiRef.current = loc.start.cfi;
          }
          isResizingRef.current = false;
          lastCfi = loc.start.cfi;
          saveLocation(bookId, loc.start.cfi, percentOf(loc.start.cfi));
          updateProgress();
          updateActiveToc(loc);
        },
      );

      rendition.on("keydown", (e: KeyboardEvent) => keyRef.current(e));

      // the book is in an iframe, so clicks/keys inside it need their own handlers
      rendition.on("click", (event: MouseEvent) => {
        settingsPopRef.current?.hidePopover();
        if (sidebarOpenRef.current) closeSidebar();
        const target = event.target as Element | null;
        const href = target?.closest?.("a[href]")?.getAttribute("href");
        if (href && !/^(?:[a-z][a-z\d+.-]*:|\/\/)/i.test(href)) {
          clearTocSelection(true);
        }
        revealControls();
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
      tocResolverRef.current = null;
      tocOverrideRef.current = null;
      locationRevisionRef.current += 1;
      tocActionRevisionRef.current += 1;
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
    if (!sidebarOpen) return;

    function closeOnOutsidePointer(event: PointerEvent) {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (
        sidebarRef.current?.contains(target) ||
        sidebarToggleRef.current?.contains(target)
      ) {
        return;
      }
      closeSidebar();
    }

    document.addEventListener("pointerdown", closeOnOutsidePointer);
    return () =>
      document.removeEventListener("pointerdown", closeOnOutsidePointer);
  }, [sidebarOpen, closeSidebar]);

  // re-layout the book whenever its container changes size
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
        // Settings is a native popover, so close it explicitly on Escape.
        if (settingsOpenRef.current) settingsPopRef.current?.hidePopover();
        else if (sidebarOpenRef.current) closeSidebar();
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
          turnPage("next");
          break;
        case "ArrowLeft":
        case "j":
        case "J":
          // arrows move between sidebar tabs instead
          if (t?.closest('[role="tablist"]')) return;
          turnPage("prev");
          break;
        case "b":
        case "B":
          e.preventDefault();
          setSidebarOpen((open) => !open);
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

  async function goTo(item: TocItem) {
    const rendition = renditionRef.current;
    const book = bookRef.current;
    if (!rendition || !book) return;

    const href = item.href;
    const resolver = tocResolverRef.current;
    const actionRevision = ++tocActionRevisionRef.current;
    const locationRevision = locationRevisionRef.current;
    const spineIndex = resolver?.spineIndexOf(item) ?? null;
    tocOverrideRef.current = { item, spineIndex, cfi: null };
    setActiveTocItem(item);

    let boundary: TocBoundary<TocItem> | null = null;
    if (resolver) {
      try {
        boundary = await resolver.resolveBoundary(item);
      } catch (error) {
        console.warn("Could not resolve TOC entry position", href, error);
      }
    }
    if (
      actionRevision !== tocActionRevisionRef.current ||
      locationRevision !== locationRevisionRef.current
    ) {
      return;
    }
    if (boundary) tocOverrideRef.current = boundary;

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
      setSidebarOpen(false);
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
    clearTocSelection(true);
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
      setSidebarOpen(false);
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
    setSidebarOpen(true);
    setTab("search");
    revealControls();
    requestAnimationFrame(() => searchInputRef.current?.focus());
  }

  function turnPage(direction: "next" | "prev") {
    const rendition = renditionRef.current;
    if (!rendition) return;
    pageTurnStarted();
    if (direction === "next") void rendition.next();
    else void rendition.prev();
  }

  return (
    <div
      className="reader-chrome relative flex h-screen flex-col bg-zinc-950 text-zinc-100"
      style={chromeStyle}
      onPointerMove={revealControls}
      onPointerDown={revealControls}
      onTouchStart={revealControls}
      onKeyDownCapture={(event) => {
        if (event.key === "Tab") revealControls();
      }}
    >
      <div
        ref={controlsRef}
        className={`reader-controls pointer-events-none fixed inset-0 z-30 ${
          controlsVisible ? "is-visible" : "is-hidden"
        }`}
        onFocusCapture={holdControlsVisible}
        onBlurCapture={scheduleControlsFade}
      >
        <header className="reader-controls-top pointer-events-none fixed inset-x-0 z-30 flex items-start justify-between px-3 sm:px-5">
          <div className="reader-glass pointer-events-auto flex items-center gap-0.5 rounded-full border p-1">
            <button
              ref={sidebarToggleRef}
              onClick={() => {
                setSidebarOpen((open) => !open);
                revealControls();
              }}
              aria-label="Toggle sidebar"
              title="Toggle sidebar"
              className="reader-glass-button flex h-9 w-9 items-center justify-center rounded-full"
            >
              <Menu size={20} aria-hidden="true" />
            </button>
            <button
              onClick={onBack}
              className="reader-glass-button rounded-full px-3 py-2 text-sm"
            >
              ← Library
            </button>
          </div>
          <div className="reader-glass pointer-events-auto flex items-center gap-0.5 rounded-full border p-1">
            <button
              onClick={openSearch}
              aria-label="Search in book"
              title="Search in book"
              className="reader-glass-button flex h-9 w-9 items-center justify-center rounded-full"
            >
              <Search size={18} aria-hidden="true" />
            </button>
            <div style={{ "--anchor": "--settings-anchor" } as CSSProperties}>
              <button
                popoverTarget="settings-panel"
                aria-label="Settings"
                title="Settings"
                className="menu-trigger reader-glass-button flex h-9 w-9 items-center justify-center rounded-full"
              >
                <SettingsIcon size={18} aria-hidden="true" />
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
        <h1 className="reader-title pointer-events-none fixed left-1/2 z-30 w-[80vw] -translate-x-1/2 truncate text-center text-xs font-medium text-zinc-400">
          {title}
        </h1>
        <div className="reader-controls-bottom pointer-events-none fixed inset-x-0 z-30 flex justify-center px-3">
          <div className="reader-glass pointer-events-auto flex items-center gap-1 rounded-full border p-1">
            <button
              onClick={() => turnPage("prev")}
              aria-label="← Prev"
              title="← Prev"
              className="reader-glass-button flex h-9 w-9 items-center justify-center rounded-full"
            >
              <ChevronLeft size={20} aria-hidden="true" />
            </button>
            <span className="whitespace-nowrap px-2 text-center text-xs text-zinc-400">
              {progress
                ? `Page ${progress.page} / ${progress.total} · ${progress.percent}%`
                : "Calculating pages…"}
            </span>
            <button
              onClick={() => turnPage("next")}
              aria-label="Next →"
              title="Next →"
              className="reader-glass-button flex h-9 w-9 items-center justify-center rounded-full"
            >
              <ChevronRight size={20} aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>

      <div className="flex min-h-0 flex-1">
        {/* always mounted (just hidden), so search results and TOC state survive toggling */}
        <aside
          ref={sidebarRef}
          aria-label="Reader sidebar"
          className={`reader-glass reader-sidebar fixed z-40 flex-col overflow-hidden rounded-xl border p-2 shadow-xl ${
            sidebarOpen ? "flex" : "hidden"
          }`}
        >
          <div
            role="tablist"
            aria-label="Sidebar"
            onKeyDown={onTabKey}
            className="flex shrink-0 border-b border-zinc-800 text-sm"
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
                className={`flex-1 border-b-2 border-transparent px-3 py-2 ${
                  tab === t
                    ? "reader-sidebar-tab-active"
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
              <Toc
                items={toc}
                active={activeTocItem}
                onSelect={goTo}
              />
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
            style={{
              maxWidth: pageMaxWidth(settings),
              paddingTop: "calc(env(safe-area-inset-top, 0px) + 6.25rem)",
              paddingBottom: "calc(env(safe-area-inset-bottom, 0px) + 5.25rem)",
            }}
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

      <div
        role="progressbar"
        aria-label="Reading progress"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={progress?.percent ?? 0}
        className="fixed inset-x-0 bottom-0 z-40 h-0.5 bg-zinc-800"
      >
        <div
          className="h-full bg-indigo-500 transition-[width] motion-reduce:transition-none"
          style={{ width: `${progress?.percent ?? 0}%` }}
        />
      </div>
      <DownloadTray />
    </div>
  );
}
