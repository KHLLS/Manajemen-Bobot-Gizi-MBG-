"use client";

import { useEffect, useRef, type CSSProperties, type ReactNode } from "react";

export type LagoonGradientProps = {
  children?: ReactNode;
  /** Five colours: [paper, light, mid, deep, accent]. Defaults to MBG pastel sage-mint palette. */
  colors?: [string, string, string, string, string];
  /** Seconds per closed loop; 0 renders a calm still frame. */
  speed?: number;
  /** How strongly the wave colour fades into the paper colour towards the top (0 to 1). */
  fade?: number;
  /** Wave saturation strength (0 to 1). */
  intensity?: number;
  className?: string;
  style?: CSSProperties;
};

const MBG_SAGE_COLORS: [string, string, string, string, string] = [
  "#F4FAF6", // paper
  "#D3EDE0", // light mint
  "#8FCFAB", // pastel sage mid
  "#479E6D", // emerald-sage deep wave
  "#B4E3C7", // soft mint crest accent
];

const VERT_SHADER = `
attribute vec2 p;
void main() {
  gl_Position = vec4(p, 0.0, 1.0);
}
`;

const FRAG_SHADER = `
precision highp float;
uniform vec2 uRes;
uniform float uPhase, uFade, uStrength, uDither;
uniform vec3 uC0, uC1, uC2, uC3, uC4;

float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

vec2 grad(vec2 i) {
  float h = hash(i) * 6.2831853;
  return vec2(cos(h), sin(h));
}

float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  float a = dot(grad(i), f);
  float b = dot(grad(i + vec2(1.0, 0.0)), f - vec2(1.0, 0.0));
  float c = dot(grad(i + vec2(0.0, 1.0)), f - vec2(0.0, 1.0));
  float d = dot(grad(i + vec2(1.0, 1.0)), f - vec2(1.0, 1.0));
  return 0.5 + 0.7 * mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

float fbm(vec2 p) {
  float v = 0.0, a = 0.5;
  mat2 r = mat2(0.8, 0.6, -0.6, 0.8);
  for (int i = 0; i < 2; i++) {
    v += a * noise(p);
    p = r * p * 2.02 + 17.0;
    a *= 0.4;
  }
  return v / 0.7;
}

void main() {
  vec2 uv = gl_FragCoord.xy / uRes;
  vec2 p = (gl_FragCoord.xy - 0.5 * uRes) / uRes.y * 0.78;
  float ph = uPhase;

  // Gentle swirl around a drifting centre
  vec2 c = vec2(sin(ph) * 0.25, cos(ph) * 0.18);
  float d = length(p - c);
  float ang = 0.52 * exp(-d * d * 0.6) * sin(ph + 1.0);
  p = c + mat2(cos(ang), -sin(ang), sin(ang), cos(ang)) * (p - c);

  // Two levels of domain warping on closed orbits so loops are seamless
  vec2 o1 = 0.35 * vec2(cos(ph), sin(ph));
  vec2 o2 = 0.35 * vec2(sin(ph + 1.3), cos(2.0 * ph) * 0.6);
  vec2 o3 = 0.35 * vec2(cos(ph + 2.1), sin(ph + 0.4));
  vec2 o4 = 0.35 * vec2(sin(2.0 * ph + 0.7) * 0.6, cos(ph + 3.0));
  vec2 q = vec2(fbm(p + o1), fbm(p + vec2(5.2, 1.3) + o2));
  vec2 r = vec2(
    fbm(p + 2.8 * q + vec2(1.7, 9.2) + o3),
    fbm(p + 2.8 * q + vec2(8.3, 2.8) + o4)
  );
  float f = fbm(p + 2.8 * r);

  float fc = smoothstep(0.0, 1.0, clamp((f - 0.5) * 2.6 + 0.5 + (0.45 - uv.y) * 0.3, 0.0, 1.0));
  float rc = smoothstep(0.0, 1.0, clamp((r.x - 0.5) * 2.6 + 0.5, 0.0, 1.0));

  vec3 col = uC0;
  col = mix(col, uC1, smoothstep(0.12, 0.42, fc));
  col = mix(col, uC2, smoothstep(0.38, 0.66, fc) * (1.0 - 0.35 * smoothstep(0.9, 1.0, fc)));
  col = mix(col, uC4, smoothstep(0.50, 0.85, rc) * (1.0 - smoothstep(0.55, 0.85, fc)) * 0.72);
  col = mix(col, uC3, smoothstep(0.66, 0.84, fc) * (1.0 - 0.55 * smoothstep(0.9, 1.0, fc)) * 0.88);

  // Signature watery folded creases along iso-lines
  float crease = (1.0 - smoothstep(0.0, 0.13, abs(f - 0.52))) * smoothstep(0.2, 0.6, fc * rc + 0.3);
  col = mix(col, uC0, crease * 0.9);

  col = clamp(uC0 + (col - uC0) * uStrength, 0.0, 1.0);
  col = mix(col, uC0, smoothstep(0.34, 0.90, uv.y) * uFade);
  col += (hash(gl_FragCoord.xy + uDither) - 0.5) / 255.0;
  gl_FragColor = vec4(col, 1.0);
}
`;

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.trim();
  const full =
    clean.length === 4
      ? clean.replace(/^#(.)(.)(.)$/, "#$1$1$2$2$3$3")
      : clean;
  return [
    parseInt(full.slice(1, 3), 16) / 255,
    parseInt(full.slice(3, 5), 16) / 255,
    parseInt(full.slice(5, 7), 16) / 255,
  ];
}

function compileShader(gl: WebGLRenderingContext, type: number, src: string) {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, src);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

/**
 * 1:1 WebGL domain-warped Lagoon Gradient backdrop with watery folded wave creases,
 * themed in MBG's pastel sage-mint palette (#F4FAF6, #D3EDE0, #8FCFAB, #479E6D, #B4E3C7).
 */
export function LagoonGradient({
  children,
  colors = MBG_SAGE_COLORS,
  speed = 20,
  fade = 0.85,
  intensity = 0.82,
  className = "",
  style,
}: LagoonGradientProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const host = hostRef.current;
    const canvas = canvasRef.current;
    if (!host || !canvas) return;

    const gl = canvas.getContext("webgl", {
      alpha: false,
      antialias: false,
      depth: false,
      stencil: false,
      powerPreference: "low-power",
    });
    if (!gl) return;

    const vs = compileShader(gl, gl.VERTEX_SHADER, VERT_SHADER);
    const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAG_SHADER);
    if (!vs || !fs) return;

    const prog = gl.createProgram();
    if (!prog) return;
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return;
    gl.useProgram(prog);

    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]),
      gl.STATIC_DRAW
    );
    const locP = gl.getAttribLocation(prog, "p");
    gl.enableVertexAttribArray(locP);
    gl.vertexAttribPointer(locP, 2, gl.FLOAT, false, 0, 0);

    const uRes = gl.getUniformLocation(prog, "uRes");
    const uPhase = gl.getUniformLocation(prog, "uPhase");
    const uFade = gl.getUniformLocation(prog, "uFade");
    const uStrength = gl.getUniformLocation(prog, "uStrength");
    const uDither = gl.getUniformLocation(prog, "uDither");
    const uCols = [
      gl.getUniformLocation(prog, "uC0"),
      gl.getUniformLocation(prog, "uC1"),
      gl.getUniformLocation(prog, "uC2"),
      gl.getUniformLocation(prog, "uC3"),
      gl.getUniformLocation(prog, "uC4"),
    ];

    colors.forEach((hex, i) => {
      const [r, g, b] = hexToRgb(hex);
      gl.uniform3f(uCols[i], r, g, b);
    });
    gl.uniform1f(uFade, fade);
    gl.uniform1f(uStrength, intensity);

    const scale = 0.36;
    const resize = () => {
      const w = Math.max(120, Math.round(host.clientWidth * scale));
      const h = Math.max(100, Math.round(host.clientHeight * scale));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.uniform2f(uRes, canvas.width, canvas.height);
    };
    resize();

    const ro = new ResizeObserver(resize);
    ro.observe(host);

    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let visible = true;
    const io = new IntersectionObserver((entries) => {
      visible = entries[0]?.isIntersecting ?? true;
    });
    io.observe(host);

    const draw = (phase: number, ditherSeed: number) => {
      gl.uniform1f(uPhase, phase);
      gl.uniform1f(uDither, ditherSeed);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    };

    if (reduced || speed <= 0) {
      draw(0.85, 0);
      return () => {
        ro.disconnect();
        io.disconnect();
        gl.deleteBuffer(buf);
        gl.deleteProgram(prog);
        gl.deleteShader(vs);
        gl.deleteShader(fs);
      };
    }

    let raf = 0;
    let lastDraw = 0;
    const start = performance.now();
    const frameInterval = 1000 / 30; // smooth 30 fps just like affectUI Lagoon Gradient
    const twoPi = Math.PI * 2;

    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      if (!visible || now - lastDraw < frameInterval) return;
      lastDraw = now;
      const elapsedSec = (now - start) / 1000;
      const ph = ((elapsedSec % speed) / speed) * twoPi;
      draw(ph, elapsedSec);
    };
    raf = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
      gl.deleteBuffer(buf);
      gl.deleteProgram(prog);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
    };
  }, [colors, speed, fade, intensity]);

  return (
    <div
      ref={hostRef}
      aria-hidden="true"
      style={{
        background: `radial-gradient(65% 60% at 24% 85%, ${colors[2]}66, transparent 70%), radial-gradient(55% 55% at 78% 76%, ${colors[4]}77, transparent 72%), ${colors[0]}`,
        ...style,
      }}
      className={`pointer-events-none absolute inset-0 overflow-hidden ${className}`}
    >
      <canvas
        ref={canvasRef}
        className="w-full h-full block scale-[1.08] blur-[14px]"
      />
      {children}
    </div>
  );
}
