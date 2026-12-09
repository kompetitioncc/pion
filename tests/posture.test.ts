// Posture screening on hand-built poses: a neutral stance passes, each fault is caught.
import { describe, expect, it } from 'vitest';
import { front, guessView, side } from '../src/engine/posture';
import type { Pose } from '../src/engine/types';

type P = Record<number, [number, number]>;
function pose(pts: P, far: number[] = []): Pose {
  return Array.from({ length: 33 }, (_, i) => ({ x: pts[i]?.[0] ?? 0, y: pts[i]?.[1] ?? 0, v: pts[i] ? (far.includes(i) ? 0.4 : 1) : 0, z: 0 }));
}
// from the side the far landmarks are hidden behind the body: lower visibility
const FAR = [7, 11, 23, 25, 27];
const sidePose = (pts: P) => pose(pts, FAR);
// facing the camera: the person's left (11, 23…) is on image right
const FRONT: P = {
  0: [500, 120], 7: [530, 115], 8: [470, 115],
  11: [580, 200], 12: [420, 200], 23: [550, 460], 24: [450, 460],
  25: [550, 680], 26: [450, 680], 27: [550, 900], 28: [450, 900],
};
// right side to the camera, facing image right
const SIDE: P = {
  0: [530, 120], 8: [500, 125], 12: [500, 210], 24: [505, 470], 26: [510, 690], 28: [495, 905],
  7: [498, 125], 11: [498, 210], 23: [503, 470], 25: [508, 690], 27: [493, 905],
};
const warn = (r: ReturnType<typeof front>) => r.findings.filter((f) => f.status === 'warn').map((f) => f.id);
const shift = (base: P, edits: P): P => ({ ...base, ...edits });

describe('posture', () => {
  it('a neutral stance has no findings, from the front and the side', () => {
    expect(guessView(pose(FRONT))).toBe('front');
    expect(guessView(sidePose(SIDE))).toBe('side');
    expect(warn(front(pose(FRONT)))).toEqual([]);
    expect(warn(side(sidePose(SIDE)))).toEqual([]);
  });

  it('front: lower left shoulder, tilted pelvis, knees in', () => {
    const r = front(pose(shift(FRONT, { 11: [580, 215], 24: [450, 475], 25: [520, 680], 26: [480, 680] })));
    expect(warn(r)).toEqual(expect.arrayContaining(['shoulders', 'pelvis', 'knee-lewe', 'knee-prawe']));
    expect(r.findings.find((f) => f.id === 'shoulders')!.text).toMatch(/Lewy/);
    expect(r.findings.find((f) => f.id === 'pelvis')!.text).toMatch(/Prawe/);
    expect(r.findings.find((f) => f.id === 'knee-lewe')!.text).toMatch(/do środka/);
  });

  it('front: bow legs read as knees out', () => {
    const r = front(pose(shift(FRONT, { 25: [590, 680], 26: [410, 680] })));
    expect(r.findings.find((f) => f.id === 'knee-lewe')!.text).toMatch(/na zewnątrz/);
  });

  it('side: forward head, hips ahead, locked knee', () => {
    expect(warn(side(sidePose(shift(SIDE, { 8: [560, 135], 0: [600, 130] }))))).toEqual(['head']);
    expect(warn(side(sidePose(shift(SIDE, { 24: [545, 470], 26: [530, 690] }))))).toContain('sway');
    expect(warn(side(sidePose(shift(SIDE, { 26: [480, 690] }))))).toEqual(['knee-hyper']);
  });

  it('refuses a cut-off photo or the wrong view', () => {
    expect(front(pose(SIDE)).problem).toMatch(/z boku/);
    expect(side(pose(FRONT)).problem).toMatch(/przodem/);
    const cut = pose(FRONT);
    cut[27].v = 0.1;
    expect(front(cut).problem).toMatch(/całej sylwetki/);
  });
});

describe('posture from behind', () => {
  it('names sides by the body, not the image', () => {
    // seen from behind the person's left is on image left; trunk over the left foot
    const BACK: P = Object.fromEntries(Object.entries(FRONT).map(([k, [x, y]]) => [k, [1000 - x, y]])) as P;
    const r = front(pose({ ...BACK, 11: [420, 215], 12: [580, 200] }));
    expect(r.findings.find((f) => f.id === 'shoulders')!.text).toMatch(/Lewy/);
    const moved = front(pose(Object.fromEntries(Object.entries(BACK).map(([k, [x, y]]) => [k, [+k >= 11 && +k <= 12 ? x - 60 : x, y]])) as P));
    expect(moved.findings.find((f) => f.id === 'shift')!.text).toMatch(/lewą/);
  });
});
