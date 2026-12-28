import { JOURNEY } from '@/lib/site';

export type Keyframe = { p: number; pos: [number, number, number]; tgt: [number, number, number]; fov: number };

/**
 * Continuous camera spline (glTF/three.js coordinates: +Y up, journey moves toward -Z).
 * Fractions follow the 12-chapter scroll storyboard in lib/site.ts (0..1).
 */
export const CAMERA_KEYS: Keyframe[] = [
  // S0 — night sky above the clouds (photo backdrop)
  { p: 0.0, pos: [0, 17, 62], tgt: [-34, 44, -320], fov: 55 },
  { p: 0.07, pos: [5, 19, 56], tgt: [-30, 45, -320], fov: 55 },
  // S1 — cloud dive
  { p: 0.1, pos: [2, 30, 16], tgt: [-24, 70, -320], fov: 62 },
  { p: 0.14, pos: [-6, 165, -80], tgt: [-20, 100, -330], fov: 66 },
  { p: 0.17, pos: [-95, 255, 215], tgt: [0, 30, 0], fov: 58 },
  // S2 — night sky flight above the city lights (photo backdrop cross-fades into the 3D street scene 0.22–0.30, D-041)
  { p: 0.19, pos: [-360, 225, 450], tgt: [0, 16, 0], fov: 50 },
  { p: 0.25, pos: [-235, 132, 335], tgt: [0, 16, 0], fov: 48 },
  { p: 0.32, pos: [-94, 50, 120], tgt: [0, 14, 0], fov: 45 },
  // S3 — Shree Mansion (night street scene; camera settles at street-level hero framing)
  { p: 0.345, pos: [-42, 23, 70], tgt: [0, 11, 0], fov: 45 },
  { p: 0.375, pos: [-20, 11, 42], tgt: [0, 9.5, 0], fov: 45 },
  { p: 0.405, pos: [-6, 5.6, 32], tgt: [0.6, 8.6, 0], fov: 44 },
  { p: 0.43, pos: [2.4, 3.0, 22], tgt: [0.8, 8.8, 0], fov: 46 },
  { p: 0.443, pos: [2.6, 2.2, 14.5], tgt: [1.2, 6.6, 0], fov: 48 },
  // S4 — staircase climb
  { p: 0.455, pos: [0.22, 0.22, 2.95], tgt: [0, 1.45, -3.0], fov: 58 },
  { p: 0.49, pos: [0.12, 0.7, 1.55], tgt: [0, 1.5, -3.1], fov: 56 },
  { p: 0.53, pos: [0.05, 1.28, 0.2], tgt: [0, 1.55, -3.2], fov: 52 },
  { p: 0.545, pos: [0.03, 1.46, -0.85], tgt: [0, 1.55, -3.3], fov: 50 },
  // S5 — doors
  { p: 0.575, pos: [0.02, 1.5, -1.5], tgt: [0, 1.5, -3.4], fov: 46 },
  // S6 — turf lane (cut through the doors into the gym)
  { p: 0.6, pos: [0, 1.62, 0.9], tgt: [0, 1.35, -9.0], fov: 55 },
  { p: 0.65, pos: [0, 1.42, -1.8], tgt: [0, 1.3, -12.5], fov: 55 },
  { p: 0.7, pos: [0.2, 1.55, -6.2], tgt: [0.4, 1.25, -13.5], fov: 55 },
  // S7 — strength (right / wood studio side)
  { p: 0.73, pos: [1.1, 1.78, -5.6], tgt: [4.4, 1.2, -9.4], fov: 52 },
  { p: 0.765, pos: [1.0, 1.82, -7.3], tgt: [4.6, 1.1, -10.2], fov: 50 },
  // end of the strength pass: ease back to the lane centre so the CARDIO caption opens on the lane,
  // not on the studio side; the cardio strip then swings in from the left at 0.81
  { p: 0.78, pos: [0.7, 1.7, -6.4], tgt: [-0.4, 1.15, -12.0], fov: 52 },
  // S8 — cardio (left / rubber strip). Framed from the lane looking down the strip: the old
  // pos [-0.9, 1.7, -3.4] -> [-4.4, 1.05, -5.6] aimed straight into the column at (-1.3, -3.4) and
  // filled a portrait phone screen with its dark face. Target further down the strip, then keep the
  // camera inside the lane corridor (columns sit at x = ±1.3) while easing toward the studio.
  { p: 0.81, pos: [-0.8, 1.7, -3.4], tgt: [-4.4, 1.05, -7.2], fov: 54 },
  { p: 0.84, pos: [-0.6, 1.65, -5.0], tgt: [-4.6, 1.05, -8.6], fov: 52 },
  // S9 — studio / yoga
  { p: 0.865, pos: [0.9, 1.72, -8.4], tgt: [4.0, 1.0, -12.0], fov: 52 },
  // stay clear of the column at (1.3, -10.2) — the old pos [1.0, 1.66, -10.2] put the lens against its face
  { p: 0.89, pos: [0.6, 1.7, -7.8], tgt: [4.2, 1.05, -12.6], fov: 50 },
  // S10 — membership (drift back toward slogan wall)
  { p: 0.92, pos: [0.3, 1.8, -7.0], tgt: [-0.6, 1.7, -14.2], fov: 52 },
  { p: 0.95, pos: [0.0, 1.95, -3.2], tgt: [-0.1, 2.1, -14.3], fov: 54 },
  // S11 — join (pull back to the full floor + slogan wall)
  { p: 0.975, pos: [0.0, 2.05, -1.6], tgt: [-0.1, 2.0, -14.3], fov: 55 },
  { p: 1.0, pos: [0.0, 2.0, -0.35], tgt: [-0.1, 1.8, -14.0], fov: 56 },
];

export const STAGE_THRESHOLDS = [0, 0.12, 0.28, 0.42, 0.48, 0.62] as const;

export type ZoneId = 'entry' | 'turf' | 'strength' | 'cardio' | 'studio' | 'signage';

export const EXPLORE_ZONES: Record<ZoneId, { label: string; pos: [number, number, number]; tgt: [number, number, number]; fov: number }> = {
  entry: { label: 'Entry', pos: [0, 1.7, 1.6], tgt: [0, 1.5, -9], fov: 60 },
  turf: { label: 'Turf lane', pos: [0, 1.45, -1.4], tgt: [0.1, 1.25, -12.5], fov: 56 },
  // stand past the column line (columns sit at x=±1.3, z=-6.8/-10.2) so the bench and squat rack fill the frame
  strength: { label: 'Strength', pos: [1.85, 1.8, -7.3], tgt: [4.2, 1.1, -9.55], fov: 54 },
  cardio: { label: 'Cardio', pos: [-0.8, 1.7, -3.4], tgt: [-4.4, 1.05, -7.2], fov: 54 },
  studio: { label: 'Studio', pos: [1.1, 1.72, -9.0], tgt: [4.1, 1.0, -12.4], fov: 54 },
  // square-on to the back wall between the owner prints (x≈-5.4/-4.4) and the slogans (x≈-3.6..-1.5),
  // clear of the column line — portrait FOV then frames both
  signage: { label: 'Slogan wall', pos: [-3.62, 1.82, -7.95], tgt: [-3.62, 1.78, -14.35], fov: 50 },
};

export type HotspotInfo = { id: string; label: string; title: string; text: string };

export const HOTSPOTS: Record<'strength' | 'cardio', HotspotInfo[]> = {
  strength: [
    {
      id: 'rack',
      label: 'Squat rack',
      title: 'Squat rack & lifting platform',
      text: 'A full-height rack with barbell and plate storage on the wood-floor strength side. Ask the floor team for a rack induction before your first heavy session.',
    },
    {
      id: 'bench',
      label: 'Bench & dumbbells',
      title: 'Bench and dumbbell station',
      text: 'Flat bench and a dumbbell rack for free-weight pressing, rows and accessory work. Re-rack weights after use.',
    },
    {
      id: 'cable',
      label: 'Cable machine',
      title: 'Selectorised cable station',
      text: 'Dual cable station along the side wall for pull-downs, rows, flys and cable accessories. Please ask staff for seat and pin settings.',
    },
  ],
  cardio: [
    {
      id: 'treadmill',
      label: 'Treadmills',
      title: 'Treadmill strip',
      text: 'Treadmills line the rubber-floor cardio zone. Keep sessions to the time limits posted at the gym during peak hours.',
    },
    {
      id: 'spin',
      label: 'Spin bikes',
      title: 'Spin bikes',
      text: 'Red spin bikes for warm-ups, sprints and low-impact conditioning. Adjust the saddle and handlebars before you start.',
    },
    {
      id: 'rower',
      label: 'Rower',
      title: 'Rowing machine',
      text: 'Rower beside the turf lane — good for full-body conditioning and interval finishers.',
    },
  ],
};

/** Wide desktop reference aspect the camera FOV keys were framed for (1440×900). */
export const FOV_REF_ASPECT = 1.6;
/** Upper bound for the vertical FOV on narrow/portrait screens (keeps the lens from going fisheye). */
export const PORTRAIT_FOV_CAP = 76;

/**
 * three.js keeps the vertical FOV, so on a portrait phone the horizontal view would collapse to a
 * keyhole (~24° instead of ~73°). Widen the vertical FOV toward the desktop horizontal framing,
 * capped at PORTRAIT_FOV_CAP. Landscape / desktop aspects keep the authored keyframe FOV.
 */
export function adaptiveFov(baseFov: number, aspect: number) {
  if (!Number.isFinite(aspect) || aspect <= 0) return baseFov;
  if (aspect >= FOV_REF_ASPECT) return baseFov;
  const half = (baseFov * Math.PI) / 360;
  const wanted = (Math.atan(Math.tan(half) * (FOV_REF_ASPECT / aspect)) * 360) / Math.PI;
  return Math.min(PORTRAIT_FOV_CAP, Math.max(baseFov, wanted));
}

export function chapterForProgress(p: number) {
  const pct = Math.min(99.999, Math.max(0, p * 100));
  const idx = JOURNEY.findIndex((c) => pct >= c.from && pct < c.to);
  return idx < 0 ? 0 : idx;
}

export function chapterStartProgress(index: number) {
  return (JOURNEY[Math.min(JOURNEY.length - 1, Math.max(0, index))]?.from ?? 0) / 100;
}

/** 0..1 flash mask used for the door-opening flash (the night-sky flight is a photo backdrop, no cloud whiteout). */
export function flashOpacity(p: number) {
  const d = Math.abs(p - 0.593) / 0.014;
  if (d >= 1) return 0;
  return Math.min(1, 0.9 * Math.pow(1 - d, 1.4));
}

/**
 * D-041: the night-sky photo is only the opening flight backdrop. It holds through the sky / cloud-dive
 * chapters and the first half of "Bokaro", then cross-fades into the 3D Shree Mansion street scene so the
 * 3D building is already on screen when the "Shree Mansion" chapter (p >= 0.32) starts.
 */
export const SKY_FADE_START = 0.22;
export const SKY_FADE_END = 0.3;

/** 0..1 visibility of the above-clouds night photo backdrop; it cross-fades into the 3D Shree Mansion street scene. */
export function skyAmount(p: number) {
  if (p <= SKY_FADE_START) return 1;
  if (p >= SKY_FADE_END) return 0;
  const t = (p - SKY_FADE_START) / (SKY_FADE_END - SKY_FADE_START);
  return 1 - t * t * (3 - 2 * t);
}

export function diveAmount(p: number) {
  const tri = (center: number, halfWidth: number) => {
    const d = Math.abs(p - center) / halfWidth;
    return d >= 1 ? 0 : 1 - d;
  };
  return Math.min(1, tri(0.13, 0.05));
}
