'use client';

/**
 * D-042 - runtime material realism pass for the 3D journey.
 *
 * The Blender exports carry mostly flat roughness/metalness factors and very few detail maps, so under
 * direct lights metal frames read like coloured plastic and painted walls look like untextured clay.
 * This module adds three things at load time (the GLBs themselves are untouched):
 *
 *  1. A procedural HDR studio/gym environment (PMREM) used as `scene.environment`, so metal, glass,
 *     clearcoat and mirror surfaces pick up real specular reflections instead of reflecting black.
 *  2. CC0 micro-detail maps from ambientCG (normal + roughness, 512px WebP under /textures/pbr, see
 *     /textures/pbr/CREDITS.md): roughness variation breaks up uniform highlights, normal maps add
 *     plaster grain, rubber grip texture, vinyl stitching grain and powder-coat micro bump.
 *  3. Physically plausible calibration: the existing authored roughness factor becomes the MEAN of the
 *     roughness map (factor = target / mapMean), clearcoat roughness is no longer 0 (sharp plastic
 *     highlights become slightly soft), and per-material envMapIntensity weights how strongly each
 *     surface family responds to the environment.
 *
 * Reference values for the roughness/metalness targets come from physicallybased.info (measured PBR
 * database, https://physicallybased.info / AntonPalmqvist/physically-based-api, CC0 data).
 */

import * as THREE from 'three';

/* ────────────────────────── map statistics ────────────────────────── */

/**
 * Mean of each baked roughness map (linear 0..1, measured with sharp at bake time). A roughnessMap
 * multiplies `material.roughness`, so to keep the authored mean roughness we divide by this value.
 */
const ROUGH_MEAN: Record<string, number> = {
  wall_rough: 0.516,
  steel_rough: 0.47,
  powder_rough: 0.649,
  rubber_rough: 0.591,
  vinyl_rough: 0.37,
  terrazzo_rough: 0.25,
  wood_rough: 0.403,
  plastic_rough: 0.364,
};

const ALL_MAPS = [
  'wall_normal',
  'wall_rough',
  'steel_rough',
  'powder_normal',
  'powder_rough',
  'rubber_normal',
  'rubber_rough',
  'vinyl_normal',
  'vinyl_rough',
  'terrazzo_normal',
  'terrazzo_rough',
  'wood_rough',
  'plastic_normal',
  'plastic_rough',
] as const;

/* ────────────────────────── texture cache ────────────────────────── */

const loader = new THREE.TextureLoader();
const basePromises = new Map<string, Promise<THREE.Texture>>();
const baseResolved = new Map<string, THREE.Texture>();
const variants = new Map<string, THREE.Texture>();
let maxAniso = 4;

/** Begins downloading the small CC0 detail maps in parallel with model warm-up; safe to call repeatedly. */
export function preloadPbrTextures(gl?: THREE.WebGLRenderer) {
  if (gl) maxAniso = Math.min(8, Math.max(1, gl.capabilities.getMaxAnisotropy()));
  for (const key of ALL_MAPS) {
    if (basePromises.has(key)) continue;
    const url = `/textures/pbr/${key}.webp`;
    const p = loader
      .loadAsync(url)
      .then((tex) => {
        // glTF UVs are top-left origin, so detail maps must not be flipped (same as GLTFLoader textures).
        tex.flipY = false;
        tex.wrapS = THREE.RepeatWrapping;
        tex.wrapT = THREE.RepeatWrapping;
        tex.colorSpace = THREE.NoColorSpace;
        tex.anisotropy = maxAniso;
        tex.repeat.set(1, 1);
        tex.needsUpdate = true;
        baseResolved.set(key, tex);
        return tex;
      })
      .catch(() => {
        // A missing detail map is non-fatal: the material keeps its authored flat factors.
        return null as unknown as THREE.Texture;
      });
    basePromises.set(key, p);
  }
}

/** Runs `cb` as soon as the base map is decoded (synchronously if it is already in memory). */
function whenReady(key: string, cb: () => void) {
  if (baseResolved.has(key)) {
    cb();
    return;
  }
  const p = basePromises.get(key);
  if (p) p.then(() => { if (baseResolved.has(key)) cb(); });
}

/** A repeat variant of a base map (clones share the decoded image; only the UV transform differs). */
function variantTexture(key: string, rx: number, ry: number): THREE.Texture | null {
  const base = baseResolved.get(key);
  if (!base) return null;
  const id = `${key}|${rx.toFixed(3)}|${ry.toFixed(3)}`;
  let t = variants.get(id);
  if (!t) {
    t = base.clone();
    t.repeat.set(rx, ry);
    t.needsUpdate = true;
    variants.set(id, t);
  }
  return t;
}

/* ────────────────────────── rules ────────────────────────── */

type RoughSpec = { map: keyof typeof ROUGH_MEAN; repeat?: number; followBase?: boolean; target?: number };
type NormalSpec = { map: (typeof ALL_MAPS)[number]; scale: number; repeat?: number; followBase?: boolean };
type Rule = {
  re: RegExp;
  /** scales scene.environment per material (metals/glass mirror more, matte finishes less) */
  env: number;
  rough?: RoughSpec;
  normal?: NormalSpec;
  /** glossy paint clearcoat: a small non-zero value kills the synthetic mirror-sharp highlight */
  clearcoatRoughness?: number;
};

// Large-area matte finishes get a LOW env weight (the environment should not re-light the whole room);
// small/reflective parts get a high weight so they still mirror the studio lights. `repeat` is per map family.
const PLASTER: Pick<Rule, 'env' | 'rough' | 'normal'> = {
  env: 0.22,
  rough: { map: 'wall_rough', repeat: 2.5 },
  normal: { map: 'wall_normal', scale: 0.3, repeat: 2.5 },
};

const POWDER = (env: number, scale = 0.24, repeat = 1): Pick<Rule, 'env' | 'rough' | 'normal'> => ({
  env,
  rough: { map: 'powder_rough', repeat },
  normal: { map: 'powder_normal', scale, repeat },
});

const PAINT = (env: number, scale = 0.22, repeat = 1): Pick<Rule, 'env' | 'rough' | 'normal'> => ({
  env,
  rough: { map: 'plastic_rough', repeat },
  normal: { map: 'plastic_normal', scale, repeat },
});

const RUBBER = (env: number, scale = 0.75, repeat = 1.5): Pick<Rule, 'env' | 'rough' | 'normal'> => ({
  env,
  rough: { map: 'rubber_rough', repeat },
  normal: { map: 'rubber_normal', scale, repeat },
});

const VINYL = (env: number, scale = 0.85, repeat = 1.5): Pick<Rule, 'env' | 'rough' | 'normal'> => ({
  env,
  rough: { map: 'vinyl_rough', repeat },
  normal: { map: 'vinyl_normal', scale, repeat },
});

/** Interior shell, stairs and gym equipment (T3_* materials). First match wins. */
const INTERIOR_RULES: Rule[] = [
  // ── architecture: plaster / painted walls ──
  { re: /^T3_(Backwall_Cream|Wall_Soft_White|Warm_Cream_Wall|Wall_Grey_Paint|Stair_Plaster)$/, ...PLASTER },

  // ── metals ──
  { re: /^T3_Brushed_Steel$/, env: 2.3, rough: { map: 'steel_rough', target: 0.27 } },
  { re: /^T3_Transition_Aluminium$/, env: 2.1, rough: { map: 'steel_rough', target: 0.34 }, normal: { map: 'powder_normal', scale: 0.12 } },
  { re: /^T3_Dark_Steel$/, ...POWDER(2.0, 0.2) },
  { re: /^T3_Gunmetal$/, ...POWDER(2.05, 0.18) },
  { re: /^T3_Charcoal_Metal$/, ...POWDER(1.8, 0.22) },
  { re: /^T3_Charcoal_Panel$/, ...POWDER(0.7, 0.28) },
  { re: /^T3_(AC_White|Offwhite_Paint)$/, ...POWDER(0.32, 0.22) },
  { re: /^T3_(Matte_Black|Ink_Black|Skirting_Black)$/, ...POWDER(0.2, 0.18) },
  { re: /^T3_Stair_Wainscot$/, ...POWDER(0.32, 0.2) },

  // ── stone / wood ──
  { re: /^T3_Stair_Terrazzo$/, env: 0.4, rough: { map: 'terrazzo_rough', followBase: true }, normal: { map: 'terrazzo_normal', scale: 0.3, followBase: true } },
  { re: /^T3_Stair_Granite$/, env: 0.9 },
  {
    re: /^T3_(Slatted_Oak|Stair_OakSlat)$/,
    env: 0.26,
    rough: { map: 'wood_rough', followBase: true },
  },

  // ── rubber / vinyl / leather ──
  { re: /^T3_Pad_Black_Vinyl$/, ...VINYL(0.85) },
  { re: /^T3_Rubber_Black$/, ...RUBBER(0.5) },
  { re: /^T3_Rubber_Floor$/, env: 0.22, rough: { map: 'rubber_rough', followBase: true } },
  { re: /^T3_Yoga_(Plum|Teal)$/, ...VINYL(0.7, 0.7, 2) },
  { re: /^T3_Cork$/, env: 0.2, rough: { map: 'rubber_rough', repeat: 2 } },

  // ── painted / coated coloured parts ──
  { re: /^T3_White_Plastic$/, ...PAINT(0.85, 0.3) },
  { re: /^T3_(Deep_Red|Spin_Red|Handle_Yellow)$/, ...PAINT(1.7, 0.2) },
  { re: /^T3_(Orange_Trim|Volt|Cone_Volt)$/, ...PAINT(1.5, 0.2) },

  // ── glass / mirrors ──
  { re: /^T3_(Glass_Clear|Glass_Dark)$/, env: 2.6 },
  { re: /^T3_Screen_Glass$/, env: 1.5 },
  { re: /^T3_Mirror$/, env: 2.1 },

  // ── matte finishes that should stay matte ──
  { re: /^T3_Turf(_|$)/, env: 0.18 },
  { re: /^T3_Art_/, env: 0.2 },
  { re: /^T3_OwnerArt/, env: 0.15 },
];

/** Shree Mansion night street scene (MN_* facade, SM_* street/props). First match wins. */
const MANSION_RULES: Rule[] = [
  { re: /^(SM_(Chrome|AlloyRim|DarkSteel)|MN_(AluFrame|AluDark|ShopSignFrame))$/, env: 2.2, rough: { map: 'steel_rough' } },
  { re: /^(SM_CarPaint|SM_Body_.*|SM_CarBumper|SM_CarTrim|SM_PlateHolder)$/, env: 1.4, rough: { map: 'plastic_rough' }, clearcoatRoughness: 0.09 },
  { re: /^(SM_SeatVinyl|SM_Rubber)$/, env: 0.6, rough: { map: 'vinyl_rough' } },
  { re: /^(MN_GlassDark|MN_GlassGym|MN_GlassShop|SM_TintedGlass)$/, env: 2.2 },
  { re: /^(MN_WallNight|MN_WallCream|MN_WallSlate|MN_WallGrime|MN_BlockNight|MN_RackTone.*|MN_GymInterior.*)$/, env: 0.18, rough: { map: 'wall_rough', repeat: 2 } },
  { re: /^(MN_CharcoalBand|MN_NavyClad|MN_NavyDark|MN_AluFrame|MN_SolarPanel|MN_Granite|MN_GymPier|MN_ACBody|MN_TankBlack|MN_Hardware)$/, env: 1.5, rough: { map: 'powder_rough' } },
  { re: /^(MN_ShopSignFrame|MN_AluDark)$/, env: 1.8, rough: { map: 'steel_rough' } },
  { re: /^(MN_WarmShopWindow.*|MN_UpperLit.*|MN_FarWindow.*|SM_.*Lamp.*|SM_Tail.*|MN_LED_.*|MN_Neon.*|MN_Bulb|MN_.*Screen.*|MN_Bay_.*|MN_GymSign|MN_Fascia|MN_PillarPoster|MN_LobbyArt|MN_ShopSign\d|MN_LeftPoster|MN_GymInterior.*|MN_TrimWarm|MN_FanWhite|MN_CounterWhite|MN_BustWhite|MN_VitrineLight|MN_BracketLamp|SM_Headlamp|MN_IpecBoard|MN_IpecBacking|MN_PotTerracotta)$/, env: 0.25 },
];

const DEFAULT_ENV = 0.24;

/* ────────────────────────── application ────────────────────────── */

function pickRule(rules: Rule[], name: string): Rule {
  for (const r of rules) if (r.re.test(name)) return r;
  return { re: /.^/, env: DEFAULT_ENV };
}

function applyMaps(mat: THREE.MeshStandardMaterial, rule: Rule) {
  const flags: { rough?: boolean; normal?: boolean } = (mat.userData.t3Pbr ??= {});

  if (rule.rough && !flags.rough) {
    const spec = rule.rough;
    const rx = spec.followBase && mat.map ? mat.map.repeat.x : (spec.repeat ?? 1);
    const ry = spec.followBase && mat.map ? mat.map.repeat.y : (spec.repeat ?? 1);
    const target = spec.target ?? (mat.roughness > 0 ? mat.roughness : 0.6);
    whenReady(spec.map, () => {
      if (flags.rough) return;
      const tex = variantTexture(spec.map, rx, ry);
      if (!tex) return;
      flags.rough = true;
      mat.roughnessMap = tex;
      mat.roughness = THREE.MathUtils.clamp(target / (ROUGH_MEAN[spec.map] ?? 0.5), 0.03, 2.4);
      mat.needsUpdate = true;
    });
  }

  if (rule.normal && !flags.normal && !mat.normalMap) {
    const spec = rule.normal;
    const rx = spec.followBase && mat.map ? mat.map.repeat.x : (spec.repeat ?? 1);
    const ry = spec.followBase && mat.map ? mat.map.repeat.y : (spec.repeat ?? 1);
    whenReady(spec.map, () => {
      if (flags.normal || mat.normalMap) return;
      const tex = variantTexture(spec.map, rx, ry);
      if (!tex) return;
      flags.normal = true;
      mat.normalMap = tex;
      mat.normalScale.set(spec.scale, spec.scale);
      mat.needsUpdate = true;
    });
  }
}

function enhance(root: THREE.Object3D, rules: Rule[]) {
  const done = new Set<THREE.Material>();
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const m of mats) {
      const mat = m as THREE.MeshStandardMaterial;
      if (!mat || !mat.isMeshStandardMaterial || done.has(mat) || mat.userData.t3PbrDone) continue;
      done.add(mat);
      mat.userData.t3PbrDone = true;
      // leave the hidden night-sky backdrop and pure emitter materials alone
      if (/NightSky/i.test(mat.name)) continue;
      const rule = pickRule(rules, mat.name || '');
      mat.envMapIntensity = rule.env;
      const phys = mat as THREE.MeshPhysicalMaterial;
      if (phys.isMeshPhysicalMaterial && phys.clearcoat > 0) {
        phys.clearcoatRoughness = Math.max(phys.clearcoatRoughness, rule.clearcoatRoughness ?? 0.09);
      }
      applyMaps(mat, rule);
    }
  });
}

export function enhanceInteriorMaterials(root: THREE.Object3D) {
  enhance(root, INTERIOR_RULES);
}

export function enhanceMansionMaterials(root: THREE.Object3D) {
  enhance(root, MANSION_RULES);
}

/* ────────────────────────── environment map ────────────────────────── */

/**
 * Procedural HDR studio/gym environment baked with PMREM: dark room, warm linear ceiling lights,
 * cool LED cove strips, a warm window and a cool night fill so chrome, brushed steel and glass pick up
 * believable, varied reflections. Original procedural work (no third-party HDR image shipped).
 */
export function createGymEnvironment(gl: THREE.WebGLRenderer): THREE.Texture {
  const pmrem = new THREE.PMREMGenerator(gl);
  const envScene = new THREE.Scene();

  const roomGeo = new THREE.SphereGeometry(40, 24, 16);
  const roomMat = new THREE.MeshBasicMaterial({ color: 0x101116, side: THREE.BackSide, toneMapped: false });
  envScene.add(new THREE.Mesh(roomGeo, roomMat));

  const addPanel = (
    w: number,
    h: number,
    color: string,
    intensity: number,
    pos: [number, number, number],
    look: [number, number, number],
  ) => {
    const mat = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, toneMapped: false });
    mat.color.set(color).multiplyScalar(intensity);
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    mesh.position.set(pos[0], pos[1], pos[2]);
    mesh.lookAt(look[0], look[1], look[2]);
    envScene.add(mesh);
  };

  // warm linear ceiling lights (the gym's main downlights) - compact but bright, so they read as
  // crisp streaks on brushed steel without flooding the scene with diffuse light
  addPanel(6, 1.6, '#ffd9b0', 13, [0, 9, -6], [0, 0, -6]);
  addPanel(6, 1.6, '#ffe2c0', 11, [0, 9, 4], [0, 0, 4]);
  addPanel(4, 1.1, '#ffe8cc', 9, [0, 9, 12], [0, 0, 12]);
  // cool LED cove strips along both long walls
  addPanel(14, 0.38, '#b8ccff', 16, [-11, 5.4, -2], [0, 4, -2]);
  addPanel(14, 0.38, '#b8ccff', 13, [11, 5.4, -2], [0, 4, -2]);
  // contrasting warm window / cool night fill for steep-angle reflections
  addPanel(8, 5, '#ffb877', 2.8, [-20, 4, 8], [0, 3, 0]);
  addPanel(7, 4.5, '#7f9bd8', 2.0, [20, 4, -10], [0, 3, 0]);
  // dim floor bounce
  addPanel(26, 26, '#4a423a', 0.22, [0, -4, 0], [0, 10, 0]);
  // small intense practicals for crisp specular glints on chrome / glass
  addPanel(1.0, 1.0, '#ffffff', 42, [-4, 8.6, -10], [0, 0, -8]);
  addPanel(1.0, 1.0, '#ffffff', 36, [3, 8.6, 2], [0, 0, 4]);
  addPanel(0.8, 0.8, '#fff2dd', 30, [7, 8.4, -14], [0, 0, -12]);

  const rt = pmrem.fromScene(envScene, 0.035);

  envScene.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh) {
      m.geometry.dispose();
      (m.material as THREE.Material).dispose();
    }
  });
  pmrem.dispose();
  return rt.texture;
}
