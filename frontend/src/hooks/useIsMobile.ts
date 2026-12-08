"use client";

import { useEffect, useState } from "react";

export interface MobileViewportState {
  /** True on screens < 768px OR short mobile landscape viewports (<= 500px tall & <= 960px wide). */
  isMobile: boolean;
  /** True on portrait mobile (< 768px wide and taller than wide). */
  isPortraitMobile: boolean;
  /** True on landscape mobile (short viewport <= 500px tall, wider than tall, <= 960px wide). */
  isLandscapeMobile: boolean;
  /** True when viewport height is very short (< 520px). */
  isShortViewport: boolean;
}

const DEFAULT_STATE: MobileViewportState = {
  isMobile: false,
  isPortraitMobile: false,
  isLandscapeMobile: false,
  isShortViewport: false,
};

export function computeMobileViewport(
  width: number,
  height: number
): MobileViewportState {
  const isNarrow = width < 768;
  const isLandscapeMobile =
    height <= 500 && width > height && width <= 960;
  const isMobile = isNarrow || isLandscapeMobile;
  const isPortraitMobile = isNarrow && height > width;
  const isShortViewport = height < 520;
  return {
    isMobile,
    isPortraitMobile,
    isLandscapeMobile,
    isShortViewport,
  };
}

/**
 * Single responsive viewport hook used by the immersive room to switch between
 * the full-bleed mobile overlay (< 768px or mobile landscape) and the desktop HUD (>= 768px).
 */
export function useIsMobile(): MobileViewportState {
  const [viewport, setViewport] = useState<MobileViewportState>(DEFAULT_STATE);

  useEffect(() => {
    const sync = () => {
      setViewport(computeMobileViewport(window.innerWidth, window.innerHeight));
    };

    const mobileMq = window.matchMedia("(max-width: 767px)");
    const landscapeMq = window.matchMedia(
      "(max-height: 500px) and (max-width: 960px)"
    );

    sync();

    mobileMq.addEventListener?.("change", sync);
    landscapeMq.addEventListener?.("change", sync);
    window.addEventListener("resize", sync);
    window.addEventListener("orientationchange", sync);

    return () => {
      mobileMq.removeEventListener?.("change", sync);
      landscapeMq.removeEventListener?.("change", sync);
      window.removeEventListener("resize", sync);
      window.removeEventListener("orientationchange", sync);
    };
  }, []);

  return viewport;
}

