"use client";

import { useEffect, useRef, useState } from "react";

export type GreenEyeTrackerProps = {
  size?: number;
  className?: string;
  showOnlineDot?: boolean;
};

/**
 * Interactive cursor-tracking Eye Tracker emblem in MBG green sage palette
 * (#15803D -> #0F766E gradient body, glossy white eyes, emerald-dark pupils).
 */
export function GreenEyeTracker({
  size = 56,
  className = "",
  showOnlineDot = false,
}: GreenEyeTrackerProps) {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [blink, setBlink] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (mq.matches) return;

    const maxMove = Math.max(2, size * 0.068);
    const onPointerMove = (e: PointerEvent) => {
      const el = rootRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const cx = rect.left + rect.width * 0.5;
      const cy = rect.top + rect.height * 0.5;
      const dx = e.clientX - cx;
      const dy = e.clientY - cy;
      const dist = Math.hypot(dx, dy) || 1;
      const factor = Math.min(1, dist / 160);
      setOffset({
        x: (dx / dist) * maxMove * factor,
        y: (dy / dist) * maxMove * factor,
      });
    };

    window.addEventListener("pointermove", onPointerMove, { passive: true });
    return () => window.removeEventListener("pointermove", onPointerMove);
  }, [size]);

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (mq.matches) return;

    const id = window.setInterval(() => {
      setBlink(true);
      window.setTimeout(() => setBlink(false), 140);
    }, 4200);
    return () => window.clearInterval(id);
  }, []);

  const eyeW = Math.round(size * 0.28);
  const eyeH = Math.round(size * 0.34);
  const pupilSize = Math.round(size * 0.145);
  const gap = Math.round(size * 0.10);

  return (
    <div
      ref={rootRef}
      style={{ width: size, height: size }}
      className={`relative shrink-0 rounded-[28%] bg-gradient-to-br from-[#15803D] to-[#0F766E] flex items-center justify-center shadow-[0_6px_18px_-4px_rgba(21,128,61,0.42)] select-none ${className}`}
      aria-hidden="true"
    >
      <div className="flex items-center" style={{ gap }}>
        {[0, 1].map((eyeIdx) => (
          <div
            key={eyeIdx}
            style={{
              width: eyeW,
              height: eyeH,
              transform: blink ? "scaleY(0.12)" : "scaleY(1)",
            }}
            className="rounded-full bg-white flex items-center justify-center overflow-hidden transition-transform duration-100 shadow-inner"
          >
            <div
              style={{
                width: pupilSize,
                height: pupilSize,
                transform: `translate3d(${offset.x.toFixed(1)}px, ${offset.y.toFixed(1)}px, 0)`,
              }}
              className="rounded-full bg-[#0F2A1C] relative transition-transform duration-75 ease-out"
            >
              <span
                style={{
                  width: Math.max(2, Math.round(pupilSize * 0.34)),
                  height: Math.max(2, Math.round(pupilSize * 0.34)),
                }}
                className="block rounded-full bg-white/90 absolute top-[18%] right-[16%]"
              />
            </div>
          </div>
        ))}
      </div>

      {showOnlineDot && (
        <span
          style={{
            width: Math.max(9, Math.round(size * 0.22)),
            height: Math.max(9, Math.round(size * 0.22)),
          }}
          className="absolute -bottom-0.5 -right-0.5 rounded-full bg-[#22C55E] ring-2 ring-white"
        />
      )}
    </div>
  );
}
