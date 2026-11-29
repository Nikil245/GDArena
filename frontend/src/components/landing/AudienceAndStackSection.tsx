import {
  ArrowRight,
  Briefcase,
  Building2,
  Code2,
  Cpu,
  Database,
  ExternalLink,
  GraduationCap,
  Users,
} from "lucide-react";
import { Reveal } from "./Reveal";
import { AUDIENCE_CARDS, SITE_LINKS, STACK_GROUPS } from "./data";

const AUDIENCE_ICONS = [GraduationCap, Briefcase, Building2, Users] as const;

export function AudienceAndStackSection() {
  return (
    <>
      {/* Section 9: Who it is for */}
      <section
        id="who-it-is-for"
        data-tone="slate"
        aria-labelledby="audience-heading"
        className="landing-divider scroll-mt-20 border-t py-20 sm:py-28"
      >
        <div className="landing-container">
          <Reveal>
            <div className="max-w-2xl">
              <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[var(--landing-accent)]">
                Who it is for
              </p>
              <h2
                id="audience-heading"
                className="landing-display mt-3 text-3xl font-bold leading-tight text-[var(--landing-fg)] sm:text-4xl"
              >
                Structured practice for candidates and facilitators.
              </h2>
              <p className="mt-3 text-base leading-relaxed text-[var(--landing-fg-secondary)]">
                Whether you are preparing alone at night or running a timed mock
                table for a cohort, every room uses the same structured rules
                and scoring rubric.
              </p>
            </div>
          </Reveal>

          <ul className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {AUDIENCE_CARDS.map((card, index) => {
              const Icon = AUDIENCE_ICONS[index] ?? Users;
              return (
                <li key={card.title}>
                  <Reveal delayMs={index * 65} className="h-full">
                    <div className="landing-card landing-lift flex h-full flex-col justify-between p-6">
                      <div>
                        <span className="flex h-9 w-9 items-center justify-center rounded-[8px] border border-[var(--landing-border-subtle)] bg-[var(--landing-surface-alt)] text-[var(--landing-accent)]">
                          <Icon
                            className="h-4 w-4"
                            strokeWidth={1.75}
                            aria-hidden="true"
                          />
                        </span>
                        <h3 className="landing-display mt-4 text-xl font-bold text-[var(--landing-fg)]">
                          {card.title}
                        </h3>
                        <p className="mt-2.5 text-sm leading-relaxed text-[var(--landing-fg-secondary)]">
                          {card.description}
                        </p>
                      </div>
                      <p className="mt-5 border-t border-[var(--landing-border-subtle)] pt-3 text-xs font-medium text-[var(--landing-fg-muted)]">
                        {card.fit}
                      </p>
                    </div>
                  </Reveal>
                </li>
              );
            })}
          </ul>
        </div>
      </section>

      {/* Section 10: Under the hood */}
      <section
        id="under-the-hood"
        data-tone="ivory"
        aria-labelledby="stack-heading"
        className="landing-divider scroll-mt-20 border-t py-20 sm:py-28"
      >
        <div className="landing-container">
          <div className="grid items-start gap-8 lg:grid-cols-12">
            <Reveal className="lg:col-span-5">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[var(--landing-accent)]">
                  Under the hood
                </p>
                <h2
                  id="stack-heading"
                  className="landing-display mt-3 text-3xl font-bold leading-tight text-[var(--landing-fg)] sm:text-4xl"
                >
                  Open architecture, built for real-time voice turns.
                </h2>
                <p className="mt-3 text-base leading-relaxed text-[var(--landing-fg-secondary)]">
                  A Next.js App Router client handles the 3D/2D table, browser
                  microphone capture, and audio playback, while a FastAPI
                  runtime owns room state, monotonic timers, WebSocket fan-out,
                  SQLite persistence, and background LLM/voice calls outside the
                  room lock.
                </p>

                <div className="mt-6 flex flex-wrap gap-3">
                  <a
                    href={SITE_LINKS.githubUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="landing-focus landing-btn-secondary text-sm"
                  >
                    <Code2
                      className="h-4 w-4"
                      strokeWidth={1.75}
                      aria-hidden="true"
                    />
                    <span>Inspect source on GitHub</span>
                    <ExternalLink
                      className="h-3.5 w-3.5"
                      strokeWidth={1.75}
                      aria-hidden="true"
                    />
                  </a>
                  <a
                    href={SITE_LINKS.liveDemoUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="landing-focus inline-flex min-h-[44px] items-center gap-1.5 rounded-md px-3 text-sm font-semibold text-[var(--landing-accent)] underline-offset-4 hover:underline"
                  >
                    <span>Open live deployment</span>
                    <ArrowRight
                      className="h-4 w-4"
                      strokeWidth={1.75}
                      aria-hidden="true"
                    />
                  </a>
                </div>
              </div>
            </Reveal>

            <Reveal delayMs={80} className="space-y-4 lg:col-span-7">
              {/* Simple honest 3-tier architecture strip */}
              <div className="landing-card p-5">
                <p className="text-xs font-semibold uppercase tracking-wider text-[var(--landing-fg-muted)]">
                  Request &amp; event flow
                </p>
                <div className="mt-4 grid gap-3 sm:grid-cols-3">
                  <div className="landing-card-alt p-3.5">
                    <div className="flex items-center gap-2 text-xs font-semibold text-[var(--landing-fg)]">
                      <Code2
                        className="h-4 w-4 text-[var(--landing-accent)]"
                        strokeWidth={1.75}
                        aria-hidden="true"
                      />
                      <span>Browser client</span>
                    </div>
                    <p className="mt-1.5 text-xs leading-relaxed text-[var(--landing-fg-muted)]">
                      Next.js UI, R3F 3D/2D table, MediaRecorder audio upload,
                      Web Audio AnalyserNode.
                    </p>
                  </div>
                  <div className="landing-card-alt p-3.5">
                    <div className="flex items-center gap-2 text-xs font-semibold text-[var(--landing-fg)]">
                      <Database
                        className="h-4 w-4 text-[var(--landing-accent)]"
                        strokeWidth={1.75}
                        aria-hidden="true"
                      />
                      <span>FastAPI runtime</span>
                    </div>
                    <p className="mt-1.5 text-xs leading-relaxed text-[var(--landing-fg-muted)]">
                      REST + WebSocket hub, room timers, queue state machine,
                      SQLite via SQLModel.
                    </p>
                  </div>
                  <div className="landing-card-alt p-3.5">
                    <div className="flex items-center gap-2 text-xs font-semibold text-[var(--landing-fg)]">
                      <Cpu
                        className="h-4 w-4 text-[var(--landing-accent)]"
                        strokeWidth={1.75}
                        aria-hidden="true"
                      />
                      <span>AI &amp; voice services</span>
                    </div>
                    <p className="mt-1.5 text-xs leading-relaxed text-[var(--landing-fg-muted)]">
                      Groq LLM turns &amp; scoring, Whisper STT, Orpheus WAV +
                      Edge TTS MP3 fallback.
                    </p>
                  </div>
                </div>
              </div>

              {/* Stack breakdown verified from package.json and requirements.txt */}
              <div className="grid gap-4 sm:grid-cols-3">
                {STACK_GROUPS.map((group) => (
                  <div key={group.label} className="landing-card p-5">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--landing-accent)]">
                      {group.label}
                    </h3>
                    <ul className="mt-3 space-y-2 text-xs leading-relaxed text-[var(--landing-fg-secondary)]">
                      {group.items.map((item) => (
                        <li key={item} className="flex items-start gap-2">
                          <span
                            aria-hidden="true"
                            className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--landing-border)]"
                          />
                          <span>{item}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            </Reveal>
          </div>
        </div>
      </section>
    </>
  );
}
