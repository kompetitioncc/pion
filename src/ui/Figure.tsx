// Technical drawing of an exercise: start position in grey, the turning point in plate
// blue, with the target angle marked; optionally a figure moving between the two.
// Built from the same joint-chain maths as the analyzer.
import { useEffect, useState } from 'react';
import { polar } from '../engine/geometry';
import type { ExerciseId, Pt } from '../engine/types';
import { tt } from '../i18n';

type Ang = [number, number, number, number, number]; // shin, thigh, trunk, upper arm, forearm
interface Fig {
  start: Ang;
  turn: Ang;
  /** Rear leg of a lunge: thigh and shin angles. */
  rear?: { start: [number, number]; turn: [number, number] };
  /** Rear foot resting on a bench at this point (split squat): the rear knee follows by two-link IK. */
  rearFoot?: Pt;
  /** Hands hold the bar on the hips (hip thrust): the elbow follows by IK. */
  handsTo?: 'hip';
  /** Hanging from a bar: the drawing is anchored at the hands, not the feet. */
  hang?: boolean;
  bench?: 'trunk' | 'shoulders' | 'foot';
  arc: { at: 'knee' | 'hip' | 'elbow'; text: string };
  weight?: 'disc' | 'bell';
  /** Drawn from the front, arms mirrored (overhead press). */
  front?: boolean;
  /** x of the dashed plumb line; default: over the midfoot. */
  plumb?: number;
}

const L = { shin: 0.25, thigh: 0.25, trunk: 0.3, neck: 0.06, upper: 0.17, fore: 0.15, head: 0.055 };

const FIGS: Record<ExerciseId, Fig> = {
  squat: { start: [0, 0, 4, 176, 176], turn: [36, -98, 42, 88, 90], arc: { at: 'knee', text: tt('udo w poziomie') } },
  frontsquat: { start: [0, 0, 2, 80, -60], turn: [40, -98, 24, 82, -58], arc: { at: 'knee', text: tt('udo w poziomie, łokcie wysoko') }, weight: 'disc' },
  deadlift: { start: [14, -64, 58, 180, 180], turn: [2, -2, 2, 180, 180], arc: { at: 'hip', text: tt('wyprost') }, weight: 'disc' },
  rdl: { start: [2, -2, 2, 174, 174], turn: [10, -32, 72, 207, 207], arc: { at: 'hip', text: tt('zawias') }, weight: 'disc' },
  hipthrust: {
    start: [-10, -115.5, -68.3, 0, 0],
    turn: [0, -90, -90, 0, 0],
    handsTo: 'hip',
    bench: 'shoulders',
    plumb: 0,
    arc: { at: 'hip', text: tt('barki, biodra i kolana w linii') },
    weight: 'disc',
  },
  lunge: {
    start: [0, 0, 1, 180, 180],
    turn: [8, -84, 4, 178, 178],
    rear: { start: [180, 180], turn: [-160, -98] },
    arc: { at: 'knee', text: '90°' },
  },
  bulgarian: {
    start: [0, -12, 8, 180, 180],
    turn: [14, -86, 18, 182, 182],
    rearFoot: { x: -0.42, y: -0.2 },
    bench: 'foot',
    arc: { at: 'knee', text: tt('udo w poziomie') },
  },
  bench: { start: [-5, 95, 90, 0, 0], turn: [-5, 95, 90, -150, -5], bench: 'trunk', plumb: 0.53, arc: { at: 'elbow', text: tt('sztanga do klatki') }, weight: 'disc' },
  pushup: { start: [66, 66, 66, -178, 180], turn: [81, 81, 81, -80, 180], arc: { at: 'elbow', text: '≤ 90°' } },
  ohp: { start: [0, 0, 0, 140, 0], turn: [0, 0, 0, 10, 2], arc: { at: 'elbow', text: tt('pełny wyprost') }, weight: 'bell', front: true },
  row: { start: [10, -30, 70, 208, 208], turn: [10, -30, 70, -80, 175], arc: { at: 'elbow', text: tt('sztanga do brzucha') }, weight: 'disc' },
  pullup: { start: [-15, 0, 0, 4, 2], turn: [-25, 5, 4, 120, -40], hang: true, arc: { at: 'elbow', text: tt('broda nad drążkiem') } },
};

/** Middle joint of a two-segment limb from a to b; `low` picks the solution further down the image. */
function ik(a: Pt, b: Pt, l1: number, l2: number, low: boolean): Pt {
  const dx = b.x - a.x, dy = b.y - a.y;
  const d = Math.min(Math.hypot(dx, dy) || 1e-6, l1 + l2 - 1e-6);
  const x = (l1 * l1 - l2 * l2 + d * d) / (2 * d);
  const h = Math.sqrt(Math.max(0, l1 * l1 - x * x));
  const ux = dx / d, uy = dy / d;
  const base = { x: a.x + ux * x, y: a.y + uy * x };
  const p1 = { x: base.x - uy * h, y: base.y + ux * h }, p2 = { x: base.x + uy * h, y: base.y - ux * h };
  return (p1.y > p2.y) === low ? p1 : p2;
}

function pose(f: Fig, a: Ang, rear?: [number, number]) {
  const d = 1 as const;
  const ankle = { x: 0, y: 0 };
  const knee = polar(ankle, a[0], L.shin, d);
  const hip = polar(knee, a[1], L.thigh, d);
  const sh = polar(hip, a[2], L.trunk, d);
  const head = polar(sh, a[2] + 4, L.neck + L.head, d);
  let el = polar(sh, a[3], L.upper, d);
  let wr = polar(el, a[4], L.fore, d);
  if (f.handsTo === 'hip') {
    wr = { x: hip.x - 0.02, y: hip.y - 0.03 };
    el = ik(sh, wr, L.upper, L.fore, false);
  }
  const toe = { x: 0.1, y: 0 };
  const neck = polar(sh, a[2] + 4, L.neck, d);
  const out: Record<string, Pt> = { ankle, knee, hip, sh, head, el, wr, toe, neck };
  if (f.rearFoot) {
    out.rk = ik(hip, f.rearFoot, L.thigh, L.shin, true);
    out.ra = f.rearFoot;
  } else if (rear) {
    out.rk = polar(hip, rear[0], L.thigh, d);
    out.ra = polar(out.rk, rear[1], L.shin, d);
  }
  if (f.hang) {
    // the hands stay on the bar at (0, 0); the body hangs from them
    const w = { ...wr };
    for (const k of Object.keys(out)) out[k] = { x: out[k].x - w.x, y: out[k].y - w.y };
  }
  return out;
}

const P = (pts: Pt[]) => pts.map((p) => `${p.x.toFixed(4)},${p.y.toFixed(4)}`).join(' ');

/** Front view: legs apart, shoulders across, both arms at the same angles mirrored. */
function frontPose(a: Ang) {
  const hw = 0.07, sw = 0.11;
  const out: Record<string, Pt> = {};
  const hipY = -(L.shin + L.thigh), shY = hipY - L.trunk;
  for (const [k, sgn] of [['l', -1], ['r', 1]] as const) {
    out[`a${k}`] = { x: sgn * (hw + 0.02), y: 0 };
    out[`h${k}`] = { x: sgn * hw, y: hipY };
    out[`s${k}`] = { x: sgn * sw, y: shY };
    out[`e${k}`] = polar(out[`s${k}`], a[3], L.upper, sgn);
    out[`w${k}`] = polar(out[`e${k}`], a[4], L.fore, sgn);
  }
  out.head = { x: 0, y: shY - L.neck - L.head };
  out.neck = { x: 0, y: shY - L.neck + 0.01 };
  out.mid = { x: 0, y: shY };
  out.hip = { x: 0, y: hipY };
  out.knee = { x: hw, y: -L.shin };
  return out;
}

const mix = (a: number[], b: number[], t: number) => a.map((v, i) => v + (b[i] - v) * t);

/** Joint positions of figure `f` at progress t (0 = start position, 1 = turning point). */
function at(f: Fig, t: number) {
  const a = mix(f.start, f.turn, t) as Ang;
  if (f.front) return frontPose(a);
  const r = f.rear ? (mix(f.rear.start, f.rear.turn, t) as [number, number]) : undefined;
  return pose(f, a, r);
}

/** Bench pad as [x0, x1, top], placed from the turning-point pose. */
function benchOf(f: Fig, b: Record<string, Pt>): [number, number, number] | null {
  if (f.bench === 'trunk') return [b.hip.x - 0.1, b.sh.x + 0.05, Math.max(b.hip.y, b.sh.y) + 0.035];
  if (f.bench === 'shoulders') return [b.sh.x - 0.16, b.sh.x + 0.04, b.sh.y + 0.03];
  if (f.bench === 'foot' && f.rearFoot) return [f.rearFoot.x - 0.12, f.rearFoot.x + 0.05, f.rearFoot.y + 0.025];
  return null;
}

function FrontBody({ p, cls, w }: { p: Record<string, Pt>; cls: string; w: number }) {
  return (
    <g className={cls} strokeWidth={w} strokeLinecap="round" strokeLinejoin="round" fill="none">
      <polyline points={P([p.al, p.hl, p.hr, p.ar])} />
      <polyline points={P([p.hl, p.sl, p.sr, p.hr])} />
      <polyline points={P([p.sl, p.el, p.wl])} />
      <polyline points={P([p.sr, p.er, p.wr])} />
      <line x1={p.mid.x} y1={p.mid.y} x2={p.neck.x} y2={p.neck.y} />
      <circle cx={p.head.x} cy={p.head.y} r={L.head} strokeWidth={w * 0.9} />
      {[p.wl, p.wr].map((q, i) => (
        <rect key={i} x={q.x - 0.025} y={q.y - 0.05} width={0.05} height={0.1} rx={0.012} strokeWidth={w * 0.8} />
      ))}
    </g>
  );
}

function Body({ p, cls, w, weight }: { p: Record<string, Pt>; cls: string; w: number; weight?: Fig['weight'] }) {
  return (
    <g className={cls} strokeWidth={w} strokeLinecap="round" strokeLinejoin="round" fill="none">
      <polyline points={P([p.toe, p.ankle, p.knee, p.hip, p.sh])} />
      {p.rk && <polyline points={P([p.hip, p.rk, p.ra])} />}
      <polyline points={P([p.sh, p.el, p.wr])} />
      <line x1={p.sh.x} y1={p.sh.y} x2={p.neck.x} y2={p.neck.y} />
      <circle cx={p.head.x} cy={p.head.y} r={L.head} strokeWidth={w * 0.9} />
      {weight === 'disc' && <circle cx={p.wr.x} cy={p.wr.y + 0.02} r={0.09} strokeWidth={w * 0.8} />}
      {weight === 'bell' && <rect x={p.wr.x - 0.05} y={p.wr.y - 0.025} width={0.1} height={0.05} rx={0.015} strokeWidth={w * 0.8} />}
    </g>
  );
}

export const targetOf = (id: ExerciseId) => FIGS[id].arc.text;

function frame(id: ExerciseId) {
  const f = FIGS[id];
  const a = at(f, 0);
  const b = at(f, 1);
  const pad = 0.12;
  const pts = [...Object.values(a), ...Object.values(b)];
  if (f.weight === 'disc') for (const q of [a.wr, b.wr]) pts.push({ x: q.x - 0.09, y: q.y - 0.07 }, { x: q.x + 0.09, y: q.y + 0.11 });
  const bench = benchOf(f, b);
  if (bench) pts.push({ x: bench[0], y: bench[2] }, { x: bench[1], y: bench[2] });
  if (f.hang) pts.push({ x: -0.3, y: 0 }, { x: 0.3, y: 0 });
  const x0 = Math.min(...pts.map((p) => p.x)) - pad, x1 = Math.max(...pts.map((p) => p.x)) + pad;
  const y0 = Math.min(...pts.map((p) => p.y)) - pad;
  const y1 = f.hang ? Math.max(...pts.map((p) => p.y)) + pad * 0.6 : 0.06;
  return { f, a, b, bench, x0, x1, y0, y1 };
}

/** Width / height of the drawing, so a container can size itself to it (a push-up is wide and low). */
export const figAspect = (id: ExerciseId) => {
  const { x0, x1, y0, y1 } = frame(id);
  return (x1 - x0) / (y1 - y0);
};

const reduced = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Progress 0 → 1 → 0 on a slow cosine loop while `on`; the lowest point holds a moment, like a real rep. */
function useLoop(on: boolean, period = 2.8) {
  const [t, setT] = useState(0);
  useEffect(() => {
    if (!on || reduced()) return;
    let raf = 0;
    const t0 = performance.now();
    const tick = (now: number) => {
      const ph = (((now - t0) / 1000) % period) / period;
      setT(0.5 - 0.5 * Math.cos(2 * Math.PI * Math.min(1, ph * 1.15)));
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [on, period]);
  return on && !reduced() ? t : null;
}

export function Figure({ id, animate = false }: { id: ExerciseId; animate?: boolean }) {
  const { f, a, b, bench, x0, x1, y0, y1 } = frame(id);
  const t = useLoop(animate);
  // front view keys are per side (el/er = left/right elbow); the target is marked on the right arm
  const arcAt = f.arc.at === 'knee' ? b.knee : f.arc.at === 'hip' ? b.hip : f.front ? b.er : b.el;
  // line weight in body units, the same for every drawing whatever its shape
  const w = 0.016;
  const m = t === null ? null : at(f, t);
  const ground = 0.035;
  const px = f.plumb ?? (f.front || f.hang ? 0 : 0.05);
  const B = f.front ? FrontBody : Body;
  return (
    <svg viewBox={`${x0} ${y0} ${x1 - x0} ${y1 - y0}`} preserveAspectRatio="xMidYMax meet" role="img" aria-label={tt('Rysunek ćwiczenia')} style={{ width: '100%', height: '100%' }}>
      {f.hang ? (
        <line x1={-0.3} x2={0.3} y1={0} y2={0} stroke="var(--ink)" strokeWidth={w * 1.1} strokeLinecap="round" />
      ) : (
        <line x1={x0} x2={x1} y1={ground} y2={ground} stroke="var(--line)" strokeWidth={w * 0.6} />
      )}
      {bench && (
        <g stroke="var(--muted)" strokeWidth={w * 0.6} fill="none" opacity={0.7}>
          <rect x={bench[0]} y={bench[2]} width={bench[1] - bench[0]} height={0.04} rx={0.012} fill="var(--panel)" />
          <line x1={bench[0] + 0.03} x2={bench[0] + 0.03} y1={bench[2] + 0.04} y2={ground} />
          <line x1={bench[1] - 0.03} x2={bench[1] - 0.03} y1={bench[2] + 0.04} y2={ground} />
        </g>
      )}
      {/* plumb line: over the middle of the foot, or straight down from the bar */}
      <line
        x1={px} x2={px}
        y1={f.hang ? w : y0 + 0.02} y2={f.hang ? y1 - 0.02 : 0.03}
        stroke="var(--plate)" strokeWidth={w * 0.3} strokeDasharray={`${w} ${w}`} opacity={0.7}
      />
      {m ? (
        <>
          <B p={a} cls="fig-start" w={w * 0.6} />
          <B p={b} cls="fig-ghost" w={w * 0.6} />
          <B p={m} cls="fig-turn" w={w * 1.3} weight={f.weight} />
        </>
      ) : (
        <>
          <B p={a} cls="fig-start" w={w * 0.7} />
          <B p={b} cls="fig-turn" w={w * 1.3} weight={f.weight} />
        </>
      )}
      <circle cx={arcAt.x} cy={arcAt.y} r={w * 1.6} fill="var(--bg)" stroke="var(--plate)" strokeWidth={w * 0.6} />
      <style>{`.fig-start{stroke:var(--muted);opacity:.55}.fig-ghost{stroke:var(--plate);opacity:.3}.fig-turn{stroke:var(--plate)}`}</style>
    </svg>
  );
}

/** Top-down sketch of where to put the phone. */
export function CameraPlan({ front, dist }: { front: boolean; dist: string }) {
  return (
    <svg viewBox="0 0 120 120" role="img" aria-label={front ? tt('Telefon przed ćwiczącym') : tt('Telefon z boku ćwiczącego')}>
      <rect x="1" y="1" width="118" height="118" rx="12" fill="var(--panel)" />
      <ellipse cx="38" cy="60" rx="10" ry="20" fill="var(--ink)" />
      <circle cx="38" cy="60" r="7" fill="var(--bg)" />
      <path d={front ? 'M48 60 L44 60' : 'M38 40 L38 36'} stroke="var(--ink)" strokeWidth="3" />
      {front ? (
        <>
          <line x1="50" y1="60" x2="92" y2="60" stroke="var(--plate)" strokeWidth="2" strokeDasharray="4 4" />
          <rect x="94" y="50" width="10" height="20" rx="2" fill="var(--plate)" />
          <text x="71" y="52" textAnchor="middle" fontSize="11" fill="var(--ink)" fontFamily="var(--text)">{dist}</text>
        </>
      ) : (
        <>
          <line x1="38" y1="82" x2="38" y2="100" stroke="var(--plate)" strokeWidth="2" strokeDasharray="4 4" />
          <rect x="28" y="102" width="20" height="10" rx="2" fill="var(--plate)" />
          <text x="66" y="96" fontSize="11" fill="var(--ink)" fontFamily="var(--text)">{dist}</text>
        </>
      )}
    </svg>
  );
}
