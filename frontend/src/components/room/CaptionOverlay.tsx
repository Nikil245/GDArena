"use client";

import { SubtitleBar, type SubtitleBarProps } from "./SubtitleBar";

export type CaptionOverlayProps = SubtitleBarProps;

/**
 * Floating speaker caption overlay positioned directly above the bottom action bar.
 * Delegates to SubtitleBar + useSyncedCaption so mobile (compact 1-2 line) and
 * desktop share a single chunked subtitle synchronization implementation.
 */
export function CaptionOverlay(props: CaptionOverlayProps) {
  return <SubtitleBar {...props} />;
}

