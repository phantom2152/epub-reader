import { isTauri } from "@tauri-apps/api/core";
import { fetch as tauriFetch } from "@tauri-apps/plugin-http";

// desktop app: request goes through Rust, so CORS doesn't apply
export const httpFetch: typeof fetch = (input, init) =>
  isTauri() ? tauriFetch(input, init) : fetch(input, init);
