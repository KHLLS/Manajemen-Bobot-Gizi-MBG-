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
  defaultTime: string;
  shareLabel: string;
  enabled: boolean;
};

const INITIAL_SLOTS: MealSlot[] = [
  { id: "sarapan", label: "Sarapan Tinggi Protein", defaultTime: "07:30", shareLabel: "25% anggaran", enabled: true },
  { id: "siang", label: "Makan Siang Nusantara", defaultTime: "12:30", shareLabel: "35% anggaran", enabled: true },
  { id: "camilan", label: "Camilan Sore", defaultTime: "16:00", shareLabel: "10% anggaran", enabled: true },
  { id: "malam", label: "Makan Malam Seimbang", defaultTime: "19:00", shareLabel: "30% anggaran", enabled: true },
];

function parseTimeToMinutes(timeStr: string | undefined): number {
  if (!timeStr || !timeStr.includes(":")) return 1140;
  const [hStr, mStr] = timeStr.split(":");
  const h = Number(hStr);
  const m = Number(mStr);
  if (Number.isNaN(h) || Number.isNaN(m)) return 1140;
  return h * 60 + m;
}

export default function AppJadwalPage() {
  const [profile, setProfile] = useState<UserNutritionProfile>(DEFAULT_PROFILE);
  const [userId, setUserId] = useState<string | null>(null);
  const [slots, setSlots] = useState<MealSlot[]>(INITIAL_SLOTS);
  const [calendarMinutes, setCalendarMinutes] = useState(1140);
  const [calendarSynced, setCalendarSynced] = useState(false);
  const [calendarConnected, setCalendarConnected] = useState(false);
  const [calendarNote, setCalendarNote] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    try {
      const saved =
        window.localStorage.getItem("mbg_profile") ??
        window.localStorage.getItem("sajigizi_profile");
      if (saved) {
        const parsed = { ...DEFAULT_PROFILE, ...JSON.parse(saved) };
        setProfile(parsed);
        setCalendarMinutes(parseTimeToMinutes(parsed.preferredMealTime));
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
          setCalendarMinutes(parseTimeToMinutes(remote.preferredMealTime));
        }

        const providerToken = await getGoogleProviderToken().catch(() => null);
        if (active && providerToken) {
          setCalendarConnected(true);
          setCalendarNote("Google Calendar terhubung via akun Google Anda.");
        }

        const params = new URLSearchParams(window.location.search);
        const oauthCode = params.get("code");
        if (oauthCode) {
          getSupabaseAccessToken()
            .then((jwt) =>
              fetch(`${API_BASE_URL}/api/calendar/exchange`, {
                method: "POST",
                headers: {
                  "Content-Type": "application/json",
                  ...(jwt ? { Authorization: `Bearer ${jwt}` } : {}),
                },
                body: JSON.stringify({ code: oauthCode, user_id: uid }),
              })
            )
            .then((r) => r.json())
            .then((res) => {
              if (!active) return;
              if (res.connected) {
                setCalendarConnected(true);
                setCalendarNote("Google Calendar berhasil terhubung.");
              } else {
                setCalendarNote(String(res.detail || "Gagal menyelesaikan koneksi OAuth Google Calendar."));
              }
              window.history.replaceState({}, "", "/app/jadwal");
            })
            .catch(() => {
              if (active) setCalendarNote("Koneksi backend belum aktif untuk menukar kode OAuth.");
            });
        }
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, []);

  const targets = useMemo(() => calculateNutritionTargets(profile), [profile]);

  const formattedDinnerTime = useMemo(() => {
    const h = Math.floor(calendarMinutes / 60) % 24;
    const m = calendarMinutes % 60;
    return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
  }, [calendarMinutes]);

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
      error: "Gagal membuka Google OAuth via Supabase.",
    }));
    if (oauthRes.ok) return;

    try {
      const res = await fetch(`${API_BASE_URL}/api/calendar/auth-url?state=${encodeURIComponent(userId || "mbg")}`);
      const data = await res.json();
      if (data.configured && data.auth_url) {
        window.location.href = String(data.auth_url);
        return;
      }
      setCalendarNote(String(oauthRes.error || data.detail || "OAuth Google Calendar belum dikonfigurasi."));
    } catch {
      setCalendarNote(String(oauthRes.error || "Server backend belum aktif di port 8000."));
    }
  };

  const handleSaveSchedule = async () => {
    const updated = { ...profile, preferredMealTime: formattedDinnerTime };
    try {
      setProfile(updated);
      window.localStorage.setItem("mbg_profile", JSON.stringify(updated));
    } catch {
      /* abaikan error storage */
    }
    const updatedTargets = calculateNutritionTargets(updated);
    await saveRemoteUserProfile(updated, updatedTargets).catch(() => false);
    setCalendarSynced(true);

    try {
      const [providerToken, jwt] = await Promise.all([
        getGoogleProviderToken().catch(() => null),
        getSupabaseAccessToken().catch(() => null),
      ]);
      const res = await fetch(`${API_BASE_URL}/api/calendar/events`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(jwt ? { Authorization: `Bearer ${jwt}` } : {}),
        },
        body: JSON.stringify({
          user_id: userId,
          provider_token: providerToken,
          title: "Pengingat Makan Malam MBG",
          time_wib: formattedDinnerTime,
          meal_note: `Target harian ${updatedTargets.targetCalories} kkal`,
        }),
      });
      const ev = await res.json();
      if (ev.created) {
        setCalendarConnected(true);
        setCalendarNote(`Agenda harian pukul ${formattedDinnerTime} WIB berhasil dibuat di Google Calendar.`);
      } else if (ev.detail) {
        setCalendarNote(String(ev.detail));
      }
    } catch {
      setCalendarNote("Jadwal tersimpan di profil; sinkronisasi kalender menunggu backend aktif.");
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
            Atur jam makan malam serta slot harian yang dikirim otomatis ke Google Calendar, WhatsApp, dan Telegram.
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
                  Aktifkan slot yang ingin dimasukkan sebagai agenda berulang di kalender Anda.
                </p>
              </div>
              <span className="px-3 py-1 rounded-full bg-[#EBF2EC] text-[#15803D] text-xs font-semibold inline-flex items-center gap-1.5">
                <CalendarDays size={13} />
                <span>4 Slot</span>
              </span>
            </div>

            <div className="space-y-3">
              {slots.map((slot) => {
                const displayTime =
                  slot.id === "malam" ? formattedDinnerTime : slot.defaultTime;
                return (
                  <div
                    key={slot.id}
                    className="p-4 rounded-2xl glass-well flex flex-wrap items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="w-10 h-10 rounded-xl bg-white border border-[#E2EAE3] text-[#15803D] flex items-center justify-center shrink-0">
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
                      onClick={() => toggleSlot(slot.id)}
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
                    Google Calendar MCP
                  </p>
                  <h2 className="font-editorial text-xl text-[#112219]">
                    Pengingat Makan Malam
                  </h2>
                </div>
                <CalendarPlus size={18} className="text-[#15803D]" />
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
                onClick={handleSaveSchedule}
                className="w-full min-h-[44px] px-4 rounded-xl bg-[#112219] text-white text-xs font-semibold hover:bg-[#1C3729] transition-colors inline-flex items-center justify-center gap-2 tabular-nums"
              >
                <CalendarPlus size={15} />
                <span>Simpan &amp; Jadwalkan ({formattedDinnerTime} WIB)</span>
              </button>

              <button
                type="button"
                onClick={handleConnectCalendar}
                className="w-full min-h-[40px] px-4 rounded-xl bg-white border border-[#E2EAE3] text-[#112219] text-xs font-semibold hover:border-[#15803D] transition-colors inline-flex items-center justify-center gap-2"
              >
                <Link2 size={14} className="text-[#15803D]" />
                <span>{calendarConnected ? "Perbarui Izin Google Calendar" : "Hubungkan Google Calendar"}</span>
              </button>

              {calendarSynced && (
                <p className="text-xs font-medium text-[#15803D] flex items-center gap-1.5 text-center">
                  <CheckCircle2 size={14} className="shrink-0" />
                  <span>
                    Pengingat pukul {formattedDinnerTime} WIB disimpan ke profil Anda.
                  </span>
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
                Izin menulis Google Calendar (`calendar.events`) diminta terpisah saat koneksi OAuth kalender diaktifkan, sementara pengingat WhatsApp &amp; Telegram mengikuti jam makan malam yang Anda simpan.
              </p>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
