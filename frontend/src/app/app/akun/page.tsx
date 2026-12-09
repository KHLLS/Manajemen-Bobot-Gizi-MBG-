"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { CheckCircle2, LogOut, Mail, ShieldCheck, SlidersHorizontal, User } from "lucide-react";
import { AppShellSidebar } from "@/components/AppShellSidebar";
import {
  calculateNutritionTargets,
  DEFAULT_PROFILE,
  UserNutritionProfile,
} from "@/lib/nutrition";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import {
  fetchRemoteUserProfile,
  saveRemoteUserProfile,
} from "@/lib/supabase/data";

export default function AppAkunPage() {
  const [profile, setProfile] = useState<UserNutritionProfile>(DEFAULT_PROFILE);
  const [email, setEmail] = useState<string>("Mode Prototipe Lokal");
  const [provider, setProvider] = useState<string>("Google OAuth");
  const [userId, setUserId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveMsg, setSaveMsg] = useState<string | null>(null);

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

    const supabase = createSupabaseBrowserClient();
    if (supabase) {
      supabase.auth
        .getUser()
        .then(({ data: { user } }) => {
          if (!active || !user) return;
          setUserId(user.id);
          if (user.email) setEmail(user.email);
          const rawProvider = String(user.app_metadata?.provider ?? "google");
          setProvider(rawProvider === "google" ? "Google OAuth" : "Email Magic Link");
        })
        .catch(() => {});
    }

    fetchRemoteUserProfile()
      .then(({ profile: remote }) => {
        if (active && remote) setProfile(remote);
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, []);

  const targets = useMemo(() => calculateNutritionTargets(profile), [profile]);

  const handleSaveNickname = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSaveMsg(null);
    try {
      window.localStorage.setItem("mbg_profile", JSON.stringify(profile));
    } catch {
      /* abaikan error storage */
    }
    const ok = await saveRemoteUserProfile(profile, targets).catch(() => false);
    setSaving(false);
    setSaveMsg(
      ok
        ? "Perubahan nama panggilan berhasil disimpan ke Supabase."
        : "Perubahan nama panggilan tersimpan di browser lokal."
    );
  };

  return (
    <div className="min-h-screen text-[#112219] flex flex-col lg:flex-row">
      <AppShellSidebar
        variant="app"
        activeId="account"
        userSummary={`${profile.name || "Pengguna"} · Target ${targets.targetCalories.toLocaleString("id-ID")} kkal`}
      />

      <main className="flex-1 min-w-0 p-4 sm:p-8 max-w-5xl mx-auto w-full space-y-7">
        <header>
          <p className="text-xs font-semibold uppercase tracking-widest text-[#15803D]">
            Preferensi &amp; Keamanan Sesi
          </p>
          <h1 className="font-editorial text-3xl sm:text-4xl font-normal text-[#112219] mt-0.5">
            Pengaturan Akun
          </h1>
          <p className="text-sm text-[#47554B] mt-1">
            Kelola identitas tampilan, lihat status koneksi autentikasi Supabase, atau keluar dari sesi aktif Anda.
          </p>
        </header>

        <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left 7 Cols: Identity & Nickname */}
          <div className="lg:col-span-7 glass-card glass-hover rounded-[24px] p-6 space-y-5">
            <div className="flex items-center gap-3 pb-3 border-b border-[#E2EAE3]">
              <span className="w-10 h-10 rounded-full bg-[#EBF2EC] text-[#15803D] flex items-center justify-center shrink-0">
                <User size={18} />
              </span>
              <div>
                <h2 className="font-editorial text-2xl text-[#112219]">
                  Identitas Akun MBG
                </h2>
                <p className="text-xs text-[#5C6B60]">
                  Tersambung dengan profil antropometri &amp; target gizi Anda.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="p-3.5 rounded-2xl glass-well space-y-1">
                <p className="text-[#5C6B60] flex items-center gap-1.5">
                  <Mail size={13} className="text-[#15803D]" />
                  <span>Email Terdaftar</span>
                </p>
                <p className="font-semibold text-[#112219] truncate">{email}</p>
              </div>
              <div className="p-3.5 rounded-2xl glass-well space-y-1">
                <p className="text-[#5C6B60] flex items-center gap-1.5">
                  <ShieldCheck size={13} className="text-[#15803D]" />
                  <span>Metode Masuk</span>
                </p>
                <p className="font-semibold text-[#112219]">
                  {userId ? provider : "Belum masuk Supabase"}
                </p>
              </div>
            </div>

            <form onSubmit={handleSaveNickname} className="space-y-3">
              <div>
                <label
                  htmlFor="account-nickname"
                  className="block text-xs font-semibold text-[#112219] mb-1.5"
                >
                  Nama Panggilan
                </label>
                <input
                  id="account-nickname"
                  type="text"
                  value={profile.name ?? ""}
                  onChange={(e) =>
                    setProfile((prev) => ({ ...prev, name: e.target.value }))
                  }
                  placeholder="Nama panggilan Anda"
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-[#E2EAE3] bg-[#FAFCFA] text-sm"
                />
              </div>

              <button
                type="submit"
                disabled={saving}
                className="min-h-[44px] px-5 rounded-full bg-[#15803D] hover:bg-[#166534] text-white text-xs sm:text-sm font-medium transition-colors disabled:opacity-60"
              >
                {saving ? "Menyimpan..." : "Simpan Nama Panggilan"}
              </button>

              {saveMsg && (
                <p className="text-xs font-medium text-[#15803D] flex items-center gap-1.5">
                  <CheckCircle2 size={14} className="shrink-0" />
                  <span>{saveMsg}</span>
                </p>
              )}
            </form>
          </div>

          {/* Right 5 Cols: Shortcuts & Sign Out */}
          <div className="lg:col-span-5 space-y-6">
            <div className="glass-card glass-hover rounded-[24px] p-6 space-y-4">
              <div className="flex items-center gap-2 text-[#15803D]">
                <SlidersHorizontal size={17} />
                <h2 className="font-editorial text-xl text-[#112219]">
                  Pengaturan Gizi &amp; Kanal
                </h2>
              </div>
              <div className="flex flex-col gap-2 text-xs font-medium">
                <Link
                  href="/onboarding"
                  className="min-h-[42px] px-4 rounded-xl glass-well hover:bg-[#EBF2EC] flex items-center justify-between text-[#112219] transition-colors"
                >
                  <span>Ubah Target Kalori &amp; Pantangan</span>
                  <span className="text-[#15803D]">Buka</span>
                </Link>
                <Link
                  href="/app/jadwal"
                  className="min-h-[42px] px-4 rounded-xl glass-well hover:bg-[#EBF2EC] flex items-center justify-between text-[#112219] transition-colors"
                >
                  <span>Atur Jadwal Makan &amp; Calendar</span>
                  <span className="text-[#15803D]">Buka</span>
                </Link>
                <Link
                  href="/app/asisten"
                  className="min-h-[42px] px-4 rounded-xl glass-well hover:bg-[#EBF2EC] flex items-center justify-between text-[#112219] transition-colors"
                >
                  <span>Tautan OTP WhatsApp &amp; Telegram</span>
                  <span className="text-[#15803D]">Buka</span>
                </Link>
              </div>
            </div>

            <div className="glass-card glass-hover rounded-[24px] p-6 space-y-3">
              <h2 className="font-editorial text-xl text-[#112219]">
                Sesi Autentikasi
              </h2>
              <p className="text-xs text-[#47554B] leading-relaxed">
                Keluar akan mengakhiri sesi Google/Email Anda di perangkat ini dan mengarahkan kembali ke halaman masuk.
              </p>
              <form action="/auth/signout" method="post">
                <button
                  type="submit"
                  className="w-full min-h-[44px] px-5 rounded-full border border-[#FECACA] bg-[#FEF2F2] hover:bg-[#FEE2E2] text-[#991B1B] text-sm font-medium inline-flex items-center justify-center gap-2 transition-colors"
                >
                  <LogOut size={16} aria-hidden="true" />
                  <span>Keluar dari Akun</span>
                </button>
              </form>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
