// Export the set as an MP4 with the lines burned in, for sharing with a coach or on social media.
// Frames come from the same WebCodecs reader as the analysis; they are encoded with VideoEncoder
// (H.264) and muxed into MP4 on the device. Nothing is uploaded.
import { ArrayBufferTarget, Muxer } from 'mp4-muxer';
import { EXERCISES } from '../engine/exercises';
import type { Analysis } from '../engine/types';
import { openVideo } from '../pose/processVideo';
import { readFrames } from '../pose/frames';
import { drawOverlayAt } from '../ui/overlay';
import { tt, ttf, DS } from '../i18n';

export const canExportVideo = () => typeof VideoEncoder !== 'undefined' && typeof VideoDecoder !== 'undefined';

const FPS = 30;

async function pickConfig(width: number, height: number): Promise<VideoEncoderConfig | null> {
  const bitrate = Math.round(Math.min(8e6, Math.max(2e6, width * height * 4.5)));
  for (const codec of ['avc1.640028', 'avc1.4d0028', 'avc1.42001f']) {
    const c: VideoEncoderConfig = { codec, width, height, bitrate, framerate: FPS, avc: { format: 'avc' } };
    try {
      if ((await VideoEncoder.isConfigSupported(c)).supported) return c;
    } catch {
      /* try the next profile */
    }
  }
  return null;
}

function hud(g: CanvasRenderingContext2D, an: Analysis, t: number) {
  const { width: W, height: H } = g.canvas;
  const u = Math.min(W, H) / 100;
  const done = an.reps.filter((r) => r.tEnd <= t);
  const last = done[done.length - 1];
  const fs = Math.round(u * 5.2);
  g.save();
  g.font = `600 ${fs}px "Barlow Condensed", "Arial Narrow", sans-serif`;
  g.textBaseline = 'middle';
  const lines = [`${EXERCISES[an.exercise].name}  ·  ${ttf('{0} powt.', done.length)}`];
  if (last) lines.push(`${ttf('Powt. {0}', last.n)}: ${last.score}/100${last.mcv !== null ? `  ·  ${last.mcv.toFixed(2).replace('.', DS)} m/s` : ''}`);
  let y = u * 4;
  for (const text of lines) {
    const w = g.measureText(text).width + fs;
    g.fillStyle = 'rgba(0,0,0,.6)';
    g.beginPath();
    g.roundRect(u * 3, y, w, fs * 1.5, fs * 0.3);
    g.fill();
    g.fillStyle = '#fff';
    g.fillText(text, u * 3 + fs / 2, y + fs * 0.78);
    y += fs * 1.8;
  }
  // small mark, bottom right
  const mf = Math.round(u * 4);
  g.font = `600 ${mf}px "Barlow Condensed", "Arial Narrow", sans-serif`;
  g.textAlign = 'right';
  g.fillStyle = 'rgba(255,255,255,.85)';
  g.fillText('Pion', W - u * 3, H - u * 4);
  g.restore();
}

export async function exportVideo(
  blob: Blob,
  an: Analysis,
  o: { ghost: boolean; labels: boolean },
  onProgress: (share: number) => void,
  signal: AbortSignal,
): Promise<Blob> {
  if (!canExportVideo()) throw new Error(tt('Ta przeglądarka nie potrafi zapisać wideo. Użyj aktualnego Safari, Chrome albo aplikacji Pion.'));
  const url = URL.createObjectURL(blob);
  try {
    const v = await openVideo(url);
    // keep the original size, up to 1080 px on the short side; H.264 wants even dimensions
    const k = Math.min(1, 1080 / Math.min(v.videoWidth, v.videoHeight));
    const width = Math.round((v.videoWidth * k) / 2) * 2;
    const height = Math.round((v.videoHeight * k) / 2) * 2;
    const config = await pickConfig(width, height);
    if (!config) throw new Error(tt('To urządzenie nie ma kodera H.264 dostępnego dla przeglądarki.'));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const g = canvas.getContext('2d')!;
    const scale = width / an.width;
    const target = new ArrayBufferTarget();
    const muxer = new Muxer({ target, video: { codec: 'avc', width, height }, fastStart: 'in-memory', firstTimestampBehavior: 'offset' });
    let failure: unknown = null;
    const enc = new VideoEncoder({
      output: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
      error: (e) => (failure = e),
    });
    enc.configure(config);
    // the analysed part only: a trimmed clip exports without the walk-in and walk-out
    const from = an.frames.length ? an.frames[0].t : 0;
    const to = an.frames.length ? an.frames[an.frames.length - 1].t : v.duration || 1;
    const dur = Math.max(0.1, to - from);
    let n = 0;
    await readFrames(
      {
        blob,
        video: v,
        fps: FPS,
        canvas,
        signal,
        from,
        to,
        onFrame: async (t) => {
          if (failure) throw failure;
          drawOverlayAt(g, an, t, { ...o, scale });
          hud(g, an, t);
          const frame = new VideoFrame(canvas, { timestamp: Math.round(t * 1e6), duration: Math.round(1e6 / FPS) });
          enc.encode(frame, { keyFrame: n % (FPS * 2) === 0 });
          frame.close();
          n++;
          onProgress(Math.min(1, (t - from) / dur));
          while (enc.encodeQueueSize > 4) await new Promise((r) => enc.addEventListener('dequeue', r, { once: true }));
        },
      },
      'webcodecs',
    );
    await enc.flush();
    enc.close();
    if (failure) throw failure;
    muxer.finalize();
    v.removeAttribute('src');
    v.load();
    return new Blob([target.buffer], { type: 'video/mp4' });
  } finally {
    URL.revokeObjectURL(url);
  }
}
