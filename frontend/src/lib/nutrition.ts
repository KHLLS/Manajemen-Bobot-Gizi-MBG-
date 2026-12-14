export type Gender = "male" | "female";
export type DietGoal = "deficit" | "maintain" | "surplus";
export type MealPeriod = "Sarapan" | "Makan Siang" | "Makan Malam" | "Camilan";
export type FoodSource = "TKPI" | "USDA" | "OFF" | "MANUAL";

export interface UserNutritionProfile {
  name?: string;
  gender: Gender;
  age: number;
  weightKg: number;
  heightCm: number;
  activityFactor: number;
  goal: DietGoal;
  allergies: string[];
  preferredMealTime?: string;
}

export interface NutritionTargets {
  bmr: number;
  tdee: number;
  targetCalories: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  fiberG: number;
  waterL: number;
  calorieDelta: number;
}

export interface FoodCatalogItem {
  id: string;
  name: string;
  source: FoodSource;
  portionLabel: string;
  gramsDefault: number;
  kcalPer100g: number;
  proteinPer100g: number;
  carbsPer100g: number;
  fatPer100g: number;
  fiberPer100g: number;
}

export type FoodItem = FoodCatalogItem;

export interface MealLogEntry {
  id: string;
  period: MealPeriod;
  time: string;
  name: string;
  portion: string;
  grams?: number;
  source: FoodSource;
  kcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  sugarG?: number;
  sodiumMg?: number;
  fiberG?: number;
}

export const ID_MONTHS = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"] as const;

export function formatShortIdDate(dt: Date): string {
  if (Number.isNaN(dt.getTime())) return "-";
  return `${dt.getDate()} ${ID_MONTHS[dt.getMonth()]}`;
}

export const WHO_LIMITS = {
  sugarIdealG: 25,
  sugarMaxG: 50,
  sodiumMaxMg: 2000,
  fiberTargetG: 25,
} as const;

export function getEntryMicros(entry: MealLogEntry): { sugarG: number; sodiumMg: number; fiberG: number } {
  const low = entry.name.toLowerCase();
  const gramMatch = entry.portion.match(/(\d+(?:\.\d+)?)\s*g/i);
  const rawMatchGrams = gramMatch ? Number(gramMatch[1]) : NaN;
  const rawEntryGrams = entry.grams;
  const grams =
    typeof rawEntryGrams === "number" && Number.isFinite(rawEntryGrams) && rawEntryGrams > 0
      ? rawEntryGrams
      : Number.isFinite(rawMatchGrams) && rawMatchGrams > 0
        ? rawMatchGrams
        : 100;

  const isBreadedFried = /(tepung|crispy|krispi|kfc|mcd|geprek|fried chicken|nugget|karaage)/i.test(low);
  const isSweetBraised = /(kalasan|bacem|semur|teriyaki|kecap|asam manis|bbq|gudeg|orek)/i.test(low);
  const isMainDish = /(nasi|ayam|daging|ikan|telur|mie|rendang|soto|bakso|gado|pecel|udang|cumi|seafood|tahu|tempe|sayur|tumis|capcay|sop|rawon|gul[ae]i)/i.test(low);
  const isSauceCondiment = !isMainDish && /(saus|saos|sambal|kecap|mayo|mayones|dressing|bumbu)/i.test(low);
  const isSweetDessert = /(kue|bolu|donat|brownies|martabak|cake|biskuit|wafer|puding|es krim|selai|meses)/i.test(low);

  let sugarG = entry.sugarG;
  if (sugarG === undefined || sugarG <= 0) {
    if (
      entry.carbsG > 0 &&
      /(gula|manis|sirup|boba|latte|susu|madu|coklat|donat|kue|teh botol|jus)/i.test(low)
    ) {
      sugarG = Number((entry.carbsG * 0.85).toFixed(1));
    } else if (isSauceCondiment && entry.carbsG > 0) {
      sugarG = Number(Math.max(grams * 0.06, entry.carbsG * 0.7).toFixed(1));
    } else if ((isSweetBraised || isSweetDessert) && entry.carbsG > 0) {
      sugarG = Number(Math.max(grams * 0.045, entry.carbsG * 0.55).toFixed(1));
    } else if (entry.carbsG > 0 && isBreadedFried) {
      sugarG = Number(Math.max(grams * 0.008, entry.carbsG * 0.08).toFixed(1));
    } else if (entry.carbsG >= 5) {
      sugarG = Number(Math.max(0.2, entry.carbsG * 0.02).toFixed(1));
    } else {
      sugarG = entry.sugarG ?? 0;
    }
  }

  let sodiumMg = entry.sodiumMg;
  if (sodiumMg === undefined || sodiumMg <= 0) {
    if (isSauceCondiment) {
      sodiumMg = Math.round(grams * (/(saus|saos|kecap|bumbu)/i.test(low) ? 9.5 : 4.2));
    } else if (/(keju|cheese|sosis|kornet|nugget|abon)/i.test(low)) {
      sodiumMg = Math.round(grams * 7.2);
    } else if (isBreadedFried) {
      sodiumMg = Math.round(grams * 5.2);
    } else if (isSweetBraised || /(sambal|balado|goreng|rendang|kecap|asin|mie|bakso|soto|telur dadar|nasi uduk|tumis|bakar|panggang)/i.test(low)) {
      sodiumMg = Math.round(grams * (isSweetBraised ? 3.2 : 2.8));
    } else if (/(nasi putih|nasi merah|nasi kukus)/i.test(low)) {
      sodiumMg = Math.round(grams * 0.03);
    } else if (entry.proteinG >= 3 || entry.fatG >= 2) {
      sodiumMg = Math.round(grams * 1.8);
    } else {
      sodiumMg = entry.sodiumMg ?? 0;
    }
  }

  let fiberG = entry.fiberG;
  if (fiberG === undefined) {
    if (/(sayur|bayam|brokoli|buah|apel|alpukat|tempe|oats|nasi merah|sambal|lalap)/i.test(low)) {
      fiberG = Number((grams * 0.015).toFixed(1));
    } else if (/nasi putih/i.test(low)) {
      fiberG = Number((grams * 0.004).toFixed(1));
    } else {
      fiberG = 0;
    }
  }

  return { sugarG, sodiumMg, fiberG };
}

export const ACTIVITY_LEVELS = [
  { id: "sedentary", label: "Sedentary", factor: 1.2, desc: "Kerja meja, minim olahraga" },
  { id: "light", label: "Aktivitas Ringan", factor: 1.375, desc: "Jalan santai / olahraga 1-3x/minggu" },
  { id: "moderate", label: "Aktivitas Sedang", factor: 1.55, desc: "Olahraga teratur 3-5x/minggu" },
  { id: "active", label: "Aktif", factor: 1.725, desc: "Latihan intens 6-7x/minggu" },
  { id: "very_active", label: "Sangat Aktif", factor: 1.9, desc: "Pekerjaan fisik berat atau atlet" },
] as const;

export const DIET_GOALS: { id: DietGoal; label: string; delta: number; desc: string }[] = [
  { id: "deficit", label: "Defisit / Turun BB", delta: -500, desc: "Defisit terkendali ~0.5 kg/minggu" },
  { id: "maintain", label: "Maintenance", delta: 0, desc: "Pertahankan berat & komposisi tubuh" },
  { id: "surplus", label: "Surplus / Naik BB", delta: 300, desc: "Surplus bertahap untuk massa otot" },
];

export const DEFAULT_PROFILE: UserNutritionProfile = {
  name: "Nadya",
  gender: "male",
  age: 28,
  weightKg: 72,
  heightCm: 173,
  activityFactor: 1.375,
  goal: "deficit",
  allergies: ["Halal"],
  preferredMealTime: "19:00",
};

export function calculateNutritionTargets(profile: UserNutritionProfile): NutritionTargets {
  const base = 10 * profile.weightKg + 6.25 * profile.heightCm - 5 * profile.age;
  const bmr = Math.round(profile.gender === "male" ? base + 5 : base - 161);
  const tdee = Math.round(bmr * profile.activityFactor);
  const goalObj = DIET_GOALS.find((g) => g.id === profile.goal) ?? DIET_GOALS[0];
  const minFloor = profile.gender === "male" ? 1500 : 1200;
  const targetCalories = Math.max(minFloor, tdee + goalObj.delta);
  const calorieDelta = targetCalories - tdee;

  const proteinG = Math.round(profile.weightKg * (profile.goal === "deficit" ? 1.85 : 1.7));
  const fatG = Math.round((targetCalories * 0.27) / 9);
  const carbsG = Math.max(50, Math.round((targetCalories - proteinG * 4 - fatG * 9) / 4));
  const fiberG = Math.round((targetCalories / 1000) * 14);
  const waterL = Number(((profile.weightKg * 35) / 1000).toFixed(1));

  return {
    bmr,
    tdee,
    targetCalories,
    proteinG,
    carbsG,
    fatG,
    fiberG,
    waterL,
    calorieDelta,
  };
}

export interface DietRecommendation {
  bmi: number;
  bmiCategory: string;
  idealMinKg: number;
  idealMaxKg: number;
  recommendedGoal: DietGoal;
  rationale: string;
}

export function generateDietRecommendation(
  profile: UserNutritionProfile,
): DietRecommendation {
  const heightM = Math.max(1.2, profile.heightCm / 100);
  const bmi = Number((profile.weightKg / (heightM * heightM)).toFixed(1));
  const idealMinKg = Math.round(18.5 * heightM * heightM);
  const idealMaxKg = Math.round(22.9 * heightM * heightM);

  let bmiCategory = "Normal Ideal";
  let recommendedGoal: DietGoal = "maintain";
  if (bmi < 18.5) {
    bmiCategory = "Berat Badan Kurang";
    recommendedGoal = "surplus";
  } else if (bmi >= 25.0) {
    bmiCategory = "Obesitas";
    recommendedGoal = "deficit";
  } else if (bmi >= 23.0) {
    bmiCategory = "Berat Badan Berlebih";
    recommendedGoal = "deficit";
  }

  const recTargets = calculateNutritionTargets({
    ...profile,
    goal: recommendedGoal,
  });
  const displayName = profile.name?.trim() || "Anda";
  const goalLabel =
    DIET_GOALS.find((g) => g.id === recommendedGoal)?.label ?? "Maintenance";

  const rationale = `IMT ${displayName} berada pada ${bmi} (${bmiCategory}) dengan rentang berat ideal ${idealMinKg}-${idealMaxKg} kg. Disarankan mode ${goalLabel} pada target ${recTargets.targetCalories.toLocaleString("id-ID")} kkal dan ${recTargets.proteinG} g protein per hari.`;

  return {
    bmi,
    bmiCategory,
    idealMinKg,
    idealMaxKg,
    recommendedGoal,
    rationale,
  };
}

export const FOOD_CATALOG: FoodCatalogItem[] = [
  {
    id: "tkpi-nasi-putih",
    name: "Nasi Putih Kukus",
    source: "TKPI",
    portionLabel: "1 centong (150g)",
    gramsDefault: 150,
    kcalPer100g: 130,
    proteinPer100g: 2.7,
    carbsPer100g: 28.2,
    fatPer100g: 0.3,
    fiberPer100g: 0.4,
  },
  {
    id: "tkpi-nasi-merah",
    name: "Nasi Merah Kukus",
    source: "TKPI",
    portionLabel: "1 centong (150g)",
    gramsDefault: 150,
    kcalPer100g: 110,
    proteinPer100g: 2.6,
    carbsPer100g: 23.0,
    fatPer100g: 0.9,
    fiberPer100g: 1.8,
  },
  {
    id: "tkpi-ayam-bakar",
    name: "Dada Ayam Bakar Bumbu Kunyit",
    source: "TKPI",
    portionLabel: "1 potong (120g)",
    gramsDefault: 120,
    kcalPer100g: 165,
    proteinPer100g: 31.0,
    carbsPer100g: 1.2,
    fatPer100g: 3.6,
    fiberPer100g: 0.0,
  },
  {
    id: "tkpi-tempe-bacem",
    name: "Tempe Bacem",
    source: "TKPI",
    portionLabel: "2 potong (80g)",
    gramsDefault: 80,
    kcalPer100g: 193,
    proteinPer100g: 17.5,
    carbsPer100g: 13.0,
    fatPer100g: 8.2,
    fiberPer100g: 2.4,
  },
  {
    id: "tkpi-tempe-goreng",
    name: "Tempe Goreng",
    source: "TKPI",
    portionLabel: "2 potong (80g)",
    gramsDefault: 80,
    kcalPer100g: 225,
    proteinPer100g: 14.0,
    carbsPer100g: 9.1,
    fatPer100g: 15.4,
    fiberPer100g: 1.9,
  },
  {
    id: "tkpi-ikan-gurame",
    name: "Ikan Gurame Bakar",
    source: "TKPI",
    portionLabel: "1 ekor sedang (180g)",
    gramsDefault: 180,
    kcalPer100g: 148,
    proteinPer100g: 21.5,
    carbsPer100g: 1.8,
    fatPer100g: 5.9,
    fiberPer100g: 0.0,
  },
  {
    id: "tkpi-ikan-kembung",
    name: "Ikan Kembung Bakar",
    source: "TKPI",
    portionLabel: "1 ekor (100g)",
    gramsDefault: 100,
    kcalPer100g: 167,
    proteinPer100g: 21.3,
    carbsPer100g: 0.0,
    fatPer100g: 8.5,
    fiberPer100g: 0.0,
  },
  {
    id: "tkpi-tumis-kangkung",
    name: "Tumis Kangkung Bawang Putih",
    source: "TKPI",
    portionLabel: "1 porsi (100g)",
    gramsDefault: 100,
    kcalPer100g: 115,
    proteinPer100g: 3.4,
    carbsPer100g: 6.2,
    fatPer100g: 8.9,
    fiberPer100g: 2.5,
  },
  {
    id: "tkpi-sayur-asem",
    name: "Sayur Asem Jakarta",
    source: "TKPI",
    portionLabel: "1 mangkok (180g)",
    gramsDefault: 180,
    kcalPer100g: 34,
    proteinPer100g: 1.2,
    carbsPer100g: 6.1,
    fatPer100g: 0.6,
    fiberPer100g: 1.9,
  },
  {
    id: "usda-telur-rebus",
    name: "Telur Ayam Rebus",
    source: "USDA",
    portionLabel: "2 butir (100g)",
    gramsDefault: 100,
    kcalPer100g: 155,
    proteinPer100g: 12.6,
    carbsPer100g: 1.1,
    fatPer100g: 10.6,
    fiberPer100g: 0.0,
  },
  {
    id: "tkpi-pisang-kepok",
    name: "Pisang Kepok Kukus",
    source: "TKPI",
    portionLabel: "1 buah (100g)",
    gramsDefault: 100,
    kcalPer100g: 116,
    proteinPer100g: 1.0,
    carbsPer100g: 29.5,
    fatPer100g: 0.2,
    fiberPer100g: 2.6,
  },
  {
    id: "off-oatmeal",
    name: "Rolled Oats Kemasan",
    source: "OFF",
    portionLabel: "1 saji (45g)",
    gramsDefault: 45,
    kcalPer100g: 389,
    proteinPer100g: 16.9,
    carbsPer100g: 66.3,
    fatPer100g: 6.9,
    fiberPer100g: 10.6,
  },
];

export const INITIAL_MEAL_LOGS: MealLogEntry[] = [
  {
    id: "log-1",
    period: "Sarapan",
    time: "07:30",
    name: "Telur Ayam Rebus (2 butir) + Rolled Oats",
    portion: "145g",
    source: "USDA",
    kcal: 330,
    proteinG: 20,
    carbsG: 31,
    fatG: 14,
  },
  {
    id: "log-2",
    period: "Makan Siang",
    time: "12:40",
    name: "Nasi Merah Kukus + Dada Ayam Bakar",
    portion: "150g + 120g",
    source: "TKPI",
    kcal: 363,
    proteinG: 41,
    carbsG: 36,
    fatG: 6,
  },
  {
    id: "log-3",
    period: "Makan Siang",
    time: "12:45",
    name: "Tempe Bacem + Tumis Kangkung",
    portion: "80g + 100g",
    source: "TKPI",
    kcal: 269,
    proteinG: 17,
    carbsG: 17,
    fatG: 15,
  },
  {
    id: "log-4",
    period: "Camilan",
    time: "16:10",
    name: "Pisang Kepok Kukus",
    portion: "1 buah (100g)",
    source: "TKPI",
    kcal: 116,
    proteinG: 1,
    carbsG: 30,
    fatG: 0,
  },
];

export interface WeightSample {
  weightKg: number;
  recordedAt: string;
}

export function classifyBmiAsiaPacific(
  weightKg: number,
  heightCm: number
): { bmi: number; category: string } {
  const hM = Math.max(0.5, heightCm / 100);
  const bmi = Number((weightKg / (hM * hM)).toFixed(1));
  if (bmi < 18.5) return { bmi, category: "Berat Kurang" };
  if (bmi < 23.0) return { bmi, category: "Normal" };
  if (bmi < 25.0) return { bmi, category: "Berisiko (Overweight)" };
  if (bmi < 30.0) return { bmi, category: "Obesitas I" };
  return { bmi, category: "Obesitas II" };
}

export interface WeightForecastResult {
  currentWeightKg: number;
  deltaKg: number;
  observedWeeklyRateKg: number | null;
  weeklyRateKg: number;
  projected4wKg: number;
  projected8wKg: number;
  projected12wKg: number;
  weeksToTarget: number | null;
  estimatedTargetDateIso: string | null;
  movingAveragesKg: number[];
  safetyWarning: string | null;
}

export function calculateWeightTrendAndForecast({
  samplesDesc,
  fallbackWeightKg,
  targetWeightKg,
  kcalDeltaPerDay,
}: {
  samplesDesc: WeightSample[];
  fallbackWeightKg: number;
  targetWeightKg: number;
  kcalDeltaPerDay: number;
}): WeightForecastResult {
  const currentWeightKg = Number(
    (samplesDesc[0]?.weightKg ?? fallbackWeightKg).toFixed(1)
  );
  const asc = [...samplesDesc].reverse();
  const deltaKg =
    asc.length >= 2
      ? Number((currentWeightKg - asc[0].weightKg).toFixed(1))
      : 0;

  const movingAveragesKg = asc.map((_, idx) => {
    const start = Math.max(0, idx - 6);
    const slice = asc.slice(start, idx + 1);
    const avg = slice.reduce((s, item) => s + item.weightKg, 0) / slice.length;
    return Number(avg.toFixed(1));
  });

  let observedWeeklyRateKg: number | null = null;
  if (asc.length >= 3) {
    const t0 = new Date(asc[0].recordedAt).getTime();
    const tLast = new Date(asc[asc.length - 1].recordedAt).getTime();
    const spanDays = (tLast - t0) / 86400000;
    if (Number.isFinite(spanDays) && spanDays >= 5) {
      let sumX = 0;
      let sumY = 0;
      let sumXX = 0;
      let sumXY = 0;
      for (const pt of asc) {
        const x = (new Date(pt.recordedAt).getTime() - t0) / 86400000;
        const y = pt.weightKg;
        sumX += x;
        sumY += y;
        sumXX += x * x;
        sumXY += x * y;
      }
      const denom = asc.length * sumXX - sumX * sumX;
      if (denom > 0) {
        const slopePerDay = (asc.length * sumXY - sumX * sumY) / denom;
        observedWeeklyRateKg = Number((slopePerDay * 7).toFixed(2));
      }
    }
  }

  const calorieWeeklyRate = (kcalDeltaPerDay * 7) / 7700;
  const weeklyRateKg = Number(
    (
      observedWeeklyRateKg !== null
        ? observedWeeklyRateKg * 0.4 + calorieWeeklyRate * 0.6
        : calorieWeeklyRate
    ).toFixed(2)
  );

  const projected4wKg = Number((currentWeightKg + weeklyRateKg * 4).toFixed(1));
  const projected8wKg = Number((currentWeightKg + weeklyRateKg * 8).toFixed(1));
  const projected12wKg = Number((currentWeightKg + weeklyRateKg * 12).toFixed(1));

  const diffToTarget = targetWeightKg - currentWeightKg;
  let weeksToTarget: number | null = null;
  let estimatedTargetDateIso: string | null = null;

  if (Math.abs(diffToTarget) < 0.1) {
    weeksToTarget = 0;
    estimatedTargetDateIso = new Date().toISOString();
  } else if (Math.abs(weeklyRateKg) >= 0.05 && diffToTarget * weeklyRateKg > 0) {
    weeksToTarget = Math.ceil(Math.abs(diffToTarget / weeklyRateKg));
    const eta = new Date();
    eta.setDate(eta.getDate() + weeksToTarget * 7);
    estimatedTargetDateIso = eta.toISOString();
  }

  let safetyWarning: string | null = null;
  if (Math.abs(weeklyRateKg) > 1.0) {
    safetyWarning =
      "Laju perubahan berat > 1.0 kg/minggu berisiko bagi massa otot dan metabolisme. Pertimbangkan defisit/surplus bertahap.";
  } else if (Math.abs(weeklyRateKg) >= 0.05 && diffToTarget * weeklyRateKg < 0) {
    safetyWarning =
      "Arah pola kalori saat ini berlawanan dengan target berat badan yang dipilih.";
  }

  return {
    currentWeightKg,
    deltaKg,
    observedWeeklyRateKg,
    weeklyRateKg,
    projected4wKg,
    projected8wKg,
    projected12wKg,
    weeksToTarget,
    estimatedTargetDateIso,
    movingAveragesKg,
    safetyWarning,
  };
}
