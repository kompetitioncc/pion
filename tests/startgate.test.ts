// Start of a live set: nothing counts while someone walks up; it starts once the athlete is set and still,
// and the counter follows that person, not people passing behind.
import { describe, expect, it } from 'vitest';
import { bodyOf, pick, StartGate, wholeBody } from '../src/engine/startgate';
import type { Pose } from '../src/engine/types';

const W = 720, H = 1280;
/** A standing person: shoulders, hips, knees, ankles around x, scale s (px per "unit"). */
function person(x: number, y = 300, s = 100, v = 0.9): Pose {
  const p: Pose = Array.from({ length: 33 }, () => ({ x, y, v: 0.1, z: 0 }));
  const set = (i: number, dx: number, dy: number) => (p[i] = { x: x + dx * s, y: y + dy * s, v, z: 0 });
  set(11, -0.4, 0); set(12, 0.4, 0);
  set(23, -0.3, 2.5); set(24, 0.3, 2.5);
  set(25, -0.3, 4.5); set(26, 0.3, 4.5);
  set(27, -0.3, 6.5); set(28, 0.3, 6.5);
  return p;
}

describe('start gate', () => {
  it('needs the whole body in the picture', () => {
    expect(wholeBody(person(360), W, H)).toBe(true);
    expect(wholeBody(person(360, 700), W, H)).toBe(false); // feet below the frame
    expect(wholeBody(person(360, 300, 100, 0.2), W, H)).toBe(false);
  });

  it('does not start while the person walks up, starts after holding still', () => {
    const g = new StartGate(1.5);
    let t = 0;
    // walking across the frame for 3 s
    for (; t < 3; t += 1 / 30) expect(g.push(t, person(100 + t * 150), W, H).ready).toBe(false);
    // set up and still (small sway)
    let ready = -1;
    for (let k = 0; k < 90; k++, t += 1 / 30) {
      const s = g.push(t, person(560 + Math.sin(k) * 3), W, H);
      if (s.ready && ready < 0) ready = k / 30;
    }
    expect(ready).toBeGreaterThan(1.4);
    expect(ready).toBeLessThan(1.7);
  });

  it('starts over when the person leaves the frame or walks towards the camera', () => {
    const g = new StartGate(1);
    for (let t = 0; t < 0.8; t += 1 / 30) g.push(t, person(360), W, H);
    expect(g.push(0.8, null, W, H).progress).toBe(0);
    for (let t = 0.9; t < 1.6; t += 1 / 30) g.push(t, person(360), W, H);
    expect(g.push(1.6, person(360, 280, 120), W, H).progress).toBe(0); // 20% bigger: came closer
  });
});

describe('picking the athlete', () => {
  it('takes the nearest person before the start, then follows that one', () => {
    const athlete = person(300, 300, 100);
    const passerBy = person(600, 200, 60);
    expect(pick([passerBy, athlete], W, H, null)).toBe(athlete);
    const locked = bodyOf(athlete);
    // later the passer-by comes nearer the camera and is bigger, the athlete has barely moved
    const big = person(620, 200, 140);
    const moved = person(310, 300, 100);
    expect(pick([big, moved], W, H, locked)).toBe(moved);
    // the athlete is out of sight: nobody, rather than someone else's reps
    expect(pick([big], W, H, locked)).toBeNull();
  });
});
