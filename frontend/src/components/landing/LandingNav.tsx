"use client";

import { useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import { ArrowRight, Menu, X } from "lucide-react";
import { BrandMark } from "@/components/BrandMark";
import { NAV_ANCHORS, SITE_LINKS } from "./data";

export type LandingTone = "ivory" | "slate" | "navy";

interface LandingNavProps {
  tone?: LandingTone;
}

export function LandingNav({ tone = "ivory" }: LandingNavProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuId = useId();
  const toggleBtnRef = useRef<HTMLButtonElement>(null);
  const firstMenuLinkRef = useRef<HTMLAnchorElement>(null);

  const isDark = tone === "navy";

  useEffect(() => {
    if (!menuOpen) return;

    const rafId = requestAnimationFrame(() => {
      firstMenuLinkRef.current?.focus();
    });

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        setMenuOpen(false);
        toggleBtnRef.current?.focus();
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => {
      cancelAnimationFrame(rafId);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [menuOpen]);

  return (
    <header
      className="sticky top-0 z-40 border-b transition-colors duration-300 motion-reduce:transition-none"
      style={{
        backgroundColor: "var(--landing-nav-bg)",
        borderColor: "var(--landing-border)",
      }}
    >
      <div className="landing-container flex h-16 items-center justify-between gap-4">
        <Link
          href="/"
          className="landing-focus flex shrink-0 items-center gap-2.5 rounded-md"
        >
          <BrandMark className="h-8 w-8 shrink-0" onDark={isDark} />
          <span className="landing-display text-xl font-bold tracking-tight text-[var(--landing-fg)]">
            {SITE_LINKS.productName}
          </span>
        </Link>

        {/* Desktop anchors */}
        <nav
          aria-label="Landing page sections"
          className="hidden items-center gap-7 md:flex"
        >
          {NAV_ANCHORS.map((item) => (
            <a
              key={item.href}
              href={item.href}
              className="landing-focus rounded px-1 py-1 text-sm font-medium text-[var(--landing-fg-secondary)] transition-colors duration-150 hover:text-[var(--landing-fg)]"
            >
              {item.label}
            </a>
          ))}
        </nav>

        {/* Desktop actions */}
        <div className="hidden items-center gap-3 md:flex">
          <Link
            href="/join"
            className="landing-focus inline-flex min-h-[40px] items-center rounded-md px-3 text-sm font-medium text-[var(--landing-fg-secondary)] transition-colors duration-150 hover:text-[var(--landing-fg)]"
          >
            Join
          </Link>
          <Link
            href="/create"
            className="landing-focus landing-btn-primary min-h-[40px] px-4 py-2 text-sm"
          >
            <span>Start practising</span>
            <ArrowRight className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
          </Link>
        </div>

        {/* Mobile menu button */}
        <button
          ref={toggleBtnRef}
          type="button"
          onClick={() => setMenuOpen((prev) => !prev)}
          aria-expanded={menuOpen}
          aria-controls={menuId}
          aria-label={menuOpen ? "Close navigation menu" : "Open navigation menu"}
          className="landing-focus inline-flex h-10 w-10 items-center justify-center rounded-md border border-[var(--landing-border)] bg-[var(--landing-surface)] text-[var(--landing-fg)] md:hidden"
        >
          {menuOpen ? (
            <X className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
          ) : (
            <Menu className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
          )}
        </button>
      </div>

      {/* Mobile collapsible menu */}
      {menuOpen && (
        <nav
          id={menuId}
          aria-label="Mobile navigation"
          className="border-t border-[var(--landing-border)] md:hidden"
          style={{ backgroundColor: "var(--landing-nav-bg)" }}
        >
          <div className="landing-container flex flex-col gap-1 py-4">
            {NAV_ANCHORS.map((item, idx) => (
              <a
                key={item.href}
                ref={idx === 0 ? firstMenuLinkRef : undefined}
                href={item.href}
                onClick={() => setMenuOpen(false)}
                className="landing-focus flex min-h-[44px] items-center rounded-md px-2 text-base font-medium text-[var(--landing-fg)] hover:bg-[var(--landing-surface)]"
              >
                {item.label}
              </a>
            ))}
            <div className="mt-3 flex flex-col gap-2.5 border-t border-[var(--landing-border)] pt-3.5">
              <Link
                href="/join"
                onClick={() => setMenuOpen(false)}
                className="landing-focus landing-btn-secondary w-full"
              >
                Join with room code
              </Link>
              <Link
                href="/create"
                onClick={() => setMenuOpen(false)}
                className="landing-focus landing-btn-primary w-full"
              >
                <span>Start practising</span>
                <ArrowRight className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              </Link>
            </div>
          </div>
        </nav>
      )}
    </header>
  );
}

