# MBG (Manajemen Bobot & Gizi)

**Implementing a Personal Nutrition Assistant (MBG) with LangChain, LangGraph, and Multi-Channel MCP Integration**

LINK : https://mbg-nutrition.vercel.app/

MBG adalah aplikasi asisten gizi dan diet pribadi berbasis web dan kanal pesan (*app-first* dengan pendamping chat). Pengguna memulai dengan menghitung kebutuhan energi dan makronutrien secara deterministik, mengelola asupan serta kebiasaan harian di dashboard web, dan menyinkronkan log maupun pengingat ke WhatsApp (OpenWA), Telegram, dan Google Calendar.

## Fitur Utama

- **Landing Page (`/`):** Pengenalan arsitektur MBG dengan panggung 3D interaktif, animasi canvas komet Bezier, demo bento (grafik makro, matriks anggaran porsi, pencarian pangan TKPI), dan panduan porsi seimbang.
- **Autentikasi (`/login`, `/auth/callback`):** Login Supabase Auth via **Google OAuth** dan **Email Magic Link**, dengan proteksi rute middleware untuk `/app` serta role `admin` pada `/admin`.
- **Kalkulator Kebutuhan Gizi (`/onboarding`):** Form 4 tahap di dalam App Shell (profil & radio gender, antropometri usia/BB/TB dengan generator rekomendasi IMT WHO Asia-Pasifik, aktivitas & tujuan diet, serta form pantangan kustom) yang menghitung BMR (Mifflin-St Jeor), TDEE, kalori, protein, karbohidrat, lemak, serat, dan air secara deterministik.
- **Workspace Harian (`/app`, `/app/jadwal`, `/app/asisten`):** Dashboard harian terintegrasi Supabase (`user_profiles`, `food_logs`, `nutrition_items`), halaman khusus Jadwal Makan & Google Calendar `Scrub`, serta halaman Asisten MBG terhubung FastAPI LangGraph + OTP `channel_links`.
- **Console Admin (`/admin`):** Manajemen dataset nutrisi dan audit webhook khusus akun ber-role `admin`.
- **Backend Core (`backend/`) & Bridge OpenWA (`services/openwa/`):** FastAPI server dengan 4 `@tool` LangChain eksplisit, `StateGraph` LangGraph (`jev-1.14` Input/Output Gate + `deepseek-v4.1-flash`), Channel Adapter (`WhatsAppAdapter`, `OpenWAAdapter`, `TelegramAdapter`), dan HTTP MCP endpoints (`/mcp/tools`, `/mcp/call`).

## Struktur Direktori

```text
Manajemen-Bobot-Gizi-MBG-/
├── frontend/          # Aplikasi web Next.js 15 (React 19, TypeScript, Tailwind CSS v4)
├── backend/           # Core backend Python (FastAPI, LangChain @tool, LangGraph, Supabase REST, MCP)
├── services/openwa/   # Bridge Node.js WhatsApp (@open-wa/wa-automate) ke /webhook/openwa
├── .env.example       # Template variabel lingkungan (salin menjadi .env)
└── .gitignore         # Mengecualikan .env, node_modules, .next, .venv, tests/, docs/, AGENTS.md
```

## Memulai Secara Lokal

1. Salin `.env.example` menjadi `.env` di root repo (serta `NEXT_PUBLIC_SUPABASE_*` & `NEXT_PUBLIC_API_URL` ke `frontend/.env.local`).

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

5. Buka `http://localhost:3000` di browser Anda.
