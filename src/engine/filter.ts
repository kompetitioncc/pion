// One Euro filter (Casiez et al., 2012): strong smoothing when a joint is still,
// little lag when it moves fast. Applied per landmark coordinate.
import type { Lm, Pose } from './types';

class LowPass {
  y: number | null = null;
  run(x: number, a: number) {
    this.y = this.y === null ? x : a * x + (1 - a) * this.y;
    return this.y;
  }
}

class OneEuro {
  private x = new LowPass();
  private dx = new LowPass();
  private last: number | null = null;
  constructor(private minCutoff: number, private beta: number, private dCutoff = 1) {}
  private alpha(cutoff: number, dt: number) {
    const tau = 1 / (2 * Math.PI * cutoff);
    return 1 / (1 + tau / dt);
  }
  run(v: number, dt: number) {
    const prev = this.x.y;
    const d = prev === null || this.last === null ? 0 : (v - prev) / dt;
    const ed = this.dx.run(d, this.alpha(this.dCutoff, dt));
    this.last = v;
    return this.x.run(v, this.alpha(this.minCutoff + this.beta * Math.abs(ed), dt));
  }
}

export class PoseFilter {
  private f: OneEuro[][] = [];
  private lastT: number | null = null;
  constructor(private minCutoff = 1.6, private beta = 0.012) {}
  reset() {
    this.f = [];
    this.lastT = null;
  }
  run(pose: Pose, t: number): Pose {
    const dt = this.lastT === null ? 1 / 30 : Math.max(1 / 240, t - this.lastT);
    this.lastT = t;
    if (!this.f.length) {
      this.f = pose.map(() => [0, 1].map(() => new OneEuro(this.minCutoff, this.beta)));
    }
    return pose.map((p, i): Lm => ({
      x: this.f[i][0].run(p.x, dt),
      y: this.f[i][1].run(p.y, dt),
      v: p.v,
      z: p.z,
    }));
  }
}
