"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  CalendarDays,
  Camera,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Droplets,
  MessageCircle,
  Minus,
  Plus,
  Trash2,
  Upload,
  Utensils,
} from "lucide-react";
import { AppShellSidebar } from "@/components/AppShellSidebar";
import { Seek } from "@/components/bencho/seek/Seek";
import { Create } from "@/components/bencho/liq-create/Create";
import { ContextMeter, MeterKind } from "@/components/bencho/context-meter/ContextMeter";
import { StackedBarPoint, StackedBars } from "@/components/bencho/stacked-bars/StackedBars";
import { Checklist } from "@/components/bencho/checklist/Checklist";
import { ToastItem, ToastStack } from "@/components/bencho/toast-stack/ToastStack";
import {
  calculateNutritionTargets,
  DEFAULT_PROFILE,
  FOOD_CATALOG,
  FoodItem,
  formatShortIdDate,
  getEntryMicros,
  ID_MONTHS,
  INITIAL_MEAL_LOGS,
  MealLogEntry,
  MealPeriod,
  UserNutritionProfile,
  WHO_LIMITS,
} from "@/lib/nutrition";
import {
  DatedMealLogEntry,
  deleteRemoteFoodLog,
  fetchRemoteFoodLogsHistory,
  fetchRemoteNutritionCatalog,
  fetchRemoteUserProfile,
  fetchWeightLogs,
  getSupabaseAccessToken,
  insertRemoteFoodLog,
  insertWeightLog,
  toLocalDateKey,
  updateRemoteFoodLog,
  updateRemoteFoodLogPeriod,
  uploadFoodPhoto,
  WeightLogEntry,
} from "@/lib/supabase/data";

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

const API_BASE_URL = (process.env.NEXT_PUBLIC_API_URL ?? "http://127.0.0.1:8000").replace(/\/$/, "");

function parseDateKeyLocal(dateKey: string): Date {
  const [y, m, d] = dateKey.split("-").map(Number);
  return new Date(y || 2026, (m || 1) - 1, d || 1, 12, 0, 0);
}

function toMacroKcalVals(kcal: number, p: number, c: number, f: number, fiber: number): number[] {
  if (kcal <= 0) return [0, 0, 0, 0];
  const raw = [Math.max(0, p * 4), Math.max(0, c * 4), Math.max(0, f * 9), Math.max(0, fiber * 2)];
  const rawSum = raw.reduce((s, v) => s + v, 0);
  if (rawSum <= 0) return [Math.round(kcal), 0, 0, 0];
  const scaled = raw.map((v) => Math.round((v / rawSum) * kcal));
  const diff = Math.round(kcal) - scaled.reduce((s, v) => s + v, 0);
  scaled[0] = Math.max(0, scaled[0] + diff);
  return scaled;
}

export default function AppDashboardPage() {
  const router = useRouter();
  const [todayKey, setTodayKey] = useState<string>(() => toLocalDateKey(new Date()));
  const [selectedDate, setSelectedDate] = useState<string>(todayKey);

  useEffect(() => {
    const syncToday = () => {
      const next = toLocalDateKey(new Date());
      setTodayKey((prev) => {
        if (prev !== next) {
          setSelectedDate((sel) => (sel === prev ? next : sel));
        }
        return next;
      });
    };
    window.addEventListener("focus", syncToday);
    document.addEventListener("visibilitychange", syncToday);
    return () => {
      window.removeEventListener("focus", syncToday);
      document.removeEventListener("visibilitychange", syncToday);
    };
  }, []);
  const [profile, setProfile] = useState<UserNutritionProfile>(DEFAULT_PROFILE);
  const [catalog, setCatalog] = useState<FoodItem[]>(FOOD_CATALOG);
  const [allLogs, setAllLogs] = useState<DatedMealLogEntry[]>(() =>
    INITIAL_MEAL_LOGS.map((m) => ({ ...m, dateKey: toLocalDateKey(new Date()) }))
  );
  const mealLogs = useMemo(
    () => allLogs.filter((m) => m.dateKey === selectedDate),
    [allLogs, selectedDate]
  );
  const [activePeriod, setActivePeriod] = useState<"Semua" | MealPeriod>("Semua");
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedPeriodForAdd, setSelectedPeriodForAdd] = useState<MealPeriod>("Makan Malam");
  const [waterMl, setWaterMl] = useState(0);
  const [entryMode, setEntryMode] = useState<"text" | "photo">("text");
  const [customFoodName, setCustomFoodName] = useState("");
  const [customWeightG, setCustomWeightG] = useState("");
  const [customPeriod, setCustomPeriod] = useState<MealPeriod>("Makan Siang");
  const [photoPreviewUrl, setPhotoPreviewUrl] = useState<string | null>(null);
  const [photoBase64, setPhotoBase64] = useState<string | null>(null);
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [photoMime, setPhotoMime] = useState<string>("image/jpeg");
  const [analyzingFood, setAnalyzingFood] = useState(false);
  const [foodFeedback, setFoodFeedback] = useState<{ kind: "error" | "ok"; text: string } | null>(null);
  const [weightLogs, setWeightLogs] = useState<WeightLogEntry[]>([]);
  const [newWeightInput, setNewWeightInput] = useState("");
  const [savingWeight, setSavingWeight] = useState(false);
  const [customServings, setCustomServings] = useState(1);
  const [entryServings, setEntryServings] = useState<Record<string, number>>({});
  const [expandedLogId, setExpandedLogId] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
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

    fetchRemoteUserProfile()
      .then(({ profile: remote }) => {
        if (active && remote) setProfile(remote);
      })
      .catch(() => {});

    fetchRemoteNutritionCatalog(30)
      .then((items) => {
        if (active && items.length > 0) setCatalog(items);
      })
      .catch(() => {});

    fetchRemoteFoodLogsHistory(140)
      .then(({ userId, logs }) => {
        if (active && userId && logs !== null) {
          setAllLogs(logs);
        }
      })
      .catch(() => {});

    fetchWeightLogs(20)
      .then((rows) => {
        if (active && rows.length > 0) setWeightLogs(rows);
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, []);

  const targets = useMemo(() => calculateNutritionTargets(profile), [profile]);

  useEffect(() => {
    try {
      const savedWater = window.localStorage.getItem(`mbg_water_${selectedDate}`);
      setWaterMl(savedWater ? Math.max(0, Number(savedWater) || 0) : 0);
    } catch {
      setWaterMl(0);
    }
  }, [selectedDate]);

  const addWaterMl = (delta: number) => {
    setWaterMl((prev) => {
      const next = Math.max(0, prev + delta);
      try {
        window.localStorage.setItem(`mbg_water_${selectedDate}`, String(next));
      } catch {
        /* abaikan error storage */
      }
      return next;
    });
  };

  const { dayBars, weekBars } = useMemo(() => {
    const byDate = new Map<
      string,
      { kcal: number; proteinG: number; carbsG: number; fatG: number; fiberG: number }
    >();
    for (const item of allLogs) {
      const micro = getEntryMicros(item);
      const cur = byDate.get(item.dateKey) ?? {
        kcal: 0,
        proteinG: 0,
        carbsG: 0,
        fatG: 0,
        fiberG: 0,
      };
      cur.kcal += item.kcal;
      cur.proteinG += item.proteinG;
      cur.carbsG += item.carbsG;
      cur.fatG += item.fatG;
      cur.fiberG += micro.fiberG;
      byDate.set(item.dateKey, cur);
    }

    const anchor = parseDateKeyLocal(selectedDate);
    const days: StackedBarPoint[] = [];
    for (let i = 19; i >= 0; i--) {
      const dt = new Date(anchor);
      dt.setDate(anchor.getDate() - i);
      const key = toLocalDateKey(dt);
      const agg = byDate.get(key) ?? { kcal: 0, proteinG: 0, carbsG: 0, fatG: 0, fiberG: 0 };
      const label = formatShortIdDate(dt);
      days.push({
        vals: toMacroKcalVals(agg.kcal, agg.proteinG, agg.carbsG, agg.fatG, agg.fiberG),
        esc: Math.max(0, Math.round(agg.kcal - targets.targetCalories)),
        label,
        short: label,
      });
    }

    const weeks: StackedBarPoint[] = [];
    for (let w = 19; w >= 0; w--) {
      const endDt = new Date(anchor);
      endDt.setDate(anchor.getDate() - w * 7);
      const startDt = new Date(endDt);
      startDt.setDate(endDt.getDate() - 6);
      let kcal = 0;
      let p = 0;
      let c = 0;
      let f = 0;
      let fiber = 0;
      for (let dOff = 0; dOff < 7; dOff++) {
        const curDt = new Date(startDt);
        curDt.setDate(startDt.getDate() + dOff);
        const agg = byDate.get(toLocalDateKey(curDt));
        if (agg) {
          kcal += agg.kcal;
          p += agg.proteinG;
          c += agg.carbsG;
          f += agg.fatG;
          fiber += agg.fiberG;
        }
      }
      const sameMonth = startDt.getMonth() === endDt.getMonth();
      const label = sameMonth
        ? `${startDt.getDate()} - ${endDt.getDate()} ${ID_MONTHS[endDt.getMonth()]}`
        : `${formatShortIdDate(startDt)} - ${formatShortIdDate(endDt)}`;
      weeks.push({
        vals: toMacroKcalVals(kcal, p, c, f, fiber),
        esc: Math.max(0, Math.round(kcal - targets.targetCalories * 7)),
        label,
        short: formatShortIdDate(startDt),
      });
    }

    return { dayBars: days, weekBars: weeks };
  }, [allLogs, selectedDate, targets.targetCalories]);

  const consumed = useMemo(() => {
    return mealLogs.reduce(
      (acc, item) => {
        const micro = getEntryMicros(item);
        return {
          kcal: acc.kcal + item.kcal,
          proteinG: acc.proteinG + item.proteinG,
          carbsG: acc.carbsG + item.carbsG,
          fatG: acc.fatG + item.fatG,
          sugarG: Number((acc.sugarG + micro.sugarG).toFixed(1)),
          sodiumMg: acc.sodiumMg + micro.sodiumMg,
          fiberG: Number((acc.fiberG + micro.fiberG).toFixed(1)),
        };
      },
      { kcal: 0, proteinG: 0, carbsG: 0, fatG: 0, sugarG: 0, sodiumMg: 0, fiberG: 0 },
    );
  }, [mealLogs]);

  const dailyAlerts = useMemo(() => {
    const alerts: { kind: "danger" | "warning"; text: string }[] = [];

    if (profile.allergies.length > 0 && mealLogs.length > 0) {
      const aliasMap: Record<string, string[]> = {
        kacang: ["kacang", "peanut", "gado-gado", "pecel", "ketoprak", "sate", "almond", "mete"],
        susu: ["susu", "milk", "dairy", "keju", "cheese", "mentega", "yogurt", "krim", "latte", "whey"],
        telur: ["telur", "telor", "egg", "omelet"],
        udang: ["udang", "shrimp", "prawn", "ebi", "terasi"],
        seafood: ["udang", "kepiting", "cumi", "kerang", "lobster", "seafood", "ikan"],
        gluten: ["gandum", "terigu", "roti", "mie", "pasta", "tepung", "gluten"],
      };
      for (const allergy of profile.allergies) {
        const algLow = allergy.trim().toLowerCase();
        if (!algLow) continue;
        const terms = aliasMap[algLow] ?? [algLow];
        const hit = mealLogs.find((m) => terms.some((t) => m.name.toLowerCase().includes(t)));
        if (hit) {
          alerts.push({
            kind: "danger",
            text: `Pantangan terdeteksi: "${hit.name}" terkait alergen/pantangan "${allergy}".`,
          });
        }
      }
    }

    if (consumed.sugarG > WHO_LIMITS.sugarMaxG) {
      alerts.push({
        kind: "danger",
        text: `Gula harian (${consumed.sugarG} g) sudah melewati batas maksimal WHO (${WHO_LIMITS.sugarMaxG} g/hari).`,
      });
    } else if (consumed.sugarG > WHO_LIMITS.sugarIdealG) {
      alerts.push({
        kind: "warning",
        text: `Gula harian (${consumed.sugarG} g) sudah melewati batas ideal WHO (${WHO_LIMITS.sugarIdealG} g/hari).`,
      });
    }

    if (consumed.sodiumMg > WHO_LIMITS.sodiumMaxMg) {
      alerts.push({
        kind: "danger",
        text: `Garam/Natrium harian (${consumed.sodiumMg} mg) sudah melewati batas WHO (${WHO_LIMITS.sodiumMaxMg} mg/hari).`,
      });
    } else if (consumed.sodiumMg >= WHO_LIMITS.sodiumMaxMg * 0.85) {
      alerts.push({
        kind: "warning",
        text: `Garam/Natrium harian (${consumed.sodiumMg} / ${WHO_LIMITS.sodiumMaxMg} mg) sudah hampir penuh.`,
      });
    }

    if (consumed.fatG > targets.fatG) {
      alerts.push({
        kind: "danger",
        text: `Lemak harian (${consumed.fatG} g) sudah melewati target (${targets.fatG} g).`,
      });
    } else if (consumed.fatG >= targets.fatG * 0.85) {
      alerts.push({
        kind: "warning",
        text: `Lemak harian (${consumed.fatG} / ${targets.fatG} g) sudah hampir penuh; pilih lauk kukus/panggang.`,
      });
    }

    if (consumed.kcal > targets.targetCalories) {
      alerts.push({
        kind: "danger",
        text: `Kalori harian (${consumed.kcal} kkal) sudah melewati anggaran (${targets.targetCalories} kkal).`,
      });
    }

    const curHour = new Date().getHours();
    if (selectedDate === todayKey && curHour >= 17 && waterMl < targets.waterL * 1000 * 0.5) {
      alerts.push({
        kind: "warning",
        text: `Hari sudah sore/malam, asupan air putih baru ${(waterMl / 1000).toFixed(2)} L dari target ${targets.waterL} L.`,
      });
    }

    if (consumed.kcal >= targets.targetCalories * 0.6 && consumed.fiberG < 8) {
      alerts.push({
        kind: "warning",
        text: `Serat masih rendah (${consumed.fiberG} / ${WHO_LIMITS.fiberTargetG} g); tambahkan sayur atau buah.`,
      });
    }

    return alerts;
  }, [
    profile.allergies,
    mealLogs,
    consumed.sugarG,
    consumed.sodiumMg,
    consumed.fatG,
    consumed.kcal,
    consumed.fiberG,
    targets.fatG,
    targets.targetCalories,
    targets.waterL,
    selectedDate,
    todayKey,
    waterMl,
  ]);

  const remainingKcal = Math.max(0, targets.targetCalories - consumed.kcal);
  const remainingProtein = Math.max(0, targets.proteinG - consumed.proteinG);
  const progressPct = Math.min(100, Math.round((consumed.kcal / Math.max(1, targets.targetCalories)) * 100));

  const liveToasts: ToastItem[] = useMemo(() => {
    const list: ToastItem[] = [];
    if (consumed.sugarG > WHO_LIMITS.sugarMaxG) {
      list.push({
        kind: "warning",
        title: `Gula ${consumed.sugarG} g (> ${WHO_LIMITS.sugarMaxG} g WHO)`,
        body: "Kurangi minuman atau makanan manis hari ini.",
        action: "Sarankan",
      });
    } else if (consumed.sodiumMg > WHO_LIMITS.sodiumMaxMg) {
      list.push({
        kind: "warning",
        title: `Garam ${consumed.sodiumMg} mg (> ${WHO_LIMITS.sodiumMaxMg} mg WHO)`,
        body: "Pilih menu rendah garam pada jam makan berikutnya.",
        action: "Sarankan",
      });
    }
    if (remainingProtein > 10) {
      list.push({
        kind: "warning",
        title: `Sisa protein ${remainingProtein} g`,
        body: `Target harian ${targets.proteinG} g (terpenuhi ${consumed.proteinG} g).`,
        action: "Sarankan",
      });
    } else {
      list.push({
        kind: "success",
        title: "Target protein tercapai",
        body: `${consumed.proteinG} g dari target ${targets.proteinG} g terpenuhi.`,
      });
    }
    if (mealLogs.length > 0) {
      const latest = mealLogs[0];
      list.push({
        kind: "success",
        title: `${latest.period} tercatat`,
        body: `${latest.name} (${latest.kcal} kkal).`,
      });
    } else {
      list.push({
        kind: "info",
        title: "Belum ada catatan hari ini",
        body: "Catat makanan pertama Anda lewat form atau foto.",
      });
    }
    list.push({
      kind: waterMl >= targets.waterL * 1000 ? "success" : "info",
      title: `Hidrasi ${(waterMl / 1000).toFixed(2)} L / ${targets.waterL} L`,
      body:
        waterMl >= targets.waterL * 1000
          ? "Kebutuhan air harian sudah terpenuhi."
          : "Tambah asupan air putih bertahap.",
    });
    list.push({
      kind: "info",
      title: `Jadwal makan malam ${profile.preferredMealTime || "19:00"} WIB`,
      body: "Sinkronkan pengingat ke Google Calendar Anda.",
      action: "Jadwal",
    });
    return list;
  }, [consumed.sugarG, consumed.sodiumMg, consumed.proteinG, remainingProtein, targets.proteinG, targets.waterL, mealLogs, waterMl, profile.preferredMealTime]);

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
    if (!q) return catalog.slice(0, 4);
    return catalog.filter(
      (f) =>
        f.name.toLowerCase().includes(q) ||
        f.portionLabel.toLowerCase().includes(q) ||
        f.source.toLowerCase().includes(q),
    ).slice(0, 6);
  }, [searchQuery, catalog]);

  const visibleLogs = useMemo(() => {
    if (activePeriod === "Semua") return mealLogs;
    return mealLogs.filter((m) => m.period === activePeriod);
  }, [mealLogs, activePeriod]);

  const handleAddFood = async (food: FoodItem, period: MealPeriod = selectedPeriodForAdd) => {
    const factor = food.gramsDefault / 100;
    const tempId = `log-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const newEntry: DatedMealLogEntry = {
      id: tempId,
      dateKey: selectedDate,
      period,
      time: new Date().toTimeString().slice(0, 5),
      name: food.name,
      portion: food.portionLabel,
      grams: food.gramsDefault,
      source: food.source,
      kcal: Math.round(food.kcalPer100g * factor),
      proteinG: Math.round(food.proteinPer100g * factor),
      carbsG: Math.round(food.carbsPer100g * factor),
      fatG: Math.round(food.fatPer100g * factor),
    };
    setAllLogs((prev) => [newEntry, ...prev]);

    const loggedAtIso =
      selectedDate !== todayKey ? parseDateKeyLocal(selectedDate).toISOString() : undefined;
    const remoteId = await insertRemoteFoodLog(newEntry, food.gramsDefault, null, loggedAtIso).catch(() => null);
    if (remoteId) {
      setAllLogs((prev) =>
        prev.map((item) => (item.id === tempId ? { ...item, id: remoteId } : item))
      );
    }
  };

  const handleRemoveLog = (id: string) => {
    setAllLogs((prev) => prev.filter((item) => item.id !== id));
    deleteRemoteFoodLog(id).catch(() => false);
  };

  const handlePhotoChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setFoodFeedback(null);
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      setFoodFeedback({
        kind: "error",
        text: "Ukuran foto maksimal 5 MB. Pilih foto makanan yang lebih kecil.",
      });
      return;
    }

    const mime = file.type || "image/jpeg";
    setPhotoFile(file);
    setPhotoMime(mime);
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === "string" ? reader.result : "";
      if (result) {
        setPhotoPreviewUrl(result);
        setPhotoBase64(result);
      }
    };
    reader.readAsDataURL(file);
  };

  const appendAnalyzedFood = async (
    data: {
      food_name: string;
      grams: number;
      calories_kcal: number;
      protein_g: number;
      carbs_g: number;
      fat_g: number;
      fiber_g?: number;
      sugar_g?: number;
      sodium_mg?: number;
      quantity?: number;
    },
    imagePath?: string | null,
    multiplierOverride?: number
  ) => {
    const qty = Math.max(1, Math.min(20, multiplierOverride ?? customServings));
    const itemLabelQty = Math.max(1, Math.min(20, Number(data.quantity ?? qty)));
    const scaleFactor = multiplierOverride ? 1 : qty;
    const tempId = `log-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const gramsRounded = Math.max(5, Math.round((Number(data.grams) || 100) * scaleFactor));
    const newEntry: DatedMealLogEntry = {
      id: tempId,
      dateKey: selectedDate,
      period: customPeriod,
      time: new Date().toTimeString().slice(0, 5),
      name: String(data.food_name),
      portion: itemLabelQty > 1 ? `${gramsRounded} g (${itemLabelQty}x)` : `${gramsRounded} g`,
      grams: gramsRounded,
      source: "MANUAL",
      kcal: Math.round(Number(data.calories_kcal) * scaleFactor),
      proteinG: Math.round(Number(data.protein_g) * scaleFactor),
      carbsG: Math.round(Number(data.carbs_g) * scaleFactor),
      fatG: Math.round(Number(data.fat_g) * scaleFactor),
      fiberG: Number(((Number(data.fiber_g ?? 0)) * scaleFactor).toFixed(1)),
      sugarG: Number(((Number(data.sugar_g ?? 0)) * scaleFactor).toFixed(1)),
      sodiumMg: Math.round((Number(data.sodium_mg ?? 0)) * scaleFactor),
    };
    setAllLogs((prev) => [newEntry, ...prev]);
    if (itemLabelQty > 1) {
      setEntryServings((prev) => ({ ...prev, [tempId]: itemLabelQty }));
    }

    const loggedAtIso =
      selectedDate !== todayKey ? parseDateKeyLocal(selectedDate).toISOString() : undefined;
    const remoteId = await insertRemoteFoodLog(newEntry, gramsRounded, imagePath, loggedAtIso).catch(() => null);
    if (remoteId) {
      setAllLogs((prev) =>
        prev.map((item) => (item.id === tempId ? { ...item, id: remoteId } : item))
      );
      setEntryServings((prev) => {
        const currentQty = prev[tempId] ?? itemLabelQty;
        if (currentQty <= 1 && !(tempId in prev)) return prev;
        const next = { ...prev, [remoteId]: currentQty };
        delete next[tempId];
        return next;
      });
    }

    setCustomServings(1);
    setFoodFeedback({
      kind: "ok",
      text: `${newEntry.name} (${newEntry.portion}) dicatat: ${newEntry.kcal} kkal, P ${newEntry.proteinG}g, K ${newEntry.carbsG}g, L ${newEntry.fatG}g.`,
    });
    return newEntry;
  };

  const handleAdjustServings = (entry: MealLogEntry, delta: number) => {
    const curQty = entryServings[entry.id] ?? 1;
    const nextQty = Math.max(1, Math.min(20, curQty + delta));
    if (nextQty === curQty) return;
    const ratio = nextQty / curQty;
    const gramMatch = entry.portion.match(/(\d+(?:\.\d+)?)\s*g/i);
    const curGrams = entry.grams ?? (gramMatch ? Number(gramMatch[1]) : 100 * curQty);
    const nextGrams = Math.max(1, Math.round(curGrams * ratio));
    const nextEntry: MealLogEntry = {
      ...entry,
      portion: nextQty > 1 ? `${nextGrams} g (${nextQty}x)` : `${nextGrams} g`,
      grams: nextGrams,
      kcal: Math.round(entry.kcal * ratio),
      proteinG: Math.round(entry.proteinG * ratio),
      carbsG: Math.round(entry.carbsG * ratio),
      fatG: Math.round(entry.fatG * ratio),
      sugarG: Number(((entry.sugarG ?? 0) * ratio).toFixed(1)),
      sodiumMg: Math.round((entry.sodiumMg ?? 0) * ratio),
      fiberG: Number(((entry.fiberG ?? 0) * ratio).toFixed(1)),
    };
    setEntryServings((prev) => ({ ...prev, [entry.id]: nextQty }));
    setAllLogs((prev) =>
      prev.map((item) => (item.id === entry.id ? { ...item, ...nextEntry } : item))
    );
    void updateRemoteFoodLog(entry.id, {
      portionGram: nextGrams,
      kcal: nextEntry.kcal,
      proteinG: nextEntry.proteinG,
      carbsG: nextEntry.carbsG,
      fatG: nextEntry.fatG,
      sugarG: nextEntry.sugarG,
      sodiumMg: nextEntry.sodiumMg,
      fiberG: nextEntry.fiberG,
    });
  };

  const handleChangePeriod = (entryId: string, newPeriod: MealPeriod) => {
    setAllLogs((prev) =>
      prev.map((item) => (item.id === entryId ? { ...item, period: newPeriod } : item))
    );
    void updateRemoteFoodLogPeriod(entryId, newPeriod);
  };

  const handleAnalyzeCustomText = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = customFoodName.trim();
    if (!trimmed || analyzingFood) return;

    setFoodFeedback(null);
    setAnalyzingFood(true);
    try {
      const parsedWeight = customWeightG.trim() ? Number(customWeightG) : null;
      const jwt = await getSupabaseAccessToken().catch(() => null);
      const res = await fetch(`${API_BASE_URL}/api/nutrition/analyze-text`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(jwt ? { Authorization: `Bearer ${jwt}` } : {}),
        },
        body: JSON.stringify({
          food_name: trimmed,
          weight_grams: parsedWeight && parsedWeight >= 5 ? parsedWeight : null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.detail || "Gagal menganalisis makanan.");
      }
      if (!data.is_food) {
        setFoodFeedback({
          kind: "error",
          text: String(data.reason || "Input tersebut tidak terdeteksi sebagai makanan atau minuman."),
        });
        return;
      }

      if (Array.isArray(data.items) && data.items.length > 1) {
        const loggedItems: MealLogEntry[] = [];
        for (const item of data.items) {
          const entry = await appendAnalyzedFood(item, null, Number(item.quantity ?? 1));
          loggedItems.push(entry);
        }
        const totalKcal = loggedItems.reduce((sum, item) => sum + item.kcal, 0);
        setFoodFeedback({
          kind: "ok",
          text: `${loggedItems.length} item dicatat (${loggedItems.map((i) => i.name).join(", ")}): Total ${totalKcal} kkal.`,
        });
      } else {
        const single = Array.isArray(data.items) && data.items.length === 1 ? data.items[0] : data;
        const parsedQty = Number(single.quantity ?? 1);
        await appendAnalyzedFood(single, null, parsedQty > 1 ? parsedQty : undefined);
      }
      setCustomFoodName("");
      setCustomWeightG("");
    } catch (err) {
      setFoodFeedback({
        kind: "error",
        text: err instanceof Error ? err.message : "Layanan analisis makanan belum merespons.",
      });
    } finally {
      setAnalyzingFood(false);
    }
  };

  const handleAnalyzePhoto = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!photoBase64 || analyzingFood) return;

    setFoodFeedback(null);
    setAnalyzingFood(true);
    try {
      const parsedWeight = customWeightG.trim() ? Number(customWeightG) : null;
      const jwt = await getSupabaseAccessToken().catch(() => null);
      const res = await fetch(`${API_BASE_URL}/api/nutrition/analyze-photo`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(jwt ? { Authorization: `Bearer ${jwt}` } : {}),
        },
        body: JSON.stringify({
          image_base64: photoBase64,
          mime_type: photoMime,
          weight_grams: parsedWeight && parsedWeight >= 5 ? parsedWeight : null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.detail || "Gagal menganalisis foto makanan.");
      }
      if (!data.is_food) {
        setFoodFeedback({
          kind: "error",
          text: String(data.reason || "Foto tersebut tidak terdeteksi berisi makanan atau minuman."),
        });
        return;
      }

      const imagePath = photoFile ? await uploadFoodPhoto(photoFile).catch(() => null) : null;
      if (Array.isArray(data.items) && data.items.length > 1) {
        const loggedItems: MealLogEntry[] = [];
        for (const item of data.items) {
          const entry = await appendAnalyzedFood(item, imagePath, Number(item.quantity ?? 1));
          loggedItems.push(entry);
        }
        const totalKcal = loggedItems.reduce((sum, item) => sum + item.kcal, 0);
        setFoodFeedback({
          kind: "ok",
          text: `${loggedItems.length} item dari foto dicatat (${loggedItems.map((i) => i.name).join(", ")}): Total ${totalKcal} kkal.`,
        });
      } else {
        const single = Array.isArray(data.items) && data.items.length === 1 ? data.items[0] : data;
        await appendAnalyzedFood(single, imagePath);
      }
      setPhotoPreviewUrl(null);
      setPhotoBase64(null);
      setPhotoFile(null);
      setCustomWeightG("");
    } catch (err) {
      setFoodFeedback({
        kind: "error",
        text: err instanceof Error ? err.message : "Gagal memproses foto makanan.",
      });
    } finally {
      setAnalyzingFood(false);
    }
  };

  const handleSaveWeightLog = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = Number(newWeightInput);
    if (!Number.isFinite(parsed) || parsed < 25 || parsed > 300 || savingWeight) return;
    setSavingWeight(true);
    const created = await insertWeightLog(parsed).catch(() => null);
    const entry: WeightLogEntry = created ?? {
      id: `w-${Date.now()}`,
      weightKg: Number(parsed.toFixed(1)),
      note: null,
      recordedAt: new Date().toISOString(),
    };
    setWeightLogs((prev) => [entry, ...prev].slice(0, 20));
    setNewWeightInput("");
    setSavingWeight(false);
  };

  const handleQuickCreate = (actionId: string) => {
    if (actionId === "sarapan") {
      handleAddFood(catalog[4] ?? FOOD_CATALOG[4], "Sarapan");
    } else if (actionId === "siang") {
      handleAddFood(catalog[2] ?? FOOD_CATALOG[2], "Makan Siang");
    } else if (actionId === "air") {
      addWaterMl(500);
    } else if (actionId === "hitung") {
      router.push("/onboarding");
    }
  };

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
          <div className="min-w-0 flex-1">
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

          <div className="app-header-actions flex flex-wrap items-center justify-end gap-2.5 shrink-0 ml-auto">
            <div className="inline-flex items-center gap-1.5 px-3 min-h-[40px] rounded-full bg-white/90 border border-[#E2EAE3] text-xs text-[#112219]">
              <CalendarDays size={14} className="text-[#15803D] shrink-0" />
              <input
                type="date"
                aria-label="Filter tanggal log makan"
                title="Pilih tanggal untuk melihat log makan dan progres nutrisi pada hari tersebut"
                max={todayKey}
                value={selectedDate}
                onChange={(e) => {
                  if (e.target.value) setSelectedDate(e.target.value);
                }}
                className="bg-transparent text-xs font-medium text-[#112219] focus:outline-none tabular-nums"
              />
              {selectedDate !== todayKey && (
                <button
                  type="button"
                  title="Kembali menampilkan log makan hari ini"
                  onClick={() => setSelectedDate(todayKey)}
                  className="ml-1 px-2 py-0.5 rounded-full bg-[#EBF2EC] text-[#15803D] font-semibold hover:bg-[#DCFCE7]"
                >
                  Hari Ini
                </button>
              )}
            </div>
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

        {/* Daily Health, Allergen & WHO Alert Banner */}
        {dailyAlerts.length > 0 && (
          <div
            role="alert"
            className={`p-4 rounded-2xl border flex items-start gap-3 shadow-xs ${
              dailyAlerts.some((a) => a.kind === "danger")
                ? "bg-[#FEF2F2] border-[#FCA5A5] text-[#991B1B]"
                : "bg-[#FFFBEB] border-[#FCD34D] text-[#92400E]"
            }`}
          >
            <AlertTriangle
              size={18}
              className={`shrink-0 mt-0.5 ${
                dailyAlerts.some((a) => a.kind === "danger") ? "text-[#DC2626]" : "text-[#B45309]"
              }`}
            />
            <div className="text-xs space-y-1">
              <p className="font-semibold">Peringatan Gizi, Pantangan & Hidrasi</p>
              {dailyAlerts.map((item) => (
                <p key={item.text}>{item.text}</p>
              ))}
              <p className="text-[11px] opacity-85">
                Tanyakan ke Asisten MBG untuk rekomendasi menu penyeimbang sesuai kondisi hari ini.
              </p>
            </div>
          </div>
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
                hideAction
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
                  unit: "g",
                  color: "#15803D",
                },
                {
                  name: "Karbohidrat",
                  now: consumed.carbsG,
                  target: targets.carbsG,
                  unit: "g",
                  color: "#4D7C0F",
                },
                {
                  name: "Lemak",
                  now: consumed.fatG,
                  target: targets.fatG,
                  unit: "g",
                  color: "#B45309",
                },
                {
                  name: "Gula (WHO)",
                  now: consumed.sugarG,
                  target: WHO_LIMITS.sugarMaxG,
                  unit: "g",
                  color: consumed.sugarG > WHO_LIMITS.sugarMaxG ? "#DC2626" : consumed.sugarG > WHO_LIMITS.sugarIdealG ? "#D97706" : "#15803D",
                },
                {
                  name: "Garam/Natrium",
                  now: consumed.sodiumMg,
                  target: WHO_LIMITS.sodiumMaxMg,
                  unit: "mg",
                  color: consumed.sodiumMg > WHO_LIMITS.sodiumMaxMg ? "#DC2626" : "#0F766E",
                },
                {
                  name: "Serat (WHO)",
                  now: consumed.fiberG,
                  target: WHO_LIMITS.fiberTargetG,
                  unit: "g",
                  color: "#16A34A",
                },
              ].map((m) => {
                const w = Math.min(100, Math.round((m.now / Math.max(1, m.target)) * 100));
                return (
                  <div key={m.name}>
                    <div className="flex justify-between items-baseline gap-2 text-xs mb-1">
                      <span className="font-medium text-[#112219] truncate">{m.name}</span>
                      <span className="tabular-nums text-[#47554B] shrink-0">
                        <strong className="text-[#112219]">{m.now}</strong> / {m.target} {m.unit}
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
                title="Tambah 250 ml (1 gelas air putih) ke progres hidrasi harian"
                onClick={() => addWaterMl(250)}
                className="min-h-[36px] px-3 rounded-xl bg-white border border-[#E2EAE3] text-xs font-semibold text-[#15803D] hover:bg-[#EBF2EC]"
              >
                +250 ml
              </button>
            </div>
          </div>

          {/* KPI 3: StackedBars 20-day / Week View + Quick Weight Log */}
          <div className="lg:col-span-4 glass-card glass-hover rounded-[24px] p-6 flex flex-col justify-between gap-4 overflow-hidden">
            <StackedBars
              title="Tren Asupan 20 Hari"
              unit="kkal"
              categories={["Protein", "Karbo", "Lemak", "Serat"]}
              dayLabel="Hari"
              weekLabel="Minggu"
              overLabel="Surplus"
              dayBars={dayBars}
              weekBars={weekBars}
            />
            <form
              onSubmit={handleSaveWeightLog}
              className="w-full pt-3 border-t border-[#E2EAE3] flex items-center justify-between gap-2"
            >
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <label htmlFor="quick-weight-log" className="block text-[11px] font-semibold text-[#5C6B60]">
                    Timbangan Terbaru
                  </label>
                  <Link
                    href="/app/progres"
                    title="Buka halaman Monitoring Bobot & Forecast Berat Badan"
                    className="text-[11px] font-semibold text-[#15803D] hover:underline"
                  >
                    Grafik &amp; Forecast
                  </Link>
                </div>
                <p className="text-xs font-semibold text-[#112219] tabular-nums">
                  {(weightLogs[0]?.weightKg ?? profile.weightKg).toFixed(1)} kg
                  {weightLogs.length > 0 ? ` (${weightLogs.length} catatan)` : ""}
                </p>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <input
                  id="quick-weight-log"
                  type="number"
                  min={25}
                  max={300}
                  step="0.1"
                  placeholder="kg"
                  value={newWeightInput}
                  onChange={(e) => setNewWeightInput(e.target.value)}
                  className="w-20 min-h-[36px] px-2.5 rounded-xl border border-[#E2EAE3] bg-white text-xs tabular-nums"
                />
                <button
                  type="submit"
                  title="Simpan catatan berat badan terbaru (kg)"
                  disabled={savingWeight || !newWeightInput.trim()}
                  className="min-h-[36px] px-3 rounded-xl bg-[#15803D] text-white text-xs font-semibold hover:bg-[#166534] disabled:opacity-50"
                >
                  {savingWeight ? "..." : "Catat"}
                </button>
              </div>
            </form>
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
                    {selectedDate === todayKey
                      ? "Log Makan Hari Ini"
                      : `Log Makan (${formatShortIdDate(parseDateKeyLocal(selectedDate))})`}
                  </h2>
                  <p className="text-xs text-[#5C6B60]">
                    Ketik menu sendiri, unggah foto makanan, atau pilih menu cepat di bawah.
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

              {/* Custom AI Food Input & Photo Upload */}
              <div className="mb-4 p-4 rounded-2xl glass-well space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[#112219]">
                    Catat Makanan Sendiri / Foto
                  </span>
                  <div className="inline-flex rounded-full bg-white p-0.5 border border-[#E2EAE3] text-xs font-medium">
                    <button
                      type="button"
                      onClick={() => {
                        setEntryMode("text");
                        setFoodFeedback(null);
                      }}
                      className={`min-h-[30px] px-3 rounded-full inline-flex items-center gap-1.5 transition-colors ${
                        entryMode === "text"
                          ? "bg-[#15803D] text-white"
                          : "text-[#47554B] hover:text-[#112219]"
                      }`}
                    >
                      <Utensils size={12} />
                      <span>Ketik Makanan</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEntryMode("photo");
                        setFoodFeedback(null);
                      }}
                      className={`min-h-[30px] px-3 rounded-full inline-flex items-center gap-1.5 transition-colors ${
                        entryMode === "photo"
                          ? "bg-[#15803D] text-white"
                          : "text-[#47554B] hover:text-[#112219]"
                      }`}
                    >
                      <Camera size={12} />
                      <span>Upload Foto</span>
                    </button>
                  </div>
                </div>

                {entryMode === "text" ? (
                  <form onSubmit={handleAnalyzeCustomText} className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
                    <div className="sm:col-span-8">
                      <label htmlFor="custom-food-name" className="block text-[11px] font-medium text-[#5C6B60] mb-1">
                        Nama makanan / minuman (bisa lebih dari 1 item)
                      </label>
                      <input
                        id="custom-food-name"
                        type="text"
                        value={customFoodName}
                        onChange={(e) => setCustomFoodName(e.target.value)}
                        placeholder="Mis. Telur balado 2 sama nasi uduk 2 sendok nasi"
                        className="w-full min-h-[42px] px-3 rounded-xl border border-[#E2EAE3] bg-white text-xs text-[#112219]"
                      />
                    </div>
                    <div className="sm:col-span-4">
                      <label htmlFor="custom-food-weight" className="block text-[11px] font-medium text-[#5C6B60] mb-1">
                        Berat (g, opsional)
                      </label>
                      <input
                        id="custom-food-weight"
                        type="number"
                        min={5}
                        max={2000}
                        value={customWeightG}
                        onChange={(e) => setCustomWeightG(e.target.value)}
                        placeholder="Auto"
                        className="w-full min-h-[42px] px-3 rounded-xl border border-[#E2EAE3] bg-white text-xs text-[#112219] tabular-nums"
                      />
                    </div>
                    <div className="sm:col-span-4">
                      <span className="block text-[11px] font-medium text-[#5C6B60] mb-1">
                        Porsi / Butir
                      </span>
                      <div className="min-h-[42px] px-2 rounded-xl border border-[#E2EAE3] bg-white flex items-center justify-between gap-1">
                        <button
                          type="button"
                          onClick={() => setCustomServings((s) => Math.max(1, s - 1))}
                          aria-label="Kurangi porsi"
                          title="Kurangi jumlah porsi/butir"
                          className="w-7 h-7 rounded-lg hover:bg-[#EBF2EC] text-[#47554B] flex items-center justify-center"
                        >
                          <Minus size={13} />
                        </button>
                        <span className="text-xs font-semibold text-[#112219] tabular-nums">
                          {customServings}x
                        </span>
                        <button
                          type="button"
                          onClick={() => setCustomServings((s) => Math.min(20, s + 1))}
                          aria-label="Tambah porsi"
                          title="Tambah jumlah porsi/butir (maksimal 20x)"
                          className="w-7 h-7 rounded-lg hover:bg-[#EBF2EC] text-[#15803D] flex items-center justify-center"
                        >
                          <Plus size={13} />
                        </button>
                      </div>
                    </div>
                    <div className="sm:col-span-5">
                      <label htmlFor="custom-food-period" className="block text-[11px] font-medium text-[#5C6B60] mb-1">
                        Waktu
                      </label>
                      <select
                        id="custom-food-period"
                        value={customPeriod}
                        onChange={(e) => setCustomPeriod(e.target.value as MealPeriod)}
                        className="w-full min-h-[42px] px-3 rounded-xl border border-[#E2EAE3] bg-white text-xs text-[#112219]"
                      >
                        <option value="Sarapan">Sarapan</option>
                        <option value="Makan Siang">Makan Siang</option>
                        <option value="Camilan">Camilan</option>
                        <option value="Makan Malam">Makan Malam</option>
                      </select>
                    </div>
                    <div className="sm:col-span-3">
                      <button
                        type="submit"
                        disabled={analyzingFood || !customFoodName.trim()}
                        className="w-full min-h-[42px] px-3 rounded-xl bg-[#15803D] hover:bg-[#166534] text-white text-xs font-semibold transition-colors disabled:opacity-60"
                      >
                        {analyzingFood ? "Menghitung..." : "Catat"}
                      </button>
                    </div>
                  </form>
                ) : (
                  <form onSubmit={handleAnalyzePhoto} className="space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
                      <div className="sm:col-span-8">
                        <label
                          htmlFor="custom-food-photo"
                          className="w-full min-h-[42px] px-3 rounded-xl border border-dashed border-[#A7C4AE] bg-white hover:border-[#15803D] text-xs font-medium text-[#112219] flex items-center gap-2 cursor-pointer"
                        >
                          <Upload size={14} className="text-[#15803D] shrink-0" />
                          <span className="truncate">
                            {photoPreviewUrl ? "Ganti foto makanan" : "Pilih foto (PNG/JPG/WebP)"}
                          </span>
                        </label>
                        <input
                          id="custom-food-photo"
                          type="file"
                          accept="image/png,image/jpeg,image/webp"
                          onChange={handlePhotoChange}
                          className="sr-only"
                        />
                      </div>
                      <div className="sm:col-span-4">
                        <label htmlFor="photo-food-weight" className="block text-[11px] font-medium text-[#5C6B60] mb-1">
                          Berat (g, opsional)
                        </label>
                        <input
                          id="photo-food-weight"
                          type="number"
                          min={5}
                          max={2000}
                          value={customWeightG}
                          onChange={(e) => setCustomWeightG(e.target.value)}
                          placeholder="Auto"
                          className="w-full min-h-[42px] px-3 rounded-xl border border-[#E2EAE3] bg-white text-xs text-[#112219] tabular-nums"
                        />
                      </div>
                      <div className="sm:col-span-7">
                        <label htmlFor="photo-food-period" className="block text-[11px] font-medium text-[#5C6B60] mb-1">
                          Waktu
                        </label>
                        <select
                          id="photo-food-period"
                          value={customPeriod}
                          onChange={(e) => setCustomPeriod(e.target.value as MealPeriod)}
                          className="w-full min-h-[42px] px-3 rounded-xl border border-[#E2EAE3] bg-white text-xs text-[#112219]"
                        >
                          <option value="Sarapan">Sarapan</option>
                          <option value="Makan Siang">Makan Siang</option>
                          <option value="Camilan">Camilan</option>
                          <option value="Makan Malam">Makan Malam</option>
                        </select>
                      </div>
                      <div className="sm:col-span-5">
                        <button
                          type="submit"
                          disabled={analyzingFood || !photoBase64}
                          className="w-full min-h-[42px] px-3.5 rounded-xl bg-[#15803D] hover:bg-[#166534] text-white text-xs font-semibold transition-colors disabled:opacity-60"
                        >
                          {analyzingFood ? "Menganalisis..." : "Analisis Foto"}
                        </button>
                      </div>
                    </div>
                    {photoPreviewUrl && (
                      <div className="flex items-center gap-3 p-2.5 rounded-xl bg-white border border-[#E2EAE3]">
                        <img
                          src={photoPreviewUrl}
                          alt="Pratinjau foto makanan"
                          className="w-12 h-12 rounded-lg object-cover shrink-0"
                        />
                        <p className="text-[11px] text-[#47554B]">
                          Foto siap dianalisis. Kosongkan berat bila ingin diestimasi otomatis dari gambar.
                        </p>
                      </div>
                    )}
                  </form>
                )}

                {foodFeedback && (
                  <div
                    role="status"
                    className={`p-3 rounded-xl text-xs flex items-start gap-2 ${
                      foodFeedback.kind === "error"
                        ? "bg-[#FFFBEB] border border-[#FDE68A] text-[#92400E]"
                        : "bg-[#ECFDF5] border border-[#A7F3D0] text-[#065F46]"
                    }`}
                  >
                    {foodFeedback.kind === "error" ? (
                      <AlertTriangle size={14} className="shrink-0 mt-0.5 text-[#B45309]" />
                    ) : (
                      <CheckCircle2 size={14} className="shrink-0 mt-0.5 text-[#15803D]" />
                    )}
                    <span>{foodFeedback.text}</span>
                  </div>
                )}
              </div>

              {/* Quick Add Pills */}
              <div className="mb-4 p-3 rounded-2xl glass-well flex flex-wrap items-center gap-2">
                <span className="text-xs font-medium text-[#5C6B60]">Tambah cepat:</span>
                {catalog.slice(0, 4).map((food) => (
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
                    Ketik menu sendiri, unggah foto makanan, atau gunakan tombol tambah cepat di atas.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setActivePeriod("Semua");
                      setSelectedDate(todayKey);
                    }}
                    className="min-h-[40px] px-4 rounded-xl bg-[#15803D] text-white text-xs font-semibold"
                  >
                    Tampilkan Semua Hari Ini
                  </button>
                </div>
              ) : (
                <div className="divide-y divide-[#E2EAE3]">
                  {visibleLogs.map((entry) => {
                    const qty = entryServings[entry.id] ?? 1;
                    const isExpanded = expandedLogId === entry.id;
                    const micro = getEntryMicros(entry);
                    return (
                    <div key={entry.id} className="py-3.5 space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <select
                              aria-label={`Ubah waktu makan ${entry.name}`}
                              title="Ubah kategori waktu makan (Sarapan, Makan Siang, Camilan, Makan Malam)"
                              value={entry.period}
                              onChange={(e) => handleChangePeriod(entry.id, e.target.value as MealPeriod)}
                              className="px-2.5 py-0.5 rounded-full bg-[#EBF2EC] text-[#15803D] text-[11px] font-semibold border border-[#CDE3D1] cursor-pointer focus:outline-none focus:ring-2 focus:ring-[#15803D]/30"
                            >
                              <option value="Sarapan">Sarapan</option>
                              <option value="Makan Siang">Makan Siang</option>
                              <option value="Camilan">Camilan</option>
                              <option value="Makan Malam">Makan Malam</option>
                            </select>
                            <span className="text-xs text-[#5C6B60] tabular-nums">
                              {entry.time}
                            </span>
                            <span className="text-[11px] px-2 py-0.5 rounded-full bg-[#FAFCFA] border border-[#E2EAE3] text-[#47554B]">
                              {entry.source === "MANUAL" ? "Kustom" : entry.source}
                            </span>
                          </div>
                          <button
                            type="button"
                            title={isExpanded ? "Tutup detail gizi" : "Klik untuk melihat detail gula, garam/natrium, serat, dan sumber nutrisi"}
                            onClick={() => setExpandedLogId(isExpanded ? null : entry.id)}
                            className="text-left group mt-1 inline-flex items-center gap-1.5 max-w-full"
                          >
                            <span className="text-sm font-semibold text-[#112219] group-hover:text-[#15803D] truncate transition-colors">
                              {entry.name}
                            </span>
                            {isExpanded ? (
                              <ChevronUp size={14} className="text-[#15803D] shrink-0" />
                            ) : (
                              <ChevronDown size={14} className="text-[#5C6B60] shrink-0" />
                            )}
                          </button>
                          <p className="text-xs text-[#5C6B60] tabular-nums">
                            {entry.portion} · P {entry.proteinG}g · K {entry.carbsG}g · L {entry.fatG}g
                          </p>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <div className="inline-flex items-center rounded-xl border border-[#E2EAE3] bg-[#FAFCFA] px-1 h-8 gap-1">
                            <button
                              type="button"
                              onClick={() => handleAdjustServings(entry, -1)}
                              disabled={qty <= 1}
                              aria-label={`Kurangi porsi ${entry.name}`}
                              title="Kurangi 1 porsi"
                              className="w-6 h-6 rounded-lg hover:bg-[#EBF2EC] text-[#47554B] disabled:opacity-35 flex items-center justify-center"
                            >
                              <Minus size={12} />
                            </button>
                            <span className="text-[11px] font-semibold text-[#112219] tabular-nums min-w-[20px] text-center">
                              {qty}x
                            </span>
                            <button
                              type="button"
                              onClick={() => handleAdjustServings(entry, 1)}
                              disabled={qty >= 20}
                              aria-label={`Tambah porsi ${entry.name}`}
                              title="Tambah 1 porsi (maksimal 20x)"
                              className="w-6 h-6 rounded-lg hover:bg-[#EBF2EC] text-[#15803D] disabled:opacity-35 flex items-center justify-center"
                            >
                              <Plus size={12} />
                            </button>
                          </div>
                          <span className="text-sm font-bold text-[#112219] tabular-nums min-w-[64px] text-right">
                            {entry.kcal} kkal
                          </span>
                          <button
                            type="button"
                            onClick={() => handleRemoveLog(entry.id)}
                            aria-label={`Hapus ${entry.name}`}
                            title={`Hapus ${entry.name} dari log makan`}
                            className="w-9 h-9 rounded-xl border border-[#E2EAE3] text-[#5C6B60] hover:text-[#B45309] hover:border-[#B45309] flex items-center justify-center transition-colors"
                          >
                            <Trash2 size={15} />
                          </button>
                        </div>
                      </div>

                      {isExpanded && (
                        <div className="p-3 rounded-2xl bg-[#F4F8F5] border border-[#DCE8DF] grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px] tabular-nums">
                          <div>
                            <span className="text-[#5C6B60] block">Energi</span>
                            <strong className="text-[#112219]">{entry.kcal} kkal</strong>
                          </div>
                          <div>
                            <span className="text-[#5C6B60] block">Protein</span>
                            <strong className="text-[#15803D]">{entry.proteinG} g</strong>
                          </div>
                          <div>
                            <span className="text-[#5C6B60] block">Karbohidrat</span>
                            <strong className="text-[#112219]">{entry.carbsG} g</strong>
                          </div>
                          <div>
                            <span className="text-[#5C6B60] block">Lemak</span>
                            <strong className="text-[#112219]">{entry.fatG} g</strong>
                          </div>
                          <div>
                            <span className="text-[#5C6B60] block">Gula</span>
                            <strong className="text-[#112219]">{micro.sugarG} g</strong>
                          </div>
                          <div>
                            <span className="text-[#5C6B60] block">Garam / Natrium</span>
                            <strong className="text-[#112219]">{micro.sodiumMg} mg</strong>
                          </div>
                          <div>
                            <span className="text-[#5C6B60] block">Serat</span>
                            <strong className="text-[#112219]">{micro.fiberG} g</strong>
                          </div>
                          <div>
                            <span className="text-[#5C6B60] block">Takaran / Porsi</span>
                            <strong className="text-[#112219]">{entry.portion}</strong>
                          </div>
                        </div>
                      )}
                    </div>
                  );})}
                </div>
              )}
            </div>

          </div>

          {/* Right 5 Cols: Checklist + Shortcut Cards + ToastStack */}
          <div className="lg:col-span-5 space-y-6">
            {/* Daily Habits Bencho Checklist */}
            <div className="glass-card glass-hover rounded-[24px] p-6 space-y-5">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-[#15803D]">
                  Target Perilaku Harian
                </p>
                <h2 className="font-editorial text-2xl text-[#112219] mt-1">
                  Checklist Kebiasaan Baik
                </h2>
                <p className="text-xs text-[#47554B] mt-1.5 leading-relaxed">
                  Centang kebiasaan harian untuk menjaga konsistensi defisit dan asupan
                  serat sepanjang hari.
                </p>
              </div>
              <Checklist
                initialItems={[
                  {
                    text: "Sarapan tinggi protein (>= 15g)",
                    done: mealLogs.some((m) => m.period === "Sarapan" && m.proteinG >= 15),
                  },
                  {
                    text: `Minum ${targets.waterL} L air putih`,
                    done: waterMl >= targets.waterL * 1000,
                  },
                  {
                    text: `Makan malam <= ${profile.preferredMealTime || "19:00"} WIB`,
                    done: mealLogs.some((m) => m.period === "Makan Malam"),
                  },
                ]}
                addLabel="Tambah kebiasaan"
                placeholder="Kebiasaan baru..."
              />
            </div>

            {/* Dedicated Feature Shortcuts */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-4">
              <Link
                href="/app/jadwal"
                className="glass-card glass-hover rounded-[24px] p-5 flex items-center justify-between gap-3 group"
              >
                <div className="flex items-center gap-3">
                  <span className="w-10 h-10 rounded-xl bg-[#EBF2EC] text-[#15803D] flex items-center justify-center shrink-0">
                    <CalendarDays size={18} />
                  </span>
                  <div>
                    <p className="text-sm font-semibold text-[#112219]">
                      Jadwal Makan &amp; Calendar
                    </p>
                    <p className="text-xs text-[#5C6B60]">
                      Atur jam pengingat harian ke Google Calendar
                    </p>
                  </div>
                </div>
                <ArrowRight
                  size={16}
                  className="text-[#5C6B60] group-hover:text-[#15803D] shrink-0 transition-colors"
                />
              </Link>

              <Link
                href="/app/asisten"
                className="glass-card glass-hover rounded-[24px] p-5 flex items-center justify-between gap-3 group"
              >
                <div className="flex items-center gap-3">
                  <span className="w-10 h-10 rounded-xl bg-[#EBF2EC] text-[#15803D] flex items-center justify-center shrink-0">
                    <MessageCircle size={18} />
                  </span>
                  <div>
                    <p className="text-sm font-semibold text-[#112219]">
                      Asisten MBG (WA &amp; Telegram)
                    </p>
                    <p className="text-xs text-[#5C6B60]">
                      Tanya rekomendasi menu dari sisa kalori Anda
                    </p>
                  </div>
                </div>
                <ArrowRight
                  size={16}
                  className="text-[#5C6B60] group-hover:text-[#15803D] shrink-0 transition-colors"
                />
              </Link>
            </div>

            {/* ToastStack Notifications */}
            <div className="glass-card glass-hover rounded-[24px] p-6 flex flex-col items-center gap-3">
              <div className="w-full flex items-center justify-between">
                <h2 className="font-editorial text-xl text-[#112219]">
                  Notifikasi &amp; Peringatan
                </h2>
              </div>
              <ToastStack
                items={liveToasts}
                onActionClick={(toast) => {
                  if (toast.action === "Jadwal") {
                    router.push("/app/jadwal");
                  } else {
                    router.push("/app/asisten");
                  }
                }}
              />
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
