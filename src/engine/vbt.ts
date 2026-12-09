// Velocity-based training: what the bar speed says about load, fatigue and the day's strength.
//
// Mean concentric velocity (MCV) falls almost linearly as the load gets heavier, and every lift has
// a typical velocity at its one-rep max (minimum velocity threshold, MVT). With two or more loads
// we fit the athlete's own load–velocity line; with one, we use a typical slope for the lift.
// All numbers are estimates from 2D video and are labelled that way in the UI.
import type { ExerciseId, Rep } from './types';
import { tt, ttf } from '../i18n';

interface Lift {
  /** Typical MCV at 1RM, m/s. */
  mvt: number;
  /** Typical velocity drop per 1% of 1RM, m/s. */
  slope: number;
}

/** Population values from the VBT literature (back squat, deadlift, bench and overhead press); RDL is an approximation. */
export const LIFTS: Partial<Record<ExerciseId, Lift>> = {
  squat: { mvt: 0.3, slope: 0.0175 },
  deadlift: { mvt: 0.15, slope: 0.015 },
  rdl: { mvt: 0.25, slope: 0.016 },
  ohp: { mvt: 0.19, slope: 0.0165 },
  bench: { mvt: 0.17, slope: 0.0165 },
};

export type Goal = 'sila' | 'masa' | 'technika';

export interface Zone {
  name: string;
  /** What the zone trains, short. */
  use: string;
}

/** Training zone of a set from its best fresh velocity. Thresholds sit above the lift's MVT. */
export function zoneOf(ex: ExerciseId, v: number): Zone | null {
  const L = LIFTS[ex];
  if (!L) return null;
  const d = v - L.mvt;
  if (d < 0.2) return { name: tt('Siła maksymalna'), use: tt('ciężary powyżej ok. 90% maksimum') };
  if (d < 0.45) return { name: tt('Siła'), use: 'ok. 75–90% maksimum' };
  if (d < 0.7) return { name: tt('Moc'), use: tt('ok. 60–75% maksimum, ruch dynamiczny') };
  if (d < 0.95) return { name: tt('Siła i szybkość'), use: 'ok. 40–60% maksimum' };
  return { name: tt('Szybkość'), use: tt('lekki ciężar, maksymalnie szybko') };
}

/** Best velocity of the first two complete reps: the set's "fresh" speed. */
export function freshVelocity(reps: Rep[]): number | null {
  const v = reps
    .slice(0, 2)
    .map((r) => r.mcv)
    .filter((x): x is number => x !== null && x > 0);
  return v.length ? Math.max(...v) : null;
}

/** Share of 1RM a set was lifted at, from its fresh velocity and the typical slope. */
export function pctOf1RM(ex: ExerciseId, v: number): number | null {
  const L = LIFTS[ex];
  if (!L) return null;
  return Math.min(100, Math.max(35, 100 - (v - L.mvt) / L.slope));
}

export interface Point {
  loadKg: number;
  v: number;
  at: number;
}

export interface E1RM {
  kg: number;
  /** 'profile': fitted to the athlete's own loads; 'single': one set and the typical slope. */
  method: 'profile' | 'single';
  points: number;
  /** Fitted line v = a + b·load, when method is 'profile'. */
  line?: { a: number; b: number; r2: number };
}

/** Estimated 1RM from sets with external load. Newer sets matter more when loads repeat. */
export function estimate1RM(ex: ExerciseId, pts: Point[]): E1RM | null {
  const L = LIFTS[ex];
  if (!L) return null;
  const P = pts.filter((p) => p.loadKg > 0 && p.v > L.mvt * 0.8 && p.v < 2.5);
  if (!P.length) return null;
  const loads = P.map((p) => p.loadKg);
  const spread = (Math.max(...loads) - Math.min(...loads)) / Math.max(...loads);
  if (P.length >= 2 && spread >= 0.1) {
    const n = P.length;
    const mx = loads.reduce((s, x) => s + x, 0) / n;
    const my = P.reduce((s, p) => s + p.v, 0) / n;
    let sxy = 0, sxx = 0, syy = 0;
    for (const p of P) {
      sxy += (p.loadKg - mx) * (p.v - my);
      sxx += (p.loadKg - mx) ** 2;
      syy += (p.v - my) ** 2;
    }
    const b = sxy / sxx;
    const a = my - b * mx;
    const r2 = syy ? (sxy * sxy) / (sxx * syy) : 0;
    if (b < 0 && r2 >= 0.6) {
      const kg = (L.mvt - a) / b;
      // never more than 40% beyond the heaviest load actually lifted
      if (kg > 0 && kg < Math.max(...loads) * 1.4) return { kg, method: 'profile', points: n, line: { a, b, r2 } };
    }
  }
  // one point: the newest heavy set with the typical slope
  const best = [...P].sort((x, y) => y.at - x.at || y.loadKg - x.loadKg)[0];
  const pct = pctOf1RM(ex, best.v)!;
  return { kg: best.loadKg / (pct / 100), method: 'single', points: 1 };
}

/** Velocity loss after which to end the set, per goal. */
export const VL_STOP: Record<Goal, number> = { sila: 0.2, masa: 0.35, technika: 0.15 };

export function setAdvice(vl: number | null, goal: Goal): string | null {
  if (vl === null) return null;
  const stop = VL_STOP[goal];
  const pct = (x: number) => `${Math.round(x * 100)}%`;
  if (vl > stop + 0.08)
    return ttf('Spadek prędkości {0} to więcej niż {1} zalecane dla tego celu. Zakończ serię wcześniej albo zmniejsz ciężar: ostatnie powtórzenia głównie męczą.', pct(vl), pct(stop));
  if (vl > stop + 0.02)
    return ttf('Spadek prędkości {0}, nieco ponad {1} zalecane dla tego celu. W następnej serii skończ o powtórzenie wcześniej.', pct(vl), pct(stop));
  if (vl < stop - 0.12 && goal === 'masa')
    return ttf('Spadek prędkości tylko {0}. Dla przyrostu mięśni możesz zrobić 1–3 powtórzenia więcej (do ok. {1}).', pct(vl), pct(stop));
  return ttf('Spadek prędkości {0}: w normie dla tego celu (do {1}).', pct(vl), pct(stop));
}

/** Splits the reps of one recording into sets wherever the rest between reps is longer than gapS. */
export function setsOf(reps: Rep[], gapS = 25): Rep[][] {
  const out: Rep[][] = [];
  for (const r of reps) {
    const cur = out[out.length - 1];
    if (cur && r.tStart - cur[cur.length - 1].tEnd <= gapS) cur.push(r);
    else out.push([r]);
  }
  return out;
}

export const roundLoad = (kg: number, step = 2.5) => Math.max(step, Math.round(kg / step) * step);
