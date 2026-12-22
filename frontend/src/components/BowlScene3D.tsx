"use client";

import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";

export type BowlIngredientId = "ayam" | "nasi" | "tempe_telur" | "sayur" | "buah" | "susu";

type NodeSpec = {
  id: BowlIngredientId;
  angle: number;
  radius: number;
  yOffset: number;
  color: number;
  emissive: number;
  shape: "octa" | "capsule" | "dodeca" | "torus" | "icosa" | "prism";
};

const ORBIT_NODES: NodeSpec[] = [
  { id: "ayam", angle: 0.35, radius: 1.92, yOffset: 0.24, color: 0xf59e0b, emissive: 0xb45309, shape: "octa" },
  { id: "nasi", angle: 1.40, radius: 2.02, yOffset: -0.18, color: 0xf8fafc, emissive: 0x94a3b8, shape: "capsule" },
  { id: "tempe_telur", angle: 2.45, radius: 1.88, yOffset: 0.34, color: 0xfbbf24, emissive: 0x92400e, shape: "dodeca" },
  { id: "sayur", angle: 3.50, radius: 1.98, yOffset: -0.12, color: 0x16a34a, emissive: 0x15803d, shape: "torus" },
  { id: "buah", angle: 4.55, radius: 1.90, yOffset: 0.28, color: 0xf43f5e, emissive: 0xbe123c, shape: "icosa" },
  { id: "susu", angle: 5.58, radius: 2.05, yOffset: -0.22, color: 0x14b8a6, emissive: 0x0f766e, shape: "prism" },
];

// Custom GLSL Living Botanical Energy Core (smooth procedural noise + Fresnel rim in MBG emerald palette)
const CORE_VERTEX_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uExpand;
  varying vec3 vNormal;
  varying vec3 vViewDir;
  varying float vDisp;

  float hash(vec3 p) {
    p = fract(p * 0.3183099 + 0.1);
    p *= 17.0;
    return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
  }

  float noise(vec3 x) {
    vec3 i = floor(x);
    vec3 f = fract(x);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(mix(hash(i + vec3(0,0,0)), hash(i + vec3(1,0,0)), f.x),
          mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
      mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x),
          mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y),
      f.z
    );
  }

  void main() {
    float n1 = noise(position * 2.2 + vec3(uTime * 0.38, -uTime * 0.25, uTime * 0.2));
    float n2 = noise(position * 4.4 - vec3(uTime * 0.28, uTime * 0.32, 0.0));
    float disp = (n1 * 0.65 + n2 * 0.35 - 0.5) * (0.14 + uExpand * 0.06);
    vDisp = disp;
    vec3 displaced = position + normal * disp;
    vec4 mvPos = modelViewMatrix * vec4(displaced, 1.0);
    vNormal = normalize(normalMatrix * normal);
    vViewDir = normalize(-mvPos.xyz);
    gl_Position = projectionMatrix * mvPos;
  }
`;

const CORE_FRAGMENT_SHADER = /* glsl */ `
  uniform float uTime;
  varying vec3 vNormal;
  varying vec3 vViewDir;
  varying float vDisp;

  void main() {
    float fresnel = pow(1.0 - max(dot(normalize(vNormal), normalize(vViewDir)), 0.0), 2.4);
    vec3 deepForest = vec3(0.067, 0.133, 0.098);   // #112219
    vec3 emerald    = vec3(0.082, 0.502, 0.239);   // #15803D
    vec3 vibrant    = vec3(0.133, 0.773, 0.369);   // #22C55E
    vec3 mintGlow   = vec3(0.840, 0.985, 0.900);   // #D6FBE6

    float band = smoothstep(-0.08, 0.09, vDisp + 0.02 * sin(uTime * 1.4));
    vec3 col = mix(deepForest, emerald, 0.45 + 0.55 * band);
    col = mix(col, vibrant, smoothstep(0.35, 0.95, band) * 0.65);
    col = mix(col, mintGlow, fresnel * 0.85);

    gl_FragColor = vec4(col, 0.96);
  }
`;

const PARTICLE_VERTEX_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uPixelRatio;
  attribute float aSize;
  attribute float aPhase;
  varying float vAlpha;

  void main() {
    vec3 p = position;
    p.y += sin(uTime * 0.45 + aPhase) * 0.16;
    p.x += cos(uTime * 0.32 + aPhase * 1.3) * 0.10;
    vec4 mvPos = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mvPos;
    gl_PointSize = aSize * uPixelRatio * (18.0 / max(1.0, -mvPos.z));
    vAlpha = 0.28 + 0.32 * (0.5 + 0.5 * sin(uTime * 0.8 + aPhase));
  }
`;

const PARTICLE_FRAGMENT_SHADER = /* glsl */ `
  varying float vAlpha;

  void main() {
    float d = length(gl_PointCoord - vec2(0.5));
    if (d > 0.5) discard;
    float soft = smoothstep(0.5, 0.08, d);
    vec3 col = mix(vec3(0.082, 0.502, 0.239), vec3(1.0, 1.0, 1.0), soft * 0.65);
    gl_FragColor = vec4(col, soft * vAlpha);
  }
`;

function buildNodeGeometry(shape: NodeSpec["shape"]): THREE.BufferGeometry {
  switch (shape) {
    case "octa":
      return new THREE.OctahedronGeometry(0.24, 0);
    case "capsule":
      return new THREE.CapsuleGeometry(0.14, 0.20, 8, 16);
    case "dodeca":
      return new THREE.DodecahedronGeometry(0.22, 0);
    case "torus":
      return new THREE.TorusGeometry(0.17, 0.068, 16, 36);
    case "icosa":
      return new THREE.IcosahedronGeometry(0.22, 0);
    case "prism":
      return new THREE.CylinderGeometry(0.16, 0.16, 0.32, 6);
  }
}

type BowlScene3DProps = {
  focusedSpot: BowlIngredientId | null;
  activeStage: number;
  interactive: boolean;
  /** 0 = prism sealed at opening, 1 = prism bloomed open revealing orbital nutrient nodes */
  lidOpenAmount?: number;
  /** Fraction of viewport width to shift scene center (-0.2 left, +0.2 right) */
  viewOffsetX?: number;
  /** Fraction of viewport height to shift scene center (-0.2 up, +0.2 down) */
  viewOffsetY?: number;
  /** Scale multiplier per stage/viewport */
  zoomScale?: number;
  onSelectIngredient: (id: BowlIngredientId) => void;
  onToggleLid?: () => void;
  className?: string;
};

const HERO_POS = new THREE.Vector3(0.0, 0.55, 5.25);
const HERO_TARGET = new THREE.Vector3(0.0, 0.0, 0.0);
const IDLE_POS = new THREE.Vector3(0.35, 1.15, 5.15);
const IDLE_TARGET = new THREE.Vector3(0.0, 0.0, 0.0);

export function BowlScene3D({
  focusedSpot,
  activeStage,
  interactive,
  lidOpenAmount = 0,
  viewOffsetX = 0,
  viewOffsetY = 0,
  zoomScale = 1,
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
  const expandTargetRef = useRef(lidOpenAmount);
  const viewOffsetTargetRef = useRef({ x: viewOffsetX, y: viewOffsetY });
  const viewOffsetCurrentRef = useRef({ x: viewOffsetX, y: viewOffsetY });
  const zoomScaleRef = useRef(zoomScale);
  const userDraggingRef = useRef(false);
  const needsTweenRef = useRef(false);
  const goalPosRef = useRef(HERO_POS.clone());
  const goalTargetRef = useRef(HERO_TARGET.clone());
  const nodeGroupsRef = useRef<Map<BowlIngredientId, THREE.Group>>(new Map());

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
    expandTargetRef.current = lidOpenAmount;
  }, [lidOpenAmount]);

  useEffect(() => {
    viewOffsetTargetRef.current.x = viewOffsetX;
    viewOffsetTargetRef.current.y = viewOffsetY;
    zoomScaleRef.current = zoomScale;
  }, [viewOffsetX, viewOffsetY, zoomScale]);

  useEffect(() => {
    focusedRef.current = focusedSpot;
    stageRef.current = activeStage;
    if (focusedSpot) {
      const grp = nodeGroupsRef.current.get(focusedSpot);
      if (grp) {
        const worldPos = new THREE.Vector3();
        grp.getWorldPosition(worldPos);
        const dir = worldPos.clone().normalize();
        if (dir.lengthSq() < 0.01) dir.set(0, 0, 1);
        goalTargetRef.current.copy(worldPos);
        goalPosRef.current
          .copy(worldPos)
          .addScaledVector(dir, 2.05)
          .add(new THREE.Vector3(0, 0.42, 0.55));
        needsTweenRef.current = true;
      }
    } else if (activeStage >= 2) {
      goalPosRef.current.copy(IDLE_POS);
      goalTargetRef.current.copy(IDLE_TARGET);
      needsTweenRef.current = true;
    } else {
      goalPosRef.current.copy(HERO_POS);
      goalTargetRef.current.copy(HERO_TARGET);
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

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    renderer.setPixelRatio(dpr);
    renderer.setSize(container.clientWidth || 640, container.clientHeight || 420);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();

    // Studio HDRI reflection environment for realistic crystal glass & brushed metal
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    scene.environmentIntensity = 0.9;

    const camera = new THREE.PerspectiveCamera(
      34,
      (container.clientWidth || 640) / Math.max(1, container.clientHeight || 420),
      0.1,
      50
    );
    camera.position.copy(HERO_POS);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.06;
    controls.enablePan = false;
    controls.enableZoom = false;
    controls.minPolarAngle = 0.25;
    controls.maxPolarAngle = Math.PI - 0.35;
    controls.target.copy(HERO_TARGET);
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

    // Sculptural studio lighting
    const hemiLight = new THREE.HemisphereLight(0xf6fff9, 0x94c9a9, 0.85);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xffffff, 1.9);
    keyLight.position.set(4.5, 6.2, 5.0);
    scene.add(keyLight);

    const emeraldFill = new THREE.DirectionalLight(0x86efac, 1.15);
    emeraldFill.position.set(-5.0, -2.0, 3.2);
    scene.add(emeraldFill);

    const rimLight = new THREE.DirectionalLight(0xe0f7ea, 1.1);
    rimLight.position.set(-2.5, 4.5, -5.0);
    scene.add(rimLight);

    const rootGroup = new THREE.Group();
    scene.add(rootGroup);

    const disposables: Array<{ dispose: () => void }> = [];

    // 1. Living Botanical Energy Core (Custom GLSL Shader)
    const coreGeo = new THREE.IcosahedronGeometry(0.68, 5);
    const coreUniforms = {
      uTime: { value: 0 },
      uExpand: { value: 0 },
    };
    const coreMat = new THREE.ShaderMaterial({
      vertexShader: CORE_VERTEX_SHADER,
      fragmentShader: CORE_FRAGMENT_SHADER,
      uniforms: coreUniforms,
      transparent: true,
    });
    const coreMesh = new THREE.Mesh(coreGeo, coreMat);
    rootGroup.add(coreMesh);
    disposables.push(coreGeo, coreMat);

    // 2. Outer Frosted Crystal Glass Shell (Igloo-inspired faceted physical glass)
    const shellGeo = new THREE.IcosahedronGeometry(1.16, 1);
    const shellMat = new THREE.MeshPhysicalMaterial({
      color: 0xeafaf0,
      transmission: 0.84,
      opacity: 1,
      transparent: true,
      roughness: 0.14,
      metalness: 0.04,
      ior: 1.48,
      thickness: 1.35,
      attenuationColor: new THREE.Color(0x16a34a),
      attenuationDistance: 2.4,
      clearcoat: 1.0,
      clearcoatRoughness: 0.08,
      iridescence: 0.55,
      iridescenceIOR: 1.32,
      flatShading: true,
    });
    const shellMesh = new THREE.Mesh(shellGeo, shellMat);
    shellMesh.name = "mbg_prism_shell";
    rootGroup.add(shellMesh);
    disposables.push(shellGeo, shellMat);

    // Subtle crisp wireframe facet lines around the glass prism
    const wireGeo = new THREE.EdgesGeometry(shellGeo);
    const wireMat = new THREE.LineBasicMaterial({
      color: 0x15803d,
      transparent: true,
      opacity: 0.22,
    });
    const wireLines = new THREE.LineSegments(wireGeo, wireMat);
    shellMesh.add(wireLines);
    disposables.push(wireGeo, wireMat);

    // 3. Three Precision Hairline Orbital Rings
    const rings: THREE.Mesh[] = [];
    const ringSpecs = [
      { r: 1.68, rx: 1.18, ry: 0.28, op: 0.36, col: 0x15803d },
      { r: 1.98, rx: 1.42, ry: -0.45, op: 0.24, col: 0x112219 },
      { r: 2.28, rx: 0.88, ry: 0.62, op: 0.18, col: 0x16a34a },
    ];
    for (const rs of ringSpecs) {
      const rGeo = new THREE.TorusGeometry(rs.r, 0.0055, 12, 128);
      const rMat = new THREE.MeshStandardMaterial({
        color: rs.col,
        metalness: 0.82,
        roughness: 0.24,
        transparent: true,
        opacity: rs.op,
      });
      const rMesh = new THREE.Mesh(rGeo, rMat);
      rMesh.rotation.set(rs.rx, rs.ry, 0);
      rootGroup.add(rMesh);
      rings.push(rMesh);
      disposables.push(rGeo, rMat);
    }

    // 4. Six Sculpted Orbital Nutrient Artifacts (Clickable -> real 3D POV focus)
    const orbitRoot = new THREE.Group();
    rootGroup.add(orbitRoot);

    const clickableMeshes: THREE.Object3D[] = [];
    const nodeEntries: Array<{
      spec: NodeSpec;
      group: THREE.Group;
      mesh: THREE.Mesh;
      halo: THREE.Mesh;
      mat: THREE.MeshPhysicalMaterial;
    }> = [];
    nodeGroupsRef.current.clear();

    const haloGeo = new THREE.TorusGeometry(0.32, 0.007, 10, 48);
    disposables.push(haloGeo);

    for (const spec of ORBIT_NODES) {
      const grp = new THREE.Group();
      const geo = buildNodeGeometry(spec.shape);
      const mat = new THREE.MeshPhysicalMaterial({
        color: spec.color,
        emissive: new THREE.Color(spec.emissive),
        emissiveIntensity: 0.14,
        roughness: 0.18,
        metalness: 0.12,
        transmission: 0.32,
        thickness: 0.7,
        ior: 1.42,
        clearcoat: 1.0,
        clearcoatRoughness: 0.1,
        flatShading: spec.shape === "octa" || spec.shape === "dodeca" || spec.shape === "icosa",
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.userData.ingredientId = spec.id;
      grp.add(mesh);

      const haloMat = new THREE.MeshStandardMaterial({
        color: spec.color,
        metalness: 0.7,
        roughness: 0.25,
        transparent: true,
        opacity: 0.42,
      });
      const halo = new THREE.Mesh(haloGeo, haloMat);
      halo.rotation.x = Math.PI / 2.4;
      grp.add(halo);

      grp.position.set(
        Math.cos(spec.angle) * spec.radius,
        spec.yOffset,
        Math.sin(spec.angle) * spec.radius
      );

      orbitRoot.add(grp);
      clickableMeshes.push(mesh);
      nodeGroupsRef.current.set(spec.id, grp);
      nodeEntries.push({ spec, group: grp, mesh, halo, mat });
      disposables.push(geo, mat, haloMat);
    }

    // 5. Architectural Soft-Bokeh Botanical Particle Field (GPU Points Shader)
    const particleCount = 200;
    const positions = new Float32Array(particleCount * 3);
    const sizes = new Float32Array(particleCount);
    const phases = new Float32Array(particleCount);
    for (let i = 0; i < particleCount; i++) {
      const r = 1.6 + Math.random() * 3.6;
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      positions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      positions[i * 3 + 1] = r * Math.cos(phi) * 0.72;
      positions[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
      sizes[i] = 1.4 + Math.random() * 2.8;
      phases[i] = Math.random() * Math.PI * 2;
    }
    const pGeo = new THREE.BufferGeometry();
    pGeo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    pGeo.setAttribute("aSize", new THREE.BufferAttribute(sizes, 1));
    pGeo.setAttribute("aPhase", new THREE.BufferAttribute(phases, 1));
    const pUniforms = {
      uTime: { value: 0 },
      uPixelRatio: { value: dpr },
    };
    const pMat = new THREE.ShaderMaterial({
      vertexShader: PARTICLE_VERTEX_SHADER,
      fragmentShader: PARTICLE_FRAGMENT_SHADER,
      uniforms: pUniforms,
      transparent: true,
      depthWrite: false,
    });
    const particles = new THREE.Points(pGeo, pMat);
    rootGroup.add(particles);
    disposables.push(pGeo, pMat);

    // Raycasting for clicking orbital nodes or center crystal
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let downX = 0;
    let downY = 0;

    const getPointerNDC = (ev: PointerEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((ev.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
      pointer.y = -((ev.clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1;
    };

    const getTargets = () =>
      interactiveRef.current ? [...clickableMeshes, shellMesh] : [shellMesh];

    const onPointerDown = (ev: PointerEvent) => {
      downX = ev.clientX;
      downY = ev.clientY;
    };

    const onPointerMove = (ev: PointerEvent) => {
      if (userDraggingRef.current) {
        renderer.domElement.style.cursor = "grabbing";
        return;
      }
      getPointerNDC(ev);
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(getTargets(), false);
      renderer.domElement.style.cursor = hits.length > 0 ? "pointer" : "grab";
    };

    const onPointerUp = (ev: PointerEvent) => {
      const moved = Math.hypot(ev.clientX - downX, ev.clientY - downY);
      if (moved > 6) return;
      getPointerNDC(ev);
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(getTargets(), false);
      if (hits.length > 0) {
        const hitObj = hits[0].object;
        if (hitObj === shellMesh) {
          onToggleLidRef.current?.();
          return;
        }
        const ingId = hitObj.userData.ingredientId as BowlIngredientId | undefined;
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

    setLoaded(true);

    let rafId = 0;
    const clock = new THREE.Clock();
    let currentExpand = 0;

    const animate = () => {
      rafId = requestAnimationFrame(animate);
      const t = clock.getElapsedTime();

      coreUniforms.uTime.value = t;
      pUniforms.uTime.value = t;

      // Smoothly bloom/expand sculpture past Stage 1
      currentExpand = THREE.MathUtils.lerp(currentExpand, expandTargetRef.current, 0.08);
      coreUniforms.uExpand.value = currentExpand;

      // Smoothly update full-bleed camera projection offset
      const curOff = viewOffsetCurrentRef.current;
      const tgtOff = viewOffsetTargetRef.current;
      curOff.x = THREE.MathUtils.lerp(curOff.x, tgtOff.x, 0.1);
      curOff.y = THREE.MathUtils.lerp(curOff.y, tgtOff.y, 0.1);
      camera.setViewOffset(
        canvasW,
        canvasH,
        -curOff.x * canvasW,
        -curOff.y * canvasH,
        canvasW,
        canvasH
      );

      // Smooth overall scale per stage/viewport
      const targetScale = zoomScaleRef.current * 1.15;
      rootGroup.scale.setScalar(THREE.MathUtils.lerp(rootGroup.scale.x, targetScale, 0.1));

      // Gentle levitation & sculptural rotation
      rootGroup.position.y = Math.sin(t * 0.9) * 0.06;
      shellMesh.rotation.y = t * 0.14;
      shellMesh.rotation.x = Math.sin(t * 0.25) * 0.12;
      const shellScale = 1.0 + currentExpand * 0.12;
      shellMesh.scale.setScalar(shellScale);

      coreMesh.rotation.y = -t * 0.22;
      coreMesh.scale.setScalar(0.92 + currentExpand * 0.16);

      rings[0].rotation.z = t * 0.16;
      rings[1].rotation.z = -t * 0.12;
      rings[2].rotation.z = t * 0.09;

      // Pause orbit rotation when user inspects a specific nutrient node so camera stays locked on it
      const activeId = focusedRef.current;
      if (!activeId) {
        orbitRoot.rotation.y += 0.0028;
      }

      const orbitSpread = 0.68 + currentExpand * 0.36;
      for (const entry of nodeEntries) {
        const isSelected = activeId === entry.spec.id;
        const r = entry.spec.radius * orbitSpread;
        const bob = Math.sin(t * 1.5 + entry.spec.angle) * 0.07;
        entry.group.position.set(
          Math.cos(entry.spec.angle) * r,
          entry.spec.yOffset * orbitSpread + bob,
          Math.sin(entry.spec.angle) * r
        );
        entry.mesh.rotation.y = t * 0.65 + entry.spec.angle;
        entry.mesh.rotation.x = t * 0.35;
        entry.halo.rotation.z = -t * 0.8;

        const targetNodeScale = isSelected ? 1.42 : activeId ? 0.86 : 1.0;
        entry.group.scale.setScalar(THREE.MathUtils.lerp(entry.group.scale.x, targetNodeScale, 0.12));
        entry.mat.emissiveIntensity = THREE.MathUtils.lerp(
          entry.mat.emissiveIntensity,
          isSelected ? 0.55 : 0.14,
          0.12
        );
      }

      // Smooth camera tween on stage change or node focus
      if (needsTweenRef.current && !userDraggingRef.current) {
        camera.position.lerp(goalPosRef.current, 0.075);
        controls.target.lerp(goalTargetRef.current, 0.075);
        if (
          camera.position.distanceTo(goalPosRef.current) < 0.02 &&
          controls.target.distanceTo(goalTargetRef.current) < 0.02
        ) {
          needsTweenRef.current = false;
        }
      }

      controls.update();
      renderer.render(scene, camera);
    };
    animate();

    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
      controls.removeEventListener("start", onControlStart);
      controls.removeEventListener("end", onControlEnd);
      controls.dispose();
      renderer.domElement.removeEventListener("pointerdown", onPointerDown);
      renderer.domElement.removeEventListener("pointermove", onPointerMove);
      renderer.domElement.removeEventListener("pointerup", onPointerUp);
      for (const item of disposables) item.dispose();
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
      <div
        className={`w-full h-full flex items-center justify-center bg-[#EEF6F0] ${className}`}
        aria-label="Visual 3D prisma nutrisi MBG"
      />
    );
  }

  return (
    <div
      ref={containerRef}
      className={`relative w-full h-full touch-pan-y select-none transition-opacity duration-500 ${
        loaded ? "opacity-100" : "opacity-0"
      } ${className}`}
      aria-label="Skulptur 3D kristal nutrisi MBG interaktif. Geser untuk putar 360 derajat atau klik nodus gizi."
    />
  );
}
