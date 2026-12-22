"use client";

import { useEffect, useRef } from "react";
import type { BowlIngredientId } from "./BowlScene3D";

const CLIP_COUNT = 50;

type ClipSide = "left" | "right";

function clipFrameUrl(side: ClipSide, index: number): string {
  const num = String(Math.min(CLIP_COUNT, Math.max(1, index + 1))).padStart(3, "0");
  return side === "left"
    ? `/hero-clip-left/frame_${num}.webp`
    : `/hero-clip-right/frame_${num}.webp`;
}

const INGREDIENT_SIDE: Record<BowlIngredientId, ClipSide> = {
  ayam: "left",
  sayur: "left",
  tempe_telur: "left",
  nasi: "right",
  buah: "right",
  susu: "right",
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
  const leftImagesRef = useRef<(HTMLImageElement | null)[]>(new Array(CLIP_COUNT).fill(null));
  const rightImagesRef = useRef<(HTMLImageElement | null)[]>(new Array(CLIP_COUNT).fill(null));

  // Signed timeline position: -1.0 = full LEFT close-up, 0.0 = wide CENTER overview, +1.0 = full RIGHT close-up
  const targetPosRef = useRef(0);
  const currentPosRef = useRef(0);
  const lastKeyRef = useRef("");
  const scrollRef = useRef(scrollProgress);
  const focusRef = useRef<BowlIngredientId | null>(focusedSpot);

  useEffect(() => {
    scrollRef.current = Math.min(1, Math.max(0, scrollProgress));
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

    // Contain framing keeps tray, upright lid, milk carton, spoon & fork completely sharp and clear of navbar
    const drawImageContain = (img: HTMLImageElement) => {
      const cw = canvas.width;
      const ch = canvas.height;
      if (!cw || !ch || !img.naturalWidth || !img.naturalHeight) return;

      const imgRatio = img.naturalWidth / img.naturalHeight;
      const availW = cw * 0.94;
      const availH = ch * 0.88;
      let dw = availW;
      let dh = dw / imgRatio;
      if (dh > availH) {
        dh = availH;
        dw = dh * imgRatio;
      }

      const dx = (cw - dw) * 0.5;
      const dy = (ch - dh) * 0.5 + ch * 0.045;

      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";
      ctx.clearRect(0, 0, cw, ch);
      ctx.drawImage(img, dx, dy, dw, dh);
    };

    const findNearestLoaded = (side: ClipSide, idx: number): HTMLImageElement | null => {
      const arr = side === "left" ? leftImagesRef.current : rightImagesRef.current;
      const direct = arr[idx];
      if (direct && direct.complete && direct.naturalWidth > 0) return direct;
      for (let offset = 1; offset < CLIP_COUNT; offset++) {
        const lo = idx - offset;
        if (lo >= 0 && arr[lo]?.complete && arr[lo]!.naturalWidth > 0) return arr[lo]!;
        const hi = idx + offset;
        if (hi < CLIP_COUNT && arr[hi]?.complete && arr[hi]!.naturalWidth > 0) return arr[hi]!;
      }
      // Fallback to frame 0 of the opposite clip (both share the exact same starting wide frame)
      const other = side === "left" ? rightImagesRef.current[0] : leftImagesRef.current[0];
      return other && other.complete && other.naturalWidth > 0 ? other : null;
    };

    const resize = () => {
      const parent = canvas.parentElement;
      if (!parent) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = parent.clientWidth || window.innerWidth;
      const h = parent.clientHeight || window.innerHeight;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      lastKeyRef.current = "";
    };

    resize();
    const ro = new ResizeObserver(resize);
    if (canvas.parentElement) ro.observe(canvas.parentElement);

    const loadFrame = (side: ClipSide, idx: number) => {
      const arr = side === "left" ? leftImagesRef.current : rightImagesRef.current;
      if (arr[idx]) return;
      const img = new Image();
      img.decoding = "async";
      img.src = clipFrameUrl(side, idx);
      img.onload = () => {
        if (disposed) return;
        if (side === "left" && idx === 0 && lastKeyRef.current === "") {
          drawImageContain(img);
          lastKeyRef.current = "left:0";
        }
      };
      arr[idx] = img;
    };

    // Instant first paint + keyframe preloading, then fill in the rest seamlessly
    loadFrame("left", 0);
    loadFrame("right", 0);
    for (let i = 5; i < CLIP_COUNT; i += 5) {
      loadFrame("left", i);
      loadFrame("right", i);
    }
    const fillTimer = window.setTimeout(() => {
      if (disposed) return;
      for (let i = 1; i < CLIP_COUNT; i++) {
        loadFrame("left", i);
        loadFrame("right", i);
      }
    }, 120);

    const computeScrollTarget = (p: number): number => {
      // Smooth continuous cinema rail:
      // 0.00 -> 0.22: calm wide hero
      // 0.22 -> 0.42: glides softly to LEFT side (showcase Ayam, Sayur, Tempe/Telur)
      // 0.42 -> 0.56: sweeps back through wide center
      // 0.56 -> 0.78: glides softly to RIGHT side (showcase Nasi, Buah, Susu UHT)
      // 0.78 -> 1.00: settles back to wide closing hero
      if (p < 0.12) return 0;
      if (p < 0.32) return -Math.sin(((p - 0.12) / 0.20) * (Math.PI / 2)) * 0.85;
      if (p < 0.50) return -Math.cos(((p - 0.32) / 0.18) * (Math.PI / 2)) * 0.85;
      if (p < 0.68) return Math.sin(((p - 0.50) / 0.18) * (Math.PI / 2)) * 0.85;
      if (p < 0.88) return Math.cos(((p - 0.68) / 0.20) * (Math.PI / 2)) * 0.85;
      return 0;
    };

    const animate = () => {
      rafId = requestAnimationFrame(animate);

      const activeId = focusRef.current;
      if (activeId) {
        targetPosRef.current = INGREDIENT_SIDE[activeId] === "left" ? -1 : 1;
      } else {
        targetPosRef.current = computeScrollTarget(scrollRef.current);
      }

      // Smooth damped interpolation like a physical cinema dolly
      const speed = activeId ? 0.085 : 0.11;
      currentPosRef.current += (targetPosRef.current - currentPosRef.current) * speed;

      const side: ClipSide = currentPosRef.current < 0 ? "left" : "right";
      const t = Math.min(1, Math.abs(currentPosRef.current));
      const frameIdx = Math.min(CLIP_COUNT - 1, Math.max(0, Math.round(t * (CLIP_COUNT - 1))));
      const key = `${side}:${frameIdx}`;

      if (key !== lastKeyRef.current) {
        const img = findNearestLoaded(side, frameIdx);
        if (img) {
          drawImageContain(img);
          lastKeyRef.current = key;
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

  const edgeMaskStyle: React.CSSProperties = {
    WebkitMaskImage:
      "radial-gradient(ellipse 84% 78% at 50% 54%, black 78%, transparent 100%)",
    maskImage:
      "radial-gradient(ellipse 84% 78% at 50% 54%, black 78%, transparent 100%)",
  };

  return (
    <div
      className={`relative w-full h-full overflow-hidden flex items-center justify-center ${className}`}
      aria-label="Animasi sinematik ompreng gizi MBG yang mengikuti scroll dan pindah sudut kamera saat memilih sekat."
    >
      <canvas
        ref={canvasRef}
        className="w-full h-full block"
        style={edgeMaskStyle}
      />
    </div>
  );
}
