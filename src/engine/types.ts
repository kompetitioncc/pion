// Shared types of the analysis engine. Everything here is plain data so a session
// can be stored in IndexedDB and re-rendered without the video.

export interface Pt { x: number; y: number }
/** A landmark in image pixels, with MediaPipe visibility (0..1) and relative depth z. */
export interface Lm extends Pt { v: number; z: number }
/** 33 BlazePose landmarks in pixel space. */
export type Pose = Lm[];

export type View = 'side' | 'front' | 'oblique';
export type Side = 0 | 1; // 0 = left landmark set, 1 = right
export type Status = 'good' | 'warn' | 'bad';
export type Half = 'ecc' | 'con';
export type ExerciseId =
  | 'squat' | 'frontsquat' | 'deadlift' | 'rdl' | 'hipthrust' | 'lunge' | 'bulgarian'
  | 'bench' | 'pushup' | 'ohp' | 'row' | 'pullup';

export type Seg =
  | 'trunk' | 'thigh' | 'shin' | 'foot' | 'upperarm' | 'forearm' | 'head';

export interface Ctx {
  view: View;
  side: Side;
  /** +1 when the athlete faces image right, -1 when facing left. */
  facing: 1 | -1;
  /** Running maximum of hip→ankle length in px (≈ 0.47 × body height). */
  legLen: number;
}

export interface Profile {
  heightCm: number;
  massKg: number;
  loadKg: number;
}

export interface RuleResult {
  id: string;
  name: string;
  status: Status;
  value: number;
  shown: string;
  note: string;
}

export interface Rep {
  n: number;
  /** Frame indices into the session's frame list. */
  start: number;
  turn: number;
  end: number;
  /** Seconds. */
  tStart: number;
  tTurn: number;
  tEnd: number;
  ecc: number;
  /** Time held at the turning point, s. */
  pause: number;
  con: number;
  /** Fraction of the target range of motion that was reached (1 = target). */
  reach: number;
  partial: boolean;
  score: number;
  rules: RuleResult[];
  /** Vertical range of the load point, cm (null without a scale). */
  romCm: number | null;
  mcv: number | null;
  peakV: number | null;
  powerW: number | null;
}

export interface FrameRec {
  t: number;
  /** Smoothed pose, or null when nobody was found. */
  pose: Pose | null;
  /** Primary signal (degrees or ratio, see exercise.signalUnit). */
  s: number | null;
  /** Progress 0 (start position) → 1 (turning point). */
  p: number | null;
}

export interface Finding {
  id: string;
  name: string;
  good: number;
  warn: number;
  bad: number;
  worst: Status;
  note: string;
  typical: string;
}

export interface Analysis {
  version: 1;
  exercise: ExerciseId;
  view: View;
  side: Side;
  facing: 1 | -1;
  fps: number;
  duration: number;
  width: number;
  height: number;
  frames: FrameRec[];
  reps: Rep[];
  partials: number;
  score: number | null;
  findings: Finding[];
  cmPerPx: number | null;
  velocityLoss: number | null;
  profile: Profile;
  warnings: string[];
  unsupported: string[];
  /** Set when the model could not follow the body well enough to judge the set: what to change. */
  unreliable?: string;
}
