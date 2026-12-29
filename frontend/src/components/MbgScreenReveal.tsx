"use client";

import { useMemo, useState } from "react";
import {
  Activity,
  CalendarDays,
  ChevronDown,
  Database,
  LayoutDashboard,
  MessageCircle,
  type LucideIcon,
} from "lucide-react";
import { MbgLogo } from "@/components/MbgLogo";
import {
  WeightForecastChart,
  type WeightActualPoint,
  type WeightForecastPoint,
} from "@/components/WeightForecastChart";

type RevealTabId = "progres" | "dashboard" | "asisten" | "jadwal" | "tkpi";

type RevealTab = {
  id: RevealTabId;
  label: string;
  subtitle: string;
  Icon: LucideIcon;
};

const REVEAL_TABS: RevealTab[] = [
  {
    id: "progres",
    label: "Progres & Bobot",
    subtitle: "Tren timbangan · Proyeksi 12 minggu",
    Icon: Activity,
  },
  {
    id: "dashboard",
    label: "Dashboard Harian",
    subtitle: "Ringkasan kalori, makro & batas WHO",
    Icon: LayoutDashboard,
  },
  {
    id: "asisten",
    label: "Asisten MBG",
    subtitle: "Konsultasi gizi & grafik menu",
    Icon: MessageCircle,
  },
  {
    id: "jadwal",
    label: "Jadwal Makan",
    subtitle: "Sinkron Google Calendar & OpenWA",
    Icon: CalendarDays,
  },
  {
    id: "tkpi",
    label: "Dataset TKPI",
    subtitle: "Referensi pangan Kemenkes & USDA",
    Icon: Database,
  },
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
  { date: "29 Des", weight: "74,2 kg", delta: "-0,3" },
  { date: "27 Des", weight: "74,5 kg", delta: "-0,3" },
  { date: "25 Des", weight: "74,8 kg", delta: "-0,3" },
  { date: "22 Des", weight: "75,1 kg", delta: "-0,3" },
  { date: "19 Des", weight: "75,4 kg", delta: "-0,4" },
  { date: "15 Des", weight: "75,8 kg", delta: "-0,3" },
];

const DAILY_MACROS = [
  { label: "Protein", current: 112, target: 135, unit: "g", color: "#15803D" },
  { label: "Karbohidrat", current: 174, target: 230, unit: "g", color: "#0F766E" },
  { label: "Lemak", current: 48, target: 65, unit: "g", color: "#D97706" },
  { label: "Serat", current: 22, target: 28, unit: "g", color: "#2E8B57" },
];

const TODAY_MEALS = [
  { slot: "Sarapan", time: "07:05", menu: "Rolled oats, 2 telur rebus, pisang", kcal: 420 },
  { slot: "Makan Siang", time: "12:40", menu: "Dada ayam panggang, nasi merah, brokoli", kcal: 615 },
  { slot: "Camilan", time: "16:10", menu: "Tempe kukus & apel malang", kcal: 230 },
  { slot: "Makan Malam", time: "19:00", menu: "Rencana: Ikan kembung bakar & kangkung", kcal: 250 },
];

const ASSISTANT_CHART = [
  { label: "Ikan Kembung", kcal: 240, color: "#15803D" },
  { label: "Nasi Merah", kcal: 180, color: "#0F766E" },
  { label: "Tumis Kangkung", kcal: 85, color: "#2E8B57" },
];

const MEAL_SCHEDULE = [
  { time: "07:00 WIB", title: "Sarapan Tinggi Protein", budget: "450 kkal", channel: "Calendar · WA" },
  { time: "12:30 WIB", title: "Makan Siang Nusantara", budget: "700 kkal", channel: "Calendar · TG" },
  { time: "16:00 WIB", title: "Camilan Serat & Buah", budget: "250 kkal", channel: "OpenWA" },
  { time: "19:00 WIB", title: "Makan Malam Ringan", budget: "550 kkal", channel: "Calendar · WA" },
];

const TKPI_ROWS = [
  { name: "Nasi Merah Kukus", kcal: 111, macro: "2,6 / 23,5 / 0,9 g", source: "TKPI" },
  { name: "Dada Ayam Panggang", kcal: 165, macro: "31,0 / 0,0 / 3,6 g", source: "USDA" },
  { name: "Tempe Bacem", kcal: 157, macro: "14,0 / 13,5 / 5,8 g", source: "TKPI" },
  { name: "Ikan Kembung Bakar", kcal: 125, macro: "21,3 / 2,2 / 3,4 g", source: "TKPI" },
  { name: "Brokoli Kukus", kcal: 35, macro: "2,4 / 7,2 / 0,4 g", source: "TKPI" },
];

export function MbgScreenReveal() {
  const [activeTab, setActiveTab] = useState<RevealTabId>("progres");
  const [rangeDays, setRangeDays] = useState<7 | 30 | 90>(30);

  const activeMeta = useMemo(
    () => REVEAL_TABS.find((t) => t.id === activeTab) ?? REVEAL_TABS[0],
    [activeTab]
  );

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[204px_minmax(0,1fr)] gap-6 items-start">
      {/* Left Tab Rail (hermesUI Screen Reveal style) */}
      <nav
        aria-label="Pratinjau layar aplikasi MBG"
        className="flex lg:flex-col gap-1.5 overflow-x-auto pb-1 lg:pb-0 lg:pt-8"
      >
        {REVEAL_TABS.map((tab) => {
          const Icon = tab.Icon;
          const active = tab.id === activeTab;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              aria-current={active ? "page" : undefined}
              className={`shrink-0 lg:w-full min-h-[42px] px-3.5 rounded-xl flex items-center gap-2.5 text-left text-sm transition-colors ${
                active
                  ? "bg-[#EBF2EC] text-[#112219] font-semibold"
                  : "text-[#47554B] hover:bg-white/75 hover:text-[#112219] font-medium"
              }`}
            >
              <Icon
                size={16}
                strokeWidth={active ? 2.1 : 1.75}
                className={active ? "text-[#112219] shrink-0" : "text-[#5C6B60] shrink-0"}
                aria-hidden="true"
              />
              <span className="whitespace-nowrap">{tab.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Right App Window Frame */}
      <div className="min-w-0 rounded-[22px] border border-[#DCE8DF] bg-white shadow-[0_24px_60px_-24px_rgba(17,34,25,0.14)] overflow-hidden flex min-h-[490px]">
        {/* Mini Left Icon Rail */}
        <aside className="hidden sm:flex w-12 shrink-0 flex-col items-center border-r border-[#EAF0EC] bg-[#FAFCFA] py-3.5 gap-4">
          <MbgLogo size={20} className="shrink-0" />
          <div className="w-6 h-px bg-[#EAF0EC]" aria-hidden="true" />
          <div className="flex flex-col items-center gap-2">
            {REVEAL_TABS.map((tab) => {
              const Icon = tab.Icon;
              const active = tab.id === activeTab;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  title={tab.label}
                  aria-label={`Tampilkan ${tab.label}`}
                  className={`w-8 h-8 rounded-lg flex items-center justify-center transition-colors ${
                    active
                      ? "bg-[#EBF2EC] text-[#112219]"
                      : "text-[#6D7D72] hover:bg-[#F1F5F2] hover:text-[#112219]"
                  }`}
                >
                  <Icon size={15} strokeWidth={1.9} aria-hidden="true" />
                </button>
              );
            })}
          </div>
        </aside>

        {/* Main Preview Body */}
        <div className="flex-1 min-w-0 flex flex-col">
          {/* Top Breadcrumb Bar */}
          <div className="min-h-[44px] px-4 sm:px-5 py-2 border-b border-[#EAF0EC] flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex flex-wrap items-center gap-2 min-w-0">
              <span className="font-semibold text-[#112219]">{activeMeta.label}</span>
              <span className="text-[#5C6B60] truncate hidden sm:inline">
                {activeMeta.subtitle}
              </span>
            </div>
            <span className="text-[11px] font-medium text-[#5C6B60] tabular-nums shrink-0">
              Mr. owo · Target 2.150 kkal
            </span>
          </div>

          {/* Animated Tab Stage */}
          <div
            key={activeTab}
            className="flex-1 min-w-0 animate-[mbgReveal_280ms_ease-out]"
          >
            {activeTab === "progres" && (
              <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_206px] gap-4 p-4 sm:p-5 items-start">
                <div className="min-w-0">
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

                {/* Right Mini History Column (with subtle fade matching hermesUI Screen Reveal) */}
                <div className="relative rounded-xl border border-[#EAF0EC] bg-[#FAFCFA]/70 p-3.5 overflow-hidden">
                  <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-[#EAF0EC]">
                    <p className="text-xs font-semibold text-[#112219]">Riwayat</p>
                    <span className="text-[10.5px] text-[#5C6B60] tabular-nums">6 catatan</span>
                  </div>
                  <div className="mt-1.5 divide-y divide-[#EAF0EC]">
                    {WEIGH_HISTORY.map((row) => (
                      <div
                        key={row.date}
                        className="py-2 flex items-center justify-between gap-1 text-xs"
                      >
                        <span className="text-[#47554B]">{row.date}</span>
                        <div className="flex items-center gap-1.5 tabular-nums">
                          <span className="text-[10.5px] font-medium text-[#15803D]">
                            {row.delta}
                          </span>
                          <span className="font-semibold text-[#112219]">{row.weight}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                  <div
                    aria-hidden="true"
                    className="hidden xl:block pointer-events-none absolute inset-y-0 right-0 w-8 bg-gradient-to-l from-white/90 to-transparent"
                  />
                </div>
              </div>
            )}

            {activeTab === "dashboard" && (
              <div className="p-4 sm:p-5 space-y-5">
                <div className="flex flex-wrap items-end justify-between gap-2">
                  <div>
                    <h3 className="font-editorial text-2xl text-[#112219]">Halo, Mr. owo</h3>
                    <p className="text-xs text-[#5C6B60] mt-0.5">
                      Mode Defisit Terkendali · 2.150 kkal per hari
                    </p>
                  </div>
                  <span className="text-xs font-medium text-[#15803D] tabular-nums">
                    Terpakai 1.515 kkal (70%)
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="rounded-xl border border-[#EAF0EC] bg-[#FAFCFA] p-3.5">
                    <p className="text-[11px] text-[#5C6B60]">Sisa Kalori</p>
                    <p className="mt-1 text-xl font-semibold text-[#112219] tabular-nums">
                      635 <span className="text-xs font-normal text-[#5C6B60]">kkal</span>
                    </p>
                  </div>
                  <div className="rounded-xl border border-[#EAF0EC] bg-[#FAFCFA] p-3.5">
                    <p className="text-[11px] text-[#5C6B60]">Protein Harian</p>
                    <p className="mt-1 text-xl font-semibold text-[#112219] tabular-nums">
                      112 <span className="text-xs font-normal text-[#5C6B60]">/ 135 g</span>
                    </p>
                  </div>
                  <div className="rounded-xl border border-[#EAF0EC] bg-[#FAFCFA] p-3.5">
                    <p className="text-[11px] text-[#5C6B60]">Batas Gula &amp; Garam WHO</p>
                    <p className="mt-1 text-base font-semibold text-[#15803D]">
                      Aman · 18 g / 1.420 mg
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
                  <div className="md:col-span-5 rounded-xl border border-[#EAF0EC] bg-white p-4 space-y-3">
                    <p className="text-xs font-semibold text-[#112219]">Komposisi Makronutrien</p>
                    {DAILY_MACROS.map((m) => {
                      const pct = Math.min(100, Math.round((m.current / m.target) * 100));
                      return (
                        <div key={m.label} className="space-y-1">
                          <div className="flex items-center justify-between text-[11.5px]">
                            <span className="text-[#47554B]">{m.label}</span>
                            <span className="tabular-nums font-medium text-[#112219]">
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

                  <div className="md:col-span-7 rounded-xl border border-[#EAF0EC] bg-white p-4">
                    <p className="text-xs font-semibold text-[#112219] mb-2">
                      Log Makan Mr. owo Hari Ini
                    </p>
                    <div className="divide-y divide-[#EAF0EC]">
                      {TODAY_MEALS.map((meal) => (
                        <div
                          key={meal.slot}
                          className="py-2.5 flex items-center justify-between gap-3 text-xs"
                        >
                          <div className="min-w-0">
                            <p className="font-semibold text-[#112219]">
                              {meal.slot}{" "}
                              <span className="font-normal text-[#5C6B60] tabular-nums">
                                · {meal.time}
                              </span>
                            </p>
                            <p className="text-[11px] text-[#5C6B60] truncate">{meal.menu}</p>
                          </div>
                          <span className="font-semibold text-[#112219] tabular-nums shrink-0">
                            {meal.kcal} kkal
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {activeTab === "asisten" && (
              <div className="p-4 sm:p-5 space-y-4">
                <div className="flex justify-end">
                  <div className="max-w-md rounded-2xl bg-[#112219] px-4 py-2.5 text-xs sm:text-sm text-white">
                    Sisa kalori saya malam ini berapa, dan rekomendasikan menu ringan?
                  </div>
                </div>

                <div className="space-y-2.5 max-w-2xl">
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-[#DCE8DF] bg-[#FAFCFA] px-2.5 py-1 text-[11px] font-medium text-[#5C6B60] tabular-nums">
                    <Activity size={12} className="text-[#15803D]" aria-hidden="true" />
                    <span>4 langkah · 1,8d</span>
                    <ChevronDown size={12} aria-hidden="true" />
                  </span>

                  <div className="rounded-2xl border border-[#DCE8DF] bg-[#FAFCFA]/70 p-4 text-xs sm:text-sm text-[#112219] leading-relaxed">
                    Halo <strong>Mr. owo</strong>! Sisa anggaran Anda hari ini{" "}
                    <strong>635 kkal</strong> dan <strong>23 g protein</strong>. Ini rekomendasi
                    makan malam sekitar pukul 19:00 WIB (total <strong>505 kkal</strong>):
                  </div>

                  <div className="rounded-xl border border-[#DCE8DF] bg-white p-4 space-y-3">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-[#112219]">
                        Perbandingan Kalori per Menu
                      </span>
                      <span className="text-[11px] text-[#5C6B60]">TKPI Kemenkes</span>
                    </div>
                    <div className="space-y-2.5">
                      {ASSISTANT_CHART.map((bar) => (
                        <div key={bar.label} className="space-y-1">
                          <div className="flex items-center justify-between text-xs">
                            <span className="text-[#47554B]">{bar.label}</span>
                            <span className="font-semibold tabular-nums text-[#112219]">
                              {bar.kcal} kkal
                            </span>
                          </div>
                          <div className="h-3 rounded-md bg-[#EEF5F0] overflow-hidden">
                            <div
                              className="h-full rounded-md"
                              style={{
                                width: `${Math.round((bar.kcal / 260) * 100)}%`,
                                backgroundColor: bar.color,
                              }}
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {activeTab === "jadwal" && (
              <div className="p-4 sm:p-5 space-y-4">
                <div>
                  <h3 className="font-editorial text-2xl text-[#112219]">
                    Jadwal Makan Mr. owo
                  </h3>
                  <p className="text-xs text-[#5C6B60] mt-0.5">
                    Pengingat otomatis disinkronkan ke Google Calendar, WhatsApp OpenWA, dan Telegram.
                  </p>
                </div>

                <ol className="relative ml-2 border-l border-[#15803D]/30 pl-4 space-y-3">
                  {MEAL_SCHEDULE.map((item) => (
                    <li key={item.time} className="relative">
                      <span
                        aria-hidden="true"
                        className="absolute -left-[21px] top-3.5 h-2.5 w-2.5 rounded-full border-2 border-white bg-[#15803D]"
                      />
                      <div className="rounded-xl border border-[#EAF0EC] bg-[#FAFCFA] px-4 py-3 flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <span className="text-[11px] font-semibold text-[#15803D] tabular-nums">
                            {item.time}
                          </span>
                          <p className="text-sm font-semibold text-[#112219]">{item.title}</p>
                        </div>
                        <div className="text-right text-xs">
                          <p className="font-semibold text-[#112219] tabular-nums">{item.budget}</p>
                          <p className="text-[11px] text-[#5C6B60]">{item.channel}</p>
                        </div>
                      </div>
                    </li>
                  ))}
                </ol>
              </div>
            )}

            {activeTab === "tkpi" && (
              <div className="p-4 sm:p-5 space-y-4">
                <div className="flex flex-wrap items-end justify-between gap-2">
                  <div>
                    <h3 className="font-editorial text-2xl text-[#112219]">
                      Referensi Pangan Lokal TKPI
                    </h3>
                    <p className="text-xs text-[#5C6B60] mt-0.5">
                      1.146 item bahan makanan Indonesia per 100 g untuk pencarian deterministik.
                    </p>
                  </div>
                  <span className="text-[11px] text-[#5C6B60]">TKPI &amp; USDA FoodData</span>
                </div>

                <div className="overflow-x-auto rounded-xl border border-[#EAF0EC]">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="border-b border-[#EAF0EC] bg-[#FAFCFA] text-[#5C6B60]">
                        <th className="px-3.5 py-2.5 font-semibold">Bahan Pangan</th>
                        <th className="px-3.5 py-2.5 font-semibold">Energi</th>
                        <th className="px-3.5 py-2.5 font-semibold">P / K / L</th>
                        <th className="px-3.5 py-2.5 font-semibold text-right">Sumber</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#EAF0EC]">
                      {TKPI_ROWS.map((row) => (
                        <tr key={row.name} className="hover:bg-[#FAFCFA]">
                          <td className="px-3.5 py-2.5 font-semibold text-[#112219]">
                            {row.name}
                          </td>
                          <td className="px-3.5 py-2.5 tabular-nums text-[#112219]">
                            {row.kcal} kkal
                          </td>
                          <td className="px-3.5 py-2.5 tabular-nums text-[#47554B]">
                            {row.macro}
                          </td>
                          <td className="px-3.5 py-2.5 text-right text-[#15803D] font-medium">
                            {row.source}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      <style jsx>{`
        @keyframes mbgReveal {
          from {
            opacity: 0;
            transform: translateY(6px);
          }
          to {
            opacity: 1;
            transform: translateY(0);
          }
        }
      `}</style>
    </div>
  );
}
