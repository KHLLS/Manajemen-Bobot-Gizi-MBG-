"use client";

import { useEffect, useRef, useState } from "react";

type MetricDef = {
  target: number;
  suffix: string;
  label: string;
  sub: string;
};

const METRICS: MetricDef[] = [
  { target: 1146, suffix: "", label: "Pangan TKPI", sub: "Referensi gizi Indonesia" },
  { target: 10, suffix: "", label: "Tool Asisten AI", sub: "Profil, log, web & kalender" },
  { target: 50, suffix: " g", label: "Batas Gula WHO", sub: "Dipantau otomatis harian" },
  { target: 2000, suffix: " mg", label: "Batas Natrium WHO", sub: "Notifikasi batas aman garam" },
];

function AnimatedNumber({ target, suffix, started }: { target: number; suffix: string; started: boolean }) {
  const [val, setVal] = useState(0);

  useEffect(() => {
    if (!started) return;
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (mq.matches) {
      setVal(target);
      return;
    }

    const duration = 900;
    const startTime = performance.now();
    let rafId = 0;

    const tick = (now: number) => {
      const t = Math.min(1, (now - startTime) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      setVal(Math.round(target * eased));
      if (t < 1) rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [started, target]);

  return (
    <span className="tabular-nums">
      {val.toLocaleString("id-ID")}
      {suffix}
    </span>
  );
}

export function AnimatedMetricsBar() {
  const ref = useRef<HTMLDivElement | null>(null);
  const [started, setStarted] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const obs = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          setStarted(true);
          obs.disconnect();
        }
      },
      { threshold: 0.25 }
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  return (
    <section
      ref={ref}
      aria-label="Ringkasan data dan standar gizi MBG"
      className="py-10 sm:py-12 px-4 sm:px-6 max-w-6xl mx-auto"
    >
      <div className="glass-card rounded-[24px] px-6 py-7 grid grid-cols-2 lg:grid-cols-4 gap-6 divide-y lg:divide-y-0 lg:divide-x divide-[#DCE8DF]">
        {METRICS.map((item, idx) => (
          <div
            key={item.label}
            className={`text-center lg:text-left ${idx > 0 ? "pt-4 lg:pt-0 lg:pl-6" : ""}`}
          >
            <p className="font-editorial text-3xl sm:text-4xl text-[#15803D] leading-none">
              <AnimatedNumber target={item.target} suffix={item.suffix} started={started} />
            </p>
            <p className="text-xs sm:text-sm font-semibold text-[#112219] mt-2">
              {item.label}
            </p>
            <p className="text-[11px] text-[#5C6B60] mt-0.5">{item.sub}</p>
          </div>
        ))}
      </div>
    </section>
  );
}
