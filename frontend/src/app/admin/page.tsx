"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Check, CheckCircle2, Pencil, ShieldAlert, X } from "lucide-react";
import { AppShellSidebar } from "@/components/AppShellSidebar";
import { AdminAiConfigSection } from "@/components/AdminAiConfigSection";
import { Seek } from "@/components/bencho/seek/Seek";
import { SlideConfirm } from "@/components/bencho/slide-confirm/SlideConfirm";
import { ToastStack } from "@/components/bencho/toast-stack/ToastStack";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { DataTable, type DataTableColumn } from "@/components/ui/data-table";
import { EmptyState } from "@/components/ui/empty-state";
import { KpiCard } from "@/components/ui/kpi-card";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Switch } from "@/components/ui/switch";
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
              <p className="mb-2 inline-flex items-center gap-1.5 text-xs font-medium text-[#15803D]">
                <CheckCircle2 size={13} aria-hidden="true" />
                <span>Terhubung Live ke Backend & Supabase</span>
              </p>
            ) : (
              <p className="mb-2 inline-flex items-center gap-1.5 text-xs font-medium text-[#B45309]">
                <ShieldAlert size={13} aria-hidden="true" />
                <span>Mode Fallback Lokal (Backend Tidak Aktif)</span>
              </p>
            )}
            <h1 className="font-editorial text-3xl sm:text-4xl font-normal text-[#112219]">
              Panel Admin & Dataset Gizi
            </h1>
            <p className="text-sm text-[#47554B] mt-1">
              Kelola bahan pangan TKPI/USDA, tinjau routing model jev-1.14, serta pantau
              kesehatan webhook OpenWA dan Google Calendar.
            </p>
          </div>

          <Link href="/app" className="shrink-0">
            <Button variant="secondary" size="md">
              Buka App Pengguna
            </Button>
          </Link>
        </header>

        {/* 4 KPI Cards (adapted from hermesui KPI Board) */}
        <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <KpiCard
            label="Entri Resep & TKPI"
            value="1.184"
            sublabel={`${foods.length} sampel aktif di editor`}
            trendLabel="+3,2%"
            trendTone="success"
            sparkline={[1040, 1082, 1098, 1120, 1146, 1162, 1184]}
          />
          <KpiCard
            label="Query RAG 24 Jam"
            value="342"
            sublabel="91% ditangani deterministik"
            trendLabel="+14%"
            trendTone="success"
            sparkline={[180, 210, 255, 240, 290, 315, 342]}
          />
          <KpiCard
            label="Uptime OpenWA & TG"
            value="99,2%"
            sublabel={openWaEnabled ? "Sesi webhook aktif" : "Sesi dijeda manual"}
            trendLabel={openWaEnabled ? "Live" : "Dijeda"}
            trendTone={openWaEnabled ? "success" : "warning"}
            sparkline={[98.4, 99.0, 99.1, 98.9, 99.3, 99.2, 99.2]}
          />
          <KpiCard
            label="Latensi Rata-rata"
            value="1,4 dtk"
            sublabel="Supabase pgvector + SQLite FTS5"
            trendLabel="-8%"
            trendTone="info"
            sparkline={[1.9, 1.8, 1.7, 1.6, 1.5, 1.5, 1.4]}
          />
        </section>

        {/* AI Connection & Model Settings (AA Studio style) */}
        <AdminAiConfigSection apiBaseUrl={API_BASE_URL} />

        {/* Main 7/5 Grid */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left 7 Cols: Nutrition Dataset Table */}
          <Card
            id="dataset"
            className="lg:col-span-7 p-6 space-y-5"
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

            <SegmentedControl
              kind="radio"
              variant="tray"
              size="sm"
              value={sourceFilter}
              onChange={(v) => setSourceFilter(v as "Semua" | FoodSource)}
              options={SOURCE_FILTERS.map((src) => ({ value: src, label: src }))}
            />

            <DataTable
              rows={visibleFoods}
              rowKey={(item) => item.id}
              emptyState={
                <EmptyState
                  title="Tidak ada bahan pangan cocok"
                  text="Ubah kata kunci pencarian atau setel ulang filter sumber data."
                  action={
                    <Button
                      variant="primary"
                      size="sm"
                      onClick={() => {
                        setQuery("");
                        setSourceFilter("Semua");
                      }}
                    >
                      Reset Filter
                    </Button>
                  }
                />
              }
              columns={
                [
                  {
                    key: "name",
                    header: "Bahan Pangan",
                    cell: (item) => (
                      <div>
                        <p className="font-semibold text-[#112219]">{item.name}</p>
                        <p className="text-[11px] text-[#5C6B60]">
                          {item.portionLabel} · {item.gramsDefault} g
                        </p>
                      </div>
                    ),
                  },
                  {
                    key: "kcal",
                    header: "Energi",
                    cell: (item) => (
                      <span className="font-semibold tabular-nums text-[#112219]">
                        {item.kcalPer100g} kkal
                      </span>
                    ),
                  },
                  {
                    key: "macro",
                    header: "P / K / L",
                    cell: (item) => (
                      <span className="tabular-nums text-[#47554B]">
                        {item.proteinPer100g} / {item.carbsPer100g} / {item.fatPer100g} g
                      </span>
                    ),
                  },
                  {
                    key: "source",
                    header: "Sumber",
                    cell: (item) => (
                      <span className="text-xs font-medium text-[#47554B]">
                        {item.source}
                      </span>
                    ),
                  },
                  {
                    key: "action",
                    header: "Aksi",
                    align: "right",
                    cell: (item) => (
                      <Button
                        variant="secondary"
                        size="sm"
                        icon={<Pencil size={12} />}
                        onClick={() => setEditing({ ...item })}
                      >
                        Sunting
                      </Button>
                    ),
                  },
                ] satisfies DataTableColumn<FoodItem>[]
              }
            />
          </Card>

          {/* Right 5 Cols: jev Audit + OpenWA Session Controls */}
          <div id="audit" className="lg:col-span-5 space-y-6">
            {/* Orchestrator Audit */}
            <Card className="p-6 space-y-4">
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
                    className="p-3 rounded-xl bg-[#F7FBF8] border border-[#DCE8DF] flex items-center justify-between gap-2 text-xs"
                  >
                    <div>
                      <p className="font-mono font-semibold text-[#112219]">{row.tool}</p>
                      <p className="text-[11px] text-[#5C6B60]">{row.route}</p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="text-[11px] font-medium text-[#15803D]">
                        {row.status}
                      </p>
                      <p className="text-[11px] text-[#5C6B60] tabular-nums mt-0.5">
                        {row.latency}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </Card>

            {/* OpenWA & Calendar Controls */}
            <Card className="p-6 space-y-5">
              <h2 className="font-editorial text-2xl text-[#112219]">
                Kesehatan Integrasi Bot
              </h2>

              <div className="space-y-3">
                <div className="p-3.5 rounded-xl bg-[#F7FBF8] border border-[#DCE8DF] flex items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold text-[#112219]">Webhook OpenWA</p>
                    <p className="text-xs text-[#5C6B60]">
                      {openWaEnabled
                        ? "Menerima pesan WhatsApp aktif"
                        : "Antrean OpenWA dijeda"}
                    </p>
                  </div>
                  <Switch
                    checked={openWaEnabled}
                    aria-label="Aktifkan atau jeda Webhook OpenWA"
                    onChange={(e) => setOpenWaEnabled(e.target.checked)}
                  />
                </div>

                <div className="p-3.5 rounded-xl bg-[#F7FBF8] border border-[#DCE8DF] flex items-center justify-between gap-3">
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
                  <Switch
                    checked={calendarWebhookEnabled}
                    aria-label="Aktifkan atau jeda sinkronisasi Google Calendar"
                    onChange={(e) => setCalendarWebhookEnabled(e.target.checked)}
                  />
                </div>
              </div>

              <div className="pt-2 border-t border-[#DCE8DF] flex flex-col items-center gap-2">
                <SlideConfirm
                  width={310}
                  label="Geser restart sesi OpenWA"
                  doneLabel="Sesi Dimuat Ulang"
                  onConfirm={() => setRestartNotice(true)}
                />
                {restartNotice && (
                  <p className="inline-flex items-center gap-1.5 text-xs font-medium text-[#15803D]">
                    <Check size={12} aria-hidden="true" />
                    <span>Simulasi restart sesi OpenWA selesai.</span>
                  </p>
                )}
              </div>
            </Card>

            {/* Admin Notification Stack */}
            <Card className="p-6 flex flex-col items-center gap-3">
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
            </Card>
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
                <Button variant="secondary" size="md" onClick={() => setEditing(null)}>
                  Batal
                </Button>
                <Button type="submit" variant="primary" size="md">
                  Simpan Perubahan
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
