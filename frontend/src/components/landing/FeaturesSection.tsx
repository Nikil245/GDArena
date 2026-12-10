import Image from "next/image";
import {
  AlertTriangle,
  BarChart3,
  Box,
  FileText,
  Hand,
  Mic,
  Shield,
  Smartphone,
  Volume2,
} from "lucide-react";
import { BrowserFrame, PhoneFrame } from "./Frames";
import { landingImage } from "@/lib/landingAssets";
import { Reveal } from "./Reveal";
import { FEATURES_LIST, MOBILE_SCREENS, type FeatureItem } from "./data";

function FeatureIcon({ iconKey }: { iconKey: FeatureItem["iconKey"] }) {
  const props = {
    className: "h-4 w-4 text-[var(--landing-accent)]",
    strokeWidth: 1.75,
    "aria-hidden": true as const,
  };
  switch (iconKey) {
    case "mic":
      return <Mic {...props} />;
    case "volume":
      return <Volume2 {...props} />;
    case "box":
      return <Box {...props} />;
    case "hand":
      return <Hand {...props} />;
    case "shield":
      return <Shield {...props} />;
    case "barChart":
      return <BarChart3 {...props} />;
    case "fileText":
      return <FileText {...props} />;
    case "alert":
      return <AlertTriangle {...props} />;
    case "smartphone":
      return <Smartphone {...props} />;
  }
}

export function FeaturesSection() {
  return (
    <section
      id="features"
      data-tone="ivory"
      aria-labelledby="features-heading"
      className="scroll-mt-20 py-20 sm:py-28"
    >
      <div className="landing-container">
        <Reveal>
          <div className="max-w-2xl">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[var(--landing-accent)]">
              Built for real practice
            </p>
            <h2
              id="features-heading"
              className="landing-display mt-3 text-3xl font-bold leading-tight text-[var(--landing-fg)] sm:text-4xl"
            >
              Everything inside the room, nothing fabricated.
            </h2>
            <p className="mt-3 text-base leading-relaxed text-[var(--landing-fg-secondary)]">
              Every feature listed below is implemented directly in the Next.js
              client and FastAPI runtime.
            </p>
          </div>
        </Reveal>

        {/* Numbered 9-feature grid with staggered scroll reveals */}
        <ol className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES_LIST.map((feature, index) => (
            <li key={feature.number}>
              <Reveal delayMs={(index % 3) * 65} className="h-full">
                <div className="landing-card landing-lift flex h-full flex-col justify-between p-5 sm:p-6">
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-xs font-semibold tabular-nums text-[var(--landing-accent)]">
                        {feature.number}
                      </span>
                      <span className="flex h-8 w-8 items-center justify-center rounded-[6px] border border-[var(--landing-border-subtle)] bg-[var(--landing-surface-alt)]">
                        <FeatureIcon iconKey={feature.iconKey} />
                      </span>
                    </div>
                    <h3 className="landing-display mt-4 text-xl font-bold text-[var(--landing-fg)]">
                      {feature.title}
                    </h3>
                    <p className="mt-2 text-sm leading-relaxed text-[var(--landing-fg-secondary)]">
                      {feature.description}
                    </p>
                  </div>
                </div>
              </Reveal>
            </li>
          ))}
        </ol>

        {/* Feature visual spotlights: Mic check + Moderator controls */}
        <div className="mt-12 grid items-start gap-6 lg:grid-cols-12">
          <div className="min-w-0 lg:col-span-7">
            <Reveal>
              <BrowserFrame title="Join screen · Table Preview & Microphone Check">
                <Image
                  src={landingImage("/landing/screens/03-join-mic-check.webp").src}
                  alt="GDArena Join Discussion Room page showing room code lookup, Player or Moderator selection, top-down Table Preview, and a working Microphone Check meter."
                  width={landingImage("/landing/screens/03-join-mic-check.webp").width}
                  height={landingImage("/landing/screens/03-join-mic-check.webp").height}
                  loading="lazy"
                  sizes="(max-width: 1024px) 100vw, 640px"
                  className="h-auto w-full"
                />
              </BrowserFrame>
              <p className="mt-2.5 text-xs text-[var(--landing-fg-muted)]">
                Pre-join Microphone Check verifies your browser audio level with
                Web Audio before the session starts.
              </p>
            </Reveal>
          </div>

          <div className="min-w-0 lg:col-span-5">
            <Reveal delayMs={90}>
              <BrowserFrame title="Moderator Panel · Score Adjustments & Comments">
                <div className="flex justify-center bg-[#F3F5F8] p-4">
                  <Image
                    src={landingImage("/landing/screens/08-moderator-panel.webp").src}
                    alt="GDArena Moderator Panel displaying Skip Speaker, End GD, Score Adjustments with -1, -0.5, +0.5, and +1 controls, optional adjustment notes, and Score Comments tab."
                    width={landingImage("/landing/screens/08-moderator-panel.webp").width}
                    height={landingImage("/landing/screens/08-moderator-panel.webp").height}
                    loading="lazy"
                    sizes="(max-width: 1024px) 100vw, 480px"
                    className="h-auto w-full rounded-[6px] border border-[#D8DEE6]"
                  />
                </div>
              </BrowserFrame>
              <p className="mt-2.5 text-xs text-[var(--landing-fg-muted)]">
                Moderators and solo hosts can skip speakers, grant turns, add
                notes, and adjust scores in real time.
              </p>
            </Reveal>
          </div>
        </div>

        {/* Mobile showcase inside flat CSS phone frames */}
        <Reveal delayMs={60}>
          <div className="landing-card mt-12 p-6 sm:p-8 lg:p-10">
            <div className="max-w-xl">
              <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[var(--landing-accent)]">
                09 · Mobile browser ready
              </p>
              <h3 className="landing-display mt-2 text-2xl font-bold text-[var(--landing-fg)] sm:text-3xl">
                Practise from your phone, start to finish.
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-[var(--landing-fg-secondary)]">
                Create a room, follow the 3D or 2D table, raise your hand, and
                read the final evaluation report from a mobile screen.
              </p>
            </div>

            <div className="mt-8 grid gap-8 sm:grid-cols-3">
              {MOBILE_SCREENS.map((screen) => (
                <PhoneFrame key={screen.src} label={screen.label}>
                  <Image
                    src={screen.src}
                    alt={screen.alt}
                    width={screen.width}
                    height={screen.height}
                    loading="lazy"
                    sizes="(max-width: 640px) 236px, 220px"
                    className="h-auto w-full"
                  />
                </PhoneFrame>
              ))}
            </div>
          </div>
        </Reveal>
      </div>
    </section>
  );
}
