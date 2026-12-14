"use client";

import { useEffect, useMemo, useState } from "react";
import { BookmarkCheck, Check, CheckCircle2, Copy, ExternalLink, Leaf, MessageCircle, Send } from "lucide-react";
import { AppShellSidebar } from "@/components/AppShellSidebar";
import {
  calculateNutritionTargets,
  DEFAULT_PROFILE,
  getEntryMicros,
  INITIAL_MEAL_LOGS,
  UserNutritionProfile,
} from "@/lib/nutrition";
import {
  fetchRemoteTodayFoodLogs,
  fetchRemoteUserMemories,
  fetchRemoteUserProfile,
  generateChannelLinkOtp,
  getSupabaseAccessToken,
  UserMemoryItem,
} from "@/lib/supabase/data";

const API_BASE_URL = (process.env.NEXT_PUBLIC_API_URL ?? "http://127.0.0.1:8000").replace(/\/$/, "");
const TELEGRAM_BOT_USERNAME = "Manajemen_Bobot_Gizi_bot";
const WHATSAPP_BOT_NUMBER = (process.env.NEXT_PUBLIC_WHATSAPP_BOT_NUMBER ?? "").replace(/\D/g, "");

type AssistantMsg = {
  id: string;
  role: "assistant" | "user";
  text: string;
  memorySavedNote?: string;
};

export default function AppAsistenPage() {
  const [profile, setProfile] = useState<UserNutritionProfile>(DEFAULT_PROFILE);
  const [userId, setUserId] = useState<string | null>(null);
  const [memories, setMemories] = useState<UserMemoryItem[]>([]);
  const [chatInput, setChatInput] = useState("");
  const [sending, setSending] = useState(false);
  const [todayLogs, setTodayLogs] = useState(INITIAL_MEAL_LOGS);
  const [otpInfo, setOtpInfo] = useState<{ channel: "openwa" | "telegram"; code: string; persisted: boolean } | null>(null);
  const [copiedOtp, setCopiedOtp] = useState(false);
  const [messages, setMessages] = useState<AssistantMsg[]>([
    {
      id: "m1",
      role: "assistant",
      text: "Halo! Ceritakan menu yang ingin Anda makan, selera Anda, atau tanyakan rekomendasi sesuai sisa kebutuhan gizi hari ini.",
    },
  ]);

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
      .then(({ userId: uid, profile: remote }) => {
        if (!active) return;
        if (uid) setUserId(uid);
        if (remote) setProfile(remote);
      })
      .catch(() => {});

    fetchRemoteTodayFoodLogs()
      .then(({ userId: uid, logs }) => {
        if (active && uid && logs !== null) setTodayLogs(logs);
      })
      .catch(() => {});

    fetchRemoteUserMemories(12)
      .then((rows) => {
        if (active && rows.length > 0) setMemories(rows);
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, []);

  const targets = useMemo(() => calculateNutritionTargets(profile), [profile]);

  const consumed = useMemo(() => {
    return todayLogs.reduce(
      (acc, item) => {
        const micro = getEntryMicros(item);
        return {
          kcal: acc.kcal + item.kcal,
          proteinG: acc.proteinG + item.proteinG,
          sugarG: Number((acc.sugarG + micro.sugarG).toFixed(1)),
          sodiumMg: acc.sodiumMg + micro.sodiumMg,
          fiberG: Number((acc.fiberG + micro.fiberG).toFixed(1)),
        };
      },
      { kcal: 0, proteinG: 0, sugarG: 0, sodiumMg: 0, fiberG: 0 }
    );
  }, [todayLogs]);

  const remainingKcal = Math.max(0, targets.targetCalories - consumed.kcal);
  const remainingProtein = Math.max(0, targets.proteinG - consumed.proteinG);

  const handleGenerateOtp = async (channel: "openwa" | "telegram") => {
    const res = await generateChannelLinkOtp(channel);
    setOtpInfo({ channel, code: res.code, persisted: res.persisted });
  };

  const handleSendAssistant = async (promptText: string) => {
    const q = promptText.trim();
    if (!q || sending) return;

    const userMsg: AssistantMsg = {
      id: `u-${Date.now()}`,
      role: "user",
      text: q,
    };

    const historyPayload = messages
      .filter((m) => m.text.trim().length > 0)
      .slice(-10)
      .map((m) => ({ role: m.role, content: m.text }));

    const streamBotId = `a-${Date.now() + 1}`;
    setMessages((prev) => [...prev, userMsg, { id: streamBotId, role: "assistant", text: "" }]);
    setChatInput("");
    setSending(true);

    const refreshCapturedMemories = async (captured: Array<{ memory_type?: string; content?: string }>) => {
      if (captured.length === 0) return;
      const refreshed = await fetchRemoteUserMemories(12).catch(() => []);
      if (refreshed.length > 0) {
        setMemories(refreshed);
        return;
      }
      setMemories((prev) => [
        ...captured.map((m, idx) => ({
          id: `local-${Date.now()}-${idx}`,
          memoryType: (
            m.memory_type === "habit" || m.memory_type === "dislike"
              ? m.memory_type
              : "preference"
          ) as UserMemoryItem["memoryType"],
          content: String(m.content || ""),
          createdAt: new Date().toISOString(),
        })),
        ...prev,
      ]);
    };

    const refreshLoggedFoods = async (
      logged: Array<{
        food_name?: string;
        grams?: number;
        calories_kcal?: number;
        protein_g?: number;
        carbs_g?: number;
        fat_g?: number;
      }>
    ) => {
      if (logged.length === 0) return;
      const { userId: uid, logs } = await fetchRemoteTodayFoodLogs().catch(() => ({
        userId: null,
        logs: null,
      }));
      if (uid && logs && logs.length > 0) {
        setTodayLogs(logs);
        return;
      }
      setTodayLogs((prev) => [
        ...logged.map((item, idx) => ({
          id: `chat-log-${Date.now()}-${idx}`,
          period: "Makan Malam" as const,
          time: new Date().toTimeString().slice(0, 5),
          name: String(item.food_name || "Menu Harian"),
          portion: `${Math.round(Number(item.grams || 100))} g`,
          source: "MANUAL" as const,
          kcal: Math.round(Number(item.calories_kcal || 0)),
          proteinG: Math.round(Number(item.protein_g || 0)),
          carbsG: Math.round(Number(item.carbs_g || 0)),
          fatG: Math.round(Number(item.fat_g || 0)),
        })),
        ...prev,
      ]);
    };

    try {
      const token = await getSupabaseAccessToken().catch(() => null);
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (token) headers.Authorization = `Bearer ${token}`;

      const bodyPayload = JSON.stringify({
        question: q,
        history: historyPayload,
        user_context: {
          user_id: userId,
          name: profile.name || "Anda",
          target_kcal: targets.targetCalories,
          remaining_kcal: remainingKcal,
          remaining_protein_g: remainingProtein,
          consumed_sugar_g: consumed.sugarG,
          consumed_sodium_mg: consumed.sodiumMg,
          consumed_fiber_g: consumed.fiberG,
          today_foods: todayLogs.slice(0, 15).map((item) => {
            const m = getEntryMicros(item);
            return {
              meal_type: item.period,
              food_name: item.name,
              portion_gram: item.grams ?? 100,
              calories_kcal: item.kcal,
              protein_g: item.proteinG,
              carbs_g: item.carbsG,
              fat_g: item.fatG,
              sugar_g: m.sugarG,
              sodium_mg: m.sodiumMg,
              fiber_g: m.fiberG,
            };
          }),
          allergies: profile.allergies,
          preferred_meal_time: profile.preferredMealTime || "19:00",
          gender: profile.gender,
          age: profile.age,
          weight_kg: profile.weightKg,
          height_cm: profile.heightCm,
          activity_factor: profile.activityFactor,
          goal: profile.goal,
          memories: memories.map((m) => ({
            memory_type: m.memoryType,
            content: m.content,
          })),
        },
      });

      const res = await fetch(`${API_BASE_URL}/ask/stream`, {
        method: "POST",
        headers,
        body: bodyPayload,
      });

      if (res.ok && res.body) {
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";
        let streamedText = "";
        let captured: Array<{ memory_type?: string; content?: string }> = [];

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const frames = buffer.split("\n\n");
          buffer = frames.pop() ?? "";

          for (const frame of frames) {
            const eventLine = frame.split("\n").find((l) => l.startsWith("event: "));
            const dataLine = frame.split("\n").find((l) => l.startsWith("data: "));
            if (!eventLine || !dataLine) continue;
            const eventName = eventLine.slice(7).trim();
            let parsed: Record<string, unknown>;
            try {
              parsed = JSON.parse(dataLine.slice(6));
            } catch {
              continue;
            }
            if (eventName === "token" && parsed.chunk) {
              streamedText += String(parsed.chunk);
              setMessages((prev) =>
                prev.map((m) => (m.id === streamBotId ? { ...m, text: streamedText } : m))
              );
            } else if (eventName === "done") {
              streamedText = String(parsed.answer || streamedText || "Permintaan diproses.");
              captured = Array.isArray(parsed.new_memories) ? parsed.new_memories : [];
              const logged = Array.isArray(parsed.logged_foods) ? parsed.logged_foods : [];
              await Promise.all([refreshCapturedMemories(captured), refreshLoggedFoods(logged)]);
              const notes: string[] = [];
              if (captured.length > 0) notes.push("Tersimpan ke memori personal Anda");
              if (logged.length > 0) notes.push("Tercatat ke Log Makan Hari Ini");
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === streamBotId
                    ? {
                        ...m,
                        text: streamedText,
                        memorySavedNote: notes.length > 0 ? notes.join(" | ") : undefined,
                      }
                    : m
                )
              );
            }
          }
        }
        return;
      }

      const fallbackRes = await fetch(`${API_BASE_URL}/ask`, {
        method: "POST",
        headers,
        body: bodyPayload,
      });
      if (!fallbackRes.ok) throw new Error(`HTTP ${fallbackRes.status}`);

      const data = await fallbackRes.json();
      const captured = Array.isArray(data.new_memories) ? data.new_memories : [];
      const logged = Array.isArray(data.logged_foods) ? data.logged_foods : [];
      await Promise.all([refreshCapturedMemories(captured), refreshLoggedFoods(logged)]);
      const notes: string[] = [];
      if (captured.length > 0) notes.push("Tersimpan ke memori personal Anda");
      if (logged.length > 0) notes.push("Tercatat ke Log Makan Hari Ini");

      setMessages((prev) =>
        prev.map((m) =>
          m.id === streamBotId
            ? {
                ...m,
                text: String(data.answer || "Permintaan diproses."),
                memorySavedNote: notes.length > 0 ? notes.join(" | ") : undefined,
              }
            : m
        )
      );
    } catch {
      const allergyNote =
        profile.allergies.length > 0
          ? ` (menghindari pantangan: ${profile.allergies.join(", ")})`
          : "";

      let fallbackReply = `Saat ini koneksi asisten sedang sibuk. Sebagai gambaran cepat untuk sisa ${remainingKcal} kkal dan ${remainingProtein} g protein${allergyNote}, Anda bisa memilih dada ayam panggang, tumis kangkung, dan nasi merah 100 gram.`;
      if (q.toLowerCase().includes("whatsapp") || q.toLowerCase().includes("wa")) {
        fallbackReply = `Pengingat makan malam pukul ${profile.preferredMealTime ?? "19:00"} WIB dan ringkasan harian Anda siap dikirim lewat WhatsApp setelah layanan terhubung kembali.`;
      }

      setMessages((prev) =>
        prev.map((m) => (m.id === streamBotId ? { ...m, text: fallbackReply } : m))
      );
    } finally {
      setSending(false);
    }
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
            Asisten MBG
          </h1>
          <p className="text-sm text-[#47554B] mt-1">
            Pendamping gizi pribadi yang terus mengenal selera, kebiasaan, dan target kalori harian Anda.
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
                    Belajar otomatis dari selera dan riwayat makan Anda
                  </p>
                </div>
              </div>
              <span className="px-2.5 py-1 rounded-full bg-[#EBF2EC] text-[#15803D] text-[11px] font-semibold">
                Aktif · Memori Personal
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
                  <p className="whitespace-pre-line">{m.text}</p>
                  {m.memorySavedNote && (
                    <p className="mt-2 text-[11px] font-medium text-[#15803D] flex items-center gap-1">
                      <BookmarkCheck size={12} aria-hidden="true" />
                      <span>{m.memorySavedNote}</span>
                    </p>
                  )}
                </div>
              ))}
            </div>

            <div className="flex flex-wrap gap-2 pt-2">
              {[
                "Menu malam tinggi protein",
                "Alternatif pengganti nasi",
                "Saya suka ikan bakar, kurang suka pedas",
                "Kirim ringkasan ke WhatsApp",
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
                placeholder="Ceritakan selera, kebiasaan makan, atau tanya rekomendasi menu..."
                aria-label="Kirim pesan ke asisten MBG"
                className="flex-1 min-h-[46px] px-4 rounded-xl border border-[#E2EAE3] bg-[#FAFCFA] text-sm"
              />
              <button
                type="submit"
                disabled={sending}
                aria-label="Kirim pertanyaan"
                className="min-h-[46px] px-5 rounded-xl bg-[#15803D] text-white flex items-center justify-center hover:bg-[#166534] disabled:opacity-60"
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
                  Tautan WhatsApp &amp; Telegram
                </h2>
              </div>
              <div className="space-y-3 text-xs text-[#47554B]">
                <p className="text-[11px] leading-relaxed text-[#5C6B60]">
                  Hubungkan akun MBG ke chat bot agar Anda bisa catat makan, cek sisa kalori,
                  dan terima pengingat jadwal langsung dari WhatsApp atau Telegram.
                </p>
                <p className="flex items-center gap-1.5 text-[#15803D] font-semibold">
                  <CheckCircle2 size={14} />
                  <span>Langkah 1: Buat Kode Tautan OTP 6 digit</span>
                </p>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setCopiedOtp(false);
                      void handleGenerateOtp("openwa");
                    }}
                    className="min-h-[38px] px-3.5 rounded-xl bg-[#15803D] text-white font-semibold hover:bg-[#166534] transition-colors"
                  >
                    Buat OTP WhatsApp
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setCopiedOtp(false);
                      void handleGenerateOtp("telegram");
                    }}
                    className="min-h-[38px] px-3.5 rounded-xl border border-[#E2EAE3] bg-[#FAFCFA] text-[#112219] font-semibold hover:border-[#15803D] transition-colors"
                  >
                    Buat OTP Telegram
                  </button>
                </div>
                {otpInfo && (
                  <div className="p-3.5 rounded-xl glass-well space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <p className="text-[11px] text-[#5C6B60]">
                          Kode {otpInfo.channel === "openwa" ? "WhatsApp" : "Telegram"} (berlaku 5 menit):
                        </p>
                        <p className="font-mono text-[#15803D] text-base font-bold tracking-widest mt-0.5">
                          {otpInfo.code}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            if (typeof navigator !== "undefined" && navigator.clipboard) {
                              await navigator.clipboard.writeText(otpInfo.code);
                              setCopiedOtp(true);
                              setTimeout(() => setCopiedOtp(false), 2000);
                            }
                          } catch {
                            /* abaikan bila browser memblokir clipboard */
                          }
                        }}
                        className="inline-flex items-center gap-1 min-h-[34px] px-2.5 rounded-lg border border-[#D4E2D7] bg-white text-[11px] font-semibold text-[#112219] hover:border-[#15803D] transition-colors shrink-0"
                      >
                        {copiedOtp ? <Check size={13} className="text-[#15803D]" /> : <Copy size={13} />}
                        <span>{copiedOtp ? "Tersalin" : "Salin"}</span>
                      </button>
                    </div>

                    <div className="space-y-1.5 pt-2 border-t border-[#E2EAE3] text-[11px] text-[#47554B]">
                      <p className="font-semibold text-[#112219]">
                        Langkah 2: Kirim kode ini ke chat bot (bukan di halaman web)
                      </p>
                      {otpInfo.channel === "telegram" ? (
                        <>
                          <ol className="list-decimal pl-4 space-y-1">
                            <li>
                              Klik tombol <strong>Buka Bot Telegram</strong> di bawah untuk membuka{" "}
                              <span className="font-mono text-[#15803D]">@{TELEGRAM_BOT_USERNAME}</span>.
                            </li>
                            <li>
                              Tekan <strong>Start</strong> di Telegram, atau kirim angka{" "}
                              <span className="font-mono font-semibold">{otpInfo.code}</span> langsung ke chat bot.
                            </li>
                            <li>Tunggu balasan konfirmasi akun berhasil ditautkan.</li>
                          </ol>
                          <a
                            href={`https://t.me/${TELEGRAM_BOT_USERNAME}?start=${otpInfo.code}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="mt-2 w-full inline-flex items-center justify-center gap-1.5 min-h-[36px] px-3 rounded-xl bg-[#15803D] text-white text-xs font-semibold hover:bg-[#166534] transition-colors"
                          >
                            <span>Buka Bot Telegram (@{TELEGRAM_BOT_USERNAME})</span>
                            <ExternalLink size={13} />
                          </a>
                        </>
                      ) : (
                        <>
                          <ol className="list-decimal pl-4 space-y-1">
                            <li>Buka ruang chat WhatsApp bot <strong>Asisten MBG</strong>.</li>
                            <li>
                              Kirim pesan berisi 6 digit{" "}
                              <span className="font-mono font-semibold">{otpInfo.code}</span> ke chat bot tersebut.
                            </li>
                            <li>Bot akan membalas konfirmasi bahwa akun Anda sudah tertaut.</li>
                          </ol>
                          {WHATSAPP_BOT_NUMBER && (
                            <a
                              href={`https://wa.me/${WHATSAPP_BOT_NUMBER}?text=${otpInfo.code}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="mt-2 w-full inline-flex items-center justify-center gap-1.5 min-h-[36px] px-3 rounded-xl bg-[#15803D] text-white text-xs font-semibold hover:bg-[#166534] transition-colors"
                            >
                              <span>Buka Chat WhatsApp Bot</span>
                              <ExternalLink size={13} />
                            </a>
                          )}
                        </>
                      )}
                    </div>

                    {/* Visual mini-preview cara mengirim kode di chat bot */}
                    <div className="rounded-xl border border-[#DCE8DF] bg-[#F4F9F5] p-2.5 space-y-1.5">
                      <p className="text-[10px] font-semibold uppercase tracking-wider text-[#5C6B60]">
                        Contoh Tampilan di Chat {otpInfo.channel === "openwa" ? "WhatsApp" : "Telegram"}
                      </p>
                      <div className="flex justify-end">
                        <span className="px-2.5 py-1 rounded-xl rounded-br-sm bg-[#15803D] text-white font-mono text-[11px]">
                          {otpInfo.code}
                        </span>
                      </div>
                      <div className="flex justify-start">
                        <span className="px-2.5 py-1 rounded-xl rounded-bl-sm bg-white border border-[#E2EAE3] text-[#112219] text-[11px]">
                          Akun MBG Anda berhasil ditautkan.
                        </span>
                      </div>
                    </div>

                    {!otpInfo.persisted && (
                      <p className="text-[11px] text-[#B45309]">
                        Mode lokal: masuk dulu dengan Google agar OTP tersimpan ke akun Anda.
                      </p>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
