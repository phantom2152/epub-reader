import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { initPrefs } from "./lib/prefs";
import { applyNativeAppTheme, getAppTheme } from "./lib/app-theme";
import "./index.css";
import App from "./App.tsx";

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
