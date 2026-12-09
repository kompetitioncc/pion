// Bar speed for the 9:16 export: from the stored skeleton and the set's cm scale.
import { describe, expect, it } from 'vitest';
import { velocitySeries } from '../src/report/story';
import type { Analysis, FrameRec, Pose } from '../src/engine/types';

const at = (dy: number): Pose => Array.from({ length: 33 }, (_, i) => ({ x: 300 + i, y: 400 + i * 3 + dy, z: 0, v: 1 }));

function analysis(frames: FrameRec[], cmPerPx: number | null): Analysis {
  return { exercise: 'squat', view: 'side', side: 0, facing: 1, frames, cmPerPx, reps: [] } as unknown as Analysis;
}

describe('velocitySeries', () => {
  // the whole body moves 100 px up and down once every 2 s; at 0.5 cm/px that is ±0.5 m
  const frames: FrameRec[] = [];
  for (let i = 0; i <= 120; i++) {
    const t = i / 30;
    frames.push({ t, pose: at(100 * Math.sin(Math.PI * t)), s: null, p: null });
  }

  it('gives metres per second, positive upwards', () => {
    const v = velocitySeries(analysis(frames, 0.5));
    const peak = Math.max(...v.map((s) => s.v));
    const low = Math.min(...v.map((s) => s.v));
    // analytic peak: 0.5 m · π rad/s ≈ 1.57 m/s; the smoothing takes a little off
    expect(peak).toBeGreaterThan(1.4);
    expect(peak).toBeLessThan(1.6);
    expect(low).toBeLessThan(-1.4);
    // just after t = 0 the body moves down the image (y grows): negative; at t = 1 s it rises fastest
    const near = (t: number) => v.reduce((a, b) => (Math.abs(b.t - t) < Math.abs(a.t - t) ? b : a));
    expect(near(0.2).v).toBeLessThan(0);
    expect(near(1.0).v).toBeGreaterThan(1.4);
  });

  it('is empty without a scale', () => {
    expect(velocitySeries(analysis(frames, null))).toEqual([]);
  });

  it('does not bridge a gap in tracking', () => {
    const gappy = frames.map((f) => (f.t > 1.4 && f.t < 2.4 ? { ...f, pose: null } : f));
    const v = velocitySeries(analysis(gappy, 0.5));
    expect(v.some((s) => s.t > 1.45 && s.t < 2.35)).toBe(false);
  });
});
