"use client";

import { useId, useMemo, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { SegmentedControl } from "@/components/ui/segmented-control";

export type WeightActualPoint = {
  label: string;
  weight: number;
  ma: number;
};

export type WeightForecastPoint = {
  label: string;
  weight: number;
};

export type WeightForecastChartProps = {
  title?: string;
  actualPts: WeightActualPoint[];
  forecastPts: WeightForecastPoint[];
  targetWeightKg: number;
  currentWeightKg: number;
  weeklyRateKg: number;
  rangeDays: 7 | 30 | 90;
  onRangeChange: (days: 7 | 30 | 90) => void;
  className?: string;
};

type PlotPoint = {
  idx: number;
  label: string;
  kind: "actual" | "forecast";
  value: number;
  ma?: number;
  low?: number;
  high?: number;
  outerLow?: number;
  outerHigh?: number;
  isNow?: boolean;
};

/**
 * Clean weight trend & 12-week confidence-fan forecast chart adapted from
 * the hermesUI "Token Forecast" layout pattern, themed in MBG green sage.
 */
export function WeightForecastChart({
  title = "Proyeksi Berat Badan 12 Minggu",
  actualPts,
  forecastPts,
  targetWeightKg,
  currentWeightKg,
  weeklyRateKg,
  rangeDays,
  onRangeChange,
  className = "",
}: WeightForecastChartProps) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const stripeId = `wf-stripe-${uid}`;
  const fanOuterId = `wf-fan-outer-${uid}`;
  const fanInnerId = `wf-fan-inner-${uid}`;
  const [activeIdx, setActiveIdx] = useState<number | null>(null);

  const {
    allPts,
    nowIdx,
    W,
    H,
    padL,
    padR,
    padT,
    padB,
    minW,
    maxW,
    xOf,
    yOf,
    lastForecast,
    forecastDelta,
  } = useMemo(() => {
    const safeActual: WeightActualPoint[] =
      actualPts.length > 0
        ? actualPts
        : [{ label: "Sekarang", weight: currentWeightKg, ma: currentWeightKg }];

    const combined: PlotPoint[] = [];
    safeActual.forEach((p, i) => {
      combined.push({
        idx: i,
        label: p.label,
        kind: "actual",
        value: p.weight,
        ma: p.ma,
        isNow: i === safeActual.length - 1,
      });
    });

    const nIdx = safeActual.length - 1;
    const futureOnly = forecastPts.slice(1);
    const baseSpread = Math.max(0.25, Math.abs(weeklyRateKg) * 0.65);
    futureOnly.forEach((fp, k) => {
      const step = k + 1;
      const spread = baseSpread * Math.sqrt(step);
      combined.push({
        idx: nIdx + step,
        label: fp.label,
        kind: "forecast",
        value: fp.weight,
        low: fp.weight - spread,
        high: fp.weight + spread,
        outerLow: fp.weight - spread * 2,
        outerHigh: fp.weight + spread * 2,
      });
    });

    const vals: number[] = [targetWeightKg];
    combined.forEach((p) => {
      vals.push(p.value);
      if (p.outerLow !== undefined) vals.push(p.outerLow);
      if (p.outerHigh !== undefined) vals.push(p.outerHigh);
    });
    const rawMin = Math.min(...vals);
    const rawMax = Math.max(...vals);
    const pad = Math.max(0.8, (rawMax - rawMin) * 0.14);
    const mn = Math.floor((rawMin - pad) * 2) / 2;
    const mx = Math.ceil((rawMax + pad) * 2) / 2;

    const width = 680;
    const height = 285;
    const pL = 46;
    const pR = 20;
    const pT = 22;
    const pB = 34;
    const total = Math.max(2, combined.length);
    const xFn = (i: number) => pL + (i / (total - 1)) * (width - pL - pR);
    const yFn = (v: number) => pT + ((mx - v) / Math.max(1, mx - mn)) * (height - pT - pB);

    const lastF = combined[combined.length - 1];
    return {
      allPts: combined,
      nowIdx: nIdx,
      W: width,
      H: height,
      padL: pL,
      padR: pR,
      padT: pT,
      padB: pB,
      minW: mn,
      maxW: mx,
      xOf: xFn,
      yOf: yFn,
      lastForecast: lastF?.value ?? currentWeightKg,
      forecastDelta: (lastF?.value ?? currentWeightKg) - currentWeightKg,
    };
  }, [actualPts, forecastPts, targetWeightKg, currentWeightKg, weeklyRateKg]);

  const actualSlice = allPts.slice(0, nowIdx + 1);
  const forecastSlice = allPts.slice(nowIdx);
  const plotBottomY = H - padB;

  const actualLinePath = actualSlice
    .map((p, i) => `${i === 0 ? "M" : "L"}${xOf(p.idx)},${yOf(p.value)}`)
    .join(" ");

  const actualAreaPath =
    actualSlice.length > 0
      ? `${actualLinePath} L${xOf(actualSlice[actualSlice.length - 1].idx)},${plotBottomY} L${xOf(actualSlice[0].idx)},${plotBottomY} Z`
      : "";

  const forecastLinePath = forecastSlice
    .map((p, i) => `${i === 0 ? "M" : "L"}${xOf(p.idx)},${yOf(p.value)}`)
    .join(" ");

  const buildFanPath = (lowKey: "low" | "outerLow", highKey: "high" | "outerHigh") => {
    if (forecastSlice.length < 2) return "";
    const topPts = forecastSlice.map((p, i) => {
      const val = i === 0 ? p.value : p[highKey] ?? p.value;
      return `${i === 0 ? "M" : "L"}${xOf(p.idx)},${yOf(val)}`;
    });
    const botPts = [...forecastSlice].reverse().map((p) => {
      const val = p.idx === nowIdx ? p.value : p[lowKey] ?? p.value;
      return `L${xOf(p.idx)},${yOf(val)}`;
    });
    return `${topPts.join(" ")} ${botPts.join(" ")} Z`;
  };

  const innerFanPath = buildFanPath("low", "high");
  const outerFanPath = buildFanPath("outerLow", "outerHigh");

  const activePt = activeIdx !== null ? allPts[activeIdx] ?? null : null;

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (allPts.length === 0) return;
    if (e.key === "ArrowRight") {
      e.preventDefault();
      setActiveIdx((prev) => (prev === null ? nowIdx : Math.min(allPts.length - 1, prev + 1)));
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      setActiveIdx((prev) => (prev === null ? nowIdx : Math.max(0, prev - 1)));
    } else if (e.key === "Home") {
      e.preventDefault();
      setActiveIdx(0);
    } else if (e.key === "End") {
      e.preventDefault();
      setActiveIdx(allPts.length - 1);
    } else if (e.key === "Escape") {
      setActiveIdx(null);
    }
  };

  const deltaLabel = `${forecastDelta > 0 ? "+" : ""}${forecastDelta.toFixed(1)} kg`;

  return (
    <div
      className={`rounded-[24px] bg-white border border-[#DCE8DF] shadow-[0_2px_6px_rgba(17,34,25,0.03),0_16px_40px_-24px_rgba(17,34,25,0.12)] p-5 sm:p-6 space-y-5 ${className}`}
    >
      {/* Head: Title + Period Switch */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-editorial text-2xl text-[#112219] leading-tight">
            {title}
          </h2>
          <p className="text-xs text-[#5C6B60] mt-0.5">
            Tren aktual, garis rata-rata, dan rentang proyeksi Likely &amp; Possible.
          </p>
        </div>

        <SegmentedControl
          kind="radio"
          variant="tray"
          size="sm"
          value={String(rangeDays)}
          onChange={(v) => onRangeChange(Number(v) as 7 | 30 | 90)}
          options={[
            { value: "7", label: "7 Hari" },
            { value: "30", label: "30 Hari" },
            { value: "90", label: "90 Hari" },
          ]}
        />
      </div>

      {/* Top 3 Token-Forecast Summary Numbers */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="rounded-xl bg-[#F7FBF8] border border-[#E4EEE7] px-4 py-3">
          <p className="text-[11px] font-medium text-[#5C6B60]">Berat Terkini</p>
          <p className="text-2xl font-semibold tracking-[-0.02em] text-[#112219] tabular-nums mt-0.5">
            {currentWeightKg.toFixed(1)} kg
          </p>
        </div>

        <div className="rounded-xl bg-[#F7FBF8] border border-[#E4EEE7] px-4 py-3">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[11px] font-medium text-[#5C6B60]">Proyeksi 12 Minggu</p>
            <Badge
              tone={forecastDelta <= 0 ? "success" : "warning"}
              size="sm"
            >
              {deltaLabel}
            </Badge>
          </div>
          <p className="text-2xl font-semibold tracking-[-0.02em] text-[#112219] tabular-nums mt-0.5">
            {lastForecast.toFixed(1)} kg
          </p>
        </div>

        <div className="rounded-xl bg-[#F7FBF8] border border-[#E4EEE7] px-4 py-3">
          <p className="text-[11px] font-medium text-[#5C6B60]">Laju Perubahan</p>
          <p className="text-2xl font-semibold tracking-[-0.02em] text-[#15803D] tabular-nums mt-0.5">
            {weeklyRateKg > 0 ? "+" : ""}
            {weeklyRateKg.toFixed(2)} kg/mg
          </p>
        </div>
      </div>

      {/* Legend */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px] text-[#5C6B60]">
        <span className="inline-flex items-center gap-1.5">
          <span className="w-3 h-[2px] rounded-full bg-[#112219] inline-block" />
          Aktual
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-3 h-[2px] rounded-full bg-[#15803D] inline-block" />
          Proyeksi
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-3 h-2.5 rounded-sm bg-[#15803D]/25 inline-block" />
          Likely
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-3 h-2.5 rounded-sm bg-[#15803D]/12 inline-block" />
          Possible
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-3 border-t border-dashed border-[#15803D] inline-block" />
          Target {targetWeightKg.toFixed(1)} kg
        </span>
      </div>

      {/* Interactive SVG Plot */}
      <div
        tabIndex={0}
        role="group"
        aria-label="Grafik interaktif proyeksi berat badan. Gunakan panah kiri dan kanan untuk membaca titik."
        onKeyDown={handleKeyDown}
        onMouseLeave={() => setActiveIdx(null)}
        className="relative w-full overflow-x-auto rounded-2xl bg-[#FBFDFB] border border-[#E6EFE8] p-2 sm:p-3 focus:outline-none focus:ring-2 focus:ring-[#15803D]/30"
      >
        <div className="relative min-w-[460px]">
          <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto select-none">
            <defs>
              <pattern
                id={stripeId}
                width="6"
                height="6"
                patternUnits="userSpaceOnUse"
                patternTransform="rotate(45)"
              >
                <line x1="0" y1="0" x2="0" y2="6" stroke="rgba(21,128,61,0.14)" strokeWidth="2" />
              </pattern>
              <linearGradient id={fanOuterId} x1="0" y1="0" x2="1" y2="0">
                <stop offset="0%" stopColor="#15803D" stopOpacity="0.14" />
                <stop offset="100%" stopColor="#16A34A" stopOpacity="0.06" />
              </linearGradient>
              <linearGradient id={fanInnerId} x1="0" y1="0" x2="1" y2="0">
                <stop offset="0%" stopColor="#15803D" stopOpacity="0.28" />
                <stop offset="100%" stopColor="#16A34A" stopOpacity="0.15" />
              </linearGradient>
            </defs>

            {/* Horizontal Grid Lines */}
            {[0, 1, 2, 3, 4].map((g) => {
              const val = minW + ((maxW - minW) * g) / 4;
              const y = yOf(val);
              return (
                <g key={g}>
                  <line
                    x1={padL}
                    y1={y}
                    x2={W - padR}
                    y2={y}
                    stroke="#E5EEE7"
                    strokeWidth={1}
                  />
                  <text
                    x={padL - 8}
                    y={y + 4}
                    textAnchor="end"
                    fill="#6B7A70"
                    fontSize={11}
                  >
                    {val.toFixed(0)}
                  </text>
                </g>
              );
            })}

            {/* Striped area under actual line */}
            {actualAreaPath && <path d={actualAreaPath} fill={`url(#${stripeId})`} />}

            {/* Confidence fan bands (Token Forecast style: Possible outer + Likely inner) */}
            {outerFanPath && <path d={outerFanPath} fill={`url(#${fanOuterId})`} />}
            {innerFanPath && <path d={innerFanPath} fill={`url(#${fanInnerId})`} />}

            {/* Target weight dashed reference line */}
            <line
              x1={padL}
              y1={yOf(targetWeightKg)}
              x2={W - padR}
              y2={yOf(targetWeightKg)}
              stroke="#15803D"
              strokeWidth={1.2}
              strokeDasharray="4 4"
              opacity={0.65}
            />
            <text
              x={W - padR}
              y={Math.max(14, yOf(targetWeightKg) - 5)}
              textAnchor="end"
              fill="#15803D"
              fontSize={10.5}
              fontWeight={600}
            >
              Target {targetWeightKg.toFixed(1)} kg
            </text>

            {/* Vertical "Sekarang" divider */}
            <line
              x1={xOf(nowIdx)}
              y1={padT}
              x2={xOf(nowIdx)}
              y2={plotBottomY}
              stroke="#15803D"
              strokeWidth={1}
              strokeDasharray="3 3"
              opacity={0.35}
            />
            <text
              x={xOf(nowIdx)}
              y={padT - 7}
              textAnchor="middle"
              fill="#15803D"
              fontSize={10}
              fontWeight={600}
            >
              Sekarang
            </text>

            {/* Actual curve */}
            <path
              d={actualLinePath}
              fill="none"
              stroke="#112219"
              strokeWidth={2.4}
              strokeLinecap="round"
              strokeLinejoin="round"
            />

            {/* Forecast curve */}
            <path
              d={forecastLinePath}
              fill="none"
              stroke="#15803D"
              strokeWidth={2.4}
              strokeDasharray="5 4"
              strokeLinecap="round"
              strokeLinejoin="round"
            />

            {/* Hover vertical guide */}
            {activePt && (
              <line
                x1={xOf(activePt.idx)}
                y1={padT}
                x2={xOf(activePt.idx)}
                y2={plotBottomY}
                stroke={activePt.kind === "actual" ? "#112219" : "#15803D"}
                strokeWidth={1}
                strokeDasharray="2 2"
                opacity={0.4}
              />
            )}

            {/* Data Points + Pulsing Now Marker + Hit Targets */}
            {allPts.map((p) => {
              const cx = xOf(p.idx);
              const cy = yOf(p.value);
              const isAct = activeIdx === p.idx;
              const isNow = Boolean(p.isNow);

              return (
                <g key={`${p.kind}-${p.idx}`}>
                  {isNow && (
                    <circle
                      cx={cx}
                      cy={cy}
                      r={9}
                      fill="#15803D"
                      opacity={0.22}
                      className="animate-ping origin-center"
                      style={{ transformBox: "fill-box" }}
                    />
                  )}
                  <circle
                    cx={cx}
                    cy={cy}
                    r={isAct ? 5.5 : isNow ? 5 : 3.5}
                    fill={p.kind === "actual" ? "#112219" : "#FFFFFF"}
                    stroke={p.kind === "actual" ? "#FFFFFF" : "#15803D"}
                    strokeWidth={2}
                  />
                  {/* Larger invisible hover/tap target */}
                  <rect
                    x={cx - 18}
                    y={padT}
                    width={36}
                    height={plotBottomY - padT}
                    fill="transparent"
                    className="cursor-pointer"
                    onMouseEnter={() => setActiveIdx(p.idx)}
                    onClick={() => setActiveIdx(p.idx)}
                  />
                </g>
              );
            })}

            {/* X-axis labels */}
            {allPts.map((p, i) => {
              const showTick =
                i === 0 || i === nowIdx || i === allPts.length - 1 || p.kind === "forecast";
              if (!showTick) return null;
              return (
                <text
                  key={`tick-${p.idx}`}
                  x={xOf(p.idx)}
                  y={H - 10}
                  textAnchor={i === 0 ? "start" : i === allPts.length - 1 ? "end" : "middle"}
                  fill="#6B7A70"
                  fontSize={10.5}
                >
                  {p.label}
                </text>
              );
            })}
          </svg>

          {/* Floating Tooltip (smartly flips below dot on upper half so it never clips) */}
          {activePt && (() => {
            const yRatio = yOf(activePt.value) / H;
            const showBelow = yRatio < 0.52;
            const clampedLeft = Math.min(82, Math.max(18, (xOf(activePt.idx) / W) * 100));
            return (
              <div
                role="status"
                aria-live="polite"
                style={{
                  left: `${clampedLeft}%`,
                  top: `${yRatio * 100}%`,
                }}
                className={`pointer-events-none absolute -translate-x-1/2 z-30 min-w-[172px] rounded-xl bg-white border border-[#DCE8DF] shadow-[0_12px_28px_-10px_rgba(17,34,25,0.22)] px-3 py-2.5 text-[11px] space-y-1 ${
                  showBelow ? "translate-y-4" : "-translate-y-[calc(100%+12px)]"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-[#112219]">{activePt.label}</span>
                  <Badge tone={activePt.kind === "actual" ? "neutral" : "success"} size="sm">
                    {activePt.kind === "actual" ? "Aktual" : "Forecast"}
                  </Badge>
                </div>
                <p className="text-sm font-semibold text-[#112219] tabular-nums">
                  {activePt.value.toFixed(1)} kg
                </p>
                {activePt.kind === "actual" && activePt.ma !== undefined && (
                  <p className="text-[#5C6B60] tabular-nums">
                    Avg 7 hari: {activePt.ma.toFixed(1)} kg
                  </p>
                )}
                {activePt.kind === "forecast" &&
                  activePt.low !== undefined &&
                  activePt.high !== undefined &&
                  activePt.outerLow !== undefined &&
                  activePt.outerHigh !== undefined && (
                    <div className="pt-1 border-t border-[#E6EFE8] space-y-0.5 text-[#5C6B60] tabular-nums">
                      <p>
                        Likely: {activePt.low.toFixed(1)} - {activePt.high.toFixed(1)} kg
                      </p>
                      <p>
                        Possible: {activePt.outerLow.toFixed(1)} - {activePt.outerHigh.toFixed(1)} kg
                      </p>
                    </div>
                  )}
              </div>
            );
          })()}
        </div>
      </div>
    </div>
  );
}
