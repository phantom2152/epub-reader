import { useEffect, useState } from "react";
import Library from "./components/Library";
import Reader from "./components/Reader";
import DownloadTray from "./components/DownloadTray";
import {
  applyNativeAppTheme,
  getAppTheme,
  saveAppTheme,
  type AppTheme,
} from "./lib/app-theme";

function parseHash(): string | null {
  const m = location.hash.match(/^#\/book\/(.+)$/);
  if (!m) return null;
  try {
    return decodeURIComponent(m[1]);
  } catch {
    return null;
  }
}

// counts in-app navigations, so "← Library" can use real history when it makes sense
let inAppNavs = 0;

function App() {
  const [bookId, setBookId] = useState<string | null>(parseHash);
  const [appTheme, setAppTheme] = useState<AppTheme>(getAppTheme);
  const [systemDark, setSystemDark] = useState(
    () => window.matchMedia("(prefers-color-scheme: dark)").matches,
  );
  const resolvedTheme =
    appTheme === "system" ? (systemDark ? "dark" : "light") : appTheme;

  useEffect(() => {
    const onHash = () => setBookId(parseHash());
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  useEffect(() => {
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = (event: MediaQueryListEvent) =>
      setSystemDark(event.matches);
    setSystemDark(media.matches);
    media.addEventListener("change", onChange);
    return () => media.removeEventListener("change", onChange);
  }, []);

  useEffect(() => {
    applyNativeAppTheme(appTheme).catch((e) =>
      console.error("Could not set native app theme", e),
    );
  }, [appTheme]);

  function changeAppTheme(theme: AppTheme) {
    setAppTheme(theme);
    try {
      saveAppTheme(theme);
    } catch (e) {
      console.error("Could not save app theme", e);
    }
  }

  function openBook(id: string) {
    inAppNavs += 1;
    location.hash = `/book/${encodeURIComponent(id)}`;
  }

  function bookMissing() {
    // replace (not push), so the broken link doesn't stay in history
    location.replace("#/");
  }

  function goLibrary() {
    if (inAppNavs > 0) {
      // we came from the library, so go back (keeps history clean)
      inAppNavs -= 1;
      history.back();
    } else {
      // page was loaded straight onto a book (refresh / bookmark)
      location.replace("#/");
    }
  }

  return (
    <div className="min-h-screen">
      {bookId ? (
        <Reader
          key={bookId}
          bookId={bookId}
          onBack={goLibrary}
          onMissing={bookMissing}
        />
      ) : (
        <div
          className={`min-h-screen bg-zinc-950 text-zinc-100 app-theme-${resolvedTheme}`}
        >
          <Library
            onOpen={openBook}
            appTheme={appTheme}
            resolvedTheme={resolvedTheme}
            onAppThemeChange={changeAppTheme}
          />
          <DownloadTray />
        </div>
      )}
    </div>
  );
}

export default App;
