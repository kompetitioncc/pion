// Offline analysis of a recorded set: read the frames in order (see frames.ts), detect the
// pose on each, then run the analyzer again with a view fixed from the whole clip.
// While reading, a provisional analyzer counts reps so the preview can draw coloured lines
// and the count on the real video.
import { Analyzer, estimateCtx, type LiveState } from '../engine/analyzer';
import { EXERCISES } from '../engine/exercises';
import type { Analysis, ExerciseId, Pose, Profile } from '../engine/types';
import { drawOverlay } from '../ui/overlay';
import { loadDetector } from './detector';
import { readFrames, seek, type SourceKind } from './frames';
import { tt } from '../i18n';

export interface Progress {
  stage: 'model' | 'frames' | 'thumbs';
  done: number;
  total: number;
  live?: LiveState | null;
  t?: number;
  vw?: number; // width of the original video, the live state's coordinate space
}

function once(el: HTMLVideoElement, ev: string, ms: number) {
  return new Promise<void>((res, rej) => {
    const t = setTimeout(() => rej(new Error(tt('Nie udało się otworzyć nagrania.'))), ms);
    el.addEventListener(
      ev,
      () => {
        clearTimeout(t);
        res();
      },
      { once: true },
    );
  });
}

export async function openVideo(url: string): Promise<HTMLVideoElement> {
  const v = document.createElement('video');
  v.muted = true;
  v.playsInline = true;
  v.preload = 'auto';
  v.crossOrigin = 'anonymous';
  v.src = url;
  if (v.readyState < 1) await once(v, 'loadedmetadata', 15000);
  // iOS only decodes frames after playback has started once
  try {
    await v.play();
    v.pause();
  } catch {
    /* autoplay refused: seeking still works on desktop */
  }
  return v;
}

/** Mean grey-level change (0–255) under which a frame counts as "nothing moved". */
const MOTION = 2.2;
/** At most this many frames in a row are skipped, so even a slow movement is sampled several times a second. */
const MAX_SKIP = 3;

/** Skipped frames get landmarks interpolated between the detections on either side. */
export function fillSkipped(raw: { t: number; pose: Pose | null; skipped?: boolean }[]) {
  for (let i = 0; i < raw.length; i++) {
    if (!raw[i].skipped) continue;
    let a = i - 1;
    while (a >= 0 && raw[a].skipped) a--;
    let b = i;
    while (b < raw.length && raw[b].skipped) b++;
    const A = a >= 0 ? raw[a].pose : null;
    const B = b < raw.length ? raw[b].pose : null;
    for (let k = i; k < b; k++) {
      const P = A ?? B;
      if (!P) continue;
      const u = A && B ? (raw[k].t - raw[a].t) / (raw[b].t - raw[a].t) : 0;
      raw[k].pose =
        A && B
          ? A.map((l, n) => ({ x: l.x + (B[n].x - l.x) * u, y: l.y + (B[n].y - l.y) * u, v: Math.min(l.v, B[n].v), z: l.z }))
          : P;
      raw[k].skipped = false;
    }
    i = b - 1;
  }
}

/**
 * Samples per second. 15 is enough: measured on four real clips against 30 fps, the same reps and
 * verdicts and mean velocity within 4% (velocity is interpolated between frames, see concentric()),
 * for 25–40% less analysis time. Only very long clips go lower.
 */
export function fpsFor(duration: number) {
  return duration > 120 ? 12 : 15;
}

export async function processVideo(
  blob: Blob,
  url: string,
  exercise: ExerciseId,
  profile: Profile,
  onProgress: (p: Progress, frame: HTMLCanvasElement) => void,
  signal: AbortSignal,
  range?: { from: number; to: number },
): Promise<{ analysis: Analysis; thumbs: string[]; source: SourceKind }> {
  const v = await openVideo(url);
  const small = document.createElement('canvas');
  // developer knobs for benchmarking: ?frames=webcodecs|playback|seek&skip=0&model=lite|full&fps=N
  const q = new URLSearchParams(location.search);
  const det = await loadDetector(q.get('model') === 'lite' ? 'lite' : 'full', (got, total) => onProgress({ stage: 'model', done: got, total }, small));
  const dur = v.duration;
  if (!Number.isFinite(dur) || dur <= 0) throw new Error(tt('Nie udało się odczytać długości nagrania.'));
  const from = Math.max(0, Math.min(range?.from ?? 0, dur)), to = Math.min(dur, Math.max(from, range?.to ?? dur));
  const len = to - from;
  if (len > 180) throw new Error(range ? tt('Wybrany fragment jest dłuższy niż 3 minuty. Zostaw w nim jedną serię.') : tt('Nagranie jest dłuższe niż 3 minuty. Przytnij je do jednej serii.'));
  if (len < 1) throw new Error(tt('Wybrany fragment jest krótszy niż sekunda.'));
  const fps = Number(q.get('fps')) || fpsFor(len);
  const total = Math.max(1, Math.floor(len * fps));
  const w = v.videoWidth, h = v.videoHeight;
  // the model works at 256 px internally: a 640 px frame is plenty and cheap to upload
  const k = Math.min(1, 640 / Math.max(w, h));
  small.width = Math.round(w * k);
  small.height = Math.round(h * k);

  const ex = EXERCISES[exercise];
  const raw: { t: number; pose: Pose | null; skipped?: boolean }[] = [];
  let live: Analyzer | null = null;
  let detectMs = 0;
  let skippedN = 0;
  const only = q.get('frames') as SourceKind | null;
  const skipOn = q.get('skip') !== '0';
  // motion gate: a tiny grey copy of each frame; while it barely differs from the last frame the model saw
  // (the rest between reps), skip up to MAX_SKIP frames and fill them in afterwards
  const probe = document.createElement('canvas');
  probe.width = 24;
  probe.height = Math.max(8, Math.round((24 * small.height) / small.width));
  const pg = probe.getContext('2d', { willReadFrequently: true })!;
  let seen: Uint8ClampedArray | null = null;
  let run = 0;
  let lastPose: Pose | null = null;
  const moved = (): number => {
    pg.drawImage(small, 0, 0, probe.width, probe.height);
    const d = pg.getImageData(0, 0, probe.width, probe.height).data;
    if (!seen) return Infinity;
    let sum = 0;
    for (let i = 0; i < d.length; i += 4) sum += Math.abs(d[i] + d[i + 1] + d[i + 2] - seen[i] - seen[i + 1] - seen[i + 2]);
    return sum / (3 * (d.length / 4));
  };
  const a0 = performance.now();
  const source = await readFrames(
    {
      blob,
      video: v,
      fps,
      canvas: small,
      signal,
      ...(range ? { from, to } : {}),
      onFrame: (t) => {
        const m = skipOn ? moved() : Infinity;
        let pose: Pose | null;
        if (m < MOTION && run < MAX_SKIP && lastPose) {
          run++;
          skippedN++;
          pose = lastPose;
          raw.push({ t, pose: null, skipped: true });
        } else {
          const d0 = performance.now();
          pose = det.detect(small, t * 1000, w, h);
          detectMs += performance.now() - d0;
          raw.push({ t, pose });
          run = 0;
          lastPose = pose;
          if (skipOn) seen = pg.getImageData(0, 0, probe.width, probe.height).data.slice();
        }
        // provisional count for the preview, from the first second of poses
        let state: LiveState | null = null;
        if (!live) {
          const seen = raw.map((r) => r.pose).filter((p): p is Pose => !!p);
          if (seen.length >= 20) {
            live = new Analyzer(exercise, { ...estimateCtx(seen, ex), profile });
            for (const r of raw) state = live.push(r.t, r.pose ?? lastPose, w, h);
          }
        } else state = live.push(t, pose, w, h);
        onProgress({ stage: 'frames', done: Math.min(raw.length, total), total, live: state, t, vw: w }, small);
      },
    },
    only ?? undefined,
  );
  console.info(
    `frames ${raw.length} via ${source}, skipped ${skippedN}, total ${Math.round(performance.now() - a0)} ms, detect ${Math.round(detectMs)} ms, ${det.delegate}`,
  );
  fillSkipped(raw);

  const ctx = estimateCtx(raw.map((r) => r.pose).filter((p): p is Pose => !!p), ex);
  if (q.has('debug')) (window as unknown as { __pion: unknown }).__pion = { raw, ctx, w, h };
  const an = new Analyzer(exercise, { ...ctx, profile });
  for (const r of raw) an.push(r.t, r.pose, w, h);
  let analysis = an.finish();
  // second pass with the body scale taken from the set itself (the first pass also saw the walk-in);
  // it only re-reads the poses already found, so it costs milliseconds
  const leg = an.setLeg;
  if (leg > 0 && Math.abs(leg / (an.context.legLen || leg) - 1) > 0.02) {
    const an2 = new Analyzer(exercise, { ...ctx, profile, legLen: leg });
    for (const r of raw) an2.push(r.t, r.pose, w, h);
    const second = an2.finish();
    if (second.reps.length) analysis = second;
  }

  // one still per rep, at its turning point, with the skeleton drawn on it
  const thumbs: string[] = [];
  const c = document.createElement('canvas');
  const scale = Math.min(1, 480 / Math.max(w, h));
  c.width = Math.round(w * scale);
  c.height = Math.round(h * scale);
  const g = c.getContext('2d')!;
  const reps = analysis.reps.slice(0, 20);
  for (let i = 0; i < reps.length; i++) {
    const rep = reps[i];
    await seek(v, rep.tTurn);
    g.drawImage(v, 0, 0, c.width, c.height);
    drawOverlay(g, analysis, rep.turn, { scale, ghost: true, labels: true });
    thumbs.push(c.toDataURL('image/jpeg', 0.72));
    onProgress({ stage: 'thumbs', done: i + 1, total: reps.length }, small);
  }
  v.removeAttribute('src');
  v.load();
  return { analysis, thumbs, source };
}
