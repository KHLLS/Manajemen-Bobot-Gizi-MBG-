"use client";

import { useEffect, useRef } from "react";

type LightRaysProps = {
  className?: string;
};

const VERT_SRC = `
attribute vec2 aPosition;
varying vec2 vUv;
void main() {
  vUv = aPosition * 0.5 + 0.5;
  gl_Position = vec4(aPosition, 0.0, 1.0);
}
`;

// Volumetric top-center white light rays fanning over MBG primary emerald green
const FRAG_SRC = `
precision highp float;
varying vec2 vUv;

uniform float uTime;
uniform vec2 uResolution;
uniform vec2 uMouse;

float rayPattern(vec2 dir, float t, float freqA, float freqB, float speedA, float speedB) {
  float angle = atan(dir.x, -dir.y);
  float r1 = sin(angle * freqA + t * speedA) * 0.5 + 0.5;
  float r2 = sin(angle * freqB - t * speedB + 1.7) * 0.5 + 0.5;
  float r3 = sin(angle * (freqA * 1.65) + t * (speedA * 0.7) + 3.1) * 0.5 + 0.5;
  float combined = pow(r1, 2.2) * 0.52 + pow(r2, 2.8) * 0.34 + pow(r3, 3.2) * 0.24;
  return combined;
}

void main() {
  vec2 uv = vUv;
  float aspect = uResolution.x / max(1.0, uResolution.y);

  // Soft airy sage-mint backdrop matching MBG page background (#eef6f0)
  // Slightly richer sage near top so pure white volumetric rays shine visibly,
  // blending seamlessly into #eef6f0 at the bottom edge.
  vec3 bgTop = vec3(0.755, 0.875, 0.790);     // #C1DFC9 soft sage sky
  vec3 bgMid = vec3(0.855, 0.928, 0.875);     // #DAEDDF
  vec3 bgBot = vec3(0.933, 0.965, 0.941);     // #EEF6F0 exact body bg
  vec3 bg = mix(bgBot, bgMid, smoothstep(0.0, 0.55, uv.y));
  bg = mix(bg, bgTop, smoothstep(0.45, 1.0, uv.y));

  // Ray source slightly above top-center, subtly swayed by pointer X
  vec2 origin = vec2(0.5 + (uMouse.x - 0.5) * 0.08, 1.14);
  vec2 delta = uv - origin;
  delta.x *= aspect;

  float dist = length(delta);
  vec2 dir = normalize(delta);

  // Soft wide fan envelope from top-center
  float cone = clamp(dot(dir, vec2(0.0, -1.0)), 0.0, 1.0);
  float spreadMask = pow(cone, 1.35);

  // Vertical & radial attenuation matching volumetric top-down shafts
  float verticalFade = smoothstep(0.10, 0.96, uv.y);
  float radialFade = exp(-dist * 1.10);

  float shaftsA = rayPattern(dir, uTime, 9.0, 15.0, 0.28, 0.21);
  float shaftsB = rayPattern(dir, uTime * 0.85 + 4.2, 6.0, 12.0, -0.19, 0.24);
  float rays = (shaftsA * 0.65 + shaftsB * 0.45) * spreadMask * radialFade * verticalFade;

  // Soft luminous white top-center source bloom
  float sourceBloom = exp(-dist * 2.10) * 0.45 * smoothstep(0.35, 1.0, uv.y);

  // Crisp pure white rays layered softly over MBG light sage-mint background
  float lightIntensity = clamp(rays * 1.65 + sourceBloom, 0.0, 1.0);
  vec3 whiteLight = vec3(1.0, 1.0, 1.0);
  vec3 color = mix(bg, whiteLight, lightIntensity * 0.92);

  gl_FragColor = vec4(color, 1.0);
}
`;

export function LightRays({ className = "" }: LightRaysProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const gl = canvas.getContext("webgl", {
      alpha: false,
      antialias: false,
      depth: false,
      stencil: false,
      powerPreference: "low-power",
    });
    if (!gl) return;

    const compile = (type: number, src: string) => {
      const sh = gl.createShader(type);
      if (!sh) return null;
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
        gl.deleteShader(sh);
        return null;
      }
      return sh;
    };

    const vs = compile(gl.VERTEX_SHADER, VERT_SRC);
    const fs = compile(gl.FRAGMENT_SHADER, FRAG_SRC);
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
      new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
      gl.STATIC_DRAW
    );

    const aPos = gl.getAttribLocation(prog, "aPosition");
    gl.enableVertexAttribArray(aPos);
    gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);

    const uTime = gl.getUniformLocation(prog, "uTime");
    const uRes = gl.getUniformLocation(prog, "uResolution");
    const uMouse = gl.getUniformLocation(prog, "uMouse");

    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const mouseTarget = { x: 0.5, y: 0.5 };
    const mouseCur = { x: 0.5, y: 0.5 };

    const onMove = (e: PointerEvent) => {
      if (reduceMotion) return;
      mouseTarget.x = e.clientX / Math.max(1, window.innerWidth);
      mouseTarget.y = 1.0 - e.clientY / Math.max(1, window.innerHeight);
    };
    window.addEventListener("pointermove", onMove, { passive: true });

    const resize = () => {
      // Soft volumetric light shafts look identical at 0.5x scale with ~9x lower GPU cost
      const scale = 0.5;
      const w = Math.max(160, Math.floor((canvas.clientWidth || window.innerWidth) * scale));
      const h = Math.max(120, Math.floor((canvas.clientHeight || window.innerHeight) * scale));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      gl.viewport(0, 0, w, h);
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);

    let rafId = 0;
    let isInViewport = true;
    let isTabVisible = !document.hidden;
    let lastDraw = 0;
    const frameInterval = 1000 / 30;
    const start = performance.now();

    const stopLoop = () => {
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
    };

    const startLoop = () => {
      if (!rafId && isInViewport && isTabVisible) {
        rafId = requestAnimationFrame(render);
      }
    };

    const render = (now: number) => {
      rafId = 0;
      if (!isInViewport || !isTabVisible) return;
      if (!reduceMotion) {
        rafId = requestAnimationFrame(render);
        if (now - lastDraw < frameInterval) return;
      }
      lastDraw = now;

      const t = reduceMotion ? 0.0 : (now - start) * 0.001;
      mouseCur.x += (mouseTarget.x - mouseCur.x) * 0.08;
      mouseCur.y += (mouseTarget.y - mouseCur.y) * 0.08;

      gl.uniform1f(uTime, t);
      gl.uniform2f(uRes, canvas.width, canvas.height);
      gl.uniform2f(uMouse, mouseCur.x, mouseCur.y);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
    };

    const io = new IntersectionObserver(
      (entries) => {
        isInViewport = entries[0]?.isIntersecting ?? true;
        if (isInViewport && isTabVisible) {
          startLoop();
        } else {
          stopLoop();
        }
      },
      { rootMargin: "140px 0px" }
    );
    io.observe(canvas);

    const onVisibilityChange = () => {
      isTabVisible = !document.hidden;
      if (isInViewport && isTabVisible) {
        startLoop();
      } else {
        stopLoop();
      }
    };
    document.addEventListener("visibilitychange", onVisibilityChange);

    startLoop();

    return () => {
      stopLoop();
      io.disconnect();
      document.removeEventListener("visibilitychange", onVisibilityChange);
      ro.disconnect();
      window.removeEventListener("pointermove", onMove);
      gl.deleteBuffer(buf);
      gl.deleteProgram(prog);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className={`w-full h-full block pointer-events-none ${className}`}
      style={{
        background:
          "radial-gradient(60% 55% at 50% 0%, rgba(255,255,255,0.85) 0%, #D4E9DA 45%, #EEF6F0 100%)",
      }}
    />
  );
}
