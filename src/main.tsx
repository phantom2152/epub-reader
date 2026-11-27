import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { initPrefs } from "./lib/prefs";
import "./index.css";
import App from "./App.tsx";

initPrefs().finally(() => {
  createRoot(document.getElementById("root")!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
});
