"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import {
  CalendarPlus,
  CheckCircle2,
  Droplets,
  Leaf,
  MessageCircle,
  Plus,
  Send,
  Trash2,
} from "lucide-react";
import { AppShellSidebar } from "@/components/AppShellSidebar";
import { Seek } from "@/components/bencho/seek/Seek";
import { Create } from "@/components/bencho/liq-create/Create";
import { ContextMeter, MeterKind } from "@/components/bencho/context-meter/ContextMeter";
import { StackedBars } from "@/components/bencho/stacked-bars/StackedBars";
import { Checklist } from "@/components/bencho/checklist/Checklist";
import { Scrub } from "@/components/bencho/time-scrubber/Scrub";
import { ToastStack } from "@/components/bencho/toast-stack/ToastStack";
import {
  calculateNutritionTargets,
  DEFAULT_PROFILE,
  FOOD_CATALOG,
  FoodItem,
  INITIAL_MEAL_LOGS,
  MealLogEntry,
  MealPeriod,
  UserNutritionProfile,
} from "@/lib/nutrition";

const PERIODS: ("Semua" | MealPeriod)[] = [
  "Semua",
  "Sarapan",
  "Makan Siang",
  "Camilan",
  "Makan Malam",
];

const MEAL_IMAGE_BY_PERIOD: Record<MealPeriod, string> = {
  Sarapan: "/images/meal-sarapan-oats.jpg",
  "Makan Siang": "/images/meal-siang-nusantara.jpg",
  "Makan Malam": "/images/hero-healthy-bowl.jpg",
  Camilan: "/images/meal-prep-fresh.jpg",
};

type AssistantMsg = {
  id: string;
  role: "assistant" | "user";
  text: string;
  channel?: string;
};

export default function AppDashboardPage() {
  const router = useRouter();
  const [profile, setProfile] = useState<UserNutritionProfile>(DEFAULT_PROFILE);
  const [mealLogs, setMealLogs] = useState<MealLogEntry[]>(INITIAL_MEAL_LOGS);
  const [activePeriod, setActivePeriod] = useState<"Semua" | MealPeriod>("Semua");
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedPeriodForAdd, setSelectedPeriodForAdd] = useState<MealPeriod>("Makan Malam");
  const [waterMl, setWaterMl] = useState(1500);
  const [calendarMinutes, setCalendarMinutes] = useState(1140); // 19:00 WIB
  const [calendarSynced, setCalendarSynced] = useState(false);
  const [chatInput, setChatInput] = useState("");
  const [messages, setMessages] = useState<AssistantMsg[]>([
    {
      id: "m1",
      role: "assistant",
      text: "Halo Nadya, total asupan hari ini baru 1.074 kkal. Kamu masih punya sisa ruang sekitar 776 kkal dan 60 g protein untuk makan malam.",
      channel: "LangGraph · TKPI",
    },
  ]);

  useEffect(() => {
    try {
      const saved =
        window.localStorage.getItem("mbg_profile") ??
        window.localStorage.getItem("sajigizi_profile");
      if (saved) {
        setProfile({ ...DEFAULT_PROFILE, ...JSON.parse(saved) });
      }
    } catch {
      /* abaikan error storage */
    }
  }, []);

  const targets = useMemo(() => calculateNutritionTargets(profile), [profile]);

  const consumed = useMemo(() => {
    return mealLogs.reduce(
      (acc, item) => ({
        kcal: acc.kcal + item.kcal,
        proteinG: acc.proteinG + item.proteinG,
        carbsG: acc.carbsG + item.carbsG,
        fatG: acc.fatG + item.fatG,
      }),
      { kcal: 0, proteinG: 0, carbsG: 0, fatG: 0 },
    );
  }, [mealLogs]);

  const remainingKcal = Math.max(0, targets.targetCalories - consumed.kcal);
  const progressPct = Math.min(100, Math.round((consumed.kcal / Math.max(1, targets.targetCalories)) * 100));

  const meterKinds: MeterKind[] = useMemo(() => {
    const byPeriod = (p: MealPeriod) =>
      mealLogs.filter((m) => m.period === p).reduce((s, m) => s + m.kcal, 0);
    return [
      { id: "sys", name: "Sarapan", k: Math.max(10, byPeriod("Sarapan")) },
      { id: "chat", name: "Makan Siang", k: Math.max(10, byPeriod("Makan Siang")) },
      { id: "tools", name: "Camilan", k: Math.max(10, byPeriod("Camilan")) },
      { id: "files", name: "Makan Malam", k: Math.max(10, byPeriod("Makan Malam")) },
      { id: "mem", name: "Sisa Kalori", k: Math.max(10, remainingKcal) },
    ];
  }, [mealLogs, remainingKcal]);

  const filteredCatalog = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return FOOD_CATALOG.slice(0, 4);
    return FOOD_CATALOG.filter(
      (f) =>
        f.name.toLowerCase().includes(q) ||
        f.portionLabel.toLowerCase().includes(q) ||
        f.source.toLowerCase().includes(q),
    ).slice(0, 6);
  }, [searchQuery]);

  const visibleLogs = useMemo(() => {
    if (activePeriod === "Semua") return mealLogs;
    return mealLogs.filter((m) => m.period === activePeriod);
  }, [mealLogs, activePeriod]);

  const handleAddFood = (food: FoodItem, period: MealPeriod = selectedPeriodForAdd) => {
    const factor = food.gramsDefault / 100;
    const newEntry: MealLogEntry = {
      id: `log-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      period,
      time: new Date().toTimeString().slice(0, 5),
      name: food.name,
      portion: food.portionLabel,
      source: food.source,
      kcal: Math.round(food.kcalPer100g * factor),
      proteinG: Math.round(food.proteinPer100g * factor),
      carbsG: Math.round(food.carbsPer100g * factor),
      fatG: Math.round(food.fatPer100g * factor),
    };
    setMealLogs((prev) => [newEntry, ...prev]);
  };

  const handleRemoveLog = (id: string) => {
    setMealLogs((prev) => prev.filter((item) => item.id !== id));
  };

  const handleQuickCreate = (actionId: string) => {
    if (actionId === "sarapan") {
      handleAddFood(FOOD_CATALOG[4], "Sarapan");
    } else if (actionId === "siang") {
      handleAddFood(FOOD_CATALOG[2], "Makan Siang");
    } else if (actionId === "air") {
      setWaterMl((w) => w + 500);
    } else if (actionId === "hitung") {
      router.push("/onboarding");
    }
  };

  const handleSendAssistant = (promptText: string) => {
    const q = promptText.trim();
    if (!q) return;
    const userMsg: AssistantMsg = {
      id: `u-${Date.now()}`,
      role: "user",
      text: q,
    };

    const remainingProtein = Math.max(0, targets.proteinG - consumed.proteinG);
    let reply = `Berdasarkan sisa anggaran ${remainingKcal} kkal dan ${remainingProtein} g protein, pilih Dada Ayam Panggang (165 kkal/100g) + Tumis Kangkung + Nasi Merah porsi 100g dari data TKPI.`;
    if (q.toLowerCase().includes("whatsapp") || q.toLowerCase().includes("wa")) {
      reply = `Ringkasan log gizi dan pengingat makan malam siap diteruskan ke antrean webhook OpenWA pukul ${formattedCalendarTime} WIB.`;
    } else if (q.toLowerCase().includes("nasi")) {
      reply = `Pengganti nasi sesuai TKPI: Ubi Jalar Rebus (86 kkal/100g) atau Nasi Merah (110 kkal/100g) untuk indeks glikemik lebih stabil.`;
    }

    const botMsg: AssistantMsg = {
      id: `a-${Date.now() + 1}`,
      role: "assistant",
      text: reply,
      channel: "jev-1.14 -> TKPI + OpenWA",
    };

    setMessages((prev) => [...prev, userMsg, botMsg]);
    setChatInput("");
  };

  const formattedCalendarTime = useMemo(() => {
    const h = Math.floor(calendarMinutes / 60) % 24;
    const m = calendarMinutes % 60;
    return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
  }, [calendarMinutes]);

  const circumference = 2 * Math.PI * 38;
  const dashOffset = circumference - (circumference * progressPct) / 100;

  return (
    <div className="min-h-screen text-[#112219] flex flex-col lg:flex-row">
      <AppShellSidebar
        variant="app"
        activeId="dashboard"
        userSummary={`${profile.name || "Pengguna"} · Target ${targets.targetCalories.toLocaleString("id-ID")} kkal`}
      />

      <main className="flex-1 min-w-0 p-4 sm:p-8 max-w-7xl mx-auto w-full space-y-7">
        {/* Top Bar */}
        <header className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-widest text-[#15803D]">
              Workspace Gizi Harian
            </p>
            <h1 className="font-editorial text-3xl sm:text-4xl font-normal text-[#112219] mt-0.5">
              Halo, {profile.name || "Pengguna MBG"}
            </h1>
            <p className="text-sm text-[#47554B] mt-1 tabular-nums">
              Anggaran {targets.targetCalories.toLocaleString("id-ID")} kkal · Protein target {targets.proteinG} g ·{" "}
              {profile.allergies.length > 0
                ? `Pantangan: ${profile.allergies.join(", ")}`
                : "Tanpa pantangan alergi"}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <Seek
              width={230}
              value={searchQuery}
              onQueryChange={setSearchQuery}
              placeholder="Cari menu TKPI..."
            />
            <Create
              label="Catat Cepat"
              onSelect={handleQuickCreate}
            />
          </div>
        </header>

        {/* Live TKPI Search Results Drawer when typing */}
        {searchQuery.trim().length > 0 && (
          <section
            aria-label="Hasil pencarian bahan pangan"
            className="glass-card rounded-2xl p-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
              <p className="text-sm font-semibold text-[#112219]">
                Hasil Pencarian TKPI / USDA untuk &ldquo;{searchQuery}&rdquo;
              </p>
              <div className="flex items-center gap-2 text-xs">
                <label htmlFor="period-add-select" className="text-[#47554B]">
                  Tambahkan ke:
                </label>
                <select
                  id="period-add-select"
                  value={selectedPeriodForAdd}
                  onChange={(e) => setSelectedPeriodForAdd(e.target.value as MealPeriod)}
                  className="min-h-[36px] px-2.5 rounded-lg border border-[#E2EAE3] bg-[#FAFCFA] font-medium"
                >
                  <option value="Sarapan">Sarapan</option>
                  <option value="Makan Siang">Makan Siang</option>
                  <option value="Camilan">Camilan</option>
                  <option value="Makan Malam">Makan Malam</option>
                </select>
              </div>
            </div>

            {filteredCatalog.length === 0 ? (
              <p className="text-xs text-[#5C6B60] py-2">
                Bahan pangan tidak ditemukan pada indeks lokal.
              </p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {filteredCatalog.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleAddFood(item)}
                    className="min-h-[54px] p-3 rounded-xl bg-[#FAFCFA] hover:bg-[#EBF2EC] border border-[#E2EAE3] text-left flex items-center justify-between gap-2 transition-colors"
                  >
                    <div>
                      <p className="text-xs font-semibold text-[#112219]">{item.name}</p>
                      <p className="text-[11px] text-[#5C6B60] tabular-nums">
                        {item.gramsDefault} g · {item.kcalPer100g} kkal/100g · {item.source}
                      </p>
                    </div>
                    <span className="w-7 h-7 rounded-full bg-[#15803D] text-white flex items-center justify-center shrink-0">
                      <Plus size={14} />
                    </span>
                  </button>
                ))}
              </div>
            )}
          </section>
        )}

        {/* Row 1: 3-Column KPI Bento */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
          {/* KPI 1: Calorie Ring & ContextMeter */}
          <div className="lg:col-span-5 glass-card glass-hover rounded-[24px] p-6 flex flex-col justify-between gap-5">
            <div className="flex items-center justify-between gap-4">
              <div className="flex items-center gap-4">
                <div className="relative w-24 h-24 shrink-0 flex items-center justify-center">
                  <svg className="w-24 h-24 -rotate-90" viewBox="0 0 92 92">
                    <circle
                      cx="46"
                      cy="46"
                      r="38"
                      fill="none"
                      stroke="#EBF2EC"
                      strokeWidth="8"
                    />
                    <circle
                      cx="46"
                      cy="46"
                      r="38"
                      fill="none"
                      stroke="#15803D"
                      strokeWidth="8"
                      strokeLinecap="round"
                      strokeDasharray={circumference}
                      strokeDashoffset={dashOffset}
                    />
                  </svg>
                  <span className="absolute text-sm font-bold text-[#112219] tabular-nums">
                    {progressPct}%
                  </span>
                </div>
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-[#5C6B60]">
                    Kalori Terpakai
                  </p>
                  <p className="font-editorial text-2xl text-[#112219] tabular-nums">
                    {consumed.kcal.toLocaleString("id-ID")} kkal
                  </p>
                  <p className="text-xs text-[#15803D] font-medium tabular-nums mt-0.5">
                    Sisa {remainingKcal.toLocaleString("id-ID")} kkal hari ini
                  </p>
                </div>
              </div>
            </div>

            <div className="overflow-x-auto flex justify-center sm:justify-start">
              <ContextMeter
                style="Bar"
                title="Porsi Waktu Makan"
                total={targets.targetCalories}
                unit="kkal"
                actionLabel="Simulasi Hemat"
                undoLabel="Normal"
                kinds={meterKinds}
              />
            </div>
          </div>

          {/* KPI 2: Macros + Hydration */}
          <div className="lg:col-span-3 glass-card glass-hover rounded-[24px] p-6 flex flex-col justify-between gap-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-[#5C6B60]">
                Makronutrien & Air
              </p>
              <h2 className="font-editorial text-2xl text-[#112219] mt-0.5">
                Progres Nutrisi
              </h2>
            </div>

            <div className="space-y-3">
              {[
                {
                  name: "Protein",
                  now: consumed.proteinG,
                  target: targets.proteinG,
                  color: "#15803D",
                },
                {
                  name: "Karbohidrat",
                  now: consumed.carbsG,
                  target: targets.carbsG,
                  color: "#4D7C0F",
                },
                {
                  name: "Lemak",
                  now: consumed.fatG,
                  target: targets.fatG,
                  color: "#B45309",
                },
              ].map((m) => {
                const w = Math.min(100, Math.round((m.now / Math.max(1, m.target)) * 100));
                return (
                  <div key={m.name}>
                    <div className="flex justify-between text-xs mb-1">
                      <span className="font-medium text-[#112219]">{m.name}</span>
                      <span className="tabular-nums text-[#47554B]">
                        <strong className="text-[#112219]">{m.now}</strong> / {m.target} g
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-[#EBF2EC] overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all"
                        style={{ width: `${w}%`, backgroundColor: m.color }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="p-3.5 rounded-2xl glass-well flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Droplets size={16} className="text-[#15803D]" />
                <div>
                  <p className="text-xs font-semibold text-[#112219] tabular-nums">
                    {(waterMl / 1000).toFixed(2)} L / {targets.waterL} L
                  </p>
                  <p className="text-[11px] text-[#5C6B60]">Hidrasi harian</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setWaterMl((v) => v + 250)}
                className="min-h-[36px] px-3 rounded-xl bg-white border border-[#E2EAE3] text-xs font-semibold text-[#15803D] hover:bg-[#EBF2EC]"
              >
                +250 ml
              </button>
            </div>
          </div>

          {/* KPI 3: StackedBars 20-day / Week View */}
          <div className="lg:col-span-4 glass-card glass-hover rounded-[24px] p-6 flex flex-col justify-between items-center overflow-x-auto">
            <StackedBars
              title="Tren Asupan 20 Hari"
              unit="kkal"
              categories={["Protein", "Karbo", "Lemak", "Serat"]}
              dayLabel="Hari"
              weekLabel="Minggu"
              overLabel="Surplus"
            />
          </div>
        </section>

        {/* Row 2: 7/5 Main Content Split */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left 7 Cols: Meal Log + Checklist */}
          <div className="lg:col-span-7 space-y-6">
            <div className="glass-card glass-hover rounded-[24px] p-6">
              <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                <div>
                  <h2 className="font-editorial text-2xl text-[#112219]">
                    Jadwal & Log Makan Hari Ini
                  </h2>
                  <p className="text-xs text-[#5C6B60]">
                    Tambah menu dari TKPI atau hapus entri untuk menguji empty state.
                  </p>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {PERIODS.map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => setActivePeriod(p)}
                      className={`min-h-[36px] px-3 rounded-full text-xs font-medium transition-colors ${
                        activePeriod === p
                          ? "bg-[#112219] text-white"
                          : "bg-[#F3F7F4] text-[#47554B] hover:text-[#112219]"
                      }`}
                    >
                      {p}
                    </button>
                  ))}
                </div>
              </div>

              {/* Quick TKPI Add Pills */}
              <div className="mb-4 p-3 rounded-2xl glass-well flex flex-wrap items-center gap-2">
                <span className="text-xs font-medium text-[#5C6B60]">Tambah cepat:</span>
                {FOOD_CATALOG.slice(0, 4).map((food) => (
                  <button
                    key={food.id}
                    type="button"
                    onClick={() => handleAddFood(food)}
                    className="min-h-[34px] px-3 rounded-full bg-white border border-[#E2EAE3] text-xs font-medium text-[#112219] hover:border-[#15803D] inline-flex items-center gap-1"
                  >
                    <Plus size={12} className="text-[#15803D]" />
                    <span>{food.name}</span>
                  </button>
                ))}
              </div>

              {/* Meal Log Items or Empty State */}
              {visibleLogs.length === 0 ? (
                <div className="p-8 rounded-2xl bg-[#F3F7F4] border border-dashed border-[#C7D8CB] text-center">
                  <p className="font-editorial text-xl text-[#112219]">
                    Belum ada catatan makan untuk filter ini
                  </p>
                  <p className="text-xs text-[#5C6B60] mt-1 mb-4">
                    Tambahkan menu dari kolom pencarian TKPI atau tombol tambah cepat di atas.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setActivePeriod("Semua");
                      setMealLogs(INITIAL_MEAL_LOGS);
                    }}
                    className="min-h-[40px] px-4 rounded-xl bg-[#15803D] text-white text-xs font-semibold"
                  >
                    Muat Ulang Contoh Menu TKPI
                  </button>
                </div>
              ) : (
                <div className="divide-y divide-[#E2EAE3]">
                  {visibleLogs.map((entry) => (
                    <div
                      key={entry.id}
                      className="py-3.5 flex items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-3.5 min-w-0">
                        <div className="glass-media w-14 h-14 rounded-xl border border-white/80 shadow-xs shrink-0">
                          <img
                            src={MEAL_IMAGE_BY_PERIOD[entry.period]}
                            alt={`Ilustrasi menu ${entry.name}`}
                            className="w-full h-full object-cover"
                          />
                        </div>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="px-2 py-0.5 rounded-full bg-[#EBF2EC] text-[#15803D] text-[11px] font-semibold">
                              {entry.period}
                            </span>
                            <span className="text-xs text-[#5C6B60] tabular-nums">
                              {entry.time}
                            </span>
                            <span className="text-[11px] px-2 py-0.5 rounded-full bg-[#FAFCFA] border border-[#E2EAE3] text-[#47554B]">
                              {entry.source}
                            </span>
                          </div>
                          <p className="text-sm font-semibold text-[#112219] mt-1 truncate">
                            {entry.name}
                          </p>
                          <p className="text-xs text-[#5C6B60] tabular-nums">
                            {entry.portion} · P {entry.proteinG}g · K {entry.carbsG}g · L {entry.fatG}g
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-3 shrink-0">
                        <span className="text-sm font-bold text-[#112219] tabular-nums">
                          {entry.kcal} kkal
                        </span>
                        <button
                          type="button"
                          onClick={() => handleRemoveLog(entry.id)}
                          aria-label={`Hapus ${entry.name}`}
                          className="w-9 h-9 rounded-xl border border-[#E2EAE3] text-[#5C6B60] hover:text-[#B45309] hover:border-[#B45309] flex items-center justify-center transition-colors"
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Daily Habits Bencho Checklist */}
            <div className="glass-card glass-hover rounded-[24px] p-6 flex flex-col sm:flex-row items-center justify-between gap-6">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-[#15803D]">
                  Target Perilaku Harian
                </p>
                <h2 className="font-editorial text-2xl text-[#112219] mt-1">
                  Checklist Kebiasaan Baik
                </h2>
                <p className="text-xs text-[#47554B] mt-1.5 max-w-xs leading-relaxed">
                  Centang kebiasaan harian untuk menjaga konsistensi defisit dan asupan
                  serat sebelum pengingat WhatsApp sore tiba.
                </p>
              </div>
              <Checklist
                initialItems={[
                  { text: "Sarapan tinggi protein", done: true },
                  { text: "Minum 2.4L air putih", done: false },
                  { text: "Makan malam <= 19:30", done: false },
                ]}
                addLabel="Tambah kebiasaan"
                placeholder="Kebiasaan baru..."
              />
            </div>
          </div>

          {/* Right 5 Cols: Assistant + Google Calendar Scrub + ToastStack */}
          <div className="lg:col-span-5 space-y-6">
            {/* Asisten SajiGizi */}
            <div
              id="asisten"
              className="glass-card glass-hover rounded-[24px] p-6 space-y-4"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <span className="w-9 h-9 rounded-full bg-[#EBF2EC] text-[#15803D] flex items-center justify-center">
                    <Leaf size={17} />
                  </span>
                  <div>
                    <h2 className="font-editorial text-xl text-[#112219] leading-none">
                      Asisten MBG
                    </h2>
                    <p className="text-[11px] text-[#5C6B60] mt-1">
                      Tersambung OpenWA &amp; Bot Telegram
                    </p>
                  </div>
                </div>
                <span className="px-2.5 py-1 rounded-full bg-[#EBF2EC] text-[#15803D] text-[11px] font-semibold">
                  Prototipe UI
                </span>
              </div>

              <div className="space-y-2.5 max-h-60 overflow-y-auto pr-1">
                {messages.map((m) => (
                  <div
                    key={m.id}
                    className={`p-3.5 rounded-2xl text-xs leading-relaxed ${
                      m.role === "assistant"
                        ? "bg-[#F3F7F4] text-[#112219] border border-[#E2EAE3]"
                        : "bg-[#112219] text-white ml-6"
                    }`}
                  >
                    <p>{m.text}</p>
                    {m.channel && (
                      <p className="mt-1.5 text-[10px] font-semibold text-[#15803D]">
                        {m.channel}
                      </p>
                    )}
                  </div>
                ))}
              </div>

              {/* Quick Suggestions */}
              <div className="flex flex-wrap gap-1.5">
                {[
                  "Menu malam tinggi protein",
                  "Pengganti nasi TKPI",
                  "Kirim ringkasan ke WhatsApp",
                ].map((chip) => (
                  <button
                    key={chip}
                    type="button"
                    onClick={() => handleSendAssistant(chip)}
                    className="min-h-[34px] px-3 rounded-full bg-[#FAFCFA] border border-[#E2EAE3] text-[11px] font-medium text-[#47554B] hover:border-[#15803D] hover:text-[#112219]"
                  >
                    {chip}
                  </button>
                ))}
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleSendAssistant(chatInput);
                }}
                className="flex gap-2"
              >
                <input
                  type="text"
                  value={chatInput}
                  onChange={(e) => setChatInput(e.target.value)}
                  placeholder="Tanya menu, kalori, atau ubah jadwal..."
                  aria-label="Kirim pesan ke asisten MBG"
                  className="flex-1 min-h-[44px] px-3.5 rounded-xl border border-[#E2EAE3] bg-[#FAFCFA] text-xs"
                />
                <button
                  type="submit"
                  aria-label="Kirim pertanyaan"
                  className="min-h-[44px] px-4 rounded-xl bg-[#15803D] text-white flex items-center justify-center hover:bg-[#166534]"
                >
                  <Send size={15} />
                </button>
              </form>
            </div>

            {/* Google Calendar Time Scrubber */}
            <div
              id="kalender"
              className="glass-card glass-hover rounded-[24px] p-6 flex flex-col items-center gap-4"
            >
              <div className="w-full flex items-center justify-between">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-[#5C6B60]">
                    Google Calendar
                  </p>
                  <h2 className="font-editorial text-xl text-[#112219]">
                    Pengingat Makan Malam
                  </h2>
                </div>
                <MessageCircle size={17} className="text-[#15803D]" />
              </div>

              <Scrub
                format="24h"
                step="15"
                start={calendarMinutes}
                onMinutesChange={(m) => {
                  setCalendarMinutes(m);
                  setCalendarSynced(false);
                }}
              />

              <button
                type="button"
                onClick={() => setCalendarSynced(true)}
                className="w-full min-h-[44px] px-4 rounded-xl bg-[#112219] text-white text-xs font-semibold hover:bg-[#1C3729] transition-colors inline-flex items-center justify-center gap-2 tabular-nums"
              >
                <CalendarPlus size={15} />
                <span>Jadwalkan Makan Malam ({formattedCalendarTime} WIB)</span>
              </button>

              {calendarSynced && (
                <p className="text-xs font-medium text-[#15803D] flex items-center gap-1.5">
                  <CheckCircle2 size={14} />
                  <span>Pengingat pukul {formattedCalendarTime} WIB ditandai siap sinkron.</span>
                </p>
              )}
            </div>

            {/* ToastStack Notifications */}
            <div className="glass-card glass-hover rounded-[24px] p-6 flex flex-col items-center gap-3">
              <div className="w-full flex items-center justify-between">
                <h2 className="font-editorial text-xl text-[#112219]">
                  Notifikasi & Peringatan
                </h2>
                <Link href="/admin" className="text-xs font-semibold text-[#15803D] hover:underline">
                  Log Admin
                </Link>
              </div>
              <ToastStack />
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
