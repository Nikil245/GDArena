interface BrandMarkProps {
  className?: string;
  decorative?: boolean;
  /** Render crisp tile border when seated on the deep navy background. */
  onDark?: boolean;
}

/**
 * Original geometric GDArena mark: top-down round table with 6 evenly spaced seats.
 * Matches landing-assets/brand/logo-mark.svg verbatim (flat colours, no gradients).
 */
export function BrandMark({
  className = "h-8 w-8",
  decorative = true,
  onDark = false,
}: BrandMarkProps) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 64 64"
      className={className}
      aria-hidden={decorative ? true : undefined}
      role={decorative ? undefined : "img"}
      aria-label={decorative ? undefined : "GDArena logo"}
    >
      {onDark ? (
        <rect
          x="1"
          y="1"
          width="62"
          height="62"
          rx="13"
          fill="#1E40AF"
          stroke="#3B63D6"
          strokeWidth="2"
        />
      ) : (
        <rect x="0" y="0" width="64" height="64" rx="14" fill="#1E40AF" />
      )}
      <circle cx="32" cy="32" r="11" fill="#F6F4EF" />
      <circle cx="32" cy="10.5" r="4.2" fill="#F6F4EF" />
      <circle cx="50.62" cy="21.25" r="4.2" fill="#F6F4EF" />
      <circle cx="50.62" cy="42.75" r="4.2" fill="#F6F4EF" />
      <circle cx="32" cy="53.5" r="4.2" fill="#F6F4EF" />
      <circle cx="13.38" cy="42.75" r="4.2" fill="#F6F4EF" />
      <circle cx="13.38" cy="21.25" r="4.2" fill="#F6F4EF" />
    </svg>
  );
}

