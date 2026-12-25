"use client";

import { useId } from "react";
import { Badge, type BadgeTone } from "./badge";

export type KpiCardProps = {
  label: string;
  value: string | number;
  sublabel?: string;
  trendLabel?: string;
  trendTone?: BadgeTone;
  sparkline?: number[];
  className?: string;
};

/**
 * Clean KPI trend card adapted from the hermesui "KPI Board" layout pattern,
 * themed with MBG's green sage design tokens (#15803D, #112219, #DCE8DF).
 */
export function KpiCard({
  label,
  value,
  sublabel,
  trendLabel,
  trendTone = "success",
  sparkline,
  className = "",
}: KpiCardProps) {
  const gradId = useId();

  let linePath = "";
  let areaPath = "";
  if (sparkline && sparkline.length >= 2) {
    const w = 140;
    const h = 38;
    const pad = 3;
    const min = Math.min(...sparkline);
    const max = Math.max(...sparkline);
    const span = Math.max(1e-6, max - min);
    const pts = sparkline.map((v, i) => {
      const x = (i / (sparkline.length - 1)) * w;
      const y = h - pad - ((v - min) / span) * (h - pad * 2);
      return [Number(x.toFixed(1)), Number(y.toFixed(1))] as const;
    });
    linePath = pts.map(([x, y], i) => `${i === 0 ? "M" : "L"}${x},${y}`).join(" ");
    areaPath = `${linePath} L${w},${h} L0,${h} Z`;
  }

  return (
    <div
      className={`rounded-2xl bg-white border border-[#DCE8DF]/90 shadow-[0_1px_2px_rgba(17,34,25,0.04),0_8px_24px_-16px_rgba(17,34,25,0.10)] p-5 flex flex-col justify-between gap-3 transition-[border-color,box-shadow] duration-200 hover:border-[#BDD3C3] hover:shadow-[0_2px_6px_rgba(17,34,25,0.05),0_14px_30px_-18px_rgba(21,128,61,0.16)] ${className}`}
    >
      <div className="flex items-start justify-between gap-2">
        <p className="text-xs font-medium text-[#5C6B60] leading-snug">{label}</p>
        {trendLabel && (
          <Badge tone={trendTone} size="sm" dot>
            {trendLabel}
          </Badge>
        )}
      </div>

      <div className="flex items-end justify-between gap-3">
        <div className="min-w-0">
          <p className="text-2xl sm:text-[26px] font-semibold tracking-[-0.02em] text-[#112219] tabular-nums leading-tight">
            {value}
          </p>
          {sublabel && (
            <p className="text-[11px] text-[#5C6B60] mt-1 leading-snug truncate">
              {sublabel}
            </p>
          )}
        </div>

        {linePath && (
          <svg
            viewBox="0 0 140 38"
            className="w-24 h-9 shrink-0 overflow-visible"
            aria-hidden="true"
          >
            <defs>
              <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#15803D" stopOpacity="0.22" />
                <stop offset="100%" stopColor="#15803D" stopOpacity="0" />
              </linearGradient>
            </defs>
            <path d={areaPath} fill={`url(#${gradId})`} />
            <path
              d={linePath}
              fill="none"
              stroke="#15803D"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        )}
      </div>
    </div>
  );
}
