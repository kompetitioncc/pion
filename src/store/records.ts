// Personal records a session set, against the user's earlier sessions of the same exercise.
import { EXERCISES } from '../engine/exercises';
import { LIFTS, e1rmTrend } from '../engine/vbt';
import { DS, ttf } from '../i18n';
import type { SessionMeta } from './db';

export interface Rec {
  kind: 'e1rm' | 'load' | 'speed' | 'score';
  /** One line, e.g. "Najszybsza seria ze 100 kg: 0,71 m/s". */
  text: string;
}

/** Records of session `id`, most telling first. None for the first session of an exercise. */
export function recordsOf(id: string, rows: SessionMeta[]): Rec[] {
  const cur = rows.find((r) => r.id === id);
  if (!cur || cur.sample) return [];
  const prev = rows.filter((r) => r.exercise === cur.exercise && !r.sample && r.id !== id && r.createdAt < cur.createdAt);
  if (!prev.length) return [];
  const out: Rec[] = [];
  const ex = EXERCISES[cur.exercise];
  const loaded = (r: SessionMeta) => r.loadKg > 0 && r.fresh !== null;

  if (LIFTS[cur.exercise] && loaded(cur)) {
    const trend = e1rmTrend(cur.exercise, [...prev, cur].filter(loaded).map((r) => ({ loadKg: r.loadKg, v: r.fresh!, at: r.createdAt })));
    const mine = trend.find((p) => p.at === cur.createdAt);
    const before = trend.filter((p) => p.at < cur.createdAt);
    if (mine && before.length && mine.kg > Math.max(...before.map((p) => p.kg)) + 0.5)
      out.push({ kind: 'e1rm', text: ttf('Najwyższe szacowane maksimum: ~{0} kg', Math.round(mine.kg)) });
  }
  const loads = prev.filter((r) => r.loadKg > 0).map((r) => r.loadKg);
  if (ex.usesLoad && cur.loadKg > 0 && loads.length && cur.loadKg > Math.max(...loads))
    out.push({ kind: 'load', text: ttf('Najcięższa seria: {0} kg', cur.loadKg) });
  if (cur.fresh !== null && cur.loadKg > 0) {
    const same = prev.filter((r) => r.fresh !== null && Math.abs(r.loadKg - cur.loadKg) < 0.01).map((r) => r.fresh!);
    if (same.length && cur.fresh > Math.max(...same) + 0.01)
      out.push({ kind: 'speed', text: ttf('Najszybsza seria z {0} kg: {1} m/s', cur.loadKg, cur.fresh.toFixed(2).replace('.', DS)) });
  }
  const scores = prev.map((r) => r.score).filter((s): s is number => s !== null);
  if (cur.score !== null && scores.length && cur.score > Math.max(...scores))
    out.push({ kind: 'score', text: ttf('Najlepsza technika: {0}/100', cur.score) });
  return out;
}

