"use client";

import { useEffect, useState } from "react";
import {
  Database,
  Globe,
  Leaf,
  Package,
  Search,
  type LucideIcon,
} from "lucide-react";
import { ICONS } from "./MbgStackDiagram";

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

// Signed slot offset around the active center item (-2, -1, 0, +1, +2)
const VISIBLE_SLOTS = [-2, -1, 0, 1, 2] as const;

export function MbgIntegrationFlow() {
  const [activeIdx, setActiveIdx] = useState(1);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    if (paused) return;
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (mq.matches) return;

    const timer = window.setInterval(() => {
      setActiveIdx((prev) => (prev + 1) % INTEGRATIONS.length);
    }, 2600);
    return () => window.clearInterval(timer);
  }, [paused]);

  const total = INTEGRATIONS.length;
  const activeItem = INTEGRATIONS[activeIdx];

  return (
    <div
      className="relative w-full overflow-hidden rounded-[28px] border border-[#DCE8DF] bg-[#FFFFFF] shadow-[0_18px_48px_-24px_rgba(17,34,25,0.16)]"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
    >
      {/* MBG Green Sage radial wash adopting Integration Flow layout without foreign orange colors */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            "radial-gradient(62% 88% at 14% 48%, rgba(21,128,61,0.34) 0%, rgba(16,185,129,0.20) 34%, rgba(187,247,208,0.26) 62%, rgba(244,250,246,0.0) 100%)",
        }}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 bottom-0 h-28 bg-gradient-to-t from-white via-white/75 to-transparent z-20"
      />

      {/* Layout Grid: Left core hub pill + Right curved dashed orbit rail */}
      <div className="relative z-10 grid grid-cols-1 md:grid-cols-12 items-center min-h-[340px] sm:min-h-[380px] px-5 sm:px-10 py-10 gap-8 md:gap-4">
        {/* Left: Core MBG Data Hub Pill */}
        <div className="md:col-span-5 flex justify-center md:justify-end md:pr-6">
          <div className="inline-flex items-center gap-3.5 rounded-full bg-white/82 backdrop-blur-md border border-white/95 shadow-[0_10px_30px_-10px_rgba(17,34,25,0.16)] pl-6 pr-2.5 py-2.5 max-w-full">
            <div className="text-right min-w-0">
              <p className="text-sm sm:text-[15px] font-semibold text-[#112219] leading-tight truncate">
                Analisis Gizi MBG
              </p>
              <p className="text-[11px] sm:text-xs text-[#5C6B60] mt-0.5 truncate max-w-[190px] sm:max-w-[215px]">
                {activeItem.subtitle}
              </p>
            </div>
            <span className="w-11 h-11 rounded-full bg-[#15803D] text-white flex items-center justify-center shrink-0 shadow-[0_4px_12px_rgba(21,128,61,0.32)]">
              <Leaf size={20} strokeWidth={2.2} aria-hidden="true" />
            </span>
          </div>
        </div>

        {/* Right: Curved Dashed Arc + Vertical Cycling Integration Pills */}
        <div className="md:col-span-7 relative h-[290px] sm:h-[320px] flex items-center justify-center md:justify-start md:pl-8">
          {/* Dashed Arc SVG */}
          <svg
            viewBox="0 0 180 340"
            className="pointer-events-none absolute left-1/2 md:left-16 -translate-x-1/2 md:translate-x-0 top-1/2 -translate-y-1/2 h-[340px] w-[180px]"
            aria-hidden="true"
          >
            <path
              d="M 110 -10 Q 12 170 110 350"
              fill="none"
              stroke="rgba(21, 128, 61, 0.32)"
              strokeWidth="1.6"
              strokeDasharray="6 6"
            />
          </svg>

          <div className="relative w-full h-full flex items-center justify-center md:justify-start">
            {VISIBLE_SLOTS.map((slot) => {
              const idx = (activeIdx + slot + total) % total;
              const item = INTEGRATIONS[idx];
              const isCenter = slot === 0;
              const absSlot = Math.abs(slot);

              // Curve X offset follows the dashed quadratic arc visually
              const translateY = slot * 78;
              const translateX = absSlot === 0 ? 0 : absSlot === 1 ? 26 : 64;
              const scale = isCenter ? 1 : absSlot === 1 ? 0.94 : 0.88;
              const opacity = isCenter ? 1 : absSlot === 1 ? 0.56 : 0.22;

              const IconComp = item.Icon;

              return (
                <button
                  key={`${item.id}-${slot}`}
                  type="button"
                  onClick={() => setActiveIdx(idx)}
                  aria-pressed={isCenter}
                  style={{
                    transform: `translate3d(${translateX}px, ${translateY}px, 0) scale(${scale})`,
                    opacity,
                    zIndex: 10 - absSlot,
                  }}
                  className={`absolute left-1/2 md:left-10 -translate-x-1/2 md:translate-x-0 inline-flex items-center gap-3 rounded-full pl-2.5 pr-6 py-2.5 border transition-all duration-500 ease-out text-left whitespace-nowrap cursor-pointer ${
                    isCenter
                      ? "bg-white border-white shadow-[0_14px_34px_-10px_rgba(21,128,61,0.22),0_0_0_1px_rgba(21,128,61,0.12)]"
                      : "bg-white/75 border-white/70 backdrop-blur-sm hover:opacity-85"
                  }`}
                >
                  <span className="w-10 h-10 rounded-full bg-[#F4FAF6] border border-[#DCE8DF] flex items-center justify-center shrink-0">
                    {item.iconSrc ? (
                      <img
                        src={item.iconSrc}
                        alt={item.label}
                        className="w-5 h-5 object-contain"
                      />
                    ) : IconComp ? (
                      <IconComp
                        size={18}
                        style={{ color: item.accent ?? "#15803D" }}
                        aria-hidden="true"
                      />
                    ) : null}
                  </span>
                  <div className="min-w-0">
                    <p
                      className={`text-xs sm:text-sm font-semibold leading-tight ${
                        isCenter ? "text-[#112219]" : "text-[#47554B]"
                      }`}
                    >
                      {item.label}
                    </p>
                    <p className="text-[11px] text-[#5C6B60] mt-0.5 leading-tight">
                      {item.subtitle}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Subtle indicator dots to jump directly */}
      <div className="relative z-30 flex items-center justify-center gap-1.5 pb-5">
        {INTEGRATIONS.map((item, i) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setActiveIdx(i)}
            aria-label={`Lihat integrasi ${item.label}`}
            className={`h-1.5 rounded-full transition-all duration-300 ${
              i === activeIdx
                ? "w-5 bg-[#15803D]"
                : "w-1.5 bg-[#15803D]/25 hover:bg-[#15803D]/50"
            }`}
          />
        ))}
      </div>
    </div>
  );
}
