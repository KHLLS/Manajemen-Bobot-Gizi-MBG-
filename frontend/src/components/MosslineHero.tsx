"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ArrowRight, Calculator, Database, MessageCircle } from "lucide-react";

type Hotspot = {
  id: string;
  xPct: number;
  yPct: number;
  title: string;
  metric: string;
  detail: string;
};

const BOWL_HOTSPOTS: Hotspot[] = [
  {
    id: "ayam",
    xPct: 40,
    yPct: 37,
    title: "Dada Ayam Panggang",
    metric: "165 kkal · 31 g protein",
    detail: "Per 100 g (referensi TKPI & USDA)",
  },
  {
    id: "alpukat",
    xPct: 60,
    yPct: 35,
    title: "Alpukat & Edamame",
    metric: "Lemak tak jenuh & serat",
    detail: "Bantu kenyang lebih lama saat defisit",
  },
  {
    id: "telur",
    xPct: 54,
    yPct: 51,
    title: "Telur Rebus & Nasi Merah",
    metric: "6-7 g protein / butir",
    detail: "Karbohidrat kompleks, natrium terkendali",
  },
];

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
      const raw = -rect.top / scrollable;
      setProgress(Math.min(1, Math.max(0, raw)));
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

  const bowlScale = 1 + progress * 0.09;
  const bowlTranslateY = progress * -26;
  const copyTranslateY = progress * -42;
  const copyOpacity = Math.max(0, 1 - progress * 1.15);

  return (
    <section
      id="beranda"
      ref={containerRef}
      className="relative h-[160vh] scroll-mt-24"
    >
      <div className="sticky top-0 h-screen w-full overflow-hidden bg-gradient-to-b from-[#F4F9F5] via-[#ECF5EE] to-[#E2EFE5]">
        {/* Layered 2.5D Plate */}
        <div
          className="absolute inset-0 flex items-center justify-center will-change-transform"
          style={{
            transform: `translate3d(0, ${bowlTranslateY}px, 0) scale(${bowlScale})`,
          }}
        >
          <div className="relative w-full h-full max-w-[1440px] mx-auto mbg-hero-bob">
            <img
              src="/images/mbg-hero-floating.jpg"
              alt="Mangkuk gizi seimbang MBG dengan dada ayam panggang, nasi merah, alpukat, edamame, dan telur rebus"
              className="w-full h-full object-cover object-[56%_58%] sm:object-[64%_54%] lg:object-[68%_52%] select-none pointer-events-none"
              draggable={false}
            />

            {/* Soft edge fade blending photo seamlessly into section surface */}
            <div
              className="absolute inset-0 pointer-events-none"
              style={{
                background:
                  "linear-gradient(90deg, rgba(244,249,245,0.92) 0%, rgba(244,249,245,0.68) 32%, rgba(244,249,245,0.08) 58%, rgba(226,239,229,0.18) 100%)",
              }}
            />
            <div
              className="absolute inset-x-0 bottom-0 h-28 pointer-events-none"
              style={{
                background:
                  "linear-gradient(180deg, rgba(226,239,229,0) 0%, rgba(244,249,245,0.95) 100%)",
              }}
            />

            {/* Interactive Pulsing Nutrition Hotspots (Desktop & Tablet) */}
            <div className="hidden md:block absolute inset-0">
              {BOWL_HOTSPOTS.map((spot) => {
                const isOpen = activeSpot === spot.id;
                return (
                  <div
                    key={spot.id}
                    className="absolute -translate-x-1/2 -translate-y-1/2 z-20"
                    style={{ left: `${spot.xPct + 12}%`, top: `${spot.yPct + 8}%` }}
                  >
                    <button
                      type="button"
                      onMouseEnter={() => setActiveSpot(spot.id)}
                      onFocus={() => setActiveSpot(spot.id)}
                      onClick={() => setActiveSpot(spot.id)}
                      aria-label={`${spot.title}: ${spot.metric}`}
                      className="relative w-7 h-7 flex items-center justify-center rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-[#15803D]"
                    >
                      <span
                        className="absolute inset-0 rounded-full bg-[#16A34A]/40 mbg-spot-ping"
                        aria-hidden="true"
                      />
                      <span
                        className={`relative w-3.5 h-3.5 rounded-full border-2 border-white shadow-md transition-colors ${
                          isOpen ? "bg-[#112219]" : "bg-[#15803D]"
                        }`}
                      />
                    </button>

                    {isOpen && (
                      <div className="absolute left-9 top-1/2 -translate-y-1/2 w-52 rounded-2xl bg-white/88 backdrop-blur-md border border-[#CFE0D4] shadow-lg px-3.5 py-2.5 pointer-events-none">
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

        {/* Ambient Drifting Mist Overlay */}
        <div
          className="absolute inset-0 pointer-events-none mbg-mist-drift opacity-60"
          style={{
            background:
              "radial-gradient(40% 30% at 65% 75%, rgba(255,255,255,0.65) 0%, transparent 70%), radial-gradient(35% 25% at 48% 82%, rgba(226,240,229,0.55) 0%, transparent 72%)",
          }}
        />

        {/* Hero Typography & Dual Pill CTAs */}
        <div
          className="relative z-10 h-full max-w-7xl mx-auto px-5 sm:px-8 lg:px-10 flex items-center will-change-transform"
          style={{
            transform: `translate3d(0, ${copyTranslateY}px, 0)`,
            opacity: copyOpacity,
          }}
        >
          <div className="max-w-xl pt-14 sm:pt-16">
            <div className="overflow-hidden">
              <p className="mbg-hero-rise text-xs font-semibold uppercase tracking-widest text-[#15803D] mb-3">
                Asisten Gizi &amp; Berat Badan Harian
              </p>
            </div>
            <h1 className="font-editorial text-4xl sm:text-5xl xl:text-[62px] font-normal tracking-[-0.03em] leading-[1.05] text-[#112219]">
              <span className="block overflow-hidden">
                <span className="block mbg-hero-rise">Manajemen</span>
              </span>
              <span className="block overflow-hidden">
                <span className="block mbg-hero-rise text-[#15803D]" style={{ animationDelay: "90ms" }}>
                  Bobot &amp; Gizi
                </span>
              </span>
              <span className="block overflow-hidden">
                <span
                  className="block mbg-hero-rise text-[#15803D] sm:whitespace-nowrap"
                  style={{ animationDelay: "180ms" }}
                >
                  dalam Genggaman
                </span>
              </span>
            </h1>

            <p className="mbg-hero-rise mt-5 text-base sm:text-lg text-[#47554B] max-w-lg leading-relaxed" style={{ animationDelay: "240ms" }}>
              Hitung kebutuhan kalori harian dengan formula Mifflin-St Jeor, catat
              porsi makan dari teks atau foto via TKPI Kemenkes, dan sinkronkan jadwal
              ke WhatsApp, Telegram, serta Google Calendar.
            </p>

            <div className="mbg-hero-rise mt-7 flex flex-wrap items-center gap-3" style={{ animationDelay: "310ms" }}>
              <Link
                href="/login?next=/onboarding"
                className="min-h-[48px] px-5 sm:px-6 py-3 rounded-full bg-[#15803D] text-white text-sm sm:text-base font-medium hover:bg-[#166534] transition-colors shadow-[0_8px_24px_rgba(21,128,61,0.28)] inline-flex items-center gap-2 whitespace-nowrap"
              >
                <span>Daftar Sekarang</span>
                <ArrowRight size={17} />
              </Link>
              <Link
                href="/app"
                className="min-h-[48px] px-5 sm:px-6 py-3 rounded-full glass-card text-[#112219] text-sm sm:text-base font-medium hover:bg-white/90 transition-colors inline-flex items-center gap-2 whitespace-nowrap"
              >
                <span>Buka Dashboard App</span>
              </Link>
            </div>

            <ul className="mbg-hero-rise mt-6 flex flex-wrap items-center gap-x-5 gap-y-2.5 text-xs font-medium text-[#47554B]" style={{ animationDelay: "380ms" }}>
              <li className="inline-flex items-center gap-1.5">
                <Calculator size={14} className="text-[#15803D]" aria-hidden="true" />
                <span>Mifflin-St Jeor</span>
              </li>
              <li className="inline-flex items-center gap-1.5">
                <Database size={14} className="text-[#15803D]" aria-hidden="true" />
                <span>1.146 Pangan TKPI</span>
              </li>
              <li className="inline-flex items-center gap-1.5">
                <MessageCircle size={14} className="text-[#15803D]" aria-hidden="true" />
                <span>WA, Telegram &amp; Calendar</span>
              </li>
            </ul>
          </div>
        </div>

        {/* Floating Satellite Metric Chip (bottom-right) */}
        <div
          className="hidden lg:flex absolute right-10 bottom-14 z-20 items-center gap-3 px-4 py-3 rounded-2xl bg-white/80 backdrop-blur-md border border-white/90 shadow-lg mbg-hero-bob-slow"
        >
          <span className="w-2.5 h-2.5 rounded-full bg-[#16A34A] mbg-spot-ping" aria-hidden="true" />
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-wider text-[#5C6B60]">
              Estimasi Piring Seimbang
            </p>
            <p className="text-sm font-bold text-[#112219] tabular-nums">
              442 kkal · 38 g protein · Gula 2,1 g
            </p>
          </div>
        </div>

        {/* Scroll Progress Track */}
        <div className="absolute inset-x-0 bottom-0 h-[3px] bg-[#DCE8DF]/60 z-30">
          <div
            className="h-full bg-[#15803D] transition-[width] duration-75"
            style={{ width: `${Math.round(progress * 100)}%` }}
          />
        </div>
      </div>
    </section>
  );
}
