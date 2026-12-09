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
import { STORY_H, STORY_W, drawEndCard, drawStoryFrame, velocitySeries } from './story';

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

export interface ExportOpts {
  ghost: boolean;
  labels: boolean;
  /** 'story': 1080×1920 for Instagram reels and stories, with the numbers, a chart and a closing card. */
  format?: 'original' | 'story';
  /** Story only: bar speed and power in the panel and on the closing card. */
  metrics?: boolean;
  /** Story only: the line under the exercise name (load, reps, date). */
  sub?: string;
  /** Story only: estimated 1RM and reps in reserve for the closing card. */
  e1rm?: number | null;
  rir?: string | null;
  record?: string | null;
}

const END_CARD = 2.5;

export async function exportVideo(
  blob: Blob,
  an: Analysis,
  o: ExportOpts,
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
    const story = o.format === 'story';
    const outW = story ? STORY_W : width;
    const outH = story ? STORY_H : height;
    const config = await pickConfig(outW, outH);
    if (!config) throw new Error(tt('To urządzenie nie ma kodera H.264 dostępnego dla przeglądarki.'));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const g = canvas.getContext('2d')!;
    const scale = width / an.width;
    // the story is drawn on its own canvas around the clip frame
    const out = story ? document.createElement('canvas') : canvas;
    out.width = outW;
    out.height = outH;
    const og = out.getContext('2d')!;
    const series = story && o.metrics ? velocitySeries(an) : [];
    const so = { metrics: !!o.metrics };
    const info = { sub: o.sub ?? '', e1rm: o.e1rm, rir: o.rir, record: o.record };
    if (story && document.fonts) {
      // canvas text falls back silently when a font is not loaded yet
      await Promise.all(['600 40px "Barlow Condensed"', '400 30px "Barlow"'].map((f) => document.fonts.load(f).catch(() => null)));
    }
    const target = new ArrayBufferTarget();
    const muxer = new Muxer({ target, video: { codec: 'avc', width: outW, height: outH }, fastStart: 'in-memory', firstTimestampBehavior: 'offset' });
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
    const push = async (t: number) => {
      if (failure) throw failure;
      const frame = new VideoFrame(out, { timestamp: Math.round(t * 1e6), duration: Math.round(1e6 / FPS) });
      enc.encode(frame, { keyFrame: n % (FPS * 2) === 0 });
      frame.close();
      n++;
      while (enc.encodeQueueSize > 4) await new Promise((r) => enc.addEventListener('dequeue', r, { once: true }));
    };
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
          drawOverlayAt(g, an, t, { ghost: o.ghost, labels: o.labels, scale });
          if (story) drawStoryFrame(og, canvas, an, t, series, so, info);
          else hud(g, an, t);
          await push(t);
          onProgress(Math.min(1, (t - from) / (dur + (story ? END_CARD : 0))));
        },
      },
      'webcodecs',
    );
    if (story) {
      // a closing card over the last frame, a couple of seconds long
      const frames = Math.round(END_CARD * FPS);
      for (let i = 0; i < frames; i++) {
        if (signal.aborted) throw new DOMException('aborted', 'AbortError');
        drawEndCard(og, canvas, an, so, info, i / frames);
        const t = to + (i + 1) / FPS;
        await push(t);
        onProgress(Math.min(1, (dur + (i + 1) / FPS) / (dur + END_CARD)));
      }
    }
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
