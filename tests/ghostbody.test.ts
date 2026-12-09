// The reference pattern stays on the lifter when the shins are hidden (plate in front, deadlift from the side).
import { describe, expect, it } from 'vitest';
import { believable, ghostPose, steadyBody } from '../src/engine/ghostbody';
import { dist } from '../src/engine/geometry';
import type { FrameRec, Pose } from '../src/engine/types';

// side 0 landmarks: hip 23, knee 25, ankle 27, foot 31
function pose(knee: { x: number; y: number }, ankle: { x: number; y: number }, v = 1): Pose {
  const p: Pose = Array.from({ length: 33 }, () => ({ x: 0, y: 0, z: 0, v: 1 }));
  p[23] = { x: 300, y: 500, z: 0, v: 1 };
  p[25] = { ...knee, z: 0, v };
  p[27] = { ...ankle, z: 0, v };
  p[31] = { x: ankle.x + 60, y: ankle.y + 10, z: 0, v };
  return p;
}
const good = () => pose({ x: 360, y: 700 }, { x: 330, y: 900 });
// what the model guesses behind a plate: the ankle up level with the knee, shin nearly flat
const hidden = () => pose({ x: 445, y: 600 }, { x: 330, y: 615 });
const frames = (ps: Pose[]): FrameRec[] => ps.map((p, i) => ({ t: i / 15, pose: p, s: null, p: 0.5 }));

describe('steady body for the ghost', () => {
  it('tells a believable lower leg from a guess', () => {
    expect(believable(good(), 0)).toBe(true);
    expect(believable(hidden(), 0)).toBe(false);
  });

  it('puts the ghost on the usual ankle with the usual lengths when this frame is a guess', () => {
    const b = steadyBody(frames([...Array(10)].map(good).concat([...Array(5)].map(hidden))), 0)!;
    expect(b.ankle).toEqual({ x: 330, y: 900 });
    const g = ghostPose(hidden(), 0, b);
    expect(g[27].y).toBe(900);
    expect(dist(g[27], g[25])).toBeCloseTo(b.shin, 3);
    expect(dist(g[25], g[23])).toBeCloseTo(b.thigh, 3);
  });

  it('gives up when the shins are hidden most of the set', () => {
    expect(steadyBody(frames([...Array(3)].map(good).concat([...Array(12)].map(hidden))), 0)).toBeNull();
  });
});
