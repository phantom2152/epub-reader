import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

export type ContextMenuItem = {
  label: string;
  onSelect: () => void;
  danger?: boolean;
  disabled?: boolean;
};

export default function ContextMenu({
  x,
  y,
  items,
  ownerDocument = document,
  theme,
  openMethod,
  onClose,
}: {
  x: number;
  y: number;
  items: ContextMenuItem[];
  ownerDocument?: Document;
  theme: "light" | "dark";
  openMethod: "mouse" | "keyboard";
  onClose: () => void;
}) {
  const menuRef = useRef<HTMLDivElement>(null);
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const [position, setPosition] = useState({ x, y });
  const [activeIndex, setActiveIndex] = useState(
    () =>
      openMethod === "keyboard"
        ? items.findIndex((item) => !item.disabled)
        : -1,
  );
  const ownerWindow = ownerDocument.defaultView;

  useLayoutEffect(() => {
    const menu = menuRef.current;
    if (!menu) return;
    const bounds = ownerDocument.documentElement;
    const rect = menu.getBoundingClientRect();
    setPosition({
      x: Math.max(4, Math.min(x, bounds.clientWidth - rect.width - 4)),
      y: Math.max(4, Math.min(y, bounds.clientHeight - rect.height - 4)),
    });
  }, [ownerDocument, x, y]);

  useEffect(() => {
    const firstItem = items.findIndex((item) => !item.disabled);
    if (openMethod === "keyboard" && firstItem >= 0) {
      itemRefs.current[firstItem]?.focus();
    } else {
      menuRef.current?.focus();
    }

    const onPointerDown = (event: PointerEvent) => {
      const NodeConstructor = ownerWindow?.Node;
      if (
        NodeConstructor &&
        event.target instanceof NodeConstructor &&
        menuRef.current?.contains(event.target)
      ) {
        return;
      }
      onClose();
    };
    const close = () => onClose();

    ownerDocument.addEventListener("pointerdown", onPointerDown, true);
    ownerDocument.addEventListener("scroll", close, true);
    ownerWindow?.addEventListener("resize", close);
    ownerWindow?.addEventListener("blur", close);
    return () => {
      ownerDocument.removeEventListener("pointerdown", onPointerDown, true);
      ownerDocument.removeEventListener("scroll", close, true);
      ownerWindow?.removeEventListener("resize", close);
      ownerWindow?.removeEventListener("blur", close);
    };
  }, [items, onClose, openMethod, ownerDocument, ownerWindow]);

  function onKeyDown(event: React.KeyboardEvent<HTMLDivElement>) {
    const enabled = items.flatMap((item, index) =>
      item.disabled ? [] : [index],
    );
    if (event.key === "Escape") {
      event.preventDefault();
      onClose();
      return;
    }
    if (enabled.length === 0) return;

    let nextIndex: number | undefined;
    if (event.key === "ArrowDown") {
      const current = enabled.indexOf(activeIndex);
      nextIndex =
        current < 0 ? enabled[0] : enabled[(current + 1) % enabled.length];
    } else if (event.key === "ArrowUp") {
      const current = enabled.indexOf(activeIndex);
      nextIndex =
        current < 0
          ? enabled[enabled.length - 1]
          : enabled[(current - 1 + enabled.length) % enabled.length];
    } else if (event.key === "Home") {
      nextIndex = enabled[0];
    } else if (event.key === "End") {
      nextIndex = enabled[enabled.length - 1];
    } else if (event.key === "Enter" && activeIndex >= 0) {
      event.preventDefault();
      itemRefs.current[activeIndex]?.click();
      return;
    }

    if (nextIndex !== undefined) {
      event.preventDefault();
      setActiveIndex(nextIndex);
      itemRefs.current[nextIndex]?.focus();
    }
  }

  return createPortal(
    <>
      <style>{`
        .ebook-context-menu {
          position: fixed;
          z-index: 100;
          box-sizing: border-box;
          width: min(12rem, calc(100vw - 8px));
          max-height: calc(100vh - 8px);
          overflow-y: auto;
          border: 1px solid #3f3f46;
          border-radius: 0.375rem;
          padding: 0.25rem 0;
          background: #18181b;
          color: #f4f4f5;
          box-shadow: 0 10px 15px -3px rgb(0 0 0 / 0.3);
          font: 14px/1.4 system-ui, sans-serif;
        }
        .ebook-context-menu:focus { outline: none; }
        .ebook-context-menu[data-theme="light"] {
          border-color: #d4d4d8;
          background: #f4f4f5;
          color: #18181b;
        }
        .ebook-context-menu-item {
          display: block;
          width: 100%;
          border: 0;
          padding: 0.5rem 0.75rem;
          background: transparent;
          color: inherit;
          font: inherit;
          text-align: left;
          cursor: pointer;
        }
        .ebook-context-menu-item:hover,
        .ebook-context-menu-item:focus-visible {
          outline: 2px solid #6366f1;
          outline-offset: -2px;
          background: #27272a;
        }
        .ebook-context-menu[data-theme="light"] .ebook-context-menu-item:hover,
        .ebook-context-menu[data-theme="light"] .ebook-context-menu-item:focus-visible {
          background: #e4e4e7;
        }
        .ebook-context-menu-item[data-danger="true"] { color: #f87171; }
        .ebook-context-menu[data-theme="light"] .ebook-context-menu-item[data-danger="true"] {
          color: #dc2626;
        }
        .ebook-context-menu-item:disabled {
          opacity: 0.5;
          cursor: not-allowed;
        }
      `}</style>
      <div
        ref={menuRef}
        role="menu"
        aria-label="Context menu"
        data-theme={theme}
        tabIndex={-1}
        onKeyDown={onKeyDown}
        className="ebook-context-menu"
        style={{ left: position.x, top: position.y }}
      >
        {items.map((item, index) => (
          <button
            key={item.label}
            ref={(element) => {
              itemRefs.current[index] = element;
            }}
            type="button"
            role="menuitem"
            tabIndex={activeIndex === index ? 0 : -1}
            disabled={item.disabled}
            data-danger={item.danger ? "true" : undefined}
            onClick={() => {
              onClose();
              item.onSelect();
            }}
            className="ebook-context-menu-item"
          >
            {item.label}
          </button>
        ))}
      </div>
    </>,
    ownerDocument.body,
  );
}
