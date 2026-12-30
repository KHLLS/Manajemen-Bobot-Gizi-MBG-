"use client";

import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { Reflector } from "three/examples/jsm/objects/Reflector.js";

// ============================================================================
// Scene Tuning Constants (adjust lighting, exposure, shadows & PBR easily)
// ============================================================================
const SCENE_TUNING = {
  renderer: {
    toneMappingExposure: 0.88,
    environmentIntensity: 0.68,
    maxPixelRatio: 1.5,
  },
  lights: {
    hemi: { sky: 0xfafdf9, ground: 0x9ab29e, intensity: 0.52 },
    key: {
      color: 0xfff4df,
      intensity: 1.65,
      pos: [3.8, 7.2, 3.6] as [number, number, number],
      shadowMapDesktop: 1024,
      shadowMapMobile: 512,
      shadowBias: -0.0002,
      shadowNormalBias: 0.022,
      shadowRadius: 3.5,
      frustum: 3.2,
    },
    rim: {
      color: 0xdff6e8,
      intensity: 0.58,
      pos: [-4.2, 3.6, -3.6] as [number, number, number],
    },
    fill: {
      color: 0xfff0d6,
      intensity: 0.28,
      pos: [-3.2, 2.8, 3.4] as [number, number, number],
    },
  },
  contactShadows: {
    yOffset: 0.004,
    trayOpacity: 0.42,
    milkOpacity: 0.40,
    cutleryOpacity: 0.26,
  },
  lidReflector: {
    enabled: false,
    opacity: 0.28,
    blurStep1: 0.0028,
    blurStep2: 0.0056,
    textureSize: 512,
    desktopOnly: true,
    tintColor: 0xe6ece9,
  },
  materials: {
    steel: {
      metalness: 0.90,
      roughnessMin: 0.24,
      roughnessMax: 0.36,
      bumpScale: 0.006,
      lidEnvIntensity: 0.95,
      trayEnvIntensity: 1.05,
    },
    wood: {
      roughnessMin: 0.58,
      roughnessMax: 0.80,
      bumpScale: 0.014,
      envIntensity: 0.38,
    },
    cookedMeat: {
      roughness: 0.30,
      envIntensity: 0.72,
    },
    tempe: {
      roughness: 0.62,
      bumpScale: 0.012,
      envIntensity: 0.38,
    },
    rice: {
      roughness: 0.84,
      bumpScale: 0.008,
      envIntensity: 0.30,
    },
    veggies: {
      brocRoughness: 0.80,
      carrotRoughness: 0.58,
      bumpScale: 0.010,
      sheen: 0.22,
      sheenRoughness: 0.75,
      envIntensity: 0.35,
    },
    fruit: {
      fleshRoughness: 0.34,
      rindRoughness: 0.78,
      sheen: 0.18,
      sheenRoughness: 0.68,
      envIntensity: 0.42,
    },
    milkCarton: {
      roughness: 0.86,
      bumpScale: 0.006,
      envIntensity: 0.28,
    },
    straw: {
      roughness: 0.32,
      transmission: 0.18,
      thickness: 0.06,
      ior: 1.46,
      sheen: 0.15,
      sheenRoughness: 0.6,
      envIntensity: 0.55,
    },
  },
} as const;

// Deterministic fast pseudo-random hash for procedural CanvasTextures
function hash2d(x: number, y: number): number {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

function createWoodGrainMaps(minR: number, maxR: number) {
  const size = 256;
  const roughCanvas = document.createElement("canvas");
  const bumpCanvas = document.createElement("canvas");
  roughCanvas.width = bumpCanvas.width = size;
  roughCanvas.height = bumpCanvas.height = size;
  const rCtx = roughCanvas.getContext("2d")!;
  const bCtx = bumpCanvas.getContext("2d")!;
  const rImg = rCtx.createImageData(size, size);
  const bImg = bCtx.createImageData(size, size);

  for (let y = 0; y < size; y++) {
    const band = Math.sin(y * 0.23) * 0.5 + 0.5;
    const fineBand = Math.sin(y * 1.15 + band * 2.4) * 0.5 + 0.5;
    for (let x = 0; x < size; x++) {
      const streak = Math.sin(x * 0.035 + band * 3.1) * 0.5 + 0.5;
      const pore = hash2d(Math.floor(x / 3), y) > 0.90 ? 0.22 : 0.0;
      const h = Math.min(1, Math.max(0, band * 0.42 + fineBand * 0.30 + streak * 0.20 + hash2d(x, y) * 0.08 - pore));
      const rough = minR + (maxR - minR) * (1 - h * 0.68 + pore * 0.7);
      const rByte = Math.round(Math.min(1, Math.max(0, rough)) * 255);
      const bByte = Math.round(h * 255);
      const idx = (y * size + x) * 4;
      rImg.data[idx] = rImg.data[idx + 1] = rImg.data[idx + 2] = rByte;
      rImg.data[idx + 3] = 255;
      bImg.data[idx] = bImg.data[idx + 1] = bImg.data[idx + 2] = bByte;
      bImg.data[idx + 3] = 255;
    }
  }
  rCtx.putImageData(rImg, 0, 0);
  bCtx.putImageData(bImg, 0, 0);

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  for (const tex of [roughnessMap, bumpMap]) {
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(2, 2);
    tex.colorSpace = THREE.NoColorSpace;
  }
  return { roughnessMap, bumpMap };
}

function createBrushedSteelMaps(minR: number, maxR: number) {
  const size = 256;
  const roughCanvas = document.createElement("canvas");
  const bumpCanvas = document.createElement("canvas");
  roughCanvas.width = bumpCanvas.width = size;
  roughCanvas.height = bumpCanvas.height = size;
  const rCtx = roughCanvas.getContext("2d")!;
  const bCtx = bumpCanvas.getContext("2d")!;
  const rImg = rCtx.createImageData(size, size);
  const bImg = bCtx.createImageData(size, size);

  for (let y = 0; y < size; y++) {
    const rowLine = hash2d(1, y);
    const wave = Math.sin(y * 0.45) * 0.15;
    for (let x = 0; x < size; x++) {
      const micro = hash2d(Math.floor(x / 8), y) * 0.25;
      const h = Math.min(1, Math.max(0, rowLine * 0.65 + micro + wave + 0.1));
      const rough = minR + (maxR - minR) * h;
      const rByte = Math.round(rough * 255);
      const bByte = Math.round(h * 255);
      const idx = (y * size + x) * 4;
      rImg.data[idx] = rImg.data[idx + 1] = rImg.data[idx + 2] = rByte;
      rImg.data[idx + 3] = 255;
      bImg.data[idx] = bImg.data[idx + 1] = bImg.data[idx + 2] = bByte;
      bImg.data[idx + 3] = 255;
    }
  }
  rCtx.putImageData(rImg, 0, 0);
  bCtx.putImageData(bImg, 0, 0);

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  for (const tex of [roughnessMap, bumpMap]) {
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(3, 3);
    tex.colorSpace = THREE.NoColorSpace;
  }
  return { roughnessMap, bumpMap };
}

function createMatteNoiseBumpMap() {
  const size = 256;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  const img = ctx.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const n = hash2d(x, y) * 0.6 + hash2d(Math.floor(x / 2), Math.floor(y / 2)) * 0.4;
      const byte = Math.round(n * 255);
      const idx = (y * size + x) * 4;
      img.data[idx] = img.data[idx + 1] = img.data[idx + 2] = byte;
      img.data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  tex.colorSpace = THREE.NoColorSpace;
  return tex;
}

function createContactShadowTexture(roundness = 0.25) {
  const size = 256;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  ctx.clearRect(0, 0, size, size);

  // Build a soft rounded-rect radial AO falloff in warm dark umber
  const pad = size * 0.12;
  const innerW = size - pad * 2;
  const innerH = size - pad * 2;
  const radius = Math.min(innerW, innerH) * roundness;

  const layers = [
    { grow: 0.10, alpha: 0.10 },
    { grow: 0.06, alpha: 0.18 },
    { grow: 0.03, alpha: 0.26 },
    { grow: 0.0, alpha: 0.42 },
  ];

  ctx.filter = "blur(14px)";
  for (const l of layers) {
    const g = size * l.grow;
    const x = pad - g;
    const y = pad - g;
    const w = innerW + g * 2;
    const h = innerH + g * 2;
    const r = Math.min(radius + g * 0.5, w * 0.5, h * 0.5);
    ctx.fillStyle = `rgba(28, 18, 10, ${l.alpha})`;
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
    ctx.fill();
  }
  ctx.filter = "none";

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function upgradeToPhysical(
  src: THREE.MeshStandardMaterial,
  overrides: THREE.MeshPhysicalMaterialParameters
): THREE.MeshPhysicalMaterial {
  const phys = new THREE.MeshPhysicalMaterial({
    name: src.name,
    color: src.color.clone(),
    map: src.map,
    normalMap: src.normalMap,
    normalScale: src.normalScale.clone(),
    roughnessMap: src.roughnessMap,
    metalnessMap: src.metalnessMap,
    emissive: src.emissive.clone(),
    emissiveIntensity: src.emissiveIntensity,
    metalness: src.metalness,
    roughness: src.roughness,
    side: src.side,
    ...overrides,
  });
  src.dispose();
  return phys;
}

// Brushed SUS 304 planar reflection shader (softened so the inner lid reads as real satin brushed steel)
const STAINLESS_REFLECTOR_SHADER = {
  name: "StainlessReflectorShader",
  uniforms: {
    color: { value: null },
    tDiffuse: { value: null },
    textureMatrix: { value: null },
    uOpacity: { value: SCENE_TUNING.lidReflector.opacity },
    uBlur1: { value: SCENE_TUNING.lidReflector.blurStep1 },
    uBlur2: { value: SCENE_TUNING.lidReflector.blurStep2 },
  },
  vertexShader: /* glsl */ `
    uniform mat4 textureMatrix;
    varying vec4 vUv;
    varying vec2 vPlaneUv;

    #include <common>
    #include <logdepthbuf_pars_vertex>

    void main() {
      vPlaneUv = uv;
      vUv = textureMatrix * vec4(position, 1.0);
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      #include <logdepthbuf_vertex>
    }
  `,
  fragmentShader: /* glsl */ `
    uniform vec3 color;
    uniform sampler2D tDiffuse;
    uniform float uOpacity;
    uniform float uBlur1;
    uniform float uBlur2;
    varying vec4 vUv;
    varying vec2 vPlaneUv;

    #include <logdepthbuf_pars_fragment>

    void main() {
      #include <logdepthbuf_fragment>

      // Softer 5-tap horizontal brushed-steel blur
      vec2 projUv = vUv.xy / max(0.0001, vUv.w);
      vec4 c0 = texture2D(tDiffuse, projUv);
      vec4 c1 = texture2D(tDiffuse, projUv + vec2(uBlur1, 0.0005));
      vec4 c2 = texture2D(tDiffuse, projUv - vec2(uBlur1, 0.0005));
      vec4 c3 = texture2D(tDiffuse, projUv + vec2(uBlur2, -0.0004));
      vec4 c4 = texture2D(tDiffuse, projUv - vec2(uBlur2, -0.0004));
      vec4 base = c0 * 0.34 + (c1 + c2) * 0.21 + (c3 + c4) * 0.12;

      // Soft rounded-rectangle edge feathering + gentle vertical falloff from hinge upward
      vec2 edgeDist = min(vPlaneUv, 1.0 - vPlaneUv);
      float maskX = smoothstep(0.0, 0.14, edgeDist.x);
      float maskBottom = smoothstep(0.0, 0.10, vPlaneUv.y);
      float maskTop = smoothstep(0.84, 0.20, vPlaneUv.y);
      float edgeMask = maskX * maskBottom * maskTop;

      vec3 steelRefl = base.rgb * color;
      float alpha = clamp(base.a, 0.0, 1.0) * edgeMask * uOpacity;
      if (alpha < 0.005) discard;

      gl_FragColor = vec4(steelRefl, alpha);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }
  `,
};

export type BowlIngredientId = "ayam" | "nasi" | "tempe_telur" | "sayur" | "buah" | "susu";

type CameraPreset = {
  pos: [number, number, number];
  target: [number, number, number];
};

const POV_PRESETS: Record<BowlIngredientId | "idle" | "hero", CameraPreset> = {
  // First-person seated-in-chair POV looking across your grounded school desk into the classroom
  hero: { pos: [0.10, 1.85, 3.25], target: [0.08, 0.22, -0.15] },
  // Leaning slightly over the desk once the stainless lid hinges open to see all 5 compartments clearly
  idle: { pos: [0.12, 3.45, 2.75], target: [0.02, 0.16, -0.02] },
  ayam: { pos: [-2.05, 1.80, 1.48], target: [-0.75, 0.16, 0.33] },
  nasi: { pos: [0.46, 1.85, 1.92], target: [0.22, 0.20, 0.33] },
  tempe_telur: { pos: [-1.70, 2.12, 0.86], target: [-0.82, 0.16, -0.37] },
  sayur: { pos: [-0.08, 2.25, 1.05], target: [-0.18, 0.18, -0.37] },
  buah: { pos: [1.54, 2.10, 0.88], target: [0.46, 0.16, -0.37] },
  susu: { pos: [2.52, 1.38, 1.42], target: [1.24, 0.42, -0.16] },
};

function mapMeshToIngredient(name: string): BowlIngredientId | null {
  const n = name.toLowerCase();
  if (n.includes("ayam")) return "ayam";
  if (n.includes("nasi")) return "nasi";
  if (n.includes("tempe")) return "tempe_telur";
  if (n.includes("sayur")) return "sayur";
  if (n.includes("buah")) return "buah";
  if (n.includes("susu")) return "susu";
  return null;
}

export type BowlMotionTargets = {
  lidOpenAmount: number;
  viewOffsetX: number;
  viewOffsetY: number;
  zoomScale: number;
};

type BowlScene3DProps = {
  focusedSpot: BowlIngredientId | null;
  activeStage: number;
  interactive: boolean;
  /** 0 = lid closed at opening, 1 = lid hinged fully open (~98 deg) */
  lidOpenAmount?: number;
  /** Fraction of viewport width to shift scene center (-0.2 left, +0.2 right) */
  viewOffsetX?: number;
  /** Fraction of viewport height to shift scene center (-0.2 up, +0.2 down) */
  viewOffsetY?: number;
  /** Scale multiplier per stage/viewport */
  zoomScale?: number;
  /** Optional mutable ref updated on scroll to avoid React re-renders per pixel */
  motionRef?: React.RefObject<BowlMotionTargets>;
  onSelectIngredient: (id: BowlIngredientId) => void;
  onToggleLid?: () => void;
  className?: string;
};

export function BowlScene3D({
  focusedSpot,
  activeStage,
  interactive,
  lidOpenAmount = 0,
  viewOffsetX = 0,
  viewOffsetY = 0,
  zoomScale = 1,
  motionRef,
  onSelectIngredient,
  onToggleLid,
  className = "",
}: BowlScene3DProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);

  const focusedRef = useRef<BowlIngredientId | null>(focusedSpot);
  const stageRef = useRef<number>(activeStage);
  const interactiveRef = useRef<boolean>(interactive);
  const onSelectRef = useRef(onSelectIngredient);
  const onToggleLidRef = useRef(onToggleLid);
  const lidTargetRef = useRef(lidOpenAmount);
  const viewOffsetTargetRef = useRef({ x: viewOffsetX, y: viewOffsetY });
  const viewOffsetCurrentRef = useRef({ x: viewOffsetX, y: viewOffsetY });
  const zoomScaleRef = useRef(zoomScale);
  const externalMotionRef = useRef(motionRef);
  externalMotionRef.current = motionRef;
  const userDraggingRef = useRef(false);
  const needsTweenRef = useRef(true);
  const presetKeyRef = useRef<BowlIngredientId | "idle" | "hero">("hero");
  const goalPosRef = useRef(new THREE.Vector3(...POV_PRESETS.hero.pos));
  const goalTargetRef = useRef(new THREE.Vector3(...POV_PRESETS.hero.target));

  useEffect(() => {
    onSelectRef.current = onSelectIngredient;
  }, [onSelectIngredient]);

  useEffect(() => {
    onToggleLidRef.current = onToggleLid;
  }, [onToggleLid]);

  useEffect(() => {
    interactiveRef.current = interactive;
  }, [interactive]);

  useEffect(() => {
    lidTargetRef.current = lidOpenAmount;
  }, [lidOpenAmount]);

  useEffect(() => {
    viewOffsetTargetRef.current.x = viewOffsetX;
    viewOffsetTargetRef.current.y = viewOffsetY;
    zoomScaleRef.current = zoomScale;
  }, [viewOffsetX, viewOffsetY, zoomScale]);

  useEffect(() => {
    focusedRef.current = focusedSpot;
    stageRef.current = activeStage;
    const nextKey: BowlIngredientId | "idle" | "hero" = focusedSpot
      ? focusedSpot
      : activeStage >= 2
      ? "idle"
      : "hero";
    if (nextKey !== presetKeyRef.current) {
      presetKeyRef.current = nextKey;
      goalPosRef.current.set(...POV_PRESETS[nextKey].pos);
      goalTargetRef.current.set(...POV_PRESETS[nextKey].target);
      needsTweenRef.current = true;
    }
  }, [focusedSpot, activeStage]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        powerPreference: "high-performance",
      });
    } catch {
      setFailed(true);
      return;
    }

    const isMobileViewport = window.innerWidth < 768;

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, SCENE_TUNING.renderer.maxPixelRatio));
    renderer.setSize(container.clientWidth || 640, container.clientHeight || 420);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = SCENE_TUNING.renderer.toneMappingExposure;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.shadowMap.autoUpdate = false;
    renderer.shadowMap.needsUpdate = true;
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();

    // Lightweight studio environment reflection for realistic brushed SUS 304 stainless steel
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    scene.environmentIntensity = SCENE_TUNING.renderer.environmentIntensity;

    // Procedural PBR textures created once and disposed on unmount
    const woodMaps = createWoodGrainMaps(
      SCENE_TUNING.materials.wood.roughnessMin,
      SCENE_TUNING.materials.wood.roughnessMax
    );
    const steelMaps = createBrushedSteelMaps(
      SCENE_TUNING.materials.steel.roughnessMin,
      SCENE_TUNING.materials.steel.roughnessMax
    );
    const matteBump = createMatteNoiseBumpMap();
    const trayAoTex = createContactShadowTexture(0.14);
    const milkAoTex = createContactShadowTexture(0.22);
    const cutleryAoTex = createContactShadowTexture(0.45);
    const contactShadowDisposables: { geo: THREE.BufferGeometry; mat: THREE.Material }[] = [];

    const camera = new THREE.PerspectiveCamera(
      34,
      (container.clientWidth || 640) / Math.max(1, container.clientHeight || 420),
      0.1,
      45
    );
    camera.position.set(...POV_PRESETS.hero.pos);

    const controls = new OrbitControls(camera, renderer.domElement);
    // Override OrbitControls' default touchAction = "none" so mobile users can scroll vertically freely
    renderer.domElement.style.touchAction = "pan-y";
    controls.enableDamping = true;
    controls.dampingFactor = 0.065;
    controls.enablePan = false;
    controls.enableZoom = false;
    controls.minPolarAngle = 0.22;
    controls.maxPolarAngle = Math.PI / 2 - 0.04;
    controls.target.set(...POV_PRESETS.hero.target);
    controls.update();

    const onControlStart = () => {
      userDraggingRef.current = true;
      needsTweenRef.current = false;
    };
    const onControlEnd = () => {
      userDraggingRef.current = false;
    };
    controls.addEventListener("start", onControlStart);
    controls.addEventListener("end", onControlEnd);

    // Studio food-photography 3-point lighting rig (dominant angled overhead key matching light-beam vibe)
    const hemiLight = new THREE.HemisphereLight(
      SCENE_TUNING.lights.hemi.sky,
      SCENE_TUNING.lights.hemi.ground,
      SCENE_TUNING.lights.hemi.intensity
    );
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(
      SCENE_TUNING.lights.key.color,
      SCENE_TUNING.lights.key.intensity
    );
    keyLight.position.set(...SCENE_TUNING.lights.key.pos);
    keyLight.castShadow = true;
    const shadowMapDim = isMobileViewport
      ? SCENE_TUNING.lights.key.shadowMapMobile
      : SCENE_TUNING.lights.key.shadowMapDesktop;
    keyLight.shadow.mapSize.set(shadowMapDim, shadowMapDim);
    keyLight.shadow.radius = SCENE_TUNING.lights.key.shadowRadius;
    keyLight.shadow.bias = SCENE_TUNING.lights.key.shadowBias;
    keyLight.shadow.normalBias = SCENE_TUNING.lights.key.shadowNormalBias;
    keyLight.shadow.camera.near = 1;
    keyLight.shadow.camera.far = 18;
    const d = SCENE_TUNING.lights.key.frustum;
    keyLight.shadow.camera.left = -d;
    keyLight.shadow.camera.right = d;
    keyLight.shadow.camera.top = d;
    keyLight.shadow.camera.bottom = -d;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(
      SCENE_TUNING.lights.rim.color,
      SCENE_TUNING.lights.rim.intensity
    );
    rimLight.position.set(...SCENE_TUNING.lights.rim.pos);
    scene.add(rimLight);

    const fillLight = new THREE.DirectionalLight(
      SCENE_TUNING.lights.fill.color,
      SCENE_TUNING.lights.fill.intensity
    );
    fillLight.position.set(...SCENE_TUNING.lights.fill.pos);
    scene.add(fillLight);

    const ingredientMeshes: { mesh: THREE.Mesh; id: BowlIngredientId; baseY: number }[] = [];
    const clickableMeshes: THREE.Object3D[] = [];
    const lidMeshes: THREE.Object3D[] = [];
    const steelMeshes: THREE.Mesh[] = [];
    const deskMeshes: THREE.Mesh[] = [];
    let lidMirror: Reflector | null = null;
    let rootGroup: THREE.Object3D | null = null;
    let lidObject: THREE.Object3D | null = null;
    let disposed = false;

    // Real-time CubeCamera captures the actual 3D food + neutral studio RoomEnvironment (excluding
    // the warm orange wooden desk!) so stainless steel stays cool silver SUS 304 while reflecting food colors.
    const cubeRenderTarget = new THREE.WebGLCubeRenderTarget(256, {
      generateMipmaps: true,
      minFilter: THREE.LinearMipmapLinearFilter,
      type: THREE.HalfFloatType,
    });
    const cubeCamera = new THREE.CubeCamera(0.08, 25, cubeRenderTarget);
    cubeCamera.position.set(-0.18, 0.34, 0.0);
    scene.add(cubeCamera);

    const updateSteelCubeReflection = () => {
      if (steelMeshes.length === 0) return;
      const hidden = [...steelMeshes, ...deskMeshes];
      const prevVis = hidden.map((m) => m.visible);
      const prevMirrorVis = lidMirror ? lidMirror.visible : false;
      for (const m of hidden) m.visible = false;
      if (lidMirror) lidMirror.visible = false;
      const prevBg = scene.background;
      scene.background = envTex;
      cubeCamera.update(renderer, scene);
      scene.background = prevBg;
      for (let i = 0; i < hidden.length; i++) hidden[i].visible = prevVis[i];
      if (lidMirror) lidMirror.visible = prevMirrorVis;
    };

    const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    const loader = new GLTFLoader();
    loader.load(
      "/models/mbg-ompreng.glb?v=3",
      (gltf) => {
        if (disposed) return;
        const model = gltf.scene;
        model.traverse((child) => {
          const cname = (child.name || "").toLowerCase();
          const isLid = cname === "ompreng_lid" || cname.startsWith("ompreng_lid");
          if (isLid && !lidObject) {
            lidObject = child;
          }
          if ((child as THREE.Mesh).isMesh) {
            const mesh = child as THREE.Mesh;
            const parentName = (mesh.parent?.name || "").toLowerCase();
            const isDeskPart = cname.includes("desk") || parentName.includes("desk");
            // Tabletop must cast shadows so light and object shadows never bleed through to the under-desk shelf
            mesh.castShadow = true;
            mesh.receiveShadow = true;
            if (isDeskPart) {
              deskMeshes.push(mesh);
            }
            const isSteelPart =
              isLid ||
              parentName.startsWith("ompreng_lid") ||
              cname.includes("ompreng_tray") ||
              parentName.includes("ompreng_tray") ||
              cname.includes("cutlery") ||
              parentName.includes("cutlery");

            const sourceMats = Array.isArray(mesh.material)
              ? mesh.material.map((m) => m.clone())
              : mesh.material
              ? [mesh.material.clone()]
              : [];

            const tunedMats = sourceMats.map((rawMat) => {
              const std = rawMat as THREE.MeshStandardMaterial;
              if (!std) return rawMat;
              const mName = (std.name || "").toLowerCase();
              if (std.map) std.map.anisotropy = maxAniso;
              if (std.normalMap) std.normalMap.anisotropy = maxAniso;

              // Wooden desk: satin-to-matte wood grain bump + roughness variation (0.58-0.80)
              if (mName.includes("oak") || mName.includes("desk") || isDeskPart) {
                std.metalness = 0.0;
                std.roughness = 1.0; // multiplied by roughnessMap (0.58-0.80)
                std.roughnessMap = woodMaps.roughnessMap;
                std.bumpMap = woodMaps.bumpMap;
                std.bumpScale = SCENE_TUNING.materials.wood.bumpScale;
                std.envMapIntensity = SCENE_TUNING.materials.wood.envIntensity;
                std.needsUpdate = true;
                return std;
              }

              // SUS 304 stainless steel (lid, tray, cutlery): brushed bump + roughness variation (0.24-0.36)
              if (
                isLid ||
                parentName.startsWith("ompreng_lid") ||
                mName.includes("lidsteel")
              ) {
                std.metalness = SCENE_TUNING.materials.steel.metalness;
                std.roughness = 1.0; // multiplied by roughnessMap (0.24-0.36)
                std.roughnessMap = steelMaps.roughnessMap;
                std.bumpMap = steelMaps.bumpMap;
                std.bumpScale = SCENE_TUNING.materials.steel.bumpScale;
                std.envMap = envTex;
                std.envMapIntensity = SCENE_TUNING.materials.steel.lidEnvIntensity;
                std.needsUpdate = true;
                return std;
              }
              if (isSteelPart || mName.includes("steel") || (std.metalness ?? 0) > 0.5) {
                std.metalness = SCENE_TUNING.materials.steel.metalness;
                std.roughness = 1.0; // multiplied by roughnessMap (0.24-0.36)
                std.roughnessMap = steelMaps.roughnessMap;
                std.bumpMap = steelMaps.bumpMap;
                std.bumpScale = SCENE_TUNING.materials.steel.bumpScale;
                std.envMap = cubeRenderTarget.texture;
                std.envMapIntensity = SCENE_TUNING.materials.steel.trayEnvIntensity;
                std.needsUpdate = true;
                return std;
              }

              // Cooked meat (Ayam Panggang): fresh appetizing glazed sheen
              if (mName.includes("ayam") || mName.includes("chicken")) {
                std.roughness = SCENE_TUNING.materials.cookedMeat.roughness;
                std.envMapIntensity = SCENE_TUNING.materials.cookedMeat.envIntensity;
                std.needsUpdate = true;
                return std;
              }

              // Tempe Goreng: crisp matte-satin surface with subtle noise bump
              if (mName.includes("tempe")) {
                std.roughness = SCENE_TUNING.materials.tempe.roughness;
                std.bumpMap = matteBump;
                std.bumpScale = SCENE_TUNING.materials.tempe.bumpScale;
                std.envMapIntensity = SCENE_TUNING.materials.tempe.envIntensity;
                std.needsUpdate = true;
                return std;
              }

              // White rice: matte organic grains (no plastic specular)
              if (mName.includes("rice")) {
                std.roughness = SCENE_TUNING.materials.rice.roughness;
                std.bumpMap = matteBump;
                std.bumpScale = SCENE_TUNING.materials.rice.bumpScale;
                std.envMapIntensity = SCENE_TUNING.materials.rice.envIntensity;
                std.needsUpdate = true;
                return std;
              }

              // White plastic straw: subtle MeshPhysicalMaterial translucency + sheen
              if (mName.includes("straw")) {
                return upgradeToPhysical(std, {
                  roughness: SCENE_TUNING.materials.straw.roughness,
                  transmission: SCENE_TUNING.materials.straw.transmission,
                  thickness: SCENE_TUNING.materials.straw.thickness,
                  ior: SCENE_TUNING.materials.straw.ior,
                  sheen: SCENE_TUNING.materials.straw.sheen,
                  sheenRoughness: SCENE_TUNING.materials.straw.sheenRoughness,
                  sheenColor: new THREE.Color(0xffffff),
                  envMapIntensity: SCENE_TUNING.materials.straw.envIntensity,
                });
              }

              // UHT cardboard milk carton: matte paper finish
              if (mName.includes("milkcarton") || cname.includes("susu")) {
                std.roughness = SCENE_TUNING.materials.milkCarton.roughness;
                std.bumpMap = matteBump;
                std.bumpScale = SCENE_TUNING.materials.milkCarton.bumpScale;
                std.envMapIntensity = SCENE_TUNING.materials.milkCarton.envIntensity;
                std.needsUpdate = true;
                return std;
              }

              // Fresh broccoli & veggies: matte with soft organic sheen
              if (mName.includes("broccoli") || mName.includes("lettuce")) {
                return upgradeToPhysical(std, {
                  roughness: SCENE_TUNING.materials.veggies.brocRoughness,
                  bumpMap: matteBump,
                  bumpScale: SCENE_TUNING.materials.veggies.bumpScale,
                  sheen: SCENE_TUNING.materials.veggies.sheen,
                  sheenRoughness: SCENE_TUNING.materials.veggies.sheenRoughness,
                  sheenColor: new THREE.Color(0xdcf5df),
                  envMapIntensity: SCENE_TUNING.materials.veggies.envIntensity,
                });
              }
              if (mName.includes("carrot")) {
                std.roughness = SCENE_TUNING.materials.veggies.carrotRoughness;
                std.bumpMap = matteBump;
                std.bumpScale = SCENE_TUNING.materials.veggies.bumpScale;
                std.envMapIntensity = SCENE_TUNING.materials.veggies.envIntensity;
                std.needsUpdate = true;
                return std;
              }

              // Fresh fruits: juicy flesh sheen vs matte rind
              if (mName.includes("watermelonflesh") || mName.includes("orangeflesh")) {
                return upgradeToPhysical(std, {
                  roughness: SCENE_TUNING.materials.fruit.fleshRoughness,
                  sheen: SCENE_TUNING.materials.fruit.sheen,
                  sheenRoughness: SCENE_TUNING.materials.fruit.sheenRoughness,
                  sheenColor: new THREE.Color(0xfff1eb),
                  envMapIntensity: SCENE_TUNING.materials.fruit.envIntensity,
                });
              }
              if (mName.includes("watermelon") || mName.includes("orangerind")) {
                std.roughness = SCENE_TUNING.materials.fruit.rindRoughness;
                std.bumpMap = matteBump;
                std.bumpScale = SCENE_TUNING.materials.veggies.bumpScale;
                std.envMapIntensity = SCENE_TUNING.materials.fruit.envIntensity;
                std.needsUpdate = true;
                return std;
              }

              std.envMapIntensity = 0.50;
              std.needsUpdate = true;
              return std;
            });

            mesh.material = Array.isArray(mesh.material) ? tunedMats : tunedMats[0];
            if (isSteelPart) {
              steelMeshes.push(mesh);
            }
            if (isLid || parentName.startsWith("ompreng_lid")) {
              lidMeshes.push(mesh);
            }
            const ingId =
              mapMeshToIngredient(mesh.name) || mapMeshToIngredient(mesh.parent?.name || "");
            if (ingId) {
              ingredientMeshes.push({ mesh, id: ingId, baseY: mesh.position.y });
              clickableMeshes.push(mesh);
            }
          }
        });

        // Grounding contact AO shadow decals under tray, milk carton, and cutlery
        const addContactShadow = (
          tex: THREE.Texture,
          width: number,
          depth: number,
          x: number,
          z: number,
          opacity: number,
          rotY = 0
        ) => {
          const geo = new THREE.PlaneGeometry(width, depth);
          const mat = new THREE.MeshBasicMaterial({
            map: tex,
            transparent: true,
            opacity,
            depthWrite: false,
            polygonOffset: true,
            polygonOffsetFactor: -1,
            polygonOffsetUnits: -1,
          });
          const plane = new THREE.Mesh(geo, mat);
          plane.rotation.x = -Math.PI / 2;
          plane.rotation.z = rotY;
          plane.position.set(x, SCENE_TUNING.contactShadows.yOffset, z);
          plane.renderOrder = 1;
          model.add(plane);
          contactShadowDisposables.push({ geo, mat });
        };

        addContactShadow(trayAoTex, 2.38, 1.90, -0.18, 0.0, SCENE_TUNING.contactShadows.trayOpacity);
        addContactShadow(
          milkAoTex,
          0.56,
          0.46,
          1.24,
          -0.16,
          SCENE_TUNING.contactShadows.milkOpacity,
          -0.22
        );
        addContactShadow(
          cutleryAoTex,
          0.48,
          0.96,
          1.22,
          0.35,
          SCENE_TUNING.contactShadows.cutleryOpacity
        );

        // Softened brushed-SUS-304 planar reflection inside the recessed lid underside (disabled by default to avoid double-pass 3D render on scroll)
        const shouldMountReflector =
          SCENE_TUNING.lidReflector.enabled &&
          Boolean(lidObject) &&
          !(SCENE_TUNING.lidReflector.desktopOnly && isMobileViewport);
        if (lidObject && shouldMountReflector) {
          const mirrorGeo = new THREE.PlaneGeometry(1.78, 1.32);
          lidMirror = new Reflector(mirrorGeo, {
            clipBias: 0.004,
            textureWidth: SCENE_TUNING.lidReflector.textureSize,
            textureHeight: SCENE_TUNING.lidReflector.textureSize,
            color: SCENE_TUNING.lidReflector.tintColor,
            shader: STAINLESS_REFLECTOR_SHADER,
            multisample: 0,
          });
          lidMirror.name = "ompreng_lid_mirror";
          const mirrorMat = lidMirror.material as THREE.ShaderMaterial;
          mirrorMat.transparent = true;
          mirrorMat.depthWrite = false;
          // Local lid space (Y-up): underside dome is at y=0.074, center at z=+0.855, facing -Y (toward food)
          lidMirror.position.set(0, 0.068, 0.855);
          lidMirror.rotation.x = Math.PI / 2;
          lidMirror.renderOrder = 2;

          // Hide the lid itself (and desk) during the planar pass so "MBG / SUS 304" never reflects onto itself
          const origBeforeRender = lidMirror.onBeforeRender;
          const targetLid = lidObject;
          lidMirror.onBeforeRender = function (r, s, c, geo, mat, grp) {
            const prevLidVis = targetLid.visible;
            const prevDeskVis = deskMeshes.map((m) => m.visible);
            targetLid.visible = false;
            for (const dm of deskMeshes) dm.visible = false;
            origBeforeRender.call(this, r, s, c, geo, mat, grp);
            targetLid.visible = prevLidVis;
            for (let i = 0; i < deskMeshes.length; i++) deskMeshes[i].visible = prevDeskVis[i];
          };

          lidObject.add(lidMirror);
          lidMeshes.push(lidMirror);
        }

        rootGroup = model;
        scene.add(model);
        renderer.shadowMap.needsUpdate = true;
        frameCount = 0;
        updateSteelCubeReflection();
        setLoaded(true);
      },
      undefined,
      () => {
        if (!disposed) setFailed(true);
      }
    );

    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let downX = 0;
    let downY = 0;

    const getPointerNDC = (ev: PointerEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((ev.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
      pointer.y = -((ev.clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1;
    };

    const getRaycastTargets = () => {
      // Lid is always clickable to open/close; food compartments are clickable when lid is open & stage interactive
      if (interactiveRef.current && lidTargetRef.current > 0.35) {
        return [...clickableMeshes, ...lidMeshes];
      }
      return lidMeshes;
    };

    const onPointerDown = (ev: PointerEvent) => {
      downX = ev.clientX;
      downY = ev.clientY;
    };

    const onPointerMove = (ev: PointerEvent) => {
      if (userDraggingRef.current) {
        renderer.domElement.style.cursor = "grabbing";
        return;
      }
      const targets = getRaycastTargets();
      if (targets.length === 0) {
        renderer.domElement.style.cursor = "grab";
        return;
      }
      getPointerNDC(ev);
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(targets, false);
      renderer.domElement.style.cursor = hits.length > 0 ? "pointer" : "grab";
    };

    const onPointerUp = (ev: PointerEvent) => {
      const moved = Math.hypot(ev.clientX - downX, ev.clientY - downY);
      if (moved > 6) return;
      const targets = getRaycastTargets();
      if (targets.length === 0) return;
      getPointerNDC(ev);
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(targets, false);
      if (hits.length > 0) {
        const hitObj = hits[0].object;
        if (lidMeshes.includes(hitObj)) {
          onToggleLidRef.current?.();
          return;
        }
        const ingId =
          mapMeshToIngredient(hitObj.name) || mapMeshToIngredient(hitObj.parent?.name || "");
        if (ingId) {
          onSelectRef.current(ingId);
        }
      }
    };

    renderer.domElement.addEventListener("pointerdown", onPointerDown);
    renderer.domElement.addEventListener("pointermove", onPointerMove);
    renderer.domElement.addEventListener("pointerup", onPointerUp);

    let canvasW = container.clientWidth || 640;
    let canvasH = Math.max(1, container.clientHeight || 420);

    const onResize = () => {
      canvasW = container.clientWidth || 640;
      canvasH = Math.max(1, container.clientHeight || 420);
      camera.aspect = canvasW / canvasH;
      camera.updateProjectionMatrix();
      renderer.setSize(canvasW, canvasH);
    };
    const ro = new ResizeObserver(onResize);
    ro.observe(container);

    let rafId = 0;
    let isInViewport = true;
    let isTabVisible = !document.hidden;
    let lastRenderTime = 0;
    const highlightColor = new THREE.Color(0x1f8a4c);
    const blackColor = new THREE.Color(0x000000);
    let currentLidOpen = 0;
    let frameCount = 0;
    let lastReflectedFocus: BowlIngredientId | null = null;
    let controlsMoving = false;
    let lastControlChangeAt = performance.now();

    const onControlsChange = () => {
      controlsMoving = true;
      lastControlChangeAt = performance.now();
    };
    controls.addEventListener("change", onControlsChange);

    const stopLoop = () => {
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
    };

    const startLoop = () => {
      if (!disposed && !rafId && isInViewport && isTabVisible) {
        rafId = requestAnimationFrame(animate);
      }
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
    io.observe(container);

    const onVisibilityChange = () => {
      isTabVisible = !document.hidden;
      if (isInViewport && isTabVisible) {
        startLoop();
      } else {
        stopLoop();
      }
    };
    document.addEventListener("visibilitychange", onVisibilityChange);

    const animate = (now: number) => {
      rafId = 0;
      if (disposed || !isInViewport || !isTabVisible) return;
      rafId = requestAnimationFrame(animate);

      // Pull latest scroll-driven motion targets without waiting for React re-renders
      const extMotion = externalMotionRef.current?.current;
      const targetLid = extMotion ? extMotion.lidOpenAmount : lidTargetRef.current;
      const targetOffX = extMotion ? extMotion.viewOffsetX : viewOffsetTargetRef.current.x;
      const targetOffY = extMotion ? extMotion.viewOffsetY : viewOffsetTargetRef.current.y;
      const targetZoom = extMotion ? extMotion.zoomScale : zoomScaleRef.current;
      lidTargetRef.current = targetLid;

      let needsRender =
        frameCount < 15 ||
        userDraggingRef.current ||
        needsTweenRef.current ||
        (controlsMoving && now - lastControlChangeAt < 450);

      // Smoothly update full-bleed camera projection offset
      const curOff = viewOffsetCurrentRef.current;
      const offDx = targetOffX - curOff.x;
      const offDy = targetOffY - curOff.y;
      if (Math.abs(offDx) > 0.0004 || Math.abs(offDy) > 0.0004) {
        curOff.x = THREE.MathUtils.lerp(curOff.x, targetOffX, 0.14);
        curOff.y = THREE.MathUtils.lerp(curOff.y, targetOffY, 0.14);
        needsRender = true;
      } else {
        curOff.x = targetOffX;
        curOff.y = targetOffY;
      }

      if (needsRender) {
        camera.setViewOffset(
          canvasW,
          canvasH,
          -curOff.x * canvasW,
          -curOff.y * canvasH,
          canvasW,
          canvasH
        );
      }

      if (rootGroup) {
        const targetX = targetZoom * 1.12;
        const targetY = targetZoom * 0.92;
        const targetZ = targetZoom;
        if (
          Math.abs(rootGroup.scale.x - targetX) > 0.0008 ||
          Math.abs(rootGroup.scale.y - targetY) > 0.0008 ||
          Math.abs(rootGroup.scale.z - targetZ) > 0.0008
        ) {
          rootGroup.scale.set(
            THREE.MathUtils.lerp(rootGroup.scale.x, targetX, 0.14),
            THREE.MathUtils.lerp(rootGroup.scale.y, targetY, 0.14),
            THREE.MathUtils.lerp(rootGroup.scale.z, targetZ, 0.14)
          );
          needsRender = true;
        }
        rootGroup.position.y = 0;
      }

      // Smooth scroll-driven stainless lid hinge animation (0 -> -82 deg)
      if (lidObject) {
        const prevLid = currentLidOpen;
        if (Math.abs(targetLid - currentLidOpen) > 0.0008) {
          currentLidOpen = THREE.MathUtils.lerp(currentLidOpen, targetLid, 0.12);
          needsRender = true;
        } else {
          currentLidOpen = targetLid;
        }
        lidObject.rotation.x = -currentLidOpen * ((82 * Math.PI) / 180);
        if (Math.abs(currentLidOpen - prevLid) > 0.002) {
          renderer.shadowMap.needsUpdate = true;
        }
        if (lidMirror) {
          lidMirror.visible = currentLidOpen > 0.12;
        }
      }

      // Periodically refresh CubeCamera reflection when food lifts or lid finishes transitioning
      frameCount += 1;
      if (
        steelMeshes.length > 0 &&
        (frameCount === 12 ||
          (focusedRef.current !== lastReflectedFocus && frameCount % 8 === 0))
      ) {
        lastReflectedFocus = focusedRef.current;
        updateSteelCubeReflection();
        needsRender = true;
      }

      if (needsTweenRef.current && !userDraggingRef.current) {
        camera.position.lerp(goalPosRef.current, 0.085);
        controls.target.lerp(goalTargetRef.current, 0.085);
        needsRender = true;
        if (
          camera.position.distanceTo(goalPosRef.current) < 0.015 &&
          controls.target.distanceTo(goalTargetRef.current) < 0.015
        ) {
          needsTweenRef.current = false;
        }
      }

      // Subtle tactile highlight on the selected food compartment or milk carton
      const activeId = focusedRef.current;
      for (const item of ingredientMeshes) {
        const isSelected = activeId !== null && item.id === activeId;
        const targetY = isSelected ? item.baseY + 0.055 : item.baseY;
        if (Math.abs(item.mesh.position.y - targetY) > 0.0005) {
          item.mesh.position.y = THREE.MathUtils.lerp(item.mesh.position.y, targetY, 0.12);
          needsRender = true;
        }

        const mats = Array.isArray(item.mesh.material)
          ? item.mesh.material
          : [item.mesh.material];
        for (const m of mats) {
          const std = m as THREE.MeshStandardMaterial;
          if (!std || !std.emissive) continue;
          const targetEmissive = isSelected ? highlightColor : blackColor;
          const targetInt = isSelected ? 0.22 : 0.0;
          if (Math.abs((std.emissiveIntensity ?? 0) - targetInt) > 0.003) {
            std.emissive.lerp(targetEmissive, 0.12);
            std.emissiveIntensity = THREE.MathUtils.lerp(
              std.emissiveIntensity ?? 0,
              targetInt,
              0.12
            );
            needsRender = true;
          }
        }
      }

      if (controlsMoving && now - lastControlChangeAt >= 450 && !userDraggingRef.current) {
        controlsMoving = false;
      }

      if (!needsRender && now - lastRenderTime < 250) {
        return;
      }

      controls.update();
      renderer.render(scene, camera);
      lastRenderTime = now;
    };
    startLoop();

    return () => {
      disposed = true;
      stopLoop();
      io.disconnect();
      document.removeEventListener("visibilitychange", onVisibilityChange);
      ro.disconnect();
      controls.removeEventListener("change", onControlsChange);
      controls.removeEventListener("start", onControlStart);
      controls.removeEventListener("end", onControlEnd);
      controls.dispose();
      renderer.domElement.removeEventListener("pointerdown", onPointerDown);
      renderer.domElement.removeEventListener("pointermove", onPointerMove);
      renderer.domElement.removeEventListener("pointerup", onPointerUp);
      for (const item of contactShadowDisposables) {
        item.geo.dispose();
        item.mat.dispose();
      }
      woodMaps.roughnessMap.dispose();
      woodMaps.bumpMap.dispose();
      steelMaps.roughnessMap.dispose();
      steelMaps.bumpMap.dispose();
      matteBump.dispose();
      trayAoTex.dispose();
      milkAoTex.dispose();
      cutleryAoTex.dispose();
      if (lidMirror) {
        lidMirror.geometry.dispose();
        lidMirror.dispose();
      }
      cubeRenderTarget.dispose();
      envTex.dispose();
      pmrem.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  if (failed) {
    return (
      <img
        src="/images/mbg-hero-floating.jpg"
        alt="Ompreng gizi seimbang MBG"
        className={`w-full h-full object-contain select-none ${className}`}
        draggable={false}
      />
    );
  }

  return (
    <div
      ref={containerRef}
      className={`relative w-full h-full touch-pan-y select-none transition-opacity duration-500 ${
        loaded ? "opacity-100" : "opacity-0"
      } ${className}`}
      aria-label="Model 3D ompreng gizi MBG di atas meja sekolah. Geser untuk memutar 360 derajat atau klik sekat makanan."
    />
  );
}
