import type { ReactNode } from "react";

interface BrowserFrameProps {
  title?: string;
  children: ReactNode;
  className?: string;
  darkChrome?: boolean;
}

/**
 * Minimal flat CSS-built browser window frame (thin border, small radius, no gradients/shadows).
 * Does not imitate any browser vendor's branding.
 */
export function BrowserFrame({
  title = "gdarena",
  children,
  className = "",
  darkChrome = false,
}: BrowserFrameProps) {
  return (
    <div
      className={`overflow-hidden rounded-[10px] border ${
        darkChrome
          ? "border-[#2B416C] bg-[#162544]"
          : "border-[var(--landing-border)] bg-[var(--landing-surface)]"
      } ${className}`}
    >
      <div
        aria-hidden="true"
        className={`flex items-center justify-between gap-3 border-b px-3.5 py-2 ${
          darkChrome
            ? "border-[#22355A] bg-[#12203B]"
            : "border-[var(--landing-border-subtle)] bg-[var(--landing-surface-alt)]"
        }`}
      >
        <div className="flex items-center gap-1.5">
          <span
            className={`h-2 w-2 rounded-full ${
              darkChrome ? "bg-[#3E588C]" : "bg-[#C7C1B5]"
            }`}
          />
          <span
            className={`h-2 w-2 rounded-full ${
              darkChrome ? "bg-[#3E588C]" : "bg-[#C7C1B5]"
            }`}
          />
          <span
            className={`h-2 w-2 rounded-full ${
              darkChrome ? "bg-[#3E588C]" : "bg-[#C7C1B5]"
            }`}
          />
        </div>
        <span
          className={`truncate font-mono text-[11px] tracking-wide ${
            darkChrome ? "text-[#9BB0D4]" : "text-[var(--landing-fg-muted)]"
          }`}
        >
          {title}
        </span>
        <span className="w-9 shrink-0" />
      </div>
      <div className="relative bg-white">{children}</div>
    </div>
  );
}

interface PhoneFrameProps {
  label: string;
  children: ReactNode;
  className?: string;
}

/**
 * Minimal flat CSS-built phone frame (thin border, modest radius, neutral earpiece bar).
 * Does not imitate any hardware manufacturer's notch or branding.
 */
export function PhoneFrame({
  label,
  children,
  className = "",
}: PhoneFrameProps) {
  return (
    <figure className={`flex flex-col items-center ${className}`}>
      <div className="w-full max-w-[236px] rounded-[22px] border border-[var(--landing-border)] bg-[var(--landing-surface)] p-2">
        <div
          aria-hidden="true"
          className="mb-2 flex items-center justify-center py-0.5"
        >
          <span className="h-1 w-10 rounded-full bg-[var(--landing-border)]" />
        </div>
        <div className="overflow-hidden rounded-[14px] border border-[var(--landing-border-subtle)] bg-white">
          {children}
        </div>
      </div>
      <figcaption className="mt-3 text-center text-xs font-medium text-[var(--landing-fg-muted)]">
        {label}
      </figcaption>
    </figure>
  );
}

