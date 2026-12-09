// Workout mode, like a sports watch: pick the exercises (from the plan day or ad hoc), then for each set
// choose the load, record it with the camera (or just log it), confirm the reps, rest, and go on.
// The workout in progress survives a reload; finished workouts are kept (last 100) for the history.
import { EXERCISES } from '../engine/exercises';
import type { ExerciseId } from '../engine/types';
import type { PlanDay, PlanItem } from '../plan/generate';
import { getLoad } from './prefs';

export interface Block {
  ex: ExerciseId;
  sets: number;
  /** Target reps per set (0: as many as planned by effort). */
  reps: number;
  kg: number;
  /** Rest after each set, s. */
  rest: number;
}

export interface WSet {
  ex: ExerciseId;
  kg: number;
  /** Reps the camera counted (null when the set was only logged). */
  detected: number | null;
  /** Reps confirmed by the lifter. */
  reps: number;
  score: number | null;
  /** The saved analysis, when the set was recorded. */
  session?: string;
  at: number;
}

export interface Workout {
  id: string;
  startedAt: number;
  endedAt?: number;
  /** "Week 2, day 3" when started from the plan. */
  from?: { week: number; day: number };
  blocks: Block[];
  sets: WSet[];
  /** End of the rest in progress (ms), so a reload or a locked screen keeps the timer. */
  restUntil?: number;
}

const K = { cur: 'pion.workout', done: 'pion.workouts' };

function read<T>(k: string, d: T): T {
  try {
    const v = localStorage.getItem(k);
    return v ? (JSON.parse(v) as T) : d;
  } catch {
    return d;
  }
}
function write(k: string, v: unknown) {
  try {
    if (v === null) localStorage.removeItem(k);
    else localStorage.setItem(k, JSON.stringify(v));
  } catch {
    /* storage unavailable */
  }
  window.dispatchEvent(new Event('pion:workout'));
}

export const current = (): Workout | null => read<Workout | null>(K.cur, null);
export const saveCurrent = (w: Workout | null) => write(K.cur, w);
export const finished = (): Workout[] => read<Workout[]>(K.done, []);

/** Default rest: longer for heavy compound lifts. */
export function restFor(ex: ExerciseId, reps: number): number {
  const big = EXERCISES[ex].usesLoad && ['squat', 'hinge'].includes(EXERCISES[ex].pattern);
  if (reps && reps <= 5) return big ? 180 : 150;
  return big ? 120 : 90;
}

export function blockOf(ex: ExerciseId, item?: Pick<PlanItem, 'sets' | 'reps' | 'kg' | 'rest'>): Block {
  const reps = item?.reps ?? 8;
  return { ex, sets: item?.sets ?? 3, reps, kg: item?.kg ?? getLoad(ex), rest: item?.rest ?? restFor(ex, reps) };
}

export function fromPlanDay(d: PlanDay, now = Date.now()): Workout {
  const blocks = d.items.filter((i): i is PlanItem & { ex: ExerciseId } => i.ex !== 'cardio').map((i) => blockOf(i.ex, i));
  return { id: `w${now.toString(36)}`, startedAt: now, from: { week: d.week, day: d.day }, blocks, sets: [] };
}

export const adHoc = (ex: ExerciseId, now = Date.now()): Workout => ({ id: `w${now.toString(36)}`, startedAt: now, blocks: [blockOf(ex)], sets: [] });

/** Where the workout is: the block and the set number within it (1-based), or null when all planned sets are done. */
export function position(w: Workout): { block: number; set: number } | null {
  for (const [b, bl] of w.blocks.entries()) {
    const n = setsDone(w, b);
    if (n < bl.sets) return { block: b, set: n + 1 };
  }
  return null;
}

/** Sets done for a block: sets of that exercise, in order, assigned to its blocks one after another. */
export function setsDone(w: Workout, block: number): number {
  const ex = w.blocks[block].ex;
  const before = w.blocks.slice(0, block).filter((b) => b.ex === ex).reduce((n, b) => n + b.sets, 0);
  const total = w.sets.filter((s) => s.ex === ex).length;
  return Math.max(0, Math.min(w.blocks[block].sets, total - before));
}

export function addSet(w: Workout, s: WSet): Workout {
  return { ...w, sets: [...w.sets, s] };
}

/** One more set of the current block (when the lifter wants an extra one). */
export function extraSet(w: Workout, block: number): Workout {
  return { ...w, blocks: w.blocks.map((b, i) => (i === block ? { ...b, sets: b.sets + 1 } : b)) };
}

export function addBlock(w: Workout, ex: ExerciseId): Workout {
  return { ...w, blocks: [...w.blocks, blockOf(ex)] };
}

/** Skip the rest of a block: its remaining sets are dropped. */
export function skipBlock(w: Workout, block: number): Workout {
  return { ...w, blocks: w.blocks.map((b, i) => (i === block ? { ...b, sets: setsDone(w, i) } : b)) };
}

export interface Summary {
  minutes: number;
  sets: number;
  reps: number;
  /** Total load lifted, kg × reps. */
  volume: number;
  score: number | null;
  perEx: { ex: ExerciseId; sets: number; reps: number; top: number; volume: number }[];
}

export function summary(w: Workout, now = Date.now()): Summary {
  const per = new Map<ExerciseId, Summary['perEx'][number]>();
  for (const s of w.sets) {
    const e = per.get(s.ex) ?? { ex: s.ex, sets: 0, reps: 0, top: 0, volume: 0 };
    e.sets++;
    e.reps += s.reps;
    e.top = Math.max(e.top, s.kg);
    e.volume += s.kg * s.reps;
    per.set(s.ex, e);
  }
  const scored = w.sets.filter((s) => s.score !== null);
  return {
    minutes: Math.max(1, Math.round(((w.endedAt ?? now) - w.startedAt) / 60000)),
    sets: w.sets.length,
    reps: w.sets.reduce((n, s) => n + s.reps, 0),
    volume: Math.round(w.sets.reduce((n, s) => n + s.kg * s.reps, 0)),
    score: scored.length ? Math.round(scored.reduce((n, s) => n + s.score! * s.reps, 0) / Math.max(1, scored.reduce((n, s) => n + s.reps, 0))) : null,
    perEx: [...per.values()],
  };
}

export function finish(w: Workout, now = Date.now()): Workout {
  const done = { ...w, endedAt: now, blocks: w.blocks.filter((_, i) => setsDone(w, i) > 0) };
  if (done.sets.length) write(K.done, [done, ...finished().filter((x) => x.id !== w.id)].slice(0, 100));
  saveCurrent(null);
  return done;
}

export const deleteWorkout = (id: string) => write(K.done, finished().filter((w) => w.id !== id));
export const clearWorkouts = () => {
  write(K.done, null);
  write(K.cur, null);
};
