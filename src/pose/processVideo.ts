// Offline analysis of a recorded set: step through the video frame by frame,
// detect the pose on each, then run the analyzer with a view fixed from the whole clip.
import { Analyzer, estimateCtx } from '../engine/analyzer';
import { EXERCISES } from '../engine/exercises';
import type { Analysis, ExerciseId, Pose, Profile } from '../engine/types';
import { drawOverlay } from '../ui/overlay';
import { loadDetector } from './detector';

export interface Progress {
  stage: 'model' | 'frames' | 'thumbs';
  done: number;
  total: number;
  pose?: Pose | null;
}

function once(el: HTMLVideoElement, ev: string, ms = 4000) {
  return new Promise<void>((res, rej) => {
    const t = setTimeout(() => {
      el.removeEventListener(ev, ok);
      rej(new Error('Przekroczony czas oczekiwania na klatkę wideo.'));
    }, ms);
    const ok = () => {
      clearTimeout(t);
      res();
    };
    el.addEventListener(ev, ok, { once: true });
  });
}

async function seek(v: HTMLVideoElement, t: number) {
  if (Math.abs(v.currentTime - t) < 1e-4) return;
  const p = once(v, 'seeked');
  v.currentTime = t;
  await p;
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

export async function processVideo(
  url: string,
  exercise: ExerciseId,
  profile: Profile,
  onProgress: (p: Progress, v: HTMLVideoElement) => void,
  signal: AbortSignal,
): Promise<{ analysis: Analysis; thumbs: string[] }> {
  const v = await openVideo(url);
  const det = await loadDetector('full', (got, total) => onProgress({ stage: 'model', done: got, total }, v));
  const dur = v.duration;
  if (!Number.isFinite(dur) || dur <= 0) throw new Error('Nie udało się odczytać długości nagrania.');
  if (dur > 180) throw new Error('Nagranie jest dłuższe niż 3 minuty. Przytnij je do jednej serii.');
  const fps = dur > 90 ? 15 : 30;
  const n = Math.max(1, Math.floor(dur * fps));
  const w = v.videoWidth, h = v.videoHeight;
  // the model works at 256 px internally: feeding it a small frame saves the upload of a 4K one
  const k = Math.min(1, 640 / Math.max(w, h));
  const small = document.createElement('canvas');
  small.width = Math.round(w * k);
  small.height = Math.round(h * k);
  const sg = small.getContext('2d', { willReadFrequently: false })!;
  const raw: { t: number; pose: Pose | null }[] = [];
  const timing = { seek: 0, detect: 0 };
  for (let i = 0; i < n; i++) {
    if (signal.aborted) throw new DOMException('Przerwano', 'AbortError');
    const t = i / fps;
    const a0 = performance.now();
    await seek(v, t);
    const a1 = performance.now();
    sg.drawImage(v, 0, 0, small.width, small.height);
    const pose = det.detect(small, t * 1000, w, h);
    timing.seek += a1 - a0;
    timing.detect += performance.now() - a1;
    raw.push({ t, pose });
    onProgress({ stage: 'frames', done: i + 1, total: n, pose }, v);
  }
  console.info(`frames ${n}, seek ${Math.round(timing.seek)} ms, detect ${Math.round(timing.detect)} ms, ${det.delegate}`);
  const ex = EXERCISES[exercise];
  const ctx = estimateCtx(raw.map((r) => r.pose).filter((p): p is Pose => !!p), ex);
  const an = new Analyzer(exercise, { ...ctx, profile });
  for (const r of raw) an.push(r.t, r.pose, w, h);
  const analysis = an.finish();

  // one still per rep, at its turning point, with the skeleton drawn on it
  const thumbs: string[] = [];
  const c = document.createElement('canvas');
  const scale = Math.min(1, 480 / Math.max(w, h));
  c.width = Math.round(w * scale);
  c.height = Math.round(h * scale);
  const g = c.getContext('2d')!;
  const reps = analysis.reps.slice(0, 20);
  for (let k = 0; k < reps.length; k++) {
    const rep = reps[k];
    await seek(v, rep.tTurn);
    g.drawImage(v, 0, 0, c.width, c.height);
    drawOverlay(g, analysis, rep.turn, { scale, ghost: true, labels: true });
    thumbs.push(c.toDataURL('image/jpeg', 0.72));
    onProgress({ stage: 'thumbs', done: k + 1, total: reps.length }, v);
  }
  v.removeAttribute('src');
  v.load();
  return { analysis, thumbs };
}
