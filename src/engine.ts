// Traffic Dodge rules: ride a delivery scooter up an endless street. Weave past cars and cones,
// grab parcels, skid through puddles. One bump ends the run, unless you're wearing a helmet.
// Every row of traffic leaves at least one lane open, so there is always a way through.

export const ROAD = 360;           // road width in world units
export const LANES = 4;
export const LANE_W = ROAD / LANES;
export const VIEW = 900;           // how far ahead the player can see
export const PLAYER_Y = 760;       // scooter's distance from the top of the view
export const PLAYER_W = 30, PLAYER_H = 56;

export type Kind = 'car' | 'van' | 'cone' | 'puddle' | 'parcel' | 'helmet';
export interface Thing { id: number; kind: Kind; x: number; y: number; w: number; h: number; drive: number; tint: number }
export type Event =
  | { type: 'parcel'; x: number; y: number; points: number }
  | { type: 'helmet' } | { type: 'splash' } | { type: 'save' }
  | { type: 'near' } | { type: 'crash'; kind: Kind } | { type: 'zone'; zone: number };

export function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => { s ^= s << 13; s >>>= 0; s ^= s >> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
}
const laneX = (l: number) => (l + 0.5) * LANE_W;
export const ZONES = ['Morning', 'Afternoon', 'Sunset', 'Night'];
export const ZONE_LEN = 1500;      // metres per time-of-day

export class Run {
  x = laneX(1);       // start in the lane the first rows leave open
  vx = 0;
  things: Thing[] = [];
  t = 0;
  dist = 0;            // world units travelled (10 units = 1 m)
  parcels = 0;
  bonus = 0;
  helmet = false;
  invuln = 0;
  skid = 0;
  over = false;
  events: Event[] = [];
  private r: () => number;
  private id = 0;
  private nextRow = 120;     // distance at which the next row spawns (at the top of the view)
  private safe = 1;          // the lane every row leaves open
  private oldSafe = 1;
  private transitionUntil = 0;
  private nearIds = new Set<number>();

  constructor(seed = Date.now()) { this.r = rng(seed); }

  get speed() { return Math.min(860, 380 + 6 * this.t); }
  get metres() { return Math.floor(this.dist / 10); }
  get score() { return this.metres + this.bonus; }
  get zone() { return Math.min(ZONES.length - 1, Math.floor(this.metres / ZONE_LEN)); }

  /** steer: -1 left, 0 straight, 1 right */
  step(dt: number, steer: number) {
    if (this.over) return;
    const zoneBefore = this.zone;
    this.t += dt;
    const v = this.speed;
    this.dist += v * dt;
    // steering: quick, but slippery in a puddle
    const top = 470, acc = this.skid > 0 ? 500 : 4200;
    const target = steer * top;
    const dv = target - this.vx;
    this.vx += Math.sign(dv) * Math.min(Math.abs(dv), acc * dt);
    this.x = Math.max(PLAYER_W / 2 + 4, Math.min(ROAD - PLAYER_W / 2 - 4, this.x + this.vx * dt));
    if (this.x <= PLAYER_W / 2 + 4 || this.x >= ROAD - PLAYER_W / 2 - 4) this.vx = 0;
    this.skid = Math.max(0, this.skid - dt);
    this.invuln = Math.max(0, this.invuln - dt);

    for (const th of this.things) th.y += (v - th.drive) * dt;
    this.things = this.things.filter(th => th.y - th.h / 2 < VIEW + 40);
    while (this.dist >= this.nextRow) this.spawnRow();
    this.collide();
    if (this.zone !== zoneBefore) this.events.push({ type: 'zone', zone: this.zone });
  }

  private add(kind: Kind, lane: number, y: number, extra: Partial<Thing> = {}) {
    const size: Record<Kind, [number, number]> = { car: [70, 104], van: [74, 138], cone: [28, 28], puddle: [62, 40], parcel: [30, 30], helmet: [30, 30] };
    const [w, h] = size[kind];
    const drive = kind === 'car' || kind === 'van' ? 0.12 : 0;   // slow enough that cones never catch up with them
    this.things.push({ id: ++this.id, kind, x: laneX(lane) + (extra.x ?? 0), y, w, h, drive: drive * this.speed, tint: Math.floor(this.r() * 6) });
  }

  private spawnRow() {
    const v = this.speed;
    const r = this.r;
    // now and then the safe lane drifts one lane over, with both lanes open for a while
    if (this.dist > this.transitionUntil && r() < 0.35) {
      this.oldSafe = this.safe;
      this.safe = Math.max(0, Math.min(LANES - 1, this.safe + (r() < 0.5 ? -1 : 1)));
      this.transitionUntil = this.dist + 1200;
    }
    const open = new Set([this.safe]);
    if (this.dist < this.transitionUntil) open.add(this.oldSafe);
    const y = -320;   // well above the view, so nothing pops in on tall screens
    const blockable = [...Array(LANES).keys()].filter(l => !open.has(l));
    const heat = Math.min(1, this.t / 100);
    const nBlock = Math.min(blockable.length, r() < 0.25 + 0.5 * heat ? 2 : 1);
    const shuffled = blockable.sort(() => r() - 0.5);
    const blocked = shuffled.slice(0, nBlock);
    const useCars = r() < 0.6;
    for (const l of blocked) {
      if (useCars) this.add(r() < 0.25 ? 'van' : 'car', l, y - r() * 30);
      else { this.add('cone', l, y, { x: -21 }); this.add('cone', l, y, { x: 21 }); }
    }
    // goodies and puddles in the lanes that are left
    const free = [...Array(LANES).keys()].filter(l => !blocked.includes(l));
    if (r() < 0.55) {
      const l = free[Math.floor(r() * free.length)];
      // parcels prefer the risky lanes next to traffic
      this.add('parcel', l, y - 60 - r() * 80);
    }
    if (r() < 0.22) this.add('puddle', free[Math.floor(r() * free.length)], y - 180);
    if (!this.helmet && r() < 0.035) this.add('helmet', free[Math.floor(r() * free.length)], y - 120);
    // spacing grows with speed so there is time to change lanes
    this.nextRow += Math.max(320, v * 0.74) * (0.92 + r() * 0.25);
  }

  private collide() {
    const px = this.x, py = PLAYER_Y;
    for (const th of [...this.things]) {
      const dx = Math.abs(th.x - px), dy = Math.abs(th.y - py);
      const hitX = dx < (th.w + PLAYER_W) / 2 - 2, hitY = dy < (th.h + PLAYER_H) / 2 - 6;
      if (hitX && hitY) {
        if (th.kind === 'parcel') {
          this.parcels++; const points = 25; this.bonus += points;
          this.events.push({ type: 'parcel', x: th.x, y: th.y, points });
          this.things.splice(this.things.indexOf(th), 1);
        } else if (th.kind === 'helmet') {
          this.helmet = true; this.events.push({ type: 'helmet' });
          this.things.splice(this.things.indexOf(th), 1);
        } else if (th.kind === 'puddle') {
          if (this.skid <= 0) this.events.push({ type: 'splash' });
          this.skid = 0.7;
        } else if (this.invuln <= 0) {
          if (this.helmet) {
            this.helmet = false; this.invuln = 1.4; this.events.push({ type: 'save' });
            this.things.splice(this.things.indexOf(th), 1);
          } else {
            this.over = true; this.events.push({ type: 'crash', kind: th.kind }); return;
          }
        }
      } else if ((th.kind === 'car' || th.kind === 'van') && dy < th.h / 2 + PLAYER_H / 2 && dx < (th.w + PLAYER_W) / 2 + 42 && !this.nearIds.has(th.id)) {
        // close shave bonus
        this.nearIds.add(th.id); this.bonus += 10; this.events.push({ type: 'near' });
      }
    }
  }

  drain() { const e = this.events; this.events = []; return e; }
}
