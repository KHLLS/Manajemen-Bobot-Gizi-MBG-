"use client";

import { useEffect, useRef, useState } from "react";
import { CalendarCheck, Check, Droplets, Leaf, MessageCircle } from "lucide-react";

type PhoneTab = "chat" | "summary";

export function HeroMobileScene() {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const [tilt, setTilt] = useState({ rx: 3.5, ry: -5.5 });
  const [phoneTab, setPhoneTab] = useState<PhoneTab>("chat");
  const [waterMl, setWaterMl] = useState(1500);
  const [reducedMotion, setReducedMotion] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReducedMotion(mq.matches);
    const onChange = () => setReducedMotion(mq.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (reducedMotion) return;
    const el = stageRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const nx = (e.clientX - rect.left) / Math.max(1, rect.width) - 0.5;
    const ny = (e.clientY - rect.top) / Math.max(1, rect.height) - 0.5;
    setTilt({
      rx: Number((4 - ny * 6).toFixed(2)),
      ry: Number((-6 + nx * 8).toFixed(2)),
    });
  };

  const handlePointerLeave = () => {
    if (reducedMotion) return;
    setTilt({ rx: 3.5, ry: -5.5 });
  };

  return (
    <div
      ref={stageRef}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      className="relative w-full"
    >
      {/* Desktop 3D Perspective Stage (OpenWA geometry, MBG light botanical glass theme) */}
      <div
        className="hidden lg:block relative w-full max-w-[600px] h-[520px] mx-auto"
        style={{ perspective: "1200px" }}
      >
        <div
          className="relative w-full h-full transition-transform duration-300 ease-out"
          style={{
            transformStyle: "preserve-3d",
            transform: reducedMotion
              ? "none"
              : `rotateX(${tilt.rx}deg) rotateY(${tilt.ry}deg)`,
          }}
        >
          {/* Animated SVG Bezier Routes */}
          <svg
            viewBox="0 0 600 520"
            className="absolute inset-0 w-full h-full pointer-events-none"
            aria-hidden="true"
            style={{ transform: "translateZ(8px)" }}
          >
            {/* Card 1 -> Hub */}
            <path
              d="M 140 178 C 145 228, 192 254, 248 254"
              fill="none"
              stroke="rgba(21,128,61,0.18)"
              strokeWidth="2"
            />
            <path
              d="M 140 178 C 145 228, 192 254, 248 254"
              fill="none"
              stroke="#16A34A"
              strokeWidth="2.5"
              pathLength={1}
              className="mbg-route-comet"
            />

            {/* Hub -> Phone Top */}
            <path
              d="M 284 236 C 310 214, 326 186, 346 178"
              fill="none"
              stroke="rgba(21,128,61,0.18)"
              strokeWidth="2"
            />
            <path
              d="M 284 236 C 310 214, 326 186, 346 178"
              fill="none"
              stroke="#15803D"
              strokeWidth="2.5"
              pathLength={1}
              className="mbg-route-comet mbg-route-delay-1"
            />

            {/* Phone Bottom -> Hub */}
            <path
              d="M 346 336 C 324 328, 308 298, 284 274"
              fill="none"
              stroke="rgba(21,128,61,0.18)"
              strokeWidth="2"
            />
            <path
              d="M 346 336 C 324 328, 308 298, 284 274"
              fill="none"
              stroke="#16A34A"
              strokeWidth="2.5"
              pathLength={1}
              className="mbg-route-comet mbg-route-delay-2"
            />

            {/* Hub -> Card 2 */}
            <path
              d="M 248 268 C 196 274, 156 306, 146 344"
              fill="none"
              stroke="rgba(21,128,61,0.18)"
              strokeWidth="2"
            />
            <path
              d="M 248 268 C 196 274, 156 306, 146 344"
              fill="none"
              stroke="#15803D"
              strokeWidth="2.5"
              pathLength={1}
              className="mbg-route-comet mbg-route-delay-3"
            />
          </svg>

          {/* Floating Card Top-Left: Deterministic Target Telemetry */}
          <div
            className="absolute left-0 top-6 w-[218px] xl:w-[245px] glass-card glass-hover rounded-2xl p-4"
            style={{ transform: "translateZ(26px)" }}
          >
            <div className="flex items-center justify-between gap-2 pb-2.5 mb-2.5 border-b border-white/75">
              <div className="flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-[#C8DACB]" />
                <span className="w-2 h-2 rounded-full bg-[#C8DACB]" />
                <span className="w-2 h-2 rounded-full bg-[#C8DACB]" />
                <span className="ml-1 text-[11px] font-medium text-[#5C6B60]">
                  target-gizi.ts
                </span>
              </div>
              <span className="px-2 py-0.5 rounded-full bg-[#EBF2EC] text-[#15803D] text-[10px] font-semibold">
                Deterministik
              </span>
            </div>

            <div className="flex items-center gap-3">
              <div className="glass-media w-12 h-12 rounded-xl border border-white/85 shrink-0">
                <img
                  src="/images/hero-healthy-bowl.jpg"
                  alt="Mangkuk diet seimbang Indonesia"
                  className="w-full h-full object-cover"
                />
              </div>
              <div className="min-w-0">
                <p className="text-[11px] text-[#5C6B60] font-medium">
                  Anggaran Harian Aktif
                </p>
                <p className="font-editorial text-xl text-[#112219] tabular-nums leading-tight">
                  1.850 kkal
                </p>
                <p className="text-[11px] font-semibold text-[#15803D] tabular-nums">
                  Protein 139 g · Defisit Sehat
                </p>
              </div>
            </div>

            <div className="mt-3 h-1.5 rounded-full bg-[#EBF2EC] overflow-hidden">
              <div className="h-full w-[62%] rounded-full bg-[#15803D]" />
            </div>
          </div>

          {/* Center Medallion Hub */}
          <div
            data-mbg-hub="true"
            className="absolute left-[184px] xl:left-[208px] top-[214px] w-20 h-20 rounded-full glass-card flex flex-col items-center justify-center shadow-[0_18px_40px_rgba(21,128,61,0.22)] mbg-hub-pulse"
            style={{ transform: "translateZ(40px)" }}
          >
            <div className="w-8 h-8 rounded-full bg-[#15803D] text-white flex items-center justify-center shadow-[0_4px_14px_rgba(21,128,61,0.35)]">
              <Leaf size={16} strokeWidth={2.2} />
            </div>
            <span className="text-[10px] font-bold tracking-wider text-[#112219] mt-0.5">
              MBG
            </span>
          </div>

          {/* Floating Card Bottom-Left: OpenWA & Google Calendar Hook */}
          <div
            className="absolute left-0 bottom-6 w-[224px] xl:w-[252px] glass-card glass-hover rounded-2xl p-4"
            style={{ transform: "translateZ(22px)" }}
          >
            <div className="flex items-center justify-between gap-2 pb-2.5 mb-2.5 border-b border-white/75">
              <span className="text-[11px] font-semibold text-[#112219] flex items-center gap-1.5">
                <CalendarCheck size={13} className="text-[#15803D]" />
                <span>WhatsApp &amp; Google Calendar</span>
              </span>
              <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-[#15803D]">
                <span className="w-1.5 h-1.5 rounded-full bg-[#16A34A]" />
                Aktif
              </span>
            </div>
            <div className="space-y-1.5 text-[11px] font-mono text-[#24382C] bg-white/60 rounded-xl p-2.5 border border-white/80">
              <p className="text-[#15803D] font-semibold">event: meal_reminder.synced</p>
              <p className="truncate">menu: &quot;Dada Ayam + Nasi Merah&quot;</p>
              <p className="text-[#5C6B60] tabular-nums">
                jadwal: &quot;19:00 WIB&quot; · sisa_kalori: 713
              </p>
            </div>
          </div>

          {/* Right Smartphone Mockup */}
          <div
            className="absolute right-0 top-2 w-[234px] xl:w-[262px]"
            style={{ transform: "translateZ(34px)" }}
          >
            <PhoneFrame
              phoneTab={phoneTab}
              setPhoneTab={setPhoneTab}
              waterMl={waterMl}
              setWaterMl={setWaterMl}
            />
          </div>
        </div>
      </div>

      {/* Tablet & Mobile Clean Responsive Stack (zero absolute clipping, zero overflow) */}
      <div className="lg:hidden flex flex-col items-center gap-5 w-full">
        <div className="w-full max-w-[320px]">
          <PhoneFrame
            phoneTab={phoneTab}
            setPhoneTab={setPhoneTab}
            waterMl={waterMl}
            setWaterMl={setWaterMl}
          />
        </div>

        <div className="w-full grid grid-cols-1 sm:grid-cols-2 gap-3 max-w-xl">
          <div className="glass-card glass-hover rounded-2xl p-4 flex items-center gap-3">
            <div className="glass-media w-12 h-12 rounded-xl border border-white/85 shrink-0">
              <img
                src="/images/hero-healthy-bowl.jpg"
                alt="Mangkuk diet seimbang Indonesia"
                className="w-full h-full object-cover"
              />
            </div>
            <div>
              <p className="text-[11px] font-medium text-[#5C6B60]">Target Harian</p>
              <p className="font-editorial text-lg text-[#112219] tabular-nums">
                1.850 kkal · 139 g Protein
              </p>
            </div>
          </div>

          <div className="glass-card glass-hover rounded-2xl p-4 flex items-center gap-3">
            <span className="w-10 h-10 rounded-full bg-[#15803D] text-white flex items-center justify-center shrink-0">
              <CalendarCheck size={17} />
            </span>
            <div>
              <p className="text-[11px] font-medium text-[#5C6B60]">
                WhatsApp &amp; Google Calendar
              </p>
              <p className="text-xs font-semibold text-[#112219] tabular-nums">
                Pengingat makan malam 19:00 WIB
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function PhoneFrame({
  phoneTab,
  setPhoneTab,
  waterMl,
  setWaterMl,
}: {
  phoneTab: PhoneTab;
  setPhoneTab: (t: PhoneTab) => void;
  waterMl: number;
  setWaterMl: React.Dispatch<React.SetStateAction<number>>;
}) {
  return (
    <div className="rounded-[38px] p-2.5 bg-[#112219] shadow-[0_32px_70px_-20px_rgba(17,34,25,0.42)] border border-[#244432]">
      <div className="rounded-[30px] bg-[#EEF6F0] overflow-hidden border border-white/20">
        {/* Status Bar + Notch */}
        <div className="px-5 pt-2.5 pb-2 bg-white/75 backdrop-blur-md border-b border-white/80 flex items-center justify-between text-[11px] font-semibold text-[#112219]">
          <span className="tabular-nums">12:42</span>
          <span className="w-16 h-4 rounded-full bg-[#112219]" aria-hidden="true" />
          <span className="text-[#15803D]">WA · TG</span>
        </div>

        {/* App Header + Interactive Tab Switch */}
        <div className="px-4 py-3 bg-white/65 backdrop-blur-md border-b border-white/80 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="w-7 h-7 rounded-full bg-[#15803D] text-white flex items-center justify-center">
              <Leaf size={13} />
            </span>
            <div>
              <p className="text-xs font-bold text-[#112219] leading-none">
                Asisten MBG
              </p>
              <p className="text-[10px] text-[#15803D] font-medium mt-0.5">
                Online · TKPI Ready
              </p>
            </div>
          </div>

          <div
            className="p-0.5 rounded-full bg-[#EBF2EC] flex items-center text-[10px] font-semibold"
            role="tablist"
            aria-label="Mode pratinjau ponsel"
          >
            <button
              type="button"
              role="tab"
              aria-selected={phoneTab === "chat"}
              onClick={() => setPhoneTab("chat")}
              className={`min-h-[28px] px-2.5 rounded-full whitespace-nowrap transition-colors ${
                phoneTab === "chat"
                  ? "bg-[#112219] text-white"
                  : "text-[#47554B]"
              }`}
            >
              Chat WA
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={phoneTab === "summary"}
              onClick={() => setPhoneTab("summary")}
              className={`min-h-[28px] px-2.5 rounded-full whitespace-nowrap transition-colors ${
                phoneTab === "summary"
                  ? "bg-[#112219] text-white"
                  : "text-[#47554B]"
              }`}
            >
              Ringkas
            </button>
          </div>
        </div>

        {/* Phone Body */}
        {phoneTab === "chat" ? (
          <div className="p-3.5 space-y-2.5 min-h-[320px] flex flex-col justify-between bg-gradient-to-b from-[#EEF6F0] to-[#E6F2E9]">
            <div className="space-y-2.5">
              {/* User message */}
              <div className="ml-8 p-2.5 rounded-2xl rounded-tr-sm bg-[#15803D] text-white text-[11px] leading-snug shadow-xs">
                <p>Barusan makan siang nasi merah 150g + dada ayam bakar + tempe bacem.</p>
                <p className="text-[9px] text-white/75 text-right mt-1 tabular-nums">
                  12:40
                </p>
              </div>

              {/* Assistant reply card with food image */}
              <div className="mr-4 p-2.5 rounded-2xl rounded-tl-sm bg-white/88 backdrop-blur-md border border-white text-[#112219] text-[11px] leading-snug shadow-xs space-y-2">
                <div className="flex items-center gap-2">
                  <img
                    src="/images/meal-siang-nusantara.jpg"
                    alt="Porsi makan siang seimbang"
                    className="w-10 h-10 rounded-lg object-cover shrink-0"
                  />
                  <div>
                    <p className="font-semibold text-[#112219]">
                      Tercatat via TKPI (363 kkal)
                    </p>
                    <p className="text-[10px] text-[#15803D] font-semibold tabular-nums">
                      P 41g · K 36g · L 6g
                    </p>
                  </div>
                </div>
                <p className="text-[10px] text-[#47554B] tabular-nums">
                  Sisa anggaran hari ini <strong>713 kkal</strong>. Rekomendasi malam:
                  ikan kembung bakar + sayur asem.
                </p>
                <div className="flex items-center gap-1 text-[9px] font-semibold text-[#15803D]">
                  <Check size={11} />
                  <span>Pengingat 19:00 WIB disinkron ke Calendar</span>
                </div>
              </div>
            </div>

            {/* Bottom Quick Bar */}
            <div className="px-3 py-2 rounded-full bg-white/85 border border-white flex items-center justify-between text-[11px] text-[#5C6B60]">
              <span className="truncate">Ketik log atau foto makanan...</span>
              <span className="w-6 h-6 rounded-full bg-[#15803D] text-white flex items-center justify-center shrink-0">
                <MessageCircle size={12} />
              </span>
            </div>
          </div>
        ) : (
          <div className="p-4 space-y-3.5 min-h-[320px] flex flex-col justify-between bg-gradient-to-b from-[#EEF6F0] to-[#E6F2E9]">
            <div className="space-y-3">
              <div className="p-3.5 rounded-2xl bg-white/85 border border-white text-center">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-[#5C6B60]">
                  Kalori Terpakai Hari Ini
                </p>
                <p className="font-editorial text-3xl text-[#112219] mt-0.5 tabular-nums">
                  1.078 <span className="text-sm font-sans text-[#5C6B60]">/ 1.850</span>
                </p>
                <div className="mt-2.5 h-2 rounded-full bg-[#EBF2EC] overflow-hidden">
                  <div className="h-full w-[58%] rounded-full bg-[#15803D]" />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2 text-center">
                {[
                  { label: "Protein", val: "79/139g" },
                  { label: "Karbo", val: "114/193g" },
                  { label: "Lemak", val: "35/54g" },
                ].map((m) => (
                  <div
                    key={m.label}
                    className="p-2 rounded-xl bg-white/80 border border-white text-[10px]"
                  >
                    <p className="text-[#5C6B60]">{m.label}</p>
                    <p className="font-bold text-[#112219] tabular-nums mt-0.5">
                      {m.val}
                    </p>
                  </div>
                ))}
              </div>
            </div>

            <div className="p-3 rounded-2xl bg-white/88 border border-white flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Droplets size={15} className="text-[#15803D]" />
                <div className="text-[11px]">
                  <p className="font-bold text-[#112219] tabular-nums">
                    {(waterMl / 1000).toFixed(2)} L
                  </p>
                  <p className="text-[10px] text-[#5C6B60]">Air putih</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setWaterMl((w) => w + 250)}
                className="min-h-[34px] px-3 rounded-xl bg-[#15803D] text-white text-[11px] font-semibold hover:bg-[#166534]"
              >
                +250 ml
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
