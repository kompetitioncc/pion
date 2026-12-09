// The sample session shown on first launch, so the report can be explored before
// recording anything. It is generated from the mannequin (no real person), runs through
// the real analyzer, and is clearly labelled "Przykład" everywhere it appears.
import { Analyzer } from './engine/analyzer';
import { mix, seeded, sidePose } from './engine/mannequin';
import type { Pose } from './engine/types';
import { listSessions, saveSession } from './store/db';
import { drawOverlay } from './ui/overlay';

const W = 800, H = 1000;
const body = { ankle: { x: 360, y: 880 }, shin: 190, thigh: 196, trunk: 250, neck: 64, upper: 140, fore: 124 };

export function sampleAnalysis() {
  const rng = seeded(42);
  const reps = [
    { up: 0.78, depth: 1, lean: 40, heel: 0 },
    { up: 0.8, depth: 1, lean: 41, heel: 0 },
    { up: 0.84, depth: 0.97, lean: 43, heel: 0 },
    { up: 0.9, depth: 1, lean: 47, heel: 4 },
    { up: 0.98, depth: 0.88, lean: 56, heel: 22 },
    { up: 1.06, depth: 0.9, lean: 60, heel: 28 },
  ];
  const fps = 30;
  const frames: { t: number; pose: Pose }[] = [];
  let t = 0;
  const at = (p: number, r: (typeof reps)[number]) =>
    sidePose(
      {
        ...body,
        th: [mix(0, 36 * r.depth, p), mix(0, -100 * r.depth, p), mix(4, r.lean, p), mix(178, -150, Math.min(1, p * 3)), mix(178, 30, Math.min(1, p * 3))],
        heelLift: r.heel * p,
      },
      rng,
    );
  const push = (pose: Pose) => {
    frames.push({ t, pose });
    t += 1 / fps;
  };
  for (let i = 0; i < 24; i++) push(at(0, reps[0]));
  for (const r of reps) {
    const down = 1.7, n1 = Math.round(down * fps), n2 = Math.round(r.up * fps);
    for (let i = 0; i < n1; i++) push(at(0.5 - 0.5 * Math.cos((Math.PI * i) / n1), r));
    for (let i = 0; i < 6; i++) push(at(1, r));
    for (let i = 0; i < n2; i++) push(at(0.5 + 0.5 * Math.cos((Math.PI * i) / n2), r));
    for (let i = 0; i < 14; i++) push(at(0, r));
  }
  const an = new Analyzer('squat', { profile: { heightCm: 172, massKg: 68, loadKg: 50 } });
  for (const f of frames) an.push(f.t, f.pose, W, H);
  return an.finish();
}

export function renderStills(a: ReturnType<typeof sampleAnalysis>): string[] {
  // crop around the body at its lowest point so the still is mostly athlete
  const c = document.createElement('canvas');
  c.width = 300;
  c.height = 390;
  const g = c.getContext('2d');
  if (!g) return [];
  const pts = a.reps.flatMap((r) => a.frames[r.turn].pose ?? []).filter((q) => q.v > 0);
  const bx0 = Math.min(...pts.map((q) => q.x)) - 50, bx1 = Math.max(...pts.map((q) => q.x)) + 50;
  const by0 = Math.min(...pts.map((q) => q.y)) - 50, by1 = Math.max(...pts.map((q) => q.y)) + 50;
  // grow the box to the still's aspect ratio around its centre
  const want = c.width / c.height;
  let bw = bx1 - bx0, bh = by1 - by0;
  if (bw / bh < want) bw = bh * want;
  else bh = bw / want;
  const box = { x0: (bx0 + bx1) / 2 - bw / 2, y0: (by0 + by1) / 2 - bh / 2, x1: (bx0 + bx1) / 2 + bw / 2, y1: (by0 + by1) / 2 + bh / 2 };
  const s = Math.min(c.width / (box.x1 - box.x0), c.height / (box.y1 - box.y0));
  return a.reps.map((r) => {
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.fillStyle = '#16181c';
    g.fillRect(0, 0, c.width, c.height);
    g.translate(-box.x0 * s, -box.y0 * s);
    g.fillStyle = '#23262b';
    g.fillRect(0, (body.ankle.y + 26) * s, W * s, H * s);
    drawOverlay(g, a, r.turn, { scale: s, ghost: true, labels: true });
    return c.toDataURL('image/jpeg', 0.82);
  });
}

const FLAG = 'pion.sample';
export async function ensureSample() {
  try {
    if (localStorage.getItem(FLAG)) return;
  } catch {
    return;
  }
  const existing = await listSessions();
  if (existing.length) return;
  const a = sampleAnalysis();
  await saveSession({ id: 'przyklad', createdAt: Date.now() - 864e5, sample: true, analysis: a, thumbs: renderStills(a) });
  try {
    localStorage.setItem(FLAG, '1');
  } catch {
    /* ignore */
  }
  window.dispatchEvent(new Event('pion:sessions'));
}

