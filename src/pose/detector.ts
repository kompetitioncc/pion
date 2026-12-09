// MediaPipe Pose Landmarker running fully on the device. Model and wasm ship
// with the app (public/models, public/wasm), so no video frame ever leaves it.
import type { PoseLandmarker } from '@mediapipe/tasks-vision';
import type { Pose } from '../engine/types';

export type ModelKind = 'lite' | 'full';
export interface Detector {
  detect(src: HTMLVideoElement | HTMLCanvasElement, tMs: number, w: number, h: number): Pose | null;
  close(): void;
  delegate: 'GPU' | 'CPU';
}

const cache = new Map<ModelKind, Promise<Detector>>();

async function fetchWithProgress(url: string, onBytes?: (got: number, total: number) => void): Promise<Uint8Array> {
  const res = await fetch(url);
  if (!res.ok || !res.body) throw new Error(`Nie udało się pobrać modelu (${res.status}).`);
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

export function loadDetector(kind: ModelKind, onBytes?: (got: number, total: number) => void): Promise<Detector> {
  const hit = cache.get(kind);
  if (hit) return hit;
  const job = (async () => {
    const vision = await import('@mediapipe/tasks-vision');
    const base = new URL('./', document.baseURI).href;
    const [fileset, model] = await Promise.all([
      vision.FilesetResolver.forVisionTasks(base + 'wasm'),
      fetchWithProgress(`${base}models/pose_landmarker_${kind}.task`, onBytes),
    ]);
    const make = (delegate: 'GPU' | 'CPU') =>
      vision.PoseLandmarker.createFromOptions(fileset, {
        baseOptions: { modelAssetBuffer: model, delegate },
        runningMode: 'VIDEO',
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
        cache.delete(kind);
      },
    } satisfies Detector;
  })();
  cache.set(kind, job);
  job.catch(() => cache.delete(kind));
  return job;
}
