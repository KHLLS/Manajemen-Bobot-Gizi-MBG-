"use client";

import { createSupabaseBrowserClient } from "./client";
import {
  DEFAULT_PROFILE,
  DietGoal,
  FOOD_CATALOG,
  FoodCatalogItem,
  FoodSource,
  MealLogEntry,
  MealPeriod,
  NutritionTargets,
  UserNutritionProfile,
} from "@/lib/nutrition";

const PERIOD_TO_DB: Record<MealPeriod, string> = {
  Sarapan: "sarapan",
  "Makan Siang": "makan_siang",
  Camilan: "camilan",
  "Makan Malam": "makan_malam",
};

const DB_TO_PERIOD: Record<string, MealPeriod> = {
  sarapan: "Sarapan",
  makan_siang: "Makan Siang",
  camilan: "Camilan",
  makan_malam: "Makan Malam",
};

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function mapDbGoalToUi(goal: unknown): DietGoal {
  if (goal === "deficit" || goal === "surplus") return goal;
  return "maintain";
}

function mapUiGoalToDb(goal: DietGoal): "deficit" | "maintenance" | "surplus" {
  if (goal === "deficit" || goal === "surplus") return goal;
  return "maintenance";
}

export async function getSupabaseAccessToken(): Promise<string | null> {
  const supabase = createSupabaseBrowserClient();
  if (!supabase) return null;
  const {
    data: { session },
  } = await supabase.auth.getSession();
  return session?.access_token ?? null;
}

export async function getGoogleProviderToken(): Promise<string | null> {
  const supabase = createSupabaseBrowserClient();
  if (!supabase) return null;
  const {
    data: { session },
  } = await supabase.auth.getSession();
  return session?.provider_token ?? null;
}

export async function connectGoogleCalendarOAuth(): Promise<{ ok: boolean; error?: string }> {
  const supabase = createSupabaseBrowserClient();
  if (!supabase) {
    return { ok: false, error: "Supabase Auth belum terkonfigurasi." };
  }
  const { error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: {
      scopes: "https://www.googleapis.com/auth/calendar.events",
      queryParams: {
        access_type: "offline",
        prompt: "consent",
      },
      redirectTo: `${window.location.origin}/auth/callback?next=/app/jadwal`,
    },
  });
  if (error) return { ok: false, error: error.message };
  return { ok: true };
}

export async function fetchRemoteUserProfile(): Promise<{
  userId: string | null;
  profile: UserNutritionProfile | null;
}> {
  const supabase = createSupabaseBrowserClient();
  if (!supabase) return { userId: null, profile: null };

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { userId: null, profile: null };

  const { data } = await supabase
    .from("user_profiles")
    .select(
      "nickname,gender,age_years,weight_kg,height_cm,activity_level,goal,allergies,dinner_reminder_time"
    )
    .eq("id", user.id)
    .maybeSingle();

  if (!data) {
    return {
      userId: user.id,
      profile: null,
    };
  }

  return {
    userId: user.id,
    profile: {
      name: data.nickname ?? DEFAULT_PROFILE.name,
      gender: data.gender === "female" ? "female" : "male",
      age: Number(data.age_years ?? DEFAULT_PROFILE.age),
      weightKg: Number(data.weight_kg ?? DEFAULT_PROFILE.weightKg),
      heightCm: Number(data.height_cm ?? DEFAULT_PROFILE.heightCm),
      activityFactor: Number(data.activity_level ?? DEFAULT_PROFILE.activityFactor),
      goal: mapDbGoalToUi(data.goal),
      allergies: Array.isArray(data.allergies) ? data.allergies : DEFAULT_PROFILE.allergies,
      preferredMealTime: data.dinner_reminder_time ?? DEFAULT_PROFILE.preferredMealTime,
    },
  };
}

export async function saveRemoteUserProfile(
  profile: UserNutritionProfile,
  targets: NutritionTargets
): Promise<boolean> {
  const supabase = createSupabaseBrowserClient();
  if (!supabase) return false;

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return false;

  const { error } = await supabase.from("user_profiles").upsert(
    {
      id: user.id,
      nickname: profile.name?.trim() || "Pengguna MBG",
      gender: profile.gender,
      age_years: Math.round(profile.age),
      weight_kg: Number(profile.weightKg),
      height_cm: Number(profile.heightCm),
      activity_level: Number(profile.activityFactor),
      goal: mapUiGoalToDb(profile.goal),
      bmr_kcal: targets.bmr,
      tdee_kcal: targets.tdee,
      target_kcal: targets.targetCalories,
      target_protein_g: targets.proteinG,
      target_carbs_g: targets.carbsG,
      target_fat_g: targets.fatG,
      target_fiber_g: targets.fiberG,
      target_water_ml: Math.round(targets.waterL * 1000),
      allergies: profile.allergies,
      dinner_reminder_time: profile.preferredMealTime || "19:00",
    },
    { onConflict: "id" }
  );

  return !error;
}

export async function fetchRemoteNutritionCatalog(limit = 30): Promise<FoodCatalogItem[]> {
  const supabase = createSupabaseBrowserClient();
  if (!supabase) return FOOD_CATALOG;

  const { data, error } = await supabase
    .from("nutrition_items")
    .select(
      "id,source_code,food_name,category,source,kcal_per_100g,protein_g,carbs_g,fat_g,fiber_g"
    )
    .order("food_name", { ascending: true })
    .limit(limit);

  if (error || !data || data.length === 0) {
    return FOOD_CATALOG;
  }

  return data.map((row) => ({
    id: String(row.source_code || row.id),
    name: String(row.food_name),
    source: (row.source === "USDA" || row.source === "OFF" ? row.source : "TKPI") as FoodSource,
    portionLabel: "Porsi standar 100 g",
    gramsDefault: 100,
    kcalPer100g: Number(row.kcal_per_100g),
    proteinPer100g: Number(row.protein_g),
    carbsPer100g: Number(row.carbs_g),
    fatPer100g: Number(row.fat_g),
    fiberPer100g: Number(row.fiber_g),
  }));
}

export interface DatedMealLogEntry extends MealLogEntry {
  dateKey: string;
}

export function toLocalDateKey(dt: Date = new Date()): string {
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, "0");
  const d = String(dt.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function mapFoodLogRow(row: Record<string, unknown>): DatedMealLogEntry {
  const dt = new Date(String(row.logged_at));
  const grams = Math.round(Number(row.portion_gram));
  return {
    id: String(row.id),
    dateKey: toLocalDateKey(dt),
    period: DB_TO_PERIOD[String(row.meal_type)] ?? "Makan Siang",
    time: `${String(dt.getHours()).padStart(2, "0")}:${String(dt.getMinutes()).padStart(2, "0")}`,
    name: String(row.food_name),
    portion: `${grams} g`,
    grams,
    source: (
      row.source === "USDA" || row.source === "OFF" || row.source === "MANUAL"
        ? row.source
        : "TKPI"
    ) as FoodSource,
    kcal: Math.round(Number(row.calories_kcal)),
    proteinG: Math.round(Number(row.protein_g)),
    carbsG: Math.round(Number(row.carbs_g)),
    fatG: Math.round(Number(row.fat_g)),
    sugarG: row.sugar_g !== undefined && row.sugar_g !== null ? Number(Number(row.sugar_g).toFixed(1)) : undefined,
    sodiumMg: row.sodium_mg !== undefined && row.sodium_mg !== null ? Math.round(Number(row.sodium_mg)) : undefined,
    fiberG: row.fiber_g !== undefined && row.fiber_g !== null ? Number(Number(row.fiber_g).toFixed(1)) : undefined,
  };
}

export async function fetchRemoteFoodLogsHistory(days = 140): Promise<{
  userId: string | null;
  logs: DatedMealLogEntry[] | null;
}> {
  const supabase = createSupabaseBrowserClient();
  if (!supabase) return { userId: null, logs: null };

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { userId: null, logs: null };

  const startDate = new Date();
  startDate.setDate(startDate.getDate() - Math.max(1, days));
  startDate.setHours(0, 0, 0, 0);

  let { data, error } = await supabase
    .from("food_logs")
    .select(
      "id,meal_type,food_name,source,portion_gram,calories_kcal,protein_g,carbs_g,fat_g,sugar_g,sodium_mg,fiber_g,logged_at"
    )
    .eq("user_id", user.id)
    .gte("logged_at", startDate.toISOString())
    .order("logged_at", { ascending: false });

  if (error) {
    const fallback = await supabase
      .from("food_logs")
      .select(
        "id,meal_type,food_name,source,portion_gram,calories_kcal,protein_g,carbs_g,fat_g,logged_at"
      )
      .eq("user_id", user.id)
      .gte("logged_at", startDate.toISOString())
      .order("logged_at", { ascending: false });
    data = fallback.data as typeof data;
    error = fallback.error;
  }

  if (error || !data) return { userId: user.id, logs: null };

  return {
    userId: user.id,
    logs: data.map((row: Record<string, unknown>) => mapFoodLogRow(row)),
  };
}

export async function fetchRemoteTodayFoodLogs(): Promise<{
  userId: string | null;
  logs: MealLogEntry[] | null;
}> {
  const supabase = createSupabaseBrowserClient();
  if (!supabase) return { userId: null, logs: null };

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { userId: null, logs: null };

  const startOfDay = new Date();
  startOfDay.setHours(0, 0, 0, 0);

  let { data, error } = await supabase
    .from("food_logs")
    .select(
      "id,meal_type,food_name,source,portion_gram,calories_kcal,protein_g,carbs_g,fat_g,sugar_g,sodium_mg,fiber_g,logged_at"
    )
    .eq("user_id", user.id)
    .gte("logged_at", startOfDay.toISOString())
    .order("logged_at", { ascending: false });

  if (error) {
    // Fallback sebelum migrasi 006_who_micro_tracking.sql dijalankan
    const fallback = await supabase
      .from("food_logs")
      .select(
        "id,meal_type,food_name,source,portion_gram,calories_kcal,protein_g,carbs_g,fat_g,logged_at"
      )
      .eq("user_id", user.id)
      .gte("logged_at", startOfDay.toISOString())
      .order("logged_at", { ascending: false });
    data = fallback.data as typeof data;
    error = fallback.error;
  }

  if (error || !data) return { userId: user.id, logs: null };

  return {
    userId: user.id,
    logs: data.map((row: Record<string, unknown>) => {
      const dt = new Date(String(row.logged_at));
      const grams = Math.round(Number(row.portion_gram));
      return {
        id: String(row.id),
        period: DB_TO_PERIOD[String(row.meal_type)] ?? "Makan Siang",
        time: `${String(dt.getHours()).padStart(2, "0")}:${String(dt.getMinutes()).padStart(2, "0")}`,
        name: String(row.food_name),
        portion: `${grams} g`,
        grams,
        source: (
          row.source === "USDA" || row.source === "OFF" || row.source === "MANUAL"
            ? row.source
            : "TKPI"
        ) as FoodSource,
        kcal: Math.round(Number(row.calories_kcal)),
        proteinG: Math.round(Number(row.protein_g)),
        carbsG: Math.round(Number(row.carbs_g)),
        fatG: Math.round(Number(row.fat_g)),
        sugarG: row.sugar_g !== undefined && row.sugar_g !== null ? Number(Number(row.sugar_g).toFixed(1)) : undefined,
        sodiumMg: row.sodium_mg !== undefined && row.sodium_mg !== null ? Math.round(Number(row.sodium_mg)) : undefined,
        fiberG: row.fiber_g !== undefined && row.fiber_g !== null ? Number(Number(row.fiber_g).toFixed(1)) : undefined,
      };
    }),
  };
}

export async function insertRemoteFoodLog(
  entry: MealLogEntry,
  portionGrams: number,
  imagePath?: string | null,
  loggedAtIso?: string | null
): Promise<string | null> {
  const supabase = createSupabaseBrowserClient();
  if (!supabase) return null;

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const baseRow: Record<string, unknown> = {
    user_id: user.id,
    meal_type: PERIOD_TO_DB[entry.period] ?? "makan_siang",
    food_name: entry.name,
    source: entry.source,
    portion_gram: portionGrams,
    calories_kcal: entry.kcal,
    protein_g: entry.proteinG,
    carbs_g: entry.carbsG,
    fat_g: entry.fatG,
    image_path: imagePath ?? null,
    channel: "web",
  };
  if (loggedAtIso) {
    baseRow.logged_at = loggedAtIso;
  }

  let { data, error } = await supabase
    .from("food_logs")
    .insert({
      ...baseRow,
      sugar_g: Number((entry.sugarG ?? 0).toFixed(1)),
      sodium_mg: Math.round(entry.sodiumMg ?? 0),
      fiber_g: Number((entry.fiberG ?? 0).toFixed(1)),
    })
    .select("id")
    .single();

  if (error) {
    const fallback = await supabase
      .from("food_logs")
      .insert(baseRow)
      .select("id")
      .single();
    data = fallback.data;
    error = fallback.error;
  }

  if (error || !data) return null;
  return String(data.id);
}

const ALLOWED_PHOTO_EXT: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

export async function uploadFoodPhoto(file: File): Promise<string | null> {
  const cleanMime = (file.type || "").split(";")[0].trim().toLowerCase();
  const ext = ALLOWED_PHOTO_EXT[cleanMime];
  if (!ext || file.size <= 0 || file.size > 5 * 1024 * 1024) {
    return null;
  }

  const supabase = createSupabaseBrowserClient();
  if (!supabase) return null;

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const safePath = `${user.id}/${Date.now()}.${ext}`;
  const { error } = await supabase.storage
    .from("food-photos")
    .upload(safePath, file, { upsert: false, contentType: cleanMime });

  // shortcut: returns null cleanly when food-photos bucket migration has not been run yet
  if (error) return null;
  return safePath;
}

export interface WeightLogEntry {
  id: string;
  weightKg: number;
  note: string | null;
  recordedAt: string;
}

export async function fetchWeightLogs(limit = 20): Promise<WeightLogEntry[]> {
  const supabase = createSupabaseBrowserClient();
  if (!supabase) return [];

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return [];

  const { data, error } = await supabase
    .from("weight_logs")
    .select("id,weight_kg,note,recorded_at")
    .eq("user_id", user.id)
    .order("recorded_at", { ascending: false })
    .limit(limit);

  if (error || !data) return [];
  return data.map((row) => ({
    id: String(row.id),
    weightKg: Number(row.weight_kg),
    note: row.note ? String(row.note) : null,
    recordedAt: String(row.recorded_at),
  }));
}

export async function insertWeightLog(
  weightKg: number,
  note?: string
): Promise<WeightLogEntry | null> {
  const supabase = createSupabaseBrowserClient();
  if (!supabase) return null;

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const { data, error } = await supabase
    .from("weight_logs")
    .insert({
      user_id: user.id,
      weight_kg: Number(weightKg),
      note: note?.trim() || null,
    })
    .select("id,weight_kg,note,recorded_at")
    .single();

  if (error || !data) return null;
  return {
    id: String(data.id),
    weightKg: Number(data.weight_kg),
    note: data.note ? String(data.note) : null,
    recordedAt: String(data.recorded_at),
  };
}

export async function deleteWeightLog(id: string): Promise<boolean> {
  const supabase = createSupabaseBrowserClient();
  if (!supabase) return false;
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return false;

  const { error } = await supabase
    .from("weight_logs")
    .delete()
    .eq("id", id)
    .eq("user_id", user.id);

  return !error;
}

export async function updateRemoteFoodLog(
  id: string,
  patch: {
    portionGram: number;
    kcal: number;
    proteinG: number;
    carbsG: number;
    fatG: number;
    sugarG?: number;
    sodiumMg?: number;
    fiberG?: number;
  }
): Promise<boolean> {
  if (!UUID_RE.test(id)) return false;
  const supabase = createSupabaseBrowserClient();
  if (!supabase) return false;

  const basePatch = {
    portion_gram: Math.max(1, Math.round(patch.portionGram)),
    calories_kcal: Math.max(0, Math.round(patch.kcal)),
    protein_g: Math.max(0, Math.round(patch.proteinG)),
    carbs_g: Math.max(0, Math.round(patch.carbsG)),
    fat_g: Math.max(0, Math.round(patch.fatG)),
  };

  const { error } = await supabase
    .from("food_logs")
    .update({
      ...basePatch,
      sugar_g: Number(Math.max(0, patch.sugarG ?? 0).toFixed(1)),
      sodium_mg: Math.max(0, Math.round(patch.sodiumMg ?? 0)),
      fiber_g: Number(Math.max(0, patch.fiberG ?? 0).toFixed(1)),
    })
    .eq("id", id);

  if (error) {
    const fallback = await supabase.from("food_logs").update(basePatch).eq("id", id);
    return !fallback.error;
  }
  return true;
}

export async function updateRemoteFoodLogPeriod(
  id: string,
  period: MealPeriod
): Promise<boolean> {
  if (!UUID_RE.test(id)) return false;
  const supabase = createSupabaseBrowserClient();
  if (!supabase) return false;

  const { error } = await supabase
    .from("food_logs")
    .update({ meal_type: PERIOD_TO_DB[period] ?? "makan_siang" })
    .eq("id", id);
  return !error;
}

export async function deleteRemoteFoodLog(id: string): Promise<boolean> {
  if (!UUID_RE.test(id)) return false;
  const supabase = createSupabaseBrowserClient();
  if (!supabase) return false;

  const { error } = await supabase.from("food_logs").delete().eq("id", id);
  return !error;
}

export async function generateChannelLinkOtp(channel: "openwa" | "telegram"): Promise<{
  code: string;
  persisted: boolean;
}> {
  const randomBuf = new Uint32Array(1);
  globalThis.crypto.getRandomValues(randomBuf);
  const code = String(100000 + (randomBuf[0] % 900000));
  const expiresAt = new Date(Date.now() + 5 * 60 * 1000).toISOString();

  const supabase = createSupabaseBrowserClient();
  if (!supabase) return { code, persisted: false };

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { code, persisted: false };

  const { error } = await supabase.from("channel_links").upsert(
    {
      user_id: user.id,
      channel,
      link_code: code,
      link_code_expires_at: expiresAt,
      verified_at: null,
    },
    { onConflict: "user_id,channel" }
  );

  return { code, persisted: !error };
}

export type UserMemoryType = "preference" | "habit" | "dislike";

export interface UserMemoryItem {
  id: string;
  memoryType: UserMemoryType;
  content: string;
  createdAt: string;
}

export async function fetchRemoteUserMemories(limit = 12): Promise<UserMemoryItem[]> {
  const supabase = createSupabaseBrowserClient();
  if (!supabase) return [];

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return [];

  let { data, error } = await supabase
    .from("user_semantic_memories")
    .select("id,memory_type,content,created_at,expires_at")
    .eq("user_id", user.id)
    .is("superseded_at", null)
    .order("created_at", { ascending: false })
    .limit(limit);

  if (error) {
    const fallback = await supabase
      .from("user_semantic_memories")
      .select("id,memory_type,content,created_at")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false })
      .limit(limit);
    data = fallback.data as typeof data;
    error = fallback.error;
  }

  if (error || !data) return [];

  const nowMs = Date.now();
  return data
    .filter((row: Record<string, unknown>) => {
      if (!row.expires_at) return true;
      const expMs = Date.parse(String(row.expires_at));
      return Number.isNaN(expMs) || expMs > nowMs;
    })
    .map((row: Record<string, unknown>) => ({
      id: String(row.id),
      memoryType: (
        row.memory_type === "habit" || row.memory_type === "dislike"
          ? row.memory_type
          : "preference"
      ) as UserMemoryType,
      content: String(row.content),
      createdAt: String(row.created_at),
    }));
}

export async function deleteRemoteUserMemory(id: string): Promise<boolean> {
  if (!UUID_RE.test(id)) return false;
  const supabase = createSupabaseBrowserClient();
  if (!supabase) return false;

  const { error } = await supabase.from("user_semantic_memories").delete().eq("id", id);
  return !error;
}
