"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { AlertTriangle, Scale, Trash2, TrendingDown, TrendingUp } from "lucide-react";
import { AppShellSidebar } from "@/components/AppShellSidebar";
import { BenchoRadioGroup, RadioOption } from "@/components/bencho/radio-group/BenchoRadioGroup";
import { LabelInput } from "@/components/bencho/label-input/LabelInput";
import { Checklist } from "@/components/bencho/checklist/Checklist";
import { ToastItem, ToastStack } from "@/components/bencho/toast-stack/ToastStack";
import {
  calculateNutritionTargets,
  calculateWeightTrendAndForecast,
  classifyBmiAsiaPacific,
  DEFAULT_PROFILE,
  formatShortIdDate,
  UserNutritionProfile,
} from "@/lib/nutrition";
import {
  deleteWeightLog,
  fetchRemoteFoodLogsHistory,
  fetchRemoteUserProfile,
  fetchWeightLogs,
  insertWeightLog,
  toLocalDateKey,
  WeightLogEntry,
} from "@/lib/supabase/data";

type RangeDays = 7 | 30 | 90;
type CalorieMode = "actual" | "-500" | "-300" | "0" | "300";

function formatShortDate(iso: string): string {
  return formatShortIdDate(new Date(iso));
}

function InfoBadge({ label, text }: { label: string; text: string }) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  const btnRef = useRef<HTMLButtonElement | null>(null);

  const updatePos = () => {
    const el = btnRef.current;
    if (!el || typeof window === "undefined") return;
    const rect = el.getBoundingClientRect();
    const width = 256;
    const left = Math.max(12, Math.min(window.innerWidth - width - 12, rect.right - width));
    const top = Math.min(window.innerHeight - 140, rect.bottom + 8);
    setPos({ top, left });
  };

  const handleOpen = () => {
    updatePos();
    setOpen(true);
  };

  return (
    <div
      className="relative inline-flex"
      onMouseEnter={handleOpen}
      onMouseLeave={() => setOpen(false)}
    >
      <button
        ref={btnRef}
        type="button"
        aria-label={`Penjelasan ${label}`}
        aria-expanded={open}
        onClick={() => {
          if (open) setOpen(false);
          else handleOpen();
        }}
        onBlur={() => setOpen(false)}
        className="w-5 h-5 rounded-full border border-[#CDE3D1] bg-[#F3F7F4] text-[#15803D] hover:bg-[#15803D] hover:text-white text-[11px] font-bold leading-none flex items-center justify-center transition-colors"
      >
        !
      </button>
      {open &&
        pos &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            role="tooltip"
            style={{ top: pos.top, left: pos.left }}
            className="fixed z-[9999] w-64 p-3.5 rounded-2xl bg-white border border-[#DCE8DF] shadow-xl text-[11px] leading-relaxed text-[#112219] text-left pointer-events-none"
          >
            <p className="font-semibold text-[#15803D] mb-0.5">{label}</p>
            <p className="text-[#47554B]">{text}</p>
          </div>,
          document.body
        )}
    </div>
  );
}

export default function WeightProgressPage() {
  const router = useRouter();
  const [profile, setProfile] = useState<UserNutritionProfile>(DEFAULT_PROFILE);
  const [weightLogs, setWeightLogs] = useState<WeightLogEntry[]>([]);
  const [rangeDays, setRangeDays] = useState<RangeDays>(30);
  const [targetWeightKg, setTargetWeightKg] = useState<number>(67);
  const [targetWeightInput, setTargetWeightInput] = useState<string>("67");
  const [calorieMode, setCalorieMode] = useState<CalorieMode>("actual");
  const [avgDailyKcal, setAvgDailyKcal] = useState<number | null>(null);
  const [newWeightText, setNewWeightText] = useState("");
  const [newNoteText, setNewNoteText] = useState("");
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const [hoveredPt, setHoveredPt] = useState<{
    x: number;
    y: number;
    title: string;
    dateLabel: string;
    weightKg: number;
    maKg?: number;
    kind: "actual" | "forecast";
  } | null>(null);

  useEffect(() => {
    let active = true;
    try {
      const savedProfile =
        window.localStorage.getItem("mbg_profile") ??
        window.localStorage.getItem("sajigizi_profile");
      if (savedProfile) {
        const parsed = { ...DEFAULT_PROFILE, ...JSON.parse(savedProfile) };
        setProfile(parsed);
        const initialTarget =
          parsed.goal === "deficit"
            ? Math.max(45, Math.round(parsed.weightKg - 4))
            : parsed.goal === "surplus"
              ? Math.min(120, Math.round(parsed.weightKg + 4))
              : Math.round(parsed.weightKg);
        setTargetWeightKg(initialTarget);
        setTargetWeightInput(String(initialTarget));
      }
      let hasSavedTarget = false;
      const savedTarget = window.localStorage.getItem("mbg_target_weight_kg");
      const savedTargetNum = savedTarget ? Number(savedTarget) : NaN;
      if (Number.isFinite(savedTargetNum) && savedTargetNum >= 35 && savedTargetNum <= 250) {
        setTargetWeightKg(savedTargetNum);
        setTargetWeightInput(String(savedTargetNum));
        hasSavedTarget = true;
      }

      fetchRemoteUserProfile()
        .then(({ profile: remote }) => {
          if (!active || !remote) return;
          setProfile(remote);
          if (!hasSavedTarget) {
            const remoteTarget =
              remote.goal === "deficit"
                ? Math.max(45, Math.round(remote.weightKg - 4))
                : remote.goal === "surplus"
                  ? Math.min(120, Math.round(remote.weightKg + 4))
                  : Math.round(remote.weightKg);
            setTargetWeightKg(remoteTarget);
            setTargetWeightInput(String(remoteTarget));
          }
        })
        .catch(() => {});
    } catch {
      fetchRemoteUserProfile()
        .then(({ profile: remote }) => {
          if (!active || !remote) return;
          setProfile(remote);
        })
        .catch(() => {});
    }

    fetchWeightLogs(90)
      .then((rows) => {
        if (active && rows.length > 0) setWeightLogs(rows);
      })
      .catch(() => {});

    fetchRemoteFoodLogsHistory(14)
      .then(({ logs }) => {
        if (!active || !logs || logs.length === 0) return;
        const todayStr = toLocalDateKey(new Date());
        const byDay = new Map<string, number>();
        for (const item of logs) {
          byDay.set(item.dateKey, (byDay.get(item.dateKey) ?? 0) + item.kcal);
        }
        const completedDays = Array.from(byDay.entries())
          .filter(([dk]) => dk !== todayStr)
          .map(([, v]) => v);
        const dayVals = completedDays.length > 0 ? completedDays : Array.from(byDay.values());
        if (dayVals.length > 0) {
          const avgKcal = dayVals.reduce((s, v) => s + v, 0) / dayVals.length;
          setAvgDailyKcal(Math.round(avgKcal));
        }
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, []);

  const targets = useMemo(() => calculateNutritionTargets(profile), [profile]);
  const actualKcalDelta = useMemo(
    () => (avgDailyKcal !== null ? Math.round(avgDailyKcal - targets.tdee) : null),
    [avgDailyKcal, targets.tdee]
  );

  const filteredLogsDesc = useMemo(() => {
    const cutoff = new Date();
    cutoff.setDate(cutoff.getDate() - rangeDays);
    return weightLogs.filter((row) => new Date(row.recordedAt).getTime() >= cutoff.getTime());
  }, [weightLogs, rangeDays]);

  const effectiveKcalDelta = useMemo(() => {
    if (calorieMode === "actual") {
      return actualKcalDelta ?? targets.calorieDelta;
    }
    return Number(calorieMode);
  }, [calorieMode, actualKcalDelta, targets.calorieDelta]);

  const forecast = useMemo(
    () =>
      calculateWeightTrendAndForecast({
        samplesDesc: filteredLogsDesc,
        fallbackWeightKg: weightLogs[0]?.weightKg ?? profile.weightKg,
        targetWeightKg,
        kcalDeltaPerDay: effectiveKcalDelta,
      }),
    [filteredLogsDesc, weightLogs, profile.weightKg, targetWeightKg, effectiveKcalDelta]
  );

  const bmiInfo = useMemo(
    () => classifyBmiAsiaPacific(forecast.currentWeightKg, profile.heightCm),
    [forecast.currentWeightKg, profile.heightCm]
  );

  const calorieOptions: readonly RadioOption<CalorieMode>[] = useMemo(
    () => [
      {
        value: "actual",
        label: "Sesuai Pola Aktual",
        hint:
          actualKcalDelta !== null
            ? `${actualKcalDelta >= 0 ? "+" : ""}${actualKcalDelta} kkal/hari`
            : `${targets.calorieDelta >= 0 ? "+" : ""}${targets.calorieDelta} kkal/hari`,
      },
      { value: "-500", label: "Defisit Terkendali", hint: "-500 kkal/hari" },
      { value: "-300", label: "Defisit Ringan", hint: "-300 kkal/hari" },
      { value: "0", label: "Maintenance", hint: "0 kkal/hari" },
      { value: "300", label: "Surplus Massa Otot", hint: "+300 kkal/hari" },
    ],
    [actualKcalDelta, targets.calorieDelta]
  );

  const toasts: ToastItem[] = useMemo(() => {
    const list: ToastItem[] = [];
    if (forecast.safetyWarning) {
      list.push({
        kind: "warning",
        title: "Catatan Keamanan Laju Berat",
        body: forecast.safetyWarning,
        action: "Konsultasi",
      });
    }
    if (weightLogs.length < 3) {
      list.push({
        kind: "info",
        title: `${weightLogs.length} / 3 catatan timbangan`,
        body: "Catat minimal 3 kali dalam 5 hari agar forecast ikut menyesuaikan tren nyata tubuhmu.",
      });
    } else {
      list.push({
        kind: "success",
        title: "Model Forecast Gabungan Aktif",
        body: "Menggabungkan tren timbangan nyata dan neraca kalori harian.",
      });
    }
    return list;
  }, [forecast.safetyWarning, weightLogs.length]);

  const handleSaveWeight = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = Number(newWeightText.replace(",", "."));
    if (!Number.isFinite(parsed) || parsed < 25 || parsed > 300 || saving) {
      setFeedback({ kind: "error", text: "Masukkan berat badan valid antara 25 sampai 300 kg." });
      return;
    }
    setSaving(true);
    setFeedback(null);
    const saved = await insertWeightLog(parsed, newNoteText).catch(() => null);
    const entry: WeightLogEntry = saved ?? {
      id: `w-${Date.now()}`,
      weightKg: Number(parsed.toFixed(1)),
      note: newNoteText.trim() || null,
      recordedAt: new Date().toISOString(),
    };
    setWeightLogs((prev) => [entry, ...prev]);
    setNewWeightText("");
    setNewNoteText("");
    setSaving(false);
    setFeedback({
      kind: "ok",
      text: `Timbangan ${entry.weightKg.toFixed(1)} kg tersimpan.`,
    });
  };

  const handleDeleteWeight = (id: string) => {
    setWeightLogs((prev) => prev.filter((item) => item.id !== id));
    void deleteWeightLog(id);
  };

  const chartData = useMemo(() => {
    const asc = [...filteredLogsDesc].reverse();
    const actualPts =
      asc.length > 0
        ? asc.map((row, idx) => ({
            label: formatShortDate(row.recordedAt),
            weight: row.weightKg,
            ma: forecast.movingAveragesKg[idx] ?? row.weightKg,
          }))
        : [
            {
              label: "Hari Ini",
              weight: forecast.currentWeightKg,
              ma: forecast.currentWeightKg,
            },
          ];

    const addDaysLabel = (days: number) => {
      const dt = new Date();
      dt.setDate(dt.getDate() + days);
      return formatShortIdDate(dt);
    };

    const forecastPts = [
      { label: "Sekarang", dateLabel: addDaysLabel(0), weight: forecast.currentWeightKg },
      { label: "+4 Mg", dateLabel: `Est. ${addDaysLabel(28)}`, weight: forecast.projected4wKg },
      { label: "+8 Mg", dateLabel: `Est. ${addDaysLabel(56)}`, weight: forecast.projected8wKg },
      { label: "+12 Mg", dateLabel: `Est. ${addDaysLabel(84)}`, weight: forecast.projected12wKg },
    ];

    const allW = [
      ...actualPts.map((p) => p.weight),
      ...forecastPts.map((p) => p.weight),
      targetWeightKg,
    ];
    const minW = Math.floor(Math.min(...allW) - 1);
    const maxW = Math.ceil(Math.max(...allW) + 1);
    const W = 640;
    const H = 220;
    const padL = 42;
    const padR = 20;
    const padT = 18;
    const padB = 30;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;
    const totalPts = Math.max(2, actualPts.length + forecastPts.length - 1);
    const xOf = (idx: number) => padL + (idx / (totalPts - 1)) * plotW;
    const yOf = (w: number) => padT + ((maxW - w) / Math.max(1, maxW - minW)) * plotH;

    return { actualPts, forecastPts, minW, maxW, W, H, padL, padR, xOf, yOf };
  }, [filteredLogsDesc, forecast, targetWeightKg]);

  return (
    <div className="min-h-screen text-[#112219] flex flex-col lg:flex-row">
      <AppShellSidebar
        variant="app"
        activeId="progres"
        userSummary={`${profile.name || "Pengguna"} · ${forecast.currentWeightKg.toFixed(1)} kg`}
      />

      <main className="flex-1 px-4 sm:px-8 py-6 lg:py-8 max-w-6xl w-full mx-auto space-y-6">
        <header className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-widest text-[#15803D]">
              Monitoring Bobot &amp; Proyeksi
            </p>
            <h1 className="font-editorial text-3xl sm:text-4xl font-normal text-[#112219] mt-0.5">
              Progres Berat Badan
            </h1>
            <p className="text-sm text-[#47554B] mt-1">
              Pantau rata-rata 7 hari dan estimasi pencapaian target berbasis tren nyata &amp; neraca kalori.
            </p>
          </div>

          <div
            role="tablist"
            aria-label="Rentang waktu grafik"
            className="inline-flex items-center gap-1 rounded-full bg-white/90 border border-[#E2EAE3] p-1 text-xs"
          >
            {([7, 30, 90] as RangeDays[]).map((d) => (
              <button
                key={d}
                type="button"
                role="tab"
                aria-selected={rangeDays === d}
                onClick={() => setRangeDays(d)}
                className={`min-h-[34px] px-3.5 rounded-full font-medium transition-colors ${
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

        {forecast.safetyWarning && (
          <div
            role="alert"
            className="p-4 rounded-2xl bg-[#FFFBEB] border border-[#FCD34D] text-[#92400E] flex items-start gap-3 text-xs"
          >
            <AlertTriangle size={18} className="shrink-0 mt-0.5 text-[#B45309]" />
            <div>
              <p className="font-semibold text-[#78350F]">Perhatian Laju Target</p>
              <p className="mt-0.5">{forecast.safetyWarning}</p>
            </div>
          </div>
        )}

        {/* KPI Cards */}
        <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="glass-card glass-hover rounded-[24px] p-5 space-y-1 relative">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-[#5C6B60]">
                Berat Terkini
              </span>
              <InfoBadge
                label="Berat Terkini"
                text="Diambil dari catatan timbangan terbaru di riwayat (atau berat profil awal jika belum ada catatan). Selisih menunjukkan perubahan sejak catatan awal di rentang hari aktif."
              />
            </div>
            <p className="font-editorial text-3xl text-[#112219] tabular-nums">
              {forecast.currentWeightKg.toFixed(1)} kg
            </p>
            <p className="text-xs font-medium text-[#15803D] inline-flex items-center gap-1">
              {forecast.deltaKg <= 0 ? <TrendingDown size={13} /> : <TrendingUp size={13} />}
              <span>
                {forecast.deltaKg > 0 ? "+" : ""}
                {forecast.deltaKg.toFixed(1)} kg ({rangeDays} hari)
              </span>
            </p>
          </div>

          <div className="glass-card glass-hover rounded-[24px] p-5 space-y-1 relative">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-[#5C6B60]">
                IMT Asia-Pasifik
              </span>
              <InfoBadge
                label="IMT Asia-Pasifik"
                text="Dihitung dari Berat (kg) / Tinggi (m)^2. Standar WHO Asia-Pasifik menetapkan rentang normal ideal di 18.5 sampai 22.9."
              />
            </div>
            <p className="font-editorial text-3xl text-[#112219] tabular-nums">{bmiInfo.bmi}</p>
            <p className="text-xs text-[#47554B]">{bmiInfo.category} (Ideal 18.5-22.9)</p>
          </div>

          <div className="glass-card glass-hover rounded-[24px] p-5 space-y-1 relative">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-[#5C6B60]">
                Laju Forecast
              </span>
              <InfoBadge
                label="Laju Forecast"
                text="Dihitung dari neraca kalori harian ((kalori - TDEE) x 7 / 7.700 kkal per kg). Jika sudah ada minimal 3 catatan timbangan dalam 5+ hari, digabung 40% tren nyata + 60% neraca kalori."
              />
            </div>
            <p className="font-editorial text-3xl text-[#112219] tabular-nums">
              {forecast.weeklyRateKg > 0 ? "+" : ""}
              {forecast.weeklyRateKg.toFixed(2)} kg/mg
            </p>
            <p className="text-xs text-[#47554B] tabular-nums">
              {effectiveKcalDelta === 0
                ? "Maintenance (0 kkal)"
                : `${effectiveKcalDelta > 0 ? "+" : ""}${effectiveKcalDelta} kkal/hari`}
            </p>
          </div>

          <div className="glass-card glass-hover rounded-[24px] p-5 space-y-1 relative">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-[#5C6B60]">
                Estimasi Target
              </span>
              <InfoBadge
                label="Estimasi Target"
                text="Perkiraan minggu dan tanggal untuk mencapai Target Berat Badan yang dipilih pada slider, dengan asumsi laju perubahan saat ini konsisten."
              />
            </div>
            <p className="font-editorial text-3xl text-[#15803D] tabular-nums">
              {forecast.weeksToTarget === null
                ? "-"
                : forecast.weeksToTarget === 0
                  ? "Tercapai"
                  : `${forecast.weeksToTarget} Minggu`}
            </p>
            <p className="text-xs text-[#47554B]">
              {forecast.estimatedTargetDateIso
                ? forecast.weeksToTarget === 0
                  ? "Sudah di target"
                  : `Est. ${formatShortDate(forecast.estimatedTargetDateIso)}`
                : "Sesuaikan pola kalori"}
            </p>
          </div>
        </section>

        {/* Chart + Controls */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-8 glass-card rounded-[24px] p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-start justify-between gap-2 w-full">
                <div>
                  <h2 className="font-editorial text-2xl text-[#112219]">
                    Kurva Bobot &amp; Forecast 12 Minggu
                  </h2>
                  <p className="text-xs text-[#5C6B60]">
                    Titik timbangan aktual, rata-rata 7 hari, dan proyeksi hingga 12 minggu ke depan.
                  </p>
                </div>
                <InfoBadge
                  label="Cara Baca Grafik Forecast"
                  text="Titik hijau = berat aktual, garis zaitun = rata-rata 7 hari agar fluktuasi air harian tidak bias, garis oranye putus-putus = proyeksi +4/+8/+12 minggu dari laju forecast."
                />
              </div>
              <div className="flex flex-wrap items-center gap-3 text-xs text-[#47554B]">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-[#15803D] inline-block" /> Aktual
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-4 h-0.5 bg-[#4D7C0F] inline-block" /> Avg 7 Hari
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-4 h-0.5 border-t-2 border-dashed border-[#D97706] inline-block" /> Forecast
                </span>
              </div>
            </div>

            <div className="w-full overflow-x-auto glass-well rounded-2xl p-3">
              <div className="relative min-w-[460px]">
                <svg
                  viewBox={`0 0 ${chartData.W} ${chartData.H}`}
                  className="w-full h-auto select-none"
                  role="img"
                  aria-label="Grafik tren dan forecast berat badan"
                  onMouseLeave={() => setHoveredPt(null)}
                >
                {[0, 1, 2, 3, 4].map((g) => {
                  const wVal = chartData.minW + ((chartData.maxW - chartData.minW) * g) / 4;
                  const y = chartData.yOf(wVal);
                  return (
                    <g key={g}>
                      <line
                        x1={chartData.padL}
                        y1={y}
                        x2={chartData.W - chartData.padR}
                        y2={y}
                        stroke="#E2EAE3"
                        strokeWidth={1}
                      />
                      <text
                        x={chartData.padL - 8}
                        y={y + 4}
                        textAnchor="end"
                        fill="#5C6B60"
                        fontSize={12}
                      >
                        {wVal.toFixed(0)}
                      </text>
                    </g>
                  );
                })}

                {/* Target line */}
                <line
                  x1={chartData.padL}
                  y1={chartData.yOf(targetWeightKg)}
                  x2={chartData.W - chartData.padR}
                  y2={chartData.yOf(targetWeightKg)}
                  stroke="#16A34A"
                  strokeWidth={1.5}
                  strokeDasharray="3 4"
                />
                <text
                  x={chartData.W - chartData.padR}
                  y={chartData.yOf(targetWeightKg) - 5}
                  textAnchor="end"
                  fill="#15803D"
                  fontSize={12}
                >
                  Target {targetWeightKg.toFixed(1)} kg
                </text>

                {/* Actual path */}
                <path
                  d={chartData.actualPts
                    .map((p, i) => `${i === 0 ? "M" : "L"}${chartData.xOf(i)},${chartData.yOf(p.weight)}`)
                    .join(" ")}
                  fill="none"
                  stroke="#15803D"
                  strokeWidth={2.5}
                  strokeLinecap="round"
                />

                {/* 7-day moving average path */}
                <path
                  d={chartData.actualPts
                    .map((p, i) => `${i === 0 ? "M" : "L"}${chartData.xOf(i)},${chartData.yOf(p.ma)}`)
                    .join(" ")}
                  fill="none"
                  stroke="#4D7C0F"
                  strokeWidth={2}
                  opacity={0.85}
                />

                {/* Forecast dashed path */}
                <path
                  d={chartData.forecastPts
                    .map(
                      (p, j) =>
                        `${j === 0 ? "M" : "L"}${chartData.xOf(chartData.actualPts.length - 1 + j)},${chartData.yOf(p.weight)}`
                    )
                    .join(" ")}
                  fill="none"
                  stroke="#D97706"
                  strokeWidth={2.5}
                  strokeDasharray="6 5"
                />

                {/* Hover crosshair */}
                {hoveredPt && (
                  <line
                    x1={hoveredPt.x}
                    y1={14}
                    x2={hoveredPt.x}
                    y2={chartData.H - 30}
                    stroke={hoveredPt.kind === "actual" ? "#15803D" : "#D97706"}
                    strokeWidth={1.2}
                    strokeDasharray="3 3"
                    opacity={0.45}
                  />
                )}

                {chartData.actualPts.map((p, i) => {
                  const cx = chartData.xOf(i);
                  const cy = chartData.yOf(p.weight);
                  const isActive = hoveredPt?.kind === "actual" && hoveredPt.x === cx && hoveredPt.y === cy;
                  const showHover = () =>
                    setHoveredPt({
                      x: cx,
                      y: cy,
                      title: "Berat Aktual",
                      dateLabel: p.label,
                      weightKg: p.weight,
                      maKg: p.ma,
                      kind: "actual",
                    });
                  return (
                    <g key={`act-${i}`}>
                      {isActive && <circle cx={cx} cy={cy} r={9} fill="#15803D" opacity={0.18} />}
                      <circle
                        cx={cx}
                        cy={cy}
                        r={isActive ? 5.5 : 4.5}
                        fill="#15803D"
                        stroke="#FFFFFF"
                        strokeWidth={1.5}
                      />
                      <circle
                        cx={cx}
                        cy={cy}
                        r={16}
                        fill="transparent"
                        className="cursor-pointer"
                        onMouseEnter={showHover}
                        onClick={showHover}
                      />
                      {(i === 0 || i === chartData.actualPts.length - 1) && (
                        <text
                          x={cx}
                          y={chartData.H - 8}
                          textAnchor="middle"
                          fill="#5C6B60"
                          fontSize={12}
                        >
                          {p.label}
                        </text>
                      )}
                    </g>
                  );
                })}

                {chartData.forecastPts.slice(1).map((p, j) => {
                  const idx = chartData.actualPts.length + j;
                  const cx = chartData.xOf(idx);
                  const cy = chartData.yOf(p.weight);
                  const isActive = hoveredPt?.kind === "forecast" && hoveredPt.x === cx && hoveredPt.y === cy;
                  const showHover = () =>
                    setHoveredPt({
                      x: cx,
                      y: cy,
                      title: `Forecast ${p.label.replace("Mg", "Minggu")}`,
                      dateLabel: p.dateLabel,
                      weightKg: p.weight,
                      kind: "forecast",
                    });
                  return (
                    <g key={`fc-${p.label}`}>
                      {isActive && <circle cx={cx} cy={cy} r={9} fill="#D97706" opacity={0.2} />}
                      <circle
                        cx={cx}
                        cy={cy}
                        r={isActive ? 5.5 : 4.5}
                        fill="#D97706"
                        stroke="#FFFFFF"
                        strokeWidth={1.5}
                      />
                      <circle
                        cx={cx}
                        cy={cy}
                        r={16}
                        fill="transparent"
                        className="cursor-pointer"
                        onMouseEnter={showHover}
                        onClick={showHover}
                      />
                      <text
                        x={cx}
                        y={chartData.H - 8}
                        textAnchor="middle"
                        fill="#5C6B60"
                        fontSize={12}
                      >
                        {p.label}
                      </text>
                    </g>
                  );
                })}
                </svg>

                {hoveredPt && (() => {
                  const showBelow = hoveredPt.y / chartData.H < 0.42;
                  return (
                    <div
                      role="status"
                      style={{
                        left: `${Math.min(82, Math.max(18, (hoveredPt.x / chartData.W) * 100))}%`,
                        top: `${(hoveredPt.y / chartData.H) * 100}%`,
                      }}
                      className={`pointer-events-none absolute -translate-x-1/2 z-20 rounded-xl bg-[#112219] text-white px-3 py-2 shadow-lg border border-white/10 text-[11px] whitespace-nowrap ${
                        showBelow ? "translate-y-3" : "-translate-y-[calc(100%+10px)]"
                      }`}
                    >
                      <p className="text-[10px] font-semibold uppercase tracking-wider text-white/70">
                        {hoveredPt.title} · {hoveredPt.dateLabel}
                      </p>
                      <p className="text-sm font-bold tabular-nums mt-0.5">
                        {hoveredPt.weightKg.toFixed(1)} kg
                      </p>
                      {hoveredPt.maKg !== undefined && (
                        <p className="text-[10px] text-[#86EFAC] tabular-nums">
                          Avg 7 Hari: {hoveredPt.maKg.toFixed(1)} kg
                        </p>
                      )}
                    </div>
                  );
                })()}
              </div>
            </div>

            {profile.goal === "maintain" ? (
              <div className="glass-well rounded-2xl p-4 text-xs text-[#5C6B60]">
                Mode <strong className="text-[#112219]">Maintenance</strong> menjaga berat badan stabil
                di sekitar <strong className="text-[#15803D] tabular-nums">{forecast.currentWeightKg.toFixed(1)} kg</strong>.
              </div>
            ) : (
              <div className="glass-well rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <label
                    htmlFor="target-weight-input"
                    className="block text-xs font-semibold text-[#112219]"
                  >
                    Target Berat Badan (kg)
                  </label>
                  <p className="text-[11px] text-[#5C6B60]">
                    {profile.goal === "deficit"
                      ? `Harus di bawah ${forecast.currentWeightKg.toFixed(1)} kg untuk tujuan Defisit.`
                      : `Harus di atas ${forecast.currentWeightKg.toFixed(1)} kg untuk tujuan Surplus.`}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <input
                    id="target-weight-input"
                    type="text"
                    inputMode="decimal"
                    value={targetWeightInput}
                    onChange={(e) => {
                      const raw = e.target.value;
                      if (!/^\d*(?:[.,]\d{0,1})?$/.test(raw)) return;
                      setTargetWeightInput(raw);
                      const num = Number(raw.replace(",", "."));
                      const validDeficit =
                        profile.goal !== "deficit" || num < forecast.currentWeightKg;
                      const validSurplus =
                        profile.goal !== "surplus" || num > forecast.currentWeightKg;
                      if (Number.isFinite(num) && num >= 35 && num <= 250 && validDeficit && validSurplus) {
                        setTargetWeightKg(num);
                        try {
                          window.localStorage.setItem("mbg_target_weight_kg", String(num));
                        } catch {
                          /* abaikan error storage */
                        }
                      }
                    }}
                    onBlur={() => {
                      const num = Number(targetWeightInput.replace(",", "."));
                      const validDeficit =
                        profile.goal !== "deficit" || num < forecast.currentWeightKg;
                      const validSurplus =
                        profile.goal !== "surplus" || num > forecast.currentWeightKg;
                      if (!Number.isFinite(num) || num < 35 || num > 250 || !validDeficit || !validSurplus) {
                        setTargetWeightInput(String(targetWeightKg));
                      }
                    }}
                    placeholder="67"
                    className="w-24 min-h-[40px] px-3 rounded-xl border border-[#E2EAE3] bg-white text-sm font-semibold text-[#112219] tabular-nums text-right focus:outline-none focus:border-[#15803D]"
                  />
                  <span className="text-xs font-semibold text-[#47554B]">kg</span>
                </div>
              </div>
            )}

            <div className="grid grid-cols-3 gap-3 text-xs">
              <div className="glass-well rounded-2xl p-3.5">
                <p className="text-[#5C6B60]">+4 Minggu</p>
                <p className="text-base font-bold text-[#112219] tabular-nums mt-0.5">
                  {forecast.projected4wKg.toFixed(1)} kg
                </p>
              </div>
              <div className="glass-well rounded-2xl p-3.5">
                <p className="text-[#5C6B60]">+8 Minggu</p>
                <p className="text-base font-bold text-[#112219] tabular-nums mt-0.5">
                  {forecast.projected8wKg.toFixed(1)} kg
                </p>
              </div>
              <div className="glass-well rounded-2xl p-3.5">
                <p className="text-[#5C6B60]">+12 Minggu</p>
                <p className="text-base font-bold text-[#15803D] tabular-nums mt-0.5">
                  {forecast.projected12wKg.toFixed(1)} kg
                </p>
              </div>
            </div>
          </div>

          <div className="lg:col-span-4 space-y-6">
            <div className="glass-card rounded-[24px] p-6 space-y-3">
              <h2 className="font-editorial text-xl text-[#112219]">Simulasi Pola Kalori</h2>
              <p className="text-xs text-[#5C6B60]">
                Pilih pola defisit/surplus untuk melihat dampak proyeksi 12 minggu ke depan.
              </p>
              <BenchoRadioGroup
                ariaLabel="Simulasi pola kalori harian"
                name="calorie-mode"
                columns={1}
                options={calorieOptions}
                value={calorieMode}
                onValueChange={setCalorieMode}
              />
            </div>

            <form onSubmit={handleSaveWeight} className="glass-card rounded-[24px] p-6 space-y-4">
              <div className="flex items-center gap-2">
                <Scale size={18} className="text-[#15803D]" />
                <h2 className="font-editorial text-xl text-[#112219]">Catat Timbangan</h2>
              </div>

              <div className="space-y-3 flex flex-col items-start">
                <LabelInput
                  field="Berat (kg)"
                  label="Berat badan (kg), mis. 71.8"
                  value={newWeightText}
                  onValueChange={setNewWeightText}
                  width={260}
                />
                <LabelInput
                  field="Catatan"
                  label="Catatan (opsional)"
                  value={newNoteText}
                  onValueChange={setNewNoteText}
                  width={260}
                />
              </div>

              {feedback && (
                <p
                  className={`text-xs font-medium ${
                    feedback.kind === "error" ? "text-[#B45309]" : "text-[#15803D]"
                  }`}
                >
                  {feedback.text}
                </p>
              )}

              <button
                type="submit"
                disabled={saving || !newWeightText.trim()}
                className="w-full min-h-[42px] px-4 rounded-xl bg-[#15803D] hover:bg-[#166534] text-white text-xs font-semibold transition-colors disabled:opacity-50"
              >
                {saving ? "Menyimpan..." : "Simpan Timbangan"}
              </button>
            </form>
          </div>
        </section>

        {/* Bottom Split: History + Checklist & ToastStack */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-7 glass-card rounded-[24px] p-6 space-y-3">
            <h2 className="font-editorial text-2xl text-[#112219]">Riwayat Timbangan</h2>
            {weightLogs.length === 0 ? (
              <p className="text-xs text-[#5C6B60] py-4">
                Belum ada catatan timbangan tersimpan. Mulai catat berat pertamamu di form sebelah kanan.
              </p>
            ) : (
              <div className="divide-y divide-[#E2EAE3]">
                {weightLogs.slice(0, 15).map((row) => (
                  <div key={row.id} className="py-3 flex items-center justify-between gap-3 text-xs">
                    <div>
                      <span className="font-semibold text-[#112219] tabular-nums">
                        {row.weightKg.toFixed(1)} kg
                      </span>
                      {row.note && (
                        <span className="text-[#5C6B60] ml-2">{row.note}</span>
                      )}
                    </div>
                    <div className="flex items-center gap-3 shrink-0">
                      <span className="text-[#5C6B60] tabular-nums">
                        {formatShortDate(row.recordedAt)}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleDeleteWeight(row.id)}
                        aria-label={`Hapus catatan ${row.weightKg} kg`}
                        title="Hapus catatan timbangan ini"
                        className="w-8 h-8 rounded-lg border border-[#E2EAE3] text-[#5C6B60] hover:text-[#B45309] hover:border-[#B45309] flex items-center justify-center transition-colors"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="lg:col-span-5 space-y-6">
            <div className="glass-card rounded-[24px] p-6">
              <Checklist
                initialItems={[
                  {
                    text: "Timbang pagi sebelum sarapan",
                    done: weightLogs.length > 0,
                  },
                  {
                    text: "Minimal 3 catatan timbangan untuk akurasi forecast",
                    done: weightLogs.length >= 3,
                  },
                  {
                    text: "Jaga laju perubahan aman <= 1 kg/minggu",
                    done: Math.abs(forecast.weeklyRateKg) <= 1.0,
                  },
                ]}
              />
            </div>

            <div className="glass-card rounded-[24px] p-6">
              <ToastStack
                items={toasts}
                onActionClick={() => router.push("/app/asisten")}
              />
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
