// Technical drawing of an exercise: start position in ink, the turning point in plate
// blue, with the target angle marked. Built from the same joint-chain maths as the analyzer.
import { polar } from '../engine/geometry';
import type { ExerciseId, Pt } from '../engine/types';

type Ang = [number, number, number, number, number]; // shin, thigh, trunk, upper arm, forearm
interface Fig {
  start: Ang;
  turn: Ang;
  rear?: { start: [number, number]; turn: [number, number] };
  arc: { at: 'knee' | 'hip' | 'elbow'; text: string };
  weight?: 'disc' | 'bell';
  /** Drawn from the front, arms mirrored (overhead press). */
  front?: boolean;
}

const L = { shin: 0.25, thigh: 0.25, trunk: 0.3, neck: 0.06, upper: 0.17, fore: 0.15, head: 0.055 };

const FIGS: Record<ExerciseId, Fig> = {
  squat: { start: [0, 0, 4, 176, 176], turn: [36, -98, 42, 88, 90], arc: { at: 'knee', text: 'udo w poziomie' } },
  deadlift: { start: [14, -64, 58, 180, 180], turn: [2, -2, 2, 180, 180], arc: { at: 'hip', text: 'wyprost' }, weight: 'disc' },
  rdl: { start: [2, -2, 2, 174, 174], turn: [10, -32, 72, 207, 207], arc: { at: 'hip', text: 'zawias' }, weight: 'disc' },
  pushup: { start: [66, 66, 66, -178, 180], turn: [81, 81, 81, -80, 180], arc: { at: 'elbow', text: '≤ 90°' } },
  ohp: { start: [0, 0, 0, 100, 0], turn: [0, 0, 0, 10, 2], arc: { at: 'elbow', text: 'pełny wyprost' }, weight: 'bell', front: true },
  lunge: {
    start: [0, 0, 1, 180, 180],
    turn: [8, -84, 4, 178, 178],
    rear: { start: [180, 180], turn: [-160, -98] },
    arc: { at: 'knee', text: '90°' },
  },
};

function pose(a: Ang, rear?: [number, number]) {
  const f = 1 as const;
  const ankle = { x: 0, y: 0 };
  const knee = polar(ankle, a[0], L.shin, f);
  const hip = polar(knee, a[1], L.thigh, f);
  const sh = polar(hip, a[2], L.trunk, f);
  const head = polar(sh, a[2] + 4, L.neck + L.head, f);
  const el = polar(sh, a[3], L.upper, f);
  const wr = polar(el, a[4], L.fore, f);
  const toe = { x: 0.1, y: 0 };
  const neck = polar(sh, a[2] + 4, L.neck, f);
  const out: Record<string, Pt> = { ankle, knee, hip, sh, head, el, wr, toe, neck };
  if (rear) {
    out.rk = polar(hip, rear[0], L.thigh, f);
    out.ra = polar(out.rk, rear[1], L.shin, f);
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
  out.el = out.er;
  out.hip = { x: 0, y: hipY };
  out.knee = { x: hw, y: -L.shin };
  return out;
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
  const a = f.front ? frontPose(f.start) : pose(f.start, f.rear?.start);
  const b = f.front ? frontPose(f.turn) : pose(f.turn, f.rear?.turn);
  const pts = [...Object.values(a), ...Object.values(b)];
  const pad = 0.12;
  const x0 = Math.min(...pts.map((p) => p.x)) - pad, x1 = Math.max(...pts.map((p) => p.x)) + pad;
  const y0 = Math.min(...pts.map((p) => p.y)) - pad, y1 = 0.06;
  return { f, a, b, x0, x1, y0, y1 };
}

/** Width / height of the drawing, so a container can size itself to it (a push-up is wide and low). */
export const figAspect = (id: ExerciseId) => {
  const { x0, x1, y0, y1 } = frame(id);
  return (x1 - x0) / (y1 - y0);
};

export function Figure({ id }: { id: ExerciseId }) {
  const { f, a, b, x0, x1, y0, y1 } = frame(id);
  const arcAt = f.arc.at === 'knee' ? b.knee : f.arc.at === 'hip' ? b.hip : b.el;
  const w = (x1 - x0) * 0.022;
  return (
    <svg viewBox={`${x0} ${y0} ${x1 - x0} ${y1 - y0}`} preserveAspectRatio="xMidYMax meet" role="img" aria-label="Rysunek ćwiczenia" style={{ width: '100%', height: '100%' }}>
      <line x1={x0} x2={x1} y1={0.035} y2={0.035} stroke="var(--line)" strokeWidth={w * 0.6} />
      {/* plumb line over the middle of the foot */}
      <line x1={f.front ? 0 : 0.05} x2={f.front ? 0 : 0.05} y1={y0 + 0.02} y2={0.03} stroke="var(--plate)" strokeWidth={w * 0.3} strokeDasharray={`${w} ${w}`} opacity={0.7} />
      {f.front ? (
        <>
          <FrontBody p={a} cls="fig-start" w={w * 0.7} />
          <FrontBody p={b} cls="fig-turn" w={w * 1.3} />
        </>
      ) : (
        <>
          <Body p={a} cls="fig-start" w={w * 0.7} />
          <Body p={b} cls="fig-turn" w={w * 1.3} weight={f.weight} />
        </>
      )}
      <circle cx={arcAt.x} cy={arcAt.y} r={w * 1.6} fill="var(--bg)" stroke="var(--plate)" strokeWidth={w * 0.6} />
      <style>{`.fig-start{stroke:var(--muted);opacity:.55}.fig-turn{stroke:var(--plate)}`}</style>
    </svg>
  );
}

/** Top-down sketch of where to put the phone. */
export function CameraPlan({ front, dist }: { front: boolean; dist: string }) {
  return (
    <svg viewBox="0 0 120 120" role="img" aria-label={front ? 'Telefon przed ćwiczącym' : 'Telefon z boku ćwiczącego'}>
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
