"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { getApiBaseUrl } from "@/lib/config";
import { LandingNav, type LandingTone } from "./LandingNav";

interface LandingShellProps {
  displayFontClass: string;
  children: ReactNode;
  footer: ReactNode;
}

const VALID_TONES = new Set<LandingTone>(["ivory", "slate", "navy"]);
let landingWarmupSent = false;

/**
 * Observes `[data-tone]` sections with IntersectionObserver and smoothly transitions
 * `.landing-root` CSS variables across ivory, pale blue-grey, and deep navy (~400ms).
 */
export function LandingShell({
  displayFontClass,
  children,
  footer,
}: LandingShellProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const [activeTone, setActiveTone] = useState<LandingTone>("ivory");

  // One silent background GET /health on first landing load to warm Render early; result ignored.
  useEffect(() => {
    if (landingWarmupSent) return;
    landingWarmupSent = true;
    void fetch(`${getApiBaseUrl()}/health`, {
      method: "GET",
      cache: "no-store",
    }).catch(() => {
      // Ignore errors; this is a best-effort warm-up ping only.
    });
  }, []);

  useEffect(() => {
    const root = rootRef.current;
    if (!root || typeof IntersectionObserver === "undefined") return;

    const sections = Array.from(
      root.querySelectorAll<HTMLElement>("[data-tone]")
    );
    if (sections.length === 0) return;

    const intersecting = new Set<HTMLElement>();

    const pickTone = () => {
      const midY = window.innerHeight * 0.45;
      let bestEl: HTMLElement | null = null;
      let bestDist = Number.POSITIVE_INFINITY;

      const candidates = intersecting.size > 0 ? Array.from(intersecting) : sections;
      for (const el of candidates) {
        const rect = el.getBoundingClientRect();
        const containsMid = rect.top <= midY && rect.bottom >= midY;
        const dist = containsMid
          ? 0
          : Math.min(Math.abs(rect.top - midY), Math.abs(rect.bottom - midY));
        if (dist < bestDist) {
          bestDist = dist;
          bestEl = el;
        }
      }

      if (bestEl) {
        const raw = bestEl.dataset.tone as LandingTone | undefined;
        if (raw && VALID_TONES.has(raw)) {
          setActiveTone(raw);
        }
      }
    };

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const target = entry.target as HTMLElement;
          if (entry.isIntersecting) {
            intersecting.add(target);
          } else {
            intersecting.delete(target);
          }
        }
        pickTone();
      },
      {
        rootMargin: "-30% 0px -30% 0px",
        threshold: [0, 0.1, 0.25, 0.5],
      }
    );

    sections.forEach((section) => observer.observe(section));
    pickTone();

    return () => {
      observer.disconnect();
    };
  }, []);

  return (
    <div
      ref={rootRef}
      className={`${displayFontClass} landing-root min-h-screen`}
      data-tone={activeTone}
    >
      <a
        href="#main-content"
        className="landing-focus sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-[#1E40AF] focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-white"
      >
        Skip to content
      </a>

      <LandingNav tone={activeTone} />

      <main id="main-content">{children}</main>

      {footer}
    </div>
  );
}

