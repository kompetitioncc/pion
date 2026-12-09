// Time under tension, consistency and personal records.
import { describe, expect, it } from 'vitest';
import type { Rep } from '../src/engine/types';
import { consistencyOf, tempoOf, tutOf } from '../src/engine/setstats';
import { recordsOf } from '../src/store/records';
import type { SessionMeta } from '../src/store/db';

const rep = (o: Partial<Rep>) => ({ ecc: 1.5, pause: 0.2, con: 0.8, romCm: 50, score: 85, partial: false, ...o }) as Rep;

describe('set extras', () => {
  it('sums time under tension and takes the median tempo', () => {
    const R = [rep({}), rep({ ecc: 2 }), rep({ ecc: 1 })];
    expect(tutOf(R)).toBeCloseTo(7.5);
    expect(tempoOf(R)).toEqual({ ecc: 1.5, pause: 0.2, con: 0.8 });
  });

  it('scores alike reps high and uneven ones low', () => {
    const same = consistencyOf([rep({}), rep({ romCm: 51 }), rep({ romCm: 49, ecc: 1.6 }), rep({ score: 83 })])!;
    const uneven = consistencyOf([rep({ romCm: 30, ecc: 0.8, score: 50 }), rep({ romCm: 55, ecc: 2.4, score: 90 }), rep({ romCm: 42, ecc: 1.2, score: 70 })])!;
    expect(same).toBeGreaterThan(90);
    expect(uneven).toBeLessThan(50);
  });

  it('needs three complete reps', () => {
    expect(consistencyOf([rep({}), rep({}), rep({ partial: true })])).toBeNull();
  });
});

describe('records', () => {
  const day = 864e5;
  const row = (id: string, d: number, o: Partial<SessionMeta>): SessionMeta =>
    ({ id, createdAt: d * day, exercise: 'squat', score: 80, reps: 5, view: 'side', loadKg: 100, velocityLoss: 0.1, fresh: 0.6, sets: [5], workS: 20, ...o }) as SessionMeta;

  it('finds none on the first session', () => {
    expect(recordsOf('a', [row('a', 1, {})])).toEqual([]);
  });

  it('finds a heavier load, a faster set at the same load, a better score and a higher max', () => {
    const rows = [row('a', 1, { loadKg: 100, fresh: 0.6, score: 80 }), row('b', 8, { loadKg: 100, fresh: 0.68, score: 88 })];
    const kinds = recordsOf('b', rows).map((r) => r.kind);
    expect(kinds).toContain('speed');
    expect(kinds).toContain('score');
    expect(kinds).toContain('e1rm');
    expect(kinds).not.toContain('load');
    const heavier = [row('a', 1, { loadKg: 100 }), row('b', 8, { loadKg: 110, fresh: 0.55 })];
    expect(recordsOf('b', heavier).map((r) => r.kind)).toContain('load');
  });

  it('ignores later sessions and other exercises', () => {
    const rows = [row('a', 1, { score: 70 }), row('b', 5, { score: 99 }), row('c', 3, { score: 90, exercise: 'deadlift' })];
    expect(recordsOf('a', rows)).toEqual([]);
    expect(recordsOf('c', rows)).toEqual([]);
  });
});
