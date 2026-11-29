"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { Clock } from "lucide-react";
import { BrowserFrame } from "./Frames";
import { Reveal } from "./Reveal";
import { MINUTE_BY_MINUTE_STEPS } from "./data";

export function MinuteByMinuteSection() {
  const [activeIndex, setActiveIndex] = useState(0);
  const stepRefs = useRef<Array<HTMLLIElement | null>>([]);
  const current =
    MINUTE_BY_MINUTE_STEPS[activeIndex] ?? MINUTE_BY_MINUTE_STEPS[0];

  // Scroll-driven active step tracking on desktop (lg+) via IntersectionObserver
  useEffect(() => {
    if (
      typeof window === "undefined" ||
      typeof IntersectionObserver === "undefined"
    ) {
      return;
    }

    const mediaQuery = window.matchMedia("(min-width: 1024px)");
    let observer: IntersectionObserver | null = null;

    const setupObserver = () => {
      observer?.disconnect();
      observer = null;
      if (!mediaQuery.matches) return;

      const visibleIndices = new Set<number>();

      observer = new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            const idx = Number(
              (entry.target as HTMLElement).dataset.stepIndex ?? -1
            );
            if (idx < 0) continue;
            if (entry.isIntersecting) {
              visibleIndices.add(idx);
            } else {
              visibleIndices.delete(idx);
            }
          }

          if (visibleIndices.size > 0) {
            const targetY = window.innerHeight * 0.42;
            let bestIdx = activeIndex;
            let bestDist = Number.POSITIVE_INFINITY;
            visibleIndices.forEach((idx) => {
              const el = stepRefs.current[idx];
              if (!el) return;
              const rect = el.getBoundingClientRect();
              const center = rect.top + rect.height / 2;
              const dist = Math.abs(center - targetY);
              if (dist < bestDist) {
                bestDist = dist;
                bestIdx = idx;
              }
            });
            setActiveIndex(bestIdx);
          }
        },
        {
          rootMargin: "-32% 0px -38% 0px",
          threshold: [0.1, 0.4, 0.7],
        }
      );

      stepRefs.current.forEach((el) => {
        if (el) observer?.observe(el);
      });
    };

    setupObserver();
    mediaQuery.addEventListener("change", setupObserver);

    return () => {
      mediaQuery.removeEventListener("change", setupObserver);
      observer?.disconnect();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const progressRatio = (activeIndex + 1) / MINUTE_BY_MINUTE_STEPS.length;

  // Preload active and next step images so cross-fading never waits on a hidden lazy image
  useEffect(() => {
    if (typeof window === "undefined") return;
    const indicesToPreload = [activeIndex, activeIndex + 1].filter(
      (i) => i >= 0 && i < MINUTE_BY_MINUTE_STEPS.length
    );
    for (const i of indicesToPreload) {
      const preload = new window.Image();
      preload.src = MINUTE_BY_MINUTE_STEPS[i].image.src;
    }
  }, [activeIndex]);

  const handleSelectStep = (index: number) => {
    setActiveIndex(index);
    const el = stepRefs.current[index];
    if (el) {
      const reduced = window.matchMedia(
        "(prefers-reduced-motion: reduce)"
      ).matches;
      el.scrollIntoView({
        behavior: reduced ? "auto" : "smooth",
        block: "center",
      });
    }
  };

  return (
    <section
      id="minute-by-minute"
      data-tone="slate"
      aria-labelledby="story-heading"
      className="landing-divider scroll-mt-20 border-t py-20 sm:py-28"
    >
      <div className="landing-container">
        <Reveal>
          <div className="max-w-2xl">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[var(--landing-accent)]">
              Inside a session
            </p>
            <h2
              id="story-heading"
              className="landing-display mt-3 text-3xl font-bold leading-tight text-[var(--landing-fg)] sm:text-4xl"
            >
              A GD, minute by minute.
            </h2>
            <p className="mt-3 text-base leading-relaxed text-[var(--landing-fg-secondary)]">
              A default 10-minute discussion follows a server-authoritative state
              machine from lobby to final evaluation. Scroll through each stage
              to watch the session clock advance and the room respond.
            </p>
          </div>
        </Reveal>

        {/* Mobile / tablet (< lg): clean stacked sequence */}
        <ol className="mt-12 space-y-8 lg:hidden">
          {MINUTE_BY_MINUTE_STEPS.map((step, idx) => (
            <li key={step.id}>
              <Reveal delayMs={Math.min(idx * 40, 160)}>
                <div className="landing-card p-5">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <span className="inline-flex items-center gap-1.5 rounded-[6px] bg-[#1E40AF] px-2.5 py-1 font-mono text-xs font-semibold tabular-nums text-white">
                      <Clock
                        className="h-3.5 w-3.5"
                        strokeWidth={2}
                        aria-hidden="true"
                      />
                      {step.minute}
                    </span>
                    <span className="text-xs font-semibold uppercase tracking-wider text-[var(--landing-fg-muted)]">
                      {step.phase}
                    </span>
                  </div>
                  <h3 className="landing-display mt-3.5 text-xl font-bold text-[var(--landing-fg)]">
                    {step.title}
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-[var(--landing-fg-secondary)]">
                    {step.description}
                  </p>
                  <p className="mt-2.5 text-xs font-medium text-[var(--landing-fg-muted)]">
                    {step.detail}
                  </p>
                  <div className="mt-4">
                    <BrowserFrame title={step.windowTitle}>
                      <div className="bg-[#E9EEF4]">
                        <Image
                          src={step.image.src}
                          alt={step.image.alt}
                          width={step.image.width}
                          height={step.image.height}
                          loading={idx === 0 ? "eager" : "lazy"}
                          sizes="100vw"
                          className="h-auto w-full"
                        />
                      </div>
                    </BrowserFrame>
                  </div>
                </div>
              </Reveal>
            </li>
          ))}
        </ol>

        {/* Desktop (lg+): scrolling story steps on left, sticky timer + cross-fading visual frame on right */}
        <div className="mt-14 hidden lg:grid lg:grid-cols-12 lg:items-start lg:gap-10">
          <ol className="space-y-6 pb-8 lg:col-span-5">
            {MINUTE_BY_MINUTE_STEPS.map((step, index) => {
              const isActive = index === activeIndex;
              return (
                <li
                  key={step.id}
                  ref={(node) => {
                    stepRefs.current[index] = node;
                  }}
                  data-step-index={index}
                  className="py-3"
                >
                  <button
                    type="button"
                    onClick={() => handleSelectStep(index)}
                    aria-current={isActive ? "step" : undefined}
                    className={`landing-focus w-full rounded-[10px] border p-5 text-left transition-colors duration-200 ${
                      isActive
                        ? "border-[#1E40AF] bg-[var(--landing-surface)]"
                        : "border-[var(--landing-border)] bg-[var(--landing-surface-alt)] opacity-80 hover:border-[var(--landing-accent)] hover:opacity-100"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold uppercase tracking-wider text-[var(--landing-accent)]">
                        {step.phase}
                      </span>
                      <span
                        className={`rounded-[6px] px-2 py-0.5 font-mono text-xs font-semibold tabular-nums transition-colors duration-200 ${
                          isActive
                            ? "bg-[#1E40AF] text-white"
                            : "border border-[var(--landing-border)] bg-[var(--landing-surface)] text-[var(--landing-fg-muted)]"
                        }`}
                      >
                        {step.minute}
                      </span>
                    </div>
                    <h3 className="landing-display mt-2.5 text-xl font-bold text-[var(--landing-fg)]">
                      {step.title}
                    </h3>
                    <p className="mt-2 text-sm leading-relaxed text-[var(--landing-fg-secondary)]">
                      {step.description}
                    </p>
                    <p className="mt-2.5 text-xs font-medium text-[var(--landing-fg-muted)]">
                      {step.detail}
                    </p>
                  </button>
                </li>
              );
            })}
          </ol>

          <div className="sticky top-24 lg:col-span-7">
            {/* Sticky advancing session clock */}
            <div className="mb-4 rounded-[10px] border border-[var(--landing-border)] bg-[var(--landing-surface)] px-4 py-3">
              <div className="flex items-center justify-between gap-4">
                <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[var(--landing-fg-muted)]">
                  <Clock
                    className="h-4 w-4 text-[var(--landing-accent)]"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                  <span>Session clock · {current.phase}</span>
                </div>
                <div className="flex items-baseline gap-1.5 font-mono tabular-nums">
                  <span className="text-xl font-bold text-[var(--landing-fg)]">
                    {current.minute}
                  </span>
                  <span className="text-xs font-medium text-[var(--landing-fg-muted)]">
                    / 10:00
                  </span>
                </div>
              </div>
              <div
                aria-hidden="true"
                className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-[#DCE3EC]"
              >
                <div
                  className="h-full origin-left bg-[#1E40AF] transition-transform duration-300 ease-out motion-reduce:transition-none"
                  style={{ transform: `scaleX(${progressRatio})` }}
                />
              </div>
            </div>

            <BrowserFrame title={`${current.windowTitle} · ${current.minute}`}>
              <div className="relative aspect-[16/10] w-full overflow-hidden bg-[#E9EEF4]">
                {/* Neutral flat placeholder visible beneath slow-loading images */}
                <div
                  aria-hidden="true"
                  className="absolute inset-0 z-0 flex flex-col items-center justify-center gap-1.5 bg-[#E9EEF4] px-6 text-center"
                >
                  <span className="font-mono text-xs font-semibold tabular-nums text-[#525C6D]">
                    {current.minute} · {current.phase}
                  </span>
                  <span className="text-xs text-[#64748B]">
                    {current.title}
                  </span>
                </div>

                {MINUTE_BY_MINUTE_STEPS.map((step, index) => {
                  const isActive = index === activeIndex;
                  const shouldEagerLoad =
                    index === 0 ||
                    index === activeIndex ||
                    index === activeIndex + 1;
                  const isCardCrop = step.image.width < 1000;
                  return (
                    <div
                      key={step.id}
                      aria-hidden={!isActive}
                      className={`absolute inset-0 flex items-center justify-center transition-opacity duration-300 motion-reduce:transition-none ${
                        isActive
                          ? "z-10 opacity-100"
                          : "pointer-events-none z-[1] opacity-0"
                      } ${isCardCrop ? "bg-[#F3F5F8] p-6" : ""}`}
                    >
                      <Image
                        src={step.image.src}
                        alt={step.image.alt}
                        width={step.image.width}
                        height={step.image.height}
                        loading={shouldEagerLoad ? "eager" : "lazy"}
                        sizes="(max-width: 1280px) 58vw, 660px"
                        className={
                          isCardCrop
                            ? "max-h-full w-auto max-w-full rounded-md border border-[#D8DEE6] bg-white"
                            : "h-full w-full object-cover object-top"
                        }
                      />
                    </div>
                  );
                })}
              </div>
            </BrowserFrame>

            <div className="mt-3.5 flex items-center justify-between gap-4 px-1 text-xs text-[var(--landing-fg-muted)]">
              <span>
                Step {activeIndex + 1} of {MINUTE_BY_MINUTE_STEPS.length} —{" "}
                <strong className="font-semibold text-[var(--landing-fg)]">
                  {current.title}
                </strong>
              </span>
              <span className="font-mono tabular-nums">{current.minute}</span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
