"use client";

import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";

export type BowlIngredientId = "ayam" | "nasi" | "tempe_telur" | "sayur" | "buah" | "susu";

type CameraPreset = {
  pos: [number, number, number];
  target: [number, number, number];
};

const POV_PRESETS: Record<BowlIngredientId, CameraPreset> = {
  ayam: { pos: [-2.05, 1.80, 1.48], target: [-0.75, 0.16, 0.33] },
  nasi: { pos: [0.46, 1.85, 1.92], target: [0.22, 0.20, 0.33] },
  tempe_telur: { pos: [-1.70, 2.12, 0.86], target: [-0.82, 0.16, -0.37] },
  sayur: { pos: [-0.08, 2.25, 1.05], target: [-0.18, 0.18, -0.37] },
  buah: { pos: [1.54, 2.10, 0.88], target: [0.46, 0.16, -0.37] },
  susu: { pos: [2.52, 1.38, 1.42], target: [1.24, 0.42, -0.16] },
};

// Igloo.inc-style continuous scroll-scrubbed camera rail (smooth crane/dolly motion, no manual drag)
const SCROLL_POS_CURVE = new THREE.CatmullRomCurve3(
  [
    new THREE.Vector3(0.08, 1.82, 3.30),   // 0.00 Opening hero (lid closed)
    new THREE.Vector3(0.04, 2.48, 2.95),   // 0.16 Lid smoothly hinges open
    new THREE.Vector3(0.62, 3.45, 2.75),   // 0.32 Reveal all 5 compartments
    new THREE.Vector3(-1.45, 2.68, 2.38),  // 0.48 Glide around left side (Ayam/Tempe)
    new THREE.Vector3(1.75, 2.45, 2.40),   // 0.64 Sweep across to right side (WHO/Susu)
    new THREE.Vector3(0.00, 3.90, 3.22),   // 0.80 Elevated panoramic pullback (Ecosystem)
    new THREE.Vector3(-1.05, 2.55, 2.92),  // 1.00 Calm closing hero angle (Final CTA)
  ],
  false,
  "catmullrom",
  0.5
);

const SCROLL_TARGET_CURVE = new THREE.CatmullRomCurve3(
  [
    new THREE.Vector3(0.06, 0.22, -0.15),
    new THREE.Vector3(0.02, 0.20, -0.05),
    new THREE.Vector3(-0.10, 0.16, -0.04),
    new THREE.Vector3(0.06, 0.16, 0.02),
    new THREE.Vector3(0.04, 0.18, -0.02),
    new THREE.Vector3(0.00, 0.18, -0.08),
    new THREE.Vector3(0.14, 0.20, -0.05),
  ],
  false,
  "catmullrom",
  0.5
);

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

type BowlScene3DProps = {
  focusedSpot: BowlIngredientId | null;
  activeStage: number;
  interactive: boolean;
  /** 0..1 continuous scroll progress driving the cinematic camera rail */
  scrollProgress?: number;
  /** 0 = lid closed at opening, 1 = lid hinged fully open (~98 deg) */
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

export function BowlScene3D({
  focusedSpot,
  activeStage,
  interactive,
  scrollProgress = 0,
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
  const scrollTargetRef = useRef(scrollProgress);
  const scrollCurrentRef = useRef(scrollProgress);
  const lidTargetRef = useRef(lidOpenAmount);
  const viewOffsetTargetRef = useRef({ x: viewOffsetX, y: viewOffsetY });
  const viewOffsetCurrentRef = useRef({ x: viewOffsetX, y: viewOffsetY });
  const zoomScaleRef = useRef(zoomScale);
  const parallaxTargetRef = useRef({ x: 0, y: 0 });
  const parallaxCurrentRef = useRef({ x: 0, y: 0 });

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
    scrollTargetRef.current = Math.min(1, Math.max(0, scrollProgress));
  }, [scrollProgress]);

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

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(container.clientWidth || 640, container.clientHeight || 420);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.94;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();

    // Crisp studio environment reflection for realistic brushed SUS 304 stainless steel
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    scene.environmentIntensity = 0.72;

    const camera = new THREE.PerspectiveCamera(
      34,
      (container.clientWidth || 640) / Math.max(1, container.clientHeight || 420),
      0.1,
      45
    );
    const currentPos = new THREE.Vector3();
    const currentTarget = new THREE.Vector3();
    const desiredPos = new THREE.Vector3();
    const desiredTarget = new THREE.Vector3();
    SCROLL_POS_CURVE.getPointAt(0, currentPos);
    SCROLL_TARGET_CURVE.getPointAt(0, currentTarget);
    camera.position.copy(currentPos);
    camera.lookAt(currentTarget);

    // Warm sunlit lighting
    const hemiLight = new THREE.HemisphereLight(0xfafdf8, 0xb8ccb9, 0.65);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfff4de, 1.55);
    keyLight.position.set(4.5, 6.8, 4.4);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.radius = 4;
    keyLight.shadow.bias = -0.0004;
    keyLight.shadow.camera.near = 1;
    keyLight.shadow.camera.far = 18;
    const d = 3.2;
    keyLight.shadow.camera.left = -d;
    keyLight.shadow.camera.right = d;
    keyLight.shadow.camera.top = d;
    keyLight.shadow.camera.bottom = -d;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0xd6f0de, 0.55);
    rimLight.position.set(-4.5, 3.4, -3.5);
    scene.add(rimLight);

    const ingredientMeshes: { mesh: THREE.Mesh; id: BowlIngredientId; baseY: number }[] = [];
    const clickableMeshes: THREE.Object3D[] = [];
    const lidMeshes: THREE.Object3D[] = [];
    let rootGroup: THREE.Object3D | null = null;
    let lidObject: THREE.Object3D | null = null;
    let disposed = false;

    const loader = new GLTFLoader();
    loader.load(
      "/models/mbg-ompreng.glb?v=2",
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
            mesh.castShadow = true;
            mesh.receiveShadow = true;
            if (Array.isArray(mesh.material)) {
              mesh.material = mesh.material.map((m) => m.clone());
            } else if (mesh.material) {
              mesh.material = mesh.material.clone();
            }
            const parentName = (mesh.parent?.name || "").toLowerCase();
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
        rootGroup = model;
        scene.add(model);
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
      if (interactiveRef.current && lidTargetRef.current > 0.35) {
        return [...clickableMeshes, ...lidMeshes];
      }
      return lidMeshes;
    };

    const onWindowPointerMove = (ev: PointerEvent) => {
      const nx = (ev.clientX / Math.max(1, window.innerWidth)) * 2 - 1;
      const ny = (ev.clientY / Math.max(1, window.innerHeight)) * 2 - 1;
      parallaxTargetRef.current.x = THREE.MathUtils.clamp(nx, -1, 1);
      parallaxTargetRef.current.y = THREE.MathUtils.clamp(ny, -1, 1);
    };

    const onPointerDown = (ev: PointerEvent) => {
      downX = ev.clientX;
      downY = ev.clientY;
    };

    const onPointerMove = (ev: PointerEvent) => {
      const targets = getRaycastTargets();
      if (targets.length === 0) {
        renderer.domElement.style.cursor = "default";
        return;
      }
      getPointerNDC(ev);
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(targets, false);
      renderer.domElement.style.cursor = hits.length > 0 ? "pointer" : "default";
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

    window.addEventListener("pointermove", onWindowPointerMove, { passive: true });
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
    const highlightColor = new THREE.Color(0x1f8a4c);
    const blackColor = new THREE.Color(0x000000);
    let currentLidOpen = 0;

    const animate = () => {
      rafId = requestAnimationFrame(animate);

      // Silky scroll-scrubbed progress (feels like playing/scrubbing a video as you scroll)
      scrollCurrentRef.current = THREE.MathUtils.lerp(
        scrollCurrentRef.current,
        scrollTargetRef.current,
        0.075
      );
      parallaxCurrentRef.current.x = THREE.MathUtils.lerp(
        parallaxCurrentRef.current.x,
        parallaxTargetRef.current.x,
        0.05
      );
      parallaxCurrentRef.current.y = THREE.MathUtils.lerp(
        parallaxCurrentRef.current.y,
        parallaxTargetRef.current.y,
        0.05
      );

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

      if (rootGroup) {
        const targetX = zoomScaleRef.current * 1.12;
        const targetY = zoomScaleRef.current * 0.92;
        const targetZ = zoomScaleRef.current;
        rootGroup.scale.set(
          THREE.MathUtils.lerp(rootGroup.scale.x, targetX, 0.1),
          THREE.MathUtils.lerp(rootGroup.scale.y, targetY, 0.1),
          THREE.MathUtils.lerp(rootGroup.scale.z, targetZ, 0.1)
        );
        rootGroup.position.y = 0;
      }

      // Smooth scroll-driven stainless lid hinge animation (0 -> -98 deg upward)
      if (lidObject) {
        currentLidOpen = THREE.MathUtils.lerp(currentLidOpen, lidTargetRef.current, 0.1);
        lidObject.rotation.x = -currentLidOpen * ((98 * Math.PI) / 180);
      }

      // Camera target: close-up compartment POV if clicked, otherwise continuous scroll film rail
      const activeId = focusedRef.current;
      if (activeId && POV_PRESETS[activeId]) {
        desiredPos.set(...POV_PRESETS[activeId].pos);
        desiredTarget.set(...POV_PRESETS[activeId].target);
      } else {
        SCROLL_POS_CURVE.getPointAt(scrollCurrentRef.current, desiredPos);
        SCROLL_TARGET_CURVE.getPointAt(scrollCurrentRef.current, desiredTarget);
        // Subtle Igloo.inc-style cursor sway when cruising the scroll timeline
        desiredPos.x += parallaxCurrentRef.current.x * 0.14;
        desiredPos.y -= parallaxCurrentRef.current.y * 0.08;
      }

      currentPos.lerp(desiredPos, activeId ? 0.09 : 0.12);
      currentTarget.lerp(desiredTarget, activeId ? 0.09 : 0.12);
      camera.position.copy(currentPos);
      camera.lookAt(currentTarget);

      // Subtle tactile highlight on the selected food compartment or milk carton
      for (const item of ingredientMeshes) {
        const isSelected = activeId !== null && item.id === activeId;
        const targetY = isSelected ? item.baseY + 0.055 : item.baseY;
        item.mesh.position.y = THREE.MathUtils.lerp(item.mesh.position.y, targetY, 0.12);

        const mats = Array.isArray(item.mesh.material)
          ? item.mesh.material
          : [item.mesh.material];
        for (const m of mats) {
          const std = m as THREE.MeshStandardMaterial;
          if (!std || !std.emissive) continue;
          const targetEmissive = isSelected ? highlightColor : blackColor;
          std.emissive.lerp(targetEmissive, 0.12);
          std.emissiveIntensity = THREE.MathUtils.lerp(
            std.emissiveIntensity ?? 0,
            isSelected ? 0.22 : 0.0,
            0.12
          );
        }
      }

      renderer.render(scene, camera);
    };
    animate();

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      ro.disconnect();
      window.removeEventListener("pointermove", onWindowPointerMove);
      renderer.domElement.removeEventListener("pointerdown", onPointerDown);
      renderer.domElement.removeEventListener("pointermove", onPointerMove);
      renderer.domElement.removeEventListener("pointerup", onPointerUp);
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
      aria-label="Animasi 3D ompreng gizi MBG yang mengikuti scroll halaman."
    />
  );
}
