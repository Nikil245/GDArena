"use client";

import { useEffect, useRef, useState } from "react";
import { Pause, Play, Volume2, VolumeX } from "lucide-react";
import { Reveal } from "./Reveal";
import { AI_PERSONAS, AUDIO_SAMPLE } from "./data";

function formatAudioTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "0:00";
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${secs.toString().padStart(2, "0")}`;
}

function VoiceBars({ active = false }: { active?: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={`inline-flex h-4 items-end gap-[3px] ${
        active ? "landing-audio-playing" : ""
      }`}
    >
      <span className="landing-vbar landing-vbar-1 h-4 w-[3px] rounded-sm bg-[#93C5FD]" />
      <span className="landing-vbar landing-vbar-2 h-4 w-[3px] rounded-sm bg-[#93C5FD]" />
      <span className="landing-vbar landing-vbar-3 h-4 w-[3px] rounded-sm bg-[#93C5FD]" />
      <span className="landing-vbar landing-vbar-4 h-4 w-[3px] rounded-sm bg-[#93C5FD]" />
    </span>
  );
}

export function PersonasSection() {
  const audioRef = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState<number>(AUDIO_SAMPLE.durationSeconds);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;

    const onTimeUpdate = () => setCurrentTime(audio.currentTime);
    const onLoadedMetadata = () => {
      if (Number.isFinite(audio.duration) && audio.duration > 0) {
        setDuration(audio.duration);
      }
    };
    const onEnded = () => {
      setPlaying(false);
      setCurrentTime(0);
    };
    const onPause = () => setPlaying(false);
    const onPlay = () => setPlaying(true);

    audio.addEventListener("timeupdate", onTimeUpdate);
    audio.addEventListener("loadedmetadata", onLoadedMetadata);
    audio.addEventListener("ended", onEnded);
    audio.addEventListener("pause", onPause);
    audio.addEventListener("play", onPlay);
    return () => {
      audio.removeEventListener("timeupdate", onTimeUpdate);
      audio.removeEventListener("loadedmetadata", onLoadedMetadata);
      audio.removeEventListener("ended", onEnded);
      audio.removeEventListener("pause", onPause);
      audio.removeEventListener("play", onPlay);
    };
  }, []);

  const togglePlay = async () => {
    const audio = audioRef.current;
    if (!audio) return;
    if (audio.paused) {
      try {
        await audio.play();
      } catch {
        setPlaying(false);
      }
    } else {
      audio.pause();
    }
  };

  const toggleMute = () => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.muted = !audio.muted;
    setMuted(audio.muted);
  };

  const handleSeek = (event: React.ChangeEvent<HTMLInputElement>) => {
    const audio = audioRef.current;
    const next = Number(event.target.value);
    setCurrentTime(next);
    if (audio && Number.isFinite(next)) {
      audio.currentTime = next;
    }
  };

  return (
    <section
      id="personas"
      data-tone="navy"
      aria-labelledby="personas-heading"
      className="landing-navy-section scroll-mt-20 border-y border-[#283C63] py-20 sm:py-28"
    >
      <div className="landing-container">
        <div className="grid items-end gap-8 lg:grid-cols-12">
          <div className="lg:col-span-7">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#93C5FD]">
              AI participants
            </p>
            <h2
              id="personas-heading"
              className="landing-display mt-3 text-3xl font-bold leading-tight text-[#F6F4EF] sm:text-4xl"
            >
              Ten distinct personas that fill open seats.
            </h2>
            <p className="mt-3 max-w-2xl text-base leading-relaxed text-[#C2CEE2]">
              Defined in the backend persona pool, the five core voices join
              first, followed by five additional viewpoints for rooms up to ten
              seats. Each speaks in 40 to 60 conversational words and responds
              directly to previous speakers by name.
            </p>
          </div>

          {/* Hear an AI participant audio player (ai-voice-sample.mp3) */}
          <div className="landing-navy-card p-5 lg:col-span-5">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-[#93C5FD]">
                  Hear an AI participant
                </p>
                <p className="mt-0.5 text-sm font-semibold text-[#F6F4EF]">
                  {AUDIO_SAMPLE.speakerName} · {AUDIO_SAMPLE.personaLabel}
                </p>
              </div>
              <VoiceBars active={playing} />
            </div>

            <audio
              ref={audioRef}
              src={AUDIO_SAMPLE.src}
              preload="none"
              aria-label={`Sample AI voice recording by ${AUDIO_SAMPLE.speakerName}, ${AUDIO_SAMPLE.personaLabel}`}
            />

            <div className="mt-4 flex items-center gap-3">
              <button
                type="button"
                onClick={togglePlay}
                aria-label={
                  playing
                    ? `Pause ${AUDIO_SAMPLE.speakerName} voice sample`
                    : `Play ${AUDIO_SAMPLE.speakerName} voice sample`
                }
                className="landing-focus inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-[8px] border border-[#3B63D6] bg-[#1E40AF] text-white transition-colors duration-150 hover:bg-[#1E3A8A]"
              >
                {playing ? (
                  <Pause className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
                ) : (
                  <Play className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
                )}
              </button>

              <div className="min-w-0 flex-1">
                <label htmlFor="ai-voice-seek" className="sr-only">
                  Seek AI participant voice sample
                </label>
                <input
                  id="ai-voice-seek"
                  type="range"
                  min={0}
                  max={duration}
                  step={0.1}
                  value={Math.min(currentTime, duration)}
                  onChange={handleSeek}
                  className="landing-focus h-2 w-full cursor-pointer accent-[#93C5FD]"
                />
                <div className="mt-1 flex justify-between font-mono text-[11px] tabular-nums text-[#C2CEE2]">
                  <span>{formatAudioTime(currentTime)}</span>
                  <span>{formatAudioTime(duration)}</span>
                </div>
              </div>

              <button
                type="button"
                onClick={toggleMute}
                aria-label={muted ? "Unmute sample audio" : "Mute sample audio"}
                aria-pressed={muted}
                className="landing-focus inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-[8px] border border-[#2B416C] bg-[#0F1B33] text-[#F6F4EF] transition-colors duration-150 hover:border-[#93C5FD]"
              >
                {muted ? (
                  <VolumeX className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                ) : (
                  <Volume2 className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                )}
              </button>
            </div>

            <p className="mt-3.5 border-t border-[#22355A] pt-3 text-xs leading-relaxed text-[#C2CEE2]">
              &ldquo;{AUDIO_SAMPLE.transcript}&rdquo;
            </p>
          </div>
        </div>

        {/* 10 real persona cards */}
        <ul className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
          {AI_PERSONAS.map((persona, index) => (
            <li key={persona.key}>
              <Reveal delayMs={(index % 5) * 55} className="h-full">
                <div
                  tabIndex={0}
                  role="group"
                  aria-label={`${persona.name}, ${persona.label}`}
                  className="landing-persona-card landing-navy-card landing-lift landing-focus flex h-full flex-col justify-between p-4"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h3 className="landing-display text-lg font-bold text-[#F6F4EF]">
                          {persona.name}
                        </h3>
                        <p className="text-xs font-medium text-[#93C5FD]">
                          {persona.label}
                        </p>
                      </div>
                      <VoiceBars />
                    </div>
                    <p className="mt-3 text-xs leading-relaxed text-[#C2CEE2]">
                      {persona.description}
                    </p>
                  </div>

                  <div className="mt-4 border-t border-[#22355A] pt-2.5">
                    <span className="text-[11px] font-medium text-[#9BB0D4]">
                      {persona.tier}
                    </span>
                  </div>
                </div>
              </Reveal>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

