"use client";

import { useCallback, useEffect, useState } from "react";
import { ChevronDown, Lock, RefreshCw, ShieldAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { TextField } from "@/components/ui/text-field";
import { getSupabaseAccessToken } from "@/lib/supabase/data";

type ProviderMode = "opencode" | "direct" | "9router";

type AiSettings = {
  provider_mode: ProviderMode;
  base_url: string;
  model: string;
  guardrail_model: string;
  session_id: string;
  api_key_masked: string;
  api_key_configured: boolean;
  fallback_base_url: string;
  fallback_model: string;
  fallback_guardrail_model: string;
  embedding_model: string;
  fallback_api_key_masked: string;
  fallback_api_key_configured: boolean;
  tavily_api_key_masked: string;
  tavily_api_key_configured: boolean;
  storage_mode: "supabase" | "local_env" | "memory" | "preview";
};

const DEFAULT_SETTINGS: AiSettings = {
  provider_mode: "opencode",
  base_url: "https://opencode.ai/zen/go/v1",
  model: "glm-5.3-flash",
  guardrail_model: "jev-1.14",
  session_id: "mbg-nutrition-session",
  api_key_masked: "",
  api_key_configured: false,
  fallback_base_url: "",
  fallback_model: "muse-ember-1-0",
  fallback_guardrail_model: "jev-1-14",
  embedding_model: "qwen3-embedding-0.6b",
  fallback_api_key_masked: "",
  fallback_api_key_configured: false,
  tavily_api_key_masked: "",
  tavily_api_key_configured: false,
  storage_mode: "preview",
};

const PRESET_URLS: Record<ProviderMode, string> = {
  opencode: "https://opencode.ai/zen/go/v1",
  direct: "https://api.openai.com/v1",
  "9router": "http://localhost:20128/v1",
};

const STORAGE_LABEL: Record<AiSettings["storage_mode"], string> = {
  supabase: "Tersimpan di Supabase",
  local_env: "Tersimpan di .env lokal",
  memory: "Sementara (Memori)",
  preview: "Mode Pratinjau",
};

type BannerState = { ok: boolean; message: string } | null;

export function AdminAiConfigSection({ apiBaseUrl }: { apiBaseUrl: string }) {
  const [settings, setSettings] = useState<AiSettings>(DEFAULT_SETTINGS);
  const [loading, setLoading] = useState(true);
  const [live, setLive] = useState(false);
  const [loadNote, setLoadNote] = useState<string | null>(null);

  const [primaryKeyInput, setPrimaryKeyInput] = useState("");
  const [fallbackKeyInput, setFallbackKeyInput] = useState("");
  const [tavilyKeyInput, setTavilyKeyInput] = useState("");

  const [saving, setSaving] = useState(false);
  const [testingTarget, setTestingTarget] = useState<"primary" | "fallback" | null>(null);
  const [testBanner, setTestBanner] = useState<BannerState>(null);
  const [fallbackBanner, setFallbackBanner] = useState<BannerState>(null);
  const [saveBanner, setSaveBanner] = useState<BannerState>(null);

  const authHeaders = useCallback(async (json = false) => {
    const jwt = await getSupabaseAccessToken().catch(() => null);
    return {
      ...(json ? { "Content-Type": "application/json" } : {}),
      ...(jwt ? { Authorization: `Bearer ${jwt}` } : {}),
    };
  }, []);

  const loadSettings = useCallback(async () => {
    setLoading(true);
    setLoadNote(null);
    try {
      const headers = await authHeaders();
      const resp = await fetch(`${apiBaseUrl}/api/admin/ai-settings`, { headers });
      if (!resp.ok) {
        setLive(false);
        setLoadNote(
          resp.status === 401 || resp.status === 403
            ? "Login sebagai administrator diperlukan untuk membaca dan menyimpan konfigurasi AI."
            : "Backend belum dapat dijangkau. Menampilkan nilai default pratinjau."
        );
        return;
      }
      const data = (await resp.json()) as AiSettings;
      setSettings(data);
      setLive(true);
    } catch {
      setLive(false);
      setLoadNote("Backend belum aktif atau tidak terjangkau. Menampilkan nilai default pratinjau.");
    } finally {
      setLoading(false);
    }
  }, [apiBaseUrl, authHeaders]);

  useEffect(() => {
    loadSettings();
  }, [loadSettings]);

  const handleModeChange = (next: string) => {
    const mode = (next === "direct" || next === "9router" ? next : "opencode") as ProviderMode;
    setSettings((prev) => {
      const isKnownPreset = Object.values(PRESET_URLS).includes(prev.base_url.replace(/\/$/, ""));
      return {
        ...prev,
        provider_mode: mode,
        base_url: isKnownPreset || !prev.base_url ? PRESET_URLS[mode] : prev.base_url,
      };
    });
    setTestBanner(null);
  };

  const handleSave = async () => {
    setSaving(true);
    setSaveBanner(null);
    try {
      const headers = await authHeaders(true);
      const body: Record<string, string> = {
        provider_mode: settings.provider_mode,
        base_url: settings.base_url.trim(),
        model: settings.model.trim(),
        guardrail_model: settings.guardrail_model.trim(),
        session_id: settings.session_id.trim(),
        fallback_base_url: settings.fallback_base_url.trim(),
        fallback_model: settings.fallback_model.trim(),
        fallback_guardrail_model: settings.fallback_guardrail_model.trim(),
        embedding_model: settings.embedding_model.trim(),
      };
      if (primaryKeyInput.trim()) body.api_key = primaryKeyInput.trim();
      if (fallbackKeyInput.trim()) body.fallback_api_key = fallbackKeyInput.trim();
      if (tavilyKeyInput.trim()) body.tavily_api_key = tavilyKeyInput.trim();

      const resp = await fetch(`${apiBaseUrl}/api/admin/ai-settings`, {
        method: "PUT",
        headers,
        body: JSON.stringify(body),
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        setSaveBanner({
          ok: false,
          message: String(data?.detail || `Gagal menyimpan (${resp.status}).`),
        });
        return;
      }
      setSettings(data as AiSettings);
      setPrimaryKeyInput("");
      setFallbackKeyInput("");
      setTavilyKeyInput("");
      setLive(true);
      setLoadNote(null);
      setSaveBanner({ ok: true, message: "Pengaturan koneksi dan model AI berhasil disimpan." });
    } catch {
      setSaveBanner({
        ok: false,
        message: "Gagal menghubungi backend saat menyimpan pengaturan AI.",
      });
    } finally {
      setSaving(false);
    }
  };

  const handleTest = async (target: "primary" | "fallback") => {
    setTestingTarget(target);
    if (target === "primary") setTestBanner(null);
    else setFallbackBanner(null);

    try {
      const headers = await authHeaders(true);
      const body =
        target === "primary"
          ? {
              target,
              provider_mode: settings.provider_mode,
              base_url: settings.base_url.trim(),
              model: settings.model.trim(),
              ...(primaryKeyInput.trim() ? { api_key: primaryKeyInput.trim() } : {}),
            }
          : {
              target,
              base_url: settings.fallback_base_url.trim(),
              model: settings.fallback_model.trim(),
              ...(fallbackKeyInput.trim() ? { api_key: fallbackKeyInput.trim() } : {}),
            };

      const resp = await fetch(`${apiBaseUrl}/api/admin/ai-settings/test`, {
        method: "POST",
        headers,
        body: JSON.stringify(body),
      });
      const data = await resp.json().catch(() => ({}));
      const result: BannerState = resp.ok
        ? { ok: true, message: String(data?.message || "Koneksi berhasil.") }
        : { ok: false, message: String(data?.detail || `Tes koneksi gagal (${resp.status}).`) };

      if (target === "primary") setTestBanner(result);
      else setFallbackBanner(result);
    } catch {
      const err: BannerState = {
        ok: false,
        message: "Gagal terhubung ke backend untuk menjalankan tes koneksi.",
      };
      if (target === "primary") setTestBanner(err);
      else setFallbackBanner(err);
    } finally {
      setTestingTarget(null);
    }
  };

  return (
    <Card id="ai-config" className="p-6 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
        <div>
          <h2 className="font-editorial text-2xl text-[#112219]">
            Pengaturan Koneksi &amp; Model AI
          </h2>
          <p className="text-xs text-[#5C6B60] mt-1">
            Atur mode provider LLM, endpoint server AI, model utama, fallback, dan kunci API
            dengan penyamaran otomatis seperti di AA Studio.
          </p>
        </div>
        <span
          className={`text-xs font-medium shrink-0 ${
            loading ? "text-[#5C6B60]" : live ? "text-[#15803D]" : "text-[#B45309]"
          }`}
        >
          {loading ? "Memuat..." : live ? STORAGE_LABEL[settings.storage_mode] : "Mode Pratinjau"}
        </span>
      </div>

      {loadNote && (
        <div className="rounded-xl border border-[#DCE8DF] bg-[#F7FBF8] px-4 py-2.5 text-xs text-[#47554B] flex items-center gap-2">
          <ShieldAlert size={14} className="text-[#B45309] shrink-0" />
          <span>{loadNote}</span>
        </div>
      )}

      {/* Bagian 1: Layanan & Model AI Utama */}
      <section className="space-y-2">
        <h3 className="px-1 text-[11px] font-semibold uppercase tracking-[0.06em] text-[#5C6B60]">
          Layanan &amp; Model AI Utama
        </h3>
        <div className="divide-y divide-[#DCE8DF] border-y border-[#DCE8DF]">
          <div className="flex flex-wrap items-center justify-between gap-3 py-4">
            <div className="min-w-0">
              <p className="text-sm font-semibold text-[#112219]">Mode Layanan</p>
              <p className="text-xs text-[#5C6B60]">
                Pilih OpenCode Go, provider API langsung (OpenAI-compatible), atau router lokal 9router.
              </p>
            </div>
            <SegmentedControl
              kind="radio"
              variant="tray"
              size="sm"
              value={settings.provider_mode}
              onChange={handleModeChange}
              options={[
                { value: "opencode", label: "OpenCode Go" },
                { value: "direct", label: "Provider Langsung" },
                { value: "9router", label: "9router" },
              ]}
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 py-4">
            <div className="min-w-0">
              <p className="text-sm font-semibold text-[#112219]">Alamat Server AI Utama</p>
              <p className="text-xs text-[#5C6B60]">
                Endpoint kompatibel OpenAI untuk chat asisten gizi dan analisis foto makanan.
              </p>
            </div>
            <div className="w-full sm:w-[320px]">
              <TextField
                aria-label="Alamat server AI utama"
                value={settings.base_url}
                onChange={(e) => setSettings({ ...settings, base_url: e.target.value })}
                placeholder="https://opencode.ai/zen/go/v1"
                inputClassName="font-mono text-xs"
              />
            </div>
          </div>

          <div className="space-y-3 py-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-sm font-semibold text-[#112219]">Model Utama Chat &amp; Vision</p>
                <p className="text-xs text-[#5C6B60]">
                  Nama model utama yang dipakai asisten MBG saat menjawab dan menganalisis menu.
                </p>
              </div>
              <div className="flex w-full sm:w-auto items-center gap-2">
                <div className="flex-1 sm:w-[220px]">
                  <TextField
                    aria-label="Model utama chat dan vision"
                    value={settings.model}
                    onChange={(e) => setSettings({ ...settings, model: e.target.value })}
                    placeholder="glm-5.3-flash"
                    inputClassName="font-mono text-xs"
                  />
                </div>
                <Button
                  variant="secondary"
                  size="md"
                  disabled={saving || testingTarget !== null || !live}
                  onClick={() => handleTest("primary")}
                  className="shrink-0"
                >
                  {testingTarget === "primary" ? "Menguji..." : "Tes Koneksi"}
                </Button>
              </div>
            </div>
            {testBanner && (
              <div
                className={`rounded-xl border px-3 py-2 text-xs font-medium ${
                  testBanner.ok
                    ? "border-[#15803D]/25 bg-[#EBF5EE] text-[#15803D]"
                    : "border-[#B91C1C]/25 bg-[#FEF2F2] text-[#B91C1C]"
                }`}
              >
                {testBanner.message}
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 py-4">
            <div className="min-w-0">
              <p className="text-sm font-semibold text-[#112219]">Model Guardrail / Routing</p>
              <p className="text-xs text-[#5C6B60]">
                Model ringan untuk klasifikasi niat dan pemilihan tool deterministik.
              </p>
            </div>
            <div className="w-full sm:w-[260px]">
              <TextField
                aria-label="Model guardrail dan routing"
                value={settings.guardrail_model}
                onChange={(e) => setSettings({ ...settings, guardrail_model: e.target.value })}
                placeholder="jev-1.14"
                inputClassName="font-mono text-xs"
              />
            </div>
          </div>
        </div>
      </section>

      {/* Bagian 2: Fallback & Embedding (Collapsible) */}
      <details className="group rounded-xl border border-[#DCE8DF] bg-[#F7FBF8]/70 px-4 py-3">
        <summary className="cursor-pointer list-none flex items-center justify-between gap-2 text-xs font-semibold uppercase tracking-[0.06em] text-[#47554B]">
          <span>Fallback, Embedding RAG &amp; Session Header</span>
          <ChevronDown
            size={15}
            className="text-[#5C6B60] transition-transform group-open:rotate-180"
          />
        </summary>
        <div className="mt-3 divide-y divide-[#DCE8DF] border-t border-[#DCE8DF]">
          <div className="flex flex-wrap items-center justify-between gap-3 py-3.5">
            <div className="min-w-0">
              <p className="text-sm font-semibold text-[#112219]">Alamat Server Fallback</p>
              <p className="text-xs text-[#5C6B60]">
                Endpoint cadangan (misal Kenari) bila provider utama mengalami gangguan.
              </p>
            </div>
            <div className="w-full sm:w-[300px]">
              <TextField
                aria-label="Alamat server fallback"
                value={settings.fallback_base_url}
                onChange={(e) =>
                  setSettings({ ...settings, fallback_base_url: e.target.value })
                }
                placeholder="https://api.kenari.id/v1"
                inputClassName="font-mono text-xs"
              />
            </div>
          </div>

          <div className="space-y-3 py-3.5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-sm font-semibold text-[#112219]">Model Fallback Chat</p>
                <p className="text-xs text-[#5C6B60]">
                  Model cadangan yang otomatis dipakai saat request utama gagal.
                </p>
              </div>
              <div className="flex w-full sm:w-auto items-center gap-2">
                <div className="flex-1 sm:w-[210px]">
                  <TextField
                    aria-label="Model fallback chat"
                    value={settings.fallback_model}
                    onChange={(e) =>
                      setSettings({ ...settings, fallback_model: e.target.value })
                    }
                    placeholder="muse-ember-1-0"
                    inputClassName="font-mono text-xs"
                  />
                </div>
                <Button
                  variant="secondary"
                  size="md"
                  disabled={saving || testingTarget !== null || !live}
                  onClick={() => handleTest("fallback")}
                  className="shrink-0"
                >
                  {testingTarget === "fallback" ? "Menguji..." : "Tes Fallback"}
                </Button>
              </div>
            </div>
            {fallbackBanner && (
              <div
                className={`rounded-xl border px-3 py-2 text-xs font-medium ${
                  fallbackBanner.ok
                    ? "border-[#15803D]/25 bg-[#EBF5EE] text-[#15803D]"
                    : "border-[#B91C1C]/25 bg-[#FEF2F2] text-[#B91C1C]"
                }`}
              >
                {fallbackBanner.message}
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 py-3.5">
            <div className="min-w-0">
              <p className="text-sm font-semibold text-[#112219]">Model Fallback Guardrail</p>
              <p className="text-xs text-[#5C6B60]">Model routing cadangan untuk server fallback.</p>
            </div>
            <div className="w-full sm:w-[250px]">
              <TextField
                aria-label="Model fallback guardrail"
                value={settings.fallback_guardrail_model}
                onChange={(e) =>
                  setSettings({ ...settings, fallback_guardrail_model: e.target.value })
                }
                placeholder="jev-1-14"
                inputClassName="font-mono text-xs"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 py-3.5">
            <div className="min-w-0">
              <p className="text-sm font-semibold text-[#112219]">Model Embedding RAG</p>
              <p className="text-xs text-[#5C6B60]">
                Dipakai untuk pencarian vektor memori dan katalog TKPI di Supabase.
              </p>
            </div>
            <div className="w-full sm:w-[250px]">
              <TextField
                aria-label="Model embedding RAG"
                value={settings.embedding_model}
                onChange={(e) =>
                  setSettings({ ...settings, embedding_model: e.target.value })
                }
                placeholder="qwen3-embedding-0.6b"
                inputClassName="font-mono text-xs"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 py-3.5">
            <div className="min-w-0">
              <p className="text-sm font-semibold text-[#112219]">Session Header OpenCode</p>
              <p className="text-xs text-[#5C6B60]">
                Nilai header <code className="font-mono text-[11px]">x-opencode-session</code> khusus mode OpenCode Go.
              </p>
            </div>
            <div className="w-full sm:w-[250px]">
              <TextField
                aria-label="Session header OpenCode"
                value={settings.session_id}
                onChange={(e) => setSettings({ ...settings, session_id: e.target.value })}
                placeholder="mbg-nutrition-session"
                inputClassName="font-mono text-xs"
              />
            </div>
          </div>
        </div>
      </details>

      {/* Bagian 3: Kunci API Tersimpan */}
      <section className="space-y-2">
        <h3 className="px-1 text-[11px] font-semibold uppercase tracking-[0.06em] text-[#5C6B60]">
          Kunci API Tersimpan
        </h3>
        <div className="divide-y divide-[#DCE8DF] border-y border-[#DCE8DF]">
          {[
            {
              label: "API Key LLM Utama",
              configured: settings.api_key_configured,
              masked: settings.api_key_masked,
              value: primaryKeyInput,
              onChange: setPrimaryKeyInput,
              placeholder: settings.api_key_configured ? "Ganti API key utama..." : "sk-...",
              emptyHint: "Masukkan API key untuk provider utama.",
            },
            {
              label: "API Key Fallback (Kenari)",
              configured: settings.fallback_api_key_configured,
              masked: settings.fallback_api_key_masked,
              value: fallbackKeyInput,
              onChange: setFallbackKeyInput,
              placeholder: settings.fallback_api_key_configured
                ? "Ganti API key fallback..."
                : "sk-...",
              emptyHint: "Opsional: dipakai untuk fallback chat dan embedding RAG.",
            },
            {
              label: "API Key Tavily Web Search",
              configured: settings.tavily_api_key_configured,
              masked: settings.tavily_api_key_masked,
              value: tavilyKeyInput,
              onChange: setTavilyKeyInput,
              placeholder: settings.tavily_api_key_configured
                ? "Ganti API key Tavily..."
                : "tvly-...",
              emptyHint: "Opsional: pencarian nutrisi makanan bermerek dan resep di web.",
            },
          ].map((item) => (
            <div
              key={item.label}
              className="flex flex-wrap items-center justify-between gap-3 py-4"
            >
              <div className="min-w-0">
                <div className="flex flex-wrap items-baseline gap-2">
                  <p className="text-sm font-semibold text-[#112219]">{item.label}</p>
                  <span
                    className={`text-[11px] font-medium ${
                      item.configured ? "text-[#15803D]" : "text-[#5C6B60]"
                    }`}
                  >
                    {item.configured ? "Tersimpan" : "Belum diisi"}
                  </span>
                </div>
                <p className="text-xs text-[#5C6B60] mt-0.5">
                  {item.configured
                    ? `Aktif: ${item.masked}. Kosongkan kolom bila tidak ingin mengganti.`
                    : item.emptyHint}
                </p>
              </div>
              <div className="w-full sm:w-[280px]">
                <TextField
                  type="password"
                  aria-label={item.label}
                  value={item.value}
                  onChange={(e) => item.onChange(e.target.value)}
                  placeholder={item.placeholder}
                  inputClassName="font-mono text-xs"
                />
              </div>
            </div>
          ))}
          <div className="flex items-center gap-2 bg-[#F7FBF8] px-3 py-2.5 text-xs text-[#5C6B60]">
            <Lock size={13} className="shrink-0 text-[#15803D]" />
            <span>
              Semua API key disamarkan di layar, tidak pernah dikirim utuh ke browser, dan dienkripsi saat disimpan ke Supabase.
            </span>
          </div>
        </div>
      </section>

      {saveBanner && (
        <div
          className={`rounded-xl border px-3.5 py-2.5 text-xs font-medium ${
            saveBanner.ok
              ? "border-[#15803D]/25 bg-[#EBF5EE] text-[#15803D]"
              : "border-[#B91C1C]/25 bg-[#FEF2F2] text-[#B91C1C]"
          }`}
        >
          {saveBanner.message}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
        <Button
          variant="secondary"
          size="md"
          icon={<RefreshCw size={14} className={loading ? "animate-spin" : ""} />}
          disabled={loading || saving}
          onClick={loadSettings}
        >
          Muat Ulang
        </Button>
        <Button
          variant="primary"
          size="md"
          disabled={saving || testingTarget !== null || !live}
          onClick={handleSave}
        >
          {saving ? "Menyimpan..." : "Simpan Pengaturan AI"}
        </Button>
      </div>
    </Card>
  );
}
