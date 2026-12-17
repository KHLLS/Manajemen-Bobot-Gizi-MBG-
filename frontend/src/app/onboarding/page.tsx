"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { Check, Info, Plus, RefreshCw, X } from "lucide-react";
import { AppShellSidebar } from "@/components/AppShellSidebar";
import { StepPlayer } from "@/components/bencho/step-player/StepPlayer";
import { BenchoRadioGroup } from "@/components/bencho/radio-group/BenchoRadioGroup";
import { MagneticSelect } from "@/components/bencho/magnet-select/MagneticSelect";
import { Counter } from "@/components/bencho/rolling-counter/Counter";
import { SlideConfirm } from "@/components/bencho/slide-confirm/SlideConfirm";
import { LabelInput } from "@/components/bencho/label-input/LabelInput";
import {
  ACTIVITY_LEVELS,
  calculateNutritionTargets,
  DEFAULT_PROFILE,
  DIET_GOALS,
  DietGoal,
  DietRecommendation,
  generateDietRecommendation,
  UserNutritionProfile,
} from "@/lib/nutrition";
import {
  fetchRemoteUserProfile,
  saveRemoteUserProfile,
} from "@/lib/supabase/data";

const ALLERGY_CHIPS = [
  "Tidak ada alergi",
  "Intoleransi Laktosa",
  "Kacang Tanah",
  "Seafood",
  "Gluten",
  "Telur",
];

const STEP_LABELS = [
  "Profil Dasar",
  "Antropometri",
  "Aktivitas & Tujuan",
  "Simpan Target",
];

const GENDER_OPTIONS = [
  { value: "male", label: "Laki-laki" },
  { value: "female", label: "Perempuan" },
] as const;

export default function OnboardingPage() {
  const router = useRouter();
  const [activeStep, setActiveStep] = useState(1);
  const [profile, setProfile] = useState<UserNutritionProfile>(DEFAULT_PROFILE);
  const [ageText, setAgeText] = useState(String(DEFAULT_PROFILE.age));
  const [weightText, setWeightText] = useState(String(DEFAULT_PROFILE.weightKg));
  const [heightText, setHeightText] = useState(String(DEFAULT_PROFILE.heightCm));
  const [targetWeightText, setTargetWeightText] = useState(
    String(Math.max(45, Math.round(DEFAULT_PROFILE.weightKg - 4)))
  );
  const [targetWeightError, setTargetWeightError] = useState("");
  const [savedNotice, setSavedNotice] = useState(false);
  const [recommendation, setRecommendation] = useState<DietRecommendation | null>(null);
  const [generating, setGenerating] = useState(false);
  const [staleRec, setStaleRec] = useState(false);
  const [customAllergy, setCustomAllergy] = useState("");
  const [allergyError, setAllergyError] = useState("");

  const syncDrafts = (p: UserNutritionProfile) => {
    setAgeText(String(p.age));
    setWeightText(String(p.weightKg));
    setHeightText(String(p.heightCm));
  };

  useEffect(() => {
    let active = true;
    try {
      const saved =
        window.localStorage.getItem("mbg_profile") ??
        window.localStorage.getItem("sajigizi_profile");
      if (saved) {
        const merged = { ...DEFAULT_PROFILE, ...JSON.parse(saved) };
        setProfile(merged);
        syncDrafts(merged);
        const savedTarget = window.localStorage.getItem("mbg_target_weight_kg");
        if (savedTarget && Number(savedTarget) >= 35) {
          setTargetWeightText(savedTarget);
        } else {
          setTargetWeightText(
            String(
              merged.goal === "deficit"
                ? Math.max(45, Math.round(merged.weightKg - 4))
                : merged.goal === "surplus"
                  ? Math.min(120, Math.round(merged.weightKg + 4))
                  : Math.round(merged.weightKg)
            )
          );
        }
      }
    } catch {
      /* abaikan bila storage dibatasi */
    }

    fetchRemoteUserProfile()
      .then(({ profile: remote }) => {
        if (active && remote) {
          setProfile(remote);
          syncDrafts(remote);
        }
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, []);

  const targets = useMemo(() => calculateNutritionTargets(profile), [profile]);

  const selectedGoalMeta =
    DIET_GOALS.find((g) => g.id === profile.goal) ?? DIET_GOALS[0];

  const markRecStale = () => {
    if (recommendation) setStaleRec(true);
  };

  const handleNumericChange = (
    raw: string,
    min: number,
    max: number,
    setText: (v: string) => void,
    field: "age" | "weightKg" | "heightCm",
    allowDecimal = false,
  ) => {
    if (allowDecimal) {
      if (!/^\d*(?:[.,]\d{0,1})?$/.test(raw)) return;
    } else if (!/^\d*$/.test(raw)) {
      return;
    }
    setText(raw);
    const trimmed = raw.trim().replace(",", ".");
    if (trimmed === "") return;
    const parsed = Number(trimmed);
    if (!Number.isFinite(parsed)) return;
    const normalized = allowDecimal ? Number(parsed.toFixed(1)) : Math.round(parsed);
    if (normalized >= min && normalized <= max) {
      setActiveStep(1);
      markRecStale();
      setProfile((p) => ({ ...p, [field]: normalized }));
    }
  };

  const handleNumericBlur = (
    raw: string,
    min: number,
    max: number,
    setText: (v: string) => void,
    field: "age" | "weightKg" | "heightCm",
    allowDecimal = false,
  ) => {
    const trimmed = raw.trim().replace(",", ".");
    const parsed = trimmed === "" ? NaN : Number(trimmed);
    if (!Number.isFinite(parsed)) {
      setText(String(profile[field]));
      return;
    }
    const val = allowDecimal ? Number(parsed.toFixed(1)) : Math.round(parsed);
    const clamped = Math.min(max, Math.max(min, val));
    setActiveStep(1);
    markRecStale();
    setProfile((p) => ({ ...p, [field]: clamped }));
    setText(String(clamped));
  };

  const handleGenerateRecommendation = () => {
    setGenerating(true);
    setActiveStep(2);
    window.setTimeout(() => {
      const rec = generateDietRecommendation(profile);
      setRecommendation(rec);
      setStaleRec(false);
      setGenerating(false);
    }, 240);
  };

  const handleApplyRecommendation = () => {
    if (!recommendation) return;
    setActiveStep(2);
    setProfile((p) => ({ ...p, goal: recommendation.recommendedGoal }));
  };

  const customAllergies = profile.allergies.filter(
    (item) => !ALLERGY_CHIPS.includes(item),
  );

  const handleAddCustomAllergy = () => {
    const trimmed = customAllergy.trim();
    if (!trimmed) {
      setAllergyError("Isi nama bahan atau pantangan terlebih dahulu.");
      return;
    }
    const exists = profile.allergies.some(
      (item) => item.toLowerCase() === trimmed.toLowerCase(),
    );
    if (exists) {
      setAllergyError(`"${trimmed}" sudah ada di daftar pantangan.`);
      return;
    }
    setActiveStep(3);
    setProfile((prev) => ({
      ...prev,
      allergies: [...prev.allergies, trimmed],
    }));
    setCustomAllergy("");
    setAllergyError("");
  };

  const handleToggleAllergy = (chip: string) => {
    setActiveStep(3);
    setAllergyError("");
    setProfile((prev) => {
      if (chip === "Tidak ada alergi") {
        return { ...prev, allergies: [] };
      }
      const exists = prev.allergies.includes(chip);
      return {
        ...prev,
        allergies: exists
          ? prev.allergies.filter((c) => c !== chip)
          : [...prev.allergies, chip],
      };
    });
  };

  const handleSelectGoal = (nextGoal: DietGoal) => {
    setActiveStep(2);
    setTargetWeightError("");
    setProfile((p) => ({ ...p, goal: nextGoal }));
    const curTarget = Number(targetWeightText.replace(",", "."));
    if (nextGoal === "maintain") {
      setTargetWeightText(String(profile.weightKg));
    } else if (nextGoal === "deficit") {
      if (!Number.isFinite(curTarget) || curTarget >= profile.weightKg || curTarget < 35) {
        setTargetWeightText(String(Math.max(35, Number((profile.weightKg - 4).toFixed(1)))));
      }
    } else if (nextGoal === "surplus") {
      if (!Number.isFinite(curTarget) || curTarget <= profile.weightKg || curTarget > 250) {
        setTargetWeightText(String(Math.min(250, Number((profile.weightKg + 4).toFixed(1)))));
      }
    }
  };

  const handleSaveProfile = async () => {
    try {
      window.localStorage.setItem("mbg_profile", JSON.stringify(profile));
      if (profile.goal === "maintain") {
        window.localStorage.setItem("mbg_target_weight_kg", String(profile.weightKg));
      } else {
        const parsedTarget = Number(targetWeightText.replace(",", "."));
        const validDeficit = profile.goal === "deficit" && parsedTarget >= 35 && parsedTarget < profile.weightKg;
        const validSurplus = profile.goal === "surplus" && parsedTarget > profile.weightKg && parsedTarget <= 250;
        if (Number.isFinite(parsedTarget) && (validDeficit || validSurplus)) {
          window.localStorage.setItem("mbg_target_weight_kg", String(parsedTarget));
        } else {
          const fallbackTarget =
            profile.goal === "deficit"
              ? Math.max(35, Number((profile.weightKg - 4).toFixed(1)))
              : Math.min(250, Number((profile.weightKg + 4).toFixed(1)));
          window.localStorage.setItem("mbg_target_weight_kg", String(fallbackTarget));
        }
      }
    } catch {
      /* abaikan bila storage dibatasi */
    }
    await saveRemoteUserProfile(profile, targets).catch(() => false);
    setSavedNotice(true);
    window.setTimeout(() => {
      router.push("/app");
    }, 850);
  };

  return (
    <div className="min-h-screen text-[#112219] flex flex-col lg:flex-row">
      <AppShellSidebar
        variant="app"
        activeId="calc"
        userSummary={`${profile.name || "Pengguna"} · Target ${targets.targetCalories.toLocaleString("id-ID")} kkal`}
      />

      <main className="flex-1 min-w-0 p-4 sm:p-8 max-w-6xl mx-auto w-full pb-20">
        {/* Header + StepPlayer */}
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 mb-10">
          <div>
            <p className="text-xs font-semibold uppercase tracking-widest text-[#15803D]">
              Onboarding Profil & Kebutuhan Kalori
            </p>
            <h1 className="font-editorial text-3xl sm:text-5xl font-normal tracking-[-0.025em] text-[#112219] mt-2">
              Hitung anggaran gizi harian Anda
            </h1>
            <p className="mt-2.5 text-sm sm:text-base text-[#47554B] max-w-2xl">
              Sesuaikan data tubuh dan tujuan diet. Kalkulator langsung menghitung
              BMR (Mifflin-St Jeor), TDEE, dan target makronutrien secara deterministik.
            </p>
          </div>

          <div className="glass-card rounded-2xl p-4 flex flex-col items-start sm:items-end gap-2 shrink-0">
            <StepPlayer
              steps={4}
              activeStep={activeStep}
              onStepChange={setActiveStep}
            />
            <p className="text-xs text-[#47554B] tabular-nums">
              Tahap {activeStep + 1}/4: <strong className="text-[#112219]">{STEP_LABELS[activeStep]}</strong>
            </p>
          </div>
        </div>

        {/* Main 7/5 Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Left 7 Cols: Form Sections */}
          <div className="lg:col-span-7 space-y-6">
            {/* Step 1: Identitas & Jenis Kelamin */}
            <section
              onFocus={() => setActiveStep(0)}
              className="glass-card glass-hover rounded-[24px] p-6 sm:p-7"
            >
              <h2 className="font-editorial text-2xl text-[#112219] mb-4">
                1. Profil Dasar & Jenis Kelamin
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 items-end">
                <div>
                  <label
                    htmlFor="profile-name"
                    className="block text-sm font-medium text-[#112219] mb-1.5"
                  >
                    Nama Panggilan
                  </label>
                  <input
                    id="profile-name"
                    type="text"
                    value={profile.name ?? ""}
                    onChange={(e) => {
                      markRecStale();
                      setProfile((p) => ({ ...p, name: e.target.value }));
                    }}
                    className="w-full min-h-[44px] px-3.5 rounded-xl border border-[#E2EAE3] bg-[#FAFCFA] text-sm text-[#112219]"
                    placeholder="Contoh: Nadya"
                  />
                </div>

                <div>
                  <p className="block text-sm font-medium text-[#112219] mb-1.5">
                    Jenis Kelamin
                  </p>
                  <BenchoRadioGroup
                    name="gender"
                    ariaLabel="Pilih jenis kelamin"
                    options={GENDER_OPTIONS}
                    value={profile.gender}
                    onValueChange={(gender) => {
                      setActiveStep(0);
                      markRecStale();
                      setProfile((p) => ({ ...p, gender }));
                    }}
                  />
                </div>
              </div>
            </section>

            {/* Step 2: Antropometri */}
            <section
              onFocus={() => setActiveStep(1)}
              className="glass-card glass-hover rounded-[24px] p-6 sm:p-7 space-y-6"
            >
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-editorial text-2xl text-[#112219]">
                  2. Antropometri Tubuh
                </h2>
                <span className="text-xs text-[#5C6B60] tabular-nums">
                  Ketik angka langsung
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                {/* Usia */}
                <div className="p-4 rounded-2xl glass-well space-y-2">
                  <label htmlFor="age-input" className="block text-sm font-semibold text-[#112219]">
                    Usia
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      id="age-input"
                      type="text"
                      inputMode="numeric"
                      value={ageText}
                      onChange={(e) =>
                        handleNumericChange(e.target.value, 10, 110, setAgeText, "age")
                      }
                      onBlur={(e) =>
                        handleNumericBlur(e.target.value, 10, 110, setAgeText, "age")
                      }
                      placeholder="25"
                      className="w-full min-h-[42px] px-3 rounded-xl border border-[#E2EAE3] bg-white text-sm font-semibold text-[#112219] tabular-nums focus:outline-none focus:border-[#15803D]"
                    />
                    <span className="text-xs font-medium text-[#5C6B60] shrink-0">tahun</span>
                  </div>
                  <p className="text-[11px] text-[#5C6B60]">Rentang 10 - 110 tahun</p>
                </div>

                {/* Berat Badan */}
                <div className="p-4 rounded-2xl glass-well space-y-2">
                  <label htmlFor="weight-input" className="block text-sm font-semibold text-[#112219]">
                    Berat Badan
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      id="weight-input"
                      type="text"
                      inputMode="decimal"
                      value={weightText}
                      onChange={(e) =>
                        handleNumericChange(e.target.value, 25, 300, setWeightText, "weightKg", true)
                      }
                      onBlur={(e) =>
                        handleNumericBlur(e.target.value, 25, 300, setWeightText, "weightKg", true)
                      }
                      placeholder="72"
                      className="w-full min-h-[42px] px-3 rounded-xl border border-[#E2EAE3] bg-white text-sm font-semibold text-[#112219] tabular-nums focus:outline-none focus:border-[#15803D]"
                    />
                    <span className="text-xs font-medium text-[#5C6B60] shrink-0">kg</span>
                  </div>
                  <p className="text-[11px] text-[#5C6B60]">Rentang 25 - 300 kg</p>
                </div>

                {/* Tinggi Badan */}
                <div className="p-4 rounded-2xl glass-well space-y-2">
                  <label htmlFor="height-input" className="block text-sm font-semibold text-[#112219]">
                    Tinggi Badan
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      id="height-input"
                      type="text"
                      inputMode="numeric"
                      value={heightText}
                      onChange={(e) =>
                        handleNumericChange(e.target.value, 90, 250, setHeightText, "heightCm")
                      }
                      onBlur={(e) =>
                        handleNumericBlur(e.target.value, 90, 250, setHeightText, "heightCm")
                      }
                      placeholder="175"
                      className="w-full min-h-[42px] px-3 rounded-xl border border-[#E2EAE3] bg-white text-sm font-semibold text-[#112219] tabular-nums focus:outline-none focus:border-[#15803D]"
                    />
                    <span className="text-xs font-medium text-[#5C6B60] shrink-0">cm</span>
                  </div>
                  <p className="text-[11px] text-[#5C6B60]">Rentang 90 - 250 cm</p>
                </div>
              </div>

              {/* Generate Rekomendasi Action after Step 1-2 */}
              <div className="pt-4 border-t border-[#E2EAE3] space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold text-[#112219]">
                      Rekomendasi Otomatis (Dari Poin 1 & 2)
                    </p>
                    <p className="text-xs text-[#5C6B60]">
                      {staleRec
                        ? "Data tubuh baru saja diubah. Perbarui rekomendasi agar tetap sesuai."
                        : "Hitung IMT dan saran tujuan diet sebelum memilih aktivitas di bawah."}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleGenerateRecommendation}
                    disabled={generating}
                    className="min-h-[44px] px-5 rounded-xl bg-[#112219] text-white text-xs font-semibold hover:bg-[#1C3729] transition-colors inline-flex items-center justify-center gap-2 shrink-0 disabled:opacity-60"
                  >
                    <RefreshCw size={14} className={generating ? "animate-spin" : ""} />
                    <span>
                      {generating
                        ? "Menghitung..."
                        : recommendation
                          ? "Generate Ulang Rekomendasi"
                          : "Generate Rekomendasi"}
                    </span>
                  </button>
                </div>

                {recommendation && (
                  <div className="p-4 sm:p-5 rounded-2xl glass-well border border-[#15803D]/30 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="px-2.5 py-1 rounded-full bg-[#15803D] text-white text-xs font-semibold tabular-nums">
                          IMT {recommendation.bmi}
                        </span>
                        <span className="px-2.5 py-1 rounded-full bg-white border border-[#E2EAE3] text-[#112219] text-xs font-semibold">
                          {recommendation.bmiCategory}
                        </span>
                        <span className="text-xs text-[#47554B] tabular-nums">
                          Ideal {recommendation.idealMinKg}-{recommendation.idealMaxKg} kg
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={handleApplyRecommendation}
                        className="min-h-[38px] px-3.5 rounded-lg bg-[#15803D] text-white text-xs font-semibold hover:bg-[#166534] transition-colors inline-flex items-center gap-1.5"
                      >
                        <Check size={13} />
                        <span>
                          {profile.goal === recommendation.recommendedGoal
                            ? "Rekomendasi Diterapkan"
                            : "Terapkan Rekomendasi"}
                        </span>
                      </button>
                    </div>
                    <p className="text-xs sm:text-sm text-[#24382C] leading-relaxed">
                      {recommendation.rationale}
                    </p>
                  </div>
                )}
              </div>
            </section>

            {/* Step 3: Aktivitas & Tujuan Diet */}
            <section
              onFocus={() => setActiveStep(2)}
              className="glass-card glass-hover rounded-[24px] p-6 sm:p-7 space-y-6"
            >
              <h2 className="font-editorial text-2xl text-[#112219]">
                3. Aktivitas Harian & Tujuan Diet
              </h2>

              <div>
                <p className="text-sm font-semibold text-[#112219] mb-2.5">
                  Tingkat Aktivitas Mingguan
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {ACTIVITY_LEVELS.map((act) => {
                    const active = Math.abs(profile.activityFactor - act.factor) < 0.001;
                    return (
                      <button
                        key={act.id}
                        type="button"
                        onClick={() => {
                          setActiveStep(2);
                          setProfile((p) => ({ ...p, activityFactor: act.factor }));
                        }}
                        className={`min-h-[52px] p-3.5 rounded-xl border text-left transition-colors flex items-center justify-between gap-2 ${
                          active
                            ? "bg-[#112219] text-white border-[#112219]"
                            : "bg-[#FAFCFA] text-[#112219] border-[#E2EAE3] hover:bg-[#F3F7F4]"
                        }`}
                      >
                        <div>
                          <p className="text-sm font-semibold">{act.label}</p>
                          <p
                            className={`text-xs ${
                              active ? "text-[#C7D8CB]" : "text-[#5C6B60]"
                            }`}
                          >
                            {act.desc}
                          </p>
                        </div>
                        <span
                          className={`text-xs font-semibold tabular-nums ${
                            active ? "text-[#86EFAC]" : "text-[#15803D]"
                          }`}
                        >
                          x{act.factor}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* MagneticSelect + Accessible Cards for Diet Goal */}
              <div className="pt-2 border-t border-[#E2EAE3]">
                <div className="flex flex-col md:flex-row items-center gap-6">
                  <div className="p-3 rounded-2xl glass-well flex flex-col items-center shrink-0">
                    <MagneticSelect
                      options={DIET_GOALS.map((g) => ({ id: g.id, label: g.label }))}
                      selectedId={profile.goal}
                      ariaLabel="Pilih tujuan diet dengan cluster magnetik"
                      onSelectId={(id) => handleSelectGoal(id as DietGoal)}
                    />
                    <span className="text-xs font-medium text-[#15803D] mt-1">
                      Terpilih: {selectedGoalMeta.label}
                    </span>
                  </div>

                  <div className="flex-1 w-full grid grid-cols-1 gap-2">
                    {DIET_GOALS.map((goal) => {
                      const active = profile.goal === goal.id;
                      return (
                        <button
                          key={goal.id}
                          type="button"
                          onClick={() => handleSelectGoal(goal.id)}
                          className={`min-h-[44px] px-3.5 py-2.5 rounded-xl border text-left flex items-center justify-between transition-colors ${
                            active
                              ? "bg-[#EBF2EC] border-[#15803D] text-[#112219]"
                              : "bg-white border-[#E2EAE3] text-[#47554B] hover:bg-[#FAFCFA]"
                          }`}
                        >
                          <div>
                            <div className="flex flex-wrap items-center gap-2">
                              <p className="text-sm font-semibold text-[#112219]">
                                {goal.label}
                              </p>
                              {recommendation?.recommendedGoal === goal.id && (
                                <span className="px-2 py-0.5 rounded-full bg-[#15803D] text-white text-[10px] font-semibold">
                                  Direkomendasikan
                                </span>
                              )}
                            </div>
                            <p className="text-xs text-[#5C6B60]">{goal.desc}</p>
                          </div>
                          {active && <Check size={16} className="text-[#15803D] shrink-0" />}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {profile.goal === "maintain" ? (
                  <div className="mt-4 pt-4 border-t border-[#E2EAE3] flex items-center justify-between gap-3 text-xs text-[#5C6B60]">
                    <span>
                      Mode <strong className="text-[#112219]">Maintenance</strong> mempertahankan berat
                      badan Anda saat ini di{" "}
                      <strong className="text-[#15803D] tabular-nums">{profile.weightKg} kg</strong>{" "}
                      (tidak memerlukan target naik/turun BB).
                    </span>
                  </div>
                ) : (
                  <div className="mt-4 pt-4 border-t border-[#E2EAE3] space-y-2">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <label
                          htmlFor="onboarding-target-weight"
                          className="block text-xs font-semibold text-[#112219]"
                        >
                          Target Berat Badan (kg)
                        </label>
                        <p className="text-[11px] text-[#5C6B60]">
                          {profile.goal === "deficit"
                            ? `Harus di bawah berat saat ini (< ${profile.weightKg} kg) untuk proyeksi Defisit.`
                            : `Harus di atas berat saat ini (> ${profile.weightKg} kg) untuk proyeksi Surplus.`}
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <input
                          id="onboarding-target-weight"
                          type="text"
                          inputMode="decimal"
                          value={targetWeightText}
                          onChange={(e) => {
                            const raw = e.target.value;
                            if (!/^\d*(?:[.,]\d{0,1})?$/.test(raw)) return;
                            setTargetWeightText(raw);
                            const num = Number(raw.replace(",", "."));
                            if (raw.trim() === "" || !Number.isFinite(num)) {
                              setTargetWeightError("");
                              return;
                            }
                            if (profile.goal === "deficit" && num >= profile.weightKg) {
                              setTargetWeightError(
                                `Untuk tujuan Defisit, target BB harus di bawah ${profile.weightKg} kg.`
                              );
                            } else if (profile.goal === "surplus" && num <= profile.weightKg) {
                              setTargetWeightError(
                                `Untuk tujuan Surplus, target BB harus di atas ${profile.weightKg} kg.`
                              );
                            } else {
                              setTargetWeightError("");
                            }
                          }}
                          onBlur={() => {
                            const num = Number(targetWeightText.replace(",", "."));
                            if (profile.goal === "deficit") {
                              if (!Number.isFinite(num) || num < 35 || num >= profile.weightKg) {
                                const clamped = Math.max(35, Number((profile.weightKg - 1).toFixed(1)));
                                setTargetWeightText(String(clamped));
                                setTargetWeightError(
                                  `Target Defisit disesuaikan ke ${clamped} kg (harus di bawah ${profile.weightKg} kg).`
                                );
                              }
                            } else if (profile.goal === "surplus") {
                              if (!Number.isFinite(num) || num <= profile.weightKg || num > 250) {
                                const clamped = Math.min(250, Number((profile.weightKg + 1).toFixed(1)));
                                setTargetWeightText(String(clamped));
                                setTargetWeightError(
                                  `Target Surplus disesuaikan ke ${clamped} kg (harus di atas ${profile.weightKg} kg).`
                                );
                              }
                            }
                          }}
                          placeholder={profile.goal === "deficit" ? "67" : "75"}
                          className="w-24 min-h-[42px] px-3 rounded-xl border border-[#E2EAE3] bg-white text-sm font-semibold text-[#112219] tabular-nums text-right focus:outline-none focus:border-[#15803D]"
                        />
                        <span className="text-xs font-semibold text-[#47554B]">kg</span>
                      </div>
                    </div>
                    {targetWeightError && (
                      <p className="text-[11px] font-medium text-[#B45309]">{targetWeightError}</p>
                    )}
                  </div>
                )}
              </div>
            </section>

            {/* Step 4: Preferensi & Alergi */}
            <section
              onFocus={() => setActiveStep(3)}
              className="glass-card glass-hover rounded-[24px] p-6 sm:p-7"
            >
              <h2 className="font-editorial text-2xl text-[#112219] mb-2">
                4. Pantangan & Pengingat Makan
              </h2>
              <p className="text-sm text-[#47554B] mb-4">
                Preferensi disimpan untuk filter resep RAG serta pengingat jam makan.
              </p>

              <div className="flex flex-wrap gap-2 mb-4">
                {ALLERGY_CHIPS.map((chip) => {
                  const selected =
                    chip === "Tidak ada alergi"
                      ? profile.allergies.length === 0
                      : profile.allergies.includes(chip);
                  return (
                    <button
                      key={chip}
                      type="button"
                      onClick={() => handleToggleAllergy(chip)}
                      className={`min-h-[40px] px-3.5 py-1.5 rounded-full text-xs font-medium border transition-colors ${
                        selected
                          ? "bg-[#15803D] text-white border-[#15803D]"
                          : "bg-[#FAFCFA] text-[#47554B] border-[#E2EAE3] hover:bg-[#F3F7F4]"
                      }`}
                    >
                      {chip}
                    </button>
                  );
                })}
                {customAllergies.map((item) => (
                  <button
                    key={item}
                    type="button"
                    onClick={() => handleToggleAllergy(item)}
                    aria-label={`Hapus pantangan ${item}`}
                    className="min-h-[40px] pl-3.5 pr-2.5 py-1.5 rounded-full text-xs font-medium border bg-[#15803D] text-white border-[#15803D] inline-flex items-center gap-1.5 hover:bg-[#166534] transition-colors"
                  >
                    <span>{item}</span>
                    <X size={13} aria-hidden="true" />
                  </button>
                ))}
              </div>

              {/* Custom Pantangan Input Form (Bencho LabelInput) */}
              <div className="p-4 rounded-2xl glass-well mb-5 space-y-2">
                <p className="text-xs font-semibold text-[#112219]">
                  Punya alergi atau pantangan lain? (mis. Udang, Santan, Pedas)
                </p>
                <div className="flex flex-col sm:flex-row sm:items-end gap-3">
                  <div className="flex-1 min-w-0">
                    <LabelInput
                      label="Ketik pantangan makanan"
                      width={250}
                      corner={14}
                      value={customAllergy}
                      onValueChange={(val) => {
                        setCustomAllergy(val);
                        if (allergyError) setAllergyError("");
                      }}
                      onEnter={handleAddCustomAllergy}
                    />
                  </div>
                  <button
                    type="button"
                    onClick={handleAddCustomAllergy}
                    className="min-h-[52px] px-5 rounded-xl bg-[#15803D] text-white text-xs font-semibold hover:bg-[#166534] transition-colors inline-flex items-center justify-center gap-1.5 shrink-0"
                  >
                    <Plus size={15} />
                    <span>Tambah Pantangan</span>
                  </button>
                </div>
                {allergyError && (
                  <p className="text-xs font-medium text-[#B45309]">{allergyError}</p>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-4">
                <div>
                  <label
                    htmlFor="dinner-time"
                    className="block text-xs font-medium text-[#5C6B60] mb-1"
                  >
                    Jadwal Pengingat Makan Malam (Calendar & WA)
                  </label>
                  <input
                    id="dinner-time"
                    type="time"
                    value={profile.preferredMealTime ?? "19:00"}
                    onChange={(e) =>
                      setProfile((p) => ({ ...p, preferredMealTime: e.target.value }))
                    }
                    className="min-h-[44px] px-3 rounded-xl border border-[#E2EAE3] bg-[#FAFCFA] text-sm font-medium tabular-nums"
                  />
                </div>
              </div>
            </section>
          </div>

          {/* Right 5 Cols: Sticky Real-Time Nutrition Telemetry */}
          <aside className="lg:col-span-5 lg:sticky lg:top-8 space-y-5">
            <div className="glass-card glass-hover rounded-[24px] p-6 sm:p-7">
              <div className="glass-media relative h-28 rounded-2xl mb-5 border border-white/80">
                <img
                  src="/images/meal-prep-fresh.jpg"
                  alt="Ilustrasi bahan pangan segar untuk perencanaan kebutuhan kalori harian"
                  className="w-full h-full object-cover"
                />
                <span className="absolute bottom-2.5 left-2.5 px-2.5 py-1 rounded-full bg-white/82 backdrop-blur-md text-[11px] font-semibold text-[#112219]">
                  Mifflin-St Jeor · Deterministik
                </span>
              </div>
              <div className="flex items-center justify-between gap-2 mb-4">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-[#15803D]">
                    Hasil Kalkulator Gizi
                  </p>
                  <h2 className="font-editorial text-2xl text-[#112219] mt-0.5">
                    Anggaran Kalori {profile.name || "Anda"}
                  </h2>
                </div>
                <span className="px-2.5 py-1 rounded-full bg-[#EBF2EC] text-[#15803D] text-xs font-semibold tabular-nums">
                  {targets.calorieDelta >= 0 ? `+${targets.calorieDelta}` : targets.calorieDelta} kkal
                </span>
              </div>

              {/* Rolling Odometer Counter */}
              <div className="p-4 rounded-2xl glass-well flex flex-col items-center justify-center mb-5">
                <Counter
                  readOnly
                  controlledValue={targets.targetCalories}
                  ariaLabel="Target kalori harian dalam kilokalori"
                />
                <span className="mt-2 text-xs font-medium text-[#47554B] tabular-nums">
                  kkal / hari · BMR {targets.bmr.toLocaleString("id-ID")} · TDEE{" "}
                  {targets.tdee.toLocaleString("id-ID")}
                </span>
              </div>

              {/* Macro Breakdown */}
              <div className="space-y-3 mb-6">
                {[
                  { label: "Protein", value: `${targets.proteinG} g`, pct: "30%", color: "#15803D" },
                  { label: "Karbohidrat", value: `${targets.carbsG} g`, pct: "45%", color: "#4D7C0F" },
                  { label: "Lemak Sehat", value: `${targets.fatG} g`, pct: "25%", color: "#B45309" },
                ].map((macro) => (
                  <div key={macro.label} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-[#112219]">{macro.label}</span>
                      <span className="font-semibold text-[#112219] tabular-nums">
                        {macro.value} ({macro.pct})
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-[#EBF2EC] overflow-hidden">
                      <div
                        className="h-full rounded-full"
                        style={{ width: macro.pct, backgroundColor: macro.color }}
                      />
                    </div>
                  </div>
                ))}

                <div className="pt-2 grid grid-cols-2 gap-3 text-xs">
                  <div className="p-3 rounded-xl glass-well">
                    <span className="text-[#5C6B60] block">Target Serat</span>
                    <strong className="text-sm text-[#112219] tabular-nums">
                      {targets.fiberG} g/hari
                    </strong>
                  </div>
                  <div className="p-3 rounded-xl glass-well">
                    <span className="text-[#5C6B60] block">Kebutuhan Air</span>
                    <strong className="text-sm text-[#112219] tabular-nums">
                      {targets.waterL} L/hari
                    </strong>
                  </div>
                </div>
              </div>

              {/* SlideConfirm */}
              <div className="space-y-3 pt-4 border-t border-[#E2EAE3] flex flex-col items-center max-w-full overflow-x-auto">
                <SlideConfirm
                  width={276}
                  label="Geser simpan ke dashboard"
                  doneLabel="Tersimpan! Membuka dashboard..."
                  onConfirm={handleSaveProfile}
                />

                {savedNotice && (
                  <p className="text-xs font-medium text-[#15803D] flex items-center gap-1.5">
                    <Check size={14} />
                    <span>Target tersimpan. Membuka dashboard harian...</span>
                  </p>
                )}

                <div className="w-full p-3 rounded-xl bg-[#FAFCFA] border border-[#E2EAE3] flex items-start gap-2 text-[11px] text-[#5C6B60]">
                  <Info size={14} className="shrink-0 mt-0.5 text-[#15803D]" />
                  <span>
                    Formula Mifflin-St Jeor digunakan sebagai perhitungan awal. Konsultasikan
                    dengan ahli gizi klinis untuk kondisi medis khusus.
                  </span>
                </div>
              </div>
            </div>

            <div className="text-center">
              <Link href="/" className="text-xs font-medium text-[#47554B] hover:text-[#15803D]">
                Kembali ke Beranda
              </Link>
            </div>
          </aside>
        </div>
      </main>
    </div>
  );
}
