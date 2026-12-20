"use client";

import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";

export type BowlIngredientId = "ayam" | "alpukat" | "telur" | "tomat";

type CameraPreset = {
  pos: [number, number, number];
  target: [number, number, number];
};

const POV_PRESETS: Record<BowlIngredientId | "idle" | "hero", CameraPreset> = {
  hero: { pos: [0.0, 2.55, 3.55], target: [0.0, 0.34, 0.0] },
  idle: { pos: [0.22, 2.75, 3.25], target: [0.0, 0.42, 0.0] },
  ayam: { pos: [-2.15, 1.68, 1.48], target: [-0.42, 0.78, -0.04] },
  alpukat: { pos: [1.75, 2.52, -1.55], target: [0.35, 0.80, -0.28] },
  telur: { pos: [0.45, 1.56, 2.18], target: [0.18, 0.74, 0.32] },
  tomat: { pos: [1.95, 1.58, 1.42], target: [0.56, 0.72, 0.24] },
};

function mapMeshToIngredient(name: string): BowlIngredientId | null {
  const n = name.toLowerCase();
  if (n.includes("ayam")) return "ayam";
  if (n.includes("alpukat")) return "alpukat";
  if (n.includes("telur") || n.includes("nasi")) return "telur";
  if (n.includes("tomat")) return "tomat";
  return null;
}

type BowlScene3DProps = {
  focusedSpot: BowlIngredientId | null;
  activeStage: number;
  interactive: boolean;
  /** Fraction of viewport width to shift bowl center (-0.2 left, +0.2 right) */
  viewOffsetX?: number;
  /** Fraction of viewport height to shift bowl center (-0.2 up, +0.2 down) */
  viewOffsetY?: number;
  /** Camera distance multiplier (1 = default, >1 = slightly smaller) */
  zoomScale?: number;
  onSelectIngredient: (id: BowlIngredientId) => void;
  className?: string;
};

export function BowlScene3D({
  focusedSpot,
  activeStage,
  interactive,
  viewOffsetX = 0,
  viewOffsetY = 0,
  zoomScale = 1,
  onSelectIngredient,
  className = "",
}: BowlScene3DProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);

  // Refs synced with React props so the animation loop never re-creates the WebGL context
  const focusedRef = useRef<BowlIngredientId | null>(focusedSpot);
  const stageRef = useRef<number>(activeStage);
  const interactiveRef = useRef<boolean>(interactive);
  const onSelectRef = useRef(onSelectIngredient);
  const viewOffsetTargetRef = useRef({ x: viewOffsetX, y: viewOffsetY });
  const viewOffsetCurrentRef = useRef({ x: viewOffsetX, y: viewOffsetY });
  const zoomScaleRef = useRef(zoomScale);
  const userDraggingRef = useRef(false);
  const needsTweenRef = useRef(true);
  const presetKeyRef = useRef<BowlIngredientId | "idle" | "hero">("hero");
  const goalPosRef = useRef(new THREE.Vector3(...POV_PRESETS.hero.pos));
  const goalTargetRef = useRef(new THREE.Vector3(...POV_PRESETS.hero.target));

  useEffect(() => {
    onSelectRef.current = onSelectIngredient;
  }, [onSelectIngredient]);

  useEffect(() => {
    interactiveRef.current = interactive;
  }, [interactive]);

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
      : activeStage === 2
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

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(container.clientWidth || 640, container.clientHeight || 420);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.88;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();

    // Soft studio environment reflection (controlled intensity so colors stay rich)
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    scene.environmentIntensity = 0.42;

    const camera = new THREE.PerspectiveCamera(
      34,
      (container.clientWidth || 640) / Math.max(1, container.clientHeight || 420),
      0.1,
      40
    );
    camera.position.set(...POV_PRESETS.hero.pos);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.065;
    controls.enablePan = false;
    controls.enableZoom = false;
    controls.minPolarAngle = 0.25;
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

    // Balanced daylight-sage lighting (prevents highlight blowout)
    const hemiLight = new THREE.HemisphereLight(0xf6fbf7, 0x9ab09e, 0.55);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfff5e4, 1.45);
    keyLight.position.set(4.0, 6.5, 4.2);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.radius = 4;
    keyLight.shadow.bias = -0.0004;
    keyLight.shadow.camera.near = 1;
    keyLight.shadow.camera.far = 16;
    const d = 2.6;
    keyLight.shadow.camera.left = -d;
    keyLight.shadow.camera.right = d;
    keyLight.shadow.camera.top = d;
    keyLight.shadow.camera.bottom = -d;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0xcfead8, 0.48);
    rimLight.position.set(-4.2, 3.0, -3.5);
    scene.add(rimLight);

    // Soft floating shadow catcher underneath the sage stone
    const shadowPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(6, 6),
      new THREE.ShadowMaterial({ opacity: 0.14 })
    );
    shadowPlane.rotation.x = -Math.PI / 2;
    shadowPlane.position.y = -0.62;
    shadowPlane.receiveShadow = true;
    scene.add(shadowPlane);

    const ingredientMeshes: { mesh: THREE.Mesh; id: BowlIngredientId; baseY: number }[] = [];
    const clickableMeshes: THREE.Object3D[] = [];
    let rootGroup: THREE.Object3D | null = null;
    let disposed = false;

    const loader = new GLTFLoader();
    loader.load(
      "/models/mbg-bowl.glb?v=4",
      (gltf) => {
        if (disposed) return;
        const model = gltf.scene;
        model.traverse((child) => {
          if ((child as THREE.Mesh).isMesh) {
            const mesh = child as THREE.Mesh;
            mesh.castShadow = true;
            mesh.receiveShadow = true;
            // Clone materials per mesh so highlight emissive tweaks never bleed across objects
            if (Array.isArray(mesh.material)) {
              mesh.material = mesh.material.map((m) => m.clone());
            } else if (mesh.material) {
              mesh.material = mesh.material.clone();
            }
            const ingId = mapMeshToIngredient(mesh.name) || mapMeshToIngredient(mesh.parent?.name || "");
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

    // Pointer raycasting for clicking & hovering food directly on the 3D bowl
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let downX = 0;
    let downY = 0;

    const getPointerNDC = (ev: PointerEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((ev.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
      pointer.y = -((ev.clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1;
    };

    const onPointerDown = (ev: PointerEvent) => {
      downX = ev.clientX;
      downY = ev.clientY;
    };

    const onPointerMove = (ev: PointerEvent) => {
      if (!interactiveRef.current || clickableMeshes.length === 0 || userDraggingRef.current) {
        renderer.domElement.style.cursor = userDraggingRef.current ? "grabbing" : "grab";
        return;
      }
      getPointerNDC(ev);
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(clickableMeshes, false);
      renderer.domElement.style.cursor = hits.length > 0 ? "pointer" : "grab";
    };

    const onPointerUp = (ev: PointerEvent) => {
      const moved = Math.hypot(ev.clientX - downX, ev.clientY - downY);
      if (moved > 6 || !interactiveRef.current || clickableMeshes.length === 0) return;
      getPointerNDC(ev);
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(clickableMeshes, false);
      if (hits.length > 0) {
        const hitObj = hits[0].object;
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

    // Smooth animation loop
    let rafId = 0;
    const clock = new THREE.Clock();
    const highlightColor = new THREE.Color(0x1f8a4c);
    const blackColor = new THREE.Color(0x000000);

    const animate = () => {
      rafId = requestAnimationFrame(animate);
      const elapsed = clock.getElapsedTime();

      // Smoothly update full-bleed camera view offset so bowl glides without any box clipping
      const curOff = viewOffsetCurrentRef.current;
      const tgtOff = viewOffsetTargetRef.current;
      curOff.x = THREE.MathUtils.lerp(curOff.x, tgtOff.x, 0.12);
      curOff.y = THREE.MathUtils.lerp(curOff.y, tgtOff.y, 0.12);
      camera.setViewOffset(
        canvasW,
        canvasH,
        -curOff.x * canvasW,
        -curOff.y * canvasH,
        canvasW,
        canvasH
      );

      // Gentle scale adjustment per stage/viewport without cropping
      if (rootGroup) {
        const s = THREE.MathUtils.lerp(rootGroup.scale.x, zoomScaleRef.current, 0.12);
        rootGroup.scale.setScalar(s);
      }

      if (needsTweenRef.current && !userDraggingRef.current) {
        camera.position.lerp(goalPosRef.current, 0.08);
        controls.target.lerp(goalTargetRef.current, 0.08);
        if (
          camera.position.distanceTo(goalPosRef.current) < 0.015 &&
          controls.target.distanceTo(goalTargetRef.current) < 0.015
        ) {
          needsTweenRef.current = false;
        }
      }

      // Gentle alive bob when idle
      if (rootGroup && !focusedRef.current) {
        rootGroup.position.y = Math.sin(elapsed * 1.1) * 0.025;
      } else if (rootGroup) {
        rootGroup.position.y = THREE.MathUtils.lerp(rootGroup.position.y, 0, 0.1);
      }

      // Subtle tactile highlight: gentle lift + warm emerald sheen (zero hard outline circles)
      const activeId = focusedRef.current;
      for (const item of ingredientMeshes) {
        const isSelected = activeId !== null && item.id === activeId;
        const targetY = isSelected ? item.baseY + 0.05 : item.baseY;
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
            isSelected ? 0.18 : 0.0,
            0.12
          );
        }
      }

      controls.update();
      renderer.render(scene, camera);
    };
    animate();

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      ro.disconnect();
      controls.removeEventListener("start", onControlStart);
      controls.removeEventListener("end", onControlEnd);
      controls.dispose();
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
        alt="Mangkuk gizi seimbang MBG"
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
      aria-label="Model 3D mangkuk gizi MBG interaktif. Geser untuk memutar 360 derajat atau klik bahan makanan."
    />
  );
}
