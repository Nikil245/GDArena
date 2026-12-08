"use client";

import { useState } from "react";
import { Check, ChevronDown, ChevronUp, Copy, RotateCcw } from "lucide-react";
import {
  DEFAULT_SEATING_CONFIG,
  type SeatingConfig,
} from "@/config/seating";

export interface SeatDebugPanelProps {
  config: SeatingConfig;
  currentTableRadius: number;
  showWireframes: boolean;
  onChange: (next: SeatingConfig) => void;
  onToggleWireframes: (show: boolean) => void;
  onReset: () => void;
}

interface SliderRowProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  unit: string;
  onChange: (val: number) => void;
}

function SliderRow({
  label,
  value,
  min,
  max,
  step,
  unit,
  onChange,
}: SliderRowProps) {
  return (
    <label className="block">
      <div className="mb-0.5 flex items-center justify-between text-[11px]">
        <span className="text-slate-300">{label}</span>
        <span className="font-mono font-semibold tabular-nums text-white">
          {value.toFixed(step >= 0.5 ? 1 : 3)}
          {unit}
        </span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="h-1.5 w-full cursor-pointer accent-[#1E40AF]"
      />
    </label>
  );
}

/**
 * Dev-only flat DOM seating calibration panel enabled exclusively via `?debug=seat`.
 */
export function SeatDebugPanel({
  config,
  currentTableRadius,
  showWireframes,
  onChange,
  onToggleWireframes,
  onReset,
}: SeatDebugPanelProps) {
  const [collapsed, setCollapsed] = useState(false);
  const [copied, setCopied] = useState(false);

  const updateField = <K extends keyof SeatingConfig>(
    key: K,
    val: SeatingConfig[K]
  ) => {
    onChange({ ...config, [key]: val });
  };

  const handleCopyJson = async () => {
    const payload = JSON.stringify(
      {
        ...config,
        tableRadiusOverride: config.tableRadiusOverride ?? currentTableRadius,
      },
      null,
      2
    );
    try {
      await navigator.clipboard.writeText(payload);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Fallback for non-secure dev contexts
      console.log("[GDArena Seating Config JSON]\n" + payload);
    }
  };

  return (
    <aside
      aria-label="Seating debug controls"
      className="pointer-events-auto absolute right-3 top-14 z-40 w-[264px] rounded-[6px] border border-slate-700 bg-[#0F172A] text-slate-100"
    >
      <div className="flex items-center justify-between border-b border-slate-700 px-2.5 py-1.5">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-200">
          Seat Debug (?debug=seat)
        </span>
        <button
          type="button"
          onClick={() => setCollapsed((v) => !v)}
          aria-expanded={!collapsed}
          className="inline-flex h-6 w-6 items-center justify-center rounded border border-slate-700 bg-slate-900 text-slate-300 hover:border-slate-500 hover:text-white"
        >
          {collapsed ? (
            <ChevronDown className="h-3.5 w-3.5" />
          ) : (
            <ChevronUp className="h-3.5 w-3.5" />
          )}
        </button>
      </div>

      {!collapsed && (
        <div className="max-h-[70vh] space-y-2.5 overflow-y-auto p-2.5">
          <SliderRow
            label="seatHeight"
            value={config.seatHeight}
            min={0.4}
            max={0.52}
            step={0.005}
            unit="m"
            onChange={(v) => updateField("seatHeight", v)}
          />
          <SliderRow
            label="pelvisForwardOffset"
            value={config.pelvisForwardOffset}
            min={-0.15}
            max={0.15}
            step={0.005}
            unit="m"
            onChange={(v) => updateField("pelvisForwardOffset", v)}
          />
          <SliderRow
            label="pelvisHeightOffset"
            value={config.pelvisHeightOffset}
            min={-0.1}
            max={0.1}
            step={0.005}
            unit="m"
            onChange={(v) => updateField("pelvisHeightOffset", v)}
          />
          <SliderRow
            label="thighAngle"
            value={config.thighAngle}
            min={-15}
            max={15}
            step={0.5}
            unit="°"
            onChange={(v) => updateField("thighAngle", v)}
          />
          <SliderRow
            label="shinAngle"
            value={config.shinAngle}
            min={-15}
            max={20}
            step={0.5}
            unit="°"
            onChange={(v) => updateField("shinAngle", v)}
          />
          <SliderRow
            label="spineLean"
            value={config.spineLean}
            min={-5}
            max={15}
            step={0.5}
            unit="°"
            onChange={(v) => updateField("spineLean", v)}
          />
          <SliderRow
            label="tableHeight"
            value={config.tableHeight}
            min={0.68}
            max={0.82}
            step={0.005}
            unit="m"
            onChange={(v) => updateField("tableHeight", v)}
          />
          <SliderRow
            label="tableRadius"
            value={config.tableRadiusOverride ?? currentTableRadius}
            min={1.0}
            max={2.8}
            step={0.02}
            unit="m"
            onChange={(v) => updateField("tableRadiusOverride", v)}
          />
          <SliderRow
            label="characterScale"
            value={config.characterScale}
            min={0.85}
            max={1.15}
            step={0.01}
            unit="x"
            onChange={(v) => updateField("characterScale", v)}
          />

          <label className="flex cursor-pointer items-center justify-between border-t border-slate-800 pt-2 text-[11px] text-slate-200">
            <span>Wireframes (seat / hips / feet)</span>
            <input
              type="checkbox"
              checked={showWireframes}
              onChange={(e) => onToggleWireframes(e.target.checked)}
              className="h-3.5 w-3.5 accent-[#1E40AF]"
            />
          </label>

          <div className="flex items-center gap-1.5 pt-1">
            <button
              type="button"
              onClick={() => void handleCopyJson()}
              className="inline-flex h-7 flex-1 items-center justify-center gap-1 rounded-[4px] border border-[#3B82F6] bg-[#1E40AF] px-2 text-[11px] font-semibold text-white hover:bg-[#1D4ED8]"
            >
              {copied ? (
                <Check className="h-3 w-3" />
              ) : (
                <Copy className="h-3 w-3" />
              )}
              <span>{copied ? "Copied JSON" : "Copy config as JSON"}</span>
            </button>
            <button
              type="button"
              onClick={onReset}
              title={`Reset to defaults (seat=${DEFAULT_SEATING_CONFIG.seatHeight}m)`}
              className="inline-flex h-7 items-center justify-center gap-1 rounded-[4px] border border-slate-700 bg-slate-900 px-2 text-[11px] font-medium text-slate-200 hover:border-slate-500 hover:text-white"
            >
              <RotateCcw className="h-3 w-3" />
              <span>Reset</span>
            </button>
          </div>
        </div>
      )}
    </aside>
  );
}

