"use client";

import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { Reflector } from "three/examples/jsm/objects/Reflector.js";

// Brushed SUS 304 planar mirror shader: reflects real 3D food, tray & desk onto the open stainless lid
// while keeping empty transparent sky invisible and preserving the embossed "MBG SUS 304" grain beneath.
const STAINLESS_REFLECTOR_SHADER = {
  name: "StainlessReflectorShader",
  uniforms: {
    color: { value: null },
    tDiffuse: { value: null },
    textureMatrix: { value: null },
    uOpacity: { value: 0.52 },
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
    varying vec4 vUv;
    varying vec2 vPlaneUv;

    #include <logdepthbuf_pars_fragment>

    void main() {
      #include <logdepthbuf_fragment>

      // Crisp 5-tap micro-brushed SUS 304 stainless mirror reflection
      vec2 projUv = vUv.xy / max(0.0001, vUv.w);
      vec4 c0 = texture2D(tDiffuse, projUv);
      vec4 c1 = texture2D(tDiffuse, projUv + vec2(0.0010, 0.0002));
      vec4 c2 = texture2D(tDiffuse, projUv - vec2(0.0010, 0.0002));
      vec4 c3 = texture2D(tDiffuse, projUv + vec2(0.0020, -0.0002));
      vec4 c4 = texture2D(tDiffuse, projUv - vec2(0.0020, -0.0002));
      vec4 base = c0 * 0.48 + (c1 + c2) * 0.18 + (c3 + c4) * 0.08;

      // Soft rounded-rectangle edge feathering + smooth vertical falloff from hinge upward
      // (eliminates any harsh horizontal cutoff line where the desk edge ends)
      vec2 edgeDist = min(vPlaneUv, 1.0 - vPlaneUv);
      float maskX = smoothstep(0.0, 0.12, edgeDist.x);
      float maskBottom = smoothstep(0.0, 0.08, vPlaneUv.y);
      float maskTop = smoothstep(0.88, 0.22, vPlaneUv.y);
      float edgeMask = maskX * maskBottom * maskTop;

      // Clean cool silver SUS 304 reflection tint + keep alpha proportional to reflected geometry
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

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(container.clientWidth || 640, container.clientHeight || 420);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.00;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();

    // Crisp studio environment reflection for realistic brushed SUS 304 stainless steel
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    scene.environmentIntensity = 0.86;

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

    // Studio food-photography 3-point lighting rig (warm key + cool sage rim + soft bounce fill)
    const hemiLight = new THREE.HemisphereLight(0xfafdf9, 0xa8beac, 0.68);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfff5e4, 1.85);
    keyLight.position.set(4.4, 6.6, 4.2);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(2048, 2048);
    keyLight.shadow.radius = 3;
    keyLight.shadow.bias = -0.00025;
    keyLight.shadow.normalBias = 0.018;
    keyLight.shadow.camera.near = 1;
    keyLight.shadow.camera.far = 18;
    const d = 3.2;
    keyLight.shadow.camera.left = -d;
    keyLight.shadow.camera.right = d;
    keyLight.shadow.camera.top = d;
    keyLight.shadow.camera.bottom = -d;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0xdff6e8, 0.72);
    rimLight.position.set(-4.2, 3.6, -3.6);
    scene.add(rimLight);

    const fillLight = new THREE.DirectionalLight(0xfff0d6, 0.36);
    fillLight.position.set(-3.2, 2.8, 3.4);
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
            mesh.castShadow = true;
            mesh.receiveShadow = true;
            if (Array.isArray(mesh.material)) {
              mesh.material = mesh.material.map((m) => m.clone());
            } else if (mesh.material) {
              mesh.material = mesh.material.clone();
            }
            const parentName = (mesh.parent?.name || "").toLowerCase();
            const isDeskPart = cname.includes("desk") || parentName.includes("desk");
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

            const clonedMats = Array.isArray(mesh.material)
              ? mesh.material
              : mesh.material
              ? [mesh.material]
              : [];
            for (const mat of clonedMats) {
              const std = mat as THREE.MeshStandardMaterial;
              if (!std) continue;
              if (std.map) std.map.anisotropy = maxAniso;
              if (std.normalMap) std.normalMap.anisotropy = maxAniso;
              if (isLid || parentName.startsWith("ompreng_lid")) {
                // Keep lid pure cool brushed SUS 304 silver (food mirror is handled by planar Reflector)
                std.metalness = 0.90;
                std.roughness = 0.16;
                std.envMap = envTex;
                std.envMapIntensity = 1.15;
                std.needsUpdate = true;
              } else if (isSteelPart || (std.metalness ?? 0) > 0.5) {
                std.metalness = 0.93;
                std.roughness = 0.10;
                std.envMap = cubeRenderTarget.texture;
                std.envMapIntensity = 1.25;
                std.needsUpdate = true;
              } else {
                std.envMapIntensity = 0.62;
              }
            }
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

        // Attach a perspective-accurate real-time planar mirror inside the recessed underside of the stainless lid!
        if (lidObject) {
          const mirrorGeo = new THREE.PlaneGeometry(1.78, 1.32);
          lidMirror = new Reflector(mirrorGeo, {
            clipBias: 0.004,
            textureWidth: 1024,
            textureHeight: 1024,
            color: 0xeaf0ee,
            shader: STAINLESS_REFLECTOR_SHADER,
            multisample: 2,
          });
          lidMirror.name = "ompreng_lid_mirror";
          const mirrorMat = lidMirror.material as THREE.ShaderMaterial;
          mirrorMat.transparent = true;
          mirrorMat.depthWrite = false;
          // Local lid space (Y-up): underside dome is at y=0.074, center at z=+0.855, facing -Y (toward food)
          lidMirror.position.set(0, 0.068, 0.855);
          lidMirror.rotation.x = Math.PI / 2;
          lidMirror.renderOrder = 2;

          // Hide the lid itself (and desk) during the planar mirror pass so "MBG / SUS 304" NEVER reflects onto itself
          // and no orange desk edge cuts across the middle of the lid!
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
    const highlightColor = new THREE.Color(0x1f8a4c);
    const blackColor = new THREE.Color(0x000000);
    let currentLidOpen = 0;
    let frameCount = 0;
    let lastReflectedFocus: BowlIngredientId | null = null;

    const animate = () => {
      rafId = requestAnimationFrame(animate);

      // Smoothly update full-bleed camera projection offset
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

      if (rootGroup) {
        const targetX = zoomScaleRef.current * 1.12;
        const targetY = zoomScaleRef.current * 0.92;
        const targetZ = zoomScaleRef.current;
        rootGroup.scale.set(
          THREE.MathUtils.lerp(rootGroup.scale.x, targetX, 0.12),
          THREE.MathUtils.lerp(rootGroup.scale.y, targetY, 0.12),
          THREE.MathUtils.lerp(rootGroup.scale.z, targetZ, 0.12)
        );
      }

      // Smooth scroll-driven stainless lid hinge animation (0 -> -82 deg so inner steel mirrors all food below!)
      if (lidObject) {
        currentLidOpen = THREE.MathUtils.lerp(currentLidOpen, lidTargetRef.current, 0.10);
        lidObject.rotation.x = -currentLidOpen * ((82 * Math.PI) / 180);
        if (lidMirror) {
          // Only render the planar food mirror while the lid is open enough to face the food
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
      }

      if (needsTweenRef.current && !userDraggingRef.current) {
        camera.position.lerp(goalPosRef.current, 0.085);
        controls.target.lerp(goalTargetRef.current, 0.085);
        if (
          camera.position.distanceTo(goalPosRef.current) < 0.015 &&
          controls.target.distanceTo(goalTargetRef.current) < 0.015
        ) {
          needsTweenRef.current = false;
        }
      }

      // Desk stays firmly grounded (no floating bobbing)
      if (rootGroup) {
        rootGroup.position.y = 0;
      }

      // Subtle tactile highlight on the selected food compartment or milk carton
      const activeId = focusedRef.current;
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
