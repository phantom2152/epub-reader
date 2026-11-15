import { useId, type CSSProperties } from "react";

export default function AddMenu({
  busy,
  onDevice,
  onLink,
}: {
  busy: boolean;
  onDevice: () => void;
  onLink: () => void;
}) {
  const id = useId();
  const anchor = `--a${id.replace(/:/g, "")}`; // must be a valid dashed-ident

  const item =
    "block w-full px-3 py-2 text-left hover:bg-zinc-800 focus:bg-zinc-800 focus:outline-none";

  return (
    <div style={{ "--anchor": anchor } as CSSProperties}>
      <button
        popoverTarget={id}
        disabled={busy}
        aria-label="Add book"
        title={busy ? "Adding…" : "Add book"}
        className="menu-trigger flex h-9 w-9 items-center justify-center rounded-full bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50"
      >
        {busy ? (
          <span className="text-sm">…</span>
        ) : (
          <svg
            viewBox="0 0 24 24"
            className="h-5 w-5"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.5"
            strokeLinecap="round"
            aria-hidden="true"
          >
            <path d="M12 5v14M5 12h14" />
          </svg>
        )}
      </button>
      <div
        id={id}
        popover="auto"
        className="menu-popover w-48 overflow-hidden rounded-md border border-zinc-700 bg-zinc-900 py-1 text-sm text-zinc-100 shadow-xl"
      >
        {/* popoverTargetAction="hide" closes the menu after the click handler runs */}
        <button
          popoverTarget={id}
          popoverTargetAction="hide"
          onClick={onDevice}
          className={item}
        >
          From device
        </button>
        <button
          popoverTarget={id}
          popoverTargetAction="hide"
          onClick={onLink}
          className={item}
        >
          From link
        </button>
      </div>
    </div>
  );
}
