"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Check, CheckCircle2, Pencil, ShieldAlert, X } from "lucide-react";
import { AppShellSidebar } from "@/components/AppShellSidebar";
import { Seek } from "@/components/bencho/seek/Seek";
import { Toggle } from "@/components/bencho/liq-toggle/Toggle";
import { SlideConfirm } from "@/components/bencho/slide-confirm/SlideConfirm";
import { ToastStack } from "@/components/bencho/toast-stack/ToastStack";
import { FOOD_CATALOG, FoodItem, FoodSource } from "@/lib/nutrition";
import { getSupabaseAccessToken } from "@/lib/supabase/data";

const API_BASE_URL = (process.env.NEXT_PUBLIC_API_URL ?? "http://127.0.0.1:8000").replace(/\/$/, "");
const SOURCE_FILTERS: ("Semua" | FoodSource)[] = ["Semua", "TKPI", "USDA", "OFF"];

type AuditEventRow = {
  id: string;
  tool: string;
  route: string;
  latency: string;
  status: string;
};

const ORCHESTRATOR_AUDIT: AuditEventRow[] = [
  {
    id: "aud-1",
    tool: "hitung_bmr_tdee",
    route: "Python Deterministik",
    latency: "42 ms",
    status: "Sukses",
  },
  {
    id: "aud-2",
    tool: "cari_nutrisi_tkpi",
    route: "Supabase pgvector + FTS5",
    latency: "180 ms",
    status: "Sukses",
  },
  {
    id: "aud-3",
    tool: "ubah_jadwal_makan",
    route: "Google Calendar OAuth2",
    latency: "610 ms",
    status: "Sukses",
  },
  {
    id: "aud-4",
    tool: "kirim_pengingat_wa",
    route: "OpenWA HTTP Webhook",
    latency: "340 ms",
    status: "Sukses",
  },
];

export default function AdminConsolePage() {
  const [foods, setFoods] = useState<FoodItem[]>(FOOD_CATALOG);
  const [auditRows, setAuditRows] = useState<AuditEventRow[]>(ORCHESTRATOR_AUDIT);
  const [backendLive, setBackendLive] = useState(false);
  const [query, setQuery] = useState("");
  const [sourceFilter, setSourceFilter] = useState<"Semua" | FoodSource>("Semua");
  const [editing, setEditing] = useState<FoodItem | null>(null);
  const [openWaEnabled, setOpenWaEnabled] = useState(true);
  const [calendarWebhookEnabled, setCalendarWebhookEnabled] = useState(true);
  const [restartNotice, setRestartNotice] = useState(false);

  useEffect(() => {
    let active = true;
    getSupabaseAccessToken()
      .catch(() => null)
      .then((jwt) => {
        const headers: Record<string, string> = jwt ? { Authorization: `Bearer ${jwt}` } : {};
        return Promise.allSettled([
          fetch(`${API_BASE_URL}/api/admin/nutrition?limit=50`, { headers }).then((r) =>
            r.ok ? r.json() : Promise.reject(r.status)
          ),
          fetch(`${API_BASE_URL}/api/admin/audit`, { headers }).then((r) =>
            r.ok ? r.json() : Promise.reject(r.status)
          ),
        ]);
      })
      .then(([nutRes, audRes]) => {
        if (!active) return;
        if (nutRes.status === "fulfilled" && Array.isArray(nutRes.value?.items)) {
          setBackendLive(true);
          if (nutRes.value.items.length > 0) {
            setFoods(
              nutRes.value.items.map((row: Record<string, unknown>) => ({
                id: String(row.id ?? row.source_code ?? Math.random()),
                name: String(row.food_name ?? ""),
                source: (row.source === "USDA" || row.source === "OFF" ? row.source : "TKPI") as FoodSource,
                portionLabel: "Porsi standar 100 g",
                gramsDefault: 100,
                kcalPer100g: Number(row.kcal_per_100g ?? 0),
                proteinPer100g: Number(row.protein_g ?? 0),
                carbsPer100g: Number(row.carbs_g ?? 0),
                fatPer100g: Number(row.fat_g ?? 0),
                fiberPer100g: Number(row.fiber_g ?? 0),
              }))
            );
          }
        }
        if (audRes.status === "fulfilled" && Array.isArray(audRes.value?.events)) {
          setBackendLive(true);
          if (audRes.value.events.length > 0) {
            setAuditRows(audRes.value.events);
          }
        }
      });
    return () => {
      active = false;
    };
  }, []);

  const visibleFoods = useMemo(() => {
    const q = query.trim().toLowerCase();
    return foods.filter((item) => {
      const matchSource = sourceFilter === "Semua" || item.source === sourceFilter;
      const matchQuery =
        !q ||
        item.name.toLowerCase().includes(q) ||
        item.portionLabel.toLowerCase().includes(q);
      return matchSource && matchQuery;
    });
  }, [foods, query, sourceFilter]);

  useEffect(() => {
    if (!editing) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setEditing(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [editing]);

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    const savedItem = editing;
    setFoods((prev) => prev.map((f) => (f.id === savedItem.id ? savedItem : f)));
    setEditing(null);

    const uuidRe = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
    if (uuidRe.test(savedItem.id)) {
      const jwt = await getSupabaseAccessToken().catch(() => null);
      fetch(`${API_BASE_URL}/api/admin/nutrition/${savedItem.id}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          ...(jwt ? { Authorization: `Bearer ${jwt}` } : {}),
        },
        body: JSON.stringify({
          food_name: savedItem.name,
          source: savedItem.source === "MANUAL" ? "TKPI" : savedItem.source,
          kcal_per_100g: savedItem.kcalPer100g,
          protein_g: savedItem.proteinPer100g,
          carbs_g: savedItem.carbsPer100g,
          fat_g: savedItem.fatPer100g,
          fiber_g: savedItem.fiberPer100g,
        }),
      }).catch(() => {});
    }
  };

  return (
    <div className="min-h-screen text-[#112219] flex flex-col lg:flex-row">
      <AppShellSidebar
        variant="admin"
        activeId="admin"
        userSummary="Router jev-1.14 · Supabase & OpenWA"
      />

      <main className="flex-1 min-w-0 p-4 sm:p-8 max-w-7xl mx-auto w-full space-y-7">
        {/* Header */}
        <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            {backendLive ? (
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#EBF2EC] text-[#15803D] text-xs font-semibold mb-2">
                <CheckCircle2 size={13} />
                <span>Terhubung Live ke Backend &amp; Supabase</span>
              </div>
            ) : (
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#FEF3C7] text-[#92400E] text-xs font-semibold mb-2">
                <ShieldAlert size={13} />
                <span>Mode Fallback Lokal (Backend Tidak Aktif)</span>
              </div>
            )}
            <h1 className="font-editorial text-3xl sm:text-4xl font-normal text-[#112219]">
              Panel Admin & Dataset Gizi
            </h1>
            <p className="text-sm text-[#47554B] mt-1">
              Kelola bahan pangan TKPI/USDA, tinjau routing model jev-1.14, serta pantau
              kesehatan webhook OpenWA dan Google Calendar.
            </p>
          </div>

          <Link
            href="/app"
            className="min-h-[44px] px-5 rounded-full bg-white border border-[#E2EAE3] text-sm font-medium text-[#112219] hover:bg-[#F3F7F4] inline-flex items-center justify-center shrink-0"
          >
            Buka App Pengguna
          </Link>
        </header>

        {/* 4 KPI Cards */}
        <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[
            {
              label: "Entri Resep & TKPI (Simulasi)",
              value: "1.184",
              sub: `${foods.length} sampel aktif di editor`,
            },
            {
              label: "Query RAG 24 Jam (Simulasi)",
              value: "342",
              sub: "91% ditangani deterministik",
            },
            {
              label: "Uptime OpenWA & TG (Simulasi)",
              value: "99,2%",
              sub: openWaEnabled ? "Sesi webhook aktif" : "Sesi dijeda manual",
            },
            {
              label: "Latensi Rata-rata (Simulasi)",
              value: "1,4 dtk",
              sub: "Supabase pgvector + SQLite FTS5",
            },
          ].map((kpi) => (
            <div
              key={kpi.label}
              className="glass-card glass-hover rounded-[20px] p-5"
            >
              <p className="text-xs font-medium text-[#5C6B60]">{kpi.label}</p>
              <p className="font-editorial text-3xl text-[#112219] mt-1.5 tabular-nums">
                {kpi.value}
              </p>
              <p className="text-xs text-[#15803D] font-medium mt-1">{kpi.sub}</p>
            </div>
          ))}
        </section>

        {/* Main 7/5 Grid */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left 7 Cols: Nutrition Dataset Table */}
          <div
            id="dataset"
            className="lg:col-span-7 glass-card glass-hover rounded-[24px] p-6 space-y-5"
          >
            <div className="grid grid-cols-2 gap-3">
              <div className="glass-media relative h-24 rounded-2xl border border-white/80">
                <img
                  src="/images/hero-healthy-bowl.jpg"
                  alt="Sampel komposisi hidangan berbasis TKPI Kemenkes"
                  className="w-full h-full object-cover"
                />
                <span className="absolute bottom-2 left-2 px-2.5 py-0.5 rounded-full bg-white/80 backdrop-blur-md text-[10px] font-semibold text-[#112219]">
                  TKPI Kemenkes RI
                </span>
              </div>
              <div className="glass-media relative h-24 rounded-2xl border border-white/80">
                <img
                  src="/images/meal-prep-fresh.jpg"
                  alt="Referensi bahan pangan segar USDA dan OpenFoodFacts"
                  className="w-full h-full object-cover"
                />
                <span className="absolute bottom-2 left-2 px-2.5 py-0.5 rounded-full bg-white/80 backdrop-blur-md text-[10px] font-semibold text-[#15803D]">
                  USDA & OpenFoodFacts
                </span>
              </div>
            </div>
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h2 className="font-editorial text-2xl text-[#112219]">
                  Manajemen Dataset Nutrisi
                </h2>
                <p className="text-xs text-[#5C6B60]">
                  Klik &ldquo;Sunting&rdquo; untuk menguji pembaruan angka per 100g.
                </p>
              </div>
              <Seek
                width={210}
                value={query}
                onQueryChange={setQuery}
                placeholder="Filter nama/kategori..."
              />
            </div>

            <div className="flex flex-wrap gap-1.5">
              {SOURCE_FILTERS.map((src) => (
                <button
                  key={src}
                  type="button"
                  onClick={() => setSourceFilter(src)}
                  className={`min-h-[36px] px-3.5 rounded-full text-xs font-semibold transition-colors ${
                    sourceFilter === src
                      ? "bg-[#112219] text-white"
                      : "bg-[#F3F7F4] text-[#47554B] hover:text-[#112219]"
                  }`}
                >
                  {src}
                </button>
              ))}
            </div>

            {visibleFoods.length === 0 ? (
              <div className="p-8 rounded-2xl bg-[#F3F7F4] border border-dashed border-[#C7D8CB] text-center">
                <p className="font-editorial text-xl text-[#112219]">
                  Tidak ada bahan pangan cocok
                </p>
                <p className="text-xs text-[#5C6B60] mt-1 mb-4">
                  Ubah kata kunci pencarian atau setel ulang filter sumber data.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setQuery("");
                    setSourceFilter("Semua");
                  }}
                  className="min-h-[40px] px-4 rounded-xl bg-[#15803D] text-white text-xs font-semibold"
                >
                  Reset Filter
                </button>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-[#E2EAE3] text-[#5C6B60]">
                      <th className="py-2.5 pr-3 font-semibold">Bahan Pangan</th>
                      <th className="py-2.5 px-2 font-semibold">Energi</th>
                      <th className="py-2.5 px-2 font-semibold">P / K / L</th>
                      <th className="py-2.5 px-2 font-semibold">Sumber</th>
                      <th className="py-2.5 pl-2 font-semibold text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2EAE3]">
                    {visibleFoods.map((item) => (
                      <tr key={item.id} className="hover:bg-[#FAFCFA]">
                        <td className="py-3 pr-3">
                          <p className="font-semibold text-[#112219]">{item.name}</p>
                          <p className="text-[11px] text-[#5C6B60]">
                            {item.portionLabel} · {item.gramsDefault} g
                          </p>
                        </td>
                        <td className="py-3 px-2 font-semibold tabular-nums text-[#112219]">
                          {item.kcalPer100g} kkal
                        </td>
                        <td className="py-3 px-2 tabular-nums text-[#47554B]">
                          {item.proteinPer100g} / {item.carbsPer100g} / {item.fatPer100g} g
                        </td>
                        <td className="py-3 px-2">
                          <span className="px-2 py-0.5 rounded-full bg-[#EBF2EC] text-[#15803D] font-semibold">
                            {item.source}
                          </span>
                        </td>
                        <td className="py-3 pl-2 text-right">
                          <button
                            type="button"
                            onClick={() => setEditing({ ...item })}
                            className="min-h-[34px] px-3 rounded-lg border border-[#E2EAE3] bg-white hover:bg-[#F3F7F4] font-medium text-[#112219] inline-flex items-center gap-1"
                          >
                            <Pencil size={12} />
                            <span>Sunting</span>
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Right 5 Cols: jev Audit + OpenWA Session Controls */}
          <div id="audit" className="lg:col-span-5 space-y-6">
            {/* Orchestrator Audit */}
            <div className="glass-card glass-hover rounded-[24px] p-6 space-y-4">
              <div>
                <h2 className="font-editorial text-2xl text-[#112219]">
                  Audit Routing jev-1.14
                </h2>
                <p className="text-xs text-[#5C6B60]">
                  {backendLive
                    ? "Pemisahan tool deterministik dan LLM chat (log live)."
                    : "Pemisahan tool deterministik dan LLM chat (simulasi log)."}
                </p>
              </div>

              <div className="space-y-2.5">
                {auditRows.map((row) => (
                  <div
                    key={row.id}
                    className="p-3 rounded-xl bg-[#FAFCFA] border border-[#E2EAE3] flex items-center justify-between gap-2 text-xs"
                  >
                    <div>
                      <p className="font-mono font-semibold text-[#112219]">{row.tool}</p>
                      <p className="text-[11px] text-[#5C6B60]">{row.route}</p>
                    </div>
                    <div className="text-right shrink-0">
                      <span className="inline-block px-2 py-0.5 rounded-full bg-[#EBF2EC] text-[#15803D] font-semibold">
                        {row.status}
                      </span>
                      <p className="text-[11px] text-[#5C6B60] tabular-nums mt-0.5">
                        {row.latency}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* OpenWA & Calendar Controls */}
            <div className="glass-card glass-hover rounded-[24px] p-6 space-y-5">
              <h2 className="font-editorial text-2xl text-[#112219]">
                Kesehatan Integrasi Bot
              </h2>

              <div className="space-y-3">
                <div className="p-3.5 rounded-xl glass-well flex items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold text-[#112219]">Webhook OpenWA</p>
                    <p className="text-xs text-[#5C6B60]">
                      {openWaEnabled
                        ? "Menerima pesan WhatsApp aktif"
                        : "Antrean OpenWA dijeda"}
                    </p>
                  </div>
                  <Toggle
                    checked={openWaEnabled}
                    ariaLabel="Aktifkan atau jeda Webhook OpenWA"
                    onCheckedChange={setOpenWaEnabled}
                  />
                </div>

                <div className="p-3.5 rounded-xl glass-well flex items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold text-[#112219]">
                      Sinkronisasi Google Calendar
                    </p>
                    <p className="text-xs text-[#5C6B60]">
                      {calendarWebhookEnabled
                        ? "Pembaruan agenda makan aktif"
                        : "Pembaruan agenda ditahan"}
                    </p>
                  </div>
                  <Toggle
                    checked={calendarWebhookEnabled}
                    ariaLabel="Aktifkan atau jeda sinkronisasi Google Calendar"
                    onCheckedChange={setCalendarWebhookEnabled}
                  />
                </div>
              </div>

              <div className="pt-2 border-t border-[#E2EAE3] flex flex-col items-center gap-2">
                <SlideConfirm
                  width={310}
                  label="Geser restart sesi OpenWA"
                  doneLabel="Sesi Dimuat Ulang"
                  onConfirm={() => setRestartNotice(true)}
                />
                {restartNotice && (
                  <p className="text-xs font-medium text-[#15803D] flex items-center gap-1">
                    <Check size={14} />
                    <span>Simulasi restart sesi OpenWA selesai.</span>
                  </p>
                )}
              </div>
            </div>

            {/* Admin Notification Stack */}
            <div className="glass-card glass-hover rounded-[24px] p-6 flex flex-col items-center gap-3">
              <h2 className="font-editorial text-xl text-[#112219] self-start">
                Antrean Log Notifikasi
              </h2>
              <ToastStack
                items={[
                  {
                    kind: "success",
                    title: "Indeks TKPI sinkron",
                    body: "1.184 item tersedia pada FTS5 lokal.",
                  },
                  {
                    kind: "info",
                    title: "Sesi Telegram Bot aktif",
                    body: "Webhook polling berjalan stabil.",
                  },
                  {
                    kind: "warning",
                    title: "3 entri perlu review manual",
                    body: "Data kalori kategori camilan kemasan.",
                    action: "Periksa",
                  },
                ]}
              />
            </div>
          </div>
        </section>
      </main>

      {/* Edit Food Modal */}
      {editing && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#112219]/30 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-modal-title"
        >
          <div className="w-full max-w-md glass-modal rounded-[24px] p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 id="edit-modal-title" className="font-editorial text-2xl text-[#112219]">
                Sunting Nutrisi per 100 g
              </h3>
              <button
                type="button"
                onClick={() => setEditing(null)}
                aria-label="Tutup modal sunting"
                className="w-9 h-9 rounded-full border border-[#E2EAE3] flex items-center justify-center text-[#47554B]"
              >
                <X size={16} />
              </button>
            </div>

            <form onSubmit={handleSaveEdit} className="space-y-4">
              <div>
                <label htmlFor="edit-food-name" className="block text-xs font-semibold mb-1">
                  Nama Bahan Pangan
                </label>
                <input
                  id="edit-food-name"
                  type="text"
                  value={editing.name}
                  onChange={(e) => setEditing({ ...editing, name: e.target.value })}
                  className="w-full min-h-[42px] px-3 rounded-xl border border-[#E2EAE3] bg-[#FAFCFA] text-sm"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="edit-kcal" className="block text-xs font-semibold mb-1">
                    Energi (kkal)
                  </label>
                  <input
                    id="edit-kcal"
                    type="number"
                    min={0}
                    value={editing.kcalPer100g}
                    onChange={(e) =>
                      setEditing({
                        ...editing,
                        kcalPer100g: Math.max(0, Number(e.target.value) || 0),
                      })
                    }
                    className="w-full min-h-[42px] px-3 rounded-xl border border-[#E2EAE3] bg-[#FAFCFA] text-sm tabular-nums"
                  />
                </div>
                <div>
                  <label htmlFor="edit-protein" className="block text-xs font-semibold mb-1">
                    Protein (g)
                  </label>
                  <input
                    id="edit-protein"
                    type="number"
                    min={0}
                    step="0.1"
                    value={editing.proteinPer100g}
                    onChange={(e) =>
                      setEditing({
                        ...editing,
                        proteinPer100g: Math.max(0, Number(e.target.value) || 0),
                      })
                    }
                    className="w-full min-h-[42px] px-3 rounded-xl border border-[#E2EAE3] bg-[#FAFCFA] text-sm tabular-nums"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditing(null)}
                  className="min-h-[42px] px-4 rounded-xl border border-[#E2EAE3] text-xs font-semibold text-[#47554B]"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="min-h-[42px] px-5 rounded-xl bg-[#15803D] text-white text-xs font-semibold hover:bg-[#166534]"
                >
                  Simpan Perubahan
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
