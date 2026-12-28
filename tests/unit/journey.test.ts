import { describe, expect, it } from 'vitest';
import {
  CAMERA_KEYS,
  EXPLORE_ZONES,
  FOV_REF_ASPECT,
  PORTRAIT_FOV_CAP,
  adaptiveFov,
  chapterForProgress,
  chapterStartProgress,
  diveAmount,
  flashOpacity,
  skyAmount,
} from '@/components/journey/journeyData';
import { JOURNEY } from '@/lib/site';

describe('journey chapters', () => {
  it('has 12 contiguous chapters covering 0..100', () => {
    expect(JOURNEY).toHaveLength(12);
    expect(JOURNEY[0].from).toBe(0);
    expect(JOURNEY[JOURNEY.length - 1].to).toBe(100);
    for (let i = 1; i < JOURNEY.length; i++) {
      expect(JOURNEY[i].from).toBe(JOURNEY[i - 1].to);
    }
  });

  it('maps progress to the correct chapter at boundaries', () => {
    expect(chapterForProgress(0)).toBe(0);
    expect(chapterForProgress(0.079)).toBe(0);
    expect(chapterForProgress(0.08)).toBe(1);
    expect(chapterForProgress(0.5)).toBe(4); // stairs 44..54
    expect(chapterForProgress(0.6)).toBe(6); // turf starts
    expect(chapterForProgress(0.9999)).toBe(11);
    expect(chapterForProgress(1)).toBe(11);
    expect(chapterForProgress(1.5)).toBe(11);
    expect(chapterForProgress(-0.2)).toBe(0);
  });

  it('chapterStartProgress returns matching fractions and clamps index', () => {
    expect(chapterStartProgress(0)).toBe(0);
    expect(chapterStartProgress(3)).toBe(0.32);
    expect(chapterStartProgress(99)).toBe(0.95);
    expect(chapterStartProgress(-5)).toBe(0);
  });

  it('camera keyframes stay ordered in progress and within 0..1', () => {
    expect(CAMERA_KEYS[0].p).toBe(0);
    expect(CAMERA_KEYS[CAMERA_KEYS.length - 1].p).toBe(1);
    for (let i = 1; i < CAMERA_KEYS.length; i++) {
      expect(CAMERA_KEYS[i].p).toBeGreaterThan(CAMERA_KEYS[i - 1].p);
      expect(CAMERA_KEYS[i].fov).toBeGreaterThan(20);
      expect(CAMERA_KEYS[i].fov).toBeLessThan(90);
    }
  });

  it('exposes six explore zones', () => {
    expect(Object.keys(EXPLORE_ZONES)).toEqual(['entry', 'turf', 'strength', 'cardio', 'studio', 'signage']);
  });
});

describe('adaptiveFov (portrait framing)', () => {
  it('keeps authored keyframe FOV on landscape and desktop aspects', () => {
    expect(adaptiveFov(55, FOV_REF_ASPECT)).toBe(55);
    expect(adaptiveFov(50, 16 / 9)).toBe(50);
    expect(adaptiveFov(55, 2.1)).toBe(55);
  });

  it('widens the lens on portrait phones and never exceeds the cap', () => {
    const phone = adaptiveFov(50, 390 / 844);
    expect(phone).toBe(PORTRAIT_FOV_CAP);
    expect(phone).toBeGreaterThan(50);
    for (const base of [44, 46, 50, 55, 58, 62]) {
      for (const aspect of [0.3, 0.4, 0.462, 0.56, 0.75]) {
        const fov = adaptiveFov(base, aspect);
        expect(fov).toBeGreaterThanOrEqual(base);
        expect(fov).toBeLessThanOrEqual(PORTRAIT_FOV_CAP);
      }
    }
  });

  it('partially widens squarer screens without hitting the cap', () => {
    const square = adaptiveFov(50, 1);
    expect(square).toBeGreaterThan(50);
    expect(square).toBeLessThan(PORTRAIT_FOV_CAP);
    expect(adaptiveFov(50, 1)).toBeGreaterThan(adaptiveFov(50, 1.3));
  });

  it('falls back to the authored FOV for invalid aspect values', () => {
    expect(adaptiveFov(50, 0)).toBe(50);
    expect(adaptiveFov(50, -1)).toBe(50);
    expect(adaptiveFov(50, Number.NaN)).toBe(50);
    expect(adaptiveFov(50, Number.POSITIVE_INFINITY)).toBe(50);
  });
});

describe('journey transition helpers', () => {
  it('flash peaks at the door opening (0.593) only; the night-sky flight has no whiteout', () => {
    expect(flashOpacity(0.593)).toBeGreaterThan(0.85);
    expect(flashOpacity(0.14)).toBe(0);
    expect(flashOpacity(0)).toBe(0);
    expect(flashOpacity(0.3)).toBe(0);
    expect(flashOpacity(0.9)).toBe(0);
    expect(flashOpacity(1)).toBe(0);
  });

  it('flash fades symmetrically and stays within 0..1', () => {
    expect(flashOpacity(0.593 - 0.006)).toBeCloseTo(flashOpacity(0.593 + 0.006), 6);
    for (let p = 0; p <= 1; p += 0.005) {
      const v = flashOpacity(p);
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThanOrEqual(1);
    }
  });

  it('night-sky photo backdrop is visible until ~0.22 and cross-fades out by 0.30 (D-041)', () => {
    expect(skyAmount(0)).toBe(1);
    expect(skyAmount(0.14)).toBe(1);
    expect(skyAmount(0.22)).toBe(1);
    expect(skyAmount(0.26)).toBeCloseTo(0.5, 6);
    expect(skyAmount(0.3)).toBe(0);
    expect(skyAmount(0.32)).toBe(0); // Shree Mansion chapter starts on the 3D building, not the photo
    expect(skyAmount(0.5)).toBe(0);
    expect(skyAmount(1)).toBe(0);
    for (let p = 0; p <= 1; p += 0.005) {
      const v = skyAmount(p);
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThanOrEqual(1);
    }
  });

  it('diveAmount peaks around 0.13 and is bounded', () => {
    expect(diveAmount(0.13)).toBe(1);
    expect(diveAmount(0.08)).toBe(0);
    expect(diveAmount(0.18)).toBeCloseTo(0, 10);
    expect(diveAmount(0.105)).toBeCloseTo(0.5, 6);
  });
});
