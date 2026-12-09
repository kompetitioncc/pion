// Draws the skeleton, the reference pattern ("wzorzec") and joint angles on a canvas.
// Colours are fixed (not themed): they sit on top of video.
import { segsFor } from '../engine/analyzer';
import { EXERCISES, type ExerciseDef } from '../engine/exercises';
import { LM } from '../engine/geometry';
import type { Analysis, Ctx, Pose, Pt, Seg, Status } from '../engine/types';
import { ghostPose, steadyBody, type SteadyBody } from '../engine/ghostbody';

export const OV = {
  neutral: '#ffffff',
  good: '#1fc46a',
  warn: '#ffad1f',
  bad: '#ff4040',
  ghost: 'rgba(70, 112, 255, 0.55)',
  shade: 'rgba(0, 0, 0, 0.55)',
};

const SEGS: [Seg, keyof typeof LM, keyof typeof LM][] = [
  ['trunk', 'shoulder', 'hip'],
  ['thigh', 'hip', 'knee'],
  ['shin', 'knee', 'ankle'],
  ['foot', 'heel', 'foot'],
  ['upperarm', 'shoulder', 'elbow'],
  ['forearm', 'elbow', 'wrist'],
  ['head', 'shoulder', 'ear'],
];

export interface DrawOpts {
  scale?: number;
  ghost?: boolean;
  labels?: boolean;
  skeleton?: boolean;
}

const at = (pose: Pose, k: keyof typeof LM, side: 0 | 1): Pt => {
  const idx = LM[k];
  return pose[typeof idx === 'number' ? idx : idx[side]];
};

function line(g: CanvasRenderingContext2D, pts: Pt[], s: number, color: string, width: number) {
  if (pts.length < 2) return;
  g.beginPath();
  g.moveTo(pts[0].x * s, pts[0].y * s);
  for (const p of pts.slice(1)) g.lineTo(p.x * s, p.y * s);
  g.strokeStyle = color;
  g.lineWidth = width;
  g.stroke();
}

export function drawPose(
  g: CanvasRenderingContext2D,
  pose: Pose,
  ex: ExerciseDef,
  ctx: Ctx,
  segs: Partial<Record<Seg, Status>>,
  ghost: Pt[][] | null,
  o: DrawOpts = {},
) {
  const s = o.scale ?? 1;
  const unit = Math.max(2, Math.min(g.canvas.width, g.canvas.height) / 160);
  g.save();
  g.lineCap = 'round';
  g.lineJoin = 'round';
  if (ghost && o.ghost !== false) {
    for (const c of ghost) line(g, c, s, OV.ghost, unit * 3.2);
  }
  if (o.skeleton !== false) {
    const sides: (0 | 1)[] = ctx.view === 'side' ? [ctx.side ? 0 : 1, ctx.side] : [0, 1];
    for (const side of sides) {
      const far = ctx.view === 'side' && side !== ctx.side;
      for (const [seg, a, b] of SEGS) {
        if (seg === 'head' && ctx.view !== 'side') continue;
        const pts = [at(pose, a, side), at(pose, b, side)];
        const st = far ? undefined : segs[seg];
        g.globalAlpha = far ? 0.35 : 1;
        line(g, pts, s, OV.shade, unit * 2.4);
        line(g, pts, s, st ? OV[st] : OV.neutral, unit * 1.4);
      }
    }
    g.globalAlpha = 1;
    if (ctx.view !== 'side') {
      line(g, [at(pose, 'shoulder', 0), at(pose, 'shoulder', 1)], s, OV.neutral, unit);
      line(g, [at(pose, 'hip', 0), at(pose, 'hip', 1)], s, OV.neutral, unit);
    }
    const joints: (keyof typeof LM)[] = ['shoulder', 'elbow', 'wrist', 'hip', 'knee', 'ankle'];
    for (const side of ctx.view === 'side' ? [ctx.side] : ([0, 1] as const)) {
      for (const k of joints) {
        const p = at(pose, k, side);
        g.beginPath();
        g.arc(p.x * s, p.y * s, unit * 1.3, 0, Math.PI * 2);
        g.fillStyle = OV.neutral;
        g.fill();
        g.lineWidth = unit * 0.6;
        g.strokeStyle = OV.shade;
        g.stroke();
      }
    }
  }
  if (o.labels !== false) {
    const fs = Math.max(12, unit * 6);
    g.font = `600 ${fs}px "Barlow Condensed", "Arial Narrow", sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    for (const l of ex.labels(pose, ctx)) {
      const x = l.at.x * s, y = l.at.y * s;
      const w = g.measureText(l.text).width + fs * 0.6;
      g.fillStyle = OV.shade;
      g.beginPath();
      g.roundRect(x - w / 2, y - fs * 0.62, w, fs * 1.24, fs * 0.3);
      g.fill();
      g.fillStyle = OV.neutral;
      g.fillText(l.text, x, y + 1);
    }
  }
  g.restore();
}

/** Statuses to show at frame i of a finished analysis: the rep it belongs to, else the previous one. */
export function segsAt(an: Analysis, i: number) {
  const ex = EXERCISES[an.exercise];
  let rep = an.reps.find((r) => i >= r.start && i <= r.end);
  if (!rep) rep = [...an.reps].reverse().find((r) => r.end < i);
  return rep ? segsFor(ex, rep.rules) : {};
}

export function ctxOf(an: Analysis): Ctx {
  const legLen = an.cmPerPx ? (0.47 * an.profile.heightCm) / an.cmPerPx : 0;
  return { view: an.view, side: an.side, facing: an.facing, legLen };
}

const steadyCache = new WeakMap<Analysis, SteadyBody | null>();
const steadyOf = (an: Analysis) => {
  if (!steadyCache.has(an)) steadyCache.set(an, steadyBody(an.frames, an.side));
  return steadyCache.get(an)!;
};

/** Whether the reference pattern can be drawn for this analysis at all. */
export function ghostShown(an: Analysis): boolean {
  const g = EXERCISES[an.exercise].ghost;
  return !!g && g.views.includes(an.view) && (!g.planted || steadyOf(an) !== null);
}

function ghostAt(an: Analysis, pose: Pose, ctx: Ctx, p: number | null): Pt[][] | null {
  const g = EXERCISES[an.exercise].ghost;
  if (!g || !g.views.includes(an.view) || p === null) return null;
  let src = pose;
  if (g.planted) {
    const b = steadyOf(an);
    if (!b) return null;
    src = ghostPose(pose, an.side, b);
  }
  return g.build(src, ctx, Math.min(1, Math.max(0, p)));
}

export function drawOverlay(g: CanvasRenderingContext2D, an: Analysis, i: number, o: DrawOpts = {}) {
  const f = an.frames[i];
  if (!f?.pose) return;
  const ex = EXERCISES[an.exercise];
  const ctx = ctxOf(an);
  const ghost = ghostAt(an, f.pose, ctx, f.p);
  drawPose(g, f.pose, ex, ctx, segsAt(an, i), ghost, o);
}

/** Index of the frame closest to time t (frames are sorted by time). */
export function frameAt(an: Analysis, t: number): number {
  const F = an.frames;
  let lo = 0, hi = F.length - 1;
  while (lo < hi) {
    const m = (lo + hi) >> 1;
    if (F[m].t < t) lo = m + 1;
    else hi = m;
  }
  if (lo > 0 && Math.abs(F[lo - 1].t - t) < Math.abs(F[lo].t - t)) return lo - 1;
  return lo;
}

/**
 * Overlay for any moment t, not just stored frames: the pose is interpolated between the two
 * nearest frames, so lines stay glued to the body on smooth video even though ~15 fps are stored.
 */
export function drawOverlayAt(g: CanvasRenderingContext2D, an: Analysis, t: number, o: DrawOpts = {}) {
  const F = an.frames;
  if (!F.length) return;
  const i = frameAt(an, t);
  let a = i, b = i;
  if (F[i].t <= t && i + 1 < F.length) b = i + 1;
  else if (F[i].t > t && i > 0) a = i - 1;
  const A = F[a], B = F[b];
  if (!A.pose || !B.pose || a === b || B.t - A.t > 0.25) {
    drawOverlay(g, an, i, o);
    return;
  }
  const u = Math.min(1, Math.max(0, (t - A.t) / (B.t - A.t)));
  const pose: Pose = A.pose.map((l, k) => ({
    x: l.x + (B.pose![k].x - l.x) * u,
    y: l.y + (B.pose![k].y - l.y) * u,
    v: Math.min(l.v, B.pose![k].v),
    z: l.z,
  }));
  const p = A.p !== null && B.p !== null ? A.p + (B.p - A.p) * u : A.p ?? B.p;
  const ex = EXERCISES[an.exercise];
  const ctx = ctxOf(an);
  const ghost = ghostAt(an, pose, ctx, p);
  drawPose(g, pose, ex, ctx, segsAt(an, i), ghost, o);
}
