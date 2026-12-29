import { describe, expect, it } from 'vitest';
import { LANES, LANE_W, PLAYER_Y, Run, TURBO_PARCELS, TURBO_TIME, VIEW } from '../src/engine';

const DT = 1 / 60;
const blocker = (k: string) => k === 'car' || k === 'van' || k === 'cone';
/** A careful rider: among the lanes it can reach without passing something alongside,
 *  it heads for the one that stays clear the longest (ties go to the nearest). */
export function steerFor(run: Run) {
  const solid = run.things.filter(th => blocker(th.kind));
  const inLane = (th: { x: number; w: number }, l: number) => Math.abs(th.x - (l + 0.5) * LANE_W) < th.w / 2 + 20;
  const beside = (l: number) => solid.some(th => inLane(th, l) && Math.abs(th.y - PLAYER_Y) < th.h / 2 + 40);
  const clearFor = (l: number) => {
    let best = Infinity;
    for (const th of solid) if (inLane(th, l) && th.y < PLAYER_Y + 40) {
      const gap = PLAYER_Y - (th.y + th.h / 2);
      best = Math.min(best, Math.max(0, gap) / Math.max(1, run.speed - th.drive));
    }
    return best;
  };
  const cur = Math.max(0, Math.min(LANES - 1, Math.round(run.x / LANE_W - 0.5)));
  const kept = goals.get(run);
  let goal = cur, score = -1;
  for (let l = 0; l < LANES; l++) {
    const step = l > cur ? 1 : -1;
    let ok = true;
    for (let k = cur + step; l !== cur && k !== l + step; k += step) if (beside(k)) ok = false;
    if (!ok) continue;
    const s = Math.min(1.6, clearFor(l)) - Math.abs(l - cur) * 0.12 + (l === kept ? 0.25 : 0);
    if (s > score) { score = s; goal = l; }
  }
  goals.set(run, goal);
  const gx = (goal + 0.5) * LANE_W;
  return Math.abs(gx - run.x) < 6 ? 0 : Math.sign(gx - run.x);
}
const goals = new WeakMap<Run, number>();
function ride(run: Run, secs: number) {
  for (let t = 0; t < secs && !run.over; t += DT) { run.step(DT, steerFor(run)); run.drain(); }
}

describe('the street', () => {
  it('every row of traffic leaves an open lane', () => {
    for (let seed = 1; seed <= 8; seed++) {
      const run = new Run(seed);
      let f = 0;
      for (let t = 0; t < 150; t += DT) {
        run.step(DT, 0); run.invuln = 99; run.helmet = false; run.drain();
        if (f++ % 5) continue;
        // look at each horizontal slice of the view: never all lanes blocked by solid things
        for (let y = 0; y < VIEW; y += 20) {
          const blocked = new Set<number>();
          for (const th of run.things) if (blocker(th.kind) && Math.abs(th.y - y) < th.h / 2) blocked.add(Math.floor(th.x / LANE_W));
          if (blocked.size >= LANES) throw new Error(`seed ${seed} t ${t.toFixed(1)} y ${y}: ${JSON.stringify(run.things.filter(th => blocker(th.kind)).map(th => [th.kind, Math.round(th.x), Math.round(th.y)]))}`);
        }
      }
    }
  }, 120000);
  it('a careful bot rider gets far: 7 of 8 survive three minutes, all pass 5 km', () => {
    let survived = 0;
    for (let seed = 1; seed <= 8; seed++) {
      const run = new Run(seed);
      ride(run, 180);
      if (!run.over) { survived++; expect(run.zone).toBe(3); }
      expect(run.metres).toBeGreaterThan(5000);
    }
    expect(survived).toBeGreaterThanOrEqual(7);
  }, 120000);
  it('riding straight up the middle crashes before long', () => {
    const run = new Run(3);
    for (let t = 0; t < 90 && !run.over; t += DT) run.step(DT, 0);
    expect(run.over).toBe(true);
    expect(run.drain().some(e => e.type === 'crash')).toBe(true);
  });
  it('speed rises and then caps', () => {
    const run = new Run(1);
    expect(run.speed).toBe(380);
    run.t = 1000;
    expect(run.speed).toBe(860);
  });
});

describe('pickups and bumps', () => {
  it('parcels add points, a helmet saves one crash', () => {
    const run = new Run(5);
    run.things = [{ id: 1, kind: 'parcel', x: run.x, y: PLAYER_Y, w: 30, h: 30, drive: 0, tint: 0 }];
    run.step(0.001, 0);
    expect(run.parcels).toBe(1);
    expect(run.bonus).toBe(25);
    run.helmet = true;
    run.things = [{ id: 2, kind: 'car', x: run.x, y: PLAYER_Y, w: 52, h: 92, drive: 0, tint: 0 }];
    run.step(0.001, 0);
    expect(run.over).toBe(false);
    expect(run.helmet).toBe(false);
    expect(run.invuln).toBeGreaterThan(1);
    run.invuln = 0;
    run.things = [{ id: 3, kind: 'cone', x: run.x, y: PLAYER_Y, w: 26, h: 26, drive: 0, tint: 0 }];
    run.step(0.001, 0);
    expect(run.over).toBe(true);
  });
  it('puddles make steering slippery for a moment', () => {
    const a = new Run(6), b = new Run(6);
    b.things = [{ id: 1, kind: 'puddle', x: b.x, y: PLAYER_Y, w: 60, h: 40, drive: 0, tint: 0 }];
    b.step(0.001, 0); a.step(0.001, 0);
    expect(b.skid).toBeGreaterThan(0);
    b.things = []; a.things = [];
    for (let i = 0; i < 6; i++) { a.step(DT, 1); b.step(DT, 1); }
    expect(b.x - 180).toBeLessThan((a.x - 180) / 2);
  });
  it('the scooter stays on the road', () => {
    const run = new Run(7);
    run.things = [];
    for (let i = 0; i < 120; i++) { run.step(DT, -1); run.things = []; }
    expect(run.x).toBeGreaterThan(10);
  });
});

describe('turbo', () => {
  const thing = (kind: 'parcel' | 'car' | 'puddle', run: Run, id: number) => ({ id, kind, x: run.x, y: PLAYER_Y, w: 40, h: 40, drive: 0, tint: 0 });
  it('five parcels fill it, it fires once, and more parcels are not lost points', () => {
    const run = new Run(5); expect(run.boost()).toBe(false);
    for (let i = 0; i < TURBO_PARCELS + 1; i++) { run.things = [thing('parcel', run, i)]; run.step(0.001, 0); }
    expect(run.fuel).toBe(TURBO_PARCELS); expect(run.bonus).toBe(25 * (TURBO_PARCELS + 1)); expect(run.drain().filter(e => e.type === 'ready').length).toBe(1);
    expect(run.boost()).toBe(true); expect(run.fuel).toBe(0); expect(run.boost()).toBe(false);
  });
  it('is faster, knocks things flying without points, ignores puddles, and ends with a moment of safety', () => {
    const run = new Run(5); run.fuel = TURBO_PARCELS; const v = run.speed; run.boost(); expect(run.speed / v).toBeCloseTo(1.5, 5);
    run.things = [thing('car', run, 1), thing('puddle', run, 2)]; run.step(0.001, 0);
    expect(run.over).toBe(false); expect(run.smashed).toBe(1); expect(run.bonus).toBe(0); expect(run.skid).toBe(0);
    for (let t = 0; t < TURBO_TIME; t += DT) { run.things = []; run.step(DT, 0); }
    expect(run.turbo).toBe(0); expect(run.invuln).toBeGreaterThan(0.5); expect(run.speed).toBe(run.pace);
  });
  it('a ride without it is just as it was', () => { const a = new Run(9), b = new Run(9); for (let i = 0; i < 600; i++) { a.step(DT, 0); b.step(DT, 0); } expect(a.pace).toBe(a.speed); expect(a.dist).toBe(b.dist); });
});
