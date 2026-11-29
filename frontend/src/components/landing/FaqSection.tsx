"use client";

import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { Reveal } from "./Reveal";
import { FAQ_ITEMS } from "./data";

export function FaqSection() {
  const [openId, setOpenId] = useState<string | null>(FAQ_ITEMS[0]?.id ?? null);

  return (
    <section
      id="faq"
      data-tone="slate"
      aria-labelledby="faq-heading"
      className="landing-divider scroll-mt-20 border-t py-20 sm:py-28"
    >
      <div className="landing-container">
        <Reveal>
          <div className="grid gap-10 lg:grid-cols-12">
          <div className="lg:col-span-4">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[var(--landing-accent)]">
              Common questions
            </p>
            <h2
              id="faq-heading"
              className="landing-display mt-3 text-3xl font-bold leading-tight text-[var(--landing-fg)] sm:text-4xl"
            >
              Straight answers before you join.
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-[var(--landing-fg-secondary)]">
              Honest details on cost, microphones, browsers, free-tier hosting
              cold starts, and AI quota handling.
            </p>
          </div>

          <div className="lg:col-span-8">
            <div className="divide-y divide-[var(--landing-border)] rounded-[10px] border border-[var(--landing-border)] bg-[var(--landing-surface)]">
              {FAQ_ITEMS.map((item) => {
                const isOpen = openId === item.id;
                const panelId = `faq-panel-${item.id}`;
                const buttonId = `faq-trigger-${item.id}`;

                return (
                  <div key={item.id}>
                    <h3>
                      <button
                        id={buttonId}
                        type="button"
                        aria-expanded={isOpen}
                        aria-controls={panelId}
                        onClick={() => setOpenId(isOpen ? null : item.id)}
                        className="landing-focus flex min-h-[56px] w-full items-center justify-between gap-4 px-5 py-4 text-left text-base font-semibold text-[var(--landing-fg)] transition-colors duration-150 hover:bg-[var(--landing-surface-alt)] sm:px-6"
                      >
                        <span>{item.question}</span>
                        <ChevronDown
                          className={`h-4 w-4 shrink-0 text-[var(--landing-fg-muted)] transition-transform duration-200 motion-reduce:transition-none ${
                            isOpen ? "rotate-180" : ""
                          }`}
                          strokeWidth={2}
                          aria-hidden="true"
                        />
                      </button>
                    </h3>
                    <div
                      id={panelId}
                      role="region"
                      aria-labelledby={buttonId}
                      hidden={!isOpen}
                      className="px-5 pb-5 text-sm leading-relaxed text-[var(--landing-fg-secondary)] sm:px-6"
                    >
                      {item.answer}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
          </div>
        </Reveal>
      </div>
    </section>
  );
}

