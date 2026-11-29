import Link from "next/link";
import { ArrowRight, ExternalLink } from "lucide-react";
import { BrandMark } from "@/components/BrandMark";
import { SITE_LINKS } from "./data";

export function FinalCtaFooter() {
  const year = new Date().getFullYear();

  return (
    <div data-tone="ivory" className="landing-divider border-t">
      {/* Section 12: Final CTA Band */}
      <section
        aria-labelledby="final-cta-heading"
        className="py-20 sm:py-24"
      >
        <div className="landing-container">
          <div className="rounded-[12px] border border-[var(--landing-border)] bg-[var(--landing-surface)] p-8 sm:p-12 lg:flex lg:items-center lg:justify-between lg:gap-10">
            <div className="max-w-2xl">
              <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[var(--landing-accent)]">
                Ready when you are
              </p>
              <h2
                id="final-cta-heading"
                className="landing-display mt-3 text-3xl font-bold leading-tight text-[var(--landing-fg)] sm:text-4xl"
              >
                Open a discussion table and take the floor.
              </h2>
              <p className="mt-3 text-base leading-relaxed text-[var(--landing-fg-secondary)]">
                Pick a topic, set your seats, and run a 10-minute practice round
                right in your browser.
              </p>
            </div>

            <div className="mt-7 flex flex-col gap-3 sm:flex-row lg:mt-0 lg:shrink-0">
              <Link href="/create" className="landing-focus landing-btn-primary">
                <span>Start a practice room</span>
                <ArrowRight className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              </Link>
              <Link href="/join" className="landing-focus landing-btn-secondary">
                <span>Join with a code</span>
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="landing-divider border-t py-10">
        <div className="landing-container flex flex-col gap-6 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-col gap-1.5">
            <Link
              href="/"
              className="landing-focus inline-flex w-fit items-center gap-2.5 rounded-md"
            >
              <BrandMark className="h-7 w-7 shrink-0" />
              <span className="landing-display text-lg font-bold tracking-tight text-[var(--landing-fg)]">
                {SITE_LINKS.productName}
              </span>
            </Link>
            <p className="text-xs text-[var(--landing-fg-muted)]">
              Built by {SITE_LINKS.builtByName} · © {year}{" "}
              {SITE_LINKS.productName}. Open source under the MIT License.
            </p>
          </div>

          <nav
            aria-label="Footer links"
            className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm font-medium text-[var(--landing-fg-secondary)]"
          >
            <Link
              href="/create"
              className="landing-focus rounded hover:text-[var(--landing-fg)]"
            >
              Create
            </Link>
            <Link
              href="/join"
              className="landing-focus rounded hover:text-[var(--landing-fg)]"
            >
              Join
            </Link>
            <a
              href={SITE_LINKS.liveDemoUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="landing-focus inline-flex items-center gap-1 rounded hover:text-[var(--landing-fg)]"
            >
              <span>Live Demo</span>
              <ExternalLink className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
            </a>
            <a
              href={SITE_LINKS.githubUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="landing-focus inline-flex items-center gap-1 rounded hover:text-[var(--landing-fg)]"
            >
              <span>GitHub</span>
              <ExternalLink className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
            </a>
          </nav>
        </div>
      </footer>
    </div>
  );
}

