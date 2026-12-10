// Streaming analyzer: feed it one pose per frame (live camera or offline video),
// it smooths landmarks, tracks the movement, closes reps, grades rules and
// finally returns a complete Analysis with velocity and power estimates.
import { believable, steadyFeet, straightArms } from './ghostbody';
import { EXERCISES, type ExerciseDef, type RuleDef } from './exercises';
import { PoseFilter } from './filter';
import { clamp, dist, j, jm, js, median, mid } from './geometry';
import type {
  Analysis, Ctx, ExerciseId, Finding, FrameRec, Pose, Profile, Pt, Rep, RuleResult, Seg, Side, Status, View,
} from './types';
import { tt, ttf } from '../i18n';

const ENTER = 0.3;
const EXIT = 0.25;
const NEAR = 0.02;
/** Progress per second below which the body counts as still. */
const STILL = 0.12;
const STATUS_VALUE: Record<Status, number> = { good: 1, warn: 0.6, bad: 0.15 };
const RANK: Record<Status, number> = { good: 0, warn: 1, bad: 2 };
/**
 * Range and mean concentric velocity of one lift from height samples (m, up positive).
 * Frame-rate independent: the 10% and 90% crossings of the range are interpolated between frames, and
 * the full phase is extended from them on a smooth S-curve (position = (1 - cos πt/T) / 2, the shape of a
 * lift that accelerates off the bottom and slows into lockout), for which those crossings sit 59% of the
 * phase apart. Pauses at the bottom or top and the exact frames that were sampled don't move the result.
 */
export function concentric(s: { t: number; h: number }[]): { rom: number; mcv: number } | null {
  if (s.length < 4) return null;
  let lo = 0;
  for (let i = 1; i < s.length; i++) if (s[i].h < s[lo].h) lo = i;
  let hi = lo;
  for (let i = lo + 1; i < s.length; i++) if (s[i].h > s[hi].h) hi = i;
  const rom = s[hi].h - s[lo].h;
  if (hi === lo || rom <= 0) return null;
  // too few samples for crossings (a fast bounce at a low frame rate): bottom-to-top average
  const direct = () => ({ rom, mcv: rom / (s[hi].t - s[lo].t) });
  if (hi - lo < 3) return direct();
  const cross = (level: number): number | null => {
    for (let i = lo + 1; i <= hi; i++) {
      if (s[i].h >= level) {
        const p = s[i - 1], q = s[i];
        return p.t + ((level - p.h) / (q.h - p.h || 1)) * (q.t - p.t);
      }
    }
    return null;
  };
  const t10 = cross(s[lo].h + 0.1 * rom), t90 = cross(s[lo].h + 0.9 * rom);
  if (t10 === null || t90 === null || t90 <= t10) return direct();
  const T = (t90 - t10) / S_CURVE_10_90;
  return { rom, mcv: rom / T };
}
/** Share of an S-curve lift between its 10% and 90% points: (acos(-0.8) - acos(0.8)) / π. */
const S_CURVE_10_90 = (Math.acos(-0.8) - Math.acos(0.8)) / Math.PI;

/** Weighted rep score from its rule results; informational rules don't count. */
export function scoreOf(ex: ExerciseDef, rules: RuleResult[]): number {
  const def = (id: string) => ex.rules.find((r) => r.id === id);
  const scored = rules.filter((r) => !def(r.id)?.info);
  const wsum = scored.reduce((s, r) => s + (def(r.id)?.weight ?? 0), 0);
  return wsum ? Math.round((100 * scored.reduce((s, r) => s + (def(r.id)?.weight ?? 0) * STATUS_VALUE[r.status], 0)) / wsum) : 0;
}

export const worse = (a: Status | undefined, b: Status): Status => (!a || RANK[b] > RANK[a] ? b : a);

/** Worst status per body segment, from graded rules. */
export function segsFor(ex: ExerciseDef, rules: RuleResult[]): Partial<Record<Seg, Status>> {
  const segs: Partial<Record<Seg, Status>> = {};
  for (const r of rules) {
    const def = ex.rules.find((d) => d.id === r.id);
    if (!def || def.info) continue;
    for (const s of def.segs) segs[s] = worse(segs[s], r.status);
  }
  return segs;
}

/** Share of shoulder width to torso length tells front from side. */
export function viewOf(pose: Pose): number {
  const sw = Math.abs(j(pose, 'shoulder', 0).x - j(pose, 'shoulder', 1).x);
  const hw = Math.abs(j(pose, 'hip', 0).x - j(pose, 'hip', 1).x);
  const torso = dist(jm(pose, 'shoulder'), jm(pose, 'hip')) || 1;
  return Math.max(sw, hw * 1.25) / torso;
}

export function estimateCtx(poses: Pose[], ex: ExerciseDef): Omit<Ctx, 'legLen'> {
  const ps = poses.filter(Boolean);
  if (!ps.length) return { view: ex.views[0], side: 0, facing: 1 };
  const r = median(ps.map(viewOf));
  const view: View = r < 0.32 ? 'side' : r > 0.55 ? 'front' : 'oblique';
  const visL = median(ps.map((p) => [11, 13, 23, 25, 27].reduce((a, i) => a + p[i].v - p[i].z * 0.5, 0)));
  const visR = median(ps.map((p) => [12, 14, 24, 26, 28].reduce((a, i) => a + p[i].v - p[i].z * 0.5, 0)));
  const side: Side = visL >= visR ? 0 : 1;
  let f: number;
  if (ex.facingOf) {
    f = median(ps.map((p) => ex.facingOf!(p, side)));
  } else {
    f = median(ps.map((p) => p[0].x - mid(p[7], p[8]).x));
    if (Math.abs(f) < 2) f = median(ps.map((p) => j(p, 'foot', side).x - j(p, 'heel', side).x));
  }
  return { view, side, facing: f >= 0 ? 1 : -1 };
}

export interface LiveState {
  pose: Pose | null;
  p: number | null;
  phase: 'rest' | 'down' | 'up';
  count: number;
  segs: Partial<Record<Seg, Status>>;
  ghost: Pt[][] | null;
  labels: { at: Pt; text: string }[];
  lastRep: Rep | null;
  ctx: Ctx;
}

interface Opts {
  view?: View;
  side?: Side;
  facing?: 1 | -1;
  profile: Profile;
  smooth?: boolean;
  /** Hip–ankle length in px, fixed (second pass, from the set itself); otherwise learned while the clip plays. */
  legLen?: number;
}

export class Analyzer {
  readonly ex: ExerciseDef;
  private filter = new PoseFilter();
  private frames: FrameRec[] = [];
  private reps: Rep[] = [];
  private partials = 0;
  private ctx: Ctx;
  private locked: boolean;
  private early: Pose[] = [];
  private state: 'idle' | 'in' | 'closing' = 'idle';
  private lowP = Infinity;
  private lowSince = 0;
  private repStart = 0;
  private maxP = 0;
  private closeLow = Infinity;
  private repStatuses: Partial<Record<Seg, Status>> = {};
  private width = 0;
  private height = 0;

  constructor(id: ExerciseId, private opts: Opts) {
    this.ex = EXERCISES[id];
    this.locked = !!opts.view;
    this.ctx = {
      view: opts.view ?? this.ex.views[0],
      side: opts.side ?? 0,
      facing: opts.facing ?? 1,
      legLen: opts.legLen ?? 0,
    };
  }

  get context() {
    return this.ctx;
  }

  /** Leg length measured on the set's standing frames; call after finish(). */
  get setLeg() {
    return setLegLen(this.ctx, this.frames, this.reps, this.ex);
  }

  push(t: number, raw: Pose | null, width = 0, height = 0): LiveState {
    this.width = width || this.width;
    this.height = height || this.height;
    const pose = raw ? (this.opts.smooth === false ? raw : this.filter.run(raw, t)) : null;
    if (pose && !this.locked) {
      this.early.push(pose);
      Object.assign(this.ctx, estimateCtx(this.early, this.ex));
      if (this.early.length >= 15) this.locked = true;
    }
    let s: number | null = null;
    let p: number | null = null;
    if (pose) {
      const leg = legOf(this.ex, this.ctx, pose);
      if (!this.opts.legLen && (!this.ctx.legLen || leg < this.ctx.legLen * 1.3)) this.ctx.legLen = Math.max(this.ctx.legLen, leg);
      s = this.ex.signal(pose, this.ctx);
      if (s !== null && Number.isFinite(s)) p = clamp((s - this.ex.start) / (this.ex.turn - this.ex.start), -0.3, 1.4);
      else s = null;
    }
    this.frames.push({ t, pose, s, p });
    const i = this.frames.length - 1;
    let closed: Rep | null = null;
    if (p !== null) closed = this.step(i, p);
    return this.live(i, closed);
  }

  private step(i: number, p: number): Rep | null {
    if (this.state === 'idle') {
      if (p < this.lowP) {
        this.lowP = p;
        this.lowSince = i;
      }
      // a rep needs a rest position before it: in a lift that starts from the bottom (deadlift, press)
      // walking up to the bar from a standing start is not a rep
      if (p > ENTER && this.lowP < EXIT) {
        this.state = 'in';
        this.repStart = this.scanBack(i, this.lowP);
        this.maxP = p;
        this.repStatuses = {};
      }
      return null;
    }
    if (this.state === 'in') {
      this.maxP = Math.max(this.maxP, p);
      if (p < EXIT) {
        this.state = 'closing';
        this.closeLow = p;
      }
      return null;
    }
    // closing: wait for the bottom of the return, then a rise or a rest
    this.closeLow = Math.min(this.closeLow, p);
    if (p > this.closeLow + 0.08 || p > ENTER) {
      return this.close(i);
    }
    return null;
  }

  /** |dp/dt| around frame i, from neighbours two frames away. */
  private speed(i: number): number {
    const F = this.frames;
    const a = F[Math.max(0, i - 2)], b = F[Math.min(F.length - 1, i + 2)];
    if (a.p === null || b.p === null || b.t === a.t) return Infinity;
    return Math.abs(b.p - a.p) / (b.t - a.t);
  }

  private scanBack(from: number, low: number): number {
    let k = from;
    for (let i = from; i >= this.lowSince; i--) {
      const p = this.frames[i].p;
      if (p !== null && (p <= low + NEAR || (p < ENTER - 0.1 && this.speed(i) < STILL))) {
        k = i;
        break;
      }
    }
    return k;
  }

  private close(upto: number): Rep | null {
    const F = this.frames;
    const start = this.repStart;
    let top = start;
    for (let i = start; i <= upto; i++) if ((F[i].p ?? -9) > (F[top].p ?? -9)) top = i;
    // the rep ends at the first frame that reaches the bottom of the return
    let end = upto;
    for (let i = top; i <= upto; i++) {
      const p = F[i].p;
      if (p !== null && (p <= this.closeLow + NEAR || (p < EXIT && this.speed(i) < STILL))) {
        end = i;
        break;
      }
    }
    this.state = 'idle';
    this.lowP = this.closeLow;
    this.lowSince = end;
    const maxP = this.maxP;
    if (maxP < this.ex.qualify) {
      this.partials++;
      return null;
    }
    const rep = this.evaluate(start, end, maxP);
    this.reps.push(rep);
    return rep;
  }

  private evaluate(start: number, end: number, maxP: number): Rep {
    const F = this.frames;
    let turn = start;
    for (let i = start; i <= end; i++) if ((F[i].p ?? -9) > (F[turn].p ?? -9)) turn = i;
    // the pause at the turn: frames around the peak where the body is still
    let a = turn, b = turn;
    const still = (i: number) => (F[i].p ?? -9) >= maxP - 0.08 && this.speed(i) < STILL;
    while (a > start && still(a - 1)) a--;
    while (b < end && still(b + 1)) b++;
    const tS = F[start].t, tE = F[end].t;
    const pause = F[b].t - F[a].t;
    const first = F[a].t - tS, second = tE - F[b].t;
    const eccDur = this.ex.firstHalf === 'ecc' ? first : second;
    const conDur = this.ex.firstHalf === 'ecc' ? second : first;
    const rules = this.grade(start, end, a, b, eccDur, conDur, false);
    const score = scoreOf(this.ex, rules);
    return {
      n: this.reps.length + 1,
      start, turn, end,
      tStart: tS, tTurn: F[turn].t, tEnd: tE,
      ecc: eccDur, pause, con: conDur,
      reach: maxP,
      partial: false,
      score,
      rules,
      romCm: null, mcv: null, peakV: null, powerW: null,
    };
  }

  private applicable(): RuleDef[] {
    return this.ex.rules.filter((r) => r.views.includes(this.ctx.view));
  }

  private windowIdx(r: RuleDef, start: number, end: number, a: number, b: number): number[] {
    const out: number[] = [];
    for (let i = start; i <= end; i++) {
      const f = this.frames[i];
      if (!f.pose || f.p === null) continue;
      const ok =
        r.window === 'all' ||
        (r.window === 'first' && i <= a) ||
        (r.window === 'second' && i >= b) ||
        (r.window === 'turn' && i >= a && i <= b) ||
        (r.window === 'edges' && f.p < 0.25);
      if (ok) out.push(i);
    }
    return out;
  }

  /**
   * Starting position of a rep, as the per-landmark median of the near-still frames around its start.
   * One frame carries several pixels of landmark jitter, which small measures (heels, bar drift) can't afford.
   */
  private refPose(start: number): Pose | null {
    const own = this.frames[start]?.pose;
    const near: Pose[] = [];
    for (let i = Math.max(0, start - 8); i <= Math.min(this.frames.length - 1, start + 2); i++) {
      const f = this.frames[i];
      if (f.pose && (f.p ?? 0) < 0.15) near.push(f.pose);
    }
    if (near.length < 3) return own ?? this.frames.find((f) => f.pose)?.pose ?? null;
    const base = own ?? near[0];
    return base.map((lm, k) => ({
      ...lm,
      x: median(near.map((q) => q[k].x)),
      y: median(near.map((q) => q[k].y)),
      v: median(near.map((q) => q[k].v)),
    }));
  }

  private grade(start: number, end: number, a: number, b: number, ecc: number, con: number, liveOnly: boolean): RuleResult[] {
    const ref = this.refPose(start);
    if (!ref) return [];
    const out: RuleResult[] = [];
    for (const r of this.applicable()) {
      if (liveOnly && !r.live) continue;
      let v: number | null = null;
      if (r.fromRep) {
        v = r.fromRep({ ecc, con });
      } else if (r.measure) {
        const vals = this.windowIdx(r, start, end, a, b)
          .map((i) => r.measure!(this.frames[i].pose!, this.ctx, ref))
          .filter((x): x is number => x !== null && Number.isFinite(x));
        if (!vals.length) continue;
        if (r.agg === 'max') v = Math.max(...vals);
        else if (r.agg === 'min') v = Math.min(...vals);
        else if (r.agg === 'median') v = [...vals].sort((x, y) => x - y)[Math.floor(vals.length / 2)];
        else v = vals.reduce((m, x) => (Math.abs(x) > Math.abs(m) ? x : m), 0);
      }
      if (v === null) continue;
      const status = r.grade(v);
      out.push({ id: r.id, name: r.name, status, value: v, shown: r.shown(v), note: r.note(status, v) });
    }
    return out;
  }

  private live(i: number, closed: Rep | null): LiveState {
    const f = this.frames[i];
    const pose = f.pose;
    let segs: Partial<Record<Seg, Status>> = {};
    if (closed) {
      this.repStatuses = this.segStatuses(closed.rules);
    }
    if (this.state !== 'idle') {
      const lv = this.grade(this.repStart, i, i, i, 0, 0, true);
      segs = { ...this.segStatuses(lv) };
    } else {
      segs = this.repStatuses;
    }
    const prev = this.frames[i - 1]?.p ?? f.p;
    const dir = f.p !== null && prev !== null ? f.p - prev : 0;
    const phase: LiveState['phase'] =
      this.state === 'idle'
        ? 'rest'
        : (dir > 0) === (this.ex.firstHalf === 'ecc') ? 'down' : 'up';
    let ghost: Pt[][] | null = null;
    // live there is no whole set to steady the legs with: skip frames where the lower leg is not believable
    if (pose && this.ex.ghost?.views.includes(this.ctx.view) && f.p !== null && (!this.ex.ghost.planted || believable(pose, this.ctx.side))) {
      ghost = this.ex.ghost.build(pose, this.ctx, clamp(f.p, 0, 1));
    }
    return {
      pose,
      p: f.p,
      phase,
      count: this.reps.length,
      segs,
      ghost,
      labels: pose ? this.ex.labels(pose, this.ctx) : [],
      lastRep: closed ?? this.reps[this.reps.length - 1] ?? null,
      ctx: { ...this.ctx },
    };
  }

  private segStatuses(rules: RuleResult[]) {
    return segsFor(this.ex, rules);
  }

  /** Close any rep in progress and compute the session summary. */
  finish(): Analysis {
    if (this.state !== 'idle' && this.maxP >= this.ex.qualify) {
      // the stream ended at the bottom of the return: treat the last frame as the end
      this.closeLow = Math.min(this.closeLow, ...this.frames.slice(-5).map((f) => f.p ?? Infinity));
      this.close(this.frames.length - 1);
    }
    return summarize(this.ex, this.ctx, this.frames, this.reps, this.partials, this.opts.profile, this.width, this.height);
  }
}

/**
 * A recorded set, from the poses found in every frame. Feet and hands the plate hides in a deadlift or an RDL are
 * put back first (src/engine/ghostbody.ts). Then two passes: the second takes the body scale from the set itself
 * (the first also saw the walk-in); it only re-reads the poses, so it costs milliseconds. Should the corrected
 * poses come out unreliable where the model's own did not, the model's own are kept: a correction must not cost
 * anyone their analysis.
 */
export function analyzeSet(
  id: ExerciseId, raw: { t: number; pose: Pose | null }[], ctx: Omit<Ctx, 'legLen'>, profile: Profile, w: number, h: number,
): Analysis {
  const ex = EXERCISES[id];
  const once = (poses: { t: number; pose: Pose | null }[]) => {
    const an = new Analyzer(id, { ...ctx, profile });
    for (const r of poses) an.push(r.t, r.pose, w, h);
    const first = an.finish();
    const leg = an.setLeg;
    if (!(leg > 0) || Math.abs(leg / (an.context.legLen || leg) - 1) <= 0.02) return first;
    const an2 = new Analyzer(id, { ...ctx, profile, legLen: leg });
    for (const r of poses) an2.push(r.t, r.pose, w, h);
    const second = an2.finish();
    return second.reps.length ? second : first;
  };
  const set = straightArms(steadyFeet(raw, ex, ctx), ex, ctx);
  const a = once(set);
  if (set === raw || !a.unreliable) return a;
  const own = once(raw);
  return own.unreliable ? a : own;
}

/**
 * Can the model follow this body? On a usable clip the thigh and shin keep their length and the
 * hip, knee and ankle are seen with confidence. When plates, a rack or the frame edge hide them,
 * the model guesses and the segments stretch and shrink from frame to frame.
 */
export function trackingQuality(frames: FrameRec[], ctx: Ctx): { vis: number; spread: number } {
  const s = ctx.side;
  const th: number[] = [], sh: number[] = [], vis: number[] = [];
  for (const f of frames) {
    const p = f.pose;
    if (!p) continue;
    const H = p[23 + s], K = p[25 + s], A = p[27 + s];
    th.push(dist(H, K));
    sh.push(dist(K, A));
    vis.push(Math.min(H.v, K.v, A.v));
  }
  if (vis.length < 10) return { vis: 0, spread: Infinity };
  const q = (x: number[], k: number) => [...x].sort((a, b) => a - b)[Math.floor(k * (x.length - 1))];
  const spread = (x: number[]) => (q(x, 0.9) - q(x, 0.1)) / (median(x) || 1);
  return { vis: median(vis), spread: Math.max(spread(th), spread(sh)) };
}

/**
 * Hip–ankle length in pixels for the cm scale, from the set itself: the median over the standing frames
 * (start of each rep and the rest between reps) inside the first rep start … last rep end. The running maximum
 * kept while the clip plays also sees the walk-in, when the lifter may come closer to the camera.
 */
/** Hip–ankle length, the scale reference; lifts done with bent legs (bench, hip thrust) sum thigh and shin instead. */
function legOf(ex: ExerciseDef | undefined, ctx: Ctx, pose: Pose): number {
  if (ex?.legOf) return ex.legOf(pose, ctx);
  return ctx.view === 'side' ? dist(js(pose, 'hip', ctx), js(pose, 'ankle', ctx)) : dist(jm(pose, 'hip'), jm(pose, 'ankle'));
}

export function setLegLen(ctx: Ctx, frames: FrameRec[], reps: Rep[], ex?: ExerciseDef): number {
  if (!reps.length) return ctx.legLen;
  const lo = reps[0].start, hi = reps[reps.length - 1].end;
  const len = (pose: Pose) => legOf(ex, ctx, pose);
  const standing: number[] = [];
  const all: number[] = [];
  for (let i = lo; i <= hi && i < frames.length; i++) {
    const f = frames[i];
    if (!f.pose) continue;
    const l = len(f.pose);
    all.push(l);
    if (f.p !== null && f.p < 0.15) standing.push(l);
  }
  if (standing.length >= 5) return median(standing);
  if (all.length >= 5) return [...all].sort((x, y) => x - y)[Math.floor(all.length * 0.9)];
  return ctx.legLen;
}

export const MIN_VIS = 0.55;
export const MAX_SPREAD = 0.7;

function summarize(
  ex: ExerciseDef, ctx: Ctx, frames: FrameRec[], reps: Rep[], partials: number, profile: Profile, width: number, height: number,
): Analysis {
  const quality = trackingQuality(frames, ctx);
  let unreliable: string | undefined;
  if (frames.some((f) => f.pose) && (quality.vis < MIN_VIS || quality.spread > (ctx.view === 'side' ? MAX_SPREAD : MAX_SPREAD * 1.3))) {
    unreliable =
      tt('Model nie widzi wyraźnie bioder, kolan i kostek na tym nagraniu, więc nie liczymy powtórzeń ani oceny, żeby nie pokazać przypadkowych liczb. ') +
      tt('Najczęstsze przyczyny: talerz lub sprzęt zasłania nogi, głowa albo stopy poza kadrem, słabe światło. ') +
      ttf('Jak ustawić kamerę: {0}', ex.camera);
    reps = [];
    partials = 0;
  }
  const ts = frames.map((f) => f.t);
  const duration = ts.length ? ts[ts.length - 1] - ts[0] : 0;
  const fps = ts.length > 1 ? (ts.length - 1) / (duration || 1) : 0;
  const leg = setLegLen(ctx, frames, reps, ex);
  const cmPerPx = leg > 0 && profile.heightCm > 0 ? (0.47 * profile.heightCm) / leg : null;

  if (cmPerPx) {
    const mass = (ex.usesLoad ? profile.loadKg : 0) + ex.bodyShare * profile.massKg;
    for (const r of reps) {
      // concentric half of the rep, a couple of frames past the turning point on its side
      let a: number, b: number;
      if (ex.firstHalf === 'ecc') {
        a = Math.max(r.start, r.turn - 2);
        b = r.end;
      } else {
        a = r.start;
        b = Math.min(r.end, r.turn + 2);
      }
      const ys: { t: number; y: number }[] = [];
      for (let i = a; i <= b; i++) {
        const pose = frames[i].pose;
        if (pose) ys.push({ t: frames[i].t, y: (ex.load(pose, ctx).y * cmPerPx) / 100 });
      }
      const cv = concentric(ys.map((q) => ({ t: q.t, h: -q.y })));
      if (!cv) continue;
      r.romCm = cv.rom * 100;
      r.mcv = cv.mcv;
      let peak = 0;
      for (let i = 2; i < ys.length - 2; i++) {
        const v = Math.abs((ys[i + 2].y - ys[i - 2].y) / (ys[i + 2].t - ys[i - 2].t || 1));
        peak = Math.max(peak, v);
      }
      r.peakV = peak || r.mcv;
      r.powerW = mass > 0 ? mass * 9.81 * r.mcv : null;
    }
  }

  let velocityLoss: number | null = null;
  const v = reps.map((r) => r.mcv).filter((x): x is number => x !== null);
  if (v.length >= 3) {
    const best = Math.max(v[0], v[1]);
    velocityLoss = best > 0 ? Math.max(0, (best - v[v.length - 1]) / best) : null;
  }

  // Rules marked `persist` measure small landmarks (heels) where 2D tracking throws the odd wild frame:
  // a fault seen in a single rep out of three or more is treated as tracking noise, not as technique.
  if (reps.length >= 3) {
    for (const def of ex.rules.filter((d) => d.persist)) {
      const hits = reps.filter((r) => r.rules.some((x) => x.id === def.id && x.status !== 'good'));
      if (hits.length !== 1) continue;
      const r = hits[0];
      r.rules = r.rules.map((x) => (x.id === def.id ? { ...x, status: 'good' as Status, note: def.note('good', x.value) } : x));
      r.score = scoreOf(ex, r.rules);
    }
  }

  const findings: Finding[] = [];
  for (const def of ex.rules) {
    const rs = reps.map((r) => r.rules.find((x) => x.id === def.id)).filter((x): x is RuleResult => !!x);
    if (!rs.length) continue;
    const c = { good: 0, warn: 0, bad: 0 } as Record<Status, number>;
    rs.forEach((x) => c[x.status]++);
    const worst: Status = c.bad ? 'bad' : c.warn ? 'warn' : 'good';
    const sample = rs.filter((x) => x.status === worst)[0];
    const typ = median(rs.map((x) => x.value));
    findings.push({
      id: def.id, name: def.name, good: c.good, warn: c.warn, bad: c.bad, worst,
      note: sample.note, typical: def.shown(typ),
    });
  }
  findings.sort((x, y) => (y.bad * 2 + y.warn) - (x.bad * 2 + x.warn));

  const warnings: string[] = [];
  // empty frames before the athlete steps in or after they walk off are normal; count gaps inside the set
  const first = frames.findIndex((f) => f.pose);
  const last = frames.length - 1 - [...frames].reverse().findIndex((f) => f.pose);
  const inside = first >= 0 ? frames.slice(first, last + 1) : frames;
  const missing = inside.filter((f) => !f.pose).length / (inside.length || 1);
  if (missing > 0.2) warnings.push(ttf('Na {0}% klatek nie widać całej sylwetki. Odsuń telefon lub popraw oświetlenie.', Math.round(missing * 100)));
  if (!ex.views.includes(ctx.view)) {
    warnings.push(
      ctx.view === 'oblique'
        ? tt('Kamera stoi pod kątem do ćwiczącego. Kąty w stawach są wtedy zniekształcone: ustaw telefon dokładnie z boku lub z przodu.')
        : ttf('To ćwiczenie oceniamy najlepiej z ujęcia {0}.', ex.views[0] === 'side' ? 'bocznego' : 'przedniego'),
    );
  } else if (ctx.view === 'oblique') {
    warnings.push(tt('Ujęcie pod kątem: wartości kątów są przybliżone.'));
  }
  if (fps > 0 && fps < 10) warnings.push(ttf('Niska liczba klatek ({0}/s): tempo i prędkość są mniej dokładne.', Math.round(fps)));
  if (!reps.length) warnings.push(tt('Nie wykryto pełnych powtórzeń. Sprawdź, czy wybrane ćwiczenie zgadza się z nagraniem i czy widać całe ciało.'));
  if (partials) warnings.push(ttf('Pominięto {0} {1} (za mały zakres ruchu).', partials, partials === 1 ? tt('niepełne powtórzenie') : tt('niepełne powtórzenia')));

  const evaluated = new Set(findings.map((f) => f.name));
  const unsupported = [...new Set(ex.rules.filter((r) => !r.views.includes(ctx.view) && !r.info).map((r) => r.name))].filter(
    (n) => !evaluated.has(n),
  );

  const scores = reps.map((r) => r.score);
  return {
    version: 1,
    exercise: ex.id,
    view: ctx.view,
    side: ctx.side,
    facing: ctx.facing,
    fps,
    duration,
    width,
    height,
    frames,
    reps,
    partials,
    score: scores.length ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) : null,
    findings,
    cmPerPx,
    velocityLoss,
    profile,
    warnings: unreliable ? [] : warnings,
    unsupported: unreliable ? [] : unsupported,
    ...(unreliable ? { unreliable } : {}),
  };
}

