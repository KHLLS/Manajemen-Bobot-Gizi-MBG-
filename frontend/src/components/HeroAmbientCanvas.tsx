"use client";

import { useEffect, useRef } from "react";

type BezierCurve = {
  x0: number;
  y0: number;
  cx1: number;
  cy1: number;
  cx2: number;
  cy2: number;
  x1: number;
  y1: number;
  alpha: number;
  width: number;
};

type CometParticle = {
  curveIndex: number;
  t: number;
  speed: number;
  length: number;
  color: string;
  radius: number;
};

function cubicAt(p0: number, p1: number, p2: number, p3: number, t: number): number {
  const u = 1 - t;
  return (
    u * u * u * p0 +
    3 * u * u * t * p1 +
    3 * u * t * t * p2 +
    t * t * t * p3
  );
}

export function HeroAmbientCanvas() {
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const glowRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const wrap = wrapRef.current;
    const canvas = canvasRef.current;
    if (!wrap || !canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    let reduced = mq.matches;
    const onMqChange = () => {
      reduced = mq.matches;
    };
    mq.addEventListener("change", onMqChange);

    let width = 0;
    let height = 0;
    let dpr = 1;
    let curves: BezierCurve[] = [];
    let particles: CometParticle[] = [];

    const buildScene = () => {
      const rect = wrap.getBoundingClientRect();
      width = Math.max(320, Math.round(rect.width));
      height = Math.max(420, Math.round(rect.height));
      dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const isDesktop = width >= 1024;
      const hubEl = wrap.parentElement?.querySelector<HTMLElement>("[data-mbg-hub]");
      let hubX = isDesktop ? width * 0.67 : width * 0.5;
      let hubY = isDesktop ? height * 0.52 : height * 0.62;
      if (hubEl) {
        const hubRect = hubEl.getBoundingClientRect();
        if (hubRect.width > 0) {
          hubX = hubRect.left - rect.left + hubRect.width / 2;
          hubY = hubRect.top - rect.top + hubRect.height / 2;
        }
      }

      const generated: BezierCurve[] = [];
      const count = 20;

      for (let i = 0; i < count; i++) {
        const fromLeft = i < 12;
        const frac = fromLeft ? i / 11 : (i - 12) / 7;
        const x0 = fromLeft ? -40 : width + 40;
        const y0 = fromLeft
          ? height * (0.04 + frac * 0.94)
          : height * (0.08 + frac * 0.86);

        const spread = (frac - 0.5) * height * 0.36;
        const cx1 = fromLeft ? width * (0.22 + (i % 3) * 0.06) : width * 0.88;
        const cy1 = y0 + spread * 0.35;
        const cx2 = fromLeft ? hubX - width * 0.14 : hubX + width * 0.12;
        const cy2 = hubY - spread * 0.25;

        generated.push({
          x0,
          y0,
          cx1,
          cy1,
          cx2,
          cy2,
          x1: hubX,
          y1: hubY + (frac - 0.5) * 28,
          alpha: i % 3 === 0 ? 0.17 : 0.1,
          width: i % 4 === 0 ? 1.5 : 1,
        });
      }

      curves = generated;
      const palette = ["#15803D", "#16A34A", "#22C55E", "#65A30D"];
      particles = Array.from({ length: 34 }, (_, idx) => ({
        curveIndex: idx % curves.length,
        t: (idx * 0.19) % 1,
        speed: 0.0016 + (idx % 5) * 0.00045,
        length: 0.08 + (idx % 4) * 0.025,
        color: palette[idx % palette.length],
        radius: idx % 3 === 0 ? 2.4 : 1.7,
      }));
    };

    const drawFrame = (advance: boolean) => {
      ctx.clearRect(0, 0, width, height);

      // Base structural Bezier filaments
      for (let i = 0; i < curves.length; i++) {
        const c = curves[i];
        ctx.beginPath();
        ctx.moveTo(c.x0, c.y0);
        ctx.bezierCurveTo(c.cx1, c.cy1, c.cx2, c.cy2, c.x1, c.y1);
        ctx.strokeStyle = `rgba(21, 128, 61, ${c.alpha})`;
        ctx.lineWidth = c.width;
        ctx.stroke();
      }

      // Moving emerald comets & head sparks
      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];
        if (advance) {
          p.t += p.speed;
          if (p.t > 1 + p.length) {
            p.t = -0.05;
          }
        }

        const c = curves[p.curveIndex];
        if (!c) continue;
        const headT = Math.min(1, Math.max(0, p.t));
        const tailT = Math.min(1, Math.max(0, p.t - p.length));
        if (headT <= tailT) continue;

        const steps = 10;
        const hx = cubicAt(c.x0, c.cx1, c.cx2, c.x1, headT);
        const hy = cubicAt(c.y0, c.cy1, c.cy2, c.y1, headT);
        const tx = cubicAt(c.x0, c.cx1, c.cx2, c.x1, tailT);
        const ty = cubicAt(c.y0, c.cy1, c.cy2, c.y1, tailT);

        const grad = ctx.createLinearGradient(tx, ty, hx, hy);
        grad.addColorStop(0, "rgba(22, 163, 74, 0)");
        grad.addColorStop(1, p.color);

        ctx.beginPath();
        for (let s = 0; s <= steps; s++) {
          const st = tailT + ((headT - tailT) * s) / steps;
          const sx = cubicAt(c.x0, c.cx1, c.cx2, c.x1, st);
          const sy = cubicAt(c.y0, c.cy1, c.cy2, c.y1, st);
          if (s === 0) ctx.moveTo(sx, sy);
          else ctx.lineTo(sx, sy);
        }
        ctx.strokeStyle = grad;
        ctx.lineWidth = p.radius;
        ctx.lineCap = "round";
        ctx.stroke();

        // Subtle head node
        ctx.beginPath();
        ctx.arc(hx, hy, p.radius + 0.6, 0, Math.PI * 2);
        ctx.fillStyle = p.color;
        ctx.fill();
      }
    };

    buildScene();
    drawFrame(false);

    let rafId = 0;
    let visible = true;

    const loop = () => {
      if (!visible || reduced) {
        rafId = 0;
        return;
      }
      drawFrame(true);
      rafId = requestAnimationFrame(loop);
    };

    const startLoop = () => {
      if (!rafId && !reduced && visible) {
        rafId = requestAnimationFrame(loop);
      }
    };

    const io = new IntersectionObserver(
      ([entry]) => {
        visible = entry.isIntersecting;
        if (visible) startLoop();
        else if (rafId) {
          cancelAnimationFrame(rafId);
          rafId = 0;
        }
      },
      { threshold: 0.05 },
    );
    io.observe(wrap);

    const onResize = () => {
      buildScene();
      drawFrame(false);
    };
    window.addEventListener("resize", onResize);

    const ro = new ResizeObserver(() => {
      buildScene();
      drawFrame(false);
    });
    ro.observe(wrap);

    const mountRafId = requestAnimationFrame(() => {
      buildScene();
      drawFrame(false);
    });

    const onPointerMove = (e: PointerEvent) => {
      if (reduced || !glowRef.current) return;
      const r = wrap.getBoundingClientRect();
      const x = ((e.clientX - r.left) / Math.max(1, r.width)) * 100;
      const y = ((e.clientY - r.top) / Math.max(1, r.height)) * 100;
      glowRef.current.style.setProperty("--mx", `${x.toFixed(1)}%`);
      glowRef.current.style.setProperty("--my", `${y.toFixed(1)}%`);
    };
    window.addEventListener("pointermove", onPointerMove, { passive: true });

    startLoop();

    return () => {
      cancelAnimationFrame(rafId);
      cancelAnimationFrame(mountRafId);
      io.disconnect();
      ro.disconnect();
      window.removeEventListener("resize", onResize);
      window.removeEventListener("pointermove", onPointerMove);
      mq.removeEventListener("change", onMqChange);
    };
  }, []);

  return (
    <div
      ref={wrapRef}
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 overflow-hidden"
    >
      {/* Layer 1: Structural Botanical Grid */}
      <div
        className="absolute inset-0"
        style={{
          backgroundImage:
            "linear-gradient(to right, rgba(21,128,61,0.085) 1px, transparent 1px), linear-gradient(to bottom, rgba(21,128,61,0.085) 1px, transparent 1px)",
          backgroundSize: "56px 56px",
          maskImage:
            "radial-gradient(ellipse 85% 80% at 55% 45%, #000 35%, transparent 100%)",
          WebkitMaskImage:
            "radial-gradient(ellipse 85% 80% at 55% 45%, #000 35%, transparent 100%)",
        }}
      />

      {/* Layer 2: Interactive Pointer Glow + Radial Hub Atmosphere */}
      <div
        ref={glowRef}
        className="absolute inset-0 transition-opacity duration-300"
        style={
          {
            "--mx": "64%",
            "--my": "46%",
            background:
              "radial-gradient(520px circle at var(--mx) var(--my), rgba(22,163,74,0.16), rgba(16,185,129,0.06) 45%, transparent 72%)",
          } as React.CSSProperties
        }
      />

      {/* Layer 3: Animated Bezier Fiber & Comet Particles Canvas */}
      <canvas ref={canvasRef} className="absolute inset-0 w-full h-full" />

      {/* Layer 4: Subtle Left-Middle Radial Veil for Editorial Headline Contrast */}
      <div
        className="hidden lg:block absolute inset-0 pointer-events-none"
        style={{
          background:
            "radial-gradient(520px 380px at 26% 48%, rgba(238,246,240,0.72) 0%, rgba(238,246,240,0.35) 55%, rgba(238,246,240,0) 80%)",
        }}
      />
    </div>
  );
}
