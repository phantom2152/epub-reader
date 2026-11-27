import { Plus } from "lucide-react";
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

  return (
    <div style={{ "--anchor": anchor } as CSSProperties}>
      <button
        popoverTarget={id}
        disabled={busy}
        aria-label="Add book"
        title={busy ? "Adding…" : "Add book"}
        className="menu-trigger flex h-9 w-9 items-center justify-center rounded-full bg-indigo-600 text-[#fff] hover:bg-indigo-500 disabled:opacity-50"
      >
        {busy ? <span className="text-sm">…</span> : <Plus />}
      </button>
      <div
        id={id}
        popover="auto"
        className="menu-popover app-menu-surface w-48 overflow-hidden rounded-md border border-zinc-700 bg-zinc-900 text-sm text-zinc-100 shadow-xl"
      >
        {/* popoverTargetAction="hide" closes the menu after the click handler runs */}
        <button
          popoverTarget={id}
          popoverTargetAction="hide"
          onClick={onDevice}
          className="app-menu-item"
        >
          From device
        </button>
        <button
          popoverTarget={id}
          popoverTargetAction="hide"
          onClick={onLink}
          className="app-menu-item"
        >
          From link
        </button>
      </div>
    </div>
  );
}
