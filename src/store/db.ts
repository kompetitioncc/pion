// Sessions live only on this device (IndexedDB): the skeleton (19 landmarks per frame,
// ≤15 fps), one still per rep and, unless switched off, the original video so the report
// can draw its lines on the real recording later. Nothing here is uploaded, except one analysis a beta
// tester explicitly sends from its report (src/beta/contrib.ts).
import type { Analysis, FrameRec, Lm, Pose } from '../engine/types';
import { freshVelocity, setsOf } from '../engine/vbt';

export const KEEP = [0, 7, 8, 11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32];

export interface Session {
  id: string;
  createdAt: number;
  sample?: boolean;
  analysis: Analysis;
  thumbs: string[];
}

interface Stored {
  id: string;
  createdAt: number;
  sample?: boolean;
  analysis: Omit<Analysis, 'frames'>;
  thumbs: string[];
  t: Float32Array;
  p: Float32Array;
  s: Float32Array;
  lm: Float32Array;
  idx: Int32Array;
}

function pack(a: Analysis): Pick<Stored, 't' | 'p' | 's' | 'lm' | 'idx'> & { analysis: Omit<Analysis, 'frames'> } {
  // keep every frame a rep boundary points at; thin the rest to ~15 fps
  const step = Math.max(1, Math.round(a.fps / 15));
  const must = new Set(a.reps.flatMap((r) => [r.start, r.turn, r.end]));
  const keepIdx = a.frames.map((_, i) => i).filter((i) => i % step === 0 || must.has(i));
  const remap = new Map(keepIdx.map((i, k) => [i, k]));
  const n = keepIdx.length;
  const t = new Float32Array(n), p = new Float32Array(n), s = new Float32Array(n);
  const lm = new Float32Array(n * KEEP.length * 3);
  keepIdx.forEach((i, k) => {
    const f = a.frames[i];
    t[k] = f.t;
    p[k] = f.p ?? NaN;
    s[k] = f.s ?? NaN;
    KEEP.forEach((li, m) => {
      const q = f.pose?.[li];
      const o = (k * KEEP.length + m) * 3;
      lm[o] = q ? q.x : NaN;
      lm[o + 1] = q ? q.y : NaN;
      lm[o + 2] = q ? q.v : NaN;
    });
  });
  const { frames: _f, ...rest } = a;
  void _f;
  const reps = rest.reps.map((r) => ({
    ...r,
    start: remap.get(r.start) ?? 0,
    turn: remap.get(r.turn) ?? 0,
    end: remap.get(r.end) ?? 0,
  }));
  return { analysis: { ...rest, reps, fps: a.fps / step }, t, p, s, lm, idx: Int32Array.from(keepIdx) };
}

function unpack(st: Stored): Session {
  const n = st.t.length;
  const frames: FrameRec[] = [];
  for (let k = 0; k < n; k++) {
    let pose: Pose | null = null;
    if (!Number.isNaN(st.lm[k * KEEP.length * 3])) {
      pose = Array.from({ length: 33 }, (): Lm => ({ x: 0, y: 0, v: 0, z: 0 }));
      KEEP.forEach((li, m) => {
        const o = (k * KEEP.length + m) * 3;
        pose![li] = { x: st.lm[o], y: st.lm[o + 1], v: st.lm[o + 2], z: 0 };
      });
    }
    frames.push({
      t: st.t[k],
      pose,
      p: Number.isNaN(st.p[k]) ? null : st.p[k],
      s: Number.isNaN(st.s[k]) ? null : st.s[k],
    });
  }
  return { id: st.id, createdAt: st.createdAt, sample: st.sample, thumbs: st.thumbs, analysis: { ...st.analysis, frames } };
}

let dbp: Promise<IDBDatabase> | null = null;
function db(): Promise<IDBDatabase> {
  if (!dbp) {
    dbp = new Promise((res, rej) => {
      const r = indexedDB.open('pion', 2);
      r.onupgradeneeded = (e) => {
        if (e.oldVersion < 1) {
          const s = r.result.createObjectStore('sessions', { keyPath: 'id' });
          s.createIndex('createdAt', 'createdAt');
        }
        if (e.oldVersion < 2) r.result.createObjectStore('videos', { keyPath: 'id' });
      };
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
  }
  return dbp;
}

async function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>, store = 'sessions'): Promise<T> {
  const d = await db();
  return new Promise((res, rej) => {
    const r = fn(d.transaction(store, mode).objectStore(store));
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}

export const newId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

export async function saveSession(s: Session) {
  const packed = pack(s.analysis);
  const row: Stored = { id: s.id, createdAt: s.createdAt, sample: s.sample, thumbs: s.thumbs, ...packed };
  await tx('readwrite', (st) => st.put(row));
}

export async function getSession(id: string): Promise<Session | null> {
  const row = await tx<Stored | undefined>('readonly', (st) => st.get(id));
  return row ? unpack(row) : null;
}

export interface SessionMeta {
  id: string;
  createdAt: number;
  sample?: boolean;
  exercise: Analysis['exercise'];
  score: number | null;
  reps: number;
  view: Analysis['view'];
  thumb?: string;
  loadKg: number;
  velocityLoss: number | null;
  /** Best velocity of the first reps (m/s), for the load–velocity profile. */
  fresh: number | null;
  /** Reps in each set of the recording. */
  sets: number[];
  /** Seconds from the first rep's start to the last rep's end. */
  workS: number;
}

export async function listSessions(): Promise<SessionMeta[]> {
  const rows = await tx<Stored[]>('readonly', (st) => st.getAll());
  return rows
    .map((r) => ({
      id: r.id,
      createdAt: r.createdAt,
      sample: r.sample,
      exercise: r.analysis.exercise,
      score: r.analysis.score,
      reps: r.analysis.reps.length,
      view: r.analysis.view,
      thumb: r.thumbs[0],
      loadKg: r.analysis.profile.loadKg,
      velocityLoss: r.analysis.velocityLoss,
      fresh: freshVelocity(r.analysis.reps),
      sets: setsOf(r.analysis.reps).map((x) => x.length),
      workS: r.analysis.reps.length ? r.analysis.reps[r.analysis.reps.length - 1].tEnd - r.analysis.reps[0].tStart : 0,
    }))
    .sort((a, b) => b.createdAt - a.createdAt);
}

export async function deleteSession(id: string) {
  await tx('readwrite', (st) => st.delete(id));
  await tx('readwrite', (st) => st.delete(id), 'videos');
}
export async function clearSessions() {
  await tx('readwrite', (st) => st.clear());
  await tx('readwrite', (st) => st.clear(), 'videos');
}

interface StoredVideo {
  id: string;
  createdAt: number;
  blob: Blob;
}

/** Videos kept on the device; the oldest go first past this many. */
export const KEEP_VIDEOS = 30;

export async function saveVideo(id: string, blob: Blob) {
  try {
    await navigator.storage?.persist?.();
  } catch {
    /* best effort */
  }
  await tx('readwrite', (st) => st.put({ id, createdAt: Date.now(), blob } satisfies StoredVideo), 'videos');
  const keys = await tx<IDBValidKey[]>('readonly', (st) => st.getAllKeys(), 'videos');
  if (keys.length > KEEP_VIDEOS) {
    const all = await tx<StoredVideo[]>('readonly', (st) => st.getAll(), 'videos');
    all.sort((a, b) => a.createdAt - b.createdAt);
    for (const old of all.slice(0, all.length - KEEP_VIDEOS)) await tx('readwrite', (st) => st.delete(old.id), 'videos');
  }
}

export async function getVideo(id: string): Promise<Blob | null> {
  const row = await tx<StoredVideo | undefined>('readonly', (st) => st.get(id), 'videos');
  return row?.blob ?? null;
}

export async function hasVideos(): Promise<string[]> {
  return (await tx<IDBValidKey[]>('readonly', (st) => st.getAllKeys(), 'videos')).map(String);
}
