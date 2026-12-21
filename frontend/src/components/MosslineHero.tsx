"use client";

import dynamic from "next/dynamic";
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
import type { BowlIngredientId } from "./BowlScene3D";

const BowlScene3D = dynamic(
  () => import("./BowlScene3D").then((m) => m.BowlScene3D),
  { ssr: false }
);

type OmprengItem = {
  id: BowlIngredientId;
  sekat: string;
  povLabel: string;
  title: string;
  portion: string;
  metric: string;
  note: string;
  macros: { label: string; value: string }[];
};

const OMPRENG_ITEMS: OmprengItem[] = [
  {
    id: "ayam",
    sekat: "Sekat Lauk",
    povLabel: "POV Samping Kiri",
    title: "Ayam Panggang Bumbu",
    portion: "100 g paha/dada · TKPI & USDA",
    metric: "195 kkal · 26 g protein",
    note: "Protein hewani utama berlemak terkendali untuk mendukung pertumbuhan dan pemulihan otot.",
    macros: [
      { label: "Energi", value: "195 kkal" },
      { label: "Protein", value: "26.0 g" },
      { label: "Lemak", value: "9.2 g" },
      { label: "Karbo", value: "1.8 g" },
      { label: "Gula", value: "0.8 g" },
      { label: "Natrium", value: "215 mg" },
    ],
  },
  {
    id: "nasi",
    sekat: "Sekat Pokok",
    povLabel: "POV Depan Dekat",
    title: "Nasi Putih & Bawang Goreng",
    portion: "150 g matang · TKPI Kemenkes",
    metric: "195 kkal · 42.3 g karbo",
    note: "Sumber energi utama untuk fokus belajar dan aktivitas harian tanpa tambahan natrium berlebih.",
    macros: [
      { label: "Energi", value: "195 kkal" },
      { label: "Protein", value: "4.1 g" },
      { label: "Lemak", value: "0.7 g" },
      { label: "Karbo", value: "42.3 g" },
      { label: "Gula", value: "0.2 g" },
      { label: "Natrium", value: "6 mg" },
    ],
  },
  {
    id: "tempe_telur",
    sekat: "Sekat Pendamping",
    povLabel: "POV Atas Kiri",
    title: "Tempe Goreng & Telur Rebus",
    portion: "50 g tempe + ½ telur · TKPI",
    metric: "142 kkal · 10.6 g protein",
    note: "Paduan protein nabati fermentasi dan protein telur lengkap dengan asam amino esensial.",
    macros: [
      { label: "Energi", value: "142 kkal" },
      { label: "Protein", value: "10.6 g" },
      { label: "Lemak", value: "8.4 g" },
      { label: "Karbo", value: "5.2 g" },
      { label: "Serat", value: "2.1 g" },
      { label: "Natrium", value: "118 mg" },
    ],
  },
  {
    id: "sayur",
    sekat: "Sekat Sayur",
    povLabel: "POV Atas Tengah",
    title: "Tumis Brokoli & Wortel",
    portion: "80 g matang · TKPI & USDA",
    metric: "46 kkal · 2.4 g serat",
    note: "Kaya vitamin A, vitamin C, dan serat pangan untuk pencernaan serta kestabilan gula darah.",
    macros: [
      { label: "Energi", value: "46 kkal" },
      { label: "Protein", value: "2.1 g" },
      { label: "Lemak", value: "1.5 g" },
      { label: "Karbo", value: "6.4 g" },
      { label: "Serat", value: "2.4 g" },
      { label: "Natrium", value: "115 mg" },
    ],
  },
  {
    id: "buah",
    sekat: "Sekat Buah",
    povLabel: "POV Atas Kanan",
    title: "Semangka & Jeruk Segar",
    portion: "100 g potong · TKPI Kemenkes",
    metric: "38 kkal · Kaya Vit C",
    note: "Hidrasi alami dan antioksidan segar penutup makan siang dengan kalori sangat ringan.",
    macros: [
      { label: "Energi", value: "38 kkal" },
      { label: "Protein", value: "0.7 g" },
      { label: "Lemak", value: "0.2 g" },
      { label: "Karbo", value: "9.1 g" },
      { label: "Gula", value: "7.2 g" },
      { label: "Natrium", value: "2 mg" },
    ],
  },
  {
    id: "susu",
    sekat: "Minuman",
    povLabel: "POV Samping Kanan",
    title: "Susu UHT MBG",
    portion: "200 ml tawar · TKPI & BPOM",
    metric: "122 kkal · 6.4 g protein",
    note: "Sumber kalsium dan vitamin D untuk kepadatan tulang, tercatat otomatis di neraca harian.",
    macros: [
      { label: "Energi", value: "122 kkal" },
      { label: "Protein", value: "6.4 g" },
      { label: "Lemak", value: "6.5 g" },
      { label: "Karbo", value: "9.5 g" },
      { label: "Gula", value: "4.6 g" },
      { label: "Natrium", value: "84 mg" },
    ],
  },
];

const FALLING_LEAVES = [
  { left: "4%", size: 26, dur: "18s", delay: "-2s", op: 0.46, color: "#4D8B55", alt: false },
  { left: "11%", size: 20, dur: "23s", delay: "-9s", op: 0.34, color: "#76A879", alt: true },
  { left: "19%", size: 24, dur: "16s", delay: "-5s", op: 0.42, color: "#2E7D46", alt: false },
  { left: "27%", size: 16, dur: "25s", delay: "-14s", op: 0.28, color: "#8DB88E", alt: true },
  { left: "36%", size: 22, dur: "19s", delay: "-11s", op: 0.30, color: "#5F9C66", alt: false },
  { left: "46%", size: 18, dur: "21s", delay: "-4s", op: 0.26, color: "#7FAF81", alt: true },
  { left: "56%", size: 22, dur: "20s", delay: "-16s", op: 0.28, color: "#3C8752", alt: false },
  { left: "65%", size: 17, dur: "24s", delay: "-7s", op: 0.32, color: "#82B084", alt: true },
  { left: "73%", size: 28, dur: "17s", delay: "-12s", op: 0.44, color: "#2F7B47", alt: false },
  { left: "81%", size: 20, dur: "22s", delay: "-3s", op: 0.36, color: "#679E6B", alt: true },
  { left: "89%", size: 24, dur: "15s", delay: "-8s", op: 0.42, color: "#4C8E57", alt: false },
  { left: "95%", size: 18, dur: "26s", delay: "-17s", op: 0.30, color: "#7AA97C", alt: true },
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
  const [focusedSpot, setFocusedSpot] = useState<BowlIngredientId | null>(null);
  const [lidOverride, setLidOverride] = useState<boolean | null>(null);
  const [isCompact, setIsCompact] = useState(false);
  const prevPastStage1Ref = useRef(false);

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
  // 1 (0.00-0.14): Closed Ompreng MBG on floating oak school desk (clean polos opening)
  // 2 (0.14-0.30): Stainless lid smoothly hinges OPEN -> reveals 5 Indonesian food compartments + telemetry
  // 3 (0.30-0.50): Interactive 5-compartment + Milk inspection (360° orbit + click-to-POV)
  // 4 (0.50-0.68): WHO Sugar, Sodium & Hydration Guard
  // 5 (0.68-0.84): Ecosystem cards (Vision TKPI, WA/TG Bot, Google Calendar)
  // 6 (0.84-1.00): Neraca Gizi Harian + final CTA buttons
  const stage1Op = progress < 0.1 ? 1 : 1 - smoothstep(0.1, 0.17, progress);
  const stage2Op = bandOpacity(progress, 0.13, 0.2, 0.27, 0.33);
  const stage3Op = bandOpacity(progress, 0.3, 0.37, 0.47, 0.53);
  const stage4Op = bandOpacity(progress, 0.5, 0.57, 0.65, 0.71);
  const stage5Op = bandOpacity(progress, 0.68, 0.75, 0.82, 0.87);
  const stage6Op = progress < 0.84 ? 0 : smoothstep(0.84, 0.91, progress);

  // Default scroll behavior: closed at Stage 1, automatically opens past Stage 1.
  // Clicking the stainless lid toggles open/closed manually; crossing Stage 1 boundary resets to default.
  const scrollLidOpen = smoothstep(0.03, 0.19, progress);
  const isPastStage1 = progress >= 0.12;

  useEffect(() => {
    if (isPastStage1 !== prevPastStage1Ref.current) {
      prevPastStage1Ref.current = isPastStage1;
      setLidOverride(null);
    }
  }, [isPastStage1]);

  const lidOpenAmount = lidOverride === null ? scrollLidOpen : lidOverride ? 1 : 0;

  const handleToggleLid = () => {
    const currentlyOpen = lidOpenAmount >= 0.5;
    if (currentlyOpen) {
      setFocusedSpot(null);
    }
    setLidOverride(!currentlyOpen);
  };

  useEffect(() => {
    if (stage3Op < 0.15 && focusedSpot !== null) {
      setFocusedSpot(null);
    }
  }, [stage3Op, focusedSpot]);

  const focusedItem =
    focusedSpot && stage3Op > 0.25
      ? OMPRENG_ITEMS.find((s) => s.id === focusedSpot) ?? null
      : null;

  const toggleFocusSpot = (id: BowlIngredientId) => {
    setLidOverride((prev) => (prev === false ? true : prev));
    setFocusedSpot((prev) => (prev === id ? null : id));
  };

  // Grounded seated-at-desk 3D camera projection offset (desk anchored cleanly at lower foreground)
  let viewOffsetX = 0;
  let viewOffsetY = 0.18;
  let zoomScale = 1.0;

  if (isCompact) {
    if (progress < 0.16) {
      const t = smoothstep(0.0, 0.16, progress);
      viewOffsetX = 0;
      viewOffsetY = lerp(0.14, 0.04, t);
      zoomScale = lerp(0.76, 0.68, t);
    } else if (progress < 0.35) {
      const t = smoothstep(0.24, 0.35, progress);
      viewOffsetX = 0;
      viewOffsetY = lerp(0.04, -0.15, t);
      zoomScale = lerp(0.68, 0.60, t);
    } else if (progress < 0.55) {
      const t = smoothstep(0.46, 0.55, progress);
      viewOffsetX = 0;
      viewOffsetY = lerp(-0.15, -0.15, t);
      zoomScale = lerp(0.60, 0.58, t);
    } else if (progress < 0.73) {
      const t = smoothstep(0.64, 0.73, progress);
      viewOffsetX = 0;
      viewOffsetY = lerp(-0.15, -0.12, t);
      zoomScale = lerp(0.58, 0.54, t);
    } else {
      const t = smoothstep(0.81, 0.9, progress);
      viewOffsetX = 0;
      viewOffsetY = lerp(-0.12, -0.15, t);
      zoomScale = lerp(0.54, 0.58, t);
    }
  } else {
    if (progress < 0.16) {
      const t = smoothstep(0.0, 0.16, progress);
      viewOffsetX = 0;
      viewOffsetY = lerp(0.18, 0.14, t);
      zoomScale = lerp(0.96, 0.84, t);
    } else if (progress < 0.35) {
      const t = smoothstep(0.24, 0.35, progress);
      viewOffsetX = lerp(0, 0.18, t);
      viewOffsetY = lerp(0.14, 0.15, t);
      zoomScale = lerp(0.84, 0.78, t);
    } else if (progress < 0.55) {
      const t = smoothstep(0.46, 0.55, progress);
      viewOffsetX = lerp(0.18, -0.18, t);
      viewOffsetY = lerp(0.15, 0.15, t);
      zoomScale = lerp(0.78, 0.76, t);
    } else if (progress < 0.73) {
      const t = smoothstep(0.64, 0.73, progress);
      viewOffsetX = lerp(-0.18, 0, t);
      viewOffsetY = lerp(0.15, 0.11, t);
      zoomScale = lerp(0.76, 0.68, t);
    } else {
      const t = smoothstep(0.81, 0.9, progress);
      viewOffsetX = lerp(0, -0.17, t);
      viewOffsetY = lerp(0.11, 0.15, t);
      zoomScale = lerp(0.68, 0.76, t);
    }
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
      <div className="sticky top-0 h-screen w-full overflow-hidden bg-gradient-to-b from-[#EFF7F1] via-[#E5F2E8] to-[#D6E8DA]">
        {/* Soft Daylight Atmosphere Halo Behind Ompreng & Desk */}
        <div
          className="absolute inset-0 pointer-events-none"
          style={{
            background:
              "radial-gradient(52% 44% at 50% 38%, rgba(255,255,255,0.84) 0%, rgba(232,245,236,0.38) 56%, transparent 100%)",
          }}
        />

        {/* Soft Parallax Sage Horizon Curves & Morning Mist */}
        <div
          className="absolute inset-0 pointer-events-none will-change-transform"
          style={{
            transform: `translate3d(${-progress * 36}px, ${-progress * 18}px, 0)`,
          }}
        >
          <svg
            viewBox="0 0 1440 900"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            className="w-full h-full object-cover"
            preserveAspectRatio="xMidYMid slice"
            aria-hidden="true"
          >
            <path
              d="M0 640 C360 560, 720 710, 1080 610 C1240 565, 1360 585, 1440 605 L1440 900 L0 900 Z"
              fill="#BFE0C7"
              fillOpacity="0.32"
            />
            <path
              d="M0 715 C340 640, 760 770, 1140 680 C1290 645, 1380 665, 1440 685 L1440 900 L0 900 Z"
              fill="#A5D2B0"
              fillOpacity="0.28"
            />
            <ellipse cx="260" cy="145" rx="210" ry="48" fill="#FFFFFF" fillOpacity="0.58" />
            <ellipse cx="1180" cy="130" rx="230" ry="52" fill="#FFFFFF" fillOpacity="0.56" />
          </svg>
        </div>

        {/* Falling Botanical Leaves Ambient Layer (pure CSS, GPU-friendly, pointer-events-none) */}
        <div className="absolute inset-0 pointer-events-none overflow-hidden" aria-hidden="true">
          {FALLING_LEAVES.map((leaf, idx) => (
            <span
              key={idx}
              className={`absolute top-0 will-change-transform ${
                leaf.alt ? "mbg-leaf-fall-alt" : "mbg-leaf-fall"
              }`}
              style={
                {
                  left: leaf.left,
                  width: `${leaf.size}px`,
                  height: `${leaf.size}px`,
                  "--leaf-dur": leaf.dur,
                  "--leaf-delay": leaf.delay,
                  "--leaf-op": String(leaf.op),
                } as React.CSSProperties
              }
            >
              <svg viewBox="0 0 36 36" fill="none" className="w-full h-full">
                {/* Tangkai daun */}
                <path
                  d="M4 32C6.5 29 8.5 26.5 10.5 24"
                  stroke={leaf.color}
                  strokeWidth="1.6"
                  strokeLinecap="round"
                  strokeOpacity="0.9"
                />
                {/* Helai daun asimetris berujung runcing */}
                <path
                  d="M10.5 24C9.5 14 17 7.5 29.5 5.5C27.5 18 20.5 25.5 10.5 24Z"
                  fill={leaf.color}
                  fillOpacity="0.88"
                />
                {/* Tulang daun tengah */}
                <path
                  d="M10.5 24C16.5 18.5 22.5 12.5 28.5 6.5"
                  stroke="#ECF7EE"
                  strokeWidth="1.1"
                  strokeLinecap="round"
                  strokeOpacity="0.8"
                />
                {/* Tulang daun samping */}
                <path
                  d="M15.5 19.3C15.2 16.5 15.8 14.5 16.8 13M19.5 15.5C22.2 16 24.2 15.4 25.4 14.2M19 16C18.8 13.8 19.2 12 20 10.6"
                  stroke="#ECF7EE"
                  strokeWidth="0.85"
                  strokeLinecap="round"
                  strokeOpacity="0.65"
                />
              </svg>
            </span>
          ))}
        </div>

        {/* Full-Bleed Interactive 3D Ompreng MBG Stage (Blender GLB + Scroll Hinged Lid + Orbit 360°) */}
        <div className="absolute inset-0 z-10 w-full h-full pointer-events-auto">
          <BowlScene3D
            focusedSpot={stage3Op > 0.25 ? focusedSpot : null}
            activeStage={activeChapterIdx}
            interactive={stage3Op > 0.3}
            lidOpenAmount={lidOpenAmount}
            viewOffsetX={viewOffsetX}
            viewOffsetY={viewOffsetY}
            zoomScale={zoomScale}
            onSelectIngredient={(id) => toggleFocusSpot(id)}
            onToggleLid={handleToggleLid}
          />
          {stage3Op > 0.4 && (
            <div className="hidden lg:flex absolute bottom-6 left-1/2 -translate-x-1/2 pointer-events-none z-20">
              <span className="px-3.5 py-1.5 rounded-full bg-white/85 backdrop-blur-md border border-[#DCE8DF] text-[10px] font-mono text-[#47554B] shadow-sm whitespace-nowrap">
                Geser untuk putar 360° · Klik tutup untuk buka/tutup · Klik sekat makanan
              </span>
            </div>
          )}
        </div>

        {/* STAGE 1: Clean Airy Opening (Closed Ompreng MBG on Floating School Desk, bottom polos) */}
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
            <span className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-white/75 backdrop-blur-md border border-[#DCE8DF] text-[10px] font-mono font-semibold uppercase tracking-widest text-[#47554B]">
              <span>Scroll untuk buka ompreng</span>
              <ArrowDown size={12} className="text-[#15803D]" />
            </span>
          </div>
        </div>

        {/* STAGE 2: Intro Tagline & Live Ompreng Telemetry HUD (Lid smoothly opens!) */}
        <div
          className="absolute inset-0 z-20 pointer-events-none flex flex-col justify-end pb-10 sm:pb-12 px-5 sm:px-10 max-w-7xl mx-auto"
          style={{
            opacity: stage2Op,
            transform: `translate3d(0, ${(1 - stage2Op) * 26}px, 0)`,
          }}
        >
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-6">
            <div className="max-w-md">
              <div className="border-l-2 border-[#15803D] pl-3.5 bg-white/72 backdrop-blur-md rounded-r-2xl py-2.5 pr-4 border border-l-0 border-[#DCE8DF]/80">
                <p className="text-xs sm:text-sm text-[#314036] leading-relaxed">
                  Hitung target kalori Mifflin-St Jeor, catat makan dari teks atau foto via TKPI
                  Kemenkes, dan pantau batas gula serta garam WHO secara otomatis.
                </p>
              </div>
            </div>

            <div className="hidden md:flex flex-col items-end gap-2 text-right">
              <div className="px-4 py-3 rounded-2xl bg-white/82 backdrop-blur-md border border-[#DCE8DF] font-mono text-[10px] text-[#47554B] space-y-1 tabular-nums shadow-sm">
                <p className="font-semibold text-[#15803D] uppercase tracking-wider">
                  OMPRENG MBG · TKPI
                </p>
                <p>ENERGI 738 KKAL · PROTEIN 50 G</p>
                <p>GULA 12.8 G · NATRIUM 540 MG</p>
              </div>
            </div>
          </div>
        </div>

        {/* STAGE 3: Interactive 5-Compartment + Milk Selector (outer stays pointer-events-none so 3D drags freely!) */}
        <div
          className="absolute inset-0 z-20 pointer-events-none flex items-end lg:items-center justify-center lg:justify-start pb-5 sm:pb-8 lg:pb-0 px-4 sm:px-8 lg:px-10 max-w-7xl mx-auto"
          style={{
            opacity: stage3Op,
            transform: `translate3d(0, ${(1 - stage3Op) * 22}px, 0)`,
          }}
        >
          <div
            className="w-full max-w-md space-y-3"
            style={{ pointerEvents: stage3Op > 0.35 ? "auto" : "none" }}
          >
            <div className="space-y-1.5 bg-white/82 lg:bg-transparent backdrop-blur-md lg:backdrop-blur-none rounded-2xl p-3.5 sm:p-4 lg:p-0 border border-[#DCE8DF]/80 lg:border-0">
              <p className="text-[10px] sm:text-[11px] font-mono font-semibold uppercase tracking-widest text-[#15803D]">
                [ 01 · Analisis Komposisi Ompreng ]
              </p>
              <h2 className="font-editorial text-2xl sm:text-3xl text-[#112219] leading-tight">
                Kenali kalori, makro, dan sumber gizi di tiap sekat
              </h2>
              <p className="text-xs sm:text-sm text-[#47554B] leading-relaxed">
                Geser ompreng 3D untuk memutar 360°, lalu klik langsung sekat makanan atau pilih di
                bawah untuk pindah sudut POV &amp; rincian gizi TKPI.
              </p>
            </div>

            {/* Compact 2-column selector grid for all 5 compartments + UHT milk */}
            <div className="grid grid-cols-2 gap-2">
              {OMPRENG_ITEMS.map((item) => {
                const isFocused = focusedSpot === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => toggleFocusSpot(item.id)}
                    aria-pressed={isFocused}
                    className={`text-left px-3 py-2 rounded-2xl border transition-all cursor-pointer ${
                      isFocused
                        ? "bg-white/98 border-[#15803D] shadow-md ring-1 ring-[#15803D]/25"
                        : "bg-white/75 border-[#DCE8DF] hover:bg-white/95"
                    }`}
                  >
                    <div className="flex items-center gap-1.5">
                      <span
                        className={`w-2 h-2 rounded-full shrink-0 ${
                          isFocused ? "bg-[#112219]" : "bg-[#15803D]"
                        }`}
                      />
                      <span className="text-[10px] font-mono uppercase tracking-wider text-[#5C6B60] truncate">
                        {item.sekat}
                      </span>
                    </div>
                    <p className="text-xs font-semibold text-[#112219] leading-snug mt-0.5 truncate">
                      {item.title}
                    </p>
                    <p className="text-[10px] font-mono font-semibold text-[#15803D] tabular-nums mt-0.5 truncate">
                      {item.metric}
                    </p>
                  </button>
                );
              })}
            </div>

            {/* Expanded Detail Drawer when a compartment is selected */}
            {focusedItem && (
              <div className="rounded-2xl bg-white/96 backdrop-blur-md border border-[#15803D]/45 shadow-lg p-3.5 space-y-2.5">
                <div className="flex items-center justify-between gap-2 text-[10px] font-mono text-[#5C6B60]">
                  <span className="truncate">
                    {focusedItem.povLabel} · {focusedItem.portion}
                  </span>
                  <button
                    type="button"
                    onClick={() => setFocusedSpot(null)}
                    className="inline-flex items-center gap-1 text-[#15803D] font-semibold hover:underline cursor-pointer shrink-0"
                  >
                    <RotateCcw size={11} />
                    <span>Reset POV</span>
                  </button>
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {focusedItem.macros.map((m) => (
                    <div
                      key={m.label}
                      className="rounded-xl bg-[#F4FAF5] border border-[#E1ECE3] px-2.5 py-1.5"
                    >
                      <p className="text-[10px] text-[#5C6B60]">{m.label}</p>
                      <p className="text-xs font-bold text-[#112219] tabular-nums">{m.value}</p>
                    </div>
                  ))}
                </div>
                <p className="text-[11px] text-[#47554B] leading-relaxed">{focusedItem.note}</p>
              </div>
            )}
          </div>
        </div>

        {/* STAGE 4: WHO Sugar, Sodium & Hydration Guard */}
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
                  val: "12.8 / 50 g",
                  pct: 26,
                  bar: "bg-[#16A34A]",
                },
                {
                  icon: ShieldCheck,
                  label: "Natrium / Garam",
                  val: "540 / 2.000 mg",
                  pct: 27,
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

        {/* STAGE 5: Orbiting Technical Ecosystem Modules */}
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
              Satu ompreng, terhubung ke Web, WhatsApp, Telegram &amp; Kalender
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 sm:gap-3.5 max-w-5xl mx-auto w-full">
            {[
              {
                icon: Camera,
                code: "VISION · TKPI",
                title: "Analisis Foto Makanan",
                desc: "Kirim foto ompreng atau piring dari Web, WhatsApp, atau Telegram untuk ekstraksi kalori & makro.",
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

        {/* STAGE 6: Frosted Neraca Gizi Harian Card + Final CTAs */}
        <div
          className="absolute inset-0 z-20 pointer-events-none flex items-end lg:items-center justify-center lg:justify-end pb-7 sm:pb-10 lg:pb-0 px-4 sm:px-8 lg:px-10 max-w-7xl mx-auto"
          style={{
            opacity: stage6Op,
            transform: `translate3d(0, ${(1 - stage6Op) * 24}px, 0)`,
          }}
        >
          <div
            className="w-full max-w-md glass-card bg-white/90 lg:bg-transparent rounded-[24px] p-5 sm:p-6 space-y-3.5 sm:space-y-4 shadow-xl"
            style={{ pointerEvents: stage6Op > 0.35 ? "auto" : "none" }}
          >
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
