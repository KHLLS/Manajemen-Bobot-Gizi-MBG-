"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import {
  ArrowDown,
  ArrowRight,
  CalendarClock,
  Camera,
  Droplets,
  Globe,
  MessageSquareText,
  RotateCcw,
  ShieldCheck,
} from "lucide-react";
import { ICONS } from "./MbgStackDiagram";

type Hotspot = {
  id: string;
  /** Percentage inside the 16:9 image frame */
  xPct: number;
  yPct: number;
  /** Camera offset, zoom & 3D POV angle when this ingredient is clicked */
  focusDx: number;
  focusDy: number;
  focusScale: number;
  povRotateX: number;
  povRotateY: number;
  povRotateZ: number;
  povLabel: string;
  /** Clickable food region overlaid directly on the bowl image */
  hitZone: { left: string; top: string; width: string; height: string };
  spotlightRadius: string;
  title: string;
  portion: string;
  metric: string;
  detail: string;
  note: string;
  macros: { label: string; value: string }[];
};

const BOWL_HOTSPOTS: Hotspot[] = [
  {
    id: "ayam",
    xPct: 41.5,
    yPct: 37.5,
    focusDx: 6,
    focusDy: 42,
    focusScale: 1.5,
    povRotateX: 12,
    povRotateY: -18,
    povRotateZ: -3,
    povLabel: "POV Samping Kiri",
    hitZone: { left: "34%", top: "23%", width: "16%", height: "30%" },
    spotlightRadius: "15%",
    title: "Dada Ayam Panggang",
    portion: "100 g matang · TKPI & USDA",
    metric: "165 kkal · 31 g protein",
    detail: "Per 100 g · Referensi TKPI & USDA",
    note: "Protein padat rendah lemak jenuh untuk menjaga massa otot saat defisit kalori.",
    macros: [
      { label: "Energi", value: "165 kkal" },
      { label: "Protein", value: "31.0 g" },
      { label: "Lemak", value: "3.6 g" },
      { label: "Karbo", value: "0.0 g" },
      { label: "Gula", value: "0.0 g" },
      { label: "Natrium", value: "74 mg" },
    ],
  },
  {
    id: "alpukat",
    xPct: 59.5,
    yPct: 36,
    focusDx: -5,
    focusDy: 46,
    focusScale: 1.52,
    povRotateX: 20,
    povRotateY: 16,
    povRotateZ: 4,
    povLabel: "POV Atas Kanan",
    hitZone: { left: "49%", top: "18%", width: "21%", height: "28%" },
    spotlightRadius: "14%",
    title: "Alpukat & Edamame",
    portion: "60 g alpukat + 40 g edamame",
    metric: "145 kkal · Lemak sehat",
    detail: "Lemak baik & serat tinggi · TKPI",
    note: "Lemak tak jenuh tunggal dan serat tinggi membantu kenyang lebih lama tanpa lonjakan gula.",
    macros: [
      { label: "Energi", value: "145 kkal" },
      { label: "Protein", value: "5.8 g" },
      { label: "Lemak", value: "10.8 g" },
      { label: "Karbo", value: "8.6 g" },
      { label: "Serat", value: "6.1 g" },
      { label: "Natrium", value: "12 mg" },
    ],
  },
  {
    id: "telur",
    xPct: 53.5,
    yPct: 50,
    focusDx: -1,
    focusDy: -8,
    focusScale: 1.52,
    povRotateX: -12,
    povRotateY: 8,
    povRotateZ: -1.5,
    povLabel: "POV Depan Dekat",
    hitZone: { left: "37%", top: "42%", width: "26%", height: "26%" },
    spotlightRadius: "14%",
    title: "Telur Rebus & Nasi Putih",
    portion: "1 butir telur + 100 g nasi putih",
    metric: "208 kkal · 9.0 g protein",
    detail: "Sumber energi utama, natrium rendah",
    note: "Protein lengkap 6-7 g per butir telur dipadukan karbohidrat dari nasi putih yang mudah dicerna.",
    macros: [
      { label: "Energi", value: "208 kkal" },
      { label: "Protein", value: "9.0 g" },
      { label: "Lemak", value: "5.6 g" },
      { label: "Karbo", value: "28.8 g" },
      { label: "Gula", value: "0.7 g" },
      { label: "Natrium", value: "63 mg" },
    ],
  },
];

const CHAPTERS = [
  { id: "01", label: "Pembuka", target: 0.0 },
  { id: "02", label: "Ringkasan", target: 0.21 },
  { id: "03", label: "Komposisi", target: 0.4 },
  { id: "04", label: "Batas WHO", target: 0.59 },
  { id: "05", label: "Ekosistem", target: 0.76 },
  { id: "06", label: "Neraca", target: 0.94 },
];

function clamp01(v: number): number {
  return Math.min(1, Math.max(0, v));
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * clamp01(t);
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / Math.max(0.0001, edge1 - edge0));
  return t * t * (3 - 2 * t);
}

function bandOpacity(
  p: number,
  fadeInStart: number,
  fadeInEnd: number,
  fadeOutStart: number,
  fadeOutEnd: number
): number {
  if (p <= fadeInStart || p >= fadeOutEnd) return 0;
  if (p < fadeInEnd) return smoothstep(fadeInStart, fadeInEnd, p);
  if (p > fadeOutStart) return 1 - smoothstep(fadeOutStart, fadeOutEnd, p);
  return 1;
}

export function MosslineHero() {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [progress, setProgress] = useState(0);
  const [activeSpot, setActiveSpot] = useState<string>("ayam");
  const [focusedSpot, setFocusedSpot] = useState<string | null>(null);
  const [isCompact, setIsCompact] = useState(false);

  useEffect(() => {
    const mqCompact = window.matchMedia("(max-width: 1023px)");
    const syncCompact = () => setIsCompact(mqCompact.matches);
    syncCompact();
    mqCompact.addEventListener("change", syncCompact);
    return () => mqCompact.removeEventListener("change", syncCompact);
  }, []);

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (mq.matches) return;

    let rafId = 0;
    const update = () => {
      const el = containerRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const scrollable = Math.max(1, el.offsetHeight - window.innerHeight);
      setProgress(clamp01(-rect.top / scrollable));
    };

    const onScroll = () => {
      if (rafId) cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(update);
    };

    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, []);

  const jumpToChapter = (target: number) => {
    const el = containerRef.current;
    if (!el) return;
    const top = el.getBoundingClientRect().top + window.scrollY;
    const scrollable = Math.max(1, el.offsetHeight - window.innerHeight);
    window.scrollTo({ top: top + scrollable * target, behavior: "smooth" });
  };

  // 6 choreographed stages across 620vh:
  // 1 (0.00-0.14): Clean opening (centered title above bowl, bottom polos + minimal scroll cue)
  // 2 (0.14-0.30): Intro tagline + CTAs (bottom-left) & TKPI telemetry (bottom-right)
  // 3 (0.30-0.50): Bowl pans RIGHT + zooms in; left column editorial + non-overlapping bowl hotspots
  // 4 (0.50-0.68): Bowl pans LEFT; right column WHO sugar/sodium/hydration meters
  // 5 (0.68-0.84): Bowl centers & pulls back; 3 orbiting ecosystem callout cards
  // 6 (0.84-1.00): Bowl settles LEFT; right frosted Neraca Gizi Harian card
  const stage1Op = progress < 0.1 ? 1 : 1 - smoothstep(0.1, 0.17, progress);
  const stage2Op = bandOpacity(progress, 0.13, 0.2, 0.27, 0.33);
  const stage3Op = bandOpacity(progress, 0.3, 0.37, 0.47, 0.53);
  const stage4Op = bandOpacity(progress, 0.5, 0.57, 0.65, 0.71);
  const stage5Op = bandOpacity(progress, 0.68, 0.75, 0.82, 0.87);
  const stage6Op = progress < 0.84 ? 0 : smoothstep(0.84, 0.91, progress);

  // Auto-release ingredient zoom when user scrolls away from Stage 3
  useEffect(() => {
    if (stage3Op < 0.15 && focusedSpot !== null) {
      setFocusedSpot(null);
    }
  }, [stage3Op, focusedSpot]);

  const focusedItem =
    focusedSpot && stage3Op > 0.25
      ? BOWL_HOTSPOTS.find((s) => s.id === focusedSpot) ?? null
      : null;

  const toggleFocusSpot = (id: string) => {
    setActiveSpot(id);
    setFocusedSpot((prev) => (prev === id ? null : id));
  };

  // Smooth piecewise camera choreography + 3D POV angles
  let camX = 0;
  let camY = 58;
  let camScale = 0.92;
  let camRotateX = 0;
  let camRotateY = 0;
  let camRotateZ = 0;

  if (isCompact) {
    // Vertical stack choreography for mobile & tablet (< 1024px):
    // Bowl stays cleanly in the upper zone while text/cards sit below with zero overlap.
    if (progress < 0.16) {
      const t = smoothstep(0.0, 0.16, progress);
      camX = 0;
      camY = lerp(24, -40, t);
      camScale = lerp(0.96, 0.94, t);
    } else if (progress < 0.35) {
      const t = smoothstep(0.24, 0.35, progress);
      camX = 0;
      camY = lerp(-40, -175, t);
      camScale = lerp(0.94, 0.92, t);
    } else if (progress < 0.55) {
      const t = smoothstep(0.46, 0.55, progress);
      camX = 0;
      camY = lerp(-175, -185, t);
      camScale = lerp(0.92, 0.86, t);
    } else if (progress < 0.73) {
      const t = smoothstep(0.64, 0.73, progress);
      camX = 0;
      camY = lerp(-185, -140, t);
      camScale = lerp(0.86, 0.72, t);
    } else {
      const t = smoothstep(0.81, 0.9, progress);
      camX = 0;
      camY = lerp(-140, -185, t);
      camScale = lerp(0.72, 0.84, t);
    }
  } else {
    if (progress < 0.16) {
      const t = smoothstep(0.0, 0.16, progress);
      camX = 0;
      camY = lerp(58, 22, t);
      camScale = lerp(0.92, 1.0, t);
    } else if (progress < 0.35) {
      const t = smoothstep(0.24, 0.35, progress);
      camX = lerp(0, 15, t);
      camY = lerp(22, 6, t);
      camScale = lerp(1.0, 1.15, t);
      camRotateY = lerp(0, -5, t);
    } else if (progress < 0.55) {
      const t = smoothstep(0.46, 0.55, progress);
      camX = lerp(15, -16, t);
      camY = lerp(6, 10, t);
      camScale = lerp(1.15, 1.1, t);
      camRotateY = lerp(-5, 6, t);
    } else if (progress < 0.73) {
      const t = smoothstep(0.64, 0.73, progress);
      camX = lerp(-16, 0, t);
      camY = lerp(10, 18, t);
      camScale = lerp(1.1, 0.88, t);
      camRotateX = lerp(0, 6, t);
      camRotateY = lerp(6, 0, t);
    } else {
      const t = smoothstep(0.81, 0.9, progress);
      camX = lerp(0, -15, t);
      camY = lerp(18, 12, t);
      camScale = lerp(0.88, 1.04, t);
      camRotateX = lerp(6, 0, t);
      camRotateY = lerp(0, 5, t);
    }
  }

  // Apply click-to-zoom + 3D POV camera rotation when an ingredient is clicked
  if (focusedItem && !isCompact) {
    camX += focusedItem.focusDx;
    camY += focusedItem.focusDy;
    camScale = focusedItem.focusScale;
    camRotateX = focusedItem.povRotateX;
    camRotateY = focusedItem.povRotateY;
    camRotateZ = focusedItem.povRotateZ;
  } else if (focusedItem && isCompact) {
    camScale = 1.08;
    camY = -195;
    camRotateX = focusedItem.povRotateX * 0.65;
    camRotateY = focusedItem.povRotateY * 0.65;
    camRotateZ = focusedItem.povRotateZ * 0.65;
  }

  const activeChapterIdx =
    progress < 0.14
      ? 0
      : progress < 0.31
      ? 1
      : progress < 0.5
      ? 2
      : progress < 0.68
      ? 3
      : progress < 0.84
      ? 4
      : 5;

  return (
    <section
      id="beranda"
      ref={containerRef}
      className="relative h-[620vh] scroll-mt-24"
    >
      <div className="sticky top-0 h-screen w-full overflow-hidden bg-gradient-to-b from-[#F5FAF6] via-[#EDF5EE] to-[#E2EFE5]">
        {/* Soft Sun Atmosphere Halo Behind Centerpiece */}
        <div
          className="absolute inset-0 pointer-events-none"
          style={{
            background:
              "radial-gradient(46% 38% at 50% 42%, rgba(255,255,255,0.88) 0%, rgba(236,247,239,0.35) 55%, transparent 100%)",
          }}
        />

        {/* Parallax Cloud Layer 1 (Upper Sky, Slow Drift) */}
        <div
          className="absolute inset-x-0 top-0 h-[55vh] pointer-events-none will-change-transform"
          style={{
            transform: `translate3d(${-progress * 90}px, ${-progress * 32}px, 0)`,
          }}
        >
          <div className="relative w-full h-full mbg-cloud-slow opacity-75">
            <svg
              viewBox="0 0 1440 360"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
              className="w-full h-full object-cover"
              aria-hidden="true"
            >
              <g filter="url(#mbg-cloud-blur-lg)">
                <ellipse cx="210" cy="130" rx="190" ry="52" fill="#FFFFFF" fillOpacity="0.82" />
                <ellipse cx="330" cy="148" rx="140" ry="42" fill="#FFFFFF" fillOpacity="0.68" />
                <ellipse cx="1180" cy="112" rx="220" ry="58" fill="#FFFFFF" fillOpacity="0.8" />
                <ellipse cx="1020" cy="140" rx="150" ry="40" fill="#FFFFFF" fillOpacity="0.62" />
                <ellipse cx="720" cy="78" rx="240" ry="44" fill="#FFFFFF" fillOpacity="0.52" />
              </g>
              <defs>
                <filter id="mbg-cloud-blur-lg" x="-80" y="-40" width="1600" height="440" filterUnits="userSpaceOnUse">
                  <feGaussianBlur stdDeviation="24" />
                </filter>
              </defs>
            </svg>
          </div>
        </div>

        {/* Parallax Cloud Layer 2 (Mid-Lower Mist, Faster Drift) */}
        <div
          className="absolute inset-x-0 bottom-0 h-[44vh] pointer-events-none will-change-transform"
          style={{
            transform: `translate3d(${progress * 110}px, ${progress * 18}px, 0)`,
          }}
        >
          <div className="relative w-full h-full mbg-cloud-fast opacity-80">
            <svg
              viewBox="0 0 1440 320"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
              className="w-full h-full object-cover"
              aria-hidden="true"
            >
              <g filter="url(#mbg-cloud-blur-sm)">
                <ellipse cx="160" cy="230" rx="240" ry="64" fill="#FFFFFF" fillOpacity="0.72" />
                <ellipse cx="740" cy="265" rx="340" ry="70" fill="#FFFFFF" fillOpacity="0.68" />
                <ellipse cx="1290" cy="220" rx="250" ry="66" fill="#FFFFFF" fillOpacity="0.75" />
              </g>
              <defs>
                <filter id="mbg-cloud-blur-sm" x="-120" y="60" width="1680" height="320" filterUnits="userSpaceOnUse">
                  <feGaussianBlur stdDeviation="28" />
                </filter>
              </defs>
            </svg>
          </div>
        </div>

        {/* Subtle Floating Botanical Leaf & Droplet Accents (Parallax Depth) */}
        <div
          className="hidden md:block absolute inset-0 pointer-events-none will-change-transform opacity-60"
          style={{
            transform: `translate3d(0, ${-progress * 65}px, 0)`,
          }}
        >
          <svg
            viewBox="0 0 1440 900"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            className="w-full h-full"
            aria-hidden="true"
          >
            {/* Subtle sage botanical leaf silhouette left */}
            <path
              d="M148 310C172 288 205 292 214 316C190 338 158 334 148 310Z"
              fill="#15803D"
              fillOpacity="0.1"
              stroke="#15803D"
              strokeOpacity="0.22"
              strokeWidth="1.2"
            />
            <path
              d="M148 310C172 311 196 314 214 316"
              stroke="#15803D"
              strokeOpacity="0.24"
              strokeWidth="1"
            />
            {/* Subtle sage leaf silhouette right */}
            <path
              d="M1262 276C1282 252 1314 252 1326 274C1306 298 1274 298 1262 276Z"
              fill="#16A34A"
              fillOpacity="0.09"
              stroke="#15803D"
              strokeOpacity="0.2"
              strokeWidth="1.2"
            />
            {/* Subtle elevation horizon dots */}
            <circle cx="240" cy="640" r="3" fill="#15803D" fillOpacity="0.22" />
            <circle cx="1195" cy="590" r="2.5" fill="#15803D" fillOpacity="0.2" />
            <circle cx="1110" cy="220" r="2" fill="#16A34A" fillOpacity="0.24" />
          </svg>
        </div>

        {/* Centered 16:9 Floating Bowl Stage (feathered radial mask -> zero rectangular seam) */}
        <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
          <div
            className={`relative w-[min(92vw,1060px)] aspect-video will-change-transform transition-transform ${
              focusedItem
                ? "duration-700 ease-[cubic-bezier(0.22,1,0.36,1)]"
                : "duration-300 ease-out"
            }`}
            style={{
              transform: `perspective(1150px) translate3d(${camX}%, ${camY}px, 0) scale(${camScale}) rotateX(${camRotateX}deg) rotateY(${camRotateY}deg) rotateZ(${camRotateZ}deg)`,
              transformStyle: "preserve-3d",
            }}
          >
            <div className={`relative w-full h-full ${focusedItem ? "" : "mbg-hero-bob"}`}>
              <img
                src="/images/mbg-hero-floating.jpg"
                alt="Mangkuk gizi seimbang MBG dengan dada ayam panggang, nasi putih, alpukat, edamame, dan telur rebus"
                className="w-full h-full object-contain select-none pointer-events-none"
                style={{
                  maskImage:
                    "radial-gradient(ellipse 44% 46% at 50% 52%, #000 56%, rgba(0,0,0,0.68) 74%, transparent 96%)",
                  WebkitMaskImage:
                    "radial-gradient(ellipse 44% 46% at 50% 52%, #000 56%, rgba(0,0,0,0.68) 74%, transparent 96%)",
                }}
                draggable={false}
              />

              {/* Direct Clickable Food Regions on the Bowl (works on mobile, tablet & desktop) */}
              <div
                className="absolute inset-0 z-20"
                style={{
                  pointerEvents: stage3Op > 0.35 ? "auto" : "none",
                }}
              >
                {BOWL_HOTSPOTS.map((spot) => {
                  const isFocused = focusedSpot === spot.id;
                  return (
                    <button
                      key={`zone-${spot.id}`}
                      type="button"
                      onMouseEnter={() => {
                        if (!focusedSpot) setActiveSpot(spot.id);
                      }}
                      onClick={() => toggleFocusSpot(spot.id)}
                      aria-label={`Sorot ${spot.title} (${spot.povLabel})`}
                      aria-pressed={isFocused}
                      className="absolute rounded-[40%] cursor-pointer bg-transparent focus:outline-none focus-visible:ring-2 focus-visible:ring-[#15803D]/70"
                      style={{
                        left: spot.hitZone.left,
                        top: spot.hitZone.top,
                        width: spot.hitZone.width,
                        height: spot.hitZone.height,
                      }}
                    />
                  );
                })}
              </div>

              {/* Soft Spotlight Dimming when an ingredient is clicked (no hard green circle ring) */}
              {focusedItem && (
                <div
                  className="absolute inset-0 pointer-events-none transition-opacity duration-500"
                  style={{
                    background: `radial-gradient(circle at ${focusedItem.xPct}% ${focusedItem.yPct}%, transparent 0%, transparent ${focusedItem.spotlightRadius}, rgba(17, 34, 25, 0.28) 32%, transparent 56%)`,
                  }}
                />
              )}

              {/* STAGE 3 Interactive Hotspots (desktop >= 1024px so mobile/tablet stay unobstructed) */}
              <div
                className="hidden lg:block absolute inset-0 transition-opacity duration-300"
                style={{
                  opacity: stage3Op,
                  pointerEvents: stage3Op > 0.35 ? "auto" : "none",
                }}
              >
                {BOWL_HOTSPOTS.map((spot) => {
                  const isFocused = focusedSpot === spot.id;
                  const isOpen = isFocused || (!focusedSpot && activeSpot === spot.id);
                  return (
                    <div
                      key={spot.id}
                      className={`absolute -translate-x-1/2 -translate-y-1/2 z-30 transition-opacity duration-300 ${
                        focusedSpot && !isFocused ? "opacity-35 hover:opacity-100" : "opacity-100"
                      }`}
                      style={{ left: `${spot.xPct}%`, top: `${spot.yPct}%` }}
                    >
                      <button
                        type="button"
                        onMouseEnter={() => {
                          if (!focusedSpot) setActiveSpot(spot.id);
                        }}
                        onFocus={() => {
                          if (!focusedSpot) setActiveSpot(spot.id);
                        }}
                        onClick={() => toggleFocusSpot(spot.id)}
                        aria-label={`${spot.title}: ${spot.metric}`}
                        aria-pressed={isFocused}
                        className="relative w-8 h-8 flex items-center justify-center rounded-full cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#15803D]"
                      >
                        <span
                          className="absolute inset-0 rounded-full bg-[#16A34A]/45 mbg-spot-ping"
                          aria-hidden="true"
                        />
                        <span
                          className={`relative w-3.5 h-3.5 rounded-full border-2 border-white shadow-md transition-transform ${
                            isOpen ? "bg-[#112219] scale-115" : "bg-[#15803D]"
                          }`}
                        />
                      </button>

                      {isOpen && (
                        <div className="absolute bottom-10 left-1/2 -translate-x-1/2 w-56 rounded-2xl bg-white/95 backdrop-blur-md border border-[#CFE0D4] shadow-xl px-3.5 py-2.5 text-center pointer-events-none">
                          <p className="text-[11px] font-semibold text-[#112219] leading-tight">
                            {spot.title}
                          </p>
                          <p className="text-xs font-bold text-[#15803D] tabular-nums mt-0.5">
                            {spot.metric}
                          </p>
                          <p className="text-[10px] text-[#5C6B60] mt-0.5 leading-snug">
                            {isFocused ? spot.portion : spot.detail}
                          </p>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>

        {/* STAGE 1: Clean Airy Opening (Title cleanly above bowl, bottom polos + minimal scroll cue) */}
        <div
          className="absolute inset-0 z-20 pointer-events-none flex flex-col justify-between pt-20 sm:pt-24 pb-8 px-5 sm:px-10 max-w-7xl mx-auto"
          style={{
            opacity: stage1Op,
            transform: `translate3d(0, ${-progress * 90}px, 0)`,
          }}
        >
          <div className="text-center max-w-4xl mx-auto pt-2 sm:pt-4">
            <h1 className="font-editorial text-4xl sm:text-6xl lg:text-[66px] font-normal tracking-[-0.03em] leading-[1.03] text-[#112219]">
              <span className="block overflow-hidden">
                <span className="block mbg-hero-rise">
                  Kendali <span className="text-[#15803D]">Bobot &amp; Gizi</span> Harian
                </span>
              </span>
            </h1>
          </div>

          <div className="flex justify-center">
            <span className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-white/65 backdrop-blur-md border border-[#DCE8DF] text-[10px] font-mono font-semibold uppercase tracking-widest text-[#47554B]">
              <span>Scroll untuk jelajahi</span>
              <ArrowDown size={12} className="text-[#15803D]" />
            </span>
          </div>
        </div>

        {/* STAGE 2: Intro Tagline & Live Telemetry HUD (storytelling only, CTAs live at final stage) */}
        <div
          className="absolute inset-0 z-20 pointer-events-none flex flex-col justify-end pb-10 sm:pb-12 px-5 sm:px-10 max-w-7xl mx-auto"
          style={{
            opacity: stage2Op,
            transform: `translate3d(0, ${(1 - stage2Op) * 26}px, 0)`,
          }}
        >
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-6">
            <div className="max-w-md">
              <div className="border-l-2 border-[#15803D] pl-3.5 bg-white/65 backdrop-blur-md rounded-r-2xl py-2.5 pr-4 border border-l-0 border-[#DCE8DF]/80">
                <p className="text-xs sm:text-sm text-[#314036] leading-relaxed">
                  Hitung target kalori Mifflin-St Jeor, catat makan dari teks atau foto via TKPI
                  Kemenkes, dan pantau batas gula serta garam WHO secara otomatis.
                </p>
              </div>
            </div>

            <div className="hidden md:flex flex-col items-end gap-2 text-right">
              <div className="px-4 py-3 rounded-2xl bg-white/78 backdrop-blur-md border border-[#DCE8DF] font-mono text-[10px] text-[#47554B] space-y-1 tabular-nums shadow-sm">
                <p className="font-semibold text-[#15803D] uppercase tracking-wider">
                  PIRING SEIMBANG · TKPI
                </p>
                <p>ENERGI 442 KKAL · PROTEIN 38 G</p>
                <p>GULA 2.1 G · NATRIUM 310 MG</p>
              </div>
            </div>
          </div>
        </div>

        {/* STAGE 3: Editorial + Interactive Ingredient Selector (bottom stack on mobile/tablet, left on desktop) */}
        <div
          className="absolute inset-0 z-20 pointer-events-none flex items-end lg:items-center justify-center lg:justify-start pb-6 sm:pb-10 lg:pb-0 px-4 sm:px-8 lg:px-10 max-w-7xl mx-auto"
          style={{
            opacity: stage3Op,
            transform: `translate3d(0, ${(1 - stage3Op) * 22}px, 0)`,
            pointerEvents: stage3Op > 0.35 ? "auto" : "none",
          }}
        >
          <div className="w-full max-w-md space-y-3 sm:space-y-4">
            <div className="space-y-1.5 sm:space-y-2 bg-white/82 lg:bg-transparent backdrop-blur-md lg:backdrop-blur-none rounded-2xl p-3.5 sm:p-4 lg:p-0 border border-[#DCE8DF]/80 lg:border-0">
              <p className="text-[10px] sm:text-[11px] font-mono font-semibold uppercase tracking-widest text-[#15803D]">
                [ 01 · Analisis Komposisi Piring ]
              </p>
              <h2 className="font-editorial text-2xl sm:text-3xl lg:text-4xl text-[#112219] leading-tight">
                Kenali kalori, makro, dan sumber gizi dari setiap bahan
              </h2>
              <p className="text-xs sm:text-sm text-[#47554B] leading-relaxed">
                <span className="lg:hidden">
                  Pilih bahan di bawah untuk melihat rincian nilai gizi berbasis TKPI Kemenkes &amp; USDA.
                </span>
                <span className="hidden lg:inline">
                  Pilih bahan di bawah atau klik titik hijau pada mangkuk di kanan untuk melihat
                  rincian nilai gizi berbasis TKPI Kemenkes &amp; USDA.
                </span>
              </p>
            </div>

            <div className="space-y-2 pointer-events-auto">
              {BOWL_HOTSPOTS.map((spot) => {
                const isFocused = focusedSpot === spot.id;
                const selected = isFocused || (!focusedSpot && activeSpot === spot.id);
                return (
                  <div
                    key={spot.id}
                    className={`rounded-2xl border transition-all overflow-hidden ${
                      isFocused
                        ? "bg-white/98 border-[#15803D] shadow-lg ring-1 ring-[#15803D]/25"
                        : selected
                        ? "bg-white/92 border-[#15803D]/40 shadow-sm"
                        : "bg-white/65 border-[#DCE8DF] hover:bg-white/85"
                    }`}
                  >
                    <button
                      type="button"
                      onMouseEnter={() => {
                        if (!focusedSpot) setActiveSpot(spot.id);
                      }}
                      onClick={() => toggleFocusSpot(spot.id)}
                      aria-expanded={isFocused}
                      className="w-full text-left px-4 py-2.5 flex items-center justify-between gap-3 cursor-pointer"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          className={`w-2.5 h-2.5 rounded-full shrink-0 transition-transform ${
                            isFocused
                              ? "bg-[#15803D] scale-125 ring-4 ring-[#15803D]/20"
                              : selected
                              ? "bg-[#112219]"
                              : "bg-[#15803D]"
                          }`}
                        />
                        <span className="text-xs font-semibold text-[#112219] leading-snug">
                          {spot.title}
                        </span>
                      </div>
                      <span className="text-[11px] font-mono font-semibold text-[#15803D] shrink-0 tabular-nums">
                        {spot.metric}
                      </span>
                    </button>

                    {isFocused && (
                      <div className="px-4 pb-3.5 pt-1 border-t border-[#E6F0E8] space-y-2.5">
                        <div className="flex items-center justify-between gap-2 text-[10px] font-mono text-[#5C6B60]">
                          <span>
                            {spot.povLabel} · {spot.portion}
                          </span>
                          <button
                            type="button"
                            onClick={() => setFocusedSpot(null)}
                            className="inline-flex items-center gap-1 text-[#15803D] font-semibold hover:underline cursor-pointer"
                          >
                            <RotateCcw size={11} />
                            <span>Reset zoom</span>
                          </button>
                        </div>
                        <div className="grid grid-cols-3 gap-1.5">
                          {spot.macros.map((m) => (
                            <div
                              key={m.label}
                              className="rounded-xl bg-[#F4FAF5] border border-[#E1ECE3] px-2.5 py-1.5"
                            >
                              <p className="text-[10px] text-[#5C6B60]">{m.label}</p>
                              <p className="text-xs font-bold text-[#112219] tabular-nums">
                                {m.value}
                              </p>
                            </div>
                          ))}
                        </div>
                        <p className="text-[11px] text-[#47554B] leading-relaxed">{spot.note}</p>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* STAGE 4: WHO Sugar, Sodium & Hydration Guard (bottom stack on mobile/tablet, right on desktop) */}
        <div
          className="absolute inset-0 z-20 pointer-events-none flex items-end lg:items-center justify-center lg:justify-end pb-7 sm:pb-10 lg:pb-0 px-4 sm:px-8 lg:px-10 max-w-7xl mx-auto"
          style={{
            opacity: stage4Op,
            transform: `translate3d(0, ${(1 - stage4Op) * 24}px, 0)`,
          }}
        >
          <div className="w-full max-w-md glass-card bg-white/90 lg:bg-transparent rounded-[24px] p-5 sm:p-6 space-y-3.5 sm:space-y-4 shadow-xl">
            <div className="space-y-1.5">
              <p className="text-[11px] font-mono font-semibold uppercase tracking-widest text-[#15803D]">
                [ 02 · Pagar Batas Harian WHO ]
              </p>
              <h2 className="font-editorial text-2xl sm:text-3xl text-[#112219] leading-tight">
                Gula, natrium, dan hidrasi terjaga otomatis
              </h2>
              <p className="text-xs text-[#47554B] leading-relaxed">
                Sistem langsung memberi peringatan dini bila asupan harian mendekati ambang batas
                WHO atau pantangan alergi Anda.
              </p>
            </div>

            <div className="space-y-3 pt-1">
              {[
                {
                  icon: ShieldCheck,
                  label: "Gula Tambahan (WHO)",
                  val: "2.1 / 50 g",
                  pct: 12,
                  bar: "bg-[#16A34A]",
                },
                {
                  icon: ShieldCheck,
                  label: "Natrium / Garam",
                  val: "310 / 2.000 mg",
                  pct: 18,
                  bar: "bg-[#0D9488]",
                },
                {
                  icon: Droplets,
                  label: "Target Hidrasi Air Putih",
                  val: "1.75 / 2.5 L",
                  pct: 70,
                  bar: "bg-[#0284C7]",
                },
              ].map((item) => {
                const Icon = item.icon;
                return (
                  <div key={item.label} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="inline-flex items-center gap-1.5 font-medium text-[#112219]">
                        <Icon size={13} className="text-[#15803D]" />
                        {item.label}
                      </span>
                      <span className="font-mono text-[11px] font-semibold text-[#47554B] tabular-nums">
                        {item.val}
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-[#E3EEE6] overflow-hidden">
                      <div
                        className={`h-full rounded-full ${item.bar}`}
                        style={{ width: `${item.pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* STAGE 5: Orbiting Technical Ecosystem Modules Around Center Bowl */}
        <div
          className="absolute inset-0 z-20 pointer-events-none flex flex-col justify-between pt-20 sm:pt-24 pb-6 sm:pb-10 px-4 sm:px-8 lg:px-10 max-w-7xl mx-auto"
          style={{
            opacity: stage5Op,
            transform: `translate3d(0, ${(1 - stage5Op) * 20}px, 0)`,
          }}
        >
          <div className="text-center max-w-2xl mx-auto space-y-1 sm:space-y-1.5">
            <p className="text-[10px] sm:text-[11px] font-mono font-semibold uppercase tracking-widest text-[#15803D]">
              [ 03 · Ekosistem Pencatatan Otomatis ]
            </p>
            <h2 className="font-editorial text-2xl sm:text-4xl text-[#112219] leading-tight">
              Satu piring, terhubung ke Web, WhatsApp, Telegram &amp; Kalender
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 sm:gap-3.5 max-w-5xl mx-auto w-full">
            {[
              {
                icon: Camera,
                code: "VISION · TKPI",
                title: "Analisis Foto Makanan",
                desc: "Kirim foto piring dari Web, WhatsApp, atau Telegram untuk ekstraksi kalori & makro.",
              },
              {
                icon: MessageSquareText,
                code: "ASISTEN AI",
                title: "Tanya Gizi & Catat Cepat",
                desc: "Cek sisa kalori harian, batas gula, dan pantangan alergi lewat percakapan alami.",
              },
              {
                icon: CalendarClock,
                code: "GOOGLE CALENDAR",
                title: "Pengingat Jadwal Makan",
                desc: "Sinkronkan jam sarapan, makan siang, camilan, dan makan malam secara berulang.",
              },
            ].map((mod) => {
              const Icon = mod.icon;
              return (
                <div
                  key={mod.code}
                  className="glass-card rounded-2xl p-4 space-y-1.5 shadow-lg border border-white/90"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-mono font-semibold uppercase tracking-wider text-[#15803D]">
                      {mod.code}
                    </span>
                    <span className="w-7 h-7 rounded-xl bg-[#EBF2EC] text-[#15803D] flex items-center justify-center">
                      <Icon size={14} />
                    </span>
                  </div>
                  <p className="text-sm font-semibold text-[#112219]">{mod.title}</p>
                  <p className="text-[11px] text-[#47554B] leading-relaxed">{mod.desc}</p>
                </div>
              );
            })}
          </div>
        </div>

        {/* STAGE 6: Frosted Neraca Gizi Harian Card (bottom stack on mobile/tablet, right on desktop) */}
        <div
          className="absolute inset-0 z-20 pointer-events-none flex items-end lg:items-center justify-center lg:justify-end pb-7 sm:pb-10 lg:pb-0 px-4 sm:px-8 lg:px-10 max-w-7xl mx-auto"
          style={{
            opacity: stage6Op,
            transform: `translate3d(0, ${(1 - stage6Op) * 24}px, 0)`,
            pointerEvents: stage6Op > 0.35 ? "auto" : "none",
          }}
        >
          <div className="w-full max-w-md glass-card bg-white/90 lg:bg-transparent rounded-[24px] p-5 sm:p-6 space-y-3.5 sm:space-y-4 shadow-xl">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-mono font-semibold uppercase tracking-widest text-[#15803D]">
                04 · Neraca Gizi Harian
              </span>
              <div
                className="inline-flex items-center gap-2 px-2.5 py-1 rounded-full bg-[#EBF2EC]"
                aria-label="Tersedia di Web, WhatsApp, dan Telegram"
              >
                <span title="Web" className="inline-flex items-center justify-center text-[#15803D]">
                  <Globe size={15} strokeWidth={2} aria-hidden="true" />
                </span>
                <img
                  src={ICONS.whatsapp}
                  alt="WhatsApp"
                  title="WhatsApp"
                  width={15}
                  height={15}
                  className="w-[15px] h-[15px] object-contain"
                />
                <img
                  src={ICONS.telegram}
                  alt="Telegram"
                  title="Telegram"
                  width={15}
                  height={15}
                  className="w-[15px] h-[15px] object-contain"
                />
              </div>
            </div>
            <div>
              <p className="font-editorial text-3xl text-[#112219] tabular-nums">
                2.116 kkal / hari
              </p>
              <p className="text-xs text-[#5C6B60] mt-0.5">
                Dihitung deterministik dari profil tubuh dan tujuan diet Anda.
              </p>
            </div>
            <div className="divide-y divide-[#DCE8DF] text-xs">
              {[
                { num: "01", label: "Mifflin-St Jeor & IMT Asia-Pasifik", val: "Akurat" },
                { num: "02", label: "Katalog TKPI + Analisis Foto AI", val: "1.146 item" },
                { num: "03", label: "Proyeksi Tren Berat Badan", val: "4-12 Week" },
              ].map((row) => (
                <div key={row.num} className="py-2.5 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <span className="font-mono font-semibold text-[#15803D]">{row.num}</span>
                    <span className="text-[#112219] font-medium">{row.label}</span>
                  </div>
                  <span className="font-mono text-[11px] text-[#5C6B60] shrink-0">{row.val}</span>
                </div>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-2.5 pt-1">
              <Link
                href="/login?next=/onboarding"
                className="flex-1 min-h-[44px] px-4 rounded-full bg-[#15803D] text-white text-xs sm:text-sm font-semibold hover:bg-[#166534] transition-colors shadow-[0_8px_22px_rgba(21,128,61,0.28)] inline-flex items-center justify-center gap-2 whitespace-nowrap"
              >
                <span>Daftar Sekarang</span>
                <ArrowRight size={14} className="shrink-0" />
              </Link>
              <Link
                href="/app"
                className="min-h-[44px] px-4 rounded-full bg-white/90 border border-[#CFE0D4] text-[#112219] text-xs sm:text-sm font-semibold hover:bg-white transition-colors inline-flex items-center justify-center whitespace-nowrap"
              >
                <span>Buka Dashboard</span>
              </Link>
            </div>
          </div>
        </div>

        {/* Right-Edge Chapter Navigation Rail (Desktop) */}
        <nav
          aria-label="Tahap jelajah hero"
          className="hidden lg:flex fixed-chapter-rail absolute right-5 top-1/2 -translate-y-1/2 z-30 flex-col items-end gap-2.5"
        >
          {CHAPTERS.map((chap, idx) => {
            const active = idx === activeChapterIdx;
            return (
              <button
                key={chap.id}
                type="button"
                onClick={() => jumpToChapter(chap.target)}
                aria-label={`Ke tahap ${chap.id}: ${chap.label}`}
                className="group flex items-center gap-2 py-0.5 focus:outline-none"
              >
                <span
                  className={`text-[10px] font-mono uppercase tracking-wider transition-opacity ${
                    active
                      ? "opacity-100 text-[#15803D] font-semibold"
                      : "opacity-0 group-hover:opacity-80 text-[#5C6B60]"
                  }`}
                >
                  {chap.label}
                </span>
                <span
                  className={`block rounded-full transition-all ${
                    active
                      ? "w-2.5 h-6 bg-[#15803D]"
                      : "w-2 h-2 bg-[#15803D]/30 group-hover:bg-[#15803D]/65"
                  }`}
                />
              </button>
            );
          })}
        </nav>

        {/* Bottom Scroll Progress Bar */}
        <div className="absolute inset-x-0 bottom-0 h-[3px] bg-[#DCE8DF]/70 z-30">
          <div
            className="h-full bg-[#15803D] transition-[width] duration-75"
            style={{ width: `${Math.round(progress * 100)}%` }}
          />
        </div>
      </div>
    </section>
  );
}
