import type { Ref } from "react";
import {
  CUSTOM_ID,
  FONT_MAX,
  FONT_MIN,
  FONT_STEP,
  LAYOUTS,
  LH_MAX,
  LH_MIN,
  LH_START,
  LH_STEP,
  PAGE_WIDTHS,
  THEMES,
  getTheme,
  type Settings,
} from "../lib/settings";
import { FONTS } from "../lib/fonts";

export default function SettingsPanel({
  id,
  ref,
  settings,
  onChange,
  onOpenChange,
}: {
  id: string;
  ref: Ref<HTMLDivElement>;
  settings: Settings;
  onChange: (s: Settings) => void;
  onOpenChange: (open: boolean) => void;
}) {
  const set = (patch: Partial<Settings>) => onChange({ ...settings, ...patch });
  const isCustom = settings.themeId === CUSTOM_ID;
  const custom = getTheme({ ...settings, themeId: CUSTOM_ID });
  const lh = settings.lineHeight;
  function stepLh(delta: number) {
    const next = (lh ?? LH_START) + delta;
    set({
      lineHeight:
        Math.round(Math.min(LH_MAX, Math.max(LH_MIN, next)) * 10) / 10,
    });
  }

  return (
    <div
      id={id}
      ref={ref}
      popover="auto"
      onToggle={(e) => onOpenChange(e.newState === "open")}
      className="reader-glass menu-popover max-h-[80vh] w-[min(18rem,calc(100vw-1.5rem))] overflow-y-auto rounded-xl border p-4 text-zinc-100 shadow-xl"
    >
      <p className="mb-2 text-xs uppercase tracking-wide text-zinc-400">
        Background
      </p>
      <div className="mb-3 grid grid-cols-5 gap-2">
        {THEMES.map((t) => (
          <button
            key={t.id}
            onClick={() => set({ themeId: t.id })}
            aria-label={t.name}
            title={t.name}
            className={`h-10 rounded border-2 text-sm font-semibold ${
              settings.themeId === t.id
                ? "reader-panel-selected"
                : "border-zinc-700"
            }`}
            style={{ backgroundColor: t.bg, color: t.fg }}
          >
            Aa
          </button>
        ))}
        <button
          onClick={() => set({ themeId: CUSTOM_ID })}
          aria-label="Custom"
          title="Custom"
          className={`h-10 rounded border-2 text-sm font-semibold ${
            isCustom
              ? "reader-panel-selected border-dashed"
              : "border-dashed border-zinc-600"
          }`}
          style={{ backgroundColor: custom.bg, color: custom.fg }}
        >
          Aa
        </button>
      </div>

      {isCustom && (
        <div className="mb-4 space-y-2 rounded bg-zinc-800 p-3">
          <label className="flex items-center justify-between text-sm text-zinc-300">
            Background
            <input
              type="color"
              value={settings.customBg}
              onChange={(e) => set({ customBg: e.target.value })}
              className="h-8 w-12 cursor-pointer rounded border border-zinc-600 bg-transparent"
            />
          </label>

          <label className="flex cursor-pointer items-center justify-between text-sm text-zinc-300">
            Auto text color
            <input
              type="checkbox"
              checked={settings.autoFg}
              onChange={(e) => set({ autoFg: e.target.checked })}
              className="reader-panel-accent h-4 w-4 cursor-pointer"
            />
          </label>

          {!settings.autoFg && (
            <label className="flex items-center justify-between text-sm text-zinc-300">
              Text
              <input
                type="color"
                value={settings.customFg}
                onChange={(e) => set({ customFg: e.target.value })}
                className="h-8 w-12 cursor-pointer rounded border border-zinc-600 bg-transparent"
              />
            </label>
          )}
        </div>
      )}

      <label className="mb-4 flex cursor-pointer items-start justify-between gap-3 text-sm text-zinc-300">
        <span>
          Invert colors
          <span className="block text-xs text-zinc-400">
            Flips the page and the book’s own colors (like code samples). Images
            stay as they are.
          </span>
        </span>
        <input
          type="checkbox"
          checked={settings.invert}
          onChange={(e) => set({ invert: e.target.checked })}
          className="reader-panel-accent mt-1 h-4 w-4 shrink-0 cursor-pointer"
        />
      </label>

      <p className="mb-2 text-xs uppercase tracking-wide text-zinc-400">
        Page layout
      </p>
      <div className="mb-1 grid grid-cols-2 gap-2">
        {LAYOUTS.map((l) => (
          <button
            key={l.id}
            onClick={() => set({ layout: l.id })}
            title={l.hint}
            className={`rounded border-2 px-2 py-1.5 text-sm ${
              settings.layout === l.id
                ? "reader-panel-selected bg-zinc-800 text-white"
                : "border-zinc-700 text-zinc-300 hover:bg-zinc-800"
            }`}
          >
            {l.name}
          </button>
        ))}
      </div>
      <p className="mb-4 text-xs text-zinc-400">
        {LAYOUTS.find((l) => l.id === settings.layout)?.hint}
      </p>

      <p className="mb-2 text-xs uppercase tracking-wide text-zinc-400">Font</p>
      <div className="mb-4 grid grid-cols-2 gap-2">
        {FONTS.map((f) => (
          <button
            key={f.id}
            onClick={() => set({ fontId: f.id })}
            style={{ fontFamily: f.stack ?? "inherit" }}
            className={`truncate rounded border-2 px-2 py-1.5 text-sm ${
              settings.fontId === f.id
                ? "reader-panel-selected bg-zinc-800 text-white"
                : "border-zinc-700 text-zinc-300 hover:bg-zinc-800"
            }`}
          >
            {f.name}
          </button>
        ))}
      </div>

      <p className="mb-2 text-xs uppercase tracking-wide text-zinc-400">
        Font size
      </p>
      <div className="mb-4 flex items-center justify-between">
        <button
          onClick={() => set({ fontSize: settings.fontSize - FONT_STEP })}
          disabled={settings.fontSize <= FONT_MIN}
          className="rounded bg-zinc-800 px-3 py-1 text-sm hover:bg-zinc-700 disabled:opacity-40"
        >
          A−
        </button>
        <span className="text-sm text-zinc-300">{settings.fontSize}%</span>
        <button
          onClick={() => set({ fontSize: settings.fontSize + FONT_STEP })}
          disabled={settings.fontSize >= FONT_MAX}
          className="rounded bg-zinc-800 px-3 py-1 text-sm hover:bg-zinc-700 disabled:opacity-40"
        >
          A+
        </button>
      </div>

      <p className="mb-2 text-xs uppercase tracking-wide text-zinc-400">
        Line spacing
      </p>
      <div className="mb-1 flex items-center justify-between">
        <button
          onClick={() => stepLh(-LH_STEP)}
          disabled={lh !== null && lh <= LH_MIN}
          className="rounded bg-zinc-800 px-3 py-1 text-sm hover:bg-zinc-700 disabled:opacity-40"
        >
          −
        </button>
        <button
          onClick={() => set({ lineHeight: null })}
          disabled={lh === null}
          title="Reset to the book's own spacing"
          className="text-sm text-zinc-300 enabled:hover:text-white"
        >
          {lh === null ? "Default" : lh.toFixed(1)}
        </button>
        <button
          onClick={() => stepLh(LH_STEP)}
          disabled={lh !== null && lh >= LH_MAX}
          className="rounded bg-zinc-800 px-3 py-1 text-sm hover:bg-zinc-700 disabled:opacity-40"
        >
          +
        </button>
      </div>
      <p className="mb-4 h-4 text-xs text-zinc-400">
        {lh !== null && "Click the value to reset"}
      </p>

      <p className="mb-2 text-xs uppercase tracking-wide text-zinc-400">
        Page width
      </p>
      <div className="grid grid-cols-3 gap-2">
        {PAGE_WIDTHS.map((w) => (
          <button
            key={w.id}
            onClick={() => set({ pageWidth: w.id })}
            className={`rounded border-2 px-2 py-1.5 text-sm ${
              settings.pageWidth === w.id
                ? "reader-panel-selected bg-zinc-800 text-white"
                : "border-zinc-700 text-zinc-300 hover:bg-zinc-800"
            }`}
          >
            {w.name}
          </button>
        ))}
      </div>
    </div>
  );
}
