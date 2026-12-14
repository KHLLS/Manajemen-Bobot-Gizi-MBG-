# MBG (Manajemen Bobot & Gizi)

**Personal Nutrition & Weight Management Assistant with LangChain, LangGraph, Agent Memory v2, and Multi-Channel Integration**

Production Web: https://mbg-nutrition.vercel.app/

MBG adalah aplikasi asisten gizi dan diet pribadi berbasis web dan kanal pesan (*app-first* dengan pendamping chat). Pengguna menghitung kebutuhan energi dan makronutrien secara deterministik, mencatat asupan makanan (katalog TKPI/USDA/OFF, input teks multi-item bahasa alami, maupun upload foto), memantau batas gula/garam/serat WHO, serta menyinkronkan jadwal pengingat ke Google Calendar, WhatsApp (OpenWA), dan Telegram (`@Manajemen_Bobot_Gizi_bot`).

## Fitur Utama

- **Landing Page (`/`):** Pengenalan arsitektur MBG dengan panggung mobile interaktif, animasi canvas komet Bezier, demo bento (grafik makro, matriks anggaran porsi, pencarian pangan TKPI), dan panduan porsi seimbang.
- **Autentikasi (`/login`, `/auth/callback`):** Login Supabase Auth via **Google OAuth** dan **Tautan Masuk Email**, dengan proteksi rute middleware untuk `/app` serta role `admin` pada `/admin`.
- **Kalkulator Kebutuhan Gizi (`/onboarding`):** Form 4 tahap (profil & radio gender, antropometri usia/BB/TB dengan rekomendasi IMT WHO Asia-Pasifik, aktivitas & tujuan diet, serta form pantangan/alergi) yang menghitung BMR (Mifflin-St Jeor), TDEE, kalori, protein, karbohidrat, lemak, serat, dan air secara deterministik.
- **Workspace Harian (`/app`):**
  - Log makan harian terintegrasi Supabase (`food_logs`, `weight_logs`, `nutrition_items`) dengan input teks multi-item takaran rumah tangga Indonesia, upload foto makanan (`/api/nutrition/analyze-photo`), stepper porsi `1x`-`20x`, ubah waktu makan per item, serta panel detail gizi per makanan.
  - Tracking batas harian **WHO** (gula `25g`/`50g`, garam/natrium `2000 mg`, serat `25 g`) beserta banner peringatan dan notifikasi `ToastStack` live.
- **Jadwal Makan & Google Calendar (`/app/jadwal`):** Pengaturan jam pengingat harian dengan sinkronisasi Google Calendar OAuth2 (`/api/calendar/events`), yang juga dapat dipicu langsung dari chat asisten.
- **Asisten MBG & Tautan Kanal (`/app/asisten`):**
  - Chat LangGraph (`jev-1.14` Input Gate + `deepseek-v4.1-flash`) dengan **Agent Memory v2** (`rule`, `fact`, `episode`, deduplikasi, supersede, hapus permanen, anti-poisoning) dan riwayat `chat_messages` lintas Web, WhatsApp, dan Telegram.
  - Guardrail keamanan deterministik dan semantik (menolak diet ekstrem `< 1000 kkal/hari` / puasa ekstrem, kombinasi gagal ginjal + tinggi protein, bentrok alergen di output, kebocoran prompt internal, dan akses lintas user).
  - Generator OTP 6 digit untuk menautkan akun ke WhatsApp (`/webhook/openwa`) dan Telegram (`/webhook/telegram`, mendukung `/start <kode>`).
- **Console Admin (`/admin`):** Manajemen dataset nutrisi dan audit webhook khusus akun ber-role `admin`.
- **Backend Core (`backend/`) & Bridge OpenWA (`services/openwa/`):** FastAPI server dengan 8 `@tool` LangChain eksplisit (`hitung_kebutuhan_gizi`, `cari_nutrisi_pangan`, `cari_nutrisi_web`, `hitung_porsi_makan`, `jadwalkan_pengingat_kalender`, `catat_preferensi_user`, `lupakan_preferensi_user`, `catat_makan_harian`), `StateGraph` LangGraph, adapter `OpenWAAdapter` & `TelegramAdapter`, serta layanan `services/openwa/`.

## Struktur Direktori

```text
Manajemen-Bobot-Gizi-MBG-/
├── frontend/          # Aplikasi web Next.js 15 (React 19, TypeScript, Tailwind CSS v4)
├── backend/           # Core backend Python (FastAPI, LangChain @tool, LangGraph, Supabase REST)
│   └── sql/           # Migrasi SQL Supabase (002 s.d. 006)
├── services/openwa/   # Bridge Node.js WhatsApp (@open-wa/wa-automate) ke /webhook/openwa
├── tests/             # Unit & integration test suite pytest (lokal, di-ignore di .gitignore)
├── .env.example       # Template variabel lingkungan (salin menjadi .env)
└── .gitignore         # Mengecualikan .env, node_modules, .next, .venv, tests/, docs/, AGENTS.md
```

## Migrasi Database (Supabase SQL Editor)

Jalankan berkas di `backend/sql/` secara berurutan pada Supabase SQL Editor bila menyiapkan environment baru:
1. `002_hybrid_search_and_storage.sql` (pgvector + tsvector hybrid nutrition search & bucket foto)
2. `003_seed_tkpi_1146.sql` (seed katalog pangan TKPI)
3. `004_lock_profile_role.sql` (penguncian role admin profil)
4. `005_agent_memory_v2.sql` (memori `rule`/`fact`/`episode`, `chat_messages` dengan RLS, RPC `search_user_episodes`)
5. `006_who_micro_tracking.sql` (kolom `sugar_g`, `sodium_mg`, `fiber_g` pada `food_logs`)

## Memulai Secara Lokal

1. Salin `.env.example` menjadi `.env` di root repo (serta `NEXT_PUBLIC_SUPABASE_*` dan `NEXT_PUBLIC_API_URL` ke `frontend/.env.local`).

2. Jalankan Backend Python (`port 8000`):

   ```bash
   cd backend
   uv venv .venv
   uv pip install --python .venv/Scripts/python.exe -r requirements.txt
   .venv/Scripts/python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000
   ```

3. Jalankan Frontend Next.js (`port 3000`):

   ```bash
   cd frontend
   npm install
   npm run dev
   ```

4. *(Opsional)* Jalankan Bridge WhatsApp OpenWA:

   ```bash
   cd services/openwa
   cp .env.example .env
   npm install
   npm start
   ```

5. Jalankan Verifikasi Lokal:

   ```bash
   backend/.venv/Scripts/python.exe -m pytest tests -v
   cd frontend && npx tsc --noEmit
   ```

6. Buka `http://localhost:3000` di browser Anda.

## Sumber Dataset & Referensi

- **Dataset TKPI Indonesia (1.146 item pangan):** [intanypurbasari/food-nutrition](https://github.com/intanypurbasari/food-nutrition)
- **Referensi Nutrisi Tambahan & Pangan Kemasan:** [USDA FoodData Central](https://fdc.nal.usda.gov/) & [Open Food Facts](https://world.openfoodfacts.org/)
- **Standar Kebutuhan & Batas Gizi Harian:** [WHO Guideline: Sugars intake](https://www.who.int/publications/i/item/9789241549028), [WHO Sodium intake](https://www.who.int/news-room/fact-sheets/detail/salt-reduction), & Mifflin-St Jeor / IMT WHO Asia-Pasifik
- **Bridge WhatsApp (OpenWA):** [@open-wa/wa-automate](https://github.com/open-wa/wa-automate-nodejs) (`@open-wa/wa-automate` di [npm](https://www.npmjs.com/package/@open-wa/wa-automate))
- **Bot Telegram:** [Telegram Bot API](https://core.telegram.org/bots/api)
- **Sinkronisasi Jadwal:** [Google Calendar API v3](https://developers.google.com/calendar/api/v3/reference)
- **Orkestrasi Agent & Pencarian Web:** [LangGraph](https://github.com/langchain-ai/langgraph), [LangChain](https://github.com/langchain-ai/langchain), & [Tavily Search API](https://tavily.com/)
- **Database, Auth, & Vector Search:** [Supabase](https://supabase.com/) (`pgvector` + RLS)
