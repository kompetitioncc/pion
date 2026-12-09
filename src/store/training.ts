// Training data built on top of the stored sessions: the plan, the goal, estimated maxima,
// and cardio activities imported from Strava. Kept in localStorage; sessions stay in IndexedDB.
import { EXERCISE_LIST } from '../engine/exercises';
import type { ExerciseId } from '../engine/types';
import { estimate1RM, type E1RM, type Goal } from '../engine/vbt';
import type { TrainingPlan } from '../plan/generate';
import type { SessionMeta } from './db';
import { getLoad } from './prefs';

const K = { plan: 'pion.plan', cardio: 'pion.cardio' };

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
  window.dispatchEvent(new Event('pion:training'));
}

export const getPlan = (): TrainingPlan | null => read<TrainingPlan | null>(K.plan, null);
export const savePlan = (p: TrainingPlan | null) => write(K.plan, p);
export const getGoal = (): Goal => getPlan()?.input.goal ?? 'sila';

export interface Cardio {
  id: string;
  source: 'strava';
  type: string;
  name: string;
  start: number;
  movingS: number;
  distanceM: number;
  kcal: number | null;
  avgHr: number | null;
}
export const getCardio = (): Cardio[] => read<Cardio[]>(K.cardio, []);
export function mergeCardio(list: Cardio[]) {
  const byId = new Map(getCardio().map((c) => [c.id, c]));
  for (const c of list) byId.set(c.id, c);
  write(K.cardio, [...byId.values()].sort((a, b) => b.start - a.start).slice(0, 200));
}
export const clearTraining = () => {
  write(K.plan, null);
  write(K.cardio, null);
};

/**
 * Estimated 1RM per exercise from the sets of the last 6 weeks (the same window as the trend in the
 * history), or of the last 90 days when there were none lately.
 */
export function maxima(rows: SessionMeta[], now = Date.now()): Partial<Record<ExerciseId, E1RM>> {
  const out: Partial<Record<ExerciseId, E1RM>> = {};
  for (const e of EXERCISE_LIST) {
    const pts = rows
      .filter((r) => r.exercise === e.id && !r.sample && r.fresh !== null && r.loadKg > 0 && now - r.createdAt < 90 * 864e5)
      .map((r) => ({ loadKg: r.loadKg, v: r.fresh!, at: r.createdAt }));
    const recent = pts.filter((p) => now - p.at <= 42 * 864e5);
    const m = estimate1RM(e.id, recent.length ? recent : pts);
    if (m) out[e.id] = m;
  }
  return out;
}

/** The most recent load used per exercise: from sessions, else from the setup form. */
export function lastLoads(rows: SessionMeta[]): Partial<Record<ExerciseId, number>> {
  const out: Partial<Record<ExerciseId, number>> = {};
  for (const e of EXERCISE_LIST) {
    const r = rows.find((x) => x.exercise === e.id && !x.sample && x.loadKg > 0);
    const kg = r?.loadKg ?? getLoad(e.id);
    if (kg > 0) out[e.id] = kg;
  }
  return out;
}
