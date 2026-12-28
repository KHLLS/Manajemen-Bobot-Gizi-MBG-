export type MbgChartItem = {
  label: string;
  value: number;
  valueText: string;
  unit?: string;
  color: string;
};

export type MbgVisualAnalyst = {
  kind: "analyst";
  title: string;
  items: MbgChartItem[];
  total: number;
  sources: string[];
  followUps: string[];
};

export type MbgVisualBudget = {
  kind: "budget";
  title: string;
  totalLabel: string;
  totalValue: string;
  unit: string;
  items: MbgChartItem[];
  total: number;
  followUps: string[];
};

export type MbgWorkflowStep = {
  id: string;
  badge: string;
  title: string;
  detail: string;
};

export type MbgVisualWorkflow = {
  kind: "workflow";
  title: string;
  subtitle: string;
  steps: MbgWorkflowStep[];
  followUps: string[];
};

export type MbgVisualFixConnection = {
  kind: "fix_connection";
  service: "calendar" | "openwa" | "telegram";
  title: string;
  detail: string;
  href: string;
  actionLabel: string;
  retryPrompt: string;
};

export type MbgChatVisual =
  | MbgVisualAnalyst
  | MbgVisualBudget
  | MbgVisualWorkflow
  | MbgVisualFixConnection;

const MBG_PALETTE = [
  "#15803D",
  "#0F766E",
  "#2E8B57",
  "#D97706",
  "#112219",
  "#059669",
  "#64748B",
] as const;

const MACRO_COLORS: { pattern: RegExp; color: string }[] = [
  { pattern: /\bprotein\b/i, color: "#15803D" },
  { pattern: /\bkarbo(?:hidrat)?\b/i, color: "#0F766E" },
  { pattern: /\blemak\b/i, color: "#D97706" },
  { pattern: /\bserat\b/i, color: "#2E8B57" },
  { pattern: /\bgula\b/i, color: "#DC2626" },
  { pattern: /\bnatrium|garam|sodium\b/i, color: "#475569" },
  { pattern: /\bkalori|energi\b/i, color: "#112219" },
];

const MEAL_SLOT_RE = /\b(sarapan|makan\s+pagi|makan\s+siang|makan\s+malam|camilan|snack)\b/i;
const SUMMARY_SLOT_RE = /\b(target(?:\s+harian)?|terpakai|konsumsi|sisa(?:\s+kalori)?)\b/i;
const NUM_UNIT_RE =
  /(\d{1,3}(?:[.,]\d{3})+|\d+(?:[.,]\d+)?)\s*(kkal|kcal|kalori|gram|gr|g|mg|ml|%|persen)\b/i;
const NUM_FULL_RE =
  /^(\d{1,3}(?:[.,]\d{3})+|\d+(?:[.,]\d+)?)\s*(kkal|kcal|kalori|gram|gr|g|mg|ml|%|persen)?$/i;

function normalizeUnit(raw?: string): string {
  const u = (raw ?? "").trim().toLowerCase();
  if (u === "kcal" || u === "kalori" || u === "kkal") return "kkal";
  if (u === "gram" || u === "gr" || u === "g") return "g";
  if (u === "persen" || u === "%") return "%";
  return u;
}

function parseNumberId(raw: string): number | null {
  let cleaned = raw.replace(/[*`+\s]/g, "");
  if (/^\d{1,3}(?:\.\d{3})+(?:,\d+)?$/.test(cleaned)) {
    cleaned = cleaned.replace(/\./g, "").replace(",", ".");
  } else if (/^\d{1,3}(?:,\d{3})+(?:\.\d+)?$/.test(cleaned)) {
    cleaned = cleaned.replace(/,/g, "");
  } else {
    cleaned = cleaned.replace(",", ".");
  }
  if (!/^\d+(?:\.\d+)?$/.test(cleaned)) return null;
  const n = Number(cleaned);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

function formatNumberId(val: number, unit?: string): string {
  const num = Number.isInteger(val)
    ? val.toLocaleString("id-ID")
    : val.toLocaleString("id-ID", { maximumFractionDigits: 1 });
  if (!unit) return num;
  return unit === "%" ? `${num}%` : `${num} ${unit}`;
}

function colorForLabel(label: string, idx: number): string {
  const hit = MACRO_COLORS.find((m) => m.pattern.test(label));
  return hit?.color ?? MBG_PALETTE[idx % MBG_PALETTE.length];
}

function detectFixConnection(text: string): MbgVisualFixConnection | null {
  const low = text.toLowerCase();
  const isDisconnected =
    /belum\s+(?:terhubung|tertaut|tersambung|dikonfigurasi|aktif)|tidak\s+terhubung|hubungkan\s+(?:google\s+calendar|whatsapp|telegram)|kode\s+tautan|silakan\s+tautkan/.test(
      low
    );
  if (!isDisconnected) return null;

  if (/google\s+calendar|kalender/.test(low)) {
    return {
      kind: "fix_connection",
      service: "calendar",
      title: "Google Calendar belum terhubung",
      detail:
        "Hubungkan akun Google Calendar agar asisten dapat membuat pengingat jadwal makan otomatis.",
      href: "/app/jadwal",
      actionLabel: "Hubungkan Google Calendar",
      retryPrompt: "Coba jadwalkan ulang pengingat makan malam ke Google Calendar",
    };
  }
  if (/openwa|whatsapp|\bwa\b/.test(low)) {
    return {
      kind: "fix_connection",
      service: "openwa",
      title: "WhatsApp (OpenWA) belum tertaut",
      detail:
        "Buat kode tautan 6 digit di Pengaturan Akun lalu kirim ke bot WhatsApp agar ringkasan harian terkirim.",
      href: "/app/akun",
      actionLabel: "Tautkan WhatsApp",
      retryPrompt: "Kirim ringkasan gizi hari ini ke WhatsApp",
    };
  }
  if (/telegram|\btg\b/.test(low)) {
    return {
      kind: "fix_connection",
      service: "telegram",
      title: "Telegram Bot belum tertaut",
      detail:
        "Tautkan akun Telegram melalui kode OTP 6 digit di Pengaturan Akun untuk menerima notifikasi makan.",
      href: "/app/akun",
      actionLabel: "Tautkan Telegram",
      retryPrompt: "Kirim ringkasan gizi hari ini ke Telegram",
    };
  }
  return null;
}

function extractBudgetCard(text: string): MbgVisualBudget | null {
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  const mealItems: { label: string; value: number; valueText: string; unit: string }[] = [];
  const summaryItems: { label: string; value: number; valueText: string; unit: string }[] = [];

  for (const raw of lines) {
    const line = raw.replace(/^\s*(?:[-*•]|\d+[.)])\s*/, "").replace(/\*\*/g, "").trim();
    if (!line || line.length > 140) continue;
    const match = line.match(NUM_UNIT_RE);
    if (!match) continue;
    const unit = normalizeUnit(match[2]);
    if (unit !== "kkal") continue;
    const value = parseNumberId(match[1]);
    if (value === null || value <= 0) continue;

    const mealMatch = line.match(MEAL_SLOT_RE);
    if (mealMatch) {
      const label = mealMatch[1].replace(/\b\w/g, (c) => c.toUpperCase());
      if (!mealItems.some((m) => m.label.toLowerCase() === label.toLowerCase())) {
        mealItems.push({ label, value, valueText: formatNumberId(value, "kkal"), unit: "kkal" });
      }
      continue;
    }

    const sumMatch = line.match(SUMMARY_SLOT_RE);
    if (sumMatch) {
      const label = sumMatch[1].replace(/\b\w/g, (c) => c.toUpperCase());
      if (!summaryItems.some((m) => m.label.toLowerCase() === label.toLowerCase())) {
        summaryItems.push({ label, value, valueText: formatNumberId(value, "kkal"), unit: "kkal" });
      }
    }
  }

  if (mealItems.length >= 2) {
    const total = mealItems.reduce((s, r) => s + r.value, 0);
    return {
      kind: "budget",
      title: "Alokasi Kalori per Waktu Makan",
      totalLabel: "Total rencana",
      totalValue: formatNumberId(total, "kkal"),
      unit: "kkal",
      items: mealItems.slice(0, 5).map((r, idx) => ({ ...r, color: MBG_PALETTE[idx % MBG_PALETTE.length] })),
      total,
      followUps: [
        "Catat menu sarapan dan makan siang ini",
        "Sesuaikan porsi supaya lebih tinggi protein",
        "Jadwalkan pengingat waktu makan ini",
      ],
    };
  }

  if (summaryItems.length >= 2) {
    const maxVal = Math.max(...summaryItems.map((r) => r.value));
    return {
      kind: "budget",
      title: "Ringkasan Anggaran Kalori Harian",
      totalLabel: "Pagu tertinggi",
      totalValue: formatNumberId(maxVal, "kkal"),
      unit: "kkal",
      items: summaryItems.slice(0, 4).map((r, idx) => ({ ...r, color: MBG_PALETTE[idx % MBG_PALETTE.length] })),
      total: summaryItems.reduce((s, r) => s + r.value, 0),
      followUps: [
        "Rekomendasikan menu makan malam sesuai sisa kalori",
        "Berapa sisa protein saya hari ini?",
      ],
    };
  }

  return null;
}

function buildAnalyst(
  rawItems: { label: string; value: number; valueText: string; unit?: string }[],
  columnTitle?: string
): MbgVisualAnalyst | null {
  const unique = new Map<string, { label: string; value: number; valueText: string; unit?: string }>();
  for (const item of rawItems) {
    const label = item.label.replace(/[*`]/g, "").trim();
    if (!label || !Number.isFinite(item.value) || item.value <= 0) continue;
    const key = label.toLowerCase();
    if (!unique.has(key)) unique.set(key, { ...item, label });
  }
  const list = [...unique.values()].sort((a, b) => b.value - a.value).slice(0, 7);
  if (list.length < 2) return null;

  const units = new Set(list.map((r) => normalizeUnit(r.unit)).filter(Boolean));
  if (units.size > 1) return null;

  const unit = [...units][0] ?? "";
  const items: MbgChartItem[] = list.map((r, idx) => ({
    ...r,
    unit,
    color: colorForLabel(r.label, idx),
  }));
  const total = items.reduce((s, r) => s + r.value, 0);
  const topLabel = items[0]?.label ?? "menu ini";

  return {
    kind: "analyst",
    title: columnTitle ? `Perbandingan ${columnTitle}` : unit === "kkal" ? "Perbandingan Kalori" : "Ringkasan Nutrisi",
    items,
    total,
    sources: ["TKPI Kemenkes", "USDA / Profil Harian"],
    followUps: [
      `Jelaskan detail gizi untuk ${topLabel}`,
      "Catat pilihan yang paling seimbang ke log hari ini",
      "Bandingkan protein per 100 g dari opsi ini",
    ],
  };
}

function extractAnalystCard(text: string): MbgVisualAnalyst | null {
  const lines = text.replace(/\r\n/g, "\n").split("\n");

  // 1. Check Markdown tables first
  for (let i = 0; i < lines.length - 2; i += 1) {
    const head = lines[i].trim();
    const sep = lines[i + 1].trim();
    if (!head.includes("|") || !sep.includes("|")) continue;
    const headers = head.replace(/^\|/, "").replace(/\|$/, "").split("|").map((c) => c.trim());
    const seps = sep.replace(/^\|/, "").replace(/\|$/, "").split("|").map((c) => c.trim());
    if (headers.length < 2 || seps.length < 2 || !seps.every((s) => /^:?-{3,}:?$/.test(s))) continue;

    const rows: string[][] = [];
    let j = i + 2;
    while (j < lines.length && lines[j].trim().includes("|")) {
      const cells = lines[j].trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map((c) => c.trim());
      if (cells.length >= 2) rows.push(cells);
      j += 1;
    }
    if (rows.length < 2 || rows.length > 10) continue;

    for (let col = 1; col < headers.length; col += 1) {
      const colName = headers[col].replace(/[*`]/g, "").trim();
      const candidates: { label: string; value: number; valueText: string; unit?: string }[] = [];
      let allNumeric = true;
      for (const row of rows) {
        const rawCell = (row[col] ?? "").replace(/[*`]/g, "").trim();
        const m = rawCell.match(NUM_FULL_RE);
        const val = m ? parseNumberId(m[1]) : null;
        if (val === null) {
          allNumeric = false;
          break;
        }
        const unit = m?.[2] ? normalizeUnit(m[2]) : "";
        candidates.push({
          label: (row[0] ?? "").replace(/[*`]/g, "").trim(),
          value: val,
          valueText: unit ? formatNumberId(val, unit) : rawCell,
          unit,
        });
      }
      if (allNumeric) {
        const built = buildAnalyst(candidates, colName);
        if (built) return built;
      }
    }
  }

  // 2. Calorie-first prose bullet extractor ("- Nasi putih kukus sekitar 200 gram, memberi sekitar 260 kkal...")
  const kcalRe = /(\d{1,3}(?:[.,]\d{3})+|\d+(?:[.,]\d+)?)\s*(?:kkal|kcal|kalori)\b/i;
  const anyBulletRe = /^\s*(?:[-*•]|\d+[.)])\s+(.+)$/;
  const kcalItems: { label: string; value: number; valueText: string; unit?: string }[] = [];
  for (const raw of lines) {
    const bm = raw.match(anyBulletRe);
    if (!bm) continue;
    const cleaned = bm[1].replace(/[*`]/g, "").trim();
    const km = cleaned.match(kcalRe);
    if (!km) continue;
    const value = parseNumberId(km[1]);
    if (value === null || value <= 0) continue;

    let label = cleaned
      .split(/\s*(?::|\(|,| - |\bsekitar\b|\bmemberi\b|\bmengandung\b|\bdengan\b|\bkurang\s+lebih\b)\s*/i)[0]
      .replace(/\s+\d+(?:[.,]\d+)?\s*(?:gram|gr|g|ml|buah|potong|porsi|sdm|sdt)\b.*$/i, "")
      .trim();
    if (!label || label.length > 48 || /^(?:total|sisa)\b/i.test(label)) continue;
    kcalItems.push({ label, value, valueText: formatNumberId(value, "kkal"), unit: "kkal" });
  }
  if (kcalItems.length >= 2) {
    const built = buildAnalyst(kcalItems, "Kalori per Menu");
    if (built) return built;
  }

  // 3. Fallback to bullet / numbered nutrition lines ("Label: 120 kkal" or "Protein: 26 g")
  const bulletItems: { label: string; value: number; valueText: string; unit?: string }[] = [];
  const lineRe = /^\s*(?:[-*•]|\d+[.)])\s+\**([^:\n*-]+?)\**\s*[:\-]\s*(.+)$/;
  for (const raw of lines) {
    const m = raw.match(lineRe);
    if (!m) continue;
    const label = m[1].trim();
    const rhs = m[2].trim();
    if (!label || label.length > 42) continue;
    const numMatch = rhs.match(NUM_UNIT_RE);
    if (!numMatch) continue;
    const value = parseNumberId(numMatch[1]);
    if (value === null || value <= 0) continue;
    const unit = normalizeUnit(numMatch[2]);
    bulletItems.push({ label, value, valueText: formatNumberId(value, unit), unit });
  }
  return buildAnalyst(bulletItems);
}

function extractWorkflowCard(text: string): MbgVisualWorkflow | null {
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  const timedSteps: MbgWorkflowStep[] = [];
  const timeRe = /(?:^|[\s(*•\-])((?:[01]\d|2[0-3])[:.]\d{2})\s*(?:WIB|WITA|WIT)?\b/i;

  for (const raw of lines) {
    const clean = raw.replace(/^\s*(?:[-*•]|\d+[.)])\s*/, "").replace(/\*\*/g, "").trim();
    if (!clean || clean.length < 8 || clean.length > 160) continue;
    const tm = clean.match(timeRe);
    if (!tm) continue;
    const timeLabel = tm[1].replace(".", ":");
    const rest = clean.replace(tm[0], " ").replace(/^[\s:\-|]+/, "").trim();
    const [head, ...tail] = rest.split(/[:\-]/);
    const title = (head || "Pengingat makan").trim().slice(0, 64);
    const detail = tail.join(" ").trim().slice(0, 110) || rest.slice(0, 110);
    if (!timedSteps.some((s) => s.badge === timeLabel && s.title === title)) {
      timedSteps.push({
        id: `wf-t-${timedSteps.length}`,
        badge: `${timeLabel} WIB`,
        title,
        detail,
      });
    }
  }

  if (timedSteps.length >= 2) {
    return {
      kind: "workflow",
      title: "Alur Jadwal & Pengingat",
      subtitle: `${timedSteps.length} titik waktu terdeteksi`,
      steps: timedSteps.slice(0, 6),
      followUps: [
        "Jadwalkan alur waktu ini ke Google Calendar",
        "Kirim jadwal ini ke Telegram",
      ],
    };
  }

  const numberedSteps: MbgWorkflowStep[] = [];
  const numRe = /^\s*(\d+)[.)]\s+(?:\*\*)?([^:\n*]+?)(?:\*\*)?(?:\s*[:\-]\s*(.+))?$/;
  for (const raw of lines) {
    const m = raw.match(numRe);
    if (!m) continue;
    const title = m[2].trim().slice(0, 68);
    const detail = (m[3] ?? "").replace(/\*\*/g, "").trim().slice(0, 120);
    if (title.length < 3) continue;
    numberedSteps.push({
      id: `wf-n-${numberedSteps.length}`,
      badge: `Langkah ${m[1]}`,
      title,
      detail,
    });
  }

  if (numberedSteps.length >= 3 && numberedSteps.length <= 6) {
    return {
      kind: "workflow",
      title: "Alur Rencana Terstruktur",
      subtitle: `${numberedSteps.length} langkah berurutan`,
      steps: numberedSteps,
      followUps: [
        "Catat langkah pertama ke log makan hari ini",
        "Kirim ringkasan langkah ini ke WhatsApp",
      ],
    };
  }

  return null;
}

export function extractMbgChatVisual(text: string): MbgChatVisual | null {
  const cleaned = text.trim();
  if (cleaned.length < 24) return null;

  const fixConn = detectFixConnection(cleaned);
  if (fixConn) return fixConn;

  const budget = extractBudgetCard(cleaned);
  if (budget) return budget;

  const analyst = extractAnalystCard(cleaned);
  if (analyst) return analyst;

  const workflow = extractWorkflowCard(cleaned);
  if (workflow) return workflow;

  return null;
}
