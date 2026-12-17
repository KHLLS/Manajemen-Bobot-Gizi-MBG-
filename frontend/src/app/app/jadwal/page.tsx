"use client";

import { useEffect, useMemo, useState } from "react";
import { CalendarDays, CalendarPlus, CheckCircle2, Clock, Link2, MessageCircle } from "lucide-react";
import { AppShellSidebar } from "@/components/AppShellSidebar";
import { Scrub } from "@/components/bencho/time-scrubber/Scrub";
import {
  calculateNutritionTargets,
  DEFAULT_PROFILE,
  UserNutritionProfile,
} from "@/lib/nutrition";
import {
  connectGoogleCalendarOAuth,
  fetchRemoteUserProfile,
  getGoogleProviderToken,
  getSupabaseAccessToken,
  saveRemoteUserProfile,
} from "@/lib/supabase/data";

const API_BASE_URL = (process.env.NEXT_PUBLIC_API_URL ?? "http://127.0.0.1:8000").replace(/\/$/, "");

type MealSlot = {
  id: string;
  label: string;
  minutes: number;
  shareLabel: string;
  enabled: boolean;
};

function parseTimeToMinutes(timeStr: string | undefined, fallbackMin = 1140): number {
  if (!timeStr || !timeStr.includes(":")) return fallbackMin;
  const [hStr, mStr] = timeStr.split(":");
  const h = Number(hStr);
  const m = Number(mStr);
  if (Number.isNaN(h) || Number.isNaN(m)) return fallbackMin;
  return h * 60 + m;
}

function formatMinutesWib(totalMin: number): string {
  const h = Math.floor(totalMin / 60) % 24;
  const m = totalMin % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

const INITIAL_SLOTS: MealSlot[] = [
  { id: "sarapan", label: "Sarapan Tinggi Protein", minutes: 450, shareLabel: "25% anggaran", enabled: true },
  { id: "siang", label: "Makan Siang Nusantara", minutes: 750, shareLabel: "35% anggaran", enabled: true },
  { id: "camilan", label: "Camilan Sore", minutes: 960, shareLabel: "10% anggaran", enabled: true },
  { id: "malam", label: "Makan Malam Seimbang", minutes: 1140, shareLabel: "30% anggaran", enabled: true },
];

export default function AppJadwalPage() {
  const [profile, setProfile] = useState<UserNutritionProfile>(DEFAULT_PROFILE);
  const [userId, setUserId] = useState<string | null>(null);
  const [slots, setSlots] = useState<MealSlot[]>(INITIAL_SLOTS);
  const [selectedSlotId, setSelectedSlotId] = useState<string>("malam");
  const [saving, setSaving] = useState(false);
  const [calendarSynced, setCalendarSynced] = useState(false);
  const [calendarConnected, setCalendarConnected] = useState(false);
  const [calendarNote, setCalendarNote] = useState<string | null>(null);

  const selectedSlot = useMemo(
    () => slots.find((s) => s.id === selectedSlotId) ?? slots[3],
    [slots, selectedSlotId]
  );

  useEffect(() => {
    let active = true;
    try {
      const savedSlots = window.localStorage.getItem("mbg_meal_slots");
      if (savedSlots) {
        const parsedSlots = JSON.parse(savedSlots);
        if (Array.isArray(parsedSlots) && parsedSlots.length === 4) {
          setSlots(parsedSlots);
        }
      }
      const saved =
        window.localStorage.getItem("mbg_profile") ??
        window.localStorage.getItem("sajigizi_profile");
      if (saved) {
        const parsed = { ...DEFAULT_PROFILE, ...JSON.parse(saved) };
        setProfile(parsed);
        const dinnerMin = parseTimeToMinutes(parsed.preferredMealTime, 1140);
        setSlots((prev) => prev.map((s) => (s.id === "malam" ? { ...s, minutes: dinnerMin } : s)));
      }
    } catch {
      /* abaikan error storage */
    }

    fetchRemoteUserProfile()
      .then(async ({ userId: uid, profile: remote }) => {
        if (!active) return;
        if (uid) setUserId(uid);
        if (remote) {
          setProfile(remote);
          const dinnerMin = parseTimeToMinutes(remote.preferredMealTime, 1140);
          setSlots((prev) => prev.map((s) => (s.id === "malam" ? { ...s, minutes: dinnerMin } : s)));
        }

        const [providerToken, jwt] = await Promise.all([
          getGoogleProviderToken().catch(() => null),
          getSupabaseAccessToken().catch(() => null),
        ]);

        if (active && providerToken) {
          setCalendarConnected(true);
        }

        if (jwt) {
          fetch(`${API_BASE_URL}/api/calendar/status`, {
            headers: { Authorization: `Bearer ${jwt}` },
          })
            .then((r) => (r.ok ? r.json() : null))
            .then((st) => {
              if (active && st?.connected) {
                setCalendarConnected(true);
              }
            })
            .catch(() => {});
        }

        const params = new URLSearchParams(window.location.search);
        const oauthCode = params.get("code");
        const oauthState = params.get("state") || uid || "mbg";
        if (oauthCode && jwt) {
          fetch(`${API_BASE_URL}/api/calendar/exchange`, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${jwt}`,
            },
            body: JSON.stringify({ code: oauthCode, state: oauthState }),
          })
            .then((r) => r.json())
            .then((res) => {
              if (!active) return;
              if (res.connected) {
                setCalendarConnected(true);
                setCalendarNote("Google Calendar berhasil terhubung.");
              } else {
                setCalendarNote(String(res.detail || "Gagal menyelesaikan koneksi Google Calendar."));
              }
              window.history.replaceState({}, "", "/app/jadwal");
            })
            .catch(() => {
              if (active) setCalendarNote("Koneksi backend belum aktif untuk menukar kode Google Calendar.");
            });
        }
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, []);

  const targets = useMemo(() => calculateNutritionTargets(profile), [profile]);
  const activeSlots = useMemo(() => slots.filter((s) => s.enabled), [slots]);

  const updateSelectedSlotMinutes = (mins: number) => {
    setSlots((prev) =>
      prev.map((s) => (s.id === selectedSlot.id ? { ...s, minutes: mins } : s))
    );
    setCalendarSynced(false);
  };

  const toggleSlot = (id: string) => {
    setSlots((prev) =>
      prev.map((slot) => (slot.id === id ? { ...slot, enabled: !slot.enabled } : slot))
    );
    setCalendarSynced(false);
  };

  const handleConnectCalendar = async () => {
    setCalendarNote(null);
    const oauthRes = await connectGoogleCalendarOAuth().catch(() => ({
      ok: false,
      error: "Gagal membuka izin Google Calendar.",
    }));
    if (oauthRes.ok) return;

    try {
      const jwt = await getSupabaseAccessToken().catch(() => null);
      const res = await fetch(`${API_BASE_URL}/api/calendar/auth-url`, {
        headers: jwt ? { Authorization: `Bearer ${jwt}` } : {},
      });
      const data = await res.json();
      if (data.configured && data.auth_url) {
        window.location.href = String(data.auth_url);
        return;
      }
      setCalendarNote(String(oauthRes.error || data.detail || "Koneksi Google Calendar belum dikonfigurasi."));
    } catch {
      setCalendarNote(String(oauthRes.error || "Server belum aktif untuk menghubungkan Google Calendar."));
    }
  };

  const handleSaveSchedule = async () => {
    if (!calendarConnected || saving) return;
    if (activeSlots.length === 0) {
      setCalendarNote("Aktifkan minimal satu slot makan untuk dijadwalkan.");
      return;
    }

    setSaving(true);
    setCalendarNote(null);

    const dinnerSlot = slots.find((s) => s.id === "malam");
    const dinnerTime = formatMinutesWib(dinnerSlot?.minutes ?? 1140);
    const updated = { ...profile, preferredMealTime: dinnerTime };

    try {
      setProfile(updated);
      window.localStorage.setItem("mbg_profile", JSON.stringify(updated));
      window.localStorage.setItem("mbg_meal_slots", JSON.stringify(slots));
    } catch {
      /* abaikan error storage */
    }

    const updatedTargets = calculateNutritionTargets(updated);
    await saveRemoteUserProfile(updated, updatedTargets).catch(() => false);

    try {
      const [providerToken, jwt] = await Promise.all([
        getGoogleProviderToken().catch(() => null),
        getSupabaseAccessToken().catch(() => null),
      ]);

      const results = await Promise.all(
        activeSlots.map((slot) =>
          fetch(`${API_BASE_URL}/api/calendar/events`, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              ...(jwt ? { Authorization: `Bearer ${jwt}` } : {}),
            },
            body: JSON.stringify({
              user_id: userId,
              provider_token: providerToken,
              title: `${slot.label} (MBG)`,
              time_wib: formatMinutesWib(slot.minutes),
              meal_note: `${slot.shareLabel} · Target harian ${updatedTargets.targetCalories} kkal`,
            }),
          }).then((r) => r.json())
        )
      );

      const createdCount = results.filter((ev) => ev?.created).length;
      if (createdCount > 0) {
        setCalendarSynced(true);
        setCalendarConnected(true);
        setCalendarNote(
          `${createdCount} jadwal makan aktif berhasil ditambahkan ke Google Calendar Anda.`
        );
      } else {
        const firstDetail = results.find((ev) => ev?.detail)?.detail;
        setCalendarNote(
          String(firstDetail || "Gagal membuat jadwal di Google Calendar. Coba hubungkan ulang akun Google.")
        );
      }
    } catch {
      setCalendarNote("Jadwal tersimpan di profil; sinkronisasi ke Google Calendar gagal terhubung.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="min-h-screen text-[#112219] flex flex-col lg:flex-row">
      <AppShellSidebar
        variant="app"
        activeId="calendar"
        userSummary={`${profile.name || "Pengguna"} · Target ${targets.targetCalories.toLocaleString("id-ID")} kkal`}
      />

      <main className="flex-1 min-w-0 p-4 sm:p-8 max-w-6xl mx-auto w-full space-y-7">
        <header>
          <p className="text-xs font-semibold uppercase tracking-widest text-[#15803D]">
            Penjadwalan &amp; Google Calendar
          </p>
          <h1 className="font-editorial text-3xl sm:text-4xl font-normal text-[#112219] mt-0.5">
            Jadwal Makan &amp; Pengingat Harian
          </h1>
          <p className="text-sm text-[#47554B] mt-1">
            Pilih slot makan untuk mengatur jamnya, lalu simpan agar otomatis masuk ke Google Calendar Anda.
          </p>
        </header>

        <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left 7 Cols: Meal Slot Schedule */}
          <div className="lg:col-span-7 glass-card glass-hover rounded-[24px] p-6 space-y-5">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 className="font-editorial text-2xl text-[#112219]">
                  Slot Makan Terjadwal
                </h2>
                <p className="text-xs text-[#5C6B60] mt-0.5">
                  Klik slot untuk mengubah jam di panel kanan, dan aktifkan slot yang ingin masuk ke Google Calendar.
                </p>
              </div>
              <span className="px-3 py-1 rounded-full bg-[#EBF2EC] text-[#15803D] text-xs font-semibold inline-flex items-center gap-1.5 shrink-0">
                <CalendarDays size={13} />
                <span>{activeSlots.length} Aktif</span>
              </span>
            </div>

            <div className="space-y-3">
              {slots.map((slot) => {
                const isSelected = slot.id === selectedSlot.id;
                const displayTime = formatMinutesWib(slot.minutes);
                return (
                  <div
                    key={slot.id}
                    onClick={() => setSelectedSlotId(slot.id)}
                    className={`p-4 rounded-2xl glass-well flex flex-wrap items-center justify-between gap-3 cursor-pointer border transition-colors ${
                      isSelected ? "border-[#15803D] bg-[#EBF2EC]/60" : "border-transparent hover:border-[#CFE0D4]"
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span
                        className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 ${
                          isSelected
                            ? "bg-[#15803D] border-[#15803D] text-white"
                            : "bg-white border-[#E2EAE3] text-[#15803D]"
                        }`}
                      >
                        <Clock size={17} />
                      </span>
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-[#112219] truncate">
                          {slot.label}
                        </p>
                        <p className="text-xs text-[#5C6B60] tabular-nums">
                          Pukul {displayTime} WIB · {slot.shareLabel}
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleSlot(slot.id);
                      }}
                      aria-pressed={slot.enabled}
                      className={`min-h-[38px] px-4 rounded-full text-xs font-semibold transition-colors ${
                        slot.enabled
                          ? "bg-[#15803D] text-white"
                          : "bg-white border border-[#E2EAE3] text-[#47554B]"
                      }`}
                    >
                      {slot.enabled ? "Aktif" : "Nonaktif"}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Right 5 Cols: Google Calendar Scrub + Sync Status */}
          <div className="lg:col-span-5 space-y-6">
            <div className="glass-card glass-hover rounded-[24px] p-6 flex flex-col items-center gap-4">
              <div className="w-full flex items-center justify-between">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-[#5C6B60]">
                    Google Calendar
                  </p>
                  <h2 className="font-editorial text-xl text-[#112219]">
                    Jam {selectedSlot.label}
                  </h2>
                </div>
                <CalendarPlus size={18} className="text-[#15803D]" />
              </div>

              <Scrub
                key={selectedSlot.id}
                format="24h"
                step="15"
                start={selectedSlot.minutes}
                onMinutesChange={updateSelectedSlotMinutes}
              />

              {calendarConnected ? (
                <div className="w-full px-4 py-2.5 rounded-xl bg-[#EBF2EC] border border-[#CFE0D4] text-[#15803D] text-xs font-semibold flex items-center justify-center gap-2">
                  <CheckCircle2 size={15} className="shrink-0" />
                  <span>Terhubung ke Google Calendar</span>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={handleConnectCalendar}
                  className="w-full min-h-[42px] px-4 rounded-xl bg-[#15803D] text-white text-xs font-semibold hover:bg-[#166534] transition-colors inline-flex items-center justify-center gap-2"
                >
                  <Link2 size={14} />
                  <span>Hubungkan Google Calendar</span>
                </button>
              )}

              <button
                type="button"
                disabled={!calendarConnected || saving}
                onClick={handleSaveSchedule}
                title={
                  calendarConnected
                    ? "Simpan dan jadwalkan seluruh slot aktif ke Google Calendar"
                    : "Hubungkan Google Calendar terlebih dahulu"
                }
                className="w-full min-h-[44px] px-4 rounded-xl bg-[#112219] text-white text-xs font-semibold hover:bg-[#1C3729] disabled:opacity-45 disabled:cursor-not-allowed transition-colors inline-flex items-center justify-center gap-2 tabular-nums"
              >
                <CalendarPlus size={15} />
                <span>
                  {saving
                    ? "Menjadwalkan..."
                    : `Simpan & Jadwalkan (${activeSlots.length} Slot Aktif)`}
                </span>
              </button>

              {!calendarConnected && (
                <p className="text-[11px] text-[#5C6B60] text-center">
                  Hubungkan akun Google Calendar terlebih dahulu agar jadwal dapat disimpan dan disinkronkan.
                </p>
              )}

              {calendarSynced && (
                <p className="text-xs font-medium text-[#15803D] flex items-center gap-1.5 text-center">
                  <CheckCircle2 size={14} className="shrink-0" />
                  <span>Seluruh slot aktif telah disimpan dan dijadwalkan.</span>
                </p>
              )}

              {calendarNote && (
                <p className="text-[11px] text-[#47554B] text-center leading-relaxed">
                  {calendarNote}
                </p>
              )}
            </div>

            <div className="glass-card glass-hover rounded-[24px] p-6 space-y-3">
              <div className="flex items-center gap-2 text-[#15803D]">
                <MessageCircle size={17} />
                <h2 className="font-editorial text-lg text-[#112219]">
                  Pengingat Lintas Kanal
                </h2>
              </div>
              <p className="text-xs text-[#47554B] leading-relaxed">
                Seluruh slot makan yang aktif (Sarapan, Makan Siang, Camilan, dan Makan Malam) akan dikirim ke Google Calendar Anda, sementara pengingat WhatsApp &amp; Telegram mengikuti jam makan malam yang tersimpan.
              </p>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
