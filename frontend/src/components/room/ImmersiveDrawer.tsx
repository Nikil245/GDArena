"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { X } from "lucide-react";

interface ImmersiveDrawerProps {
  open: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
}

export function ImmersiveDrawer({
  open,
  title,
  onClose,
  children,
}: ImmersiveDrawerProps) {
  const closeBtnRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;

    const rafId = requestAnimationFrame(() => {
      closeBtnRef.current?.focus();
    });

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        onClose();
      }
    };

    document.addEventListener("keydown", handleKeyDown, true);
    return () => {
      cancelAnimationFrame(rafId);
      document.removeEventListener("keydown", handleKeyDown, true);
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-40 flex justify-end">
      {/* Click-outside catcher */}
      <div
        aria-hidden="true"
        onClick={onClose}
        className="fixed inset-0 bg-slate-950/35"
      />

      <aside
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="hud-drawer relative z-10 flex h-full w-full max-w-md flex-col"
      >
        <div className="flex items-center justify-between border-b border-[var(--hud-border)] px-4 py-3">
          <h2 className="text-sm font-semibold text-[var(--hud-text)]">
            {title}
          </h2>
          <button
            ref={closeBtnRef}
            type="button"
            onClick={onClose}
            aria-label={`Close ${title}`}
            title="Close (Esc)"
            className="hud-btn-secondary hud-focus inline-flex h-8 w-8 items-center justify-center"
          >
            <X className="h-4 w-4" strokeWidth={2} />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto p-3 sm:p-4">
          {children}
        </div>
      </aside>
    </div>
  );
}

