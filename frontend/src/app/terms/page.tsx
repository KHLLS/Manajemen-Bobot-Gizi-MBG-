import type { Metadata } from "next";
import { LegalPage } from "@/components/LegalPage";

export const metadata: Metadata = {
  title: "Syarat Layanan | MBG",
  description: "Syarat dan ketentuan penggunaan aplikasi MBG (Manajemen Bobot & Gizi).",
};

const CONTACT_EMAIL = "kahlilsakhaa27@gmail.com";

export default function TermsPage() {
  return (
    <LegalPage
      eyebrow="Legal"
      title="Syarat Layanan MBG"
      updated="10 Desember 2026"
      intro="Dengan membuat akun atau menggunakan MBG (Manajemen Bobot & Gizi) di https://mbg-nutrition.vercel.app, Anda menyetujui syarat berikut. Jika tidak setuju, mohon hentikan penggunaan layanan."
      sections={[
        {
          title: "Tentang layanan",
          body: (
            <p>
              MBG adalah asisten gizi personal yang menghitung kebutuhan kalori dan makronutrien, mencatat asupan makan, menganalisis
              makanan dari teks atau foto, serta mengirim pengingat jadwal makan lewat aplikasi web, WhatsApp, Telegram, dan Google
              Calendar.
            </p>
          ),
        },
        {
          title: "Bukan nasihat medis",
          body: (
            <p>
              Seluruh angka dan saran bersifat estimasi edukatif. MBG bukan pengganti dokter atau ahli gizi. Jika Anda memiliki kondisi
              medis (misalnya diabetes, penyakit ginjal, hamil, atau menyusui), konsultasikan rencana makan Anda dengan tenaga kesehatan
              sebelum menerapkannya. Hasil analisis foto dan jawaban AI dapat keliru, sehingga mohon periksa kembali bila akurasi penting.
            </p>
          ),
        },
        {
          title: "Akun dan keamanan",
          body: (
            <ul className="list-disc pl-5 space-y-1">
              <li>Anda bertanggung jawab atas aktivitas pada akun Anda dan atas kerahasiaan akses login.</li>
              <li>Informasi yang Anda isi harus benar sejauh yang Anda ketahui.</li>
              <li>Layanan ditujukan bagi pengguna berusia 15 tahun ke atas.</li>
            </ul>
          ),
        },
        {
          title: "Penggunaan yang dilarang",
          body: (
            <ul className="list-disc pl-5 space-y-1">
              <li>Mencoba menembus, menguji celah tanpa izin, atau mengganggu layanan dan akun pengguna lain.</li>
              <li>Mengunggah konten yang melanggar hukum, mengandung malware, atau bukan foto makanan.</li>
              <li>Menyalahgunakan asisten untuk tujuan di luar pengelolaan gizi, atau mengotomatisasi permintaan secara berlebihan.</li>
            </ul>
          ),
        },
        {
          title: "Integrasi Google Calendar, WhatsApp, dan Telegram",
          body: (
            <p>
              Integrasi bersifat opsional dan hanya aktif setelah Anda menghubungkannya. Anda dapat memutuskan koneksi kapan saja.
              Pengingat bergantung pada layanan pihak ketiga, sehingga keterlambatan atau kegagalan pengiriman dapat terjadi di luar
              kendali kami.
            </p>
          ),
        },
        {
          title: "Konten dan data Anda",
          body: (
            <p>
              Anda tetap memiliki data yang Anda masukkan. Anda memberi MBG izin terbatas untuk memproses data tersebut semata-mata
              untuk menjalankan layanan, sebagaimana dijelaskan pada Kebijakan Privasi.
            </p>
          ),
        },
        {
          title: "Ketersediaan dan batas tanggung jawab",
          body: (
            <p>
              Layanan disediakan apa adanya tanpa jaminan ketersediaan terus-menerus atau bebas kesalahan. Sejauh diizinkan hukum, kami
              tidak bertanggung jawab atas kerugian tidak langsung akibat penggunaan atau ketidakmampuan menggunakan layanan, termasuk
              keputusan diet yang diambil berdasarkan estimasi aplikasi.
            </p>
          ),
        },
        {
          title: "Penangguhan dan penghentian",
          body: (
            <p>
              Kami dapat membatasi atau menangguhkan akun yang melanggar syarat ini. Anda dapat berhenti kapan saja dan meminta
              penghapusan akun lewat email di bawah.
            </p>
          ),
        },
        {
          title: "Perubahan syarat dan kontak",
          body: (
            <p>
              Syarat ini dapat diperbarui dan penggunaan berkelanjutan berarti Anda menerima versi terbaru. Pertanyaan dapat dikirim ke{" "}
              <a href={`mailto:${CONTACT_EMAIL}`} className="underline text-[#15803D]">{CONTACT_EMAIL}</a>.
            </p>
          ),
        },
      ]}
    />
  );
}
