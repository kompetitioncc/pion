// Reps in reserve and the 1RM trend.
import { describe, expect, it } from 'vitest';
import type { Rep } from '../src/engine/types';
import { e1rmTrend, estimateRIR, rirText } from '../src/engine/vbt';

const set = (...v: number[]) => v.map((mcv, i) => ({ n: i + 1, tStart: i * 3, tEnd: i * 3 + 2, mcv }) as Rep);

describe('reps in reserve', () => {
  it('sees a set close to failure', () => {
    // squat at ~85%: fresh 0.56 m/s, last rep crawls up at 0.33 (MVT 0.30)
    const r = estimateRIR('squat', set(0.56, 0.52, 0.45, 0.38, 0.33))!;
    expect(r.rir).toBeLessThan(1.5);
    expect(rirText(r)).toMatch(/^0/);
  });

  it('sees a set with plenty left', () => {
    // ~70%, five reps with little slowdown: about 8–10 possible
    const r = estimateRIR('squat', set(0.82, 0.81, 0.8, 0.78, 0.76))!;
    expect(r.rir).toBeGreaterThan(3);
  });

  it('gets more reps left with a lighter share of the max', () => {
    const s = set(0.7, 0.68, 0.64, 0.6);
    expect(estimateRIR('squat', s, 70)!.rir).toBeGreaterThan(estimateRIR('squat', s, 90)!.rir);
  });

  it('needs a lift with a known MVT and two reps', () => {
    expect(estimateRIR('pushup', set(0.6, 0.5))).toBeNull();
    expect(estimateRIR('squat', set(0.6))).toBeNull();
  });

  it('says only 5+ when far from failure', () => {
    expect(rirText({ rir: 7, lo: 6, hi: 8 })).toBe('5+');
    expect(rirText({ rir: 2, lo: 1, hi: 3 })).toBe('1–3');
  });
});

describe('1RM trend', () => {
  it('rises as the same load gets faster', () => {
    const day = 864e5;
    const pts = [0, 7, 14, 21].map((d, i) => ({ loadKg: 100, v: 0.6 + i * 0.04, at: d * day }));
    const t = e1rmTrend('squat', pts);
    expect(t).toHaveLength(4);
    expect(t[3].kg).toBeGreaterThan(t[0].kg);
  });

  it('forgets sets older than the window', () => {
    const day = 864e5;
    const pts = [
      { loadKg: 60, v: 1.0, at: 0 },
      { loadKg: 100, v: 0.6, at: 100 * day },
    ];
    expect(e1rmTrend('squat', pts)[1].method).toBe('single');
  });
});
