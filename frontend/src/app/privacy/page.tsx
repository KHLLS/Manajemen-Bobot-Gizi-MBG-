import type { Metadata } from "next";
import { LegalPage } from "@/components/LegalPage";

export const metadata: Metadata = {
  title: "Kebijakan Privasi | MBG",
  description: "Kebijakan privasi aplikasi MBG (Manajemen Bobot & Gizi).",
};

const CONTACT_EMAIL = "kahlilsakhaa27@gmail.com";

export default function PrivacyPage() {
  return (
    <LegalPage
      eyebrow="Legal"
      title="Kebijakan Privasi MBG"
      updated="10 Desember 2026"
      intro="MBG (Manajemen Bobot & Gizi) adalah asisten gizi personal yang tersedia di https://mbg-nutrition.vercel.app. Halaman ini menjelaskan data apa yang kami kumpulkan, untuk apa data dipakai, dan bagaimana Anda dapat mengendalikannya."
      sections={[
        {
          title: "Data yang kami kumpulkan",
          body: (
            <ul className="list-disc pl-5 space-y-1">
              <li>Akun: alamat email, nama, dan foto profil dasar dari akun Google atau email yang Anda gunakan untuk masuk.</li>
              <li>Profil gizi: nama panggilan, jenis kelamin, usia, berat badan, tinggi badan, tingkat aktivitas, tujuan diet, dan pantangan atau alergi yang Anda isi.</li>
              <li>Catatan harian: log makanan, berat badan, foto makanan yang Anda unggah, serta preferensi dan kebiasaan makan yang dipelajari asisten dari percakapan.</li>
              <li>Tautan kanal: identitas pengirim WhatsApp atau Telegram yang Anda tautkan dengan kode OTP.</li>
            </ul>
          ),
        },
        {
          title: "Cara kami menggunakan data",
          body: (
            <ul className="list-disc pl-5 space-y-1">
              <li>Menghitung kebutuhan kalori dan makronutrien, mencatat asupan, dan memberi saran menu yang sesuai profil Anda.</li>
              <li>Menganalisis teks atau foto makanan untuk memperkirakan kandungan gizi.</li>
              <li>Mengingat selera dan kebiasaan Anda agar saran berikutnya lebih personal.</li>
              <li>Mengirim pengingat jadwal makan lewat WhatsApp, Telegram, atau Google Calendar bila Anda mengaktifkannya.</li>
            </ul>
          ),
        },
        {
          title: "Penggunaan data Google dan Google Calendar",
          body: (
            <>
              <p>
                Masuk dengan Google hanya meminta profil dasar (nama, email, foto). Izin Google Calendar
                (<code className="font-mono text-xs">calendar.events</code>) diminta terpisah dan hanya bila Anda memilih
                menghubungkan kalender di menu Jadwal.
              </p>
              <p>
                Izin ini digunakan semata-mata untuk membuat acara pengingat makan di kalender Anda atas permintaan Anda.
                Kami tidak membaca, mengubah, atau menghapus acara lain, dan tidak membagikan data kalender kepada pihak mana pun.
              </p>
              <p>
                Penggunaan dan transfer informasi yang diterima dari API Google oleh MBG mematuhi{" "}
                <a
                  href="https://developers.google.com/terms/api-services-user-data-policy"
                  className="underline text-[#15803D]"
                  rel="noopener noreferrer"
                  target="_blank"
                >
                  Kebijakan Data Pengguna Layanan API Google
                </a>
                , termasuk persyaratan Penggunaan Terbatas (Limited Use). Data Google tidak dipakai untuk iklan dan tidak
                digunakan untuk melatih model AI umum.
              </p>
            </>
          ),
        },
        {
          title: "Pemrosesan oleh pihak ketiga",
          body: (
            <p>
              Agar layanan berjalan, data yang diperlukan diproses oleh penyedia infrastruktur dan AI: Supabase (autentikasi dan basis
              data), Vercel dan Railway (hosting), penyedia model bahasa untuk menjawab pertanyaan gizi, serta layanan pencarian web untuk
              mencari informasi gizi makanan yang tidak ada di katalog. Pesan dan foto dikirim hanya sebatas yang dibutuhkan untuk
              menjawab permintaan Anda. Kami tidak menjual data pribadi Anda.
            </p>
          ),
        },
        {
          title: "Penyimpanan dan keamanan",
          body: (
            <p>
              Data disimpan di basis data dengan pembatasan akses per pengguna (row level security), sehingga akun Anda hanya dapat
              membaca data milik Anda sendiri. Foto makanan disimpan pada penyimpanan privat. Komunikasi memakai HTTPS. Tidak ada
              sistem yang sepenuhnya bebas risiko, tetapi kami menerapkan kontrol akses, pembatasan laju, dan validasi unggahan.
            </p>
          ),
        },
        {
          title: "Hak dan kendali Anda",
          body: (
            <ul className="list-disc pl-5 space-y-1">
              <li>Anda dapat mengubah profil dan menghapus catatan makan serta memori yang tersimpan langsung di aplikasi.</li>
              <li>Anda dapat mencabut akses MBG ke Google Calendar kapan saja di pengaturan akun Google Anda (Keamanan, Akses pihak ketiga).</li>
              <li>
                Untuk meminta penghapusan akun beserta seluruh datanya, kirim email ke{" "}
                <a href={`mailto:${CONTACT_EMAIL}`} className="underline text-[#15803D]">{CONTACT_EMAIL}</a>.
                Permintaan diproses dalam waktu wajar.
              </li>
            </ul>
          ),
        },
        {
          title: "Catatan kesehatan",
          body: (
            <p>
              MBG memberikan estimasi edukatif dan bukan nasihat medis. Untuk kondisi medis khusus, konsultasikan dengan dokter atau
              ahli gizi klinis.
            </p>
          ),
        },
        {
          title: "Perubahan kebijakan dan kontak",
          body: (
            <p>
              Kebijakan ini dapat diperbarui dan tanggal pembaruan akan diubah di bagian atas halaman. Pertanyaan tentang privasi dapat
              dikirim ke{" "}
              <a href={`mailto:${CONTACT_EMAIL}`} className="underline text-[#15803D]">{CONTACT_EMAIL}</a>.
            </p>
          ),
        },
      ]}
    />
  );
}
