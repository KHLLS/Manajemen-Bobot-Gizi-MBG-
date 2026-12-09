import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "MBG | Manajemen Bobot & Gizi Berbasis Data Pangan Indonesia",
  description:
    "Manajemen Bobot & Gizi: hitung kebutuhan BMR dan TDEE secara deterministik, catat asupan pangan lokal TKPI dan USDA, serta sinkronkan jadwal makan ke Google Calendar.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="id">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Inter:wght@300;400;500;600;700&family=Newsreader:ital,opsz,wght@0,6..72,300..600;1,6..72,400&display=swap"
        />
      </head>
      <body>{children}</body>
    </html>
  );
}
