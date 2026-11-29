import { TICKER_KEYWORDS } from "./data";

export function KeywordTicker() {
  const repeated = [...TICKER_KEYWORDS, ...TICKER_KEYWORDS];

  return (
    <section
      data-tone="slate"
      aria-label="Core capabilities"
      className="landing-divider border-y py-4"
    >
      <div className="landing-ticker-wrap overflow-hidden">
        <div className="landing-ticker-track items-center">
          <ul className="flex shrink-0 items-center gap-8 px-4 sm:gap-12 sm:px-6">
            {repeated.map((word, idx) => (
              <li
                key={`a-${idx}`}
                className="flex items-center gap-8 sm:gap-12"
              >
                <span className="landing-display text-lg font-semibold tracking-tight text-[var(--landing-fg)] sm:text-xl">
                  {word}
                </span>
                <span
                  aria-hidden="true"
                  className="h-1.5 w-1.5 rounded-full bg-[var(--landing-accent)]"
                />
              </li>
            ))}
          </ul>
          <ul
            aria-hidden="true"
            className="landing-ticker-duplicate flex shrink-0 items-center gap-8 px-4 sm:gap-12 sm:px-6"
          >
            {repeated.map((word, idx) => (
              <li
                key={`b-${idx}`}
                className="flex items-center gap-8 sm:gap-12"
              >
                <span className="landing-display text-lg font-semibold tracking-tight text-[var(--landing-fg)] sm:text-xl">
                  {word}
                </span>
                <span className="h-1.5 w-1.5 rounded-full bg-[var(--landing-accent)]" />
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}

