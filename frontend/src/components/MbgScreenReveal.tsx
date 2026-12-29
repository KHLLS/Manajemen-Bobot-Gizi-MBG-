"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  ArrowRight,
  ArrowUp,
  Calculator,
  CalendarClock,
  CalendarDays,
  Camera,
  Check,
  ChevronDown,
  ChevronRight,
  Clock,
  Database,
  Droplets,
  Globe,
  Info,
  LayoutDashboard,
  LogOut,
  Mail,
  MessageCircle,
  PanelRight,
  Plus,
  RefreshCw,
  Scale,
  Search,
  Send,
  Settings,
  ShieldCheck,
  SlidersHorizontal,
  Utensils,
  type LucideIcon,
} from "lucide-react";
import { LagoonGradient } from "@/components/LagoonGradient";
import { MbgLogo } from "@/components/MbgLogo";
import { ICONS } from "@/components/MbgStackDiagram";
import { FrostCloud } from "@/components/ui/frost-cloud";
import {
  WeightForecastChart,
  type WeightActualPoint,
  type WeightForecastPoint,
} from "@/components/WeightForecastChart";

type RevealTabId =
  | "dashboard"
  | "progres"
  | "profil"
  | "jadwal"
  | "asisten"
  | "akun";

type RevealTab = {
  id: RevealTabId;
  label: string;
  Icon: LucideIcon;
};

// Exact order from AppShellSidebar.tsx
const REVEAL_TABS: RevealTab[] = [
  { id: "dashboard", label: "Dashboard Harian", Icon: LayoutDashboard },
  { id: "progres", label: "Progres & Bobot", Icon: Activity },
  { id: "profil", label: "Ubah Profil & Target", Icon: Calculator },
  { id: "jadwal", label: "Jadwal Makan", Icon: CalendarDays },
  { id: "asisten", label: "Asisten MBG", Icon: MessageCircle },
  { id: "akun", label: "Pengaturan Akun", Icon: Settings },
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
  { label: "+4 Mg", weight: 72.4 },
  { label: "+8 Mg", weight: 70.6 },
  { label: "+12 Mg", weight: 68.8 },
];

const DASHBOARD_MACROS = [
  { label: "Protein", current: 112, target: 135, unit: "g", color: "#15803D" },
  { label: "Karbohidrat", current: 174, target: 230, unit: "g", color: "#4D7C0F" },
  { label: "Lemak", current: 48, target: 65, unit: "g", color: "#B45309" },
  { label: "Gula (WHO)", current: 18, target: 50, unit: "g", color: "#15803D" },
  { label: "Garam/Natrium", current: 1420, target: 2000, unit: "mg", color: "#0F766E" },
  { label: "Serat (WHO)", current: 22, target: 28, unit: "g", color: "#15803D" },
];

const MINI_TREND_BARS = [
  { h1: 18, h2: 12, h3: 8 },
  { h1: 24, h2: 14, h3: 10 },
  { h1: 20, h2: 16, h3: 7 },
  { h1: 26, h2: 15, h3: 9 },
  { h1: 22, h2: 13, h3: 11 },
  { h1: 14, h2: 10, h3: 6 },
];

const SIMULATION_MODES = [
  { label: "Sesuai Pola Aktual", sub: "-500 kkal/hari", active: true },
  { label: "Defisit Terkendali", sub: "-500 kkal/hari", active: false },
  { label: "Defisit Ringan", sub: "-300 kkal/hari", active: false },
  { label: "Maintenance", sub: "0 kkal/hari", active: false },
  { label: "Surplus Massa Otot", sub: "+300 kkal/hari", active: false },
];

const ACTIVITY_LEVELS = [
  { label: "Sedentary", desc: "Kerja meja, minim olahraga", factor: "x1.2", active: false },
  { label: "Aktivitas Ringan", desc: "Jalan santai / olahraga 1-3x/minggu", factor: "x1.375", active: false },
  { label: "Aktivitas Sedang", desc: "Olahraga teratur 3-5x/minggu", factor: "x1.55", active: true },
  { label: "Aktif", desc: "Latihan intens 6-7x/minggu", factor: "x1.725", active: false },
];

const SCHEDULE_SLOTS = [
  { title: "Sarapan Tinggi Protein", meta: "Pukul 07:30 WIB · 25% anggaran", selected: false },
  { title: "Makan Siang Nusantara", meta: "Pukul 12:30 WIB · 35% anggaran", selected: false },
  { title: "Camilan Sore", meta: "Pukul 16:00 WIB · 10% anggaran", selected: false },
  { title: "Makan Malam Seimbang", meta: "Pukul 19:00 WIB · 30% anggaran", selected: true },
];

const ASSISTANT_HISTORY = [
  { title: "Chat Baru", meta: "29 Des, 10:49 · 0 pesan", active: true },
  { title: "Berapa sisa kalori dan prote...", meta: "28 Des, 15:23 · 1 pesan", active: false },
  { title: "Berikan alternatif karbohidr...", meta: "27 Des, 02:13 · 1 pesan", active: false },
  { title: "Catat makan siang saya: na...", meta: "27 Des, 01:33 · 1 pesan", active: false },
];

const QUICK_ADD_ITEMS = [
  "Alpukat Segar",
  "Apel Merah",
  "Bayam Rebus",
  "Brokoli Kukus",
];

const RULER_TICKS = Array.from({ length: 21 }, (_, i) => i);

export function MbgScreenReveal() {
  const [activeTab, setActiveTab] = useState<RevealTabId>("dashboard");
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
    <div
      className={`mbg-sr-root ${filmState === "run" ? "is-film-run" : ""} ${
        filmState === "wait" ? "is-film-wait" : ""
      }`}
    >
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
              <div
                key={activeTab}
                className="mbg-sr-view"
                role="tabpanel"
                aria-label={activeMeta.label}
              >
                {/* Authentic Collapsed MBG AppShellSidebar Rail (matches Image 1 & Image 7) */}
                <aside className="w-14 shrink-0 border-r border-[#DCE8DF] bg-[#F7FBF8] flex flex-col items-center py-3.5 justify-between">
                  <div className="flex flex-col items-center gap-3">
                    <div className="mbg-sr-rail-item" style={{ ["--ri" as string]: 0 }}>
                      <MbgLogo size={22} />
                    </div>
                    <span
                      className="w-7 h-7 rounded-lg border border-[#DCE8DF] bg-white text-[#5C6B60] flex items-center justify-center"
                      aria-hidden="true"
                    >
                      <ChevronRight size={13} />
                    </span>
                    <div className="flex flex-col items-center gap-1.5 pt-1">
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
                                ? "bg-[#112219] text-white shadow-sm"
                                : "text-[#5C6B60] hover:bg-[#EBF2EC] hover:text-[#112219]"
                            }`}
                          >
                            <Icon size={16} strokeWidth={1.85} aria-hidden="true" />
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <span
                    className="w-9 h-9 rounded-xl border border-[#DCE8DF] bg-white text-[#5C6B60] flex items-center justify-center"
                    aria-hidden="true"
                  >
                    <LogOut size={15} />
                  </span>
                </aside>

                {/* Native 1104px MBG App Screen Content */}
                <div className="flex-1 min-w-0 bg-[#EDF7F0]">
                  {/* TAB 1: DASHBOARD HARIAN (1:1 Image 2) */}
                  {activeTab === "dashboard" && (
                    <div className="p-5 space-y-4">
                      <header className="mbg-sr-title flex items-center justify-between gap-4">
                        <div>
                          <p className="text-[10.5px] font-semibold uppercase tracking-widest text-[#15803D]">
                            WORKSPACE GIZI HARIAN
                          </p>
                          <h3 className="font-editorial text-[30px] leading-tight text-[#112219]">
                            Halo, Mr. owo
                          </h3>
                          <p className="text-xs text-[#47554B] mt-0.5 tabular-nums">
                            Anggaran 2.150 kkal · Protein target 135 g · Tanpa pantangan alergi
                          </p>
                        </div>
                        <div className="flex items-center gap-2.5 shrink-0">
                          <span className="inline-flex items-center gap-2 h-9 px-3 rounded-full bg-white border border-[#DCE8DF] text-xs font-medium text-[#112219] tabular-nums">
                            <CalendarDays size={13} className="text-[#15803D]" aria-hidden="true" />
                            <span>12/29/2026</span>
                          </span>
                          <span className="w-9 h-9 rounded-full bg-white border border-[#DCE8DF] flex items-center justify-center text-[#47554B]">
                            <Search size={14} aria-hidden="true" />
                          </span>
                          <span className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-full bg-white border border-[#DCE8DF] text-xs font-semibold text-[#112219]">
                            <Plus size={13} aria-hidden="true" />
                            <span>Catat Cepat</span>
                          </span>
                        </div>
                      </header>

                      {/* Top 3-column bento matching Image 2 */}
                      <div className="grid grid-cols-3 gap-4 items-stretch">
                        {/* Card 1: Kalori Terpakai & Porsi Waktu Makan */}
                        <div
                          className="mbg-sr-rise rounded-2xl border border-[#DCE8DF] bg-white p-4 flex flex-col justify-between gap-3"
                          style={{ ["--si" as string]: 0 }}
                        >
                          <div className="flex items-center gap-3.5">
                            <div className="relative w-16 h-16 shrink-0">
                              <svg viewBox="0 0 64 64" className="w-full h-full -rotate-90" aria-hidden="true">
                                <circle cx="32" cy="32" r="26" fill="none" stroke="#EAF0EC" strokeWidth="6" />
                                <circle
                                  cx="32"
                                  cy="32"
                                  r="26"
                                  fill="none"
                                  stroke="#15803D"
                                  strokeWidth="6"
                                  strokeLinecap="round"
                                  strokeDasharray="163.36"
                                  strokeDashoffset="49"
                                />
                              </svg>
                              <span className="absolute inset-0 flex items-center justify-center text-xs font-bold text-[#112219] tabular-nums">
                                70%
                              </span>
                            </div>
                            <div className="min-w-0">
                              <p className="text-[10px] font-semibold uppercase tracking-wider text-[#5C6B60]">
                                KALORI TERPAKAI
                              </p>
                              <p className="text-xl font-bold text-[#112219] tabular-nums leading-tight mt-0.5">
                                1.515 kkal
                              </p>
                              <p className="text-[11px] font-medium text-[#15803D] mt-0.5 tabular-nums">
                                Sisa 635 kkal hari ini
                              </p>
                            </div>
                          </div>

                          <div className="space-y-2">
                            <p className="text-xs font-medium text-[#112219]">Porsi Waktu Makan</p>
                            <p className="text-2xl font-bold text-[#112219] tabular-nums leading-none">
                              1.515{" "}
                              <span className="text-xs font-normal text-[#5C6B60]">
                                dari 2.150 kkal
                              </span>
                            </p>
                            <div className="h-5 rounded-md overflow-hidden flex gap-0.5 bg-[#EAF0EC]">
                              <div className="h-full bg-[#15803D]" style={{ width: "26%" }} />
                              <div className="h-full bg-[#D97706]" style={{ width: "20%" }} />
                              <div className="h-full bg-[#2E8B57]" style={{ width: "24%" }} />
                              <div className="h-full bg-[#86C59C]" style={{ width: "10%" }} />
                              <div className="h-full bg-[#E5EEE8]" style={{ width: "20%" }} />
                            </div>
                            <div className="flex flex-wrap gap-1.5 pt-0.5 text-[10.5px] text-[#47554B]">
                              {[
                                { label: "Sisa Kalori", color: "#E5EEE8" },
                                { label: "Sarapan", color: "#D97706" },
                                { label: "Makan Siang", color: "#15803D" },
                                { label: "Camilan", color: "#2E8B57" },
                                { label: "Makan Malam", color: "#86C59C" },
                              ].map((chip) => (
                                <span
                                  key={chip.label}
                                  className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-[#F5F9F6] border border-[#E4EEE7]"
                                >
                                  <span
                                    className="w-2 h-2 rounded-[2px] shrink-0"
                                    style={{ backgroundColor: chip.color }}
                                  />
                                  <span>{chip.label}</span>
                                </span>
                              ))}
                            </div>
                          </div>
                        </div>

                        {/* Card 2: Progres Nutrisi & Hidrasi */}
                        <div
                          className="mbg-sr-rise rounded-2xl border border-[#DCE8DF] bg-white p-4 flex flex-col justify-between gap-2.5"
                          style={{ ["--si" as string]: 1 }}
                        >
                          <div>
                            <p className="text-[10px] font-semibold uppercase tracking-wider text-[#5C6B60]">
                              MAKRONUTRIEN &amp; AIR
                            </p>
                            <h4 className="font-editorial text-lg text-[#112219] leading-tight">
                              Progres Nutrisi
                            </h4>
                          </div>

                          <div className="space-y-1.5">
                            {DASHBOARD_MACROS.map((m) => {
                              const pct = Math.min(100, Math.round((m.current / m.target) * 100));
                              return (
                                <div key={m.label} className="space-y-0.5">
                                  <div className="flex items-center justify-between text-[11px]">
                                    <span className="font-medium text-[#112219]">{m.label}</span>
                                    <span className="tabular-nums text-[#47554B]">
                                      <strong className="text-[#112219]">{m.current}</strong> /{" "}
                                      {m.target} {m.unit}
                                    </span>
                                  </div>
                                  <div className="h-1.5 rounded-full bg-[#EDF3EE] overflow-hidden">
                                    <div
                                      className="h-full rounded-full"
                                      style={{ width: `${pct}%`, backgroundColor: m.color }}
                                    />
                                  </div>
                                </div>
                              );
                            })}
                          </div>

                          <div className="rounded-xl bg-[#F4F9F5] border border-[#E4EEE7] px-3 py-2 flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2 min-w-0">
                              <Droplets size={14} className="text-[#15803D] shrink-0" aria-hidden="true" />
                              <div className="leading-tight">
                                <p className="text-[11px] font-semibold text-[#112219] tabular-nums">
                                  1.75 L / 2.5 L
                                </p>
                                <p className="text-[10px] text-[#5C6B60]">Hidrasi harian</p>
                              </div>
                            </div>
                            <span className="px-2 py-1 rounded-lg bg-white border border-[#DCE8DF] text-[10.5px] font-semibold text-[#112219] tabular-nums">
                              +250 ml
                            </span>
                          </div>
                        </div>

                        {/* Card 3: Tren Asupan 20 Hari & Timbangan Terbaru */}
                        <div
                          className="mbg-sr-rise rounded-2xl border border-[#DCE8DF] bg-white p-4 flex flex-col justify-between gap-3"
                          style={{ ["--si" as string]: 2 }}
                        >
                          <div className="space-y-2">
                            <div className="flex items-center justify-between gap-2">
                              <p className="text-xs font-semibold text-[#112219]">
                                Tren Asupan 20 Hari
                              </p>
                              <div className="inline-flex rounded-full bg-[#F1F6F2] p-0.5 text-[10.5px]">
                                <span className="px-2 py-0.5 text-[#5C6B60]">Hari</span>
                                <span className="px-2 py-0.5 rounded-full bg-white text-[#112219] font-semibold shadow-xs">
                                  Minggu
                                </span>
                              </div>
                            </div>
                            <p className="text-2xl font-bold text-[#112219] tabular-nums leading-none">
                              14.820{" "}
                              <span className="text-xs font-normal text-[#5C6B60]">kkal</span>
                            </p>
                          </div>

                          <div className="space-y-1.5">
                            <div className="h-24 border-b border-[#EAF0EC] flex items-end justify-end gap-2 px-2 pb-1">
                              {MINI_TREND_BARS.map((bar, i) => (
                                <div key={i} className="w-2.5 flex flex-col gap-0.5 items-stretch">
                                  <div
                                    className="rounded-xs bg-[#B45309]"
                                    style={{ height: `${bar.h3}px` }}
                                  />
                                  <div
                                    className="rounded-xs bg-[#4D7C0F]"
                                    style={{ height: `${bar.h2}px` }}
                                  />
                                  <div
                                    className="rounded-xs bg-[#15803D]"
                                    style={{ height: `${bar.h1}px` }}
                                  />
                                </div>
                              ))}
                            </div>
                            <div className="flex items-center justify-between text-[10px] text-[#5C6B60] tabular-nums">
                              <span>12 Agu</span>
                              <span>29 Des</span>
                            </div>
                          </div>

                          <div className="pt-2 border-t border-[#EAF0EC] flex items-center justify-between gap-2">
                            <div className="min-w-0 leading-tight">
                              <p className="text-[10.5px] text-[#5C6B60]">
                                Timbangan Terbaru{" "}
                                <span className="font-semibold text-[#15803D]">
                                  Grafik &amp; Forecast
                                </span>
                              </p>
                              <p className="text-xs font-semibold text-[#112219] tabular-nums mt-0.5">
                                74.2 kg (6 catatan)
                              </p>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <span className="h-7 w-11 px-2 rounded-lg border border-[#DCE8DF] bg-[#FAFCFA] text-[11px] text-[#8A998E] flex items-center">
                                kg
                              </span>
                              <span className="h-7 px-2.5 rounded-lg bg-[#7CB68E] text-white text-[11px] font-semibold flex items-center">
                                Catat
                              </span>
                            </div>
                          </div>
                        </div>
                      </div>

                      {/* Bottom 7/5 Grid matching Image 2 */}
                      <div className="grid grid-cols-12 gap-4 items-start">
                        <div className="col-span-7 rounded-2xl border border-[#DCE8DF] bg-white p-4 space-y-3">
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <h4 className="font-editorial text-xl text-[#112219] leading-tight">
                                Log Makan Hari Ini
                              </h4>
                              <p className="text-[11px] text-[#5C6B60]">
                                Ketik menu sendiri, unggah foto makanan, atau pilih menu cepat di bawah.
                              </p>
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5 text-[11px]">
                            {["Semua", "Sarapan", "Makan Siang", "Camilan", "Makan Malam"].map(
                              (slot, idx) => (
                                <span
                                  key={slot}
                                  className={`px-2.5 py-1 rounded-lg font-medium ${
                                    idx === 0
                                      ? "bg-white border border-[#DCE8DF] text-[#112219] font-semibold shadow-2xs"
                                      : "text-[#5C6B60]"
                                  }`}
                                >
                                  {slot}
                                </span>
                              )
                            )}
                          </div>

                          <div className="rounded-xl border border-[#E4EEE7] bg-[#FAFCFA] p-3 space-y-2.5">
                            <div className="flex items-center justify-between gap-2">
                              <p className="text-[11.5px] font-semibold text-[#112219]">
                                Catat Makanan Sendiri / Foto
                              </p>
                              <div className="inline-flex items-center gap-1 rounded-lg bg-[#EFF5F0] p-0.5 text-[10.5px]">
                                <span className="px-2 py-0.5 rounded-md bg-white text-[#112219] font-semibold inline-flex items-center gap-1">
                                  <Utensils size={11} aria-hidden="true" />
                                  <span>Ketik Makanan</span>
                                </span>
                                <span className="px-2 py-0.5 text-[#5C6B60] inline-flex items-center gap-1">
                                  <Camera size={11} aria-hidden="true" />
                                  <span>Upload Foto</span>
                                </span>
                              </div>
                            </div>

                            <div className="grid grid-cols-12 gap-2 text-[11px]">
                              <div className="col-span-8 h-8 px-2.5 rounded-lg border border-[#DCE8DF] bg-white text-[#8A998E] flex items-center truncate">
                                Mis. Telur balado 2 sama nasi uduk 2 sendok nasi
                              </div>
                              <div className="col-span-4 h-8 px-2.5 rounded-lg border border-[#DCE8DF] bg-white text-[#8A998E] flex items-center">
                                Auto
                              </div>
                            </div>

                            <div className="grid grid-cols-12 gap-2 text-[11px]">
                              <div className="col-span-4 h-8 px-2.5 rounded-lg border border-[#DCE8DF] bg-white text-[#112219] font-semibold flex items-center justify-between">
                                <span className="text-[#5C6B60]">-</span>
                                <span>1x</span>
                                <span className="text-[#5C6B60]">+</span>
                              </div>
                              <div className="col-span-5 h-8 px-2.5 rounded-lg border border-[#DCE8DF] bg-white text-[#112219] flex items-center justify-between">
                                <span>Makan Siang</span>
                                <ChevronDown size={12} className="text-[#5C6B60]" aria-hidden="true" />
                              </div>
                              <div className="col-span-3 h-8 rounded-lg bg-[#5A9E72] text-white font-semibold flex items-center justify-center">
                                Catat
                              </div>
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5 text-[10.5px] text-[#47554B]">
                            <span className="text-[#5C6B60]">Tambah cepat:</span>
                            {QUICK_ADD_ITEMS.map((item) => (
                              <span
                                key={item}
                                className="px-2 py-0.5 rounded-full border border-[#DCE8DF] bg-white text-[#112219] font-medium"
                              >
                                + {item}
                              </span>
                            ))}
                          </div>
                        </div>

                        <div className="col-span-5 space-y-3">
                          <div className="rounded-2xl border border-[#DCE8DF] bg-white p-4 space-y-2.5">
                            <div>
                              <p className="text-[10px] font-semibold uppercase tracking-wider text-[#15803D]">
                                TARGET PERILAKU HARIAN
                              </p>
                              <h4 className="font-editorial text-lg text-[#112219] leading-tight">
                                Checklist Kebiasaan Baik
                              </h4>
                            </div>
                            <div className="space-y-2 text-xs">
                              <div className="flex items-center gap-2 text-[#8A998E] line-through">
                                <span className="w-4 h-4 rounded-sm bg-[#112219] text-white flex items-center justify-center shrink-0">
                                  <Check size={11} />
                                </span>
                                <span>Sarapan tinggi protein (&gt;= 15g)</span>
                              </div>
                              <div className="flex items-center gap-2 text-[#112219]">
                                <span className="w-4 h-4 rounded-sm border border-[#C6D5CA] shrink-0" />
                                <span>Minum 2.5 L air putih</span>
                              </div>
                              <div className="flex items-center gap-2 text-[#112219]">
                                <span className="w-4 h-4 rounded-sm border border-[#C6D5CA] shrink-0" />
                                <span>Makan malam &lt;= 19:00 WIB</span>
                              </div>
                            </div>
                          </div>

                          <div className="rounded-2xl border border-[#DCE8DF] bg-white px-4 py-3 flex items-center justify-between gap-3">
                            <div className="flex items-center gap-2.5 min-w-0">
                              <CalendarDays size={15} className="text-[#15803D] shrink-0" aria-hidden="true" />
                              <div className="min-w-0">
                                <p className="text-xs font-semibold text-[#112219]">
                                  Jadwal Makan &amp; Calendar
                                </p>
                                <p className="text-[10.5px] text-[#5C6B60] truncate">
                                  Atur jam pengingat harian ke Google Calendar
                                </p>
                              </div>
                            </div>
                            <ArrowRight size={14} className="text-[#5C6B60] shrink-0" aria-hidden="true" />
                          </div>

                          <div className="rounded-2xl border border-[#DCE8DF] bg-white px-4 py-3 flex items-center justify-between gap-3">
                            <div className="flex items-center gap-2.5 min-w-0">
                              <MessageCircle size={15} className="text-[#15803D] shrink-0" aria-hidden="true" />
                              <div className="min-w-0">
                                <p className="text-xs font-semibold text-[#112219]">
                                  Asisten MBG (WA &amp; Telegram)
                                </p>
                                <p className="text-[10.5px] text-[#5C6B60] truncate">
                                  Tanya rekomendasi menu dari sisa kalori Anda
                                </p>
                              </div>
                            </div>
                            <ArrowRight size={14} className="text-[#5C6B60] shrink-0" aria-hidden="true" />
                          </div>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* TAB 2: PROGRES & BOBOT (1:1 Image 3) */}
                  {activeTab === "progres" && (
                    <div className="p-5 space-y-4">
                      <header className="flex items-end justify-between gap-4">
                        <div>
                          <p className="text-[10.5px] font-semibold uppercase tracking-widest text-[#15803D]">
                            MONITORING BOBOT &amp; PROYEKSI
                          </p>
                          <h3 className="font-editorial text-[30px] leading-tight text-[#112219]">
                            Progres Berat Badan
                          </h3>
                          <p className="text-xs text-[#47554B]">
                            Pantau rata-rata 7 hari dan estimasi pencapaian target berbasis tren nyata &amp; neraca kalori.
                          </p>
                        </div>
                        <div className="inline-flex items-center gap-1 rounded-full bg-white border border-[#DCE8DF] p-1 text-xs shrink-0">
                          {([7, 30, 90] as const).map((d) => (
                            <button
                              key={d}
                              type="button"
                              onClick={() => setRangeDays(d)}
                              className={`px-3 py-1 rounded-full font-medium transition-colors ${
                                rangeDays === d
                                  ? "bg-[#112219] text-white"
                                  : "text-[#47554B] hover:text-[#112219]"
                              }`}
                            >
                              {d} Hari
                            </button>
                          ))}
                        </div>
                      </header>

                      {/* 4 KPI cards matching Image 3 */}
                      <div className="grid grid-cols-4 gap-3">
                        {[
                          { label: "BERAT TERKINI", value: "74.2 kg", sub: "-1.9 kg (30 hari)", accent: false },
                          { label: "IMT ASIA-PASIFIK", value: "24.2", sub: "Normal (Ideal 18.5-24.9)", accent: false },
                          { label: "LAJU FORECAST", value: "-0.45 kg/mg", sub: "-500 kkal/hari", accent: false },
                          { label: "ESTIMASI TARGET", value: "9 Minggu", sub: "Est. 02 Mar · Mr. owo", accent: true },
                        ].map((kpi) => (
                          <div key={kpi.label} className="rounded-2xl border border-[#DCE8DF] bg-white p-3.5">
                            <div className="flex items-center justify-between">
                              <p className="text-[10px] font-semibold uppercase tracking-wider text-[#5C6B60]">
                                {kpi.label}
                              </p>
                              <Info size={12} className="text-[#8A998E]" aria-hidden="true" />
                            </div>
                            <p
                              className={`mt-1.5 text-xl font-bold tabular-nums ${
                                kpi.accent ? "text-[#15803D]" : "text-[#112219]"
                              }`}
                            >
                              {kpi.value}
                            </p>
                            <p className="mt-0.5 text-[11px] text-[#5C6B60] tabular-nums">{kpi.sub}</p>
                          </div>
                        ))}
                      </div>

                      {/* 8/4 split matching Image 3 */}
                      <div className="grid grid-cols-12 gap-4 items-start">
                        <div className="col-span-8 min-w-0">
                          <WeightForecastChart
                            title="Kurva Bobot & Forecast 12 Minggu"
                            actualPts={ACTUAL_BY_RANGE[rangeDays]}
                            forecastPts={FORECAST_PTS}
                            targetWeightKg={70.0}
                            currentWeightKg={74.2}
                            weeklyRateKg={-0.45}
                            rangeDays={rangeDays}
                            onRangeChange={setRangeDays}
                          />
                        </div>

                        <div className="col-span-4 space-y-3">
                          <div className="rounded-2xl border border-[#DCE8DF] bg-white p-4 space-y-2.5">
                            <div>
                              <h4 className="font-editorial text-lg text-[#112219]">
                                Simulasi Pola Kalori
                              </h4>
                              <p className="text-[11px] text-[#5C6B60]">
                                Pilih pola defisit/surplus untuk melihat dampak proyeksi 12 minggu ke depan.
                              </p>
                            </div>
                            <div className="rounded-xl border border-[#E4EEE7] divide-y divide-[#F0F4F1] overflow-hidden">
                              {SIMULATION_MODES.map((m) => (
                                <div
                                  key={m.label}
                                  className={`px-3 py-2 flex items-center gap-2.5 text-xs ${
                                    m.active ? "bg-[#F5F9F6]" : "bg-white"
                                  }`}
                                >
                                  <span
                                    className={`w-3.5 h-3.5 rounded-full border flex items-center justify-center shrink-0 ${
                                      m.active ? "border-[#15803D]" : "border-[#C6D5CA]"
                                    }`}
                                  >
                                    {m.active && <span className="w-2 h-2 rounded-full bg-[#15803D]" />}
                                  </span>
                                  <div className="leading-tight">
                                    <p className="font-semibold text-[#112219] text-[11.5px]">{m.label}</p>
                                    <p className="text-[10px] text-[#5C6B60] tabular-nums">{m.sub}</p>
                                  </div>
                                </div>
                              ))}
                            </div>
                          </div>

                          <div className="rounded-2xl border border-[#DCE8DF] bg-white p-4 space-y-2">
                            <div className="flex items-center gap-2">
                              <Scale size={14} className="text-[#15803D]" aria-hidden="true" />
                              <h4 className="font-editorial text-base text-[#112219]">
                                Catat Timbangan
                              </h4>
                            </div>
                            <div className="h-8 px-3 rounded-lg border border-[#DCE8DF] bg-[#FAFCFA] text-[11px] text-[#8A998E] flex items-center">
                              Berat badan (kg), mis. 74.0
                            </div>
                            <div className="h-8 rounded-lg bg-[#7CB68E] text-white text-xs font-semibold flex items-center justify-center">
                              Simpan Timbangan
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* TAB 3: UBAH PROFIL & TARGET (1:1 Images 4 & 5) */}
                  {activeTab === "profil" && (
                    <div className="p-5 space-y-4">
                      <header className="flex items-start justify-between gap-4">
                        <div className="max-w-[680px]">
                          <p className="text-[10.5px] font-semibold uppercase tracking-widest text-[#15803D]">
                            ONBOARDING PROFIL &amp; KEBUTUHAN KALORI
                          </p>
                          <h3 className="font-editorial text-[30px] leading-tight text-[#112219]">
                            Hitung anggaran gizi harian Anda
                          </h3>
                          <p className="text-xs text-[#47554B] mt-0.5">
                            Sesuaikan data tubuh dan tujuan diet. Kalkulator langsung menghitung BMR (Mifflin-St Jeor), TDEE, dan target makronutrien secara deterministik.
                          </p>
                        </div>
                        <div className="rounded-2xl border border-[#DCE8DF] bg-white px-3.5 py-2.5 text-center shrink-0">
                          <div className="flex items-center justify-center gap-1.5 mb-1">
                            <span className="w-2 h-2 rounded-full bg-[#112219]" />
                            <span className="w-6 h-1.5 rounded-full bg-[#DCE8DF]" />
                            <span className="w-1.5 h-1.5 rounded-full bg-[#DCE8DF]" />
                            <span className="w-1.5 h-1.5 rounded-full bg-[#DCE8DF]" />
                          </div>
                          <p className="text-[10.5px] text-[#47554B]">
                            Tahap 2/4: <strong className="text-[#112219]">Antropometri</strong>
                          </p>
                        </div>
                      </header>

                      <div className="grid grid-cols-12 gap-4 items-start">
                        <div className="col-span-7 space-y-3">
                          <div className="rounded-2xl border border-[#DCE8DF] bg-white p-4 space-y-2.5">
                            <h4 className="font-editorial text-lg text-[#112219]">
                              1. Profil Dasar &amp; Jenis Kelamin
                            </h4>
                            <div className="grid grid-cols-2 gap-3 text-xs">
                              <div>
                                <p className="text-[11px] font-medium text-[#47554B] mb-1">
                                  Nama Panggilan
                                </p>
                                <div className="h-9 px-3 rounded-xl border border-[#DCE8DF] bg-[#FAFCFA] text-[#112219] font-medium flex items-center">
                                  Mr. owo
                                </div>
                              </div>
                              <div>
                                <p className="text-[11px] font-medium text-[#47554B] mb-1">
                                  Jenis Kelamin
                                </p>
                                <div className="grid grid-cols-2 gap-1.5 h-9 p-1 rounded-xl border border-[#DCE8DF] bg-[#F4F9F5]">
                                  <span className="rounded-lg bg-white text-[#112219] font-semibold flex items-center justify-center gap-1.5 text-[11px]">
                                    <span className="w-2.5 h-2.5 rounded-full border-2 border-[#15803D]" />
                                    Laki-laki
                                  </span>
                                  <span className="text-[#5C6B60] flex items-center justify-center text-[11px]">
                                    Perempuan
                                  </span>
                                </div>
                              </div>
                            </div>
                          </div>

                          <div className="rounded-2xl border border-[#DCE8DF] bg-white p-4 space-y-2.5">
                            <div className="flex items-center justify-between">
                              <h4 className="font-editorial text-lg text-[#112219]">
                                2. Antropometri Tubuh
                              </h4>
                              <span className="text-[10.5px] text-[#5C6B60]">Ketik angka langsung</span>
                            </div>
                            <div className="grid grid-cols-3 gap-2.5 text-xs">
                              {[
                                { label: "Usia", value: "27", unit: "tahun", hint: "Rentang 10 - 110 tahun" },
                                { label: "Berat Badan", value: "74", unit: "kg", hint: "Rentang 25 - 300 kg" },
                                { label: "Tinggi Badan", value: "175", unit: "cm", hint: "Rentang 90 - 250 cm" },
                              ].map((f) => (
                                <div key={f.label} className="rounded-xl border border-[#E4EEE7] bg-[#FAFCFA] p-2.5">
                                  <p className="text-[10.5px] font-medium text-[#47554B]">{f.label}</p>
                                  <div className="mt-1.5 flex items-center gap-1.5">
                                    <span className="h-7 px-2.5 rounded-lg border border-[#DCE8DF] bg-white font-semibold text-[#112219] tabular-nums flex items-center flex-1">
                                      {f.value}
                                    </span>
                                    <span className="text-[10.5px] text-[#5C6B60]">{f.unit}</span>
                                  </div>
                                  <p className="mt-1 text-[9.5px] text-[#8A998E]">{f.hint}</p>
                                </div>
                              ))}
                            </div>
                          </div>

                          <div className="rounded-2xl border border-[#DCE8DF] bg-white p-4 space-y-2.5">
                            <h4 className="font-editorial text-lg text-[#112219]">
                              3. Aktivitas Harian &amp; Tujuan Diet
                            </h4>
                            <div className="grid grid-cols-2 gap-2">
                              {ACTIVITY_LEVELS.map((act) => (
                                <div
                                  key={act.label}
                                  className={`px-3 py-2 rounded-xl border flex items-center justify-between gap-2 text-xs ${
                                    act.active
                                      ? "bg-[#F1F8F3] border-[#15803D] text-[#112219]"
                                      : "bg-white border-[#E4EEE7] text-[#112219]"
                                  }`}
                                >
                                  <div className="min-w-0">
                                    <p className="font-semibold text-[11.5px]">{act.label}</p>
                                    <p className="text-[10px] text-[#5C6B60] truncate">{act.desc}</p>
                                  </div>
                                  <span className="text-[11px] font-semibold text-[#15803D] tabular-nums shrink-0">
                                    {act.factor}
                                  </span>
                                </div>
                              ))}
                            </div>

                            <div className="pt-2 border-t border-[#EAF0EC] flex items-center justify-between gap-3">
                              <div>
                                <p className="text-[11.5px] font-semibold text-[#112219]">
                                  Rekomendasi Otomatis (Dari Poin 1 &amp; 2)
                                </p>
                                <p className="text-[10px] text-[#5C6B60]">
                                  Hitung IMT dan saran tujuan diet sebelum memilih mode di bawah.
                                </p>
                              </div>
                              <span className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#112219] text-white text-[11px] font-semibold shrink-0">
                                <RefreshCw size={11} aria-hidden="true" />
                                <span>Generate Rekomendasi</span>
                              </span>
                            </div>
                          </div>
                        </div>

                        {/* Right Live Nutrition Result Card matching Image 4 & 5 */}
                        <div className="col-span-5 rounded-2xl border border-[#DCE8DF] bg-white p-4 space-y-3">
                          <div className="relative h-24 rounded-xl overflow-hidden border border-[#E4EEE7]">
                            <img
                              src="/images/meal-prep-fresh.jpg"
                              alt="Ilustrasi meal prep seimbang"
                              className="w-full h-full object-cover"
                            />
                            <span className="absolute bottom-2 left-2 px-2.5 py-0.5 rounded-full bg-white/95 text-[10px] font-semibold text-[#112219]">
                              Mifflin-St Jeor · Deterministik
                            </span>
                          </div>

                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <p className="text-[10px] font-semibold uppercase tracking-wider text-[#15803D]">
                                HASIL KALKULATOR GIZI
                              </p>
                              <h4 className="font-editorial text-xl text-[#112219]">
                                Anggaran Kalori Mr. owo
                              </h4>
                            </div>
                            <span className="text-xs font-semibold text-[#15803D] tabular-nums">
                              -500 kkal
                            </span>
                          </div>

                          <div className="rounded-xl border border-[#E4EEE7] bg-[#FAFCFA] py-3 text-center">
                            <p className="text-3xl font-bold text-[#112219] tabular-nums leading-none">
                              2.150
                            </p>
                            <p className="mt-1 text-[11px] text-[#5C6B60] tabular-nums">
                              kkal / hari · BMR 1.715 · TDEE 2.658
                            </p>
                          </div>

                          <div className="space-y-2 text-[11px]">
                            {[
                              { label: "Protein", val: "135 g (25%)", pct: 58, color: "#15803D" },
                              { label: "Karbohidrat", val: "230 g (43%)", pct: 74, color: "#4D7C0F" },
                              { label: "Lemak Sehat", val: "65 g (27%)", pct: 46, color: "#B45309" },
                            ].map((m) => (
                              <div key={m.label} className="space-y-1">
                                <div className="flex items-center justify-between">
                                  <span className="text-[#47554B]">{m.label}</span>
                                  <span className="font-semibold text-[#112219] tabular-nums">{m.val}</span>
                                </div>
                                <div className="h-1.5 rounded-full bg-[#EDF3EE] overflow-hidden">
                                  <div
                                    className="h-full rounded-full"
                                    style={{ width: `${m.pct}%`, backgroundColor: m.color }}
                                  />
                                </div>
                              </div>
                            ))}
                          </div>

                          <div className="grid grid-cols-2 gap-2.5 text-xs">
                            <div className="rounded-xl border border-[#E4EEE7] bg-[#FAFCFA] p-2.5">
                              <p className="text-[10.5px] text-[#5C6B60]">Target Serat</p>
                              <p className="font-semibold text-[#112219] tabular-nums">30 g/hari</p>
                            </div>
                            <div className="rounded-xl border border-[#E4EEE7] bg-[#FAFCFA] p-2.5">
                              <p className="text-[10.5px] text-[#5C6B60]">Kebutuhan Air</p>
                              <p className="font-semibold text-[#112219] tabular-nums">2.5 L/hari</p>
                            </div>
                          </div>

                          <div className="h-11 rounded-full border border-[#DCE8DF] bg-[#F4F9F5] p-1 flex items-center gap-3">
                            <span className="w-9 h-9 rounded-full bg-[#112219] text-white flex items-center justify-center shrink-0">
                              <ArrowRight size={15} />
                            </span>
                            <span className="text-xs font-medium text-[#47554B]">
                              Geser simpan ke dashboard
                            </span>
                          </div>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* TAB 4: JADWAL MAKAN (1:1 Image 6) */}
                  {activeTab === "jadwal" && (
                    <div className="p-5 space-y-4">
                      <header>
                        <p className="text-[10.5px] font-semibold uppercase tracking-widest text-[#15803D]">
                          PENJADWALAN &amp; GOOGLE CALENDAR
                        </p>
                        <h3 className="font-editorial text-[30px] leading-tight text-[#112219]">
                          Jadwal Makan &amp; Pengingat Harian
                        </h3>
                        <p className="text-xs text-[#47554B] mt-0.5">
                          Pilih slot makan untuk mengatur jamnya, lalu simpan agar otomatis masuk ke Google Calendar Anda.
                        </p>
                      </header>

                      <div className="grid grid-cols-12 gap-4 items-start">
                        <div className="col-span-7 rounded-2xl border border-[#DCE8DF] bg-white p-5 space-y-3.5">
                          <div className="flex items-start justify-between gap-3">
                            <div>
                              <h4 className="font-editorial text-xl text-[#112219]">
                                Slot Makan Terjadwal
                              </h4>
                              <p className="text-[11.5px] text-[#5C6B60] mt-0.5">
                                Klik slot untuk mengubah jam di panel kanan, dan aktifkan slot yang ingin masuk ke Google Calendar.
                              </p>
                            </div>
                            <span className="text-xs font-semibold text-[#15803D] shrink-0 tabular-nums">
                              4 Aktif
                            </span>
                          </div>

                          <div className="space-y-2.5">
                            {SCHEDULE_SLOTS.map((slot) => (
                              <div
                                key={slot.title}
                                className={`px-3.5 py-3 rounded-xl border flex items-center justify-between gap-3 ${
                                  slot.selected
                                    ? "bg-[#EFF8F2] border-[#15803D]"
                                    : "bg-[#FAFCFA] border-[#E4EEE7]"
                                }`}
                              >
                                <div className="flex items-center gap-3 min-w-0">
                                  <span
                                    className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
                                      slot.selected
                                        ? "bg-[#15803D] text-white"
                                        : "bg-white border border-[#DCE8DF] text-[#15803D]"
                                    }`}
                                  >
                                    <Clock size={15} aria-hidden="true" />
                                  </span>
                                  <div className="min-w-0">
                                    <p className="text-xs font-semibold text-[#112219]">
                                      {slot.title}
                                    </p>
                                    <p className="text-[11px] text-[#5C6B60] tabular-nums">
                                      {slot.meta}
                                    </p>
                                  </div>
                                </div>
                                <span className="w-9 h-5 rounded-full bg-[#15803D] p-0.5 flex items-center justify-end shrink-0">
                                  <span className="w-4 h-4 rounded-full bg-white" />
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>

                        <div className="col-span-5 space-y-3">
                          <div className="rounded-2xl border border-[#DCE8DF] bg-white p-5 space-y-4">
                            <div className="flex items-start justify-between gap-2">
                              <div>
                                <p className="text-[10px] font-semibold uppercase tracking-wider text-[#5C6B60]">
                                  GOOGLE CALENDAR
                                </p>
                                <h4 className="font-editorial text-lg text-[#112219]">
                                  Jam Makan Malam Seimbang
                                </h4>
                              </div>
                              <CalendarDays size={16} className="text-[#15803D]" aria-hidden="true" />
                            </div>

                            <div className="py-2 text-center space-y-3">
                              <p className="text-3xl font-bold text-[#112219] tabular-nums">19:00</p>
                              <div className="flex items-center justify-center gap-1.5 h-8">
                                {RULER_TICKS.map((t) => {
                                  const isCenter = t === 10;
                                  const isMajor = t % 5 === 0;
                                  return (
                                    <span
                                      key={t}
                                      className={`w-[2px] rounded-full ${
                                        isCenter
                                          ? "h-7 bg-[#9A5B25]"
                                          : isMajor
                                          ? "h-4 bg-[#8A998E]"
                                          : "h-2.5 bg-[#CBD8CE]"
                                      }`}
                                    />
                                  );
                                })}
                              </div>
                              <p className="text-[11px] font-medium text-[#15803D]">
                                Terhubung ke Google Calendar
                              </p>
                            </div>

                            <div className="h-9 px-3 rounded-full border border-[#DCE8DF] bg-[#FAFCFA] text-xs font-semibold text-[#112219] flex items-center justify-center gap-1.5">
                              <CalendarClock size={13} className="text-[#15803D]" aria-hidden="true" />
                              <span>Simpan &amp; Jadwalkan (4 Slot Aktif)</span>
                            </div>
                          </div>

                          <div className="rounded-2xl border border-[#DCE8DF] bg-white p-4 space-y-1.5">
                            <div className="flex items-center gap-2">
                              <MessageCircle size={14} className="text-[#15803D]" aria-hidden="true" />
                              <h4 className="font-editorial text-base text-[#112219]">
                                Pengingat Lintas Kanal
                              </h4>
                            </div>
                            <p className="text-[11.5px] text-[#5C6B60] leading-relaxed">
                              Seluruh slot makan yang aktif (Sarapan, Makan Siang, Camilan, dan Makan Malam) akan dikirim ke Google Calendar Anda, sementara pengingat WhatsApp &amp; Telegram mengikuti jam makan malam yang tersimpan.
                            </p>
                          </div>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* TAB 5: ASISTEN MBG (1:1 Image 7 - Double Sidebar + LagoonGradient + unclipped FrostCloud) */}
                  {activeTab === "asisten" && (
                    <div className="flex min-h-[570px]">
                      {/* Column 2: Chat History Sub-Sidebar */}
                      <div className="w-[224px] shrink-0 bg-[#F2F8F4] border-r border-[#DCE8DF] p-3 flex flex-col gap-2.5">
                        <div className="flex items-center justify-between gap-2 px-0.5">
                          <div className="flex items-center gap-2 min-w-0">
                            <div className="w-8 h-8 shrink-0 flex items-center justify-center">
                              <FrostCloud background={false} color="green" className="w-8 h-8" />
                            </div>
                            <span className="text-xs font-semibold text-[#112219] truncate">
                              Asisten MBG
                            </span>
                          </div>
                          <span className="w-7 h-7 rounded-lg bg-[#15803D] text-white flex items-center justify-center shrink-0">
                            <Plus size={14} aria-hidden="true" />
                          </span>
                        </div>

                        <div className="h-9 px-3 rounded-xl bg-white border border-[#DCE8DF] text-[#112219] text-xs font-semibold flex items-center gap-2">
                          <Plus size={13} className="text-[#15803D]" aria-hidden="true" />
                          <span>Chat Baru</span>
                        </div>

                        <div className="flex-1 space-y-1 pt-1">
                          <p className="px-1 text-[10px] font-semibold uppercase tracking-wider text-[#5C6B60]">
                            RIWAYAT CHAT (4)
                          </p>
                          {ASSISTANT_HISTORY.map((item) => (
                            <div
                              key={item.title}
                              className={`rounded-xl px-2.5 py-2 border ${
                                item.active
                                  ? "bg-white border-[#15803D]/35 text-[#112219]"
                                  : "border-transparent text-[#47554B]"
                              }`}
                            >
                              <p className="text-xs font-medium truncate leading-snug">
                                {item.title}
                              </p>
                              <p className="text-[10px] text-[#5C6B60] mt-0.5 tabular-nums truncate">
                                {item.meta}
                              </p>
                            </div>
                          ))}
                        </div>

                        <div className="pt-2 border-t border-[#DCE8DF]">
                          <div className="h-9 px-3 rounded-xl border border-[#DCE8DF] bg-white text-xs font-semibold text-[#112219] flex items-center gap-2">
                            <PanelRight size={13} className="text-[#15803D]" aria-hidden="true" />
                            <span>Proses Run</span>
                          </div>
                        </div>
                      </div>

                      {/* Main Start Canvas with LagoonGradient + Centered unclipped FrostCloud + Composer */}
                      <div className="relative flex-1 min-w-0 overflow-hidden flex flex-col items-center justify-center px-8 py-6">
                        <LagoonGradient />

                        <div className="relative z-10 w-full max-w-[540px] flex flex-col items-center gap-4">
                          <div className="flex flex-col items-center text-center gap-1">
                            <div className="w-24 h-24 flex items-center justify-center -mb-1">
                              <FrostCloud background={false} color="green" className="w-full h-full" />
                            </div>
                            <h3 className="font-editorial text-4xl text-[#112219] leading-tight tracking-[-0.02em]">
                              Halo, Mr. owo!
                            </h3>
                            <p className="text-xs text-[#47554B]">
                              Tanyakan gizi, catat menu makan, atau unggah foto piring Anda.
                            </p>
                          </div>

                          <div className="w-full rounded-[22px] bg-white/95 border border-[#DCE8DF] shadow-[0_14px_36px_-18px_rgba(17,34,25,0.16)] overflow-hidden">
                            <div className="p-4 pb-3 space-y-5">
                              <p className="text-sm text-[#8A998E]">
                                Ceritakan menu makan Anda, atau tanyakan sisa kalori...
                              </p>
                              <div className="flex items-center justify-between">
                                <span className="w-7 h-7 rounded-full text-[#5C6B60] flex items-center justify-center">
                                  <Plus size={16} aria-hidden="true" />
                                </span>
                                <div className="flex items-center gap-2">
                                  <span className="text-xs font-medium text-[#47554B] px-1">
                                    Auto
                                  </span>
                                  <span className="w-8 h-8 rounded-xl bg-[#E4ECE6] text-[#5C6B60] flex items-center justify-center">
                                    <ArrowUp size={15} aria-hidden="true" />
                                  </span>
                                </div>
                              </div>
                            </div>

                            <div className="px-4 py-2.5 bg-[#F4FAF6] border-t border-[#E4EEE7] flex items-center justify-between text-[11px] text-[#5C6B60]">
                              <span className="inline-flex items-center gap-1.5">
                                <Database size={12} className="text-[#15803D]" aria-hidden="true" />
                                <span>Sumber: TKPI &amp; USDA</span>
                              </span>
                              <div className="inline-flex items-center gap-2">
                                <span>Terhubung</span>
                                <div className="inline-flex items-center gap-1.5">
                                  <img src={ICONS.calendar} alt="Google Calendar" className="w-3.5 h-3.5 object-contain" />
                                  <img src={ICONS.whatsapp} alt="WhatsApp" className="w-3.5 h-3.5 object-contain" />
                                  <img src={ICONS.telegram} alt="Telegram" className="w-3.5 h-3.5 object-contain" />
                                </div>
                              </div>
                            </div>
                          </div>

                          <div className="flex flex-col items-center gap-2 text-[11.5px] text-[#47554B]">
                            <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1.5">
                              {[
                                { icon: Utensils, label: "Catat makan siang" },
                                { icon: Search, label: "Cek sisa kalori" },
                                { icon: Database, label: "Alternatif nasi" },
                                { icon: CalendarClock, label: "Pengingat makan" },
                              ].map((act) => {
                                const Icon = act.icon;
                                return (
                                  <span key={act.label} className="inline-flex items-center gap-1.5">
                                    <Icon size={13} className="text-[#5C6B60]" aria-hidden="true" />
                                    <span>{act.label}</span>
                                  </span>
                                );
                              })}
                            </div>
                            <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1.5">
                              {[
                                { icon: Camera, label: "Analisis foto" },
                                { icon: Globe, label: "Riset Tavily" },
                                { icon: Send, label: "Ringkasan Telegram" },
                              ].map((act) => {
                                const Icon = act.icon;
                                return (
                                  <span key={act.label} className="inline-flex items-center gap-1.5">
                                    <Icon size={13} className="text-[#5C6B60]" aria-hidden="true" />
                                    <span>{act.label}</span>
                                  </span>
                                );
                              })}
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* TAB 6: PENGATURAN AKUN (1:1 Image 8) */}
                  {activeTab === "akun" && (
                    <div className="p-5 space-y-4">
                      <header>
                        <p className="text-[10.5px] font-semibold uppercase tracking-widest text-[#15803D]">
                          PREFERENSI &amp; KEAMANAN SESI
                        </p>
                        <h3 className="font-editorial text-[30px] leading-tight text-[#112219]">
                          Pengaturan Akun
                        </h3>
                        <p className="text-xs text-[#47554B] mt-0.5">
                          Kelola identitas tampilan, lihat status koneksi autentikasi Supabase, atau keluar dari sesi aktif Anda.
                        </p>
                      </header>

                      <div className="grid grid-cols-12 gap-4 items-start">
                        <div className="col-span-7 rounded-2xl border border-[#DCE8DF] bg-white p-5 space-y-4">
                          <div className="flex items-center gap-3.5 pb-3.5 border-b border-[#EAF0EC]">
                            <span className="w-11 h-11 rounded-full bg-[#FCE7F3] text-[#831843] font-semibold text-base flex items-center justify-center shrink-0">
                              M
                            </span>
                            <div>
                              <h4 className="font-editorial text-xl text-[#112219] leading-tight">
                                Identitas Akun MBG
                              </h4>
                              <p className="text-xs text-[#5C6B60]">
                                Tersambung dengan profil antropometri &amp; target gizi Anda.
                              </p>
                            </div>
                          </div>

                          <div className="grid grid-cols-2 gap-3 text-xs">
                            <div className="rounded-xl border border-[#E4EEE7] bg-[#FAFCFA] p-3 space-y-1">
                              <p className="text-[11px] text-[#5C6B60] inline-flex items-center gap-1.5">
                                <Mail size={12} className="text-[#15803D]" aria-hidden="true" />
                                <span>Email Terdaftar</span>
                              </p>
                              <p className="font-semibold text-[#112219]">mr.owo@gmail.com</p>
                            </div>
                            <div className="rounded-xl border border-[#E4EEE7] bg-[#FAFCFA] p-3 space-y-1">
                              <p className="text-[11px] text-[#5C6B60] inline-flex items-center gap-1.5">
                                <ShieldCheck size={12} className="text-[#15803D]" aria-hidden="true" />
                                <span>Metode Masuk</span>
                              </p>
                              <p className="font-semibold text-[#15803D]">Google OAuth</p>
                            </div>
                          </div>

                          <div className="space-y-1.5">
                            <p className="text-xs font-semibold text-[#112219]">Nama Panggilan</p>
                            <div className="h-10 px-3.5 rounded-xl border border-[#DCE8DF] bg-[#FAFCFA] text-sm text-[#112219] flex items-center">
                              Mr. owo
                            </div>
                          </div>

                          <div>
                            <span className="inline-flex items-center h-9 px-4 rounded-full bg-[#15803D] text-white text-xs font-semibold">
                              Simpan Nama Panggilan
                            </span>
                          </div>
                        </div>

                        <div className="col-span-5 space-y-3">
                          <div className="rounded-2xl border border-[#DCE8DF] bg-white p-4 space-y-2.5">
                            <div className="flex items-center gap-2">
                              <SlidersHorizontal size={15} className="text-[#15803D]" aria-hidden="true" />
                              <h4 className="font-editorial text-lg text-[#112219]">
                                Pengaturan Gizi &amp; Kanal
                              </h4>
                            </div>
                            <div className="space-y-2">
                              {[
                                "Ubah Target Kalori & Pantangan",
                                "Atur Jadwal Makan & Calendar",
                                "Tautan OTP WhatsApp & Telegram",
                              ].map((row) => (
                                <div
                                  key={row}
                                  className="px-3.5 py-2.5 rounded-xl border border-[#E4EEE7] bg-[#FAFCFA] flex items-center justify-between gap-2 text-xs"
                                >
                                  <span className="font-medium text-[#112219]">{row}</span>
                                  <span className="font-semibold text-[#15803D]">Buka</span>
                                </div>
                              ))}
                            </div>
                          </div>

                          <div className="rounded-2xl border border-[#DCE8DF] bg-white p-4 space-y-3">
                            <div>
                              <h4 className="font-editorial text-lg text-[#112219]">
                                Sesi Autentikasi
                              </h4>
                              <p className="text-[11.5px] text-[#5C6B60] mt-1 leading-relaxed">
                                Keluar akan mengakhiri sesi Google/Email Anda di perangkat ini dan mengarahkan kembali ke halaman masuk.
                              </p>
                            </div>
                            <div className="h-9 rounded-full bg-[#FEF2F2] border border-[#FECACA] text-[#B91C1C] text-xs font-semibold flex items-center justify-center gap-1.5">
                              <LogOut size={13} aria-hidden="true" />
                              <span>Keluar dari Akun</span>
                            </div>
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
