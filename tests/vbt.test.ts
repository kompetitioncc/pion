import { describe, expect, it } from 'vitest';
import type { Rep } from '../src/engine/types';
import { concentric } from '../src/engine/analyzer';
import { estimate1RM, pctOf1RM, setAdvice, setsOf, zoneOf } from '../src/engine/vbt';

const rep = (tStart: number, tEnd: number, mcv: number | null = 0.5) => ({ tStart, tEnd, mcv }) as Rep;

describe('velocity', () => {
  it('places squat velocities in sensible zones', () => {
    expect(zoneOf('squat', 0.35)?.name).toBe('Siła maksymalna');
    expect(zoneOf('squat', 0.6)?.name).toBe('Siła');
    expect(zoneOf('squat', 1.3)?.name).toBe('Szybkość');
    expect(zoneOf('pushup', 0.6)).toBeNull();
  });

  it('reads 1RM share from velocity', () => {
    expect(pctOf1RM('squat', 0.3)).toBeCloseTo(100);
    expect(pctOf1RM('squat', 1.0)).toBeCloseTo(60, 0);
  });

  it('fits a load–velocity profile when loads differ', () => {
    // true line: v = 1.5 - 0.01·kg, MVT 0.30 → 1RM 120 kg
    const pts = [60, 80, 100].map((kg, i) => ({ loadKg: kg, v: 1.5 - 0.01 * kg, at: i }));
    const e = estimate1RM('squat', pts)!;
    expect(e.method).toBe('profile');
    expect(e.kg).toBeCloseTo(120, 0);
  });

  it('falls back to one set and the typical slope', () => {
    const e = estimate1RM('squat', [{ loadKg: 100, v: 0.65, at: 1 }])!;
    expect(e.method).toBe('single');
    expect(e.kg).toBeGreaterThan(110);
    expect(e.kg).toBeLessThan(130);
    expect(estimate1RM('squat', [{ loadKg: 0, v: 0.65, at: 1 }])).toBeNull();
  });

  it('advises on velocity loss per goal', () => {
    expect(setAdvice(0.4, 'sila')).toMatch(/Zakończ serię wcześniej/);
    expect(setAdvice(0.15, 'sila')).toMatch(/w normie/);
    expect(setAdvice(0.24, 'sila')).toMatch(/nieco ponad 20%/);
    expect(setAdvice(0.21, 'sila')).toMatch(/w normie/);
  });

  it('splits one recording into sets on long rests', () => {
    const s = setsOf([rep(0, 3), rep(4, 7), rep(60, 63), rep(64, 67), rep(68, 71)]);
    expect(s.map((x) => x.length)).toEqual([2, 3]);
  });
});

describe('concentric velocity', () => {
  // one lift: 0.5 s pause at the bottom, 0.9 s up over 0.45 m, then 0.4 s standing
  const lift = (fps: number, offset = 0) => {
    const out: { t: number; h: number }[] = [];
    for (let t = offset / fps; t < 1.8; t += 1 / fps) {
      const u = Math.min(1, Math.max(0, (t - 0.5) / 0.9));
      out.push({ t, h: (0.45 * (1 - Math.cos(Math.PI * u))) / 2 });
    }
    return out;
  };
  it('measures range and mean velocity the same at 15, 24 and 30 fps', () => {
    for (const fps of [15, 24, 30]) {
      for (const off of [0, 0.3, 0.7]) {
        const v = concentric(lift(fps, off))!;
        expect(v.rom).toBeCloseTo(0.45, 2);
        expect(Math.abs(v.mcv - 0.5) / 0.5).toBeLessThan(0.03); // 0.45 m / 0.9 s
      }
    }
  });
  it('ignores the pause at the bottom', () => {
    expect(concentric(lift(30))!.mcv).toBeGreaterThan(0.48);
  });
});
