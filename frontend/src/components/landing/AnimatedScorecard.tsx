"use client";

import { useEffect, useRef, useState } from "react";
import { SAMPLE_SCORECARD } from "./data";

const TARGET_MEAN =
  SAMPLE_SCORECARD.reduce((sum, item) => sum + item.score, 0) /
  SAMPLE_SCORECARD.length;

export function AnimatedScorecard() {
  const cardRef = useRef<HTMLDivElement>(null);
  const [triggered, setTriggered] = useState(false);
  const [progress, setProgress] = useState(1); // Start at full values for SSR / reduced motion

  useEffect(() => {
    const el = cardRef.current;
    if (!el || typeof window === "undefined") return;

    const reduced = window.matchMedia(
      "(prefers-reduced-motion: reduce)"
    ).matches;
    if (reduced || typeof IntersectionObserver === "undefined") {
      setTriggered(true);
      setProgress(1);
      return;
    }

    const rect = el.getBoundingClientRect();
    if (rect.top < window.innerHeight * 0.85 && rect.bottom > 0) {
      setTriggered(true);
      setProgress(1);
      return;
    }

    setProgress(0);

    let rafId: number | null = null;
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        observer.disconnect();
        setTriggered(true);

        const durationMs = 780;
        const start = performance.now();
        const tick = (now: number) => {
          const t = Math.min(1, (now - start) / durationMs);
          // Smooth cubic ease-out
          const eased = 1 - Math.pow(1 - t, 3);
          setProgress(eased);
          if (t < 1) {
            rafId = requestAnimationFrame(tick);
          }
        };
        rafId = requestAnimationFrame(tick);
      },
      { threshold: 0.25 }
    );

    observer.observe(el);
    return () => {
      observer.disconnect();
      if (rafId !== null) cancelAnimationFrame(rafId);
    };
  }, []);

  const displayedMean = (TARGET_MEAN * progress).toFixed(1);

  return (
    <div ref={cardRef} className="landing-card p-6 sm:p-7">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--landing-border-subtle)] pb-4">
        <div>
          <span className="inline-flex items-center rounded-[6px] border border-[#FCD34D] bg-[#FFFBEB] px-2 py-0.5 text-[11px] font-semibold text-[#78350F]">
            Sample scorecard
          </span>
          <h3 className="landing-display mt-2 text-xl font-bold text-[var(--landing-fg)]">
            Per-turn breakdown
          </h3>
          <p className="mt-0.5 text-xs text-[var(--landing-fg-muted)]">
            Illustrative example of one scored speaking turn.
          </p>
        </div>
        <div className="rounded-[8px] border border-[#BFDBFE] bg-[#EFF6FF] px-3 py-2 text-right">
          <span className="block text-[10px] font-semibold uppercase tracking-wider text-[#1E3A8A]">
            Turn mean
          </span>
          <span className="font-mono text-xl font-bold tabular-nums text-[#1E3A8A]">
            {displayedMean} <span className="text-xs font-medium">/ 10</span>
          </span>
        </div>
      </div>

      <div className="mt-6 space-y-5">
        {SAMPLE_SCORECARD.map((criterion, index) => {
          const displayedScore = Math.round(criterion.score * progress);
          const barScale = triggered ? criterion.score / 10 : progress * (criterion.score / 10);
          return (
            <div key={criterion.key}>
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-sm font-semibold text-[var(--landing-fg)]">
                  {criterion.label}
                </span>
                <span className="font-mono text-sm font-semibold tabular-nums text-[var(--landing-accent)]">
                  {displayedScore} / 10
                </span>
              </div>
              <div
                role="progressbar"
                aria-label={`${criterion.label} sample score`}
                aria-valuenow={criterion.score}
                aria-valuemin={0}
                aria-valuemax={10}
                className="mt-2 h-2.5 w-full overflow-hidden rounded-[4px] bg-[#E5E9F0]"
              >
                <div
                  className="h-full origin-left bg-[#1E40AF] transition-transform duration-700 ease-out motion-reduce:transition-none"
                  style={{
                    transform: `scaleX(${barScale})`,
                    transitionDelay: `${index * 80}ms`,
                  }}
                />
              </div>
              <p className="mt-1.5 text-xs leading-relaxed text-[var(--landing-fg-muted)]">
                {criterion.summary}
              </p>
            </div>
          );
        })}
      </div>

      <div className="mt-6 rounded-[8px] border border-[var(--landing-border-subtle)] bg-[var(--landing-surface-alt)] p-3.5 text-xs leading-relaxed text-[var(--landing-fg-secondary)]">
        <span className="font-semibold text-[var(--landing-fg)]">
          How totals work:{" "}
        </span>
        Your total score is the sum of your scored turn averages plus any
        moderator point adjustments (from -10 to +10).
      </div>
    </div>
  );
}

