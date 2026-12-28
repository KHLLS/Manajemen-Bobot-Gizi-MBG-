"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  ArrowUp,
  BookmarkCheck,
  CalendarClock,
  Camera,
  Check,
  CheckCircle2,
  ChevronDown,
  Database,
  Globe,
  Loader2,
  PanelRight,
  Plus,
  Search,
  Sparkles,
  Trash2,
  Utensils,
  Wrench,
  X,
} from "lucide-react";
import { AppShellSidebar } from "@/components/AppShellSidebar";
import { LagoonGradient } from "@/components/LagoonGradient";
import { MbgChatVisualCard } from "@/components/MbgChatVisualCard";
import { ICONS } from "@/components/MbgStackDiagram";
import { extractMbgChatVisual } from "@/lib/mbg-chat-visuals";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { FrostCloud } from "@/components/ui/frost-cloud";
import { MessageActions } from "@/components/ui/message-actions";
import { TextReveal } from "@/components/ui/text-reveal";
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

function formatDurationMs(ms?: number): string {
  if (typeof ms !== "number" || !Number.isFinite(ms) || ms <= 0) return "<0,1d";
  if (ms < 1000) return `${Math.round(ms)}ms`;
  return `${(ms / 1000).toFixed(1).replace(".", ",")}d`;
}

function ChatProgressBlock({ progress }: { progress: ChatProgressState }) {
  return (
    <div className="flex min-h-5 items-center" role="status" aria-live="polite" aria-atomic="true">
      <ThinkingLoader variant="plain" size="sm" phases={[progress.label]} phase={0} />
    </div>
  );
}

function ToolCallsTree({ runs }: { runs: ToolRunEntry[] }) {
  const [open, setOpen] = useState(false);
  if (runs.length === 0) return null;
  const totalMs = runs.reduce((sum, r) => sum + (r.duration ?? 0), 0);

  return (
    <div className="mb-1.5">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="inline-flex items-center gap-1.5 rounded-full bg-white/95 px-2.5 py-1 text-[11.5px] font-medium text-[#5C6B60] border border-[#DCE8DF] shadow-[0_1px_2px_rgba(17,34,25,0.04)] transition hover:text-[#112219]"
      >
        <Activity className="h-3 w-3 text-[#15803D]" aria-hidden="true" />
        <span className="tabular-nums">
          {runs.length} langkah · {formatDurationMs(totalMs)}
        </span>
        <ChevronDown
          className={`h-3 w-3 transition-transform duration-200 ${open ? "rotate-180" : ""}`}
          aria-hidden="true"
        />
      </button>

      {open && (
        <div className="mt-2 rounded-xl bg-white/95 p-3 border border-[#DCE8DF] shadow-[0_2px_8px_-2px_rgba(17,34,25,0.06)]">
          <div className="flex flex-col items-start">
            <div className="inline-flex items-center gap-2 rounded-lg bg-[#F7FBF8] px-2.5 py-1.5 text-[11.5px] font-semibold text-[#112219] border border-[#DCE8DF]">
              <span className="h-2 w-2 rounded-full bg-[#15803D]" aria-hidden="true" />
              <span>Asisten MBG</span>
              <span className="tabular-nums text-[10.5px] font-normal text-[#5C6B60]">
                {formatDurationMs(totalMs)}
              </span>
            </div>

            <div className="ml-3.5 mt-1.5 border-l border-[#15803D]/30 pl-3.5">
              <div className="flex flex-wrap gap-2 py-1">
                {runs.map((run) => {
                  const isDbTool =
                    run.toolName.includes("nutrisi") ||
                    run.toolName.includes("profil") ||
                    run.toolName.includes("catat");
                  const Icon = isDbTool ? Database : Wrench;
                  return (
                    <div
                      key={run.id}
                      className="flex min-w-[168px] max-w-[260px] items-center gap-2 rounded-lg bg-white px-2.5 py-2 border border-[#DCE8DF] shadow-[0_1px_2px_rgba(17,34,25,0.04)]"
                    >
                      <span className="grid h-6 w-6 shrink-0 place-items-center rounded-md border border-[#DCE8DF] bg-[#F7FBF8] text-[#112219]">
                        <Icon className="h-3.5 w-3.5 text-[#15803D]" aria-hidden="true" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[11px] font-medium leading-tight text-[#112219]">
                          {run.summary}
                        </p>
                        <p className="mt-0.5 tabular-nums text-[10px] leading-tight text-[#5C6B60] truncate">
                          {run.toolName} · {run.status === "running" ? "jalan..." : formatDurationMs(run.duration)}
                        </p>
                      </div>
                      {run.status === "running" ? (
                        <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-[#15803D]" aria-hidden="true" />
                      ) : (
                        <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[#15803D]" aria-hidden="true" />
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

type TableAlign = "left" | "center" | "right";
type MdBlock =
  | { kind: "text"; content: string }
  | { kind: "table"; header: string[]; align: TableAlign[]; rows: string[][] };

function splitTableCells(line: string): string[] {
  return line
    .trim()
    .replace(/^\|/, "")
    .replace(/\|$/, "")
    .split("|")
    .map((c) => c.trim());
}

function isTableRow(line: string): boolean {
  const trimmed = line.trim();
  return trimmed.includes("|") && splitTableCells(trimmed).length >= 2;
}

function isTableSeparator(line: string): boolean {
  const cells = splitTableCells(line);
  return cells.length >= 2 && cells.every((c) => /^:?-{3,}:?$/.test(c));
}

function parseTableAlign(line: string): TableAlign[] {
  return splitTableCells(line).map((cell) => {
    const l = cell.startsWith(":");
    const r = cell.endsWith(":");
    if (l && r) return "center";
    if (r) return "right";
    return "left";
  });
}

function parseMarkdownBlocks(text: string): MdBlock[] {
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  const blocks: MdBlock[] = [];
  let buf: string[] = [];

  const flush = () => {
    if (buf.length === 0) return;
    blocks.push({ kind: "text", content: buf.join("\n") });
    buf = [];
  };

  let i = 0;
  while (i < lines.length) {
    const cur = lines[i];
    const next = lines[i + 1];
    if (next !== undefined && isTableRow(cur) && isTableSeparator(next)) {
      flush();
      const header = splitTableCells(cur);
      const align = parseTableAlign(next);
      const rows: string[][] = [];
      i += 2;
      while (i < lines.length && lines[i].trim() !== "" && isTableRow(lines[i])) {
        const cells = splitTableCells(lines[i]);
        while (cells.length < header.length) cells.push("");
        rows.push(cells.slice(0, header.length));
        i += 1;
      }
      blocks.push({ kind: "table", header, align, rows });
      continue;
    }
    buf.push(cur);
    i += 1;
  }
  flush();
  return blocks;
}

function renderInlineMd(text: string): React.ReactNode {
  const parts = text.split(/(\*\*[^*\n]+\*\*|`[^`\n]+`)/g);
  if (parts.length === 1) return text;
  return parts.map((seg, idx) => {
    if (seg.startsWith("**") && seg.endsWith("**") && seg.length > 4) {
      return (
        <strong key={idx} className="font-semibold text-[#112219]">
          {seg.slice(2, -2)}
        </strong>
      );
    }
    if (seg.startsWith("`") && seg.endsWith("`") && seg.length > 2) {
      return (
        <code key={idx} className="rounded bg-[#EBF3ED] px-1 py-0.5 font-mono text-[12px] text-[#112219]">
          {seg.slice(1, -1)}
        </code>
      );
    }
    return seg;
  });
}

const ALIGN_CLS: Record<TableAlign, string> = {
  left: "text-left",
  center: "text-center",
  right: "text-right",
};

function renderAssistantMarkdown(text: string, streamingCursor?: boolean): React.ReactNode {
  const cursor = streamingCursor ? (
    <span
      className="inline-block w-1.5 h-4 align-middle bg-[#15803D] animate-pulse ml-0.5 rounded-[2px] motion-reduce:animate-none"
      aria-hidden="true"
    />
  ) : null;

  const blocks = parseMarkdownBlocks(text);
  if (blocks.length === 1 && blocks[0].kind === "text") {
    return (
      <p className="whitespace-pre-line">
        {renderInlineMd(blocks[0].content)}
        {cursor}
      </p>
    );
  }

  return (
    <div className="space-y-2.5">
      {blocks.map((block, idx) => {
        const isLast = idx === blocks.length - 1;
        if (block.kind === "text") {
          const clean = block.content.replace(/^\n+|\n+$/g, "");
          if (!clean) return isLast ? cursor : null;
          return (
            <div key={idx} className="whitespace-pre-line">
              {renderInlineMd(clean)}
              {isLast ? cursor : null}
            </div>
          );
        }
        return (
          <div key={idx} className="w-full overflow-x-auto rounded-lg border border-[#DCE8DF] bg-white">
            <table className="w-full border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#DCE8DF] bg-[#F7FBF8]">
                  {block.header.map((col, colIdx) => (
                    <th
                      key={colIdx}
                      className={`whitespace-nowrap px-2.5 py-1.5 font-semibold text-[#112219] ${ALIGN_CLS[block.align[colIdx] ?? "left"]}`}
                    >
                      {renderInlineMd(col)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#DCE8DF]">
                {block.rows.map((row, rowIdx) => (
                  <tr key={rowIdx}>
                    {row.map((cell, colIdx) => (
                      <td
                        key={colIdx}
                        className={`px-2.5 py-1.5 align-top text-[#24382C] ${ALIGN_CLS[block.align[colIdx] ?? "left"]}`}
                      >
                        {renderInlineMd(cell)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );
      })}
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

function createFreshSession(): ChatSession {
  const now = new Date().toISOString();
  return {
    id: `sess-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    title: DEFAULT_SESSION_TITLE,
    createdAt: now,
    updatedAt: now,
    messages: [],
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
  const [hydrated, setHydrated] = useState(false);

  const dropdownRef = useRef<HTMLDivElement | null>(null);
  const scrollEndRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const storageKey = `mbg_chat_sessions_${userId || "local"}`;

  const activeSession = useMemo(
    () => sessions.find((s) => s.id === activeSessionId) ?? sessions[0],
    [sessions, activeSessionId]
  );
  const messages = activeSession?.messages ?? [];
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
        const resolvedKey = `mbg_chat_sessions_${uid || "local"}`;
        if (uid) setUserId(uid);
        if (remote) setProfile(remote);

        // Read saved sessions once using the resolved user key to avoid page flash/overwrite
        try {
          const raw = window.localStorage.getItem(resolvedKey);
          if (raw) {
            const parsed = JSON.parse(raw);
            if (Array.isArray(parsed) && parsed.length > 0) {
              const valid = parsed.filter(
                (s): s is ChatSession =>
                  s &&
                  typeof s.id === "string" &&
                  typeof s.title === "string" &&
                  Array.isArray(s.messages)
              );
              if (valid.length > 0) {
                setSessions(valid.slice(0, MAX_SAVED_SESSIONS));
                setActiveSessionId(valid[0].id);
              }
            }
          }
        } catch {
          /* abaikan error storage */
        }
        setSessionsLoadedForKey(resolvedKey);
        setHydrated(true);
      })
      .catch(() => {
        if (!active) return;
        setSessionsLoadedForKey("mbg_chat_sessions_local");
        setHydrated(true);
      });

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

              if (toolStr || stageStr === "photo") {
                const stepName = toolStr ?? "analisis_foto_makanan";
                runSeq += 1;
                activeToolRuns.push({
                  id: `run-${streamBotId}-${runSeq}`,
                  toolName: stepName,
                  summary: nextLabel.replace(/\.{3}$/, ""),
                  status: "running",
                  startedAt: nowMs,
                });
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

  const asistenSubSidebar = (
    <div className="space-y-2 py-1">
      <button
        type="button"
        onClick={handleStartNewSession}
        disabled={sending}
        className="w-full min-h-[34px] px-2.5 rounded-lg bg-[#15803D] text-white text-xs font-semibold hover:bg-[#166534] disabled:opacity-50 flex items-center gap-1.5 transition-colors"
      >
        <Plus size={13} />
        <span>Chat Baru</span>
      </button>

      <button
        type="button"
        onClick={() => setRunPanelOpen((v) => !v)}
        aria-expanded={runPanelOpen}
        className={`w-full min-h-[32px] px-2.5 rounded-lg border text-xs font-medium flex items-center justify-between gap-1.5 transition-colors ${
          runPanelOpen
            ? "bg-[#EBF2EC] border-[#15803D]/40 text-[#15803D]"
            : "bg-white border-[#DCE8DF] text-[#47554B] hover:border-[#15803D]/40 hover:text-[#112219]"
        }`}
      >
        <span className="inline-flex items-center gap-1.5">
          <PanelRight size={13} className="text-[#15803D]" />
          <span>Proses Run</span>
        </span>
        {sessionToolRuns.length > 0 && (
          <span className="px-1.5 py-0.5 rounded-full bg-[#15803D]/12 text-[#15803D] text-[10px] font-semibold tabular-nums">
            {sessionToolRuns.length}
          </span>
        )}
      </button>

      <div className="pt-1 space-y-1">
        <p className="px-1 text-[10px] font-semibold uppercase tracking-wider text-[#5C6B60]">
          Riwayat Chat ({sessions.length})
        </p>
        <div className="max-h-44 overflow-y-auto space-y-0.5 pr-0.5">
          {sessions.map((s) => {
            const isActive = s.id === activeSession?.id;
            return (
              <div
                key={s.id}
                className={`group flex items-center justify-between gap-1 rounded-lg px-2 py-1.5 transition-colors ${
                  isActive
                    ? "bg-[#EBF2EC] text-[#112219]"
                    : "text-[#47554B] hover:bg-[#F3F7F4]"
                }`}
              >
                <button
                  type="button"
                  onClick={() => handleSelectSession(s.id)}
                  className="flex-1 min-w-0 text-left"
                >
                  <p className="text-[11px] font-medium truncate leading-tight">
                    {s.title}
                  </p>
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleDeleteSession(s.id);
                  }}
                  aria-label={`Hapus sesi ${s.title}`}
                  className="p-1 rounded text-[#5C6B60] hover:text-[#B91C1C] opacity-0 group-hover:opacity-100 transition-opacity shrink-0"
                >
                  <Trash2 size={11} />
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen h-screen overflow-hidden text-[#112219] flex flex-col lg:flex-row bg-[#F9FCFA]">
      {/* Column 1: Slim Icon Rail (AI Chat / Double Sidebar) */}
      <AppShellSidebar
        variant="app"
        activeId="wa"
        defaultCollapsed
        subSidebar={asistenSubSidebar}
      />

      {/* Column 2: Dedicated Chat History Sidebar (Desktop) */}
      <aside
        aria-label="Sidebar percakapan Asisten MBG"
        className="hidden lg:flex flex-col w-[264px] shrink-0 h-screen bg-[#F2F8F4] border-r border-[#DCE8DF] p-3.5 gap-3"
      >
        <div className="flex items-center justify-between gap-2 px-1">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-8 h-8 shrink-0 flex items-center justify-center">
              <FrostCloud background={false} color="green" className="w-8 h-8" />
            </div>
            <span className="text-sm font-semibold text-[#112219] truncate">
              Asisten MBG
            </span>
          </div>
          <button
            type="button"
            onClick={handleStartNewSession}
            disabled={sending}
            title="Mulai sesi chat baru"
            aria-label="Chat baru"
            className="w-8 h-8 rounded-lg bg-[#15803D] text-white hover:bg-[#166534] disabled:opacity-50 flex items-center justify-center shrink-0 transition-colors"
          >
            <Plus size={15} />
          </button>
        </div>

        <button
          type="button"
          onClick={handleStartNewSession}
          disabled={sending}
          className="w-full min-h-[38px] px-3 rounded-xl bg-white border border-[#DCE8DF] hover:border-[#15803D]/50 text-[#112219] text-xs font-semibold flex items-center gap-2 shadow-[0_1px_2px_rgba(17,34,25,0.03)] disabled:opacity-50 transition-colors"
        >
          <Plus size={14} className="text-[#15803D]" />
          <span>Chat Baru</span>
        </button>

        <div className="flex-1 min-h-0 flex flex-col gap-1.5 pt-1">
          <p className="px-1.5 text-[10px] font-semibold uppercase tracking-wider text-[#5C6B60]">
            Riwayat Chat ({sessions.length})
          </p>
          <div className="flex-1 overflow-y-auto space-y-1 pr-0.5">
            {sessions.map((s) => {
              const isActive = s.id === activeSession?.id;
              const userMsgCount = s.messages.filter((m) => m.role === "user").length;
              return (
                <div
                  key={s.id}
                  className={`group flex items-center justify-between gap-1.5 rounded-xl px-2.5 py-2 border transition-colors ${
                    isActive
                      ? "bg-white border-[#15803D]/35 text-[#112219] shadow-[0_1px_3px_rgba(17,34,25,0.04)]"
                      : "border-transparent text-[#47554B] hover:bg-white/70 hover:text-[#112219]"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => handleSelectSession(s.id)}
                    className="flex-1 min-w-0 text-left"
                  >
                    <p className="text-xs font-medium truncate leading-snug">
                      {s.title}
                    </p>
                    <p className="text-[10px] text-[#5C6B60] mt-0.5 tabular-nums truncate">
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
                    className="p-1 rounded-lg text-[#5C6B60] hover:text-[#B91C1C] hover:bg-[#FEE2E2]/70 opacity-0 group-hover:opacity-100 transition-opacity shrink-0"
                  >
                    <Trash2 size={12} />
                  </button>
                </div>
              );
            })}
          </div>
        </div>

        <div className="pt-2.5 border-t border-[#DCE8DF]">
          <button
            type="button"
            onClick={() => setRunPanelOpen((v) => !v)}
            aria-expanded={runPanelOpen}
            className={`w-full min-h-[38px] px-3 rounded-xl border text-xs font-semibold flex items-center justify-between gap-2 transition-colors ${
              runPanelOpen
                ? "bg-[#EBF2EC] border-[#15803D]/45 text-[#15803D]"
                : "bg-white border-[#DCE8DF] text-[#112219] hover:border-[#15803D]/40"
            }`}
          >
            <span className="inline-flex items-center gap-2">
              <PanelRight size={14} className="text-[#15803D]" />
              <span>Proses Run</span>
            </span>
            {sessionToolRuns.length > 0 && (
              <span className="px-1.5 py-0.5 rounded-full bg-[#15803D]/12 text-[#15803D] text-[10px] font-semibold tabular-nums">
                {sessionToolRuns.length}
              </span>
            )}
          </button>
        </div>
      </aside>

      <main className="flex-1 min-w-0 h-[calc(100vh-3.5rem)] lg:h-screen flex flex-col lg:flex-row overflow-hidden">
        <section className="relative flex flex-col flex-1 min-w-0 h-full overflow-hidden">
          {/* Soft Pastel Green-Sage Lagoon Gradient Backdrop */}
          <LagoonGradient />

          {/* Hidden shared file input for food photo uploads */}
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            onChange={(e) => handleSelectImageFile(e.target.files?.[0] ?? null)}
            className="hidden"
          />

          {!hydrated ? (
            <div className="relative z-10 flex-1 flex items-center justify-center">
              <div className="w-20 h-20 flex items-center justify-center opacity-80">
                <FrostCloud background={false} color="green" className="w-full h-full" />
              </div>
            </div>
          ) : isStartState ? (
            /* AI Chat / Start (Centered FrostCloud + TextReveal + Image 2 Composer + 2 Quiet Action Rows) */
            <div className="relative z-10 flex-1 flex flex-col items-center justify-center px-4 sm:px-8 py-6 overflow-y-auto">
              <div className="w-full max-w-[680px] flex flex-col items-center gap-5">
                <div className="flex flex-col items-center text-center gap-1.5">
                  <div className="w-24 h-24 sm:w-28 sm:h-28 flex items-center justify-center -mb-1">
                    <FrostCloud background={false} color="green" className="w-full h-full" />
                  </div>
                  <TextReveal
                    as="h1"
                    text={`Halo, ${profile.name || "Pengguna MBG"}!`}
                    by="word"
                    stagger={55}
                    duration={650}
                    className="font-editorial text-3xl sm:text-4xl text-[#112219] leading-tight tracking-[-0.02em]"
                  />
                  <TextReveal
                    as="p"
                    text="Tanyakan gizi, catat menu makan, atau unggah foto piring Anda."
                    by="word"
                    delay={180}
                    stagger={28}
                    duration={550}
                    className="text-xs sm:text-sm text-[#47554B]"
                  />
                </div>

                {/* Image 2 Style Elevated Composer Card */}
                <div className="w-full rounded-[24px] bg-white/95 backdrop-blur-md border border-[#DCE8DF] shadow-[0_14px_40px_-18px_rgba(17,34,25,0.16)] overflow-hidden">
                  {attachedImage && (
                    <div className="px-4 pt-3 flex items-center gap-2.5">
                      <img
                        src={attachedImage.previewUrl}
                        alt="Pratinjau foto makanan"
                        className="w-10 h-10 rounded-lg object-cover border border-[#DCE8DF] shrink-0"
                      />
                      <span className="text-xs font-medium text-[#112219] truncate flex-1">
                        {attachedImage.name}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setAttachedImage(null);
                          if (fileInputRef.current) fileInputRef.current.value = "";
                        }}
                        aria-label="Hapus lampiran foto"
                        className="p-1 rounded-lg text-[#5C6B60] hover:text-[#B91C1C]"
                      >
                        <X size={14} />
                      </button>
                    </div>
                  )}

                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      handleSendAssistant(chatInput);
                    }}
                    className="p-4 pb-3 space-y-3"
                  >
                    <textarea
                      rows={2}
                      value={chatInput}
                      onChange={(e) => setChatInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" && !e.shiftKey) {
                          e.preventDefault();
                          handleSendAssistant(chatInput);
                        }
                      }}
                      placeholder="Ceritakan menu makan Anda, atau tanyakan sisa kalori..."
                      aria-label="Kirim pesan ke asisten MBG"
                      className="w-full resize-none bg-transparent text-sm text-[#112219] placeholder:text-[#8A998E] focus:outline-none leading-relaxed"
                    />

                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={sending}
                          onClick={() => fileInputRef.current?.click()}
                          title="Unggah foto makanan"
                          aria-label="Unggah foto makanan"
                          className="w-8 h-8 rounded-full text-[#5C6B60] hover:text-[#15803D] hover:bg-[#EEF6F0] flex items-center justify-center transition-colors"
                        >
                          <Plus size={18} />
                        </button>
                      </div>

                      <div className="flex items-center gap-2">
                        <span className="text-xs font-medium text-[#47554B] px-2">
                          Auto
                        </span>
                        <button
                          type="submit"
                          disabled={sending || (!chatInput.trim() && !attachedImage)}
                          aria-label="Kirim pertanyaan"
                          className="w-9 h-9 rounded-xl bg-[#15803D] hover:bg-[#166534] text-white flex items-center justify-center disabled:bg-[#E4ECE6] disabled:text-[#8A998E] transition-colors"
                        >
                          <ArrowUp size={16} strokeWidth={2.2} />
                        </button>
                      </div>
                    </div>
                  </form>

                  {/* Soft bottom tray matching Image 2 */}
                  <div className="px-4 py-2.5 bg-[#F4FAF6] border-t border-[#E4EEE7] flex flex-wrap items-center justify-between gap-2 text-xs text-[#5C6B60]">
                    <span className="inline-flex items-center gap-1.5">
                      <Database size={13} className="text-[#15803D]" />
                      <span>Sumber: TKPI &amp; USDA</span>
                    </span>
                    <div className="inline-flex items-center gap-2.5">
                      <span>Terhubung</span>
                      <div className="inline-flex items-center gap-1.5">
                        <img src={ICONS.calendar} alt="Google Calendar" title="Google Calendar" className="w-4 h-4 object-contain" />
                        <img src={ICONS.whatsapp} alt="WhatsApp OpenWA" title="WhatsApp OpenWA" className="w-4 h-4 object-contain" />
                        <img src={ICONS.telegram} alt="Telegram Bot" title="Telegram Bot" className="w-4 h-4 object-contain" />
                      </div>
                    </div>
                  </div>
                </div>

                {/* Two quiet centered quick-action rows (matching Image 2) */}
                <div className="flex flex-col items-center gap-2 text-xs text-[#47554B]">
                  <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-2">
                    {[
                      { icon: Utensils, label: "Catat makan siang", prompt: START_PROMPTS[0].prompt },
                      { icon: Search, label: "Cek sisa kalori", prompt: START_PROMPTS[1].prompt },
                      { icon: Database, label: "Alternatif nasi", prompt: START_PROMPTS[2].prompt },
                      { icon: CalendarClock, label: "Pengingat makan", prompt: START_PROMPTS[3].prompt },
                    ].map((act) => {
                      const Icon = act.icon;
                      return (
                        <button
                          key={act.label}
                          type="button"
                          onClick={() => handleSendAssistant(act.prompt)}
                          className="inline-flex items-center gap-1.5 hover:text-[#15803D] transition-colors"
                        >
                          <Icon size={14} className="text-[#5C6B60]" aria-hidden="true" />
                          <span>{act.label}</span>
                        </button>
                      );
                    })}
                  </div>
                  <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-2">
                    {[
                      { icon: Camera, label: "Analisis foto", onClick: () => fileInputRef.current?.click() },
                      { icon: Globe, label: "Riset Tavily", onClick: () => handleSendAssistant("Carikan info gizi terbaru tentang chia seed dan oat") },
                      { icon: Sparkles, label: "Ringkasan Telegram", onClick: () => handleSendAssistant("Kirim ringkasan gizi hari ini ke Telegram") },
                    ].map((act) => {
                      const Icon = act.icon;
                      return (
                        <button
                          key={act.label}
                          type="button"
                          onClick={act.onClick}
                          className="inline-flex items-center gap-1.5 hover:text-[#15803D] transition-colors"
                        >
                          <Icon size={14} className="text-[#5C6B60]" aria-hidden="true" />
                          <span>{act.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          ) : (
            /* Active Conversation Thread + Bottom Image 2 Style Composer */
            <>
              <div className="relative z-10 flex-1 min-h-0 overflow-y-auto px-4 sm:px-8 py-5 space-y-4">
                {messages.map((m) => {
                  const isAssistant = m.role === "assistant";
                  const visual =
                    isAssistant && m.text && !m.streaming ? extractMbgChatVisual(m.text) : null;
                  return (
                    <div
                      key={m.id}
                      className={`flex items-start gap-2.5 max-w-4xl mx-auto w-full ${
                        isAssistant ? "justify-start pr-2 sm:pr-10" : "justify-end pl-6 sm:pl-16"
                      }`}
                    >
                      {isAssistant && (
                        <div className="w-9 h-9 shrink-0 mt-0.5 flex items-center justify-center">
                          <FrostCloud background={false} color="green" className="w-9 h-9" />
                        </div>
                      )}

                      <div className={`min-w-0 max-w-full ${isAssistant ? "flex-1" : ""}`}>
                        {isAssistant && m.toolRuns && m.toolRuns.length > 0 && (
                          <ToolCallsTree runs={m.toolRuns} />
                        )}

                        <div
                          className={`p-3.5 sm:p-4 rounded-2xl text-xs sm:text-sm leading-relaxed ${
                            isAssistant
                              ? "bg-white/90 backdrop-blur-sm text-[#112219] border border-[#DCE8DF] shadow-[0_2px_10px_-6px_rgba(17,34,25,0.08)]"
                              : "bg-[#112219] text-white"
                          }`}
                        >
                          {isAssistant && !m.text && m.progress ? (
                            <ChatProgressBlock progress={m.progress} />
                          ) : (
                            <>
                              {m.imagePreviewUrl && (
                                <img
                                  src={m.imagePreviewUrl}
                                  alt="Foto makanan yang dikirim"
                                  className="mb-2 max-h-48 w-auto rounded-xl object-cover border border-white/20"
                                />
                              )}
                              {isAssistant ? (
                                renderAssistantMarkdown(
                                  m.text || (sending ? "..." : ""),
                                  Boolean(m.streaming && m.text)
                                )
                              ) : (
                                <p className="whitespace-pre-line">{m.text}</p>
                              )}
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

                        {visual && (
                          <MbgChatVisualCard
                            visual={visual}
                            onSendFollowUp={(prompt) => handleSendAssistant(prompt)}
                          />
                        )}

                        {isAssistant && m.text && !m.streaming && m.id !== "m1" && (
                          <div className="mt-1 pl-1">
                            <MessageActions text={m.text} actions={["copy", "feedback"]} />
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
                })}
                <div ref={scrollEndRef} />
              </div>

              <div className="relative z-10 shrink-0 px-4 sm:px-8 pb-4 pt-2">
                <div className="max-w-4xl mx-auto rounded-[22px] bg-white/95 backdrop-blur-md border border-[#DCE8DF] shadow-[0_10px_30px_-16px_rgba(17,34,25,0.14)] overflow-hidden">
                  {attachedImage && (
                    <div className="px-4 pt-3 flex items-center gap-2.5">
                      <img
                        src={attachedImage.previewUrl}
                        alt="Pratinjau foto makanan"
                        className="w-10 h-10 rounded-lg object-cover border border-[#DCE8DF] shrink-0"
                      />
                      <span className="text-xs font-medium text-[#112219] truncate flex-1">
                        {attachedImage.name}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setAttachedImage(null);
                          if (fileInputRef.current) fileInputRef.current.value = "";
                        }}
                        aria-label="Hapus lampiran foto"
                        className="p-1 rounded-lg text-[#5C6B60] hover:text-[#B91C1C]"
                      >
                        <X size={14} />
                      </button>
                    </div>
                  )}

                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      handleSendAssistant(chatInput);
                    }}
                    className="px-3.5 py-2.5 flex items-center gap-2"
                  >
                    <button
                      type="button"
                      disabled={sending}
                      onClick={() => fileInputRef.current?.click()}
                      title="Unggah foto makanan"
                      aria-label="Unggah foto makanan"
                      className="w-9 h-9 rounded-full text-[#5C6B60] hover:text-[#15803D] hover:bg-[#EEF6F0] flex items-center justify-center shrink-0 transition-colors"
                    >
                      <Plus size={18} />
                    </button>
                    <input
                      type="text"
                      value={chatInput}
                      onChange={(e) => setChatInput(e.target.value)}
                      placeholder={
                        attachedImage
                          ? "Tambah catatan foto (opsional, mis. makan siang)..."
                          : "Balas pesan atau kirim foto makanan..."
                      }
                      aria-label="Kirim pesan ke asisten MBG"
                      className="flex-1 min-h-[38px] bg-transparent text-sm text-[#112219] placeholder:text-[#8A998E] focus:outline-none"
                    />
                    <button
                      type="submit"
                      disabled={sending || (!chatInput.trim() && !attachedImage)}
                      aria-label="Kirim pertanyaan"
                      className="w-9 h-9 rounded-xl bg-[#15803D] hover:bg-[#166534] text-white flex items-center justify-center shrink-0 disabled:bg-[#E4ECE6] disabled:text-[#8A998E] transition-colors"
                    >
                      <ArrowUp size={16} strokeWidth={2.2} />
                    </button>
                  </form>
                </div>
              </div>
            </>
          )}
        </section>

        {/* Right Side Panel: AI Chat / Agent Run & Progress (flat full-height, no rounded outer card) */}
        {runPanelOpen && (
          <aside
            aria-label="Panel Proses Run Asisten MBG"
            className="bg-white border-t lg:border-t-0 lg:border-l border-[#DCE8DF] p-4 sm:p-5 w-full lg:w-[340px] xl:w-[360px] shrink-0 flex flex-col gap-4 max-h-[50vh] lg:max-h-full overflow-y-auto"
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
