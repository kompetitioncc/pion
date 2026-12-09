// What the coach knows about the user: a short plain-text summary of the data already on this device
// (profile, plan, the last analyses with their findings, the last workouts). Built here, sent with each question;
// no video, no skeleton, no name or e-mail.
import { EXERCISES } from '../engine/exercises';
import type { Analysis } from '../engine/types';
import type { SessionMeta } from '../store/db';
import type { TrainingPlan, PlanDay } from '../plan/generate';
import type { Workout } from '../store/workout';
import { summary } from '../store/workout';
import { e1rmTrend } from '../engine/vbt';
import type { ExerciseId } from '../engine/types';

export interface CoachData {
  profile: { heightCm: number; massKg: number };
  plan: TrainingPlan | null;
  /** Newest first. */
  sessions: SessionMeta[];
  /** Full analyses of the newest few sessions, by id. */
  details: Record<string, Pick<Analysis, 'findings' | 'warnings' | 'unreliable'>>;
  /** Newest first. */
  workouts: Workout[];
  /** The analysis the question is about, if the chat was opened from a report. */
  focus?: string;
  now?: number;
}

const day = (t: number) => new Date(t).toISOString().slice(0, 10);
const exName = (ex: string) => (ex === 'cardio' ? 'cardio' : EXERCISES[ex as keyof typeof EXERCISES]?.name ?? ex);

function planDayLine(d: PlanDay) {
  const items = d.items.map((i) => {
    if (i.ex === 'cardio') return `cardio ${i.minutes ?? ''} min`.trim();
    const load = i.kg ? ` @ ${i.kg} kg` : i.pct ? ` @ ${Math.round(i.pct * 100)}% 1RM` : '';
    const rir = i.rir != null ? `, RIR ${i.rir}` : '';
    return `${exName(i.ex)} ${i.sets}×${i.reps}${load}${rir}`;
  });
  return `${day(d.date)} (week ${d.week}${d.kind ? `, ${d.kind}` : ''}): ${items.join('; ')}`;
}

function sessionLines(m: SessionMeta, a: CoachData['details'][string] | undefined, full: boolean) {
  const head = `${day(m.createdAt)} ${exName(m.exercise)}, view ${m.view}, ${m.reps} reps${m.loadKg ? ` @ ${m.loadKg} kg` : ''}, score ${m.score ?? 'n/a'}/100` +
    (m.velocityLoss != null ? `, velocity loss ${Math.round(m.velocityLoss * 100)}%` : '') +
    (m.fresh != null ? `, best rep ${m.fresh.toFixed(2)} m/s` : '');
  const out = [`- ${head} [id ${m.id}]`];
  if (!a) return out;
  if (a.unreliable) out.push(`  tracking unreliable: ${a.unreliable}`);
  const shown = a.findings.filter((f) => full || f.worst !== 'good');
  for (const f of shown.slice(0, full ? 12 : 4))
    out.push(`  ${f.name}: ${f.worst} (good ${f.good}, warn ${f.warn}, bad ${f.bad})${f.note ? ` — ${f.note}` : ''}`);
  if (full) for (const w of a.warnings.slice(0, 4)) out.push(`  warning: ${w}`);
  return out;
}

export function buildContext(d: CoachData): string {
  const now = d.now ?? Date.now();
  const lines: string[] = [`Today: ${day(now)}`, `Body: ${d.profile.heightCm} cm, ${d.profile.massKg} kg`];
  if (d.plan) {
    const i = d.plan.input;
    lines.push(`Plan: goal ${i.goal}, level ${i.level}, ${i.days} days/week, exercises ${i.exercises.map(exName).join(', ')}`);
    // health conditions are special-category data: not sent; the user can mention them in a question
    const next = d.plan.days.filter((x) => x.date >= now - 86400000).slice(0, 2);
    for (const x of next) lines.push(`Upcoming: ${planDayLine(x)}`);
  }
  const real = d.sessions.filter((s) => !s.sample);
  const focus = d.focus ? real.find((s) => s.id === d.focus) : undefined;
  if (focus) {
    lines.push('', 'THE ANALYSIS THIS QUESTION IS ABOUT:');
    lines.push(...sessionLines(focus, d.details[focus.id], true));
  }
  const others = real.filter((s) => s.id !== d.focus);
  if (others.length) {
    lines.push('', `Other recent analyses (${real.length} in total, newest first):`);
    for (const m of others.slice(0, 8)) lines.push(...sessionLines(m, d.details[m.id], false));
    const byEx = new Map<string, number[]>();
    for (const m of real) if (m.score != null) byEx.set(m.exercise, [...(byEx.get(m.exercise) ?? []), m.score]);
    const trend = [...byEx].filter(([, s]) => s.length >= 3).map(([ex, s]) => `${exName(ex)} ${s.slice(0, 6).reverse().join('→')}`);
    if (trend.length) lines.push(`Score trend (oldest→newest): ${trend.join('; ')}`);
    const maxes: string[] = [];
    for (const ex of new Set(real.map((m) => m.exercise))) {
      const pts = real.filter((m) => m.exercise === ex && m.fresh != null && m.loadKg > 0).map((m) => ({ loadKg: m.loadKg, v: m.fresh!, at: m.createdAt }));
      const t = e1rmTrend(ex as ExerciseId, pts).slice(-6);
      if (t.length) maxes.push(`${exName(ex)} ${t.map((p) => `${day(p.at)} ${Math.round(p.kg)}`).join(', ')} kg`);
    }
    if (maxes.length) lines.push(`Estimated 1RM from bar speed (an estimate, oldest→newest): ${maxes.join('; ')}`);
  } else if (!focus) lines.push('', 'No analyses recorded yet.');
  if (d.workouts.length) {
    lines.push('', 'Recent workouts:');
    for (const w of d.workouts.slice(0, 4)) {
      const s = summary(w, w.endedAt ?? now);
      lines.push(`- ${day(w.startedAt)}, ${s.minutes} min, ${s.sets} sets: ` + s.perEx.map((e) => `${exName(e.ex)} ${e.sets} sets, ${e.reps} reps, top ${e.top} kg`).join('; '));
    }
  }
  return lines.join('\n').slice(0, 8000);
}
