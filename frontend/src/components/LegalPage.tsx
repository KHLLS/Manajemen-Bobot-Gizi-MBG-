import type { ReactNode } from "react";
import Link from "next/link";
import { PrismNav } from "@/components/PrismNav";

export interface LegalSection {
  title: string;
  body: ReactNode;
}

export function LegalPage({
  eyebrow,
  title,
  updated,
  intro,
  sections,
}: {
  eyebrow: string;
  title: string;
  updated: string;
  intro: string;
  sections: LegalSection[];
}) {
  return (
    <div className="min-h-screen flex flex-col">
      <PrismNav />
      <main className="flex-1 pt-28 pb-16 px-4 sm:px-6">
        <article className="max-w-3xl mx-auto glass-card rounded-3xl p-6 sm:p-10">
          <p className="text-xs font-semibold uppercase tracking-wider text-[#15803D]">{eyebrow}</p>
          <h1 className="font-editorial text-3xl sm:text-4xl text-[#112219] mt-1 leading-tight">{title}</h1>
          <p className="text-xs text-[#5C6B60] mt-2">Terakhir diperbarui: {updated}</p>
          <p className="text-sm text-[#47554B] leading-relaxed mt-5">{intro}</p>

          <div className="mt-8 space-y-7">
            {sections.map((section, idx) => (
              <section key={section.title}>
                <h2 className="font-editorial text-xl text-[#112219]">
                  {idx + 1}. {section.title}
                </h2>
                <div className="mt-2 space-y-2 text-sm text-[#47554B] leading-relaxed">{section.body}</div>
              </section>
            ))}
          </div>

          <div className="mt-10 pt-5 border-t border-[#E2EAE3] flex flex-wrap gap-x-5 gap-y-2 text-xs text-[#5C6B60]">
            <Link href="/" className="hover:text-[#15803D]">Beranda</Link>
            <Link href="/privacy" className="hover:text-[#15803D]">Kebijakan Privasi</Link>
            <Link href="/terms" className="hover:text-[#15803D]">Syarat Layanan</Link>
          </div>
        </article>
      </main>
    </div>
  );
}
