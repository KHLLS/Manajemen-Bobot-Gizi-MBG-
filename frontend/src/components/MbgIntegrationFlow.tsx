"use client";

import { useEffect, useRef, useState } from "react";
import {
  Database,
  Globe,
  Package,
  Search,
  type LucideIcon,
} from "lucide-react";
import { ICONS } from "./MbgStackDiagram";
import { MbgLogo } from "./MbgLogo";

type IntegrationItem = {
  id: string;
  label: string;
  subtitle: string;
  iconSrc?: string;
  Icon?: LucideIcon;
  accent?: string;
};

const INTEGRATIONS: IntegrationItem[] = [
  {
    id: "calendar",
    label: "Google Calendar",
    subtitle: "Pengingat Jadwal Makan",
    iconSrc: ICONS.calendar,
  },
  {
    id: "openwa",
    label: "WhatsApp (OpenWA)",
    subtitle: "Catat & Tanya via Chat",
    iconSrc: ICONS.whatsapp,
  },
  {
    id: "telegram",
    label: "Telegram Bot",
    subtitle: "Log Foto & Ringkasan Harian",
    iconSrc: ICONS.telegram,
  },
  {
    id: "tkpi",
    label: "Dataset TKPI",
    subtitle: "1.146 Pangan Kemenkes RI",
    Icon: Database,
    accent: "#15803D",
  },
  {
    id: "usda",
    label: "USDA FoodData",
    subtitle: "Referensi Nutrisi Global",
    Icon: Globe,
    accent: "#0F766E",
  },
  {
    id: "tavily",
    label: "Tavily Search",
    subtitle: "Pencarian Gizi Real-Time",
    Icon: Search,
    accent: "#166534",
  },
  {
    id: "off",
    label: "Open Food Facts",
    subtitle: "Data Produk & Kemasan",
    Icon: Package,
    accent: "#15803D",
  },
  {
    id: "supabase",
    label: "Supabase",
    subtitle: "Memori & Riwayat Terisolasi",
    iconSrc: ICONS.supabase,
  },
];

// 4-phase choreography matching affectUI Integration Flow:
// "step" -> pills rotate smoothly along the dashed arc (0.9s)
// "charge-out" -> active pill illuminates with a luminous halo (0.55s)
// "beam" -> light beam sweeps from active pill into the Analisis Gizi MBG hub (1.05s)
// "charge-in" -> hub lights up with receiving aura as beam arrives (0.55s)
type FlowPhase = "step" | "charge-out" | "beam" | "charge-in";

const TOTAL = INTEGRATIONS.length;
const ANGLE_STEP_DEG = 26;
const ARC_RADIUS = 290;

export function MbgIntegrationFlow() {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const [isVisible, setIsVisible] = useState(false);
  const [stepCount, setStepCount] = useState(1);
  const [phase, setPhase] = useState<FlowPhase>("beam");

  useEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    const io = new IntersectionObserver(
      (entries) => {
        setIsVisible(entries[0]?.isIntersecting ?? false);
      },
      { rootMargin: "120px 0px" }
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    if (!isVisible) return;
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (mq.matches) {
      setPhase("beam");
      return;
    }

    let timer: number;
    if (phase === "step") {
      timer = window.setTimeout(() => setPhase("charge-out"), 900);
    } else if (phase === "charge-out") {
      timer = window.setTimeout(() => setPhase("beam"), 550);
    } else if (phase === "beam") {
      timer = window.setTimeout(() => setPhase("charge-in"), 1050);
    } else {
      timer = window.setTimeout(() => {
        setStepCount((s) => s + 1);
        setPhase("step");
      }, 650);
    }
    return () => window.clearTimeout(timer);
  }, [phase, isVisible]);

  const activeIdx = ((stepCount % TOTAL) + TOTAL) % TOTAL;
  const activeItem = INTEGRATIONS[activeIdx];
  const isChargingOut = phase === "charge-out" || phase === "beam";
  const isSweeping = phase === "beam";
  const isChargingIn = phase === "charge-in";

  return (
    <div
      ref={rootRef}
      className={`mbg-if-root relative w-full overflow-hidden rounded-[28px] border border-[#CBE0D2] shadow-[0_22px_54px_-24px_rgba(21,128,61,0.18)] ${
        isVisible ? "" : "mbg-if-paused"
      }`}
      style={{
        background:
          "linear-gradient(122deg, #6EB88D 0%, #8FD1A9 34%, #C2E7CF 64%, #EEF6F0 86%, #FFFFFF 100%)",
      }}
      role="region"
      aria-label="Alur integrasi Analisis Gizi MBG ke Google Calendar, WhatsApp OpenWA, Telegram, TKPI, USDA, Tavily, Open Food Facts, dan Supabase"
    >
      <style href="mbg-integration-flow" precedence="default">{`
        @keyframes mbgIfDrift {
          0%, 100% { transform: rotate(var(--rot)) translate3d(0, 0, 0); }
          25% { transform: rotate(calc(var(--rot) + 12deg)) translate3d(48px, -36px, 0); }
          50% { transform: rotate(var(--rot)) translate3d(72px, 18px, 0); }
          75% { transform: rotate(calc(var(--rot) - 10deg)) translate3d(-24px, 34px, 0); }
        }
        @keyframes mbgIfBreathe {
          0%, 100% { opacity: var(--o-lo); }
          50% { opacity: var(--o-hi); }
        }
        @keyframes mbgIfSweepCore {
          0% { transform: translateX(120px); opacity: 0; }
          18% { opacity: 1; }
          74% { opacity: 1; }
          100% { transform: translateX(-160px); opacity: 0; }
        }
        @keyframes mbgIfSweepGlow {
          0% { transform: translateX(120px); opacity: 0; filter: blur(4px); }
          20% { opacity: 0.95; filter: blur(9px); }
          72% { opacity: 0.95; filter: blur(9px); }
          100% { transform: translateX(-160px); opacity: 0; filter: blur(4px); }
        }
        @keyframes mbgIfDashFlow {
          from { stroke-dashoffset: 0; }
          to { stroke-dashoffset: -24; }
        }
        .mbg-if-blob {
          position: absolute;
          border-radius: 9999px;
          pointer-events: none;
          will-change: transform, opacity;
          animation:
            mbgIfDrift var(--dur) ease-in-out var(--delay) infinite,
            mbgIfBreathe calc(var(--dur) * 0.72) ease-in-out var(--delay) infinite;
        }
        .mbg-if-orbit-dash {
          animation: mbgIfDashFlow 2.6s linear infinite;
        }
        .mbg-if-beam-core {
          animation: mbgIfSweepCore 1.05s cubic-bezier(0.35, 0, 0.2, 1) both;
        }
        .mbg-if-beam-glow {
          animation: mbgIfSweepGlow 1.05s cubic-bezier(0.35, 0, 0.2, 1) both;
        }
        .mbg-if-pill {
          transition:
            transform 900ms cubic-bezier(0.22, 1, 0.36, 1),
            opacity 900ms cubic-bezier(0.22, 1, 0.36, 1),
            background-color 550ms ease,
            border-color 550ms ease,
            box-shadow 450ms ease;
        }
        .mbg-if-pill:hover {
          box-shadow:
            0 0 0 1px rgba(21, 128, 61, 0.24),
            0 0 28px 6px rgba(255, 255, 255, 0.92),
            0 14px 36px -8px rgba(21, 128, 61, 0.28) !important;
        }
        .mbg-if-hub {
          transition: box-shadow 480ms ease, border-color 480ms ease, transform 380ms ease;
        }
        .mbg-if-hub:hover {
          box-shadow:
            0 0 0 1px rgba(21, 128, 61, 0.22),
            0 0 34px 8px rgba(255, 255, 255, 0.95),
            0 18px 42px -12px rgba(21, 128, 61, 0.28) !important;
        }
        .mbg-if-paused .mbg-if-blob,
        .mbg-if-paused .mbg-if-orbit-dash,
        .mbg-if-paused .mbg-if-beam-core,
        .mbg-if-paused .mbg-if-beam-glow {
          animation-play-state: paused !important;
        }
        @media (prefers-reduced-motion: reduce) {
          .mbg-if-blob,
          .mbg-if-orbit-dash,
          .mbg-if-beam-core,
          .mbg-if-beam-glow {
            animation: none !important;
          }
          .mbg-if-pill {
            transition: none !important;
          }
        }
      `}</style>

      {/* Drifting breathing pastel sage-mint & soft white highlight blobs (matching hermesui airiness) */}
      <div
        aria-hidden="true"
        className="mbg-if-blob -left-[12%] -top-[28%] w-[64%] h-[150%]"
        style={
          {
            "--rot": "-18deg",
            "--dur": "16s",
            "--delay": "-3s",
            "--o-lo": "0.78",
            "--o-hi": "0.96",
            background:
              "radial-gradient(closest-side, rgba(94,179,130,0.78) 0%, rgba(134,207,167,0.52) 48%, rgba(216,239,226,0) 100%)",
          } as React.CSSProperties
        }
      />
      <div
        aria-hidden="true"
        className="mbg-if-blob left-[18%] top-[-6%] w-[58%] h-[126%]"
        style={
          {
            "--rot": "14deg",
            "--dur": "19s",
            "--delay": "-7s",
            "--o-lo": "0.62",
            "--o-hi": "0.88",
            background:
              "radial-gradient(closest-side, rgba(167,220,192,0.82) 0%, rgba(209,240,222,0.48) 54%, rgba(238,246,240,0) 100%)",
          } as React.CSSProperties
        }
      />
      <div
        aria-hidden="true"
        className="mbg-if-blob right-[-8%] -top-[14%] w-[54%] h-[122%]"
        style={
          {
            "--rot": "-12deg",
            "--dur": "15s",
            "--delay": "-2s",
            "--o-lo": "0.65",
            "--o-hi": "0.92",
            background:
              "radial-gradient(closest-side, rgba(255,255,255,0.82) 0%, rgba(238,246,240,0.52) 55%, rgba(238,246,240,0) 100%)",
          } as React.CSSProperties
        }
      />
      <div
        aria-hidden="true"
        className="mbg-if-blob left-[6%] bottom-[-24%] w-[46%] h-[90%]"
        style={
          {
            "--rot": "8deg",
            "--dur": "17s",
            "--delay": "-5s",
            "--o-lo": "0.52",
            "--o-hi": "0.78",
            background:
              "radial-gradient(closest-side, rgba(110,184,141,0.55) 0%, rgba(187,230,204,0) 100%)",
          } as React.CSSProperties
        }
      />

      {/* Airy white bottom fade matching hermesui Integration Flow */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 bottom-0 h-28 bg-gradient-to-t from-white via-white/78 to-transparent z-20"
      />

      {/* Main Choreography Stage */}
      <div className="relative z-10 min-h-[370px] sm:min-h-[420px] grid grid-cols-1 md:grid-cols-12 items-center px-5 sm:px-10 py-10 gap-6 md:gap-0">
        {/* Left: Core Hub Pill ("Analisis Gizi MBG") */}
        <div className="md:col-span-5 relative flex justify-center md:justify-end md:pr-6">
          {/* Receiving halo glow on hub when beam arrives */}
          <div
            aria-hidden="true"
            className={`pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 w-56 h-24 rounded-full blur-2xl transition-opacity duration-500 ${
              isChargingIn ? "opacity-100" : "opacity-0"
            }`}
            style={{
              background:
                "radial-gradient(closest-side, rgba(255,255,255,0.95) 0%, rgba(134,239,172,0.55) 55%, rgba(21,128,61,0) 100%)",
            }}
          />

          <div
            className={`mbg-if-hub relative inline-flex items-center gap-3.5 rounded-full backdrop-blur-md pl-6 pr-2.5 py-2.5 border max-w-full ${
              isChargingIn
                ? "bg-white border-white shadow-[0_0_32px_6px_rgba(255,255,255,0.95),0_14px_34px_-10px_rgba(21,128,61,0.28)] scale-[1.015]"
                : "bg-white/82 border-white/90 shadow-[0_12px_30px_-12px_rgba(17,34,25,0.16)]"
            }`}
          >
            {/* Directional right-edge charge gradient inside hub */}
            <div
              aria-hidden="true"
              className={`pointer-events-none absolute inset-0 rounded-full transition-opacity duration-500 ${
                isChargingIn ? "opacity-100" : "opacity-0"
              }`}
              style={{
                background:
                  "linear-gradient(270deg, rgba(255,255,255,0.8) 0%, rgba(255,255,255,0) 70%)",
              }}
            />
            <div className="relative z-10 text-right min-w-0">
              <p className="text-sm sm:text-[15px] font-semibold text-[#112219] leading-tight truncate">
                Analisis Gizi MBG
              </p>
              <p className="text-[11px] sm:text-xs text-[#5C6B60] mt-0.5 truncate max-w-[190px] sm:max-w-[215px]">
                {activeItem.subtitle}
              </p>
            </div>
            <span className="relative z-10 w-11 h-11 rounded-full bg-white border border-[#DCE8DF] flex items-center justify-center shrink-0 shadow-[0_4px_14px_rgba(17,34,25,0.08)]">
              <MbgLogo size={24} />
            </span>
          </div>
        </div>

        {/* Center Horizontal Sweeping Light Beam Connector (Desktop, starts right of hub icon) */}
        <div
          aria-hidden="true"
          className="hidden md:block pointer-events-none absolute left-[41.5%] right-[44.5%] top-1/2 -translate-y-1/2 h-10 overflow-hidden z-[5]"
        >
          {/* Subtle resting guide line */}
          <div className="absolute inset-x-0 top-1/2 -translate-y-1/2 h-[1.5px] bg-gradient-to-l from-white/70 via-white/35 to-white/10" />
          {/* Luminous sweeping beam */}
          {isSweeping && (
            <>
              <div
                className="mbg-if-beam-glow absolute top-1/2 -translate-y-1/2 left-1/2 w-28 h-5 rounded-full"
                style={{
                  background:
                    "linear-gradient(90deg, rgba(255,255,255,0) 0%, rgba(134,239,172,0.85) 50%, rgba(255,255,255,0.95) 85%, rgba(255,255,255,0) 100%)",
                }}
              />
              <div
                className="mbg-if-beam-core absolute top-1/2 -translate-y-1/2 left-1/2 w-24 h-[2.5px] rounded-full"
                style={{
                  background:
                    "linear-gradient(90deg, rgba(255,255,255,0) 0%, rgba(255,255,255,0.95) 60%, #FFFFFF 90%, rgba(255,255,255,0) 100%)",
                }}
              />
            </>
          )}
        </div>

        {/* Right: True Circular Rotating Dashed Arc + Orbiting Integration Pills */}
        <div className="md:col-span-7 relative h-[310px] sm:h-[340px] flex items-center justify-center md:justify-start">
          {/* Dashed circular orbit arc matched to pill radius */}
          <svg
            viewBox="0 0 360 360"
            className="pointer-events-none absolute left-1/2 md:left-[72px] -translate-x-1/2 md:translate-x-0 top-1/2 -translate-y-1/2 h-[420px] w-[420px] overflow-visible"
            aria-hidden="true"
          >
            <circle
              cx="320"
              cy="180"
              r={ARC_RADIUS}
              fill="none"
              stroke="rgba(255, 255, 255, 0.72)"
              strokeWidth="1.6"
              strokeDasharray="6 6"
              className="mbg-if-orbit-dash"
            />
          </svg>

          {/* Orbit anchor centered at left of the circular arc */}
          <div className="relative w-full h-full flex items-center justify-center md:justify-start md:pl-14">
            {/* Stable key={item.id} so pills smoothly ROTATE along the arc (never unmount/teleport!) */}
            {INTEGRATIONS.map((item, idx) => {
              // Shortest signed circular distance in [-TOTAL/2, +TOTAL/2]
              let delta = idx - activeIdx;
              if (delta > TOTAL / 2) delta -= TOTAL;
              if (delta < -TOTAL / 2) delta += TOTAL;

              const absDelta = Math.abs(delta);
              const isCenter = delta === 0;
              const isVisible = absDelta <= 2.2;

              // True polar arc coordinates around circle center at (+ARC_RADIUS, 0)
              const rad = (delta * ANGLE_STEP_DEG * Math.PI) / 180;
              const arcX = ARC_RADIUS * (1 - Math.cos(rad));
              const arcY = ARC_RADIUS * Math.sin(rad);

              const scale = isCenter ? 1 : absDelta === 1 ? 0.93 : 0.86;
              const opacity = !isVisible ? 0 : isCenter ? 1 : absDelta === 1 ? 0.84 : 0.42;

              const IconComp = item.Icon;

              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    const diff = delta;
                    if (diff !== 0) {
                      setStepCount((s) => s + diff);
                      setPhase("step");
                    } else {
                      setPhase("charge-out");
                    }
                  }}
                  aria-pressed={isCenter}
                  style={{
                    transform: `translate3d(${arcX.toFixed(1)}px, ${arcY.toFixed(1)}px, 0) scale(${scale})`,
                    opacity,
                    zIndex: 12 - Math.round(absDelta * 2),
                    pointerEvents: isVisible ? "auto" : "none",
                  }}
                  className={`mbg-if-pill absolute left-1/2 md:left-14 -translate-x-1/2 md:translate-x-0 inline-flex items-center gap-3 rounded-full pl-2.5 pr-6 py-2.5 border text-left whitespace-nowrap cursor-pointer ${
                    isCenter
                      ? isChargingOut
                        ? "bg-white border-white shadow-[0_0_32px_8px_rgba(255,255,255,0.92),0_14px_34px_-10px_rgba(21,128,61,0.28)]"
                        : "bg-white border-white/95 shadow-[0_14px_32px_-12px_rgba(17,34,25,0.18),0_0_0_1px_rgba(21,128,61,0.10)]"
                      : "bg-white/46 border-white/65 backdrop-blur-md shadow-[inset_0_0_0_1px_rgba(255,255,255,0.45)]"
                  }`}
                >
                  {/* Directional charge-out glow inside center pill */}
                  {isCenter && (
                    <span
                      aria-hidden="true"
                      className={`pointer-events-none absolute inset-0 rounded-full transition-opacity duration-500 ${
                        isChargingOut ? "opacity-100" : "opacity-0"
                      }`}
                      style={{
                        background:
                          "linear-gradient(90deg, rgba(134,239,172,0.32) 0%, rgba(255,255,255,0) 65%)",
                      }}
                    />
                  )}

                  <span
                    className={`relative z-10 w-10 h-10 rounded-full flex items-center justify-center shrink-0 transition-colors duration-500 ${
                      isCenter
                        ? "bg-[#F4FAF6] border border-[#DCE8DF]"
                        : "bg-white/30 border border-white/40"
                    }`}
                  >
                    {item.iconSrc ? (
                      <img
                        src={item.iconSrc}
                        alt={item.label}
                        className={`w-5 h-5 object-contain transition-all duration-500 ${
                          isCenter ? "opacity-100 grayscale-0" : "opacity-65 grayscale"
                        }`}
                      />
                    ) : IconComp ? (
                      <IconComp
                        size={18}
                        className="transition-colors duration-500"
                        style={{ color: isCenter ? item.accent ?? "#15803D" : "#3E6B50" }}
                        aria-hidden="true"
                      />
                    ) : null}
                  </span>
                  <div className="relative z-10 min-w-0">
                    <p
                      className={`text-xs sm:text-sm font-semibold leading-tight transition-colors duration-500 ${
                        isCenter ? "text-[#112219]" : "text-[#294B38]"
                      }`}
                    >
                      {item.label}
                    </p>
                    <p
                      className={`text-[11px] mt-0.5 leading-tight transition-colors duration-500 ${
                        isCenter ? "text-[#5C6B60]" : "text-[#4D735D]"
                      }`}
                    >
                      {item.subtitle}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
