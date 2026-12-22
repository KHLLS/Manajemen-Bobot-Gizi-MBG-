"use client";

import { useEffect, useRef } from "react";
import type { BowlIngredientId } from "./BowlScene3D";

const FRAME_COUNT = 96;

function frameUrl(index: number): string {
  const num = String(Math.min(FRAME_COUNT, Math.max(1, index + 1))).padStart(3, "0");
  return `/hero-frames/frame_${num}.webp?v=2`;
}

// Normalized focus coordinates matching the real compartments in the final open frame (16:9)
const FOCUS_TARGETS: Record<BowlIngredientId, { x: number; y: number; zoom: number }> = {
  ayam: { x: 0.36, y: 0.49, zoom: 1.55 },
  nasi: { x: 0.50, y: 0.49, zoom: 1.55 },
  tempe_telur: { x: 0.50, y: 0.72, zoom: 1.55 },
  sayur: { x: 0.35, y: 0.72, zoom: 1.55 },
  buah: { x: 0.64, y: 0.58, zoom: 1.48 },
  susu: { x: 0.83, y: 0.36, zoom: 1.52 },
};

type HeroFrameSequenceProps = {
  scrollProgress: number;
  focusedSpot?: BowlIngredientId | null;
  className?: string;
};

export function HeroFrameSequence({
  scrollProgress,
  focusedSpot = null,
  className = "",
}: HeroFrameSequenceProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const imagesRef = useRef<(HTMLImageElement | null)[]>(new Array(FRAME_COUNT).fill(null));
  const targetProgressRef = useRef(scrollProgress);
  const currentProgressRef = useRef(scrollProgress);
  const lastDrawnFrameRef = useRef(-1);
  const focusRef = useRef<BowlIngredientId | null>(focusedSpot);

  useEffect(() => {
    targetProgressRef.current = Math.min(1, Math.max(0, scrollProgress));
  }, [scrollProgress]);

  useEffect(() => {
    focusRef.current = focusedSpot;
  }, [focusedSpot]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d", { alpha: true });
    if (!ctx) return;

    let disposed = false;
    let rafId = 0;

    // Draw using contain framing so the entire tray, lid, milk carton, and cutlery stay uncropped and sharp
    const drawImageContain = (img: HTMLImageElement) => {
      const cw = canvas.width;
      const ch = canvas.height;
      if (!cw || !ch || !img.naturalWidth || !img.naturalHeight) return;

      const imgRatio = img.naturalWidth / img.naturalHeight;
      const availW = cw * 0.92;
      const availH = ch * 0.86;
      let dw = availW;
      let dh = dw / imgRatio;
      if (dh > availH) {
        dh = availH;
        dw = dh * imgRatio;
      }

      const dx = (cw - dw) * 0.5;
      // Offset slightly down so the open stainless lid clears the floating navbar cleanly
      const dy = (ch - dh) * 0.5 + ch * 0.055;

      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";
      ctx.clearRect(0, 0, cw, ch);
      ctx.drawImage(img, dx, dy, dw, dh);
    };

    const findNearestLoaded = (idx: number): HTMLImageElement | null => {
      const imgs = imagesRef.current;
      const direct = imgs[idx];
      if (direct && direct.complete && direct.naturalWidth > 0) return direct;
      for (let offset = 1; offset < FRAME_COUNT; offset++) {
        const lo = idx - offset;
        if (lo >= 0 && imgs[lo]?.complete && imgs[lo]!.naturalWidth > 0) return imgs[lo]!;
        const hi = idx + offset;
        if (hi < FRAME_COUNT && imgs[hi]?.complete && imgs[hi]!.naturalWidth > 0) return imgs[hi]!;
      }
      return null;
    };

    const resize = () => {
      const parent = canvas.parentElement;
      if (!parent) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = parent.clientWidth || window.innerWidth;
      const h = parent.clientHeight || window.innerHeight;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      lastDrawnFrameRef.current = -1;
    };

    resize();
    const ro = new ResizeObserver(resize);
    if (canvas.parentElement) ro.observe(canvas.parentElement);

    const loadFrame = (idx: number) => {
      const img = new Image();
      img.decoding = "async";
      img.src = frameUrl(idx);
      img.onload = () => {
        if (disposed) return;
        if (idx === 0 && lastDrawnFrameRef.current === -1) {
          drawImageContain(img);
          lastDrawnFrameRef.current = 0;
        }
      };
      imagesRef.current[idx] = img;
    };

    loadFrame(0);
    for (let i = 4; i < FRAME_COUNT; i += 4) loadFrame(i);
    const fillTimer = window.setTimeout(() => {
      if (disposed) return;
      for (let i = 1; i < FRAME_COUNT; i++) {
        if (!imagesRef.current[i]) loadFrame(i);
      }
    }, 120);

    const animate = () => {
      rafId = requestAnimationFrame(animate);
      currentProgressRef.current += (targetProgressRef.current - currentProgressRef.current) * 0.14;

      const videoT = Math.min(1, Math.max(0, currentProgressRef.current / 0.46));
      const frameIdx = Math.min(FRAME_COUNT - 1, Math.max(0, Math.round(videoT * (FRAME_COUNT - 1))));

      if (frameIdx !== lastDrawnFrameRef.current) {
        const img = findNearestLoaded(frameIdx);
        if (img) {
          drawImageContain(img);
          lastDrawnFrameRef.current = frameIdx;
        }
      }
    };
    animate();

    return () => {
      disposed = true;
      window.clearTimeout(fillTimer);
      cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, []);

  const focus = focusedSpot ? FOCUS_TARGETS[focusedSpot] : null;
  const transformStyle = focus
    ? `scale(${focus.zoom}) translate3d(${(0.5 - focus.x) * 38}%, ${(0.5 - focus.y) * 38}%, 0)`
    : "scale(1) translate3d(0, 0, 0)";

  const edgeMaskStyle: React.CSSProperties = focus
    ? {}
    : {
        WebkitMaskImage:
          "radial-gradient(ellipse 78% 72% at 50% 55%, black 76%, transparent 100%)",
        maskImage:
          "radial-gradient(ellipse 78% 72% at 50% 55%, black 76%, transparent 100%)",
      };

  return (
    <div
      className={`relative w-full h-full overflow-hidden flex items-center justify-center ${className}`}
      aria-label="Animasi pembukaan ompreng gizi MBG yang mengikuti scroll halaman."
    >
      <canvas
        ref={canvasRef}
        className="w-full h-full block transition-transform duration-700 ease-out will-change-transform"
        style={{ transform: transformStyle, ...edgeMaskStyle }}
      />
    </div>
  );
}
