import { useEffect, useState } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";

export interface TocItem {
  id: string;
  href: string;
  label: string;
  subitems?: TocItem[];
}

function hasActiveDescendant(
  item: TocItem,
  active: TocItem | null,
): boolean {
  return (
    !!active &&
    (item.subitems ?? []).some(
      (child) => child === active || hasActiveDescendant(child, active),
    )
  );
}

function TocNode({
  item,
  depth,
  active,
  onSelect,
}: {
  item: TocItem;
  depth: number;
  active: TocItem | null;
  onSelect: (item: TocItem) => void;
}) {
  const hasChildren = !!item.subitems && item.subitems.length > 0;
  const [open, setOpen] = useState(false);
  const isActive = item === active;

  useEffect(() => {
    if (hasActiveDescendant(item, active)) setOpen(true);
  }, [item, active]);

  return (
    <li>
      <div className="flex items-start" style={{ paddingLeft: depth * 12 }}>
        {hasChildren ? (
          <button
            onClick={() => setOpen((o) => !o)}
            aria-label={open ? "Collapse" : "Expand"}
            className="w-6 shrink-0 py-1 text-xs text-zinc-400 hover:text-white"
          >
            {open ? (
              <ChevronDown size={14} aria-hidden="true" />
            ) : (
              <ChevronRight size={14} aria-hidden="true" />
            )}
          </button>
        ) : (
          <span className="w-6 shrink-0" />
        )}
        <button
          onClick={() => onSelect(item)}
          className={`reader-toc-link flex-1 rounded px-2 py-1 text-left text-sm ${
            isActive
              ? "reader-toc-link-active font-medium"
              : "text-zinc-300"
          }`}
        >
          {item.label.trim()}
        </button>
      </div>
      {hasChildren && open && (
        <ul>
          {item.subitems!.map((s) => (
            <TocNode
              key={s.id || s.href}
              item={s}
              depth={depth + 1}
              active={active}
              onSelect={onSelect}
            />
          ))}
        </ul>
      )}
    </li>
  );
}

export default function Toc({
  items,
  active,
  onSelect,
}: {
  items: TocItem[];
  active: TocItem | null;
  onSelect: (item: TocItem) => void;
}) {
  if (items.length === 0) {
    return <p className="p-2 text-sm text-zinc-400">No chapters found.</p>;
  }
  return (
    <ul>
      {items.map((item) => (
        <TocNode
          key={item.id || item.href}
          item={item}
          depth={0}
          active={active}
          onSelect={onSelect}
        />
      ))}
    </ul>
  );
}
