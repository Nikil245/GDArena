import Image from "next/image";
import { BrowserFrame } from "./Frames";
import { Reveal } from "./Reveal";
import { HOW_IT_WORKS_STEPS } from "./data";

export function HowItWorksSection() {
  return (
    <section
      id="how-it-works"
      data-tone="ivory"
      aria-labelledby="how-it-works-heading"
      className="scroll-mt-20 py-20 sm:py-28"
    >
      <div className="landing-container">
        <Reveal>
          <div className="max-w-2xl">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[var(--landing-accent)]">
              How it works
            </p>
            <h2
              id="how-it-works-heading"
              className="landing-display mt-3 text-3xl font-bold leading-tight text-[var(--landing-fg)] sm:text-4xl"
            >
              Three steps from setup to feedback report.
            </h2>
            <p className="mt-3 text-base leading-relaxed text-[var(--landing-fg-secondary)]">
              No downloads and no account creation. Open a room, speak when you
              hold the floor, and inspect structured evaluation the moment time
              is up.
            </p>
          </div>
        </Reveal>

        <ol className="mt-14 space-y-14 sm:space-y-20">
          {HOW_IT_WORKS_STEPS.map((step, index) => {
            const reversed = index % 2 === 1;
            return (
              <li key={step.number}>
                <Reveal delayMs={index * 60}>
                  <div className="grid items-center gap-8 lg:grid-cols-12 lg:gap-12">
                    <div
                      className={`min-w-0 lg:col-span-5 ${
                        reversed ? "lg:order-2" : ""
                      }`}
                    >
                      <span className="inline-flex h-9 w-9 items-center justify-center rounded-[6px] border border-[var(--landing-border)] bg-[var(--landing-surface)] font-mono text-xs font-semibold tabular-nums text-[var(--landing-accent)]">
                        {step.number}
                      </span>
                      <h3 className="landing-display mt-4 text-2xl font-bold leading-snug text-[var(--landing-fg)] sm:text-[1.75rem]">
                        {step.title}
                      </h3>
                      <p className="mt-3 text-base leading-relaxed text-[var(--landing-fg-secondary)]">
                        {step.description}
                      </p>
                      <p className="mt-4 border-l-2 border-[var(--landing-accent)] pl-3 text-xs leading-relaxed text-[var(--landing-fg-muted)]">
                        {step.caption}
                      </p>
                    </div>

                    <div
                      className={`min-w-0 lg:col-span-7 ${
                        reversed ? "lg:order-1" : ""
                      }`}
                    >
                      <BrowserFrame title={step.windowTitle}>
                        <Image
                          src={step.image.src}
                          alt={step.image.alt}
                          width={step.image.width}
                          height={step.image.height}
                          loading="lazy"
                          sizes="(max-width: 1024px) 100vw, 640px"
                          className="h-auto w-full"
                        />
                      </BrowserFrame>
                    </div>
                  </div>
                </Reveal>
              </li>
            );
          })}
        </ol>
      </div>
    </section>
  );
}
