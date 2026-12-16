"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { ArrowRight, Calculator, CalendarCheck, Database, MessageCircle, MessageSquareText, Pause, Play } from "lucide-react";
import { PrismNav } from "@/components/PrismNav";
import { HeroAmbientCanvas } from "@/components/HeroAmbientCanvas";
import { HeroMobileScene } from "@/components/HeroMobileScene";
import { StackedBars } from "@/components/bencho/stacked-bars/StackedBars";
import { ContextMeter } from "@/components/bencho/context-meter/ContextMeter";
import { Seek } from "@/components/bencho/seek/Seek";
import { Scrub } from "@/components/bencho/time-scrubber/Scrub";
import { FOOD_CATALOG } from "@/lib/nutrition";

const HERO_TICKER_ITEMS = [
  "Formula Mifflin-St Jeor",
  "Basis Data TKPI Kemenkes",
  "USDA & OpenFoodFacts",
  "Integrasi WhatsApp",
  "Bot Telegram Cepat",
  "Google Calendar MCP",
  "Memori Semantik pgvector",
  "Kalkulasi Makro Deterministik",
];

export default function LandingPage() {
  const [tkpiQuery, setTkpiQuery] = useState("");
  const [mealTimeMin, setMealTimeMin] = useState(750);
  const [email, setEmail] = useState("");
  const [subscribed, setSubscribed] = useState(false);
  const [marqueePaused, setMarqueePaused] = useState(false);

  const filteredFoods = useMemo(() => {
    const q = tkpiQuery.trim().toLowerCase();
    if (!q) return FOOD_CATALOG.slice(0, 3);
    return FOOD_CATALOG.filter(
      (f) =>
        f.name.toLowerCase().includes(q) ||
        f.portionLabel.toLowerCase().includes(q) ||
        f.source.toLowerCase().includes(q),
    ).slice(0, 3);
  }, [tkpiQuery]);

  const formattedMealTime = useMemo(() => {
    const h = Math.floor(mealTimeMin / 60) % 24;
    const m = mealTimeMin % 60;
    return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
  }, [mealTimeMin]);

  const handleSubscribe = (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim()) return;
    setSubscribed(true);
    setEmail("");
  };

  return (
    <div className="min-h-screen text-[#112219]">
      <PrismNav activeHref="/" />

      {/* Hero Section (OpenWA 2-Column 3D Mobile Scene + Grid/Bezier Canvas, MBG Light Botanical Glass) */}
      <section id="beranda" className="relative pt-24 sm:pt-28 pb-10 px-5 sm:px-8 lg:px-10 overflow-hidden scroll-mt-24">
        <HeroAmbientCanvas />

        <div className="relative z-10 max-w-7xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-8 xl:gap-12 items-center">
          {/* Left Column: Editorial Headline + CTA + Trust Indicators */}
          <div className="lg:col-span-6 text-left">
            <h1 className="font-editorial text-4xl sm:text-5xl xl:text-[58px] font-normal tracking-[-0.03em] leading-[1.06] text-[#112219]">
              <span className="block">Manajemen</span>
              <span className="block text-[#15803D]">Bobot &amp; Gizi</span>
              <span className="block text-[#15803D] sm:whitespace-nowrap">dalam Genggaman</span>
            </h1>

            <p className="mt-5 text-base sm:text-lg text-[#47554B] max-w-lg leading-relaxed">
              Hitung kebutuhan kalori harian dengan formula Mifflin-St Jeor, catat
              porsi makan dari basis data TKPI Kemenkes, dan sinkronkan jadwal
              ke WhatsApp, Telegram, serta Google Calendar.
            </p>

            <div className="mt-7 flex flex-wrap items-center gap-3">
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

            <ul className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-2.5 text-xs font-medium text-[#47554B]">
              <li className="inline-flex items-center gap-1.5">
                <Calculator size={14} className="text-[#15803D]" aria-hidden="true" />
                <span>Mifflin-St Jeor</span>
              </li>
              <li className="inline-flex items-center gap-1.5">
                <Database size={14} className="text-[#15803D]" aria-hidden="true" />
                <span>Basis Data TKPI</span>
              </li>
              <li className="inline-flex items-center gap-1.5">
                <MessageCircle size={14} className="text-[#15803D]" aria-hidden="true" />
                <span>WA, Telegram &amp; Calendar</span>
              </li>
            </ul>
          </div>

          {/* Right Column: Interactive 3D Mobile Scene */}
          <div className="lg:col-span-6">
            <HeroMobileScene />
          </div>
        </div>
      </section>

      {/* Hero Bottom Feature Marquee Ticker */}
      <div className="relative border-y border-white/80 bg-white/55 backdrop-blur-xl overflow-hidden">
        <div className="max-w-7xl mx-auto flex items-center">
          <div className="flex-1 overflow-hidden py-3">
            <div
              className="mbg-marquee-track"
              data-paused={marqueePaused ? "true" : undefined}
            >
              {[0, 1].map((dup) => (
                <div key={dup} className="flex items-center shrink-0" aria-hidden={dup === 1 || undefined}>
                  {HERO_TICKER_ITEMS.map((item) => (
                    <span
                      key={`${dup}-${item}`}
                      className="inline-flex items-center gap-4 px-4 text-xs font-mono font-medium text-[#47554B] whitespace-nowrap"
                    >
                      <span>{item}</span>
                      <span className="w-1.5 h-1.5 rounded-full bg-[#16A34A]" aria-hidden="true" />
                    </span>
                  ))}
                </div>
              ))}
            </div>
          </div>

          <button
            type="button"
            onClick={() => setMarqueePaused((p) => !p)}
            aria-label={marqueePaused ? "Putar marquee fitur" : "Jeda marquee fitur"}
            className="mr-3 sm:mr-6 w-9 h-9 rounded-full glass-card flex items-center justify-center text-[#112219] hover:text-[#15803D] shrink-0"
          >
            {marqueePaused ? <Play size={13} /> : <Pause size={13} />}
          </button>
        </div>
      </div>

      {/* Section 01: 2x2 Feature Bento */}
      <section id="fitur" className="py-16 sm:py-24 px-4 sm:px-6 max-w-6xl mx-auto scroll-mt-24">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-10">
          <div>
            <p className="text-xs font-semibold tracking-widest uppercase text-[#15803D] tabular-nums">
              01 · Kemampuan Inti
            </p>
            <h2 className="font-editorial text-3xl sm:text-5xl font-normal tracking-[-0.025em] text-[#112219] mt-2">
              Dirancang untuk akurasi gizi harian
            </h2>
          </div>
          <p className="text-sm sm:text-base text-[#47554B] max-w-md">
            Setiap metrik dihitung deterministik terlebih dahulu sebelum asisten
            memberi saran menu, mengurangi halusinasi angka nutrisi.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {/* Card 1: StackedBars */}
          <article className="glass-card glass-hover rounded-[24px] p-6 sm:p-7 flex flex-col justify-between gap-6">
            <div>
              <h3 className="font-editorial text-2xl text-[#112219]">
                Analitik Kalori & Makronutrien
              </h3>
              <p className="text-sm text-[#47554B] mt-2 leading-relaxed">
                Geser atau sentuh tiap batang harian dan mingguan untuk melihat
                komposisi Protein, Karbohidrat, Lemak, dan Serat secara presisi.
              </p>
            </div>
            <div className="rounded-2xl glass-well p-4 flex justify-center overflow-x-auto">
              <StackedBars
                title="Asupan Kalori"
                unit="kkal"
                categories={["Protein", "Karbo", "Lemak", "Serat"]}
                dayLabel="Hari"
                weekLabel="Minggu"
                overLabel="Surplus"
              />
            </div>
          </article>

          {/* Card 2: ContextMeter Field */}
          <article className="glass-card glass-hover rounded-[24px] p-6 sm:p-7 flex flex-col justify-between gap-6">
            <div>
              <h3 className="font-editorial text-2xl text-[#112219]">
                Peta Anggaran Porsi Harian
              </h3>
              <p className="text-sm text-[#47554B] mt-2 leading-relaxed">
                Visualisasikan sisa anggaran kalori Anda dalam matriks titik yang
                responsif dan uji simulasi penghematan porsi makan siang.
              </p>
            </div>
            <div className="rounded-2xl glass-well p-4 flex justify-center overflow-x-auto">
              <ContextMeter
                style="Field"
                title="Matriks Kalori"
                total={1850}
                unit="kkal"
                actionLabel="Hemat Porsi"
                undoLabel="Pulihkan"
                kinds={[
                  { id: "sys", name: "Sarapan", k: 380 },
                  { id: "chat", name: "Makan Siang", k: 640 },
                  { id: "tools", name: "Camilan", k: 180 },
                  { id: "files", name: "Makan Malam", k: 420 },
                  { id: "mem", name: "Serat", k: 90 },
                ]}
              />
            </div>
          </article>

          {/* Card 3: Seek Live TKPI Search */}
          <article className="glass-card glass-hover rounded-[24px] p-6 sm:p-7 flex flex-col justify-between gap-6">
            <div>
              <h3 className="font-editorial text-2xl text-[#112219]">
                Pencarian Pangan Lokal TKPI
              </h3>
              <p className="text-sm text-[#47554B] mt-2 leading-relaxed">
                Temukan nilai energi, protein, karbohidrat, dan sumber bahan pangan
                Indonesia secara instan sebelum dicatat ke log harian.
              </p>
            </div>
            <div className="rounded-2xl glass-well p-5 flex flex-col gap-4">
              <div className="flex justify-center">
                <Seek
                  defaultOpen
                  width={260}
                  value={tkpiQuery}
                  onQueryChange={setTkpiQuery}
                  placeholder="Cari tempe, nasi, ayam..."
                />
              </div>
              <div className="space-y-2">
                {filteredFoods.length === 0 ? (
                  <p className="text-xs text-center text-[#5C6B60] py-3">
                    Tidak ada pangan cocok. Coba kata kunci &ldquo;tempe&rdquo; atau &ldquo;ikan&rdquo;.
                  </p>
                ) : (
                  filteredFoods.map((food) => (
                    <div
                      key={food.id}
                      className="px-3.5 py-2.5 rounded-xl bg-white/80 backdrop-blur-sm border border-white/85 flex items-center justify-between text-xs shadow-xs"
                    >
                      <div>
                        <span className="font-semibold text-[#112219]">{food.name}</span>
                        <span className="ml-2 text-[#5C6B60]">
                          {food.gramsDefault} g · {food.source}
                        </span>
                      </div>
                      <span className="font-semibold text-[#15803D] tabular-nums">
                        {food.kcalPer100g} kkal
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>
          </article>

          {/* Card 4: Scrub Meal Prep Scheduler */}
          <article className="glass-card glass-hover rounded-[24px] p-6 sm:p-7 flex flex-col justify-between gap-6">
            <div>
              <h3 className="font-editorial text-2xl text-[#112219]">
                Penjadwalan Meal Prep & Pengingat
              </h3>
              <p className="text-sm text-[#47554B] mt-2 leading-relaxed">
                Geser penggaris waktu untuk menjadwalkan pengingat makan malam atau
                sesi belanja bahan ke Google Calendar dan WhatsApp.
              </p>
            </div>
            <div className="rounded-2xl glass-well p-4 flex flex-col items-center gap-3">
              <Scrub
                format="24h"
                step="15"
                start={mealTimeMin}
                onMinutesChange={setMealTimeMin}
              />
              <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-white/80 backdrop-blur-sm border border-white/85 text-xs text-[#47554B] tabular-nums">
                <CalendarCheck size={14} className="text-[#15803D]" />
                <span>Pengingat terjadwal pukul {formattedMealTime} WIB</span>
              </div>
            </div>
          </article>
        </div>
      </section>

      {/* Section 02: Inspirasi Porsi Gizi Indonesia */}
      <section id="porsi" className="py-10 sm:py-14 px-4 sm:px-6 max-w-6xl mx-auto scroll-mt-24">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-8">
          <div>
            <p className="text-xs font-semibold tracking-widest uppercase text-[#15803D] tabular-nums">
              02 · Porsi Nyata Berbasis TKPI
            </p>
            <h2 className="font-editorial text-3xl sm:text-4xl font-normal tracking-[-0.02em] text-[#112219] mt-2">
              Panduan piring seimbang untuk rutinitas harian
            </h2>
          </div>
          <Link
            href="/app"
            className="text-sm font-semibold text-[#15803D] hover:underline inline-flex items-center gap-1.5 shrink-0"
          >
            <span>Lihat di Log Makan Harian</span>
            <ArrowRight size={15} />
          </Link>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {[
            {
              title: "Sarapan Tinggi Protein",
              meta: "Rolled Oats · 2 Telur Rebus · Pisang",
              kcal: "330 kkal · 20 g Protein",
              img: "/images/meal-sarapan-oats.jpg",
              alt: "Semangkuk sarapan tinggi protein dengan telur rebus, rolled oats, dan pisang kepok",
            },
            {
              title: "Makan Siang Nusantara",
              meta: "Ikan Gurame Bakar · Tempe Bacem · Sayur",
              kcal: "442 kkal · 38 g Protein",
              img: "/images/meal-siang-nusantara.jpg",
              alt: "Sepiring makan siang bergizi dengan ikan bakar, tempe bacem, sayuran kukus, dan nasi merah",
            },
            {
              title: "Meal Prep Terjadwal",
              meta: "Kangkung · Tempe · Telur · Beras Merah",
              kcal: "Siap disinkron ke Google Calendar",
              img: "/images/meal-prep-fresh.jpg",
              alt: "Bahan meal prep segar Indonesia dalam wadah kaca untuk perencanaan menu mingguan",
            },
          ].map((card) => (
            <article
              key={card.title}
              className="glass-card glass-hover rounded-[24px] p-4 flex flex-col gap-4"
            >
              <div className="glass-media relative h-48 rounded-2xl border border-white/70">
                <img
                  src={card.img}
                  alt={card.alt}
                  className="w-full h-full object-cover"
                />
                <span className="absolute bottom-3 left-3 px-3 py-1 rounded-full bg-white/80 backdrop-blur-md border border-white/90 text-[11px] font-semibold text-[#15803D] tabular-nums">
                  {card.kcal}
                </span>
              </div>
              <div className="px-1 pb-1">
                <h3 className="font-editorial text-xl text-[#112219]">{card.title}</h3>
                <p className="text-xs text-[#47554B] mt-1">{card.meta}</p>
              </div>
            </article>
          ))}
        </div>
      </section>

      {/* Section 03: Tentang Proyek, Tech Stack, & Atribusi Sumber */}
      <section id="tentang" className="py-10 sm:py-14 px-4 sm:px-6 max-w-6xl mx-auto scroll-mt-24">
        <div className="mb-8">
          <p className="text-xs font-semibold tracking-widest uppercase text-[#15803D] tabular-nums">
            03 · Tentang &amp; Atribusi Sumber
          </p>
          <h2 className="font-editorial text-3xl sm:text-4xl font-normal tracking-[-0.02em] text-[#112219] mt-2">
            Transparansi pengembang, arsitektur, dan lisensi referensi
          </h2>
          <p className="text-sm sm:text-base text-[#47554B] mt-2 max-w-3xl leading-relaxed">
            MBG (Manajemen Bobot &amp; Gizi) dikembangkan sebagai proyek aplikasi asisten gizi
            personal berbasis web dan kanal pesan, mengintegrasikan perhitungan kebutuhan energi
            deterministik, Agent Memory v2, dan orkestrasi multi-kanal.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {/* Card 1: Pengembang & Tujuan */}
          <article className="glass-card glass-hover rounded-[24px] p-6 flex flex-col justify-between gap-4">
            <div className="space-y-3">
              <p className="text-xs font-semibold uppercase tracking-wider text-[#15803D]">
                Pengembang &amp; Konteks
              </p>
              <h3 className="font-editorial text-2xl text-[#112219]">
                Kahlil Sakha &amp; Muhammad Nabil Fauzan
              </h3>
              <p className="text-sm text-[#47554B] leading-relaxed">
                Dikembangkan berdua sebagai <strong className="text-[#112219]">Project Gen AI</strong>{" "}
                (pengembangan lanjutan dari arsitektur Project_RAG) untuk menghadirkan pendamping
                diet harian yang akurat, aman secara medis, dan mudah diakses lewat Web, WhatsApp,
                dan Telegram.
              </p>
            </div>
            <div className="pt-3 border-t border-[#E2EAE3] flex flex-wrap gap-2 text-xs">
              <a
                href="https://github.com/KHLLS/Manajemen-Bobot-Gizi-MBG-"
                target="_blank"
                rel="noopener noreferrer"
                className="px-3 py-1.5 rounded-full bg-[#EBF2EC] text-[#15803D] font-semibold hover:bg-[#DCE8DF] transition-colors"
              >
                Repositori GitHub
              </a>
              <Link
                href="/privacy"
                className="px-3 py-1.5 rounded-full bg-white border border-[#E2EAE3] text-[#47554B] font-medium hover:text-[#112219]"
              >
                Privasi
              </Link>
              <Link
                href="/terms"
                className="px-3 py-1.5 rounded-full bg-white border border-[#E2EAE3] text-[#47554B] font-medium hover:text-[#112219]"
              >
                Ketentuan
              </Link>
            </div>
          </article>

          {/* Card 2: Tech Stack */}
          <article className="glass-card glass-hover rounded-[24px] p-6 space-y-3">
            <p className="text-xs font-semibold uppercase tracking-wider text-[#15803D]">
              Arsitektur &amp; Tech Stack
            </p>
            <h3 className="font-editorial text-2xl text-[#112219]">Stack Produksi</h3>
            <ul className="space-y-2 text-xs sm:text-sm text-[#47554B] leading-relaxed">
              <li>
                <strong className="text-[#112219]">Frontend:</strong> Next.js 15, React 19, TypeScript, Tailwind CSS v4 (Vercel)
              </li>
              <li>
                <strong className="text-[#112219]">Backend &amp; Agent:</strong> FastAPI, Python, LangChain, LangGraph StateGraph (Railway)
              </li>
              <li>
                <strong className="text-[#112219]">Database &amp; Auth:</strong> Supabase PostgreSQL, pgvector, Row-Level Security, Storage
              </li>
              <li>
                <strong className="text-[#112219]">Kanal &amp; Integrasi:</strong> Telegram Bot API, OpenWA Bridge, Google Calendar API v3
              </li>
            </ul>
          </article>

          {/* Card 3: Sumber Data, Referensi & Hak Cipta */}
          <article className="glass-card glass-hover rounded-[24px] p-6 space-y-3 md:col-span-2 lg:col-span-1">
            <p className="text-xs font-semibold uppercase tracking-wider text-[#15803D]">
              Sumber, Referensi &amp; Hak Cipta
            </p>
            <h3 className="font-editorial text-2xl text-[#112219]">Atribusi Terbuka</h3>
            <ul className="space-y-1.5 text-xs text-[#47554B] leading-relaxed">
              <li>
                <strong className="text-[#112219]">TKPI Indonesia (1.146 pangan):</strong>{" "}
                <a
                  href="https://github.com/intanypurbasari/food-nutrition"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[#15803D] underline"
                >
                  intanypurbasari/food-nutrition
                </a>
              </li>
              <li>
                <strong className="text-[#112219]">Referensi Pangan Global:</strong>{" "}
                <a href="https://fdc.nal.usda.gov/" target="_blank" rel="noopener noreferrer" className="text-[#15803D] underline">
                  USDA FoodData Central
                </a>{" "}
                &amp;{" "}
                <a href="https://world.openfoodfacts.org/" target="_blank" rel="noopener noreferrer" className="text-[#15803D] underline">
                  Open Food Facts
                </a>
              </li>
              <li>
                <strong className="text-[#112219]">Standar Gizi:</strong> WHO Guideline (Gula &amp; Natrium), Mifflin-St Jeor, IMT WHO Asia-Pasifik
              </li>
              <li>
                <strong className="text-[#112219]">Pustaka &amp; API:</strong> @open-wa/wa-automate, LangGraph, LangChain, Tavily, Supabase
              </li>
            </ul>
            <p className="pt-2 border-t border-[#E2EAE3] text-[11px] text-[#5C6B60] leading-relaxed">
              Seluruh antarmuka dan logika aplikasi dibuat orisinal. Merek, dataset, dan standar
              eksternal dicantumkan sebagai atribusi milik pemilik hak masing-masing. Informasi gizi
              bersifat edukatif dan bukan pengganti konsultasi medis.
            </p>
          </article>
        </div>
      </section>

      {/* Pre-Footer Split CTA */}
      <section className="py-12 sm:py-16 px-4 sm:px-6 max-w-6xl mx-auto">
        <div className="rounded-[28px] glass-dark glass-hover text-white p-8 sm:p-12 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          <div className="lg:col-span-7">
            <h2 className="font-editorial text-3xl sm:text-4xl font-normal tracking-[-0.02em] leading-tight">
              Mulai hitung target kalori dan protein ideal Anda hari ini
            </h2>
            <p className="mt-3 text-sm sm:text-base text-[#C7D8CB] max-w-xl leading-relaxed">
              Isi profil antropometri kurang dari satu menit. Dapatkan anggaran kalori
              harian, pantau log makan, dan aktifkan pengingat ke WhatsApp atau Telegram.
            </p>
          </div>
          <div className="lg:col-span-5 flex flex-col sm:flex-row lg:flex-col gap-3 lg:items-end">
            <Link
              href="/login?next=/onboarding"
              className="min-h-[48px] px-6 py-3 rounded-full bg-[#16A34A] text-white text-sm font-semibold hover:bg-[#15803D] transition-colors inline-flex items-center justify-center gap-2"
            >
              <span>Daftar Sekarang</span>
              <ArrowRight size={17} />
            </Link>
            <Link
              href="/admin"
              className="min-h-[48px] px-6 py-3 rounded-full bg-white/10 text-white border border-white/15 text-sm font-medium hover:bg-white/15 transition-colors inline-flex items-center justify-center gap-2"
            >
              <MessageSquareText size={16} />
              <span>Tinjau Panel Admin & Integrasi</span>
            </Link>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer id="kontak" className="border-t border-white/75 bg-white/55 backdrop-blur-xl py-12 px-4 sm:px-6 scroll-mt-24">
        <div className="max-w-6xl mx-auto grid grid-cols-1 md:grid-cols-12 gap-8">
          <div className="md:col-span-4">
            <p className="font-editorial text-2xl text-[#112219]">MBG</p>
            <p className="text-xs font-semibold text-[#15803D] mt-0.5">
              Manajemen Bobot &amp; Gizi
            </p>
            <p className="text-sm text-[#47554B] mt-2 leading-relaxed">
              Prototipe antarmuka asisten gizi personal dengan arsitektur hibrida
              deterministik, RAG resep Indonesia, WhatsApp, Telegram, dan Google Calendar.
            </p>
          </div>

          <div className="md:col-span-2 space-y-2 text-sm">
            <p className="font-semibold text-[#112219]">Aplikasi</p>
            <ul className="space-y-1.5 text-[#47554B]">
              <li><Link href="/login?next=/onboarding" className="hover:text-[#15803D]">Daftar &amp; Hitung Target</Link></li>
              <li><Link href="/app" className="hover:text-[#15803D]">Dashboard Harian</Link></li>
              <li><Link href="/admin" className="hover:text-[#15803D]">Admin Console</Link></li>
              <li><Link href="/privacy" className="hover:text-[#15803D]">Kebijakan Privasi</Link></li>
              <li><Link href="/terms" className="hover:text-[#15803D]">Syarat Layanan</Link></li>
            </ul>
          </div>

          <div className="md:col-span-2 space-y-2 text-sm">
            <p className="font-semibold text-[#112219]">Sumber Data</p>
            <ul className="space-y-1.5 text-[#47554B]">
              <li>TKPI Kemenkes RI</li>
              <li>USDA FoodData Central</li>
              <li>OpenFoodFacts</li>
            </ul>
          </div>

          <div className="md:col-span-4">
            <p className="font-semibold text-sm text-[#112219]">Kabar Pembaruan Dataset</p>
            <p className="text-xs text-[#5C6B60] mt-1">
              Simulasi langganan catatan rilis pembaruan indeks resep dan TKPI.
            </p>
            <form onSubmit={handleSubscribe} className="mt-3 flex gap-2">
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="nama@email.id"
                aria-label="Alamat email pembaruan"
                className="flex-1 min-h-[44px] px-3.5 rounded-xl border border-[#E2EAE3] bg-[#FAFCFA] text-sm text-[#112219]"
              />
              <button
                type="submit"
                className="min-h-[44px] px-4 rounded-xl bg-[#15803D] text-white text-sm font-medium hover:bg-[#166534] transition-colors"
              >
                Simpan
              </button>
            </form>
            {subscribed && (
              <p className="mt-2 text-xs font-medium text-[#15803D]">
                Tersimpan di prototipe lokal (tidak mengirim jaringan eksternal).
              </p>
            )}
          </div>
        </div>
      </footer>
    </div>
  );
}
