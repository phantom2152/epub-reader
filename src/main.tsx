import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { initPrefs } from "./lib/prefs";
import { applyNativeAppTheme, getAppTheme } from "./lib/app-theme";
import "./index.css";
import App from "./App.tsx";

// Keep pointer-focused buttons from becoming :focus-visible on the next keypress.
document.addEventListener("mousedown", (event) => {
  const target = event.target;
  if (
    !(target instanceof Element) ||
    target.closest("input, textarea, select, a")
  ) {
    return;
  }
  if (!target.closest("button")) return;

  event.preventDefault();
  const activeElement = document.activeElement;
  if (activeElement instanceof HTMLElement) activeElement.blur();
});

initPrefs().finally(async () => {
  try {
    await applyNativeAppTheme(getAppTheme());
  } catch (e) {
    console.error("Could not set native app theme", e);
  }
  createRoot(document.getElementById("root")!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
});
