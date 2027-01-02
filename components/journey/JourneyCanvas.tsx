'use client';

import { Component, Suspense, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import { MODELS } from '@/lib/site';
import { CAMERA_KEYS, EXPLORE_ZONES, SKY_FADE_END, SKY_FADE_START, STAGE_THRESHOLDS, adaptiveFov, type ZoneId } from './journeyData';
import { MODEL_QUEUE, isModelPrefetched, prefetchModel, type WarmGroup } from './modelPrefetch';
import {
  createGymEnvironment,
  enhanceInteriorMaterials,
  enhanceMansionMaterials,
  preloadPbrTextures,
} from './pbrMaterials';

// KHR_draco_mesh_compression decoder is self-hosted under /public/draco (never a third-party CDN).
useGLTF.setDecoderPath('/draco/');

export type { WarmGroup };

export type JourneyCanvasProps = {
  /** false while the journey section is scrolled out of view: the render loop is paused (D-040) */
  active: boolean;
  progressRef: React.MutableRefObject<number>;
  lookRef: React.MutableRefObject<{ x: number; y: number }>;
  draggingRef: React.MutableRefObject<boolean>;
  stage: number;
  explore: boolean;
  zone: ZoneId;
  night: boolean;
  tier: 'high' | 'low';
  onReady: () => void;
  onFatal: () => void;
  /** the static interior models (shell/floor/lighting/…) have resolved */
  onBaseReady: () => void;
  /** the equipment models for the floor have resolved */
  onEquipReady: () => void;
  /** background warm-up finished for a model group (fired before its scroll stage is reached) */
  onWarm: (group: WarmGroup) => void;
};

/* ────────────────────────── error boundary ────────────────────────── */

class ModelBoundary extends Component<{ children: ReactNode; onError: () => void }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(err: unknown) {
    console.error('[journey] model failed to load', err);
    this.props.onError();
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

/* ────────────────────────── background warm-up queue ────────────────────────── */

/**
 * D-039: decode + cache every journey model as its prefetched bytes land, strictly in story order
 * (Shree Mansion → stairs → interior shell → equipment). Each resolved GLTF lands in drei's shared
 * loader cache, so the stage layers below mount without a network wait, and the scene can keep the
 * night-sky photo up (see Journey.tsx) instead of showing an empty dark canvas. Purely additive: if a
 * warm-up load fails here we skip it and let the stage layer's own error boundary handle it on mount.
 */
function WarmModel({ url, onDone }: { url: string; onDone: () => void }) {
  useGLTF(url);
  const doneRef = useRef(onDone);
  doneRef.current = onDone;
  const fired = useRef(false);
  useEffect(() => {
    if (fired.current) return;
    fired.current = true;
    doneRef.current();
  }, [url]);
  return null;
}

class WarmBoundary extends Component<{ children: ReactNode; onSkip: () => void }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(err: unknown) {
    console.warn('[journey] warm-up decode failed; the scene layer will retry it when needed', err);
    this.props.onSkip();
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

function WarmQueue({ onWarm }: { onWarm: (group: WarmGroup) => void }) {
  const [idx, setIdx] = useState(0);
  const [readyUrl, setReadyUrl] = useState<string | null>(() => {
    const first = MODEL_QUEUE[0];
    return first && isModelPrefetched(first.url) ? first.url : null;
  });
  const item = idx < MODEL_QUEUE.length ? MODEL_QUEUE[idx] : null;
  const url = item?.url ?? '';

  // Wait for the prefetch bytes before mounting <WarmModel> (GLTFLoader then reads the HTTP cache, so
  // the file is never downloaded twice while the prefetch is still in flight).
  useEffect(() => {
    if (!url || readyUrl === url) return;
    let alive = true;
    prefetchModel(url).then(() => {
      if (alive) setReadyUrl(url);
    });
    return () => {
      alive = false;
    };
  }, [url, readyUrl]);

  if (!item || readyUrl !== item.url) return null;
  const onDone = () => {
    if (item.last) onWarm(item.group);
    setIdx((i) => i + 1);
  };
  return (
    <WarmBoundary key={item.url} onSkip={onDone}>
      <Suspense fallback={null}>
        <WarmModel url={item.url} onDone={onDone} />
      </Suspense>
    </WarmBoundary>
  );
}

/**
 * Delays GLTFLoader until the single prefetch request for this URL has landed (bytes in the HTTP
 * cache), so a fast scroll or "Explore" tap can never race the prefetch queue into a second download.
 * If the prefetch failed, it settles anyway and GLTFLoader retries normally.
 */
function PrefetchGate({ url, children }: { url: string; children: ReactNode }) {
  const [readyUrl, setReadyUrl] = useState<string | null>(() => (isModelPrefetched(url) ? url : null));
  useEffect(() => {
    if (readyUrl === url) return;
    let alive = true;
    prefetchModel(url).then(() => {
      if (alive) setReadyUrl(url);
    });
    return () => {
      alive = false;
    };
  }, [url, readyUrl]);
  return readyUrl === url ? <>{children}</> : null;
}

/* ────────────────────────── camera path ────────────────────────── */

function smoothstep(t: number) {
  return t * t * (3 - 2 * t);
}

const _pos = new THREE.Vector3();
const _tgt = new THREE.Vector3();
const _fov = { value: 55 };

function samplePath(p: number) {
  const keys = CAMERA_KEYS;
  const clamped = Math.min(1, Math.max(0, p));
  let i = 0;
  while (i < keys.length - 2 && clamped > keys[i + 1].p) i += 1;
  const a = keys[i];
  const b = keys[i + 1];
  const span = Math.max(1e-5, b.p - a.p);
  const t = smoothstep(Math.min(1, Math.max(0, (clamped - a.p) / span)));
  _pos.set(
    a.pos[0] + (b.pos[0] - a.pos[0]) * t,
    a.pos[1] + (b.pos[1] - a.pos[1]) * t,
    a.pos[2] + (b.pos[2] - a.pos[2]) * t,
  );
  _tgt.set(
    a.tgt[0] + (b.tgt[0] - a.tgt[0]) * t,
    a.tgt[1] + (b.tgt[1] - a.tgt[1]) * t,
    a.tgt[2] + (b.tgt[2] - a.tgt[2]) * t,
  );
  _fov.value = a.fov + (b.fov - a.fov) * t;
}

const UP = new THREE.Vector3(0, 1, 0);

function CameraRig({
  progressRef,
  lookRef,
  draggingRef,
  explore,
  zone,
  onCamera,
}: Pick<JourneyCanvasProps, 'progressRef' | 'lookRef' | 'draggingRef' | 'explore' | 'zone'> & {
  onCamera?: (camera: THREE.Camera) => void;
}) {
  const { camera } = useThree();
  const sPos = useRef(new THREE.Vector3(0, 17, 62));
  const sTgt = useRef(new THREE.Vector3(-34, 44, -320));
  const sFov = useRef(55);
  const first = useRef(true);

  useEffect(() => {
    onCamera?.(camera);
  }, [camera, onCamera]);

  useFrame((state, dt) => {
    const delta = Math.min(0.05, dt);
    const p = progressRef.current;
    let gone = false;
    if (explore) {
      const z = EXPLORE_ZONES[zone] || EXPLORE_ZONES.turf;
      _pos.set(z.pos[0], z.pos[1], z.pos[2]);
      _tgt.set(z.tgt[0], z.tgt[1], z.tgt[2]);
      _fov.value = z.fov;
      gone = true;
    } else {
      samplePath(p);
    }
    // portrait phones: widen the lens so the authored framing is not cropped into a keyhole
    const aspect = state.size.width / Math.max(1, state.size.height);
    const fovTarget = adaptiveFov(_fov.value, aspect);
    if (first.current) {
      sPos.current.copy(_pos);
      sTgt.current.copy(_tgt);
      sFov.current = fovTarget;
      first.current = false;
    } else {
      const rate = gone ? 4.2 : 5.2;
      const k = 1 - Math.exp(-delta * rate);
      sPos.current.lerp(_pos, k);
      sTgt.current.lerp(_tgt, k);
      sFov.current += (fovTarget - sFov.current) * k;
    }
    const cam = camera as THREE.PerspectiveCamera;
    cam.position.copy(sPos.current);
    // subtle breathing drift so pauses feel alive
    const t = state.clock.elapsedTime;
    const drift = 0.03;
    cam.position.x += Math.sin(t * 0.35) * drift;
    cam.position.y += Math.sin(t * 0.27 + 1.3) * drift * 0.6;
    cam.up.copy(UP);
    cam.lookAt(sTgt.current);
    const look = lookRef.current;
    if (!explore && !draggingRef.current) {
      look.x = THREE.MathUtils.damp(look.x, 0, 2.6, delta);
      look.y = THREE.MathUtils.damp(look.y, 0, 2.6, delta);
    } else if (!draggingRef.current) {
      // keep user-look in explore mode (no auto-return)
    }
    if (Math.abs(look.x) > 0.0005) cam.rotateOnWorldAxis(UP, -look.x);
    if (Math.abs(look.y) > 0.0005) cam.rotateX(-look.y);
    if (Math.abs(cam.fov - sFov.current) > 0.02) {
      cam.fov = sFov.current;
      cam.updateProjectionMatrix();
    }
  });
  return null;
}

/* ────────────────────────── model helpers ────────────────────────── */

type ModelProps = {
  url: string;
  position?: [number, number, number];
  rotation?: [number, number, number];
  scale?: number;
  configure?: (scene: THREE.Object3D) => void;
};

function Model(props: ModelProps) {
  return (
    <PrefetchGate url={props.url}>
      <GltfModel {...props} />
    </PrefetchGate>
  );
}

function GltfModel({ url, position, rotation, scale, configure }: ModelProps) {
  const gltf = useGLTF(url);
  const object = useMemo(() => {
    const clone = gltf.scene.clone(true);
    clone.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (mesh.isMesh) {
        mesh.castShadow = false;
        mesh.receiveShadow = false;
      }
    });
    if (configure) configure(clone);
    return clone;
  }, [gltf.scene, configure]);
  return <primitive object={object} position={position} rotation={rotation} scale={scale} dispose={null} />;
}

/**
 * D-041: the night-sky photo now clears while the camera is still gliding toward the street, and at
 * that distance the authored 190×84 `MN_NightSky` backdrop quad (sized for the close-up hero framing)
 * would show its rectangular edge mid-screen. The same artwork is rendered as the scene background
 * during the Shree Mansion fly-in instead (see Atmosphere): it fills every viewport edge-to-edge at any
 * aspect, stays pixel-consistent with the hero framing, and the quad itself is hidden so no seam exists.
 */
let mansionSkyTexture: THREE.Texture | null = null;

function configureMansionBackdrop(object: THREE.Object3D) {
  object.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    const mat = mats.find((m) => m && /NightSky/i.test(m.name)) as THREE.MeshStandardMaterial | undefined;
    if (!mat) return;
    mansionSkyTexture = mat.map ?? mat.emissiveMap ?? null;
    mesh.visible = false;
  });
}

function configureMansion(object: THREE.Object3D) {
  // night Shree Mansion GLB: alpha-cut leaf cards + slightly lifted practicals
  object.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const mat of mats) {
      const m = mat as THREE.MeshStandardMaterial;
      if (!m) continue;
      if (/leaf/i.test(m.name)) {
        m.transparent = false;
        m.alphaTest = 0.45;
        m.depthWrite = true;
        m.side = THREE.DoubleSide;
      }
      m.needsUpdate = true;
    }
  });
  configureMansionBackdrop(object);
  // D-042: CC0 PBR micro-detail maps + environment reflection weighting (night street stays authored)
  enhanceMansionMaterials(object);
}

/** D-042: shared material enhancer for the stairs + gym interior + equipment GLBs (CC0 detail maps, env weights). */
function configureInteriorModel(object: THREE.Object3D) {
  enhanceInteriorMaterials(object);
}

/* ────────────────────────── stage layers ────────────────────────── */

/**
 * D-039: compile the shaders for this layer's materials as soon as its models are in the scene
 * tree, even while the group is still hidden behind the night-sky photo. Without this, the first
 * frame that reveals a layer (a fast scroll into the gym floor) stalls while WebGL compiles its
 * programs, which used to read as a short dark flash. Purely a warm-up hint — failures are ignored.
 */
function Precompile({ interiorLights }: { interiorLights?: React.MutableRefObject<THREE.Group | null> }) {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const camera = useThree((s) => s.camera);
  useEffect(() => {
    // The interior point-light rig is hidden until the gym floor is visible; show it for the compile
    // call so those materials are compiled once, with the same lights they will actually render with.
    const lights = interiorLights?.current ?? null;
    const restore = lights && !lights.visible;
    if (restore && lights) lights.visible = true;
    try {
      gl.compile(scene, camera);
    } catch {
      /* non-fatal */
    } finally {
      if (restore && lights) lights.visible = false;
    }
  }, [gl, scene, camera, interiorLights]);
  return null;
}

/**
 * The above-clouds night flight (photo visible until ~0.22, gone by 0.30, D-041) is a public-domain NASA
 * photo layered over the canvas (see Journey.tsx), so there is no sky or city GLB to stream. Signal ready once the canvas is live.
 */
function ReadyProbe({ onReady }: { onReady: () => void }) {
  useEffect(() => {
    onReady();
  }, [onReady]);
  return null;
}

function MansionLayer({ progressRef, explore }: { progressRef: React.MutableRefObject<number>; explore: boolean }) {
  const ref = useRef<THREE.Group>(null!);
  useFrame(() => {
    const p = progressRef.current;
    // explore mode always shows the gym floor, never the street scene.
    // D-041: the layer opens as soon as the night-sky photo starts fading (SKY_FADE_START) so the
    // cross-fade ends on the 3D building instead of leaving the photo up through the Shree Mansion chapter.
    if (ref.current) ref.current.visible = !explore && p >= SKY_FADE_START && p < 0.452;
  });
  return (
    <group ref={ref}>
      <Model url={MODELS.mansion} configure={configureMansion} />
      <Precompile />
    </group>
  );
}

function StairsLayer({ progressRef, explore }: { progressRef: React.MutableRefObject<number>; explore: boolean }) {
  const ref = useRef<THREE.Group>(null!);
  useFrame(() => {
    const p = progressRef.current;
    if (ref.current) ref.current.visible = !explore && p >= 0.438 && p < 0.598;
  });
  return (
    <group ref={ref}>
      <Model url={MODELS.stair} configure={configureInteriorModel} />
      <Precompile />
    </group>
  );
}

/** Fires once the models inside its Suspense boundary have resolved (used for the explore-mode loading pill). */
function LoadProbe({ onReady }: { onReady: () => void }) {
  useEffect(() => {
    onReady();
  }, [onReady]);
  return null;
}

const EQUIPMENT: { url: string; position: [number, number, number]; rotation?: [number, number, number] }[] = [
  // cardio strip — left rubber floor
  { url: MODELS.treadmill, position: [-4.85, 0, -1.5], rotation: [0, Math.PI, 0] },
  { url: MODELS.treadmill, position: [-4.85, 0, -3.85], rotation: [0, Math.PI, 0] },
  { url: MODELS.treadmill, position: [-4.85, 0, -6.2], rotation: [0, Math.PI, 0] },
  { url: MODELS.spinbike, position: [-4.65, 0, -8.35], rotation: [0, 0.2, 0] },
  { url: MODELS.spinbike, position: [-3.45, 0, -8.7], rotation: [0, -0.25, 0] },
  { url: MODELS.spinbike, position: [-4.7, 0, -9.95], rotation: [0, 0.1, 0] },
  { url: MODELS.spinbike, position: [-3.5, 0, -10.3], rotation: [0, -0.15, 0] },
  { url: MODELS.rower, position: [-2.25, 0, -6.5], rotation: [0, 0.35, 0] },
  // strength / studio — right wood floor
  { url: MODELS.cable, position: [5.25, 0, -4.6], rotation: [0, -Math.PI / 2, 0] },
  { url: MODELS.cable, position: [5.25, 0, -6.3], rotation: [0, -Math.PI / 2, 0] },
  { url: MODELS.squatrack, position: [4.55, 0, -9.3], rotation: [0, 0, 0] },
  { url: MODELS.bench, position: [2.55, 0, -8.1], rotation: [0, -0.35, 0] },
  { url: MODELS.yoga, position: [3.55, 0, -12.15], rotation: [0, 0.25, 0] },
];

function InteriorLayer({
  progressRef,
  stage,
  explore,
  equipMounted,
  lightsRef,
  onError,
  onBaseReady,
  onEquipReady,
}: {
  progressRef: React.MutableRefObject<number>;
  stage: number;
  explore: boolean;
  /** equipment is in the scene tree: warm, explore mode, or the strength stage has been reached */
  equipMounted: boolean;
  lightsRef: React.MutableRefObject<THREE.Group | null>;
  onError: () => void;
  onBaseReady: () => void;
  onEquipReady: () => void;
}) {
  const ref = useRef<THREE.Group>(null!);
  useFrame(() => {
    // Explore can be opened at any scroll position (even on the night-sky intro), so the floor is
    // always shown and lit there — it must not depend on journey progress p >= 0.592.
    if (ref.current) ref.current.visible = explore || progressRef.current >= 0.592;
  });
  return (
    <group ref={ref}>
      <ModelBoundary onError={onError}>
        <Suspense fallback={null}>
          <Model url={MODELS.shell} configure={configureInteriorModel} />
          <Model url={MODELS.floor} configure={configureInteriorModel} />
          <Model url={MODELS.lights} configure={configureInteriorModel} />
          <Model url={MODELS.fans} configure={configureInteriorModel} />
          <Model url={MODELS.turf} configure={configureInteriorModel} />
          <Model url={MODELS.signage} configure={configureInteriorModel} />
          <Model url={MODELS.artwork} configure={configureInteriorModel} />
          <LoadProbe onReady={onBaseReady} />
        </Suspense>
      </ModelBoundary>
      {equipMounted || explore || stage >= 5 ? (
        <ModelBoundary onError={onError}>
          <Suspense fallback={null}>
            {EQUIPMENT.map((e, i) => (
              <Model key={i} url={e.url} position={e.position} rotation={e.rotation} configure={configureInteriorModel} />
            ))}
            <LoadProbe onReady={onEquipReady} />
          </Suspense>
        </ModelBoundary>
      ) : null}
      <Precompile interiorLights={lightsRef} />
    </group>
  );
}

/* ────────────────────────── lights + atmosphere ────────────────────────── */

const BG_STOPS: { p: number; c: string }[] = [
  { p: 0.0, c: '#05070f' },
  { p: 0.17, c: '#070b16' },
  { p: 0.25, c: '#080d1a' },
  { p: 0.30, c: '#0a1020' },
  { p: 0.335, c: '#0b1122' },
  { p: 0.42, c: '#080c18' },
  { p: 0.46, c: '#0c0d12' },
  { p: 0.6, c: '#07080a' },
  { p: 1.0, c: '#07080a' },
];

const _bgA = new THREE.Color();
const _bgB = new THREE.Color();
const _bgO = new THREE.Color();

function sampleBg(p: number, out: THREE.Color) {
  let i = 0;
  while (i < BG_STOPS.length - 2 && p > BG_STOPS[i + 1].p) i += 1;
  const a = BG_STOPS[i];
  const b = BG_STOPS[i + 1];
  const t = smoothstep(Math.min(1, Math.max(0, (p - a.p) / Math.max(1e-5, b.p - a.p))));
  _bgA.set(a.c);
  _bgB.set(b.c);
  out.copy(_bgA).lerp(_bgB, t);
}

function seg(p: number, a: number, b: number) {
  return smoothstep(Math.min(1, Math.max(0, (p - a) / (b - a))));
}

function Atmosphere({
  progressRef,
  night,
  explore,
  lightsRef,
}: {
  progressRef: React.MutableRefObject<number>;
  night: boolean;
  explore: boolean;
  lightsRef: React.MutableRefObject<THREE.Group | null>;
}) {
  const { scene } = useThree();
  const gl = useThree((s) => s.gl);
  const bg = useMemo(() => new THREE.Color('#070b1c'), []);
  const fog = useMemo(() => new THREE.FogExp2('#3a3550', 0), []);
  const dirRef = useRef<THREE.DirectionalLight>(null!);
  const hemiRef = useRef<THREE.HemisphereLight>(null!);
  const ambRef = useRef<THREE.AmbientLight>(null!);

  useEffect(() => {
    scene.background = bg;
    scene.fog = fog;
    return () => {
      scene.background = null;
      scene.fog = null;
    };
  }, [scene, bg, fog]);

  // D-042: procedural HDR gym environment for metal/glass/clearcoat reflections + start CC0 detail-map
  // preload in parallel with the model warm-up. If WebGL env creation fails the scene keeps its lights.
  useEffect(() => {
    preloadPbrTextures(gl);
    let env: THREE.Texture | null = null;
    try {
      env = createGymEnvironment(gl);
      scene.environment = env;
      scene.environmentIntensity = 0;
    } catch {
      /* non-fatal: keep the light-only look */
    }
    return () => {
      if (scene.environment === env) scene.environment = null;
      env?.dispose();
    };
  }, [gl, scene]);

  useFrame((_, dt) => {
    const delta = Math.min(0.05, dt);
    // explore mode uses the settled interior lighting/fog/background regardless of where the page is scrolled
    const p = explore ? 1 : progressRef.current;
    sampleBg(p, _bgO);
    const k = 1 - Math.exp(-delta * 3.5);
    bg.lerp(_bgO, k);
    // D-041: full-frame night-sky artwork behind the Shree Mansion fly-in (photo fade start → street
    // exit), then the sampled night/interior colour takes over again for stairs and the gym floor.
    const skyTex = !explore && p >= SKY_FADE_START && p < 0.452 ? mansionSkyTexture : null;
    const nextBg: THREE.Color | THREE.Texture = skyTex ?? bg;
    if (scene.background !== nextBg) scene.background = nextBg;
    fog.color.copy(bg).lerp(_bgB.set('#ffffff'), 0.08);
    const ext = seg(p, 0.16, 0.19) * (1 - seg(p, 0.43, 0.46));
    const inside = seg(p, 0.585, 0.6);
    // the Shree Mansion asset is a night street scene -> dim the key light with the D-041 sky cross-fade
    // (SKY_FADE_START..SKY_FADE_END), so the street is already night-lit when the photo clears
    const mnight = seg(p, SKY_FADE_START, SKY_FADE_END) * (1 - seg(p, 0.43, 0.465));
    // D-042: environment reflections are a night-street accent outside and the main metal/glass sheen indoors.
    // Kept low on purpose (per-material envMapIntensity does the weighting) so the environment adds sheen
    // to metals/glass without re-lighting walls/floors and washing out the authored contrast.
    const envTarget = explore ? 0.42 : 0.14 + inside * 0.26 + mnight * 0.03;
    scene.environmentIntensity = THREE.MathUtils.damp(scene.environmentIntensity, envTarget, 2.5, delta);
    const targetFog = seg(p, SKY_FADE_START, SKY_FADE_END) * (1 - seg(p, 0.42, 0.45)) * (night ? 0.0011 : 0.00065);
    fog.density = THREE.MathUtils.damp(fog.density, targetFog, 3, delta);
    if (dirRef.current) dirRef.current.intensity = ext * (night ? 0.55 : 2.5) * (1 - 0.92 * mnight);
    if (hemiRef.current) hemiRef.current.intensity = 0.18 + ext * (night ? 0.4 : 0.95) * (1 - 0.6 * mnight) + mnight * 0.16;
    if (ambRef.current) ambRef.current.intensity = 0.3 + inside * (night ? 0.42 : 0.3) + mnight * 0.14;
    if (lightsRef.current) {
      lightsRef.current.visible = inside > 0.02;
      lightsRef.current.traverse((o) => {
        const l = o as THREE.PointLight;
        if (l.isPointLight && l.userData.base) {
          l.intensity = (l.userData.base as number) * (night ? 1.45 : 1) * inside;
        }
      });
    }
  });

  return (
    <>
      <ambientLight ref={ambRef} intensity={0.3} color="#fff4e6" />
      <hemisphereLight ref={hemiRef} args={['#b7c8ff', '#3a2a1e', 0.9]} />
      <directionalLight ref={dirRef} position={[-140, 120, 90]} intensity={2.4} color="#ffc38a" />
      <group ref={lightsRef} visible={false}>
        <pointLight position={[0, 2.95, -1.2]} intensity={9} distance={9} decay={2} color="#ffe3c2" userData={{ base: 9 }} />
        <pointLight position={[0, 2.95, -5.2]} intensity={15} distance={11} decay={2} color="#ffe0bd" userData={{ base: 15 }} />
        <pointLight position={[0, 2.95, -9.2]} intensity={15} distance={11} decay={2} color="#ffe0bd" userData={{ base: 15 }} />
        <pointLight position={[0, 2.95, -12.8]} intensity={15} distance={11} decay={2} color="#ffe4c4" userData={{ base: 15 }} />
        <pointLight position={[3.7, 2.95, -10.9]} intensity={13} distance={10} decay={2} color="#ffd9a8" userData={{ base: 13 }} />
        <pointLight position={[-3.4, 2.95, -5.4]} intensity={11} distance={10} decay={2} color="#ffe7ce" userData={{ base: 11 }} />
      </group>
    </>
  );
}

/* ────────────────────────── canvas ────────────────────────── */

export default function JourneyCanvas(props: JourneyCanvasProps) {
  const { active, progressRef, lookRef, draggingRef, stage, explore, zone, night, tier, onReady, onFatal, onBaseReady, onEquipReady, onWarm } = props;
  // D-039: layers mount as soon as their models are warm (pre-mounted while hidden and precompiled),
  // so reaching a new chapter only flips visibility instead of mounting + compiling on the spot.
  const [warmed, setWarmed] = useState<Record<WarmGroup, boolean>>({ mansion: false, stairs: false, base: false, equip: false });
  // interior point-light rig, owned here so layer precompile can temporarily enable it (see Precompile)
  const lightsRef = useRef<THREE.Group | null>(null);
  const handleWarm = useCallback(
    (group: WarmGroup) => {
      setWarmed((w) => (w[group] ? w : { ...w, [group]: true }));
      onWarm(group);
    },
    [onWarm],
  );
  return (
    <Canvas
      frameloop={active ? 'always' : 'never'}
      dpr={[1, tier === 'high' ? 2 : 1.5]}
      // D-068: preserveDrawingBuffer lets the Guide capture what the user currently sees in the 3D scene.
      gl={{ antialias: true, powerPreference: 'high-performance', alpha: false, stencil: false, depth: true, preserveDrawingBuffer: true }}
      camera={{ fov: 55, near: 0.08, far: 2800, position: [0, 17, 62] }}
      onCreated={({ gl }) => {
        gl.toneMapping = THREE.ACESFilmicToneMapping;
        gl.toneMappingExposure = 1.08;
        gl.outputColorSpace = THREE.SRGBColorSpace;
        gl.domElement.addEventListener(
          'webglcontextlost',
          (e) => {
            e.preventDefault();
            onFatal();
          },
          false,
        );
      }}
      className="h-full w-full"
    >
      <Atmosphere progressRef={progressRef} night={night} explore={explore} lightsRef={lightsRef} />
      <CameraRig progressRef={progressRef} lookRef={lookRef} draggingRef={draggingRef} explore={explore} zone={zone} />
      <ModelBoundary onError={onFatal}>
        <ReadyProbe onReady={onReady} />
      </ModelBoundary>
      <WarmQueue onWarm={handleWarm} />
      {warmed.mansion || stage >= 2 ? (
        <ModelBoundary onError={onFatal}>
          <Suspense fallback={null}>
            <MansionLayer progressRef={progressRef} explore={explore} />
          </Suspense>
        </ModelBoundary>
      ) : null}
      {warmed.stairs || stage >= 3 ? (
        <ModelBoundary onError={onFatal}>
          <Suspense fallback={null}>
            <StairsLayer progressRef={progressRef} explore={explore} />
          </Suspense>
        </ModelBoundary>
      ) : null}
      {warmed.base || stage >= 4 || explore ? (
        <InteriorLayer
          progressRef={progressRef}
          stage={stage}
          explore={explore}
          equipMounted={warmed.equip}
          lightsRef={lightsRef}
          onError={onFatal}
          onBaseReady={onBaseReady}
          onEquipReady={onEquipReady}
        />
      ) : null}
    </Canvas>
  );
}
