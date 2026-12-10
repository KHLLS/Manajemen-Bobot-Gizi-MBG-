"use client";

import { Suspense, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ArrowRight, CalendarCheck, CheckCircle2, Info, Leaf, Mail } from "lucide-react";
import { PrismNav } from "@/components/PrismNav";
import { LabelInput } from "@/components/bencho/label-input/LabelInput";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { isSupabaseConfigured } from "@/lib/supabase/config";

const ALLOWED_NEXT_PREFIXES = ["/app", "/onboarding", "/admin"];

function sanitizeNextPath(rawNext: string | null): string {
  if (!rawNext) return "/app";
  if (/[\r\n\t\x00-\x1f\\]/.test(rawNext) || rawNext.startsWith("//")) {
    return "/app";
  }
  if (rawNext === "/") return "/";
  if (
    ALLOWED_NEXT_PREFIXES.some(
      (prefix) => rawNext === prefix || rawNext.startsWith(`${prefix}/`) || rawNext.startsWith(`${prefix}?`)
    )
  ) {
    return rawNext;
  }
  return "/app";
}

function GoogleGlyph() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
      />
      <path
        fill="#FBBC05"
        d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
      />
    </svg>
  );
}

function LoginFormContent() {
  const searchParams = useSearchParams();
  const safeNext = sanitizeNextPath(searchParams.get("next"));
  const callbackError = searchParams.get("error");
  const supabaseReady = isSupabaseConfigured();

  const [email, setEmail] = useState("");
  const [loadingGoogle, setLoadingGoogle] = useState(false);
  const [loadingEmail, setLoadingEmail] = useState(false);
  const [emailSent, setEmailSent] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(() => {
    if (!callbackError) return null;
    if (callbackError === "auth_callback_failed") {
      return "Proses masuk Google gagal diverifikasi. Silakan coba lagi.";
    }
    if (callbackError === "supabase_not_configured") {
      return "Variabel environment Supabase belum diisi di frontend.";
    }
    return "Sesi masuk tidak lengkap. Silakan masuk ulang.";
  });

  async function handleGoogleLogin() {
    setErrorMsg(null);
    const supabase = createSupabaseBrowserClient();
    if (!supabase) {
      setErrorMsg(
        "Supabase belum terkonfigurasi. Isi NEXT_PUBLIC_SUPABASE_URL dan NEXT_PUBLIC_SUPABASE_ANON_KEY terlebih dahulu."
      );
      return;
    }

    setLoadingGoogle(true);
    try {
      const redirectTo = `${window.location.origin}/auth/callback?next=${encodeURIComponent(safeNext)}`;
      const { error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo,
        },
      });
      if (error) {
        setErrorMsg(error.message);
        setLoadingGoogle(false);
      }
    } catch {
      setErrorMsg("Gagal memulai autentikasi Google.");
      setLoadingGoogle(false);
    }
  }

  async function handleEmailLogin() {
    setErrorMsg(null);
    setEmailSent(false);
    const trimmed = email.trim();
    if (!trimmed || !trimmed.includes("@")) {
      setErrorMsg("Masukkan alamat email yang valid terlebih dahulu.");
      return;
    }

    const supabase = createSupabaseBrowserClient();
    if (!supabase) {
      setErrorMsg(
        "Supabase belum terkonfigurasi. Isi NEXT_PUBLIC_SUPABASE_URL dan NEXT_PUBLIC_SUPABASE_ANON_KEY terlebih dahulu."
      );
      return;
    }

    setLoadingEmail(true);
    try {
      const emailRedirectTo = `${window.location.origin}/auth/callback?next=${encodeURIComponent(safeNext)}`;
      const { error } = await supabase.auth.signInWithOtp({
        email: trimmed,
        options: {
          emailRedirectTo,
        },
      });
      if (error) {
        setErrorMsg(error.message);
      } else {
        setEmailSent(true);
      }
    } catch {
      setErrorMsg("Gagal mengirim tautan masuk ke email Anda.");
    } finally {
      setLoadingEmail(false);
    }
  }

  return (
    <div className="w-full max-w-md mx-auto">
      <div className="glass-card rounded-3xl p-6 sm:p-8 shadow-[0_24px_60px_rgba(17,34,25,0.08)]">
        <div className="flex items-center gap-2.5 mb-4">
          <span className="w-9 h-9 rounded-full bg-[#15803D] text-white flex items-center justify-center shadow-[0_4px_12px_rgba(21,128,61,0.28)]">
            <Leaf size={18} strokeWidth={2.2} aria-hidden="true" />
          </span>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-[#15803D]">
              Akun Personal MBG
            </p>
            <h1 className="font-editorial text-2xl sm:text-3xl text-[#112219] leading-tight">
              Masuk ke Ruang Gizi Anda
            </h1>
          </div>
        </div>

        <p className="text-sm text-[#47554B] leading-relaxed mb-6">
          Simpan target kalori, riwayat makan TKPI, dan sinkronkan pengingat ke
          WhatsApp, Telegram, serta Google Calendar.
        </p>

        {!supabaseReady && (
          <div className="mb-5 rounded-2xl bg-[#FFFBEB]/90 border border-[#FDE68A] p-3.5 text-xs text-[#92400E] space-y-1.5">
            <div className="flex items-center gap-1.5 font-semibold text-[#B45309]">
              <Info size={14} aria-hidden="true" />
              <span>Mode Prototipe Lokal Aktif</span>
            </div>
            <p className="leading-relaxed">
              Isi <code className="font-mono">NEXT_PUBLIC_SUPABASE_URL</code> dan{" "}
              <code className="font-mono">NEXT_PUBLIC_SUPABASE_ANON_KEY</code> di{" "}
              <code className="font-mono">frontend/.env.local</code> serta aktifkan
              Google Provider di Supabase Auth untuk login produksi.
            </p>
          </div>
        )}

        {errorMsg && (
          <div
            role="alert"
            className="mb-4 rounded-2xl bg-[#FEF2F2] border border-[#FECACA] p-3 text-xs text-[#991B1B]"
          >
            {errorMsg}
          </div>
        )}

        {emailSent && (
          <div
            role="status"
            className="mb-4 rounded-2xl bg-[#ECFDF5] border border-[#A7F3D0] p-3 text-xs text-[#065F46] flex items-start gap-2"
          >
            <CheckCircle2 size={15} className="shrink-0 mt-0.5" aria-hidden="true" />
            <span>
              Tautan masuk dikirim ke <strong>{email.trim()}</strong>. Periksa
              kotak masuk email Anda untuk melanjutkan.
            </span>
          </div>
        )}

        <button
          type="button"
          onClick={handleGoogleLogin}
          disabled={loadingGoogle || loadingEmail}
          className="w-full min-h-[48px] px-5 py-3 rounded-full bg-white hover:bg-[#F7FAF7] text-[#112219] text-sm font-semibold border border-[#D4E2D7] shadow-[0_4px_14px_rgba(17,34,25,0.06)] transition-colors inline-flex items-center justify-center gap-2.5 disabled:opacity-60"
        >
          <GoogleGlyph />
          <span>{loadingGoogle ? "Menghubungkan ke Google..." : "Masuk dengan Google"}</span>
        </button>

        <div className="my-5 flex items-center gap-3 text-xs text-[#5C6B60]">
          <span className="h-px flex-1 bg-[#DCE6DE]" />
          <span>atau masuk dengan email</span>
          <span className="h-px flex-1 bg-[#DCE6DE]" />
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleEmailLogin();
          }}
          className="space-y-3"
        >
          <div className="flex justify-center">
            <LabelInput
              field="Email"
              label="Alamat email"
              value={email}
              onValueChange={setEmail}
              onEnter={handleEmailLogin}
              width={360}
            />
          </div>

          <button
            type="submit"
            disabled={loadingEmail || loadingGoogle}
            className="w-full min-h-[48px] px-5 py-3 rounded-full bg-[#15803D] hover:bg-[#166534] text-white text-sm font-medium shadow-[0_8px_20px_rgba(21,128,61,0.24)] transition-colors inline-flex items-center justify-center gap-2 disabled:opacity-60"
          >
            <Mail size={16} aria-hidden="true" />
            <span>
              {loadingEmail ? "Mengirim Tautan..." : "Kirim Tautan Masuk (Magic Link)"}
            </span>
          </button>
        </form>

        <div className="mt-5 pt-4 border-t border-[#E2EAE3] space-y-3">
          <div className="flex items-start gap-2 text-[11px] text-[#5C6B60] leading-relaxed">
            <CalendarCheck
              size={14}
              className="text-[#15803D] shrink-0 mt-0.5"
              aria-hidden="true"
            />
            <span>
              Login hanya memakai profil dasar Google. Izin Google Calendar diminta
              terpisah saat Anda mengaktifkan pengingat jadwal makan.
            </span>
          </div>

          <p className="text-[11px] text-[#5C6B60] leading-relaxed">
            Dengan masuk, Anda menyetujui{" "}
            <Link href="/terms" className="underline hover:text-[#15803D]">Syarat Layanan</Link>{" "}
            dan{" "}
            <Link href="/privacy" className="underline hover:text-[#15803D]">Kebijakan Privasi</Link>{" "}
            MBG.
          </p>

          {!supabaseReady && (
            <Link
              href="/onboarding"
              className="w-full min-h-[44px] px-4 py-2 rounded-full border border-[#D4E2D7] bg-[#F3F7F4]/80 hover:bg-[#EBF2EC] text-[#112219] text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors"
            >
              <span>Lanjut Mode Prototipe (Kalkulator Gizi)</span>
              <ArrowRight size={14} aria-hidden="true" />
            </Link>
          )}
        </div>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <div className="min-h-screen flex flex-col">
      <PrismNav activeHref="/login" />
      <main className="flex-1 flex items-center justify-center pt-24 pb-12 px-4 sm:px-6">
        <Suspense
          fallback={
            <div className="w-full max-w-md mx-auto glass-card rounded-3xl p-8 text-center text-sm text-[#47554B]">
              Memuat halaman masuk...
            </div>
          }
        >
          <LoginFormContent />
        </Suspense>
      </main>
    </div>
  );
}
