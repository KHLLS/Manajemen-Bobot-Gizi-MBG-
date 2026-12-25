"use client";

import { useEffect, useRef, useState } from "react";
import { Badge } from "@/components/ui/badge";

type MetricDef = {
  target: number;
  suffix: string;
  label: string;
  sub: string;
  badge: string;
};

const METRICS: MetricDef[] = [
  { target: 1146, suffix: "", label: "Pangan TKPI", sub: "Referensi gizi Indonesia", badge: "TKPI" },
  { target: 10, suffix: "", label: "Tool Asisten AI", sub: "Profil, log, web & kalender", badge: "AI" },
  { target: 50, suffix: " g", label: "Batas Gula WHO", sub: "Dipantau otomatis harian", badge: "WHO" },
  { target: 2000, suffix: " mg", label: "Batas Natrium WHO", sub: "Notifikasi batas aman garam", badge: "WHO" },
];

function AnimatedNumber({
  target,
  suffix,
  started,
}: {
  target: number;
  suffix: string;
  started: boolean;
}) {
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
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5 sm:gap-4">
        {METRICS.map((item) => (
          <div
            key={item.label}
            className="rounded-2xl bg-white border border-[#DCE8DF] shadow-[0_1px_2px_rgba(17,34,25,0.04),0_10px_28px_-18px_rgba(17,34,25,0.10)] px-5 py-5 flex flex-col justify-between gap-2.5 transition-colors hover:border-[#BDD3C3]"
          >
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-medium text-[#5C6B60]">{item.label}</p>
              <Badge tone="success" size="sm">
                {item.badge}
              </Badge>
            </div>
            <div>
              <p className="text-3xl sm:text-[34px] font-semibold tracking-[-0.03em] text-[#112219] leading-none">
                <AnimatedNumber target={item.target} suffix={item.suffix} started={started} />
              </p>
              <p className="text-[11px] text-[#5C6B60] mt-2">{item.sub}</p>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
