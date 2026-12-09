// Frame sources for offline analysis, fastest first.
//
// 1. WebCodecs: demux the MP4/MOV with mp4box and decode every frame in order on the
//    hardware decoder. No seeking at all, so the pose model is the only real cost.
// 2. Playback: play the clip muted and take frames with requestVideoFrameCallback,
//    slowing playback down when the model cannot keep up.
// 3. Seeking: set currentTime for every sample. Slow, but works everywhere.
//
// Each source draws the frame (upright, scaled) into the caller's canvas and calls onFrame.
import { createFile, DataStream, MP4BoxBuffer, type Movie, type Sample } from 'mp4box';
import { tt } from '../i18n';

export type SourceKind = 'webcodecs' | 'playback' | 'seek';

export interface FrameJob {
  blob: Blob;
  video: HTMLVideoElement; // already opened (metadata loaded), used by the fallbacks and for size
  fps: number; // samples per second wanted
  canvas: HTMLCanvasElement; // frames are drawn here, upright, at canvas size
  onFrame: (t: number) => void | Promise<void>; // called right after a frame is drawn; awaited where the source can wait
  signal: AbortSignal;
  /** Only this part of the clip, in player seconds (the user trimmed the walk-in and walk-out). */
  from?: number;
  to?: number;
}

const abortErr = () => new DOMException(tt('Przerwano'), 'AbortError');

function once(el: HTMLVideoElement, ev: string, ms = 4000) {
  return new Promise<void>((res, rej) => {
    const t = setTimeout(() => {
      el.removeEventListener(ev, ok);
      rej(new Error(tt('Przekroczony czas oczekiwania na klatkę wideo.')));
    }, ms);
    const ok = () => {
      clearTimeout(t);
      res();
    };
    el.addEventListener(ev, ok, { once: true });
  });
}

export async function seek(v: HTMLVideoElement, t: number) {
  if (Math.abs(v.currentTime - t) < 1e-4) return;
  const p = once(v, 'seeked');
  v.currentTime = t;
  await p;
}

/** Rotation stored in the track header (phones film sideways and set this): 0, 90, 180 or 270. */
function rotationOf(matrix: ArrayLike<number> | undefined): number {
  if (!matrix || matrix.length < 2) return 0;
  const deg = Math.round((Math.atan2(matrix[1], matrix[0]) * 180) / Math.PI);
  return ((deg % 360) + 360) % 360;
}

function drawRotated(g: CanvasRenderingContext2D, src: CanvasImageSource, sw: number, sh: number, rot: number) {
  const { width: W, height: H } = g.canvas;
  g.save();
  g.translate(W / 2, H / 2);
  g.rotate((rot * Math.PI) / 180);
  const swap = rot === 90 || rot === 270;
  const dw = swap ? H : W, dh = swap ? W : H;
  g.drawImage(src, 0, 0, sw, sh, -dw / 2, -dh / 2, dw, dh);
  g.restore();
}

/** What part of the media the player shows: phones trim clips with an edit list instead of re-encoding. */
interface Edit {
  /** Media time (s) shown at player time `delay`. */
  start: number;
  /** Empty lead-in before the media starts (s). */
  delay: number;
  /** Shown length (s), 0 = to the end. */
  len: number;
}

function editOf(trak: unknown, movieScale: number, mediaScale: number): Edit | null {
  const entries = (trak as { edts?: { elst?: { entries?: { segment_duration: number; media_time: number }[] } } }).edts?.elst?.entries;
  if (!entries?.length || !movieScale || !mediaScale) return null;
  let delay = 0;
  for (const e of entries) {
    if (e.media_time === -1) {
      delay += e.segment_duration / movieScale;
      continue;
    }
    return { start: e.media_time / mediaScale, delay, len: e.segment_duration / movieScale };
  }
  return null;
}

async function demux(blob: Blob): Promise<{ info: Movie; samples: Sample[]; description?: Uint8Array; rot: number; edit: Edit | null }> {
  const file = createFile();
  const samples: Sample[] = [];
  let info: Movie | null = null;
  let failed: string | null = null;
  file.onError = (_m: string, msg: string) => (failed = msg);
  file.onSamples = (_id: number, _u: unknown, s: Sample[]) => {
    for (const x of s) samples.push(x);
  };
  // extraction has to be switched on as soon as the header is parsed, before the media data is read
  file.onReady = (i: Movie) => {
    info = i;
    const tr = i.videoTracks[0];
    if (!tr) return;
    file.setExtractionOptions(tr.id, null, { nbSamples: tr.nb_samples });
    file.start();
  };
  file.appendBuffer(MP4BoxBuffer.fromArrayBuffer(await blob.arrayBuffer(), 0));
  file.flush();
  if (failed) throw new Error(failed);
  const movie = info as Movie | null;
  const track = movie?.videoTracks[0];
  if (!movie || !track) throw new Error('no video track');
  let description: Uint8Array | undefined;
  const trak = file.getTrackById(track.id);
  for (const entry of trak.mdia.minf.stbl.stsd.entries as unknown as Record<string, { write(s: DataStream): void }>[]) {
    const box = entry.avcC || entry.hvcC || entry.vpcC || entry.av1C;
    if (box) {
      const s = new DataStream(undefined, 0, 1);
      box.write(s);
      description = new Uint8Array(s.buffer as ArrayBuffer, 8); // without the box header
      break;
    }
  }
  const edit = editOf(trak, movie.timescale, track.timescale);
  return { info: movie, samples, description, rot: rotationOf(track.matrix as unknown as number[]), edit };
}

async function viaWebCodecs(job: FrameJob): Promise<void> {
  if (typeof VideoDecoder === 'undefined') throw new Error('no WebCodecs');
  const { info, samples, description, rot, edit } = await demux(job.blob);
  const track = info.videoTracks[0];
  const config: VideoDecoderConfig = {
    codec: track.codec.startsWith('vp08') ? 'vp8' : track.codec,
    codedWidth: track.video?.width ?? track.track_width,
    codedHeight: track.video?.height ?? track.track_height,
    description,
    optimizeForLatency: true,
  };
  const ok = await VideoDecoder.isConfigSupported(config);
  if (!ok.supported) throw new Error('codec not supported: ' + track.codec);
  if (!samples.length) throw new Error('no samples');

  const g = job.canvas.getContext('2d')!;
  // player time = media time - edit start + lead-in; frames outside the shown range are skipped,
  // so times match the <video> element and the overlay stays in sync on trimmed clips
  const t0 = edit ? edit.start - edit.delay : Math.min(...samples.slice(0, 32).map((s) => s.cts / s.timescale));
  const from = job.from ?? 0;
  const tEnd = Math.min(edit?.len ? edit.delay + edit.len : Infinity, job.to ?? Infinity);
  const step = 1 / job.fps;
  const slack = step * 0.3;
  let next = from;
  const queue: VideoFrame[] = [];
  let failure: unknown = null;
  let wake: (() => void) | null = null;
  const poke = () => {
    const w = wake;
    wake = null;
    w?.();
  };
  const dec = new VideoDecoder({
    output: (f) => {
      queue.push(f);
      poke();
    },
    error: (e) => {
      failure = e;
      poke();
    },
  });
  dec.configure(config);
  dec.addEventListener('dequeue', poke);
  // start decoding at the last key frame at or before the trim start
  let si = 0;
  if (from > 0) for (let i = 0; i < samples.length; i++) if (samples[i].is_sync && samples[i].cts / samples[i].timescale - t0 <= from) si = i;
  let drawn = 0;
  let flushed = false;
  let drained = false;
  const feed = () => {
    while (si < samples.length && dec.decodeQueueSize < 8 && queue.length < 4) {
      const s = samples[si++];
      dec.decode(
        new EncodedVideoChunk({
          type: s.is_sync ? 'key' : 'delta',
          timestamp: Math.round((1e6 * s.cts) / s.timescale),
          duration: Math.round((1e6 * s.duration) / s.timescale),
          data: s.data!,
        }),
      );
    }
    if (si === samples.length && !flushed) {
      flushed = true;
      dec.flush().then(
        () => {
          drained = true;
          poke();
        },
        (e) => {
          failure = e;
          poke();
        },
      );
    }
  };
  try {
    for (;;) {
      if (job.signal.aborted) throw abortErr();
      if (failure) throw failure;
      feed();
      const f = queue.shift();
      if (!f) {
        if (drained) break;
        await new Promise<void>((r) => (wake = r));
        continue;
      }
      const t = f.timestamp / 1e6 - t0;
      if (job.to !== undefined && t > job.to + 0.001) {
        f.close();
        break; // past the trim end: no need to decode the rest
      }
      if (t < -0.001 || t > tEnd + 0.001) {
        f.close();
        continue;
      }
      // one frame per sampling instant on a fixed grid (a small early slack absorbs jitter in
      // variable-frame-rate phone clips); frames arrive in presentation order
      if (t + slack >= next) {
        drawRotated(g, f, f.displayWidth, f.displayHeight, rot);
        f.close();
        await job.onFrame(Math.max(0, t));
        while (next <= t + slack) next += step;
        // yield now and then so the progress view can paint
        if (++drawn % 6 === 0) await new Promise((r) => setTimeout(r, 0));
      } else f.close();
    }
  } finally {
    for (const f of queue) f.close();
    if (dec.state !== 'closed') dec.close();
  }
}

async function viaPlayback(job: FrameJob): Promise<void> {
  const v = job.video;
  if (!('requestVideoFrameCallback' in v)) throw new Error('no rVFC');
  const g = job.canvas.getContext('2d')!;
  const step = 1 / job.fps;
  const slack = step * 0.3;
  const from = job.from ?? 0, to = job.to ?? Infinity;
  let next = from;
  let cost = 0; // ms spent per frame, smoothed
  await seek(v, from);
  v.playbackRate = 1;
  await new Promise<void>((resolve, reject) => {
    let stalled = setTimeout(() => reject(new Error('playback stalled')), 8000);
    const onEnd = () => resolve();
    v.addEventListener('ended', onEnd, { once: true });
    const tick = (_now: number, meta: VideoFrameCallbackMetadata) => {
      clearTimeout(stalled);
      stalled = setTimeout(() => reject(new Error('playback stalled')), 8000);
      if (job.signal.aborted) {
        v.pause();
        reject(abortErr());
        return;
      }
      const t = meta.mediaTime;
      if (t > to + 0.001) {
        v.pause();
        resolve();
        return;
      }
      if (t + slack >= next) {
        const a = performance.now();
        g.drawImage(v, 0, 0, job.canvas.width, job.canvas.height);
        void job.onFrame(t);
        cost = cost ? cost * 0.9 + (performance.now() - a) * 0.1 : performance.now() - a;
        while (next <= t + slack) next += step;
        // play only as fast as the model can sample at the wanted rate (with some slack)
        const rate = Math.min(2, Math.max(0.25, 1000 / (job.fps * cost * 1.25)));
        if (Math.abs(rate - v.playbackRate) > 0.1) v.playbackRate = rate;
      }
      if (!v.ended) v.requestVideoFrameCallback(tick);
    };
    v.requestVideoFrameCallback(tick);
    v.play().catch(reject);
  }).finally(() => {
    v.pause();
    v.playbackRate = 1;
  });
}

async function viaSeeking(job: FrameJob): Promise<void> {
  const v = job.video;
  const g = job.canvas.getContext('2d')!;
  const n = Math.max(1, Math.floor(Math.min(v.duration, job.to ?? Infinity) * job.fps));
  for (let i = Math.ceil((job.from ?? 0) * job.fps - 1e-6); i < n; i++) {
    if (job.signal.aborted) throw abortErr();
    const t = i / job.fps;
    await seek(v, t);
    g.drawImage(v, 0, 0, job.canvas.width, job.canvas.height);
    await job.onFrame(t);
  }
}

/** Runs the fastest source that works here. A source that fails before its first frame hands over to the next. */
export async function readFrames(job: FrameJob, only?: SourceKind): Promise<SourceKind> {
  const order: [SourceKind, (j: FrameJob) => Promise<void>][] = [
    ['webcodecs', viaWebCodecs],
    ['playback', viaPlayback],
    ['seek', viaSeeking],
  ];
  let lastErr: unknown = null;
  for (const [kind, run] of order) {
    if (only && kind !== only) continue;
    let got = 0;
    const counted = { ...job, onFrame: (t: number) => (got++, job.onFrame(t)) };
    try {
      await run(counted);
      if (got > 0) return kind;
    } catch (e) {
      if ((e as Error)?.name === 'AbortError') throw e;
      if (got > 0) throw e; // failed half way: the frames so far are already used
      lastErr = e;
      console.info(`frames: ${kind} unavailable (${(e as Error)?.message ?? e})`);
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error(tt('Nie udało się odczytać klatek nagrania.'));
}
