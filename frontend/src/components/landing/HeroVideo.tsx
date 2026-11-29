"use client";

import { useEffect, useRef, useState } from "react";
import { Pause, Play } from "lucide-react";

/**
 * Lazy-mounted muted looping video overlay for the hero BrowserFrame.
 * - Priority 01-room-3d.webp stays as the immediate LCP visual underneath.
 * - Respects prefers-reduced-motion (never autoplays or downloads video when reduced).
 * - Provides a subtle accessible Pause/Play toggle for WCAG 2.2.2 compliance.
 */
export function HeroVideo() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [shouldMount, setShouldMount] = useState(false);
  const [ready, setReady] = useState(false);
  const [paused, setPaused] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(true);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");

    const syncPreference = () => {
      const reduced = mq.matches;
      setReducedMotion(reduced);
      if (reduced && videoRef.current && !videoRef.current.paused) {
        videoRef.current.pause();
        setPaused(true);
      }
    };

    syncPreference();
    mq.addEventListener("change", syncPreference);

    let cancelDeferred: (() => void) | undefined;
    if (!mq.matches) {
      // Defer video mount slightly so the hero priority image completes LCP first
      if ("requestIdleCallback" in window) {
        const id = window.requestIdleCallback(() => setShouldMount(true), {
          timeout: 1200,
        });
        cancelDeferred = () => window.cancelIdleCallback(id);
      } else {
        const id = setTimeout(() => setShouldMount(true), 450);
        cancelDeferred = () => clearTimeout(id);
      }
    }

    return () => {
      mq.removeEventListener("change", syncPreference);
      cancelDeferred?.();
    };
  }, []);

  const togglePlayback = async () => {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) {
      try {
        await video.play();
        setPaused(false);
      } catch {
        setPaused(true);
      }
    } else {
      video.pause();
      setPaused(true);
    }
  };

  if (reducedMotion || !shouldMount) {
    return null;
  }

  return (
    <>
      <video
        ref={videoRef}
        autoPlay
        muted
        loop
        playsInline
        preload="metadata"
        poster="/landing/screens/01-room-3d.webp"
        onCanPlay={() => setReady(true)}
        aria-label="Live loop of a GDArena 3D discussion room with active speaking turns, raised hands, live transcript, and leaderboard."
        className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-500 motion-reduce:hidden ${
          ready ? "opacity-100" : "opacity-0"
        }`}
      >
        <source src="/landing/video/hero-loop.mp4" type="video/mp4" />
        <source src="/landing/video/hero-loop.webm" type="video/webm" />
      </video>

      {ready && (
        <button
          type="button"
          onClick={togglePlayback}
          aria-label={paused ? "Play room preview video" : "Pause room preview video"}
          aria-pressed={paused}
          className="landing-focus absolute bottom-3 right-3 z-10 inline-flex h-8 items-center gap-1.5 rounded-[6px] border border-[#CBD5E1] bg-white px-2.5 text-xs font-medium text-[#12161C] transition-colors duration-150 hover:border-[#1E40AF] hover:text-[#1E40AF]"
        >
          {paused ? (
            <>
              <Play className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
              <span>Play preview</span>
            </>
          ) : (
            <>
              <Pause className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
              <span>Pause</span>
            </>
          )}
        </button>
      )}
    </>
  );
}

