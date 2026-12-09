"use client";

import { useEffect, useMemo, useState } from "react";
import { BookmarkCheck, CheckCircle2, Leaf, MessageCircle, Send, Trash2 } from "lucide-react";
import { AppShellSidebar } from "@/components/AppShellSidebar";
import {
  calculateNutritionTargets,
  DEFAULT_PROFILE,
  INITIAL_MEAL_LOGS,
  UserNutritionProfile,
} from "@/lib/nutrition";
import {
  deleteRemoteUserMemory,
  fetchRemoteTodayFoodLogs,
  fetchRemoteUserMemories,
  fetchRemoteUserProfile,
  generateChannelLinkOtp,
  getSupabaseAccessToken,
  UserMemoryItem,
} from "@/lib/supabase/data";

const API_BASE_URL = (process.env.NEXT_PUBLIC_API_URL ?? "http://127.0.0.1:8000").replace(/\/$/, "");

type AssistantMsg = {
  id: string;
  role: "assistant" | "user";
  text: string;
  memorySavedNote?: string;
};

const MEMORY_LABELS: Record<UserMemoryItem["memoryType"], string> = {
  preference: "Kesukaan",
  habit: "Kebiasaan",
  dislike: "Dihindari",
};

export default function AppAsistenPage() {
  const [profile, setProfile] = useState<UserNutritionProfile>(DEFAULT_PROFILE);
  const [userId, setUserId] = useState<string | null>(null);
  const [memories, setMemories] = useState<UserMemoryItem[]>([]);
  const [chatInput, setChatInput] = useState("");
  const [sending, setSending] = useState(false);
  const [todayLogs, setTodayLogs] = useState(INITIAL_MEAL_LOGS);
  const [otpInfo, setOtpInfo] = useState<{ channel: "openwa" | "telegram"; code: string; persisted: boolean } | null>(null);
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
        if (active && uid && logs && logs.length > 0) setTodayLogs(logs);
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
      (acc, item) => ({
        kcal: acc.kcal + item.kcal,
        proteinG: acc.proteinG + item.proteinG,
      }),
      { kcal: 0, proteinG: 0 }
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
          allergies: profile.allergies,
          preferred_meal_time: profile.preferredMealTime || "19:00",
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
            const parsed = JSON.parse(dataLine.slice(6));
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

  const handleDeleteMemory = async (id: string) => {
    setMemories((prev) => prev.filter((m) => m.id !== id));
    await deleteRemoteUserMemory(id).catch(() => false);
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
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-editorial text-lg text-[#112219]">
                  Yang Saya Ingat Tentang Anda
                </h2>
                <span className="text-[11px] font-semibold text-[#15803D] tabular-nums">
                  {memories.length} catatan
                </span>
              </div>
              {memories.length === 0 ? (
                <p className="text-xs text-[#5C6B60] leading-relaxed">
                  Belum ada catatan selera. Ceritakan makanan kesukaan, kebiasaan makan, atau bahan yang tidak disukai di chat agar saya ingat seterusnya.
                </p>
              ) : (
                <ul className="space-y-2 max-h-48 overflow-y-auto pr-1">
                  {memories.map((mem) => (
                    <li
                      key={mem.id}
                      className="p-2.5 rounded-xl glass-well flex items-start justify-between gap-2 text-xs"
                    >
                      <div className="min-w-0">
                        <span className="inline-block px-1.5 py-0.5 rounded bg-[#EBF2EC] text-[#15803D] text-[10px] font-semibold mb-1">
                          {MEMORY_LABELS[mem.memoryType]}
                        </span>
                        <p className="text-[#112219] leading-snug">{mem.content}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleDeleteMemory(mem.id)}
                        aria-label={`Hapus catatan ${mem.content}`}
                        className="w-7 h-7 rounded-lg text-[#5C6B60] hover:text-[#B45309] flex items-center justify-center shrink-0"
                      >
                        <Trash2 size={13} />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="glass-card glass-hover rounded-[24px] p-6 space-y-3">
              <div className="flex items-center gap-2 text-[#15803D]">
                <MessageCircle size={17} />
                <h2 className="font-editorial text-lg text-[#112219]">
                  Tautan WA &amp; Telegram
                </h2>
              </div>
              <div className="space-y-3 text-xs text-[#47554B]">
                <p className="flex items-center gap-1.5 text-[#15803D] font-semibold">
                  <CheckCircle2 size={14} />
                  <span>Account Linking OTP 6 digit</span>
                </p>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => handleGenerateOtp("openwa")}
                    className="min-h-[38px] px-3.5 rounded-xl bg-[#15803D] text-white font-semibold hover:bg-[#166534] transition-colors"
                  >
                    Buat OTP OpenWA
                  </button>
                  <button
                    type="button"
                    onClick={() => handleGenerateOtp("telegram")}
                    className="min-h-[38px] px-3.5 rounded-xl border border-[#E2EAE3] bg-[#FAFCFA] text-[#112219] font-semibold hover:border-[#15803D] transition-colors"
                  >
                    Buat OTP Telegram
                  </button>
                </div>
                {otpInfo && (
                  <div className="p-3 rounded-xl glass-well space-y-1">
                    <p className="font-semibold text-[#112219]">
                      Kode {otpInfo.channel.toUpperCase()}:{" "}
                      <span className="font-mono text-[#15803D] text-sm tracking-widest">
                        {otpInfo.code}
                      </span>
                    </p>
                    <p className="text-[11px] text-[#5C6B60]">
                      {otpInfo.persisted
                        ? "Tersimpan di Supabase channel_links (berlaku 5 menit)."
                        : "Mode lokal: masuk dulu dengan Google agar OTP tersimpan di Supabase."}
                    </p>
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
