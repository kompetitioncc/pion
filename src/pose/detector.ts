// MediaPipe Pose Landmarker running fully on the device. Model and wasm ship
// with the app (public/models, public/wasm), so no video frame ever leaves it.
import type { PoseLandmarker } from '@mediapipe/tasks-vision';
import type { Pose } from '../engine/types';
import { tt, ttf } from '../i18n';

export type ModelKind = 'lite' | 'full';
export interface Detector {
  detect(src: HTMLVideoElement | HTMLCanvasElement, tMs: number, w: number, h: number): Pose | null;
  close(): void;
  delegate: 'GPU' | 'CPU';
}
/** Single photos: no tracking from one image to the next. */
export interface ImageDetector {
  detect(src: HTMLCanvasElement): Pose | null;
}

const cache = new Map<string, Promise<Detector | ImageDetector>>();

async function fetchWithProgress(url: string, onBytes?: (got: number, total: number) => void): Promise<Uint8Array> {
  const res = await fetch(url);
  if (!res.ok || !res.body) throw new Error(ttf('Nie udało się pobrać modelu ({0}).', res.status));
  const total = Number(res.headers.get('content-length')) || 0;
  const reader = res.body.getReader();
  const parts: Uint8Array[] = [];
  let got = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value);
    got += value.length;
    onBytes?.(got, total);
  }
  const out = new Uint8Array(got);
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}

function fromBase64(text: Uint8Array): Uint8Array {
  const bin = atob(new TextDecoder().decode(text).trim());
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function hasWebGL(): boolean {
  try {
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl2') || c.getContext('webgl'));
  } catch {
    return false;
  }
}

export function loadDetector(kind: ModelKind, onBytes?: (got: number, total: number) => void): Promise<Detector> {
  return load(kind, 'VIDEO', onBytes) as Promise<Detector>;
}

export function loadImageDetector(onBytes?: (got: number, total: number) => void): Promise<ImageDetector> {
  return load('full', 'IMAGE', onBytes) as Promise<ImageDetector>;
}

function load(kind: ModelKind, mode: 'VIDEO' | 'IMAGE', onBytes?: (got: number, total: number) => void): Promise<Detector | ImageDetector> {
  const key = `${kind}|${mode}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const job = (async (): Promise<Detector | ImageDetector> => {
    // MediaPipe hands every frame to the model through a WebGL texture, even on the CPU delegate.
    // Lockdown Mode on iOS and some hardened browsers switch WebGL off: say so before a 12 MB download.
    if (!hasWebGL())
      throw new Error(
        tt('Ta przeglądarka ma wyłączone WebGL, a bez niego model ruchu nie zadziała. Na iPhonie wyłącz tryb blokady dla tej strony albo otwórz Pion w innej przeglądarce.'),
      );
    const vision = await import('@mediapipe/tasks-vision');
    const base = new URL('./', document.baseURI).href;
    // hosts that cannot serve binary .task files get the model as base64 text (VITE_MODEL_B64=1)
    const b64 = import.meta.env.VITE_MODEL_B64 === '1';
    const [fileset, model] = await Promise.all([
      vision.FilesetResolver.forVisionTasks(base + 'wasm'),
      b64
        ? fetchWithProgress(`${base}models/pose_landmarker_${kind}.b64.txt`, onBytes).then(fromBase64)
        : fetchWithProgress(`${base}models/pose_landmarker_${kind}.task`, onBytes),
    ]);
    const make = (delegate: 'GPU' | 'CPU') =>
      vision.PoseLandmarker.createFromOptions(fileset, {
        baseOptions: { modelAssetBuffer: model, delegate },
        runningMode: mode,
        numPoses: 1,
        minPoseDetectionConfidence: 0.5,
        minPosePresenceConfidence: 0.5,
        minTrackingConfidence: 0.5,
      });
    let lm: PoseLandmarker;
    let delegate: 'GPU' | 'CPU' = 'GPU';
    try {
      lm = await make('GPU');
    } catch {
      delegate = 'CPU';
      lm = await make('CPU');
    }
    if (mode === 'IMAGE')
      return {
        detect(src) {
          const p = lm.detect(src).landmarks?.[0];
          return p ? p.map((q) => ({ x: q.x * src.width, y: q.y * src.height, v: q.visibility ?? 1, z: q.z })) : null;
        },
      } satisfies ImageDetector;
    let last = -1;
    return {
      delegate,
      detect(src, tMs, w, h) {
        // VIDEO mode needs strictly increasing timestamps
        const t = Math.max(Math.round(tMs), last + 1);
        last = t;
        const r = lm.detectForVideo(src, t);
        const p = r.landmarks?.[0];
        if (!p) return null;
        return p.map((q) => ({ x: q.x * w, y: q.y * h, v: q.visibility ?? 1, z: q.z }));
      },
      close() {
        lm.close();
        cache.delete(key);
      },
    } satisfies Detector;
  })();
  cache.set(key, job);
  job.catch(() => cache.delete(key));
  return job;
}
