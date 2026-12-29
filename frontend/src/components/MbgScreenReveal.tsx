"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  ArrowUp,
  Calculator,
  CalendarDays,
  ChevronDown,
  PanelRight,
  Plus,
  Search,
  LayoutDashboard,
  MessageCircle,
  type LucideIcon,
} from "lucide-react";
import { MbgLogo } from "@/components/MbgLogo";
import { MbgChatVisualCard } from "@/components/MbgChatVisualCard";
import { FrostCloud } from "@/components/ui/frost-cloud";
import {
  WeightForecastChart,
  type WeightActualPoint,
  type WeightForecastPoint,
} from "@/components/WeightForecastChart";
import type { MbgChatVisual } from "@/lib/mbg-chat-visuals";

type RevealTabId = "progres" | "dashboard" | "asisten" | "jadwal" | "profil";

type RevealTab = {
  id: RevealTabId;
  label: string;
  Icon: LucideIcon;
};

const REVEAL_TABS: RevealTab[] = [
  { id: "progres", label: "Progres & Bobot", Icon: Activity },
  { id: "dashboard", label: "Dashboard Harian", Icon: LayoutDashboard },
  { id: "asisten", label: "Asisten MBG", Icon: MessageCircle },
  { id: "jadwal", label: "Jadwal Makan", Icon: CalendarDays },
  { id: "profil", label: "Profil & Target", Icon: Calculator },
];

const ACTUAL_BY_RANGE: Record<7 | 30 | 90, WeightActualPoint[]> = {
  7: [
    { label: "23 Des", weight: 74.9, ma: 75.0 },
    { label: "25 Des", weight: 74.7, ma: 74.8 },
    { label: "27 Des", weight: 74.5, ma: 74.6 },
    { label: "29 Des", weight: 74.2, ma: 74.4 },
  ],
  30: [
    { label: "01 Des", weight: 76.1, ma: 76.1 },
    { label: "08 Des", weight: 75.6, ma: 75.7 },
    { label: "15 Des", weight: 75.2, ma: 75.3 },
    { label: "22 Des", weight: 74.8, ma: 74.9 },
    { label: "29 Des", weight: 74.2, ma: 74.4 },
  ],
  90: [
    { label: "Okt", weight: 78.6, ma: 78.6 },
    { label: "Nov", weight: 76.8, ma: 77.0 },
    { label: "08 Des", weight: 75.6, ma: 75.7 },
    { label: "22 Des", weight: 74.8, ma: 74.9 },
    { label: "29 Des", weight: 74.2, ma: 74.4 },
  ],
};

const FORECAST_PTS: WeightForecastPoint[] = [
  { label: "29 Des", weight: 74.2 },
  { label: "+4 Mg", weight: 72.5 },
  { label: "+8 Mg", weight: 70.9 },
  { label: "+12 Mg", weight: 69.4 },
];

const WEIGH_HISTORY = [
  { date: "29 Des", weight: "74,2 kg", delta: "-0,3 kg", note: "Pagi sebelum sarapan" },
  { date: "27 Des", weight: "74,5 kg", delta: "-0,3 kg", note: "Pagi sebelum sarapan" },
  { date: "25 Des", weight: "74,8 kg", delta: "-0,3 kg", note: "Sesuai target defisit" },
  { date: "22 Des", weight: "75,1 kg", delta: "-0,3 kg", note: "Rutin mingguan" },
  { date: "19 Des", weight: "75,4 kg", delta: "-0,4 kg", note: "Latihan kardio 3x" },
  { date: "15 Des", weight: "75,8 kg", delta: "-0,3 kg", note: "Pagi sebelum sarapan" },
  { date: "12 Des", weight: "76,1 kg", delta: "-0,2 kg", note: "Awal program Mr. owo" },
];

const DAILY_MACROS = [
  { label: "Protein", current: 112, target: 135, unit: "g", color: "#15803D" },
  { label: "Karbohidrat", current: 174, target: 230, unit: "g", color: "#0F766E" },
  { label: "Lemak", current: 48, target: 65, unit: "g", color: "#D97706" },
  { label: "Serat", current: 22, target: 28, unit: "g", color: "#2E8B57" },
];

const TODAY_MEALS = [
  { slot: "Sarapan", time: "07:05 WIB", menu: "Rolled oats, 2 telur rebus, pisang kepok", kcal: 420 },
  { slot: "Makan Siang", time: "12:40 WIB", menu: "Dada ayam panggang 150 g, nasi merah, brokoli", kcal: 615 },
  { slot: "Camilan", time: "16:10 WIB", menu: "Tempe kukus 80 g & apel malang", kcal: 230 },
  { slot: "Makan Malam", time: "19:00 WIB", menu: "Rencana: Ikan kembung bakar & tumis kangkung", kcal: 250 },
];

const ASSISTANT_HISTORY = [
  { title: "Sisa kalori makan malam...", time: "29 Des, 18:10", active: true },
  { title: "Alternatif pengganti nasi", time: "28 Des, 12:30", active: false },
  { title: "Menu tinggi protein hemat", time: "27 Des, 19:05", active: false },
  { title: "Jadwal pengingat makan", time: "26 Des, 08:20", active: false },
];

const ASSISTANT_VISUAL: MbgChatVisual = {
  kind: "analyst",
  title: "Perbandingan Kalori per Menu",
  items: [
    { label: "Ikan Kembung", value: 240, valueText: "240 kkal", unit: "kkal", color: "#15803D" },
    { label: "Nasi Merah", value: 180, valueText: "180 kkal", unit: "kkal", color: "#0F766E" },
    { label: "Tumis Kangkung", value: 85, valueText: "85 kkal", unit: "kkal", color: "#2E8B57" },
  ],
  total: 505,
  sources: ["TKPI Kemenkes", "USDA / Profil Harian"],
  followUps: [],
};

const MEAL_SCHEDULE = [
  { time: "07:00 WIB", title: "Sarapan Tinggi Protein", menu: "Oats, 2 telur rebus, pisang", budget: "450 kkal", sync: "Google Calendar · OpenWA" },
  { time: "12:30 WIB", title: "Makan Siang Nusantara", menu: "Dada ayam, nasi merah, brokoli", budget: "700 kkal", sync: "Google Calendar · Telegram" },
  { time: "16:00 WIB", title: "Camilan Serat & Buah", menu: "Tempe kukus & apel malang", budget: "250 kkal", sync: "OpenWA" },
  { time: "19:00 WIB", title: "Makan Malam Ringan", menu: "Ikan kembung bakar & kangkung", budget: "550 kkal", sync: "Google Calendar · OpenWA" },
];

const ACTIVITY_LEVELS = [
  { id: "sedentary", label: "Sedentary", desc: "Kerja meja, minim olahraga", factor: "x1.2", active: false },
  { id: "light", label: "Aktivitas Ringan", desc: "Olahraga 1-3x/minggu", factor: "x1.375", active: false },
  { id: "moderate", label: "Aktivitas Sedang", desc: "Olahraga teratur 3-5x/minggu", factor: "x1.55", active: true },
  { id: "active", label: "Aktif", desc: "Latihan intens 6-7x/minggu", factor: "x1.725", active: false },
];

export function MbgScreenReveal() {
  const [activeTab, setActiveTab] = useState<RevealTabId>("progres");
  const [rangeDays, setRangeDays] = useState<7 | 30 | 90>(30);
  const [filmState, setFilmState] = useState<"wait" | "run" | "done">("wait");
  const windowRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = windowRef.current;
    if (!el) return;
    if (
      typeof window === "undefined" ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches ||
      !("IntersectionObserver" in window)
    ) {
      setFilmState("done");
      return;
    }

    let timer = 0;
    const io = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        io.disconnect();
        setFilmState("run");
        timer = window.setTimeout(() => setFilmState("done"), 2150);
      },
      { threshold: 0.2 }
    );
    io.observe(el);
    return () => {
      io.disconnect();
      window.clearTimeout(timer);
    };
  }, []);

  const handleSelectTab = (id: RevealTabId) => {
    if (filmState !== "done") setFilmState("done");
    setActiveTab(id);
  };

  const activeMeta = useMemo(
    () => REVEAL_TABS.find((t) => t.id === activeTab) ?? REVEAL_TABS[0],
    [activeTab]
  );

  return (
    <div className={`mbg-sr-root ${filmState === "run" ? "is-film-run" : ""} ${filmState === "wait" ? "is-film-wait" : ""}`}>
      <div className="mbg-sr-lib">
        {/* Left Tab Rail (exact hermesUI .lp-lib__side / .lp-lib__menu) */}
        <div className="mbg-sr-side">
          <nav
            role="tablist"
            aria-label="Pratinjau layar aplikasi MBG"
            aria-orientation="vertical"
            className="mbg-sr-menu"
          >
            {REVEAL_TABS.map((tab) => {
              const Icon = tab.Icon;
              const active = tab.id === activeTab;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => handleSelectTab(tab.id)}
                  className="mbg-sr-tab"
                >
                  <Icon size={15} strokeWidth={active ? 2 : 1.7} aria-hidden="true" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        {/* Right Full-Width Fade Window (exact hermesUI .lp-screens__window / __frame / __view) */}
        <div className="mbg-sr-body">
          <div ref={windowRef} className="mbg-sr-window">
            <div className="mbg-sr-frame">
              <div key={activeTab} className="mbg-sr-view" role="tabpanel" aria-label={activeMeta.label}>
                {/* Authentic Collapsed MBG AppShellSidebar Rail */}
                <aside className="w-14 shrink-0 border-r border-[#E2EAE3] bg-[#F7FBF8] flex flex-col items-center py-4 gap-5">
                  <div className="mbg-sr-rail-item" style={{ ["--ri" as string]: 0 }}>
                    <MbgLogo size={22} />
                  </div>
                  <div className="w-6 h-px bg-[#DCE8DF]" aria-hidden="true" />
                  <div className="flex flex-col items-center gap-2">
                    {REVEAL_TABS.map((tab, idx) => {
                      const Icon = tab.Icon;
                      const active = tab.id === activeTab;
                      return (
                        <button
                          key={tab.id}
                          type="button"
                          onClick={() => handleSelectTab(tab.id)}
                          title={tab.label}
                          aria-label={tab.label}
                          style={{ ["--ri" as string]: idx + 1 }}
                          className={`mbg-sr-rail-item w-9 h-9 rounded-xl flex items-center justify-center transition-colors ${
                            active
                              ? "bg-[#112219] text-white"
                              : "text-[#5C6B60] hover:bg-[#EBF2EC] hover:text-[#112219]"
                          }`}
                        >
                          <Icon size={16} strokeWidth={1.9} aria-hidden="true" />
                        </button>
                      );
                    })}
                  </div>
                </aside>

                {/* Native 1104px MBG App Screen Content */}
                <div className="flex-1 min-w-0 bg-[#FAFCFA]">
                  {/* TAB 1: PROGRES & BOBOT (1:1 /app/progres) */}
                  {activeTab === "progres" && (
                    <div className="p-5 space-y-3.5">
                      <header className="mbg-sr-title flex items-end justify-between gap-4 border-b border-[#EAF0EC] pb-3">
                        <div>
                          <p className="text-[11px] font-semibold uppercase tracking-widest text-[#15803D]">
                            Progres &amp; Proyeksi Bobot
                          </p>
                          <h3 className="font-editorial text-[28px] leading-tight text-[#112219] mt-0.5">
                            Progres Berat Badan Mr. owo
                          </h3>
                        </div>
                        <p className="text-xs text-[#5C6B60] tabular-nums">
                          Target 70,0 kg · Laju -0,45 kg/minggu
                        </p>
                      </header>

                      <div className="grid grid-cols-12 gap-5 items-start">
                        <div className="mbg-sr-rise col-span-8 min-w-0" style={{ ["--si" as string]: 0 }}>
                          <WeightForecastChart
                            title="Proyeksi Berat Mr. owo 2026"
                            actualPts={ACTUAL_BY_RANGE[rangeDays]}
                            forecastPts={FORECAST_PTS}
                            targetWeightKg={70.0}
                            currentWeightKg={74.2}
                            weeklyRateKg={-0.45}
                            rangeDays={rangeDays}
                            onRangeChange={setRangeDays}
                          />
                        </div>

                        <div className="mbg-sr-rise col-span-4 space-y-4" style={{ ["--si" as string]: 1 }}>
                          <div className="rounded-2xl border border-[#DCE8DF] bg-white p-4">
                            <div className="flex items-center justify-between pb-3 border-b border-[#EAF0EC]">
                              <p className="text-sm font-semibold text-[#112219]">
                                Riwayat Timbangan
                              </p>
                              <span className="text-[11px] text-[#5C6B60] tabular-nums">
                                Mr. owo · 7 catatan
                              </span>
                            </div>
                            <div className="divide-y divide-[#F0F4F1]">
                              {WEIGH_HISTORY.map((row) => (
                                <div
                                  key={row.date}
                                  className="py-2.5 flex items-center justify-between gap-2 text-xs"
                                >
                                  <div className="min-w-0">
                                    <p className="font-medium text-[#112219]">{row.date}</p>
                                    <p className="text-[11px] text-[#5C6B60] truncate">{row.note}</p>
                                  </div>
                                  <div className="text-right tabular-nums shrink-0">
                                    <p className="font-semibold text-[#112219]">{row.weight}</p>
                                    <p className="text-[10.5px] font-medium text-[#15803D]">
                                      {row.delta}
                                    </p>
                                  </div>
                                </div>
                              ))}
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* TAB 2: DASHBOARD HARIAN (1:1 /app) */}
                  {activeTab === "dashboard" && (
                    <div className="p-6 space-y-5">
                      <header className="flex items-center justify-between gap-4 border-b border-[#EAF0EC] pb-4">
                        <div>
                          <p className="text-[11px] font-semibold uppercase tracking-widest text-[#15803D]">
                            Workspace Gizi Harian
                          </p>
                          <h3 className="font-editorial text-[32px] leading-tight text-[#112219] mt-0.5">
                            Halo, Mr. owo
                          </h3>
                          <p className="text-xs text-[#47554B] mt-1 tabular-nums">
                            Anggaran 2.150 kkal · Protein target 135 g · Tanpa pantangan alergi
                          </p>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="inline-flex items-center gap-1.5 h-9 px-3 rounded-full bg-white border border-[#DCE8DF] text-xs font-medium text-[#112219] tabular-nums">
                            <CalendarDays size={13} className="text-[#15803D]" aria-hidden="true" />
                            <span>29 Des 2026</span>
                          </span>
                          <span className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-full bg-white border border-[#DCE8DF] text-xs text-[#5C6B60] w-44">
                            <Search size={13} aria-hidden="true" />
                            <span>Cari menu TKPI...</span>
                          </span>
                          <span className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-full bg-[#15803D] text-white text-xs font-semibold">
                            <Plus size={13} aria-hidden="true" />
                            <span>Catat Cepat</span>
                          </span>
                        </div>
                      </header>

                      <div className="grid grid-cols-4 gap-3.5">
                        {[
                          { label: "Kalori Masuk", value: "1.515", unit: "kkal", sub: "70% dari target 2.150 kkal" },
                          { label: "Sisa Anggaran", value: "635", unit: "kkal", sub: "Mode Defisit Terkendali" },
                          { label: "Protein Harian", value: "112", unit: "/ 135 g", sub: "83% target otot terpenuhi" },
                          { label: "Batas WHO", value: "Aman", unit: "", sub: "Gula 18 g · Natrium 1.420 mg" },
                        ].map((kpi) => (
                          <div key={kpi.label} className="rounded-2xl border border-[#DCE8DF] bg-white p-4">
                            <p className="text-xs text-[#5C6B60]">{kpi.label}</p>
                            <p className="mt-1.5 text-2xl font-semibold text-[#112219] tabular-nums">
                              {kpi.value}{" "}
                              {kpi.unit && (
                                <span className="text-xs font-normal text-[#5C6B60]">{kpi.unit}</span>
                              )}
                            </p>
                            <p className="mt-1 text-[11px] text-[#5C6B60]">{kpi.sub}</p>
                          </div>
                        ))}
                      </div>

                      <div className="grid grid-cols-12 gap-5">
                        <div className="col-span-7 rounded-2xl border border-[#DCE8DF] bg-white p-5">
                          <div className="flex items-center justify-between pb-3 border-b border-[#EAF0EC]">
                            <h4 className="font-editorial text-xl text-[#112219]">
                              Log Makan Hari Ini
                            </h4>
                            <span className="text-xs text-[#5C6B60] tabular-nums">
                              4 waktu makan · Mr. owo
                            </span>
                          </div>
                          <div className="divide-y divide-[#F0F4F1]">
                            {TODAY_MEALS.map((meal) => (
                              <div key={meal.slot} className="py-3 flex items-center justify-between gap-4">
                                <div>
                                  <p className="text-sm font-semibold text-[#112219]">
                                    {meal.slot}{" "}
                                    <span className="text-xs font-normal text-[#5C6B60] tabular-nums">
                                      · {meal.time}
                                    </span>
                                  </p>
                                  <p className="text-xs text-[#5C6B60] mt-0.5">{meal.menu}</p>
                                </div>
                                <span className="text-sm font-semibold text-[#112219] tabular-nums shrink-0">
                                  {meal.kcal} kkal
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>

                        <div className="col-span-5 rounded-2xl border border-[#DCE8DF] bg-white p-5 space-y-4">
                          <h4 className="font-editorial text-xl text-[#112219]">
                            Komposisi Makronutrien
                          </h4>
                          <div className="space-y-3">
                            {DAILY_MACROS.map((m) => {
                              const pct = Math.min(100, Math.round((m.current / m.target) * 100));
                              return (
                                <div key={m.label} className="space-y-1">
                                  <div className="flex items-center justify-between text-xs">
                                    <span className="text-[#47554B]">{m.label}</span>
                                    <span className="tabular-nums font-semibold text-[#112219]">
                                      {m.current} / {m.target} {m.unit}
                                    </span>
                                  </div>
                                  <div className="h-2 rounded-full bg-[#EEF5F0] overflow-hidden">
                                    <div
                                      className="h-full rounded-full"
                                      style={{ width: `${pct}%`, backgroundColor: m.color }}
                                    />
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* TAB 3: ASISTEN MBG (1:1 /app/asisten double sidebar) */}
                  {activeTab === "asisten" && (
                    <div className="flex min-h-[540px]">
                      {/* Sub-Sidebar */}
                      <div className="w-56 shrink-0 border-r border-[#DCE8DF] bg-white/80 p-3.5 flex flex-col justify-between">
                        <div className="space-y-3">
                          <div className="flex items-center gap-2">
                            <div className="w-7 h-7 shrink-0 flex items-center justify-center overflow-hidden">
                              <FrostCloud background={false} followPointer={false} color="green" className="w-7 h-7" />
                            </div>
                            <span className="text-xs font-semibold text-[#112219] whitespace-nowrap">Asisten MBG</span>
                          </div>
                          <div className="h-8 px-2.5 rounded-lg bg-[#15803D] text-white text-xs font-semibold flex items-center gap-1.5">
                            <Plus size={13} aria-hidden="true" />
                            <span>Chat Baru</span>
                          </div>
                          <div className="space-y-1">
                            <p className="px-1 text-[10px] font-semibold uppercase tracking-wider text-[#5C6B60]">
                              Riwayat Chat (4)
                            </p>
                            {ASSISTANT_HISTORY.map((item) => (
                              <div
                                key={item.title}
                                className={`px-2.5 py-2 rounded-lg text-xs border ${
                                  item.active
                                    ? "bg-[#EBF2EC] border-[#15803D]/30 text-[#112219] font-semibold"
                                    : "bg-transparent border-transparent text-[#47554B]"
                                }`}
                              >
                                <p className="truncate">{item.title}</p>
                                <p className="text-[10px] text-[#5C6B60] font-normal mt-0.5 tabular-nums">
                                  {item.time}
                                </p>
                              </div>
                            ))}
                          </div>
                        </div>

                        <div className="h-9 px-2.5 rounded-lg border border-[#DCE8DF] bg-white flex items-center justify-between text-xs text-[#112219]">
                          <span className="inline-flex items-center gap-1.5">
                            <PanelRight size={13} className="text-[#15803D]" aria-hidden="true" />
                            <span>Proses Run</span>
                          </span>
                          <span className="tabular-nums text-[11px] font-semibold text-[#5C6B60]">4</span>
                        </div>
                      </div>

                      {/* Main Chat Thread */}
                      <div className="flex-1 min-w-0 bg-gradient-to-br from-[#F1F9F3] via-[#FAFCFA] to-[#E6F2EA] p-6 flex flex-col justify-between gap-4">
                        <div className="space-y-4">
                          <div className="flex justify-end">
                            <div className="rounded-2xl bg-[#112219] text-white px-4 py-2.5 text-xs">
                              Berapa sisa kalori dan protein Mr. owo malam ini, lalu rekomendasikan menu?
                            </div>
                          </div>

                          <div className="flex items-start gap-2.5 max-w-[740px]">
                            <div className="w-8 h-8 shrink-0 mt-0.5 flex items-center justify-center overflow-hidden">
                              <FrostCloud background={false} followPointer={false} color="green" className="w-8 h-8" />
                            </div>
                            <div className="flex-1 min-w-0 space-y-2">
                              <span className="inline-flex items-center gap-1.5 rounded-full bg-white px-2.5 py-1 text-[11px] font-medium text-[#5C6B60] border border-[#DCE8DF] tabular-nums">
                                <Activity size={12} className="text-[#15803D]" aria-hidden="true" />
                                <span>4 langkah · 1,8d</span>
                                <ChevronDown size={12} aria-hidden="true" />
                              </span>
                              <div className="rounded-2xl border border-[#DCE8DF] bg-white/95 p-3.5 text-xs text-[#112219] leading-relaxed">
                                Halo <strong>Mr. owo</strong>! Sisa anggaran Anda hari ini{" "}
                                <strong>635 kkal</strong> dan <strong>23 g protein</strong>. Berikut
                                rekomendasi makan malam sekitar 19:00 WIB (total{" "}
                                <strong>505 kkal</strong>):
                              </div>
                              <MbgChatVisualCard visual={ASSISTANT_VISUAL} />
                            </div>
                          </div>
                        </div>

                        <div className="rounded-2xl border border-[#DCE8DF] bg-white px-4 py-2.5 flex items-center justify-between text-xs text-[#8A998E]">
                          <span>Balas pesan atau kirim foto makanan...</span>
                          <span className="w-7 h-7 rounded-lg bg-[#15803D] text-white flex items-center justify-center">
                            <ArrowUp size={14} aria-hidden="true" />
                          </span>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* TAB 4: JADWAL MAKAN (1:1 /app/jadwal) */}
                  {activeTab === "jadwal" && (
                    <div className="p-6 space-y-5">
                      <header className="flex items-end justify-between gap-4 border-b border-[#EAF0EC] pb-4">
                        <div>
                          <p className="text-[11px] font-semibold uppercase tracking-widest text-[#15803D]">
                            Jadwal &amp; Pengingat
                          </p>
                          <h3 className="font-editorial text-[32px] leading-tight text-[#112219] mt-0.5">
                            Jadwal Makan Mr. owo
                          </h3>
                        </div>
                        <span className="text-xs font-medium text-[#15803D]">
                          Google Calendar · OpenWA · Telegram aktif
                        </span>
                      </header>

                      <div className="grid grid-cols-2 gap-4">
                        {MEAL_SCHEDULE.map((item) => (
                          <div
                            key={item.time}
                            className="rounded-2xl border border-[#DCE8DF] bg-white p-5 space-y-2"
                          >
                            <div className="flex items-center justify-between text-xs">
                              <span className="font-semibold text-[#15803D] tabular-nums">
                                {item.time}
                              </span>
                              <span className="font-semibold text-[#112219] tabular-nums">
                                {item.budget}
                              </span>
                            </div>
                            <p className="text-base font-semibold text-[#112219]">{item.title}</p>
                            <p className="text-xs text-[#5C6B60]">{item.menu}</p>
                            <p className="pt-2 border-t border-[#F0F4F1] text-[11px] text-[#5C6B60]">
                              Kanal pengingat: {item.sync}
                            </p>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* TAB 5: PROFIL & TARGET (1:1 /onboarding) */}
                  {activeTab === "profil" && (
                    <div className="p-6 space-y-5">
                      <header className="flex items-end justify-between gap-4 border-b border-[#EAF0EC] pb-4">
                        <div>
                          <p className="text-[11px] font-semibold uppercase tracking-widest text-[#15803D]">
                            Onboarding Profil &amp; Kebutuhan Kalori
                          </p>
                          <h3 className="font-editorial text-[32px] leading-tight text-[#112219] mt-0.5">
                            Profil &amp; Target Mr. owo
                          </h3>
                        </div>
                        <span className="text-xs text-[#5C6B60] tabular-nums">
                          Mifflin-St Jeor Deterministik
                        </span>
                      </header>

                      <div className="grid grid-cols-12 gap-5">
                        <div className="col-span-7 rounded-2xl border border-[#DCE8DF] bg-white p-5 space-y-4">
                          <div className="grid grid-cols-4 gap-3 text-xs">
                            {[
                              { label: "Nama", value: "Mr. owo" },
                              { label: "Usia", value: "27 thn" },
                              { label: "Berat", value: "74,2 kg" },
                              { label: "Tinggi", value: "175 cm" },
                            ].map((f) => (
                              <div key={f.label} className="rounded-xl border border-[#E2EAE3] bg-[#FAFCFA] p-3">
                                <p className="text-[10.5px] text-[#5C6B60]">{f.label}</p>
                                <p className="mt-1 font-semibold text-[#112219] tabular-nums">{f.value}</p>
                              </div>
                            ))}
                          </div>

                          <div className="space-y-2">
                            <p className="text-xs font-semibold text-[#112219]">
                              Tingkat Aktivitas Mingguan
                            </p>
                            <div className="grid grid-cols-2 gap-2.5">
                              {ACTIVITY_LEVELS.map((act) => (
                                <div
                                  key={act.id}
                                  className={`p-3 rounded-xl border flex items-center justify-between text-xs ${
                                    act.active
                                      ? "bg-[#112219] text-white border-[#112219]"
                                      : "bg-[#FAFCFA] text-[#112219] border-[#E2EAE3]"
                                  }`}
                                >
                                  <div>
                                    <p className="font-semibold">{act.label}</p>
                                    <p className={`text-[10.5px] ${act.active ? "text-[#C7D8CB]" : "text-[#5C6B60]"}`}>
                                      {act.desc}
                                    </p>
                                  </div>
                                  <span className={`font-semibold tabular-nums ${act.active ? "text-[#86EFAC]" : "text-[#15803D]"}`}>
                                    {act.factor}
                                  </span>
                                </div>
                              ))}
                            </div>
                          </div>
                        </div>

                        <div className="col-span-5 rounded-2xl border border-[#DCE8DF] bg-white p-5 space-y-3">
                          <p className="text-xs font-semibold text-[#112219]">
                            Rekomendasi Otomatis (IMT 24,2 · Normal Ideal)
                          </p>
                          <p className="text-xs text-[#47554B] leading-relaxed">
                            Rentang berat ideal Mr. owo berada di <strong>60-74 kg</strong>. Target
                            defisit terkendali <strong>2.150 kkal/hari</strong> dengan{" "}
                            <strong>135 g protein</strong> untuk menurunkan sekitar 0,45 kg/minggu.
                          </p>
                          <div className="space-y-2 pt-2">
                            {[
                              { label: "Defisit / Turun BB", desc: "Defisit terkendali ~0,5 kg/minggu", active: true },
                              { label: "Maintenance", desc: "Pertahankan berat & komposisi tubuh", active: false },
                              { label: "Surplus / Naik BB", desc: "Surplus bertahap untuk massa otot", active: false },
                            ].map((g) => (
                              <div
                                key={g.label}
                                className={`p-3 rounded-xl border text-xs ${
                                  g.active
                                    ? "bg-[#EBF2EC] border-[#15803D] text-[#112219]"
                                    : "bg-white border-[#E2EAE3] text-[#47554B]"
                                }`}
                              >
                                <p className="font-semibold text-[#112219]">{g.label}</p>
                                <p className="text-[11px] text-[#5C6B60]">{g.desc}</p>
                              </div>
                            ))}
                          </div>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      <style jsx>{`
        .mbg-sr-lib {
          display: grid;
          grid-template-columns: 176px minmax(0, 1fr);
          gap: 0 40px;
          align-items: start;
        }
        .mbg-sr-side {
          align-self: stretch;
        }
        .mbg-sr-menu {
          position: sticky;
          top: 92px;
          display: flex;
          flex-direction: column;
          gap: 2px;
        }
        .mbg-sr-tab {
          height: 34px;
          padding: 0 10px;
          border: 0;
          border-radius: 8px;
          background: transparent;
          color: #5c6b60;
          font-size: 13px;
          font-weight: 500;
          display: flex;
          align-items: center;
          gap: 8px;
          text-align: left;
          white-space: nowrap;
          cursor: pointer;
          transition: background-color 160ms ease, color 160ms ease;
        }
        .mbg-sr-tab:hover {
          background: rgba(235, 242, 236, 0.55);
          color: #112219;
        }
        .mbg-sr-tab[aria-selected="true"] {
          background: #ebf2ec;
          color: #112219;
          font-weight: 600;
        }
        .mbg-sr-body {
          min-width: 0;
        }
        .mbg-sr-window {
          height: 620px;
          margin: -40px 0 0 -40px;
          padding: 40px 0 0 40px;
          overflow: hidden;
          -webkit-mask-image: linear-gradient(90deg, #000 72%, transparent 99%),
            linear-gradient(#000 74%, transparent 99%);
          -webkit-mask-composite: source-in;
          mask-image: linear-gradient(90deg, #000 72%, transparent 99%),
            linear-gradient(#000 74%, transparent 99%);
          mask-composite: intersect;
        }
        .mbg-sr-frame {
          width: max-content;
          border-radius: 12px;
          border: 1px solid rgba(17, 34, 25, 0.09);
          background: #ffffff;
          overflow: hidden;
          transform-origin: 0 0;
          box-shadow: 0 1px 2px rgba(0, 0, 0, 0.04),
            0 8px 24px -6px rgba(0, 0, 0, 0.08),
            0 24px 56px -12px rgba(0, 0, 0, 0.08);
        }
        .mbg-sr-view {
          width: 1160px;
          display: flex;
          min-height: 570px;
          animation: mbgSrTabIn 0.42s cubic-bezier(0.22, 1, 0.36, 1) both;
        }
        .is-film-wait .mbg-sr-frame {
          opacity: 0;
          transform: scale(1.38);
          filter: blur(4px);
        }
        .is-film-run .mbg-sr-frame {
          animation: mbgSrCamera 2.1s cubic-bezier(0.22, 1, 0.36, 1) both;
        }
        .is-film-run .mbg-sr-rail-item {
          animation: mbgSrRail 0.55s cubic-bezier(0.22, 1, 0.36, 1) both;
          animation-delay: calc(0.18s + var(--ri, 0) * 0.065s);
        }
        .is-film-run .mbg-sr-title {
          animation: mbgSrTitle 0.65s cubic-bezier(0.22, 1, 0.36, 1) 0.32s both;
        }
        .is-film-run .mbg-sr-rise {
          animation: mbgSrRise 0.72s cubic-bezier(0.22, 1, 0.36, 1) both;
          animation-delay: calc(0.48s + var(--si, 0) * 0.14s);
        }
        @keyframes mbgSrCamera {
          0% {
            opacity: 0;
            transform: scale(1.38);
            filter: blur(4px);
          }
          18% {
            opacity: 1;
            filter: blur(1px);
          }
          48% {
            transform: scale(1.18);
            filter: blur(0);
          }
          100% {
            opacity: 1;
            transform: scale(1);
            filter: blur(0);
          }
        }
        @keyframes mbgSrRail {
          0% {
            opacity: 0;
            transform: translateX(-14px);
          }
          70% {
            opacity: 1;
            transform: translateX(2px);
          }
          100% {
            opacity: 1;
            transform: translateX(0);
          }
        }
        @keyframes mbgSrTitle {
          from {
            opacity: 0;
            filter: blur(3px);
            transform: translateX(-10px);
          }
          to {
            opacity: 1;
            filter: blur(0);
            transform: translateX(0);
          }
        }
        @keyframes mbgSrRise {
          from {
            opacity: 0;
            filter: blur(2px);
            transform: translateY(14px);
          }
          to {
            opacity: 1;
            filter: blur(0);
            transform: translateY(0);
          }
        }
        @keyframes mbgSrTabIn {
          from {
            opacity: 0;
            transform: translateY(6px);
          }
          to {
            opacity: 1;
            transform: translateY(0);
          }
        }
        @media (max-width: 1024px) {
          .mbg-sr-lib {
            grid-template-columns: minmax(0, 1fr);
            gap: 16px;
          }
          .mbg-sr-menu {
            position: static;
            flex-direction: row;
            overflow-x: auto;
            padding-bottom: 4px;
          }
          .mbg-sr-window {
            height: 440px;
            margin: -16px -16px 0;
            padding: 16px 0 0 16px;
            -webkit-mask-image: linear-gradient(90deg, #000 58%, transparent 99%),
              linear-gradient(#000 56%, transparent 99%);
            mask-image: linear-gradient(90deg, #000 58%, transparent 99%),
              linear-gradient(#000 56%, transparent 99%);
          }
          .mbg-sr-view {
            width: 920px;
            transform: scale(0.76);
            transform-origin: 0 0;
          }
        }
      `}</style>
    </div>
  );
}
