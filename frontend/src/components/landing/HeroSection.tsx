import Image from "next/image";
import Link from "next/link";
import {
  ArrowDown,
  ArrowRight,
  ExternalLink,
  Hand,
  Mic,
} from "lucide-react";
import { landingImage } from "@/lib/landingAssets";
import { BrowserFrame } from "./Frames";
import { SITE_LINKS } from "./data";

interface HeroSectionProps {
  /** In Part 2 this renders the lazy, reduced-motion-safe video slot over the priority hero poster. */
  videoSlot?: React.ReactNode;
}

export function HeroSection({ videoSlot }: HeroSectionProps) {
  return (
    <section
      data-tone="ivory"
      aria-labelledby="hero-heading"
      className="pb-16 pt-12 sm:pb-24 sm:pt-16 lg:pb-28 lg:pt-20"
    >
      <div className="landing-container">
        <div className="mx-auto max-w-3xl text-center">
          <p className="inline-flex items-center gap-2 rounded-[6px] border border-[var(--landing-border)] bg-[var(--landing-surface)] px-3 py-1 text-xs font-medium text-[var(--landing-fg-secondary)]">
            <span>Voice-first GD simulator</span>
            <span aria-hidden="true">·</span>
            <span>2 to 10 seats</span>
            <span aria-hidden="true">·</span>
            <span>Free &amp; open source</span>
          </p>

          <h1
            id="hero-heading"
            className="landing-display mt-6 text-4xl font-bold leading-[1.1] text-[var(--landing-fg)] sm:text-5xl lg:text-[3.5rem]"
          >
            <span className="landing-hero-line landing-hero-line-1">
              Practise group discussions
            </span>{" "}
            <span className="landing-hero-line landing-hero-line-2">
              with an AI panel, anytime.
            </span>
          </h1>

          <p className="landing-hero-line landing-hero-line-3 mx-auto mt-5 max-w-2xl text-base leading-relaxed text-[var(--landing-fg-secondary)] sm:text-lg">
            Step into a timed discussion table with distinct AI voices, raise
            your hand to speak into your microphone, and receive per-turn scores
            and structured feedback—solo or with classmates.
          </p>

          {/* Primary & secondary CTAs */}
          <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
            <Link href="/create" className="landing-focus landing-btn-primary w-full sm:w-auto">
              <span>Start a practice room</span>
              <ArrowRight className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            </Link>
            <a
              href="#how-it-works"
              className="landing-focus landing-btn-secondary w-full sm:w-auto"
            >
              <span>See how it works</span>
              <ArrowDown className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            </a>
          </div>

          {/* Utility links: Join, Live Demo, GitHub */}
          <div className="mt-5 flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-sm text-[var(--landing-fg-muted)]">
            <Link
              href="/join"
              className="landing-focus rounded font-medium text-[var(--landing-accent)] underline-offset-4 hover:underline"
            >
              Have a room code? Join
            </Link>
            <span aria-hidden="true" className="text-[var(--landing-border)]">
              |
            </span>
            <a
              href={SITE_LINKS.githubUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="landing-focus inline-flex items-center gap-1 rounded font-medium text-[var(--landing-fg-secondary)] underline-offset-4 hover:text-[var(--landing-fg)] hover:underline"
            >
              <span>GitHub</span>
              <ExternalLink className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
            </a>
            <span aria-hidden="true" className="text-[var(--landing-border)]">
              |
            </span>
            <a
              href={SITE_LINKS.liveDemoUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="landing-focus inline-flex items-center gap-1 rounded font-medium text-[var(--landing-fg-secondary)] underline-offset-4 hover:text-[var(--landing-fg)] hover:underline"
            >
              <span>Live Demo</span>
              <ExternalLink className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
            </a>
          </div>
        </div>

        {/* Hero visual: 01-room-3d + optional muted video loop inside flat BrowserFrame with gentle floating UI chips */}
        <div className="relative mx-auto mt-12 max-w-5xl sm:mt-14">
          {/* Top-left floating UI state chip: Speaking */}
          <div
            aria-hidden="true"
            className="landing-chip-bob-1 pointer-events-none absolute -top-4 left-3 z-20 hidden items-center gap-1.5 rounded-[6px] border border-[#1E40AF] bg-[#1E40AF] px-2.5 py-1 text-xs font-semibold tracking-wide text-white sm:inline-flex lg:-left-5 lg:top-8"
          >
            <Mic className="h-3.5 w-3.5" strokeWidth={2} />
            <span>Speaking</span>
          </div>

          {/* Left-bottom floating UI state chip: Hand #1 (muted amber matching app tag) */}
          <div
            aria-hidden="true"
            className="landing-chip-bob-2 pointer-events-none absolute -bottom-3.5 left-6 z-20 hidden items-center gap-1.5 rounded-[6px] border border-[#FCD34D] bg-[#FFFBEB] px-2.5 py-1 text-xs font-semibold text-[#78350F] sm:inline-flex lg:-left-4 lg:bottom-16"
          >
            <Hand className="h-3.5 w-3.5" strokeWidth={2} />
            <span>Hand #1</span>
          </div>

          {/* Right floating UI state chip: 8.5 / 10 */}
          <div
            aria-hidden="true"
            className="landing-chip-bob-3 pointer-events-none absolute -top-4 right-3 z-20 hidden items-center gap-1.5 rounded-[6px] border border-[#BFDBFE] bg-[#EFF6FF] px-2.5 py-1 text-xs font-semibold tabular-nums text-[#1E3A8A] sm:inline-flex lg:-right-5 lg:top-24"
          >
            <span>8.5 / 10</span>
          </div>

          <BrowserFrame title="gdarena / room — 6 seats · 10:00">
            <div className="relative aspect-[16/10] w-full overflow-hidden bg-[#1E1915]">
              <Image
                src={landingImage("/landing/video/hero-poster.jpg", { width: 1280, height: 800 }).src}
                alt="GDArena live 3D conference room with six seated participants around a round table, Rohan speaking with live captions, Vikram and Meera raising hands in the queue, and room timers."
                width={landingImage("/landing/video/hero-poster.jpg", { width: 1280, height: 800 }).width}
                height={landingImage("/landing/video/hero-poster.jpg", { width: 1280, height: 800 }).height}
                priority
                sizes="(max-width: 1024px) 100vw, 1024px"
                className="h-full w-full object-cover"
              />
              {videoSlot}
            </div>
          </BrowserFrame>

          {/* Compact inline chip row on smallest screens (< 640px) so chips never crowd or overflow */}
          <div
            aria-hidden="true"
            className="mt-3 flex flex-wrap items-center justify-center gap-2 sm:hidden"
          >
            <span className="inline-flex items-center gap-1 rounded-[6px] bg-[#1E40AF] px-2 py-0.5 text-[11px] font-semibold text-white">
              <Mic className="h-3 w-3" strokeWidth={2} />
              Speaking
            </span>
            <span className="inline-flex items-center gap-1 rounded-[6px] border border-[#FCD34D] bg-[#FFFBEB] px-2 py-0.5 text-[11px] font-semibold text-[#78350F]">
              <Hand className="h-3 w-3" strokeWidth={2} />
              Hand #1
            </span>
            <span className="inline-flex items-center rounded-[6px] border border-[#BFDBFE] bg-[#EFF6FF] px-2 py-0.5 text-[11px] font-semibold tabular-nums text-[#1E3A8A]">
              8.5 / 10
            </span>
          </div>
        </div>
      </div>
    </section>
  );
}

