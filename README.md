# MBG (Manajemen Bobot & Gizi)

**Implementing a Personal Nutrition Assistant (MBG) with LangChain, LangGraph, and Multi-Channel MCP Integration**

MBG adalah aplikasi asisten gizi dan diet pribadi berbasis web dan kanal pesan (*app-first* dengan pendamping chat). Pengguna memulai dengan menghitung kebutuhan energi dan makronutrien secara deterministik, mengelola asupan serta kebiasaan harian di dashboard web, dan menyinkronkan log maupun pengingat ke WhatsApp (OpenWA), Telegram, dan Google Calendar.

## Fitur Utama

- **Landing Page (`/`):** Pengenalan arsitektur MBG dengan panggung 3D interaktif, animasi canvas komet Bezier, demo bento (grafik makro, matriks anggaran porsi, pencarian pangan TKPI, pengatur jam pengingat), dan panduan porsi seimbang.
- **Kalkulator Kebutuhan Gizi (`/onboarding`):** Form 4 tahap (profil & radio gender, antropometri usia/BB/TB dengan generator rekomendasi IMT WHO Asia-Pasifik, aktivitas & tujuan diet, serta form pantangan kustom) yang menghitung BMR (Mifflin-St Jeor), TDEE, kalori, protein, karbohidrat, lemak, serat, dan air secara deterministik.
- **Dashboard Diet Harian (`/app`):** Pelacakan asupan kalori harian, komposisi makro & hidrasi, tren 20 hari, pencarian bahan pangan TKPI, checklist kebiasaan harian, panel asisten gizi, dan pengingat Google Calendar.
- **Console Admin (`/admin`):** Manajemen dataset nutrisi (TKPI Kemenkes, USDA, Open Food Facts), audit metrik routing model `jev-1.14`, dan kontrol sakelar webhook OpenWA serta Google Calendar.

## Struktur Direktori

```text
Manajemen-Bobot-Gizi-MBG-/
├── frontend/          # Aplikasi web Next.js 15 (React 19, TypeScript, Tailwind CSS v4)
├── .env.example       # Template variabel lingkungan (salin menjadi .env)
└── .gitignore         # Mengecualikan .env, node_modules, .next, serta docs/ dan AGENTS.md lokal
```

## Memulai Secara Lokal

1. Salin template environment menjadi `.env` dan lengkapi kunci lokal Anda:

   ```bash
   cp .env.example .env
   ```

2. Jalankan antarmuka frontend Next.js:

   ```bash
   cd frontend
   npm install
   npm run dev
   ```

3. Buka `http://localhost:3000` di browser Anda.
