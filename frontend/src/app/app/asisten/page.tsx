"use client";

import { useEffect, useMemo, useState } from "react";
import { CheckCircle2, Leaf, MessageCircle, Send } from "lucide-react";
import { AppShellSidebar } from "@/components/AppShellSidebar";
import {
  calculateNutritionTargets,
  DEFAULT_PROFILE,
  INITIAL_MEAL_LOGS,
  UserNutritionProfile,
} from "@/lib/nutrition";

type AssistantMsg = {
  id: string;
  role: "assistant" | "user";
  text: string;
  channel?: string;
};

export default function AppAsistenPage() {
  const [profile, setProfile] = useState<UserNutritionProfile>(DEFAULT_PROFILE);
  const [chatInput, setChatInput] = useState("");
  const [messages, setMessages] = useState<AssistantMsg[]>([
    {
      id: "m1",
      role: "assistant",
      text: "Halo, total asupan contoh hari ini 1.074 kkal. Anda masih memiliki sisa ruang sekitar 776 kkal dan 60 g protein untuk makan malam.",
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
    return INITIAL_MEAL_LOGS.reduce(
      (acc, item) => ({
        kcal: acc.kcal + item.kcal,
        proteinG: acc.proteinG + item.proteinG,
      }),
      { kcal: 0, proteinG: 0 }
    );
  }, []);

  const remainingKcal = Math.max(0, targets.targetCalories - consumed.kcal);
  const remainingProtein = Math.max(0, targets.proteinG - consumed.proteinG);

  const handleSendAssistant = (promptText: string) => {
    const q = promptText.trim();
    if (!q) return;

    const userMsg: AssistantMsg = {
      id: `u-${Date.now()}`,
      role: "user",
      text: q,
    };

    const allergyNote =
      profile.allergies.length > 0
        ? ` (menghindari pantangan: ${profile.allergies.join(", ")})`
        : "";

    let reply = `Berdasarkan sisa anggaran ${remainingKcal} kkal dan ${remainingProtein} g protein${allergyNote}, pilih Dada Ayam Panggang (165 kkal/100g) + Tumis Kangkung + Nasi Merah porsi 100g dari data TKPI.`;
    if (q.toLowerCase().includes("whatsapp") || q.toLowerCase().includes("wa")) {
      reply = `Ringkasan log gizi dan pengingat makan malam siap diteruskan ke antrean webhook OpenWA pukul ${profile.preferredMealTime ?? "19:00"} WIB.`;
    } else if (q.toLowerCase().includes("nasi")) {
      reply = "Pengganti nasi sesuai TKPI: Ubi Jalar Rebus (86 kkal/100g) atau Nasi Merah (110 kkal/100g) untuk indeks glikemik lebih stabil.";
    } else if (q.toLowerCase().includes("telegram")) {
      reply = "Tautan bot Telegram memakai kode OTP 6 digit di profil Anda untuk mencatat foto dan teks makanan langsung ke tabel food_logs.";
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

  return (
    <div className="min-h-screen text-[#112219] flex flex-col lg:flex-row">
      <AppShellSidebar
        variant="app"
        activeId="wa"
        userSummary={`${profile.name || "Pengguna"} · Target ${targets.targetCalories.toLocaleString("id-ID")} kkal`}
      />

      <main className="flex-1 min-w-0 p-4 sm:p-8 max-w-6xl mx-auto w-full space-y-7">
        <header>
          <p className="text-xs font-semibold uppercase tracking-widest text-[#15803D]">
            Asisten Gizi &amp; Kanal Chat
          </p>
          <h1 className="font-editorial text-3xl sm:text-4xl font-normal text-[#112219] mt-0.5">
            Asisten MBG (OpenWA &amp; Telegram)
          </h1>
          <p className="text-sm text-[#47554B] mt-1">
            Konsultasikan sisa anggaran kalori, dekomposisi menu TKPI, dan pantangan Anda sebelum makan berikutnya.
          </p>
        </header>

        <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left 8 Cols: Main Chat Workspace */}
          <div className="lg:col-span-8 glass-card glass-hover rounded-[24px] p-6 space-y-4">
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#E2EAE3]">
              <div className="flex items-center gap-2.5">
                <span className="w-9 h-9 rounded-full bg-[#EBF2EC] text-[#15803D] flex items-center justify-center">
                  <Leaf size={17} />
                </span>
                <div>
                  <h2 className="font-editorial text-xl text-[#112219] leading-none">
                    Asisten Gizi Pribadi
                  </h2>
                  <p className="text-[11px] text-[#5C6B60] mt-1">
                    Router jev-1.14 · Basis Data TKPI Kemenkes
                  </p>
                </div>
              </div>
              <span className="px-2.5 py-1 rounded-full bg-[#EBF2EC] text-[#15803D] text-[11px] font-semibold">
                Prototipe UI
              </span>
            </div>

            <div className="space-y-3 min-h-[280px] max-h-[420px] overflow-y-auto pr-1">
              {messages.map((m) => (
                <div
                  key={m.id}
                  className={`p-3.5 rounded-2xl text-xs sm:text-sm leading-relaxed ${
                    m.role === "assistant"
                      ? "bg-[#F3F7F4] text-[#112219] border border-[#E2EAE3] mr-6"
                      : "bg-[#112219] text-white ml-10"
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

            <div className="flex flex-wrap gap-2 pt-2">
              {[
                "Menu malam tinggi protein",
                "Pengganti nasi TKPI",
                "Kirim ringkasan ke WhatsApp",
                "Cara tautkan bot Telegram",
              ].map((chip) => (
                <button
                  key={chip}
                  type="button"
                  onClick={() => handleSendAssistant(chip)}
                  className="min-h-[36px] px-3.5 rounded-full bg-[#FAFCFA] border border-[#E2EAE3] text-xs font-medium text-[#47554B] hover:border-[#15803D] hover:text-[#112219]"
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
                placeholder="Tanya rekomendasi menu TKPI atau status log harian..."
                aria-label="Kirim pesan ke asisten MBG"
                className="flex-1 min-h-[46px] px-4 rounded-xl border border-[#E2EAE3] bg-[#FAFCFA] text-sm"
              />
              <button
                type="submit"
                aria-label="Kirim pertanyaan"
                className="min-h-[46px] px-5 rounded-xl bg-[#15803D] text-white flex items-center justify-center hover:bg-[#166534]"
              >
                <Send size={16} />
              </button>
            </form>
          </div>

          {/* Right 4 Cols: Nutrition Context & Channel Status */}
          <div className="lg:col-span-4 space-y-6">
            <div className="glass-card glass-hover rounded-[24px] p-6 space-y-4">
              <h2 className="font-editorial text-xl text-[#112219]">
                Konteks Gizi Aktif
              </h2>
              <div className="space-y-2.5 text-xs text-[#47554B] tabular-nums">
                <div className="flex justify-between p-3 rounded-xl glass-well">
                  <span>Target Kalori</span>
                  <strong className="text-[#112219]">
                    {targets.targetCalories.toLocaleString("id-ID")} kkal
                  </strong>
                </div>
                <div className="flex justify-between p-3 rounded-xl glass-well">
                  <span>Sisa Ruang Hari Ini</span>
                  <strong className="text-[#15803D]">{remainingKcal} kkal</strong>
                </div>
                <div className="flex justify-between p-3 rounded-xl glass-well">
                  <span>Sisa Protein</span>
                  <strong className="text-[#112219]">{remainingProtein} g</strong>
                </div>
              </div>
              <p className="text-[11px] text-[#5C6B60] leading-relaxed">
                {profile.allergies.length > 0
                  ? `Pantangan tersimpan: ${profile.allergies.join(", ")}.`
                  : "Belum ada pantangan makanan yang disetel."}
              </p>
            </div>

            <div className="glass-card glass-hover rounded-[24px] p-6 space-y-3">
              <div className="flex items-center gap-2 text-[#15803D]">
                <MessageCircle size={17} />
                <h2 className="font-editorial text-lg text-[#112219]">
                  Tautan WA &amp; Telegram
                </h2>
              </div>
              <div className="space-y-2 text-xs text-[#47554B]">
                <p className="flex items-center gap-1.5 text-[#15803D] font-semibold">
                  <CheckCircle2 size={14} />
                  <span>Siap Account Linking OTP 6 digit</span>
                </p>
                <p className="leading-relaxed">
                  Setelah backend FastAPI &amp; OpenWA terhubung, kirim kode OTP ke bot WhatsApp atau Telegram untuk mencatat makan langsung dari chat.
                </p>
              </div>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
