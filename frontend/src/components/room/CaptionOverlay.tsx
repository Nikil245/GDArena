"use client";

import { SubtitleBar, type SubtitleBarProps } from "./SubtitleBar";

export type CaptionOverlayProps = SubtitleBarProps;

/**
 * Floating speaker caption overlay positioned directly above the bottom action bar.
 * Delegates live subtitle synchronization to SubtitleBar so mobile (compact 1–2 line)
 * and desktop share a single source of truth.
 */
export function CaptionOverlay(props: CaptionOverlayProps) {
  return <SubtitleBar {...props} />;
}

