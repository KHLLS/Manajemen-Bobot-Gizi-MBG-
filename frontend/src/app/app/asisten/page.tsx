"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  BookmarkCheck,
  CalendarClock,
  Check,
  ChevronDown,
  Database,
  History,
  ImagePlus,
  Leaf,
  PanelRight,
  Plus,
  Search,
  Send,
  Trash2,
  Utensils,
  X,
} from "lucide-react";
import { AppShellSidebar } from "@/components/AppShellSidebar";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { MessageActions } from "@/components/ui/message-actions";
import { ThinkingLoader } from "@/components/ui/thinking-loader";
import { ToolCallCard, type ToolCallStatus } from "@/components/ui/tool-call-card";
import {
  calculateNutritionTargets,
  DEFAULT_PROFILE,
  formatShortIdDate,
  getEntryMicros,
  INITIAL_MEAL_LOGS,
  UserNutritionProfile,
} from "@/lib/nutrition";
import {
  fetchRemoteTodayFoodLogs,
  fetchRemoteUserMemories,
  fetchRemoteUserProfile,
  getSupabaseAccessToken,
  UserMemoryItem,
} from "@/lib/supabase/data";

const API_BASE_URL = (process.env.NEXT_PUBLIC_API_URL ?? "http://127.0.0.1:8000").replace(/\/$/, "");
const MAX_SAVED_SESSIONS = 30;
const DEFAULT_SESSION_TITLE = "Chat Baru";
const MAX_TRACE_ROWS = 3;
const SKELETON_WIDTHS = ["w-[44%]", "w-[62%]", "w-[76%]"] as const;

const TOOL_PROGRESS_LABELS: Record<string, string> = {
  lihat_profil_user: "Membaca profil tubuh & target gizi...",
  hitung_kebutuhan_gizi: "Menghitung kebutuhan kalori & makro...",
  cari_nutrisi_pangan: "Mencari data gizi bahan pangan...",
  cari_nutrisi_web: "Mencari referensi gizi tambahan...",
  hitung_porsi_makan: "Menghitung takaran & porsi makan...",
  catat_makan_harian: "Mencatat asupan ke log harian...",
  catat_preferensi_user: "Menyimpan preferensi pribadi...",
  lupakan_preferensi_user: "Memperbarui catatan preferensi...",
  jadwalkan_pengingat_kalender: "Menyiapkan pengingat jadwal makan...",
  kirim_pesan_telegram: "Mengirim ringkasan ke Telegram...",
};

type ChatProgressState = {
  label: string;
  trace: string[];
};

function getProgressLabel(stage?: string, tool?: string | null): string {
  if (stage === "photo") return "Menganalisis foto makanan & mencatat gizi...";
  if (stage === "tool") {
    return (tool ? TOOL_PROGRESS_LABELS[tool] : undefined) ?? "Mengambil data gizi...";
  }
  if (stage === "composing") return "Menyusun jawaban...";
  return "Memeriksa pertanyaan...";
}

function buildProgressTrace(completedSteps: readonly string[]): string[] {
  const ordered: { text: string; count: number }[] = [];
  for (const step of completedSteps) {
    const clean = step.replace(/\.{3}$/, "").trim();
    if (!clean) continue;
    const existing = ordered.find((item) => item.text === clean);
    if (existing) existing.count += 1;
    else ordered.push({ text: clean, count: 1 });
  }
  const overflow = ordered.length > MAX_TRACE_ROWS;
  const visible = overflow ? ordered.slice(-MAX_TRACE_ROWS) : ordered;
  return visible.map((item, idx) => {
    const base = item.count > 1 ? `${item.text} · ${item.count}x` : item.text;
    return overflow && idx === 0 ? `... ${base}` : base;
  });
}

function ChatProgressBlock({ progress }: { progress: ChatProgressState }) {
  const emptyRows = Math.max(0, MAX_TRACE_ROWS - progress.trace.length);
  return (
    <div>
      <div className="flex min-h-5 items-center gap-2" role="status" aria-live="polite" aria-atomic="true">
        <ThinkingLoader phases={[progress.label]} variant="plain" size="sm" />
      </div>
      <div className="mt-2.5 flex flex-col gap-1 border-t border-[#DCE8DF] pt-2" aria-hidden="true">
        {progress.trace.length === 0
          ? SKELETON_WIDTHS.map((w) => (
              <div key={w} className="flex h-4 items-center">
                <span className={`h-2 animate-pulse rounded-full bg-[#DCE8DF] motion-reduce:animate-none ${w}`} />
              </div>
            ))
          : progress.trace.map((line) => (
              <div key={line} className="flex h-4 items-center gap-1.5 text-[11px] leading-4 text-[#5C6B60]">
                <Check className="size-3 shrink-0 text-[#15803D]" />
                <span className="min-w-0 flex-1 truncate">{line}</span>
              </div>
            ))}
        {Array.from({ length: emptyRows }, (_, idx) => (
          <div key={`empty-${idx}`} className="h-4" />
        ))}
      </div>
    </div>
  );
}

type ToolRunEntry = {
  id: string;
  toolName: string;
  summary: string;
  status: ToolCallStatus;
  startedAt: number;
  duration?: number;
  result?: string;
};

type AssistantMsg = {
  id: string;
  role: "assistant" | "user";
  text: string;
  imagePreviewUrl?: string;
  memorySavedNote?: string;
  streaming?: boolean;
  progress?: ChatProgressState;
  completedSteps?: string[];
  toolRuns?: ToolRunEntry[];
};

const START_PROMPTS = [
  {
    icon: Utensils,
    title: "Catat Makan Siang",
    prompt: "Catat makan siang saya: nasi putih 150g, ayam panggang 100g, dan tumis brokoli",
    desc: "Otomatis hitung kalori & simpan ke log harian",
  },
  {
    icon: Search,
    title: "Cek Sisa Kalori & Protein",
    prompt: "Berapa sisa kalori dan protein saya hari ini, lalu rekomendasikan menu malam",
    desc: "Baca profil tubuh & riwayat makan TKPI",
  },
  {
    icon: Database,
    title: "Alternatif Pengganti Nasi",
    prompt: "Berikan alternatif karbohidrat pengganti nasi yang indeks glikemiknya lebih rendah",
    desc: "Bandingkan data nutrisi lokal TKPI & USDA",
  },
  {
    icon: CalendarClock,
    title: "Pengingat Jadwal Makan",
    prompt: "Jadwalkan pengingat makan malam jam 19:00 dan kirim ringkasan ke Telegram",
    desc: "Sinkron ke Google Calendar & kanal chat",
  },
];

type ChatSession = {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  messages: AssistantMsg[];
};

const WELCOME_MESSAGE: AssistantMsg = {
  id: "m1",
  role: "assistant",
  text: "Halo! Ceritakan menu yang ingin Anda makan, selera Anda, atau tanyakan rekomendasi sesuai sisa kebutuhan gizi hari ini.",
};

function createFreshSession(): ChatSession {
  const now = new Date().toISOString();
  return {
    id: `sess-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    title: DEFAULT_SESSION_TITLE,
    createdAt: now,
    updatedAt: now,
    messages: [{ ...WELCOME_MESSAGE, id: `w-${Date.now()}` }],
  };
}

function makeFallbackTitle(text: string): string {
  const cleaned = text.trim().replace(/\s+/g, " ");
  if (!cleaned) return DEFAULT_SESSION_TITLE;
  const shortened = cleaned.length > 42 ? `${cleaned.slice(0, 42).trim()}...` : cleaned;
  return shortened.charAt(0).toUpperCase() + shortened.slice(1);
}

function formatSessionTimestamp(iso: string): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return "-";
  const hh = String(dt.getHours()).padStart(2, "0");
  const mm = String(dt.getMinutes()).padStart(2, "0");
  return `${formatShortIdDate(dt)}, ${hh}:${mm}`;
}

export default function AppAsistenPage() {
  const [profile, setProfile] = useState<UserNutritionProfile>(DEFAULT_PROFILE);
  const [userId, setUserId] = useState<string | null>(null);
  const [memories, setMemories] = useState<UserMemoryItem[]>([]);
  const [chatInput, setChatInput] = useState("");
  const [sending, setSending] = useState(false);
  const [attachedImage, setAttachedImage] = useState<{
    base64: string;
    mime: string;
    previewUrl: string;
    name: string;
  } | null>(null);
  const [todayLogs, setTodayLogs] = useState(INITIAL_MEAL_LOGS);
  const [sessions, setSessions] = useState<ChatSession[]>(() => [createFreshSession()]);
  const [activeSessionId, setActiveSessionId] = useState<string>(() => sessions[0]?.id ?? "");
  const [historyOpen, setHistoryOpen] = useState(false);
  const [runPanelOpen, setRunPanelOpen] = useState(false);
  const [sessionsLoadedForKey, setSessionsLoadedForKey] = useState<string | null>(null);

  const dropdownRef = useRef<HTMLDivElement | null>(null);
  const scrollEndRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const storageKey = `mbg_chat_sessions_${userId || "local"}`;

  const activeSession = useMemo(
    () => sessions.find((s) => s.id === activeSessionId) ?? sessions[0],
    [sessions, activeSessionId]
  );
  const messages = activeSession?.messages ?? [WELCOME_MESSAGE];
  const isStartState = useMemo(
    () => messages.filter((m) => m.role === "user").length === 0,
    [messages]
  );
  const sessionToolRuns = useMemo(
    () => messages.flatMap((m) => m.toolRuns ?? []),
    [messages]
  );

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

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(storageKey);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) {
          const valid = parsed.filter(
            (s): s is ChatSession =>
              s &&
              typeof s.id === "string" &&
              typeof s.title === "string" &&
              Array.isArray(s.messages) &&
              s.messages.length > 0
          );
          if (valid.length > 0) {
            setSessions(valid.slice(0, MAX_SAVED_SESSIONS));
            setActiveSessionId(valid[0].id);
            setSessionsLoadedForKey(storageKey);
            return;
          }
        }
      }
    } catch {
      /* abaikan error storage */
    }
    setSessionsLoadedForKey(storageKey);
  }, [storageKey]);

  useEffect(() => {
    if (sessionsLoadedForKey !== storageKey) return;
    try {
      const serializable = sessions.slice(0, MAX_SAVED_SESSIONS).map((s) => ({
        ...s,
        messages: s.messages.map(
          ({ streaming: _s, progress: _p, imagePreviewUrl: _img, ...rest }) => rest
        ),
      }));
      window.localStorage.setItem(storageKey, JSON.stringify(serializable));
    } catch {
      /* abaikan error storage */
    }
  }, [sessions, storageKey, sessionsLoadedForKey]);

  useEffect(() => {
    if (!historyOpen) return;
    const onPointerDown = (ev: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(ev.target as Node)) {
        setHistoryOpen(false);
      }
    };
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === "Escape") setHistoryOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [historyOpen]);

  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages.length, activeSessionId]);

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

  const updateSessionMessages = (
    targetSessionId: string,
    updater: (prev: AssistantMsg[]) => AssistantMsg[]
  ) => {
    const nowIso = new Date().toISOString();
    setSessions((prev) => {
      const updated = prev.map((s) =>
        s.id === targetSessionId ? { ...s, updatedAt: nowIso, messages: updater(s.messages) } : s
      );
      return updated.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    });
  };

  const updateSessionTitle = (targetSessionId: string, newTitle: string) => {
    const cleaned = newTitle.trim();
    if (!cleaned) return;
    setSessions((prev) =>
      prev.map((s) => (s.id === targetSessionId ? { ...s, title: cleaned } : s))
    );
  };

  const handleStartNewSession = () => {
    if (sending) return;
    const fresh = createFreshSession();
    setSessions((prev) => [fresh, ...prev].slice(0, MAX_SAVED_SESSIONS));
    setActiveSessionId(fresh.id);
    setChatInput("");
    setHistoryOpen(false);
  };

  const handleSelectSession = (id: string) => {
    if (sending) return;
    setActiveSessionId(id);
    setHistoryOpen(false);
  };

  const handleDeleteSession = (id: string) => {
    if (sending) return;
    setSessions((prev) => {
      const next = prev.filter((s) => s.id !== id);
      if (next.length === 0) {
        const fresh = createFreshSession();
        setActiveSessionId(fresh.id);
        return [fresh];
      }
      if (activeSessionId === id) {
        setActiveSessionId(next[0].id);
      }
      return next;
    });
  };

  const handleSelectImageFile = (file: File | null) => {
    if (!file || !file.type.startsWith("image/")) return;
    if (file.size > 5 * 1024 * 1024) return;
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || "");
      const commaIdx = dataUrl.indexOf(",");
      const b64 = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl;
      if (!b64) return;
      setAttachedImage({
        base64: b64,
        mime: file.type || "image/jpeg",
        previewUrl: dataUrl,
        name: file.name,
      });
    };
    reader.readAsDataURL(file);
  };

  const handleSendAssistant = async (promptText: string) => {
    const q = promptText.trim();
    const pendingImg = attachedImage;
    if ((!q && !pendingImg) || sending || !activeSession) return;

    const targetSessionId = activeSession.id;
    const sessionStartIso = activeSession.createdAt;
    const shouldGenerateTitle = activeSession.title === DEFAULT_SESSION_TITLE;

    const userMsg: AssistantMsg = {
      id: `u-${Date.now()}`,
      role: "user",
      text: q || "Foto makanan dikirim untuk dianalisis dan dicatat.",
      imagePreviewUrl: pendingImg?.previewUrl,
    };

    const historyPayload = messages
      .filter((m) => m.text.trim().length > 0)
      .slice(-10)
      .map((m) => ({ role: m.role, content: m.text }));

    const streamBotId = `a-${Date.now() + 1}`;
    const completedStepLabels: string[] = [];
    let currentStepLabel = getProgressLabel(pendingImg ? "photo" : "processing", null);

    updateSessionMessages(targetSessionId, (prev) => [
      ...prev,
      userMsg,
      {
        id: streamBotId,
        role: "assistant",
        text: "",
        streaming: true,
        progress: { label: currentStepLabel, trace: [] },
      },
    ]);
    if (shouldGenerateTitle) {
      updateSessionTitle(targetSessionId, makeFallbackTitle(q || "Analisis Foto Makanan"));
    }
    setChatInput("");
    setAttachedImage(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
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

      if (shouldGenerateTitle) {
        fetch(`${API_BASE_URL}/api/chat/title`, {
          method: "POST",
          headers,
          body: JSON.stringify({ message: q || "Analisis foto makanan" }),
        })
          .then((r) => (r.ok ? r.json() : null))
          .then((d) => {
            if (d && typeof d.title === "string" && d.title.trim().length >= 3) {
              updateSessionTitle(targetSessionId, d.title.trim());
            }
          })
          .catch(() => {});
      }

      const bodyPayload = JSON.stringify({
        question: q,
        history: historyPayload,
        session_start_iso: sessionStartIso,
        image_base64: pendingImg?.base64 ?? null,
        image_mime: pendingImg?.mime ?? null,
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
        const activeToolRuns: ToolRunEntry[] = [];
        let runSeq = 0;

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
            if (eventName === "status") {
              const stageStr = typeof parsed.stage === "string" ? parsed.stage : undefined;
              const toolStr = typeof parsed.tool === "string" ? parsed.tool : null;
              const nextLabel = getProgressLabel(stageStr, toolStr);
              const nowMs = Date.now();

              // Mark previous running tool as complete before starting the next step
              if (activeToolRuns.length > 0) {
                const prevRun = activeToolRuns[activeToolRuns.length - 1];
                if (prevRun.status === "running") {
                  prevRun.status = "success";
                  prevRun.duration = Math.max(120, nowMs - prevRun.startedAt);
                }
              }

              if (toolStr || stageStr === "photo" || stageStr === "composing") {
                const stepName =
                  toolStr ?? (stageStr === "photo" ? "analisis_foto_makanan" : "susun_jawaban_gizi");
                runSeq += 1;
                activeToolRuns.push({
                  id: `run-${streamBotId}-${runSeq}`,
                  toolName: stepName,
                  summary: nextLabel.replace(/\.{3}$/, ""),
                  status: "running",
                  startedAt: nowMs,
                });
                if (toolStr || stageStr === "photo") {
                  setRunPanelOpen(true);
                }
              }

              if (nextLabel !== currentStepLabel) {
                completedStepLabels.push(currentStepLabel);
                currentStepLabel = nextLabel;
              }
              const nextTrace = buildProgressTrace(completedStepLabels);
              const runsSnapshot = activeToolRuns.map((r) => ({ ...r }));
              updateSessionMessages(targetSessionId, (prev) =>
                prev.map((m) =>
                  m.id === streamBotId
                    ? {
                        ...m,
                        progress: { label: currentStepLabel, trace: nextTrace },
                        toolRuns: runsSnapshot,
                      }
                    : m
                )
              );
            } else if (eventName === "token" && parsed.chunk) {
              streamedText += String(parsed.chunk);
              updateSessionMessages(targetSessionId, (prev) =>
                prev.map((m) =>
                  m.id === streamBotId
                    ? {
                        ...m,
                        text: streamedText,
                        streaming: true,
                        progress: undefined,
                        completedSteps: buildProgressTrace(completedStepLabels),
                      }
                    : m
                )
              );
            } else if (eventName === "done") {
              streamedText = String(parsed.answer || streamedText || "Permintaan diproses.");
              captured = Array.isArray(parsed.new_memories) ? parsed.new_memories : [];
              const logged = Array.isArray(parsed.logged_foods) ? parsed.logged_foods : [];
              await Promise.all([refreshCapturedMemories(captured), refreshLoggedFoods(logged)]);
              const notes: string[] = [];
              if (captured.length > 0) notes.push("Tersimpan ke memori personal Anda");
              if (logged.length > 0) notes.push("Tercatat ke Log Makan Hari Ini");

              const finishMs = Date.now();
              const finalizedRuns: ToolRunEntry[] = activeToolRuns.map((r) => ({
                ...r,
                status: "success",
                duration: r.duration ?? Math.max(150, finishMs - r.startedAt),
                result:
                  r.toolName === "catat_makan_harian" && logged.length > 0
                    ? `${logged.length} makanan berhasil tercatat ke log harian.`
                    : r.toolName === "catat_preferensi_user" && captured.length > 0
                    ? `${captured.length} preferensi tersimpan ke memori.`
                    : undefined,
              }));

              const finalTrace = buildProgressTrace(completedStepLabels);
              updateSessionMessages(targetSessionId, (prev) =>
                prev.map((m) =>
                  m.id === streamBotId
                    ? {
                        ...m,
                        text: streamedText,
                        streaming: false,
                        progress: undefined,
                        completedSteps: finalTrace.length > 0 ? finalTrace : undefined,
                        toolRuns: finalizedRuns.length > 0 ? finalizedRuns : m.toolRuns,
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

      updateSessionMessages(targetSessionId, (prev) =>
        prev.map((m) =>
          m.id === streamBotId
            ? {
                ...m,
                text: String(data.answer || "Permintaan diproses."),
                streaming: false,
                progress: undefined,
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

      updateSessionMessages(targetSessionId, (prev) =>
        prev.map((m) =>
          m.id === streamBotId
            ? { ...m, text: fallbackReply, streaming: false, progress: undefined }
            : m
        )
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

      <main className="flex-1 min-w-0 p-3 sm:p-6 w-full flex flex-col lg:flex-row gap-4">
        <section className="glass-card rounded-[24px] p-4 sm:p-6 flex flex-col flex-1 min-w-0 min-h-[calc(100vh-1.5rem)] sm:min-h-[calc(100vh-3rem)] max-h-[calc(100vh-1.5rem)] sm:max-h-[calc(100vh-3rem)]">
          {/* Header Bar */}
          <div className="flex items-center justify-between gap-3 pb-3.5 border-b border-[#E2EAE3] shrink-0">
            <div className="flex items-center gap-3 min-w-0">
              <div className="relative shrink-0">
                <span className="w-10 h-10 rounded-full bg-gradient-to-br from-[#15803D] to-[#0F766E] text-white flex items-center justify-center shadow-[0_3px_10px_rgba(21,128,61,0.28)]">
                  <Leaf size={18} strokeWidth={2.2} aria-hidden="true" />
                </span>
                <span
                  className="absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full bg-[#22C55E] ring-2 ring-white"
                  aria-hidden="true"
                />
              </div>
              <div className="min-w-0">
                <h1 className="font-editorial text-xl text-[#112219] leading-none truncate">
                  Asisten Gizi Pribadi
                </h1>
                <p className="text-[11px] text-[#5C6B60] mt-1 truncate">
                  Belajar otomatis dari selera dan riwayat makan Anda
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <Badge tone="success" size="md" dot live className="hidden md:inline-flex">
                Aktif · Memori Personal
              </Badge>

              <button
                type="button"
                onClick={() => setRunPanelOpen((v) => !v)}
                aria-expanded={runPanelOpen}
                title="Tampilkan atau sembunyikan panel Proses Run AI"
                className={`inline-flex items-center gap-1.5 min-h-[36px] px-3 rounded-xl border text-xs font-semibold transition-colors ${
                  runPanelOpen
                    ? "bg-[#EBF2EC] border-[#15803D]/40 text-[#15803D]"
                    : "border-[#E2EAE3] bg-[#FAFCFA] text-[#112219] hover:border-[#15803D]"
                }`}
              >
                <PanelRight size={14} className="text-[#15803D]" />
                <span className="hidden sm:inline">Proses Run</span>
                {sessionToolRuns.length > 0 && (
                  <span className="px-1.5 py-0.5 rounded-full bg-[#15803D]/12 text-[#15803D] text-[10px] tabular-nums">
                    {sessionToolRuns.length}
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={handleStartNewSession}
                disabled={sending}
                title="Mulai sesi chat baru"
                className="inline-flex items-center gap-1.5 min-h-[36px] px-3 rounded-xl border border-[#E2EAE3] bg-[#FAFCFA] text-xs font-semibold text-[#112219] hover:border-[#15803D] hover:bg-[#EBF2EC]/60 disabled:opacity-50 transition-colors"
              >
                <Plus size={14} className="text-[#15803D]" />
                <span className="hidden sm:inline">Chat Baru</span>
              </button>

              <div className="relative" ref={dropdownRef}>
                <button
                  type="button"
                  onClick={() => setHistoryOpen((v) => !v)}
                  aria-expanded={historyOpen}
                  aria-haspopup="menu"
                  title="Lihat riwayat sesi chat tersimpan"
                  className="inline-flex items-center gap-1.5 min-h-[36px] px-3 rounded-xl bg-[#15803D] text-white text-xs font-semibold hover:bg-[#166534] transition-colors"
                >
                  <History size={14} />
                  <span>Riwayat</span>
                  <span className="px-1.5 py-0.5 rounded-full bg-white/20 text-[10px] tabular-nums">
                    {sessions.length}
                  </span>
                  <ChevronDown
                    size={13}
                    className={`transition-transform ${historyOpen ? "rotate-180" : ""}`}
                  />
                </button>

                {historyOpen && (
                  <div
                    role="menu"
                    className="absolute right-0 top-full mt-2 w-80 max-w-[calc(100vw-2rem)] z-50 rounded-2xl bg-white border border-[#DCE8DF] shadow-xl p-2 space-y-1.5"
                  >
                    <div className="flex items-center justify-between px-2.5 py-1.5 border-b border-[#EBF2EC]">
                      <span className="text-xs font-semibold text-[#112219]">
                        Riwayat Sesi Chat
                      </span>
                      <button
                        type="button"
                        onClick={handleStartNewSession}
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#15803D] hover:underline"
                      >
                        <Plus size={12} />
                        <span>Sesi Baru</span>
                      </button>
                    </div>

                    <div className="max-h-72 overflow-y-auto space-y-1 pr-0.5">
                      {sessions.map((s) => {
                        const isActive = s.id === activeSession?.id;
                        const userMsgCount = s.messages.filter((m) => m.role === "user").length;
                        return (
                          <div
                            key={s.id}
                            className={`group flex items-center justify-between gap-2 rounded-xl px-2.5 py-2 border transition-colors ${
                              isActive
                                ? "bg-[#EBF2EC] border-[#15803D]/30"
                                : "bg-white border-transparent hover:bg-[#F5F9F6]"
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() => handleSelectSession(s.id)}
                              className="flex-1 min-w-0 text-left"
                            >
                              <p className="text-xs font-semibold text-[#112219] truncate">
                                {s.title}
                              </p>
                              <p className="text-[10px] text-[#5C6B60] mt-0.5 tabular-nums">
                                {formatSessionTimestamp(s.updatedAt)} · {userMsgCount} pesan
                              </p>
                            </button>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleDeleteSession(s.id);
                              }}
                              title="Hapus sesi chat ini"
                              aria-label={`Hapus sesi ${s.title}`}
                              className="p-1.5 rounded-lg text-[#5C6B60] hover:text-[#B91C1C] hover:bg-[#FEE2E2]/60 opacity-70 group-hover:opacity-100 transition-colors shrink-0"
                            >
                              <Trash2 size={13} />
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Chat Messages OR AI Chat / Start (assistant-home) View */}
          <div className="flex-1 min-h-0 overflow-y-auto py-4 space-y-4 pr-1">
            {isStartState ? (
              <div className="h-full min-h-[340px] flex flex-col items-center justify-center max-w-2xl mx-auto px-2 py-6 text-center space-y-6">
                <div className="space-y-3">
                  <div className="relative inline-flex">
                    <span className="w-14 h-14 rounded-2xl bg-gradient-to-br from-[#15803D] to-[#0F766E] text-white flex items-center justify-center shadow-[0_10px_28px_-6px_rgba(21,128,61,0.38)]">
                      <Leaf size={26} strokeWidth={2.2} aria-hidden="true" />
                    </span>
                    <span
                      className="absolute -bottom-1 -right-1 w-4 h-4 rounded-full bg-[#22C55E] ring-2 ring-white"
                      aria-hidden="true"
                    />
                  </div>
                  <h2 className="font-editorial text-2xl sm:text-3xl text-[#112219] leading-tight">
                    Halo, {profile.name || "Pengguna MBG"}!
                  </h2>
                  <p className="text-xs sm:text-sm text-[#47554B] max-w-md mx-auto leading-relaxed">
                    Ceritakan menu makan Anda, unggah foto piring, atau minta jadwal pengingat. Setiap langkah alat &amp; log gizi akan terlihat langsung di panel Proses Run.
                  </p>
                </div>

                {/* Connected Tools Strip (adapted from AI Chat / Start) */}
                <div className="flex flex-wrap items-center justify-center gap-1.5">
                  {["TKPI Kemenkes", "USDA", "Tavily Search", "Google Calendar", "OpenWA", "Telegram"].map((tool) => (
                    <Badge key={tool} tone="neutral" size="sm" dot>
                      {tool}
                    </Badge>
                  ))}
                </div>

                {/* 4 Starter Action Cards */}
                <div className="w-full grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-left">
                  {START_PROMPTS.map((item) => {
                    const Icon = item.icon;
                    return (
                      <button
                        key={item.title}
                        type="button"
                        onClick={() => handleSendAssistant(item.prompt)}
                        className="group p-3.5 rounded-2xl bg-white/85 hover:bg-white border border-[#DCE8DF] hover:border-[#15803D]/55 shadow-[0_1px_2px_rgba(17,34,25,0.03)] hover:shadow-[0_10px_24px_-14px_rgba(21,128,61,0.22)] transition-all text-left flex items-start gap-3"
                      >
                        <span className="w-9 h-9 rounded-xl bg-[#EEF6F0] group-hover:bg-[#15803D] text-[#15803D] group-hover:text-white flex items-center justify-center shrink-0 transition-colors">
                          <Icon size={16} aria-hidden="true" />
                        </span>
                        <div className="min-w-0">
                          <p className="text-xs sm:text-sm font-semibold text-[#112219] leading-snug">
                            {item.title}
                          </p>
                          <p className="text-[11px] text-[#5C6B60] mt-0.5 leading-snug">
                            {item.desc}
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : (
              messages.map((m) => {
                const isAssistant = m.role === "assistant";
                return (
                  <div
                    key={m.id}
                    className={`flex items-start gap-2.5 ${
                      isAssistant ? "justify-start mr-4 sm:mr-14" : "justify-end ml-6 sm:ml-20"
                    }`}
                  >
                    {isAssistant && (
                      <div
                        className="w-8 h-8 rounded-full bg-gradient-to-br from-[#15803D] to-[#0F766E] text-white flex items-center justify-center shrink-0 mt-0.5 shadow-[0_2px_8px_rgba(21,128,61,0.22)]"
                        aria-hidden="true"
                      >
                        <Leaf size={14} strokeWidth={2.2} />
                      </div>
                    )}

                    <div className={`min-w-0 max-w-full ${isAssistant ? "flex-1" : ""}`}>
                      {/* Inline collapsible ToolCallCards (AI Chat / Agent Run style) */}
                      {isAssistant && m.toolRuns && m.toolRuns.length > 0 && (
                        <div className="mb-2 space-y-1.5">
                          {m.toolRuns.map((run) => (
                            <ToolCallCard
                              key={run.id}
                              name={run.toolName}
                              summary={run.summary}
                              status={run.status}
                              startedAt={run.startedAt}
                              duration={run.duration}
                              result={run.result}
                            />
                          ))}
                        </div>
                      )}

                      <div
                        className={`p-3.5 sm:p-4 rounded-2xl text-xs sm:text-sm leading-relaxed ${
                          isAssistant
                            ? "bg-[#F3F7F4] text-[#112219] border border-[#DCE8DF]"
                            : "bg-[#112219] text-white"
                        }`}
                      >
                        {isAssistant && !m.text && m.progress ? (
                          <ChatProgressBlock progress={m.progress} />
                        ) : (
                          <>
                            {isAssistant && m.completedSteps && m.completedSteps.length > 0 && (
                              <div className="mb-2 pb-2 border-b border-[#DCE8DF] flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[#5C6B60]">
                                {m.completedSteps.map((step) => (
                                  <span key={step} className="inline-flex items-center gap-1">
                                    <Check className="size-3 text-[#15803D] shrink-0" />
                                    <span>{step}</span>
                                  </span>
                                ))}
                              </div>
                            )}
                            {m.imagePreviewUrl && (
                              <img
                                src={m.imagePreviewUrl}
                                alt="Foto makanan yang dikirim"
                                className="mb-2 max-h-48 w-auto rounded-xl object-cover border border-white/20"
                              />
                            )}
                            <p className="whitespace-pre-line">
                              {m.text || (sending ? "..." : "")}
                              {m.streaming && m.text && (
                                <span
                                  className="inline-block w-1.5 h-4 align-middle bg-[#15803D] animate-pulse ml-0.5 rounded-[2px] motion-reduce:animate-none"
                                  aria-hidden="true"
                                />
                              )}
                            </p>
                          </>
                        )}
                        {m.memorySavedNote && (
                          <div className="mt-2">
                            <Badge tone="success" size="sm" icon={<BookmarkCheck size={12} />}>
                              {m.memorySavedNote}
                            </Badge>
                          </div>
                        )}
                      </div>

                      {isAssistant && m.text && !m.streaming && m.id !== "m1" && (
                        <div className="mt-1 pl-1">
                          <MessageActions
                            text={m.text}
                            actions={["copy", "feedback"]}
                          />
                        </div>
                      )}
                    </div>

                    {!isAssistant && (
                      <div className="shrink-0 mt-0.5">
                        <Avatar name={profile.name || "Pengguna"} size={32} />
                      </div>
                    )}
                  </div>
                );
              })
            )}
            <div ref={scrollEndRef} />
          </div>

          {/* Quick Prompt Chips + Input */}
          <div className="shrink-0 pt-3 border-t border-[#E2EAE3]/70 space-y-3">
            <div className="flex flex-wrap gap-2">
              {[
                "Menu malam tinggi protein",
                "Alternatif pengganti nasi",
                "Saya suka ikan bakar, kurang suka pedas",
                "Kirim ringkasan ke Telegram",
              ].map((chip) => (
                <button
                  key={chip}
                  type="button"
                  onClick={() => handleSendAssistant(chip)}
                  className="min-h-[34px] px-3.5 rounded-full bg-[#FAFCFA] border border-[#E2EAE3] text-xs font-medium text-[#47554B] hover:border-[#15803D] hover:text-[#112219] transition-colors"
                >
                  {chip}
                </button>
              ))}
            </div>

            {attachedImage && (
              <div className="flex items-center gap-2.5 p-2 rounded-xl bg-[#F3F7F4] border border-[#DCE8DF]">
                <img
                  src={attachedImage.previewUrl}
                  alt="Pratinjau foto makanan"
                  className="w-11 h-11 rounded-lg object-cover border border-[#DCE8DF] shrink-0"
                />
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-semibold text-[#112219] truncate">
                    {attachedImage.name}
                  </p>
                  <p className="text-[11px] text-[#5C6B60]">
                    Foto siap dianalisis dan dicatat otomatis ke log makanan
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setAttachedImage(null);
                    if (fileInputRef.current) fileInputRef.current.value = "";
                  }}
                  aria-label="Hapus lampiran foto"
                  className="p-1.5 rounded-lg text-[#5C6B60] hover:text-[#B91C1C] hover:bg-white transition-colors"
                >
                  <X size={15} />
                </button>
              </div>
            )}

            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleSendAssistant(chatInput);
              }}
              className="flex gap-2"
            >
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={(e) => handleSelectImageFile(e.target.files?.[0] ?? null)}
                className="hidden"
              />
              <button
                type="button"
                disabled={sending}
                onClick={() => fileInputRef.current?.click()}
                title="Unggah foto makanan untuk dianalisis dan dicatat otomatis"
                aria-label="Unggah foto makanan"
                className="min-h-[46px] px-3.5 rounded-xl border border-[#DCE8DF] bg-[#FAFCFA] text-[#15803D] flex items-center justify-center hover:border-[#15803D] hover:bg-[#EBF2EC] disabled:opacity-60 transition-colors"
              >
                <ImagePlus size={18} />
              </button>
              <input
                type="text"
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                placeholder={
                  attachedImage
                    ? "Tambah catatan foto (opsional, mis. makan siang)..."
                    : "Ceritakan selera, kebiasaan makan, atau kirim foto makanan..."
                }
                aria-label="Kirim pesan ke asisten MBG"
                className="flex-1 min-h-[46px] px-4 rounded-xl border border-[#15803D]/60 bg-[#FAFCFA] text-sm focus:outline-none focus:border-[#15803D]"
              />
              <button
                type="submit"
                disabled={sending || (!chatInput.trim() && !attachedImage)}
                aria-label="Kirim pertanyaan"
                className="min-h-[46px] px-5 rounded-xl bg-[#15803D] text-white flex items-center justify-center hover:bg-[#166534] disabled:opacity-60 transition-colors"
              >
                <Send size={16} />
              </button>
            </form>
          </div>
        </section>

        {/* Right Side Panel: AI Chat / Agent Run & Progress */}
        {runPanelOpen && (
          <aside
            aria-label="Panel Proses Run Asisten MBG"
            className="glass-card rounded-[24px] p-4 sm:p-5 w-full lg:w-[340px] xl:w-[360px] shrink-0 flex flex-col gap-4 lg:max-h-[calc(100vh-3rem)] lg:overflow-y-auto"
          >
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#DCE8DF]">
              <div className="flex items-center gap-2 min-w-0">
                <span className="w-8 h-8 rounded-xl bg-[#EEF6F0] text-[#15803D] flex items-center justify-center shrink-0">
                  <Activity size={16} aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <h2 className="text-sm font-semibold text-[#112219] truncate">
                    Proses Run Agen
                  </h2>
                  <p className="text-[11px] text-[#5C6B60]">
                    {sending ? "Sedang menjalankan alat..." : `${sessionToolRuns.length} langkah tercatat`}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setRunPanelOpen(false)}
                aria-label="Tutup panel Proses Run"
                className="w-8 h-8 rounded-lg border border-[#DCE8DF] bg-white text-[#5C6B60] hover:text-[#112219] flex items-center justify-center shrink-0"
              >
                <X size={15} />
              </button>
            </div>

            {/* Live Status Pill */}
            <div className="p-3 rounded-xl bg-[#F4FAF6] border border-[#DCE8DF] flex items-center justify-between gap-2">
              {sending ? (
                <ThinkingLoader phases={["Memproses permintaan..."]} variant="plain" size="sm" />
              ) : sessionToolRuns.length > 0 ? (
                <Badge tone="success" size="sm" dot>
                  Semua langkah selesai
                </Badge>
              ) : (
                <Badge tone="neutral" size="sm" dot>
                  Menunggu instruksi
                </Badge>
              )}
              <span className="text-[10px] font-mono text-[#5C6B60] tabular-nums">
                {sessionToolRuns.length} tool
              </span>
            </div>

            {/* Step-by-Step Tool Call Cards */}
            <div className="space-y-2 flex-1">
              <p className="text-[10px] font-semibold uppercase tracking-widest text-[#5C6B60]">
                Langkah Eksekusi
              </p>
              {sessionToolRuns.length === 0 ? (
                <div className="p-4 rounded-xl bg-white/70 border border-dashed border-[#CBE0D2] text-xs text-[#5C6B60] leading-relaxed">
                  Belum ada langkah di sesi ini. Coba suruh asisten mencatat makanan, mengunggah foto piring, atau menjadwalkan pengingat agar alurnya tampil di sini.
                </div>
              ) : (
                <div className="space-y-2">
                  {sessionToolRuns.map((run) => (
                    <ToolCallCard
                      key={run.id}
                      name={run.toolName}
                      summary={run.summary}
                      status={run.status}
                      startedAt={run.startedAt}
                      duration={run.duration}
                      result={run.result}
                    />
                  ))}
                </div>
              )}
            </div>

            {/* Connected Sources Used in This Session */}
            <div className="pt-3 border-t border-[#DCE8DF] space-y-2">
              <p className="text-[10px] font-semibold uppercase tracking-widest text-[#5C6B60]">
                Kanal &amp; Sumber Data Aktif
              </p>
              <div className="flex flex-wrap gap-1.5">
                {["TKPI", "USDA", "Tavily", "Google Calendar", "OpenWA", "Telegram", "Supabase"].map((src) => (
                  <Badge key={src} tone="success" size="sm" dot>
                    {src}
                  </Badge>
                ))}
              </div>
            </div>
          </aside>
        )}
      </main>
    </div>
  );
}
