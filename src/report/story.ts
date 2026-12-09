// The set as a vertical 9:16 video for Instagram reels and stories: the analysed clip in the middle, the
// numbers and a bar-speed chart that fills in as the set plays, the Pion mark, and a closing summary card.
// Everything important stays inside the area Instagram leaves free of its own buttons and captions.
import { EXERCISES } from '../engine/exercises';
import type { Analysis, Ctx, Rep } from '../engine/types';
import { tt, DS } from '../i18n';
import { consistencyOf, tempoOf, tutOf } from '../engine/setstats';
import { freshVelocity, zoneOf } from '../engine/vbt';

export const STORY_W = 1080;
export const STORY_H = 1920;
/** Reels cover about 220 px at the top and 420 px at the bottom with their own UI; stories 250 px each. */
const SAFE_TOP = 230;
const SAFE_BOTTOM = STORY_H - 430;
const PAD = 60;
const VIDEO = { x: PAD, y: SAFE_TOP + 124, w: STORY_W - 2 * PAD, h: 720 };
const PANEL_Y = VIDEO.y + VIDEO.h + 24;

const DISPLAY = '"Barlow Condensed", "Arial Narrow", sans-serif';
const TEXT = '"Barlow", system-ui, sans-serif';
const C = { good: '#22c55e', warn: '#f59e0b', bad: '#ef4444', plate: '#3b5bff', ink: '#fff', mute: 'rgba(255,255,255,.72)', faint: 'rgba(255,255,255,.18)' };
const scoreColor = (s: number | null) => (s === null ? C.mute : s >= 80 ? C.good : s >= 60 ? C.warn : C.bad);
const num = (x: number, d = 2) => x.toFixed(d).replace('.', DS);

export interface StoryOpts {
  /** Bar speed and power (Pro); without them the chart shows the score of each rep. */
  metrics: boolean;
}

export interface Sample {
  t: number;
  /** Vertical speed of the load point, m/s, positive upwards. */
  v: number;
}

/** Bar (load point) vertical speed over the clip, from the stored skeleton and the set's scale. */
export function velocitySeries(an: Analysis): Sample[] {
  if (!an.cmPerPx) return [];
  const ex = EXERCISES[an.exercise];
  const ctx: Ctx = { view: an.view, side: an.side, facing: an.facing, legLen: 0 };
  const pts: { t: number; y: number }[] = [];
  for (const f of an.frames) if (f.pose) pts.push({ t: f.t, y: (ex.load(f.pose, ctx).y * an.cmPerPx) / 100 });
  const raw: Sample[] = [];
  for (let i = 2; i < pts.length - 2; i++) {
    const dt = pts[i + 2].t - pts[i - 2].t;
    if (dt <= 0 || dt > 0.6) continue; // a gap in tracking: no speed across it
    raw.push({ t: pts[i].t, v: -(pts[i + 2].y - pts[i - 2].y) / dt });
  }
  // light smoothing, and no physically silly values from a stray frame
  return raw.map((s, i) => {
    const w = raw.slice(Math.max(0, i - 2), i + 3);
    const v = w.reduce((a, b) => a + b.v, 0) / w.length;
    return { t: s.t, v: Math.max(-3, Math.min(3, v)) };
  });
}

/** The Pion mark: a barbell on a dashed plumb line (same drawing as the app icon). */
export function drawMark(g: CanvasRenderingContext2D, x: number, y: number, size: number, color = C.ink) {
  const k = size / 32;
  g.save();
  g.translate(x, y);
  g.scale(k, k);
  g.fillStyle = color;
  const r = (x0: number, y0: number, w: number, h: number, rr: number) => {
    g.beginPath();
    g.roundRect(x0, y0, w, h, rr);
    g.fill();
  };
  r(1.5, 14.7, 29, 2.6, 1.3);
  r(4, 8, 4.4, 16, 1.4);
  r(23.6, 8, 4.4, 16, 1.4);
  for (let yy = 2.8; yy < 29; yy += 4) g.fillRect(14.9, yy, 2.2, 2.4);
  g.restore();
}

function text(g: CanvasRenderingContext2D, s: string, x: number, y: number, size: number, o: { color?: string; weight?: number; align?: CanvasTextAlign; font?: string } = {}) {
  g.font = `${o.weight ?? 600} ${size}px ${o.font ?? DISPLAY}`;
  g.fillStyle = o.color ?? C.ink;
  g.textAlign = o.align ?? 'left';
  g.textBaseline = 'alphabetic';
  g.fillText(s, x, y);
}

/** A heavily blurred, darkened copy of the frame behind everything (cheap blur: down- then up-scaling). */
const tiny = typeof document !== 'undefined' ? document.createElement('canvas') : null;
function backdrop(g: CanvasRenderingContext2D, src: CanvasImageSource & { width: number; height: number }) {
  if (tiny) {
    const tg = tiny.getContext('2d')!;
    // a real blur where the canvas has filters (Chrome, Android); elsewhere a smaller copy, scaled up softly
    const blur = 'filter' in tg;
    tiny.width = blur ? 135 : 27;
    tiny.height = blur ? 240 : 48;
    if (blur) tg.filter = 'blur(5px)';
    const k = Math.max(tiny.width / src.width, tiny.height / src.height) * (blur ? 1.15 : 1);
    tg.drawImage(src, (tiny.width - src.width * k) / 2, (tiny.height - src.height * k) / 2, src.width * k, src.height * k);
    g.imageSmoothingEnabled = true;
    g.imageSmoothingQuality = 'high';
    g.drawImage(tiny, 0, 0, STORY_W, STORY_H);
  }
  g.fillStyle = 'rgba(8,10,16,.62)';
  g.fillRect(0, 0, STORY_W, STORY_H);
}

function header(g: CanvasRenderingContext2D, an: Analysis, sub: string) {
  const ex = EXERCISES[an.exercise];
  drawMark(g, PAD, SAFE_TOP + 8, 64);
  text(g, 'Pion', PAD + 80, SAFE_TOP + 58, 56);
  text(g, ex.name, STORY_W - PAD, SAFE_TOP + 44, 52, { align: 'right' });
  text(g, sub, STORY_W - PAD, SAFE_TOP + 92, 34, { align: 'right', color: C.mute, weight: 400, font: TEXT });
}

function videoBox(g: CanvasRenderingContext2D, src: CanvasImageSource & { width: number; height: number }) {
  const k = Math.min(VIDEO.w / src.width, VIDEO.h / src.height);
  const w = src.width * k, h = src.height * k;
  const x = VIDEO.x + (VIDEO.w - w) / 2, y = VIDEO.y + (VIDEO.h - h) / 2;
  g.save();
  g.beginPath();
  g.roundRect(x, y, w, h, 28);
  g.clip();
  g.drawImage(src, x, y, w, h);
  g.restore();
  // the mark again on the clip itself, so it survives a crop
  g.save();
  g.globalAlpha = 0.9;
  g.fillStyle = 'rgba(0,0,0,.45)';
  g.beginPath();
  g.roundRect(x + 18, y + h - 70, 148, 52, 14);
  g.fill();
  drawMark(g, x + 30, y + h - 62, 36);
  text(g, 'Pion', x + 74, y + h - 31, 34);
  g.restore();
}

function stat(g: CanvasRenderingContext2D, x: number, y: number, w: number, value: string, label: string, color = C.ink) {
  g.fillStyle = 'rgba(255,255,255,.08)';
  g.beginPath();
  g.roundRect(x, y, w, 128, 20);
  g.fill();
  g.font = `600 64px ${DISPLAY}`;
  const fit = Math.min(64, Math.floor((64 * (w - 24)) / Math.max(1, g.measureText(value).width)));
  text(g, value, x + w / 2, y + 74, fit, { align: 'center', color });
  text(g, label, x + w / 2, y + 110, 26, { align: 'center', color: C.mute, weight: 400, font: TEXT });
}

/** Score of each rep as bars (no speed without a scale or without Pro). */
function scoreBars(g: CanvasRenderingContext2D, reps: Rep[], all: number, x: number, y: number, w: number, h: number) {
  const n = Math.max(all, 1);
  const gap = 12;
  const bw = Math.min(90, (w - gap * (n - 1)) / n);
  reps.forEach((r, i) => {
    const bh = Math.max(6, (h - 34) * (r.score / 100));
    const bx = x + i * (bw + gap);
    g.fillStyle = scoreColor(r.score);
    g.beginPath();
    g.roundRect(bx, y + h - bh, bw, bh, 8);
    g.fill();
    text(g, String(r.score), bx + bw / 2, y + h - bh - 8, 28, { align: 'center' });
  });
}

/** Bar speed through the set, drawn up to time t; each finished rep gets its mean concentric speed. */
function speedChart(g: CanvasRenderingContext2D, an: Analysis, series: Sample[], t: number, x: number, y: number, w: number, h: number) {
  const t0 = an.frames[0]?.t ?? 0;
  const t1 = an.frames[an.frames.length - 1]?.t ?? 1;
  const vmax = Math.max(0.6, ...series.map((s) => Math.abs(s.v))) * 1.1;
  const X = (tt_: number) => x + ((tt_ - t0) / Math.max(0.1, t1 - t0)) * w;
  const mid = y + h / 2;
  const Y = (v: number) => mid - (v / vmax) * (h / 2);
  g.strokeStyle = C.faint;
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(x, mid);
  g.lineTo(x + w, mid);
  g.stroke();
  text(g, tt('↑ w górę'), x, y + 22, 24, { color: C.mute, weight: 400, font: TEXT });
  text(g, tt('↓ w dół'), x, y + h - 4, 24, { color: C.mute, weight: 400, font: TEXT });
  const shown = series.filter((s) => s.t <= t);
  if (shown.length > 1) {
    g.beginPath();
    g.moveTo(X(shown[0].t), mid);
    for (const s of shown) g.lineTo(X(s.t), Y(s.v));
    g.lineTo(X(shown[shown.length - 1].t), mid);
    g.closePath();
    g.fillStyle = 'rgba(59,91,255,.35)';
    g.fill();
    g.beginPath();
    shown.forEach((s, i) => (i ? g.lineTo(X(s.t), Y(s.v)) : g.moveTo(X(s.t), Y(s.v))));
    g.strokeStyle = C.ink;
    g.lineWidth = 4;
    g.lineJoin = 'round';
    g.stroke();
    const last = shown[shown.length - 1];
    g.fillStyle = C.ink;
    g.beginPath();
    g.arc(X(last.t), Y(last.v), 8, 0, Math.PI * 2);
    g.fill();
  }
  for (const r of an.reps) {
    if (r.tEnd > t || r.mcv === null) continue;
    const cx = X((r.tStart + r.tEnd) / 2);
    text(g, num(r.mcv), cx, y + 22, 26, { align: 'center', color: scoreColor(r.score) });
  }
}

export interface FrameInfo {
  /** Load and date, under the exercise name. */
  sub: string;
  /** Estimated 1RM, kg, for the closing card. */
  e1rm?: number | null;
  /** Reps in reserve after the last set, as text ("1–3", "5+"). */
  rir?: string | null;
  /** The most telling personal record this set set, if any. */
  record?: string | null;
}

/** One frame of the story: src is the clip frame with the lines already drawn on it. */
export function drawStoryFrame(g: CanvasRenderingContext2D, src: HTMLCanvasElement, an: Analysis, t: number, series: Sample[], o: StoryOpts, info: FrameInfo) {
  backdrop(g, src);
  header(g, an, info.sub);
  videoBox(g, src);
  const done = an.reps.filter((r) => r.tEnd <= t);
  const last = done[done.length - 1] ?? null;
  const y = PANEL_Y;
  const gap = 16;
  const metrics = o.metrics && series.length > 0;
  const cols = metrics && last?.powerW != null ? 4 : metrics ? 3 : 2;
  const cw = (STORY_W - 2 * PAD - gap * (cols - 1)) / cols;
  stat(g, PAD, y, cw, `${done.length}/${an.reps.length}`, tt('powtórzenia'));
  stat(g, PAD + (cw + gap), y, cw, last ? String(last.score) : '–', tt('ocena / 100'), scoreColor(last?.score ?? null));
  if (metrics) stat(g, PAD + 2 * (cw + gap), y, cw, last?.mcv != null ? num(last.mcv) : '–', tt('m/s, średnio'));
  if (cols === 4) stat(g, PAD + 3 * (cw + gap), y, cw, last?.powerW != null ? String(Math.round(last.powerW)) : '–', tt('moc, W'));
  const cy = y + 128 + 22;
  const ch = SAFE_BOTTOM - cy;
  if (metrics) speedChart(g, an, series, t, PAD, cy, STORY_W - 2 * PAD, ch);
  else scoreBars(g, done, an.reps.length, PAD, cy, STORY_W - 2 * PAD, ch);
}

function star(g: CanvasRenderingContext2D, cx: number, cy: number, r: number) {
  g.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const rr = i % 2 ? r * 0.45 : r;
    g.lineTo(cx + rr * Math.cos(a), cy + rr * Math.sin(a));
  }
  g.closePath();
  g.fill();
}

/** Pills of "label: value", centred, wrapping onto a second line; returns the y under them. */
function chips(g: CanvasRenderingContext2D, items: string[], y: number): number {
  if (!items.length) return y;
  g.font = `400 30px ${TEXT}`;
  const pad = 20, h = 54, gap = 12, maxW = STORY_W - 2 * PAD;
  const lines: string[][] = [[]];
  let w = 0;
  for (const it of items) {
    const iw = g.measureText(it).width + 2 * pad;
    if (w && w + gap + iw > maxW) {
      lines.push([]);
      w = 0;
    }
    lines[lines.length - 1].push(it);
    w += (w ? gap : 0) + iw;
  }
  for (const line of lines) {
    const ws = line.map((it) => g.measureText(it).width + 2 * pad);
    let x = (STORY_W - (ws.reduce((a, b) => a + b, 0) + gap * (line.length - 1))) / 2;
    line.forEach((it, i) => {
      g.fillStyle = 'rgba(255,255,255,.1)';
      g.beginPath();
      g.roundRect(x, y, ws[i], h, h / 2);
      g.fill();
      text(g, it, x + ws[i] / 2, y + 37, 30, { align: 'center', weight: 400, font: TEXT });
      x += ws[i] + gap;
    });
    y += h + gap;
  }
  return y;
}

const secs = (x: number) => `${x.toFixed(1).replace('.', DS)}`;

/** The closing card: the whole set in numbers. k: 0..1 through the card, for a short fade-in. */
export function drawEndCard(g: CanvasRenderingContext2D, last: HTMLCanvasElement, an: Analysis, o: StoryOpts, info: FrameInfo, k: number) {
  backdrop(g, last);
  g.globalAlpha = Math.min(1, k * 4);
  header(g, an, info.sub);
  const reps = an.reps;
  const avg = reps.length ? Math.round(reps.reduce((s, r) => s + r.score, 0) / reps.length) : null;
  const cx = STORY_W / 2;
  if (info.record) {
    // a gold pill: "NEW RECORD" and what it is
    g.font = `400 30px ${TEXT}`;
    const tw = Math.max(g.measureText(info.record).width, 260) + 120;
    const x = (STORY_W - tw) / 2, y = SAFE_TOP + 128;
    g.fillStyle = '#f5b301';
    g.beginPath();
    g.roundRect(x, y, tw, 96, 48);
    g.fill();
    g.fillStyle = '#1a1300';
    star(g, x + 52, y + 48, 22);
    text(g, tt('NOWY REKORD'), x + 88, y + 42, 32, { color: '#1a1300' });
    text(g, info.record, x + 88, y + 78, 30, { color: '#1a1300', weight: 400, font: TEXT });
  }
  text(g, tt('Technika'), cx, SAFE_TOP + 285, 40, { align: 'center', color: C.mute, weight: 400, font: TEXT });
  text(g, avg === null ? '–' : String(avg), cx, SAFE_TOP + 460, 200, { align: 'center', color: scoreColor(avg) });
  text(g, tt('/ 100, średnio z powtórzeń'), cx, SAFE_TOP + 510, 32, { align: 'center', color: C.mute, weight: 400, font: TEXT });

  const mcv = reps.map((r) => r.mcv).filter((v): v is number => v !== null);
  const pw = reps.map((r) => r.powerW).filter((v): v is number => v !== null);
  const items: [string, string][] = [[String(reps.length), tt('powtórzeń')]];
  if (o.metrics && info.rir) items.push([info.rir, tt('powt. w zapasie (RIR)')]);
  if (o.metrics && info.e1rm) items.push([`~${Math.round(info.e1rm)} kg`, tt('szac. maksimum (1RM)')]);
  if (o.metrics && mcv.length) items.push([num(Math.max(...mcv)), tt('m/s, najszybsze')]);
  if (o.metrics && pw.length) items.push([String(Math.round(Math.max(...pw))), tt('W, moc maks.')]);
  if (o.metrics && an.velocityLoss !== null) items.push([`${Math.round(an.velocityLoss * 100)}%`, tt('spadek prędkości')]);
  const t = tempoOf(reps);
  if (t) items.push([`${secs(t.ecc)}–${secs(t.pause)}–${secs(t.con)}`, tt('tempo: dół, pauza, góra (s)')]);
  const cons = consistencyOf(reps);
  if (cons !== null) items.push([`${cons}%`, tt('powtarzalność ruchu')]);
  if (reps.length) items.push([`${Math.round(tutOf(reps))} s`, tt('czas pod napięciem')]);
  const tiles = items.slice(0, 6);
  const rest = items.slice(6).map(([v, l]) => `${l}: ${v}`);
  const fresh = freshVelocity(reps);
  const zone = o.metrics && fresh !== null ? zoneOf(an.exercise, fresh) : null;
  if (zone) rest.push(`${tt('strefa')}: ${zone.name}`);

  const gap = 16;
  const per = tiles.length >= 3 ? 3 : tiles.length;
  const cw = (STORY_W - 2 * PAD - gap * (per - 1)) / per;
  const ty = SAFE_TOP + 545;
  tiles.forEach(([v, l], i) => stat(g, PAD + (i % per) * (cw + gap), ty + Math.floor(i / per) * 146, cw, v, l));
  const by = chips(g, rest, ty + Math.ceil(tiles.length / per) * 146 + 6) + 14;
  const bh = SAFE_BOTTOM - 100 - by;
  if (bh > 150) {
    text(g, o.metrics && mcv.length ? tt('Prędkość kolejnych powtórzeń, m/s') : tt('Ocena kolejnych powtórzeń'), STORY_W / 2, by + 30, 30, { align: 'center', color: C.mute, weight: 400, font: TEXT });
    const n = reps.length || 1;
    const bw = Math.min(110, (STORY_W - 2 * PAD - 12 * (n - 1)) / n);
    const x0 = (STORY_W - (n * bw + (n - 1) * 12)) / 2;
    const top = Math.max(0.1, ...mcv);
    reps.forEach((r, i) => {
      const val = o.metrics && mcv.length ? (r.mcv ?? 0) / top : r.score / 100;
      const h = Math.max(6, (bh - 90) * val);
      const x = x0 + i * (bw + 12);
      g.fillStyle = scoreColor(r.score);
      g.beginPath();
      g.roundRect(x, by + bh - h, bw, h, 8);
      g.fill();
      text(g, o.metrics && r.mcv !== null ? num(r.mcv) : String(r.score), x + bw / 2, by + bh - h - 10, 26, { align: 'center' });
    });
  }
  drawMark(g, cx - 150, SAFE_BOTTOM - 62, 52);
  text(g, tt('Analiza techniki: Pion'), cx - 84, SAFE_BOTTOM - 22, 40, { weight: 600 });
  g.globalAlpha = 1;
}
