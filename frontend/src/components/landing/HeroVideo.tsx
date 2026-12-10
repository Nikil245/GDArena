"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Pause, Play } from "lucide-react";
import { landingSrc } from "@/lib/landingAssets";

/**
 * Muted looping hero preview video layered cleanly over the hero poster image.
 * - Tries VP9 WebM first, then H.264 MP4, with cache-busted manifest URLs.
 * - Autoplays muted when allowed; shows the poster + a visible Play button if
 *   autoplay is blocked, playback errors, or prefers-reduced-motion is enabled.
 * - Never leaves a blank or frozen frame and lets users pause/play at any time.
 */
export function HeroVideo() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const userPausedRef = useRef(false);

  const [mounted, setMounted] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [userRequestedPlay, setUserRequestedPlay] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [hasFrame, setHasFrame] = useState(false);
  const [hasError, setHasError] = useState(false);

  const posterSrc = landingSrc("/landing/video/hero-poster.jpg");
  const webmSrc = landingSrc("/landing/video/hero-loop.webm");
  const mp4Src = landingSrc("/landing/video/hero-loop.mp4");

  const attemptPlay = useCallback(async (fromUserGesture: boolean) => {
    const video = videoRef.current;
    if (!video) return;

    video.muted = true;
    video.defaultMuted = true;

    if (fromUserGesture && video.error) {
      setHasError(false);
      video.load();
    }

    try {
      await video.play();
      setIsPlaying(true);
      setHasFrame(true);
      setHasError(false);
    } catch {
      // Autoplay blocked (NotAllowedError) or media not ready: keep poster + Play button visible
      setIsPlaying(false);
    }
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");

    const syncPreference = () => {
      const reduced = mq.matches;
      setReducedMotion(reduced);
      if (reduced && videoRef.current && !videoRef.current.paused) {
        videoRef.current.pause();
        setIsPlaying(false);
      }
    };

    syncPreference();
    setMounted(true);
    mq.addEventListener("change", syncPreference);

    return () => {
      mq.removeEventListener("change", syncPreference);
    };
  }, []);

  // Attempt muted autoplay automatically when motion is allowed and user hasn't paused
  useEffect(() => {
    if (!mounted || reducedMotion || userPausedRef.current) return;
    void attemptPlay(false);
  }, [mounted, reducedMotion, attemptPlay]);

  const handleTogglePlayback = async () => {
    const video = videoRef.current;
    if (!video) return;

    if (video.paused || !isPlaying || hasError) {
      userPausedRef.current = false;
      setUserRequestedPlay(true);
      if (video.readyState === 0 || hasError) {
        setHasError(false);
        video.load();
      }
      await attemptPlay(true);
    } else {
      userPausedRef.current = true;
      video.pause();
      setIsPlaying(false);
    }
  };

  const handleCanPlay = () => {
    setHasError(false);
    const video = videoRef.current;
    if (!video) return;
    if (!video.paused) {
      setHasFrame(true);
      setIsPlaying(true);
      return;
    }
    if ((!reducedMotion || userRequestedPlay) && !userPausedRef.current) {
      void attemptPlay(false);
    }
  };

  const handleMediaError = () => {
    setHasError(true);
    setIsPlaying(false);
    setHasFrame(false);
  };

  const showVideoFrame = hasFrame && !hasError;

  return (
    <>
      <video
        ref={videoRef}
        muted
        autoPlay={!reducedMotion}
        loop
        playsInline
        preload={reducedMotion && !userRequestedPlay ? "none" : "metadata"}
        poster={posterSrc}
        onLoadedData={handleCanPlay}
        onCanPlay={handleCanPlay}
        onPlaying={() => {
          setHasFrame(true);
          setIsPlaying(true);
          setHasError(false);
        }}
        onPlay={() => {
          setIsPlaying(true);
        }}
        onPause={() => {
          setIsPlaying(false);
        }}
        onError={handleMediaError}
        aria-label="Live loop of a GDArena 3D discussion room with active speaking turns, raised hands, live transcript, and leaderboard."
        className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-300 ${
          showVideoFrame ? "opacity-100" : "pointer-events-none opacity-0"
        }`}
      >
        <source src={webmSrc} type="video/webm" />
        <source src={mp4Src} type="video/mp4" onError={handleMediaError} />
      </video>

      {mounted && (
        <button
          type="button"
          onClick={handleTogglePlayback}
          aria-label={
            isPlaying
              ? "Pause room preview video"
              : "Play room preview video"
          }
          aria-pressed={!isPlaying}
          className={`landing-focus absolute bottom-3 right-3 z-20 inline-flex h-8 items-center gap-1.5 rounded-[6px] border px-2.5 text-xs font-medium transition-colors duration-150 ${
            isPlaying
              ? "border-[#CBD5E1] bg-white text-[#12161C] hover:border-[#1E40AF] hover:text-[#1E40AF]"
              : "border-[#1E40AF] bg-[#1E40AF] text-white hover:bg-[#1D4ED8]"
          }`}
        >
          {isPlaying ? (
            <>
              <Pause className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
              <span>Pause</span>
            </>
          ) : (
            <>
              <Play className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
              <span>Play preview</span>
            </>
          )}
        </button>
      )}
    </>
  );
}
