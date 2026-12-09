// Workout mode: walking through the plan's blocks set by set, extras and skips, and the summary.
import { beforeEach, describe, expect, it } from 'vitest';
import * as W from '../src/store/workout';
import type { PlanDay } from '../src/plan/generate';

const mem = new Map<string, string>();
beforeEach(() => {
  mem.clear();
  Object.assign(globalThis, {
    localStorage: { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => mem.set(k, v), removeItem: (k: string) => mem.delete(k) },
    window: { dispatchEvent: () => true },
  });
});

const day: PlanDay = {
  week: 1,
  day: 2,
  date: 0,
  title: '',
  items: [
    { ex: 'squat', sets: 3, reps: 5, kg: 100, rest: 180 },
    { ex: 'cardio', sets: 0, reps: 0, minutes: 20 },
    { ex: 'row', sets: 2, reps: 10, kg: 50 },
  ],
};
const set = (ex: W.WSet['ex'], kg: number, reps: number, score: number | null = null): W.WSet => ({ ex, kg, detected: null, reps, score, at: 0 });

describe('workout mode', () => {
  it('takes the lifting items of a plan day with their loads and rests', () => {
    const w = W.fromPlanDay(day, 1000);
    expect(w.blocks.map((b) => [b.ex, b.sets, b.reps, b.kg, b.rest])).toEqual([
      ['squat', 3, 5, 100, 180],
      ['row', 2, 10, 50, 90],
    ]);
    expect(w.from).toEqual({ week: 1, day: 2 });
  });

  it('moves set by set, then to the next exercise, then ends', () => {
    let w = W.fromPlanDay(day);
    expect(W.position(w)).toEqual({ block: 0, set: 1 });
    w = W.addSet(w, set('squat', 100, 5));
    w = W.addSet(w, set('squat', 100, 5));
    expect(W.position(w)).toEqual({ block: 0, set: 3 });
    w = W.extraSet(w, 0);
    w = W.addSet(w, set('squat', 100, 4));
    w = W.addSet(w, set('squat', 90, 5));
    expect(W.position(w)).toEqual({ block: 1, set: 1 });
    w = W.skipBlock(w, 1);
    expect(W.position(w)).toBeNull();
  });

  it('counts sets of the same exercise in two blocks separately', () => {
    let w = W.adHoc('squat');
    w = { ...w, blocks: [{ ...w.blocks[0], sets: 1 }] };
    w = W.addBlock(w, 'squat');
    w = W.addSet(w, set('squat', 60, 8));
    expect(W.position(w)).toEqual({ block: 1, set: 1 });
    expect(W.setsDone(w, 0)).toBe(1);
    expect(W.setsDone(w, 1)).toBe(0);
  });

  it('sums the session and keeps finished workouts without empty blocks', () => {
    let w = W.fromPlanDay(day, 0);
    w = W.addSet(w, set('squat', 100, 5, 80));
    w = W.addSet(w, set('squat', 100, 5, 90));
    w = W.addSet(w, set('row', 50, 10));
    const sm = W.summary(w, 45 * 60000);
    expect(sm).toMatchObject({ minutes: 45, sets: 3, reps: 20, volume: 1500, score: 85 });
    expect(sm.perEx).toEqual([
      { ex: 'squat', sets: 2, reps: 10, top: 100, volume: 1000 },
      { ex: 'row', sets: 1, reps: 10, top: 50, volume: 500 },
    ]);
    W.saveCurrent(w);
    const done = W.finish(w, 45 * 60000);
    expect(W.current()).toBeNull();
    expect(W.finished()).toHaveLength(1);
    expect(done.blocks.map((b) => b.ex)).toEqual(['squat', 'row']);
  });

  it('does not keep a workout with no sets', () => {
    W.finish(W.adHoc('bench'));
    expect(W.finished()).toHaveLength(0);
  });
});
