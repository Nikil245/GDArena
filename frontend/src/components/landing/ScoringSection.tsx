import Image from "next/image";
import { AnimatedScorecard } from "./AnimatedScorecard";
import { BrowserFrame } from "./Frames";
import { landingImage } from "@/lib/landingAssets";
import { Reveal } from "./Reveal";

export function ScoringSection() {
  return (
    <section
      id="scoring"
      data-tone="ivory"
      aria-labelledby="scoring-heading"
      className="landing-divider scroll-mt-20 border-t py-20 sm:py-28"
    >
      <div className="landing-container">
        <Reveal>
          <div className="max-w-2xl">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[var(--landing-accent)]">
              Live evaluation
            </p>
            <h2
              id="scoring-heading"
              className="landing-display mt-3 text-3xl font-bold leading-tight text-[var(--landing-fg)] sm:text-4xl"
            >
              Four clear criteria, scored on every turn.
            </h2>
            <p className="mt-3 text-base leading-relaxed text-[var(--landing-fg-secondary)]">
              Completed turns are evaluated asynchronously in the background
              from 0 to 10 across Relevance, Clarity, Content, and Teamwork,
              paired with a concise comment and live leaderboard updates.
            </p>
          </div>
        </Reveal>

        <div className="mt-12 grid items-start gap-8 lg:grid-cols-12">
          {/* Animated Sample Scorecard */}
          <div className="lg:col-span-5">
            <AnimatedScorecard />
          </div>

          {/* Real app screenshots: 06-transcript-scores and 07-leaderboard */}
          <div className="grid gap-6 sm:grid-cols-2 lg:col-span-7 lg:grid-cols-1">
            <Reveal delayMs={80}>
              <BrowserFrame title="Live transcript · per-turn scores & comment">
                <div className="flex justify-center bg-[#F3F5F8] p-4 sm:p-5">
                  <Image
                    src={landingImage("/landing/screens/06-transcript-scores.webp").src}
                    alt="GDArena Live Transcript showing Arjun's turn scored 8 out of 10 with Relevance 9, Clarity 8, Content 8, Teamwork 7, and a one-line assessment comment."
                    width={landingImage("/landing/screens/06-transcript-scores.webp").width}
                    height={landingImage("/landing/screens/06-transcript-scores.webp").height}
                    loading="lazy"
                    sizes="(max-width: 1024px) 100vw, 570px"
                    className="h-auto w-full max-w-[540px] rounded-[6px] border border-[#D8DEE6]"
                  />
                </div>
              </BrowserFrame>
            </Reveal>

            <Reveal delayMs={160}>
              <BrowserFrame title="Live leaderboard · server-scored rankings">
                <div className="flex justify-center bg-[#F3F5F8] p-4 sm:p-5">
                  <Image
                    src={landingImage("/landing/screens/07-leaderboard.webp").src}
                    alt="GDArena Live Leaderboard showing ranked participants with turns taken, average turn score, moderator adjustments, and running total points."
                    width={landingImage("/landing/screens/07-leaderboard.webp").width}
                    height={landingImage("/landing/screens/07-leaderboard.webp").height}
                    loading="lazy"
                    sizes="(max-width: 1024px) 100vw, 554px"
                    className="h-auto w-full max-w-[540px] rounded-[6px] border border-[#D8DEE6]"
                  />
                </div>
              </BrowserFrame>
            </Reveal>
          </div>
        </div>
      </div>
    </section>
  );
}
