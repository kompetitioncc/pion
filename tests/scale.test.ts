// The cm scale comes from the set, not from the walk-in.
import { describe, expect, it } from 'vitest';
import { setLegLen } from '../src/engine/analyzer';
import type { Ctx, FrameRec, Pose, Rep } from '../src/engine/types';

const pose = (leg: number): Pose => {
  const p: Pose = Array.from({ length: 33 }, () => ({ x: 0, y: 0, z: 0, v: 1 }));
  p[23] = { x: 0, y: 100, z: 0, v: 1 }; // hip
  p[27] = { x: 0, y: 100 + leg, z: 0, v: 1 }; // ankle
  return p;
};
const ctx: Ctx = { view: 'side', side: 0, facing: 1, legLen: 0 };

describe('setLegLen', () => {
  it('ignores a walk-in closer to the camera', () => {
    const frames: FrameRec[] = [];
    // walk-in: the lifter is closer, legs look 30% longer
    for (let i = 0; i < 30; i++) frames.push({ t: i / 15, pose: pose(260), s: null, p: null });
    // the set: standing 200 px, bending knees shortens hip–ankle
    for (let k = 0; k < 3; k++) {
      for (let i = 0; i < 10; i++) frames.push({ t: 0, pose: pose(200), s: 0, p: 0.02 });
      for (let i = 0; i < 10; i++) frames.push({ t: 0, pose: pose(150), s: 0, p: 0.9 });
    }
    for (let i = 0; i < 10; i++) frames.push({ t: 0, pose: pose(200), s: 0, p: 0.02 });
    const reps = [{ start: 30, end: 89 }] as Rep[];
    expect(setLegLen({ ...ctx, legLen: 260 }, frames, reps)).toBe(200);
  });

  it('keeps the running value when there are no reps', () => {
    expect(setLegLen({ ...ctx, legLen: 180 }, [], [])).toBe(180);
  });
});
