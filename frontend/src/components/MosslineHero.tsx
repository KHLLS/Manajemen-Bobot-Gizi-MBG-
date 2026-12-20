"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ArrowDown, ArrowRight } from "lucide-react";

type Hotspot = {
  id: string;
  /** Percentage inside the 16:9 image frame */
  xPct: number;
  yPct: number;
  title: string;
  metric: string;
  detail: string;
  align?: "left" | "right";
};

const BOWL_HOTSPOTS: Hotspot[] = [
  {
    id: "ayam",
    xPct: 41.5,
    yPct: 37.5,
    title: "Dada Ayam Panggang",
    metric: "165 kkal · 31 g protein",
    detail: "Per 100 g · Referensi TKPI & USDA",
    align: "left",
  },
  {
    id: "alpukat",
    xPct: 59.5,
    yPct: 36,
    title: "Alpukat & Edamame",
    metric: "Lemak sehat · Serat tinggi",
    detail: "Bantu kenyang lebih lama saat defisit",
    align: "right",
  },
  {
    id: "telur",
    xPct: 53.5,
    yPct: 50,
    title: "Telur Rebus & Nasi Merah",
    metric: "6-7 g protein / butir",
    detail: "Karbohidrat kompleks, natrium terkendali",
    align: "right",
  },
];

function clamp01(v: number): number {
  return Math.min(1, Math.max(0, v));
}

function bandOpacity(p: number, fadeInStart: number, fadeInEnd: number, fadeOutStart: number, fadeOutEnd: number): number {
  if (p <= fadeInStart || p >= fadeOutEnd) return 0;
  if (p < fadeInEnd) return clamp01((p - fadeInStart) / Math.max(0.001, fadeInEnd - fadeInStart));
  if (p > fadeOutStart) return clamp01((fadeOutEnd - p) / Math.max(0.001, fadeOutEnd - fadeOutStart));
  return 1;
}

export function MosslineHero() {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [progress, setProgress] = useState(0);
  const [activeSpot, setActiveSpot] = useState<string>("ayam");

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

  // 3 choreographed stages inspired by Mossline:
  // Stage 1 (0.00 - 0.30): Centered editorial hero above floating bowl + bottom tagline & HUD
  // Stage 2 (0.28 - 0.68): Zoomed bowl + top-left narrative + accurate ingredient hotspots
  // Stage 3 (0.65 - 1.00): Bowl shifts slightly left + right glass balance summary card
  const stage1Op = progress < 0.22 ? 1 : clamp01((0.33 - progress) / 0.11);
  const stage2Op = bandOpacity(progress, 0.26, 0.36, 0.62, 0.72);
  const stage3Op = progress < 0.66 ? 0 : clamp01((progress - 0.66) / 0.12);

  // Camera motion on the floating bowl frame
  const zoomIn = clamp01(progress / 0.55);
  const shiftLeft = clamp01((progress - 0.62) / 0.25);
  const camScale = 1 + zoomIn * 0.16 - shiftLeft * 0.06;
  const camTranslateY = 38 - zoomIn * 34;
  const camTranslateX = -shiftLeft * 12;

  return (
    <section
      id="beranda"
      ref={containerRef}
      className="relative h-[320vh] scroll-mt-24"
    >
      <div className="sticky top-0 h-screen w-full overflow-hidden bg-gradient-to-b from-[#F5FAF6] via-[#EDF6EF] to-[#E3F0E6]">
        {/* Ambient Drifting Mist Overlay */}
        <div
          className="absolute inset-0 pointer-events-none mbg-mist-drift opacity-75"
          style={{
            background:
              "radial-gradient(42% 30% at 50% 78%, rgba(255,255,255,0.75) 0%, transparent 72%), radial-gradient(36% 24% at 32% 62%, rgba(226,240,229,0.55) 0%, transparent 70%)",
          }}
        />

        {/* Centered 16:9 Floating Bowl Stage (locked aspect box so hotspots never drift) */}
        <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
          <div
            className="relative w-[min(94vw,1120px)] aspect-video will-change-transform"
            style={{
              transform: `translate3d(${camTranslateX}%, ${camTranslateY}px, 0) scale(${camScale})`,
            }}
          >
            <div className="relative w-full h-full mbg-hero-bob">
              <img
                src="/images/mbg-hero-floating.jpg"
                alt="Mangkuk gizi seimbang MBG dengan dada ayam panggang, nasi merah, alpukat, edamame, dan telur rebus"
                className="w-full h-full object-contain select-none pointer-events-none"
                style={{
                  maskImage:
                    "radial-gradient(ellipse 72% 76% at 50% 52%, #000 58%, transparent 100%)",
                  WebkitMaskImage:
                    "radial-gradient(ellipse 72% 76% at 50% 52%, #000 58%, transparent 100%)",
                }}
                draggable={false}
              />

              {/* Stage 2 Interactive Hotspots (inside locked 16:9 frame & clickable) */}
              <div
                className="hidden md:block absolute inset-0 transition-opacity duration-300"
                style={{
                  opacity: stage2Op,
                  pointerEvents: stage2Op > 0.35 ? "auto" : "none",
                }}
              >
                {BOWL_HOTSPOTS.map((spot) => {
                  const isOpen = activeSpot === spot.id;
                  return (
                    <div
                      key={spot.id}
                      className="absolute -translate-x-1/2 -translate-y-1/2 z-30"
                      style={{ left: `${spot.xPct}%`, top: `${spot.yPct}%` }}
                    >
                      <button
                        type="button"
                        onMouseEnter={() => setActiveSpot(spot.id)}
                        onFocus={() => setActiveSpot(spot.id)}
                        onClick={() => setActiveSpot(spot.id)}
                        aria-label={`${spot.title}: ${spot.metric}`}
                        className="relative w-8 h-8 flex items-center justify-center rounded-full cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#15803D]"
                      >
                        <span
                          className="absolute inset-0 rounded-full bg-[#16A34A]/45 mbg-spot-ping"
                          aria-hidden="true"
                        />
                        <span
                          className={`relative w-3.5 h-3.5 rounded-full border-2 border-white shadow-md transition-colors ${
                            isOpen ? "bg-[#112219]" : "bg-[#15803D]"
                          }`}
                        />
                      </button>

                      {isOpen && (
                        <div
                          className={`absolute top-1/2 -translate-y-1/2 w-56 rounded-2xl bg-white/92 backdrop-blur-md border border-[#CFE0D4] shadow-xl px-3.5 py-2.5 pointer-events-none ${
                            spot.align === "left" ? "right-10 text-right" : "left-10 text-left"
                          }`}
                        >
                          <p className="text-[11px] font-semibold text-[#112219] leading-tight">
                            {spot.title}
                          </p>
                          <p className="text-xs font-bold text-[#15803D] tabular-nums mt-0.5">
                            {spot.metric}
                          </p>
                          <p className="text-[10px] text-[#5C6B60] mt-0.5 leading-snug">
                            {spot.detail}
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

        {/* STAGE 1: Centered Headline in Open Sky + Bottom-Left Tagline/CTAs + Bottom-Right Telemetry */}
        <div
          className="absolute inset-0 z-20 pointer-events-none flex flex-col justify-between pt-20 sm:pt-24 pb-8 sm:pb-10 px-5 sm:px-10 max-w-7xl mx-auto"
          style={{
            opacity: stage1Op,
            transform: `translate3d(0, ${-progress * 70}px, 0)`,
            pointerEvents: stage1Op > 0.35 ? "auto" : "none",
          }}
        >
          {/* Top Centered Editorial Title */}
          <div className="text-center max-w-4xl mx-auto pointer-events-none">
            <div className="overflow-hidden inline-block mb-3">
              <span className="mbg-hero-rise inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#EBF2EC] border border-[#CFE0D4] text-[11px] font-mono font-semibold uppercase tracking-widest text-[#15803D]">
                <span className="w-1.5 h-1.5 rounded-full bg-[#16A34A]" aria-hidden="true" />
                Manajemen Bobot &amp; Gizi
              </span>
            </div>
            <h1 className="font-editorial text-4xl sm:text-6xl lg:text-[68px] font-normal tracking-[-0.03em] leading-[1.02] text-[#112219]">
              <span className="block overflow-hidden">
                <span className="block mbg-hero-rise">
                  Kendali <span className="text-[#15803D]">Bobot &amp; Gizi</span> Harian
                </span>
              </span>
            </h1>
          </div>

          {/* Bottom Split Bar: Left Tagline & CTAs | Right Telemetry HUD & Scroll Cue */}
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-6">
            <div className="max-w-md space-y-4 pointer-events-auto">
              <div className="border-l-2 border-[#15803D] pl-3.5">
                <p className="text-xs sm:text-sm text-[#47554B] leading-relaxed">
                  Hitung target kalori Mifflin-St Jeor, catat makan dari teks atau foto via TKPI
                  Kemenkes, dan pantau batas gula serta garam WHO secara otomatis.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2.5">
                <Link
                  href="/login?next=/onboarding"
                  className="min-h-[44px] px-5 py-2.5 rounded-full bg-[#15803D] text-white text-xs sm:text-sm font-semibold hover:bg-[#166534] transition-colors shadow-[0_8px_22px_rgba(21,128,61,0.28)] inline-flex items-center gap-2"
                >
                  <span>Daftar Sekarang</span>
                  <ArrowRight size={15} />
                </Link>
                <Link
                  href="/app"
                  className="min-h-[44px] px-5 py-2.5 rounded-full bg-white/85 backdrop-blur-md border border-[#CFE0D4] text-[#112219] text-xs sm:text-sm font-semibold hover:bg-white transition-colors inline-flex items-center gap-2"
                >
                  <span>Buka Dashboard</span>
                </Link>
              </div>
            </div>

            <div className="hidden md:flex flex-col items-end gap-3 text-right pointer-events-none">
              <div className="px-3.5 py-2.5 rounded-2xl bg-white/75 backdrop-blur-md border border-[#DCE8DF] font-mono text-[10px] text-[#47554B] space-y-0.5 tabular-nums">
                <p className="font-semibold text-[#15803D] uppercase tracking-wider">
                  PIRING SEIMBANG · TKPI
                </p>
                <p>ENERGI 442 KKAL · PROTEIN 38 G</p>
                <p>GULA 2.1 G · NATRIUM 310 MG</p>
              </div>
              <span className="inline-flex items-center gap-1.5 text-[10px] font-mono font-semibold uppercase tracking-widest text-[#5C6B60]">
                <span>Scroll untuk jelajahi</span>
                <ArrowDown size={12} className="text-[#15803D]" />
              </span>
            </div>
          </div>
        </div>

        {/* STAGE 2: Top-Left Narrative Callout Over Zoomed Bowl */}
        <div
          className="absolute inset-x-0 top-20 sm:top-24 z-10 pointer-events-none px-5 sm:px-10 max-w-7xl mx-auto"
          style={{
            opacity: stage2Op,
            transform: `translate3d(0, ${(1 - stage2Op) * 20}px, 0)`,
          }}
        >
          <div className="max-w-md space-y-2">
            <p className="text-[11px] font-mono font-semibold uppercase tracking-widest text-[#15803D]">
              [ Analisis Komposisi Piring ]
            </p>
            <h2 className="font-editorial text-2xl sm:text-4xl text-[#112219] leading-tight">
              Kenali kalori, makro, dan batas WHO dari setiap bahan
            </h2>
            <p className="text-xs sm:text-sm text-[#47554B]">
              Arahkan kursor ke titik hijau pada piring untuk melihat contoh rincian gizi per bahan.
            </p>
          </div>
        </div>

        {/* STAGE 3: Right Frosted Nutrition Balance Summary Card */}
        <div
          className="absolute inset-0 z-20 pointer-events-none flex items-center justify-end px-5 sm:px-10 max-w-7xl mx-auto"
          style={{
            opacity: stage3Op,
            transform: `translate3d(0, ${(1 - stage3Op) * 24}px, 0)`,
            pointerEvents: stage3Op > 0.35 ? "auto" : "none",
          }}
        >
          <div className="w-full max-w-md glass-card rounded-[24px] p-6 space-y-4 shadow-xl">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-mono font-semibold uppercase tracking-widest text-[#15803D]">
                Neraca Gizi Harian
              </span>
              <span className="px-2.5 py-0.5 rounded-full bg-[#EBF2EC] text-[#15803D] text-[11px] font-semibold tabular-nums">
                Web · WA · Telegram
              </span>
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
                { num: "03", label: "Pantauan Gula & Natrium WHO", val: "Otomatis" },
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
            <Link
              href="/login?next=/onboarding"
              className="w-full min-h-[42px] px-4 rounded-xl bg-[#112219] text-white text-xs font-semibold hover:bg-[#15803D] transition-colors inline-flex items-center justify-center gap-2"
            >
              <span>Hitung Target Gizi Saya</span>
              <ArrowRight size={14} />
            </Link>
          </div>
        </div>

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
