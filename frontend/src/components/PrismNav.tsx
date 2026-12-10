"use client";

import Link from "next/link";
import { useState } from "react";
import { Leaf, Menu, X } from "lucide-react";

const NAV_LINKS = [
  { href: "/#beranda", label: "Beranda" },
  { href: "/#fitur", label: "Fitur" },
  { href: "/#tentang", label: "Tentang" },
  { href: "/#kontak", label: "Kontak" },
];

export function PrismNav({ activeHref }: { activeHref?: string }) {
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <header className="fixed top-4 left-0 right-0 z-50 px-4 pointer-events-none">
      <div className="max-w-5xl mx-auto pointer-events-auto">
        <nav
          aria-label="Navigasi utama"
          className="h-14 px-3 sm:px-4 rounded-full glass-nav flex items-center justify-between gap-3"
        >
          <Link
            href="/"
            className="flex items-center gap-2.5 pl-1 pr-2 py-1 rounded-full hover:bg-[#F3F7F4] transition-colors"
          >
            <span className="w-8 h-8 rounded-full bg-[#15803D] text-white flex items-center justify-center shadow-[0_2px_8px_rgba(21,128,61,0.28)]">
              <Leaf size={16} strokeWidth={2.2} aria-hidden="true" />
            </span>
            <span className="font-editorial text-lg font-medium tracking-tight text-[#112219]">
              MBG
            </span>
            <span className="hidden sm:inline text-xs font-medium text-[#5C6B60] border-l border-[#E2EAE3] pl-2">
              Manajemen Bobot &amp; Gizi
            </span>
          </Link>

          <div className="hidden md:flex items-center gap-1">
            {NAV_LINKS.map((item) => {
              const active = activeHref === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`px-3.5 py-2 rounded-full text-sm font-medium transition-colors ${
                    active
                      ? "bg-[#EBF2EC] text-[#112219]"
                      : "text-[#47554B] hover:text-[#112219] hover:bg-[#F3F7F4]"
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
          </div>

          <div className="flex items-center gap-2">
            <Link
              href="/login"
              className={`hidden sm:inline-flex items-center justify-center min-h-[40px] px-3.5 py-2 rounded-full text-sm font-medium transition-colors ${
                activeHref === "/login"
                  ? "bg-[#EBF2EC] text-[#112219]"
                  : "text-[#47554B] hover:text-[#112219] hover:bg-[#F3F7F4]"
              }`}
            >
              Masuk
            </Link>
            <Link
              href="/login?next=/onboarding"
              className="hidden sm:inline-flex items-center justify-center min-h-[40px] px-4 py-2 rounded-full bg-[#15803D] text-white text-sm font-medium hover:bg-[#166534] transition-colors shadow-[0_2px_10px_rgba(21,128,61,0.25)]"
            >
              Daftar
            </Link>

            <button
              type="button"
              onClick={() => setMobileOpen((v) => !v)}
              aria-label={mobileOpen ? "Tutup menu" : "Buka menu"}
              aria-expanded={mobileOpen}
              className="md:hidden w-11 h-11 rounded-full border border-[#E2EAE3] bg-[#F3F7F4] text-[#112219] flex items-center justify-center"
            >
              {mobileOpen ? <X size={18} /> : <Menu size={18} />}
            </button>
          </div>
        </nav>

        {mobileOpen && (
          <div className="md:hidden mt-2 rounded-2xl glass-card p-3 flex flex-col gap-1">
            {NAV_LINKS.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMobileOpen(false)}
                className="min-h-[44px] px-4 rounded-xl flex items-center text-sm font-medium text-[#112219] hover:bg-[#F3F7F4]"
              >
                {item.label}
              </Link>
            ))}
            <Link
              href="/login"
              onClick={() => setMobileOpen(false)}
              className="min-h-[44px] px-4 rounded-xl flex items-center text-sm font-medium text-[#112219] hover:bg-[#F3F7F4]"
            >
              Masuk dengan Google
            </Link>
            <Link
              href="/login?next=/onboarding"
              onClick={() => setMobileOpen(false)}
              className="mt-1 min-h-[44px] px-4 rounded-xl bg-[#15803D] text-white text-sm font-medium flex items-center justify-center"
            >
              Daftar
            </Link>
          </div>
        )}
      </div>
    </header>
  );
}
