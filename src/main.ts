import './style.css';
import { LANES, LANE_W, PLAYER_H, PLAYER_W, PLAYER_Y, ROAD, Run, TURBO_PARCELS, TURBO_TIME, VIEW, ZONES, ZONE_LEN, type Thing } from './engine';
import { getPrefs, resetParcels, setMusic, setRide, setSfx, sfx, unlock } from './audio';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const cv = $<HTMLCanvasElement>('scene');
const g = cv.getContext('2d')!;
const best = {
  get score() { return Number(localStorage.getItem('traffic-dodge.best') || 0); },
  set score(v: number) { localStorage.setItem('traffic-dodge.best', String(v)); },
  get metres() { return Number(localStorage.getItem('traffic-dodge.bestM') || 0); },
  set metres(v: number) { localStorage.setItem('traffic-dodge.bestM', String(v)); },
};

let run = new Run(1);
let state: 'menu' | 'ride' | 'paused' | 'over' = 'menu';
let steerKeys = { l: false, r: false };
let touchSteer = 0;
let last = performance.now();
let shake = 0, near = 0, flash = 0;
const pops: { x: number; y: number; text: string; t: number }[] = [];
const flung: { th: Thing; vx: number; vy: number; spin: number; a: number; t: number }[] = [];   // knocked flying by the turbo
let smashes = 0;
let W = 0, H = 0, S = 1, ox = 0, oy = 0, dpr = 1;

function resize() {
  dpr = Math.min(2, devicePixelRatio || 1);
  W = innerWidth; H = innerHeight;
  cv.width = W * dpr; cv.height = H * dpr;
  cv.style.width = `${W}px`; cv.style.height = `${H}px`;
  S = Math.min(W / (ROAD + 150), H / 700);
  ox = (W - ROAD * S) / 2;
  oy = H - (VIEW + 20) * S;  // the bottom of the screen shows a little behind the scooter
}
addEventListener('resize', resize); resize();
const sx = (x: number) => ox + x * S;
const sy = (y: number) => oy + y * S;

// ---------- colours by time of day ----------
type RGB = [number, number, number];
const mix = (a: RGB, b: RGB, t: number): RGB => [0, 1, 2].map(i => a[i] + (b[i] - a[i]) * t) as RGB;
const css = (c: RGB, a = 1) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;
const SKY: { tint: RGB; dark: number }[] = [
  { tint: [255, 255, 255], dark: 0 }, { tint: [255, 236, 200], dark: 0.04 },
  { tint: [255, 170, 120], dark: 0.18 }, { tint: [70, 90, 160], dark: 0.55 },
];
function light() {
  const m = Math.max(0, run.metres) / ZONE_LEN;
  const z = Math.min(ZONES.length - 1, Math.floor(m));
  const f = z >= ZONES.length - 1 ? 0 : Math.max(0, (m - z - 0.8) / 0.2); // blend in the last 20% of a zone
  const a = SKY[z], b = SKY[Math.min(ZONES.length - 1, z + 1)];
  return { tint: mix(a.tint, b.tint, f), dark: a.dark + (b.dark - a.dark) * f };
}

const CAR_COLORS = ['#e8453c', '#3f8fe0', '#f2b02a', '#45a862', '#8e5cd6', '#eceff4'];
function rr(x: number, y: number, w: number, h: number, r: number) { g.beginPath(); g.roundRect(x, y, w, h, r); }

function drawSides(scroll: number) {
  // grass + pavements on both sides, houses and trees scrolling past
  g.fillStyle = '#7cbf5a'; g.fillRect(0, 0, W, H);
  g.fillStyle = '#c9c4b8'; g.fillRect(sx(-34), 0, 34 * S, H); g.fillRect(sx(ROAD), 0, 34 * S, H);
  g.fillStyle = '#b0aa9c';
  for (let y = -(scroll % 60); y < H / S; y += 60) { g.fillRect(sx(-34), sy(y - oy / S), 34 * S, 2 * S); g.fillRect(sx(ROAD), sy(y - oy / S), 34 * S, 2 * S); }
  const step = 210, first = Math.floor((scroll - 400) / step);
  const top = -oy / S - 200;
  for (let k = first; k < first + 12; k++) {
    const y = (scroll - k * step) - 400 + VIEW;  // world y on screen
    if (y < top || y > VIEW + 300) continue;
    for (const side of [-1, 1]) {
      const h = ((k * 7919 + (side > 0 ? 13 : 0)) >>> 0) % 5;
      const x = side < 0 ? -34 - 30 - 70 : ROAD + 34 + 30;
      if (h < 3) {
        // a roof seen from above: two slopes, a ridge, tiles, a chimney and a path to the pavement
        const [lit, dim] = [['#c8664a', '#a34c36'], ['#5d78ab', '#465d8a'], ['#8a6250', '#694738']][h];
        const rw = 78, rh = 104;
        g.fillStyle = 'rgba(0,0,0,.18)'; rr(sx(x + 1), sy(y + 8), rw * S, rh * S, 4 * S); g.fill();
        g.fillStyle = '#d9d2c2'; g.fillRect(sx(side < 0 ? x + rw - 4 : x - 34), sy(y + 46), 34 * S, 12 * S);
        g.fillStyle = side < 0 ? dim : lit; rr(sx(x - 4), sy(y), rw * S, rh * S, 4 * S); g.fill();
        g.fillStyle = side < 0 ? lit : dim; g.fillRect(sx(x - 4 + rw / 2), sy(y), rw / 2 * S, rh * S);
        g.fillStyle = 'rgba(0,0,0,.1)'; for (let q = 13; q < rh; q += 13) g.fillRect(sx(x - 4), sy(y + q), rw * S, 1.5 * S);
        g.fillStyle = 'rgba(255,255,255,.35)'; g.fillRect(sx(x - 5 + rw / 2), sy(y), 3 * S, rh * S);
        g.fillStyle = '#7d4a3c'; g.fillRect(sx(x + 8), sy(y + 18), 12 * S, 12 * S); g.fillStyle = '#3a2620'; g.fillRect(sx(x + 11), sy(y + 21), 6 * S, 6 * S);
      } else {
        g.fillStyle = '#4e9a4a'; g.beginPath(); g.arc(sx(x + 35), sy(y + 50), 30 * S, 0, 7); g.fill();
        g.fillStyle = '#3f8a3c'; g.beginPath(); g.arc(sx(x + 28), sy(y + 44), 16 * S, 0, 7); g.fill();
      }
    }
  }
}
function drawRoad(scroll: number) {
  g.fillStyle = '#4a4e57'; g.fillRect(sx(0), 0, ROAD * S, H);
  g.fillStyle = '#e8e8e8'; g.fillRect(sx(0), 0, 3 * S, H); g.fillRect(sx(ROAD - 3), 0, 3 * S, H);
  g.fillStyle = 'rgba(255,255,255,.75)';
  const dash = 60, gap = 50, off = scroll % (dash + gap);
  for (let l = 1; l < LANES; l++) {
    for (let y = -oy / S - 120 + off; y < VIEW + 60; y += dash + gap) g.fillRect(sx(l * LANE_W - 2), sy(y), 4 * S, dash * S);
  }
}
function drawThing(th: Thing, night: number) {
  const x = sx(th.x - th.w / 2), y = sy(th.y - th.h / 2), w = th.w * S, h = th.h * S;
  switch (th.kind) {
    case 'car': case 'van': {
      g.fillStyle = 'rgba(0,0,0,.25)'; rr(x + 3 * S, y + 5 * S, w, h, 10 * S); g.fill();
      g.fillStyle = th.kind === 'van' ? ['#f0f0f0', '#f2b02a', '#3f8fe0'][th.tint % 3] : CAR_COLORS[th.tint];
      rr(x, y, w, h, (th.kind === 'van' ? 8 : 14) * S); g.fill();
      g.fillStyle = 'rgba(30,40,60,.75)';
      if (th.kind === 'car') { rr(x + 7 * S, y + 16 * S, w - 14 * S, 20 * S, 5 * S); g.fill(); rr(x + 8 * S, y + h - 30 * S, w - 16 * S, 14 * S, 4 * S); g.fill(); g.fillStyle = 'rgba(255,255,255,.2)'; rr(x + 10 * S, y + 40 * S, w - 20 * S, h - 74 * S, 6 * S); g.fill(); }
      else { rr(x + 7 * S, y + 12 * S, w - 14 * S, 18 * S, 4 * S); g.fill(); g.fillStyle = 'rgba(0,0,0,.12)'; g.fillRect(x + 6 * S, y + 40 * S, w - 12 * S, h - 50 * S); }
      // tail lights (we ride behind them)
      g.fillStyle = night > 0.2 ? '#ff4040' : '#c0302a';
      g.fillRect(x + 6 * S, y + h - 6 * S, 12 * S, 4 * S); g.fillRect(x + w - 18 * S, y + h - 6 * S, 12 * S, 4 * S);
      if (night > 0.2) { g.fillStyle = `rgba(255,60,60,${0.35 * night})`; g.beginPath(); g.ellipse(x + w / 2, y + h + 6 * S, w * 0.6, 12 * S, 0, 0, 7); g.fill(); }
      break;
    }
    case 'cone': {
      g.fillStyle = 'rgba(0,0,0,.2)'; g.beginPath(); g.arc(sx(th.x) + 2 * S, sy(th.y) + 3 * S, 14 * S, 0, 7); g.fill();
      g.fillStyle = '#ff7a1a'; g.beginPath(); g.arc(sx(th.x), sy(th.y), 14 * S, 0, 7); g.fill();
      g.strokeStyle = '#fff'; g.lineWidth = 3 * S; g.beginPath(); g.arc(sx(th.x), sy(th.y), 8 * S, 0, 7); g.stroke();
      g.fillStyle = '#ff9a4a'; g.beginPath(); g.arc(sx(th.x), sy(th.y), 4 * S, 0, 7); g.fill();
      break;
    }
    case 'puddle': {
      g.fillStyle = 'rgba(90,150,220,.75)'; g.beginPath(); g.ellipse(sx(th.x), sy(th.y), 31 * S, 20 * S, 0, 0, 7); g.fill();
      g.fillStyle = 'rgba(200,230,255,.6)'; g.beginPath(); g.ellipse(sx(th.x - 8), sy(th.y - 6), 10 * S, 4 * S, -0.3, 0, 7); g.fill();
      break;
    }
    case 'parcel': {
      const bob = Math.sin(run.t * 6 + th.id) * 2 * S;
      g.fillStyle = 'rgba(0,0,0,.2)'; g.fillRect(x + 3 * S, y + 4 * S, w, h);
      g.fillStyle = '#c98a4a'; rr(x, y + bob, w, h, 4 * S); g.fill();
      g.fillStyle = '#f4e3b5'; g.fillRect(x + w / 2 - 3 * S, y + bob, 6 * S, h); g.fillRect(x, y + bob + h / 2 - 3 * S, w, 6 * S);
      g.strokeStyle = 'rgba(255,255,255,.8)'; g.lineWidth = 2 * S; rr(x - 3 * S, y - 3 * S + bob, w + 6 * S, h + 6 * S, 6 * S); g.stroke();
      break;
    }
    case 'helmet': {
      const bob = Math.sin(run.t * 5) * 2 * S;
      g.fillStyle = 'rgba(255,255,255,.35)'; g.beginPath(); g.arc(sx(th.x), sy(th.y) + bob, 22 * S, 0, 7); g.fill();
      g.fillStyle = '#e8453c'; g.beginPath(); g.arc(sx(th.x), sy(th.y) + bob, 15 * S, Math.PI, 0); g.lineTo(sx(th.x + 15), sy(th.y + 5) + bob); g.lineTo(sx(th.x - 15), sy(th.y + 5) + bob); g.fill();
      g.fillStyle = '#ffd25a'; g.fillRect(sx(th.x - 3), sy(th.y - 14) + bob, 6 * S, 18 * S);
      break;
    }
  }
}
function drawFlung(night: number) {
  for (const f of flung) { g.save(); g.translate(sx(f.th.x), sy(f.th.y)); g.rotate(f.a); const k = 1 + Math.sin(Math.min(1, f.t / 0.9) * Math.PI) * 0.45; g.scale(k, k); g.globalAlpha = Math.max(0, Math.min(1, 2.4 - f.t * 2)); g.translate(-sx(f.th.x), -sy(f.th.y)); drawThing(f.th, night); g.restore(); }
}
function drawScooter(night: number) {
  const x = sx(run.x), y = sy(PLAYER_Y);
  if (run.turbo > 0) {   // flames behind, a bow wave in front
    const f = Math.min(1, run.turbo / 0.4);
    for (const [w, l, c] of [[13, 74, '#ff5a2a'], [9, 52, '#ffb02a'], [5, 30, '#fff3b0']] as const) { const q = l * f * (0.85 + Math.random() * 0.3); g.fillStyle = c; g.beginPath(); g.moveTo(x - w * S, y + 24 * S); g.quadraticCurveTo(x - w * 0.6 * S, y + (24 + q * 0.6) * S, x, y + (24 + q) * S); g.quadraticCurveTo(x + w * 0.6 * S, y + (24 + q * 0.6) * S, x + w * S, y + 24 * S); g.fill(); }
    g.strokeStyle = `rgba(255,240,170,${0.85 * f})`; g.lineWidth = 5 * S; g.lineCap = 'round'; g.beginPath(); g.arc(x, y + 4 * S, 44 * S, -Math.PI * 0.86, -Math.PI * 0.14); g.stroke();
  }
  const tilt = run.vx / 470 * 0.18;
  g.save(); g.translate(x, y); g.rotate(tilt);
  if (run.invuln > 0 && Math.floor(run.invuln * 10) % 2 === 0) g.globalAlpha = 0.45;
  if (night > 0.2) { // headlight
    const grad = g.createRadialGradient(0, -40 * S, 4, 0, -170 * S, 150 * S);
    grad.addColorStop(0, `rgba(255,245,200,${0.45 * night})`); grad.addColorStop(1, 'rgba(255,245,200,0)');
    g.fillStyle = grad; g.beginPath(); g.moveTo(-8 * S, -30 * S); g.lineTo(-70 * S, -260 * S); g.lineTo(70 * S, -260 * S); g.lineTo(8 * S, -30 * S); g.fill();
  }
  const w = PLAYER_W * S, h = PLAYER_H * S;
  g.fillStyle = 'rgba(0,0,0,.25)'; rr(-w / 2 + 3 * S, -h / 2 + 4 * S, w, h, 10 * S); g.fill();
  g.fillStyle = '#222'; rr(-5 * S, -h / 2 - 2 * S, 10 * S, 14 * S, 4 * S); g.fill(); rr(-5 * S, h / 2 - 12 * S, 10 * S, 14 * S, 4 * S); g.fill();
  g.fillStyle = '#2bb3a8'; rr(-w / 2 + 3 * S, -h / 2 + 6 * S, w - 6 * S, h - 12 * S, 9 * S); g.fill();
  g.fillStyle = '#333'; g.fillRect(-w / 2 - 2 * S, -h / 2 + 10 * S, w + 4 * S, 4 * S);  // handlebars
  g.fillStyle = '#ffcc3a'; rr(-12 * S, 6 * S, 24 * S, 20 * S, 3 * S); g.fill();         // delivery box
  g.fillStyle = '#c98a4a'; g.fillRect(-12 * S, 14 * S, 24 * S, 3 * S);
  for (let i = 0; i < run.fuel; i++) { g.fillStyle = i % 2 ? '#b97a3c' : '#d79a55'; g.strokeStyle = 'rgba(60,30,10,.5)'; g.lineWidth = 1; rr((-10 + (i % 2) * 2) * S, (18 - i * 4) * S, 18 * S, 10 * S, 2 * S); g.fill(); g.stroke(); }   // the parcels you're carrying
  g.fillStyle = run.helmet ? '#e8453c' : '#f4c9a0'; g.beginPath(); g.arc(0, -4 * S, 9 * S, 0, 7); g.fill();  // rider
  if (run.helmet) { g.fillStyle = '#ffd25a'; g.fillRect(-2 * S, -13 * S, 4 * S, 12 * S); }
  else { g.fillStyle = '#5a3a2a'; g.beginPath(); g.arc(0, -2 * S, 8 * S, 0.1, Math.PI - 0.1); g.fill(); }
  g.restore();
  if (run.helmet) { g.strokeStyle = 'rgba(255,90,90,.55)'; g.lineWidth = 2 * S; g.beginPath(); g.arc(x, y, 36 * S, 0, 7); g.stroke(); }
  if (run.skid > 0) { g.fillStyle = 'rgba(160,200,255,.6)'; for (let i = 0; i < 4; i++) { g.beginPath(); g.arc(x + (Math.random() - 0.5) * 30 * S, y + 30 * S + Math.random() * 10 * S, 3 * S, 0, 7); g.fill(); } }
}

function draw() {
  const L = light();
  const scroll = run.dist;
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.save();
  if (shake > 0) g.translate((Math.random() - 0.5) * shake * 14, (Math.random() - 0.5) * shake * 14);
  drawSides(scroll);
  drawRoad(scroll);
  const night = L.dark > 0.3 ? (L.dark - 0.3) / 0.25 : 0;
  const shade = (k: number) => {
    if (L.dark <= 0 && L.tint[2] >= 250) return;
    g.globalCompositeOperation = 'multiply'; g.fillStyle = css(mix([255, 255, 255], L.tint, k)); g.fillRect(-20, -20, W + 40, H + 40);
    g.globalCompositeOperation = 'source-over';
    if (L.dark > 0) { g.fillStyle = `rgba(10,14,40,${L.dark * k})`; g.fillRect(-20, -20, W + 40, H + 40); }
  };
  // the street takes the full time-of-day tint...
  shade(1);
  // ...street lamps glow on top of it
  if (night > 0) {
    g.globalCompositeOperation = 'lighter';
    for (let k = Math.floor((scroll - 300) / 420); k < Math.floor((scroll - 300) / 420) + 6; k++) {
      const y = scroll - k * 420 - 300 + VIEW - 200;
      for (const x of [-20, ROAD + 20]) { const gr = g.createRadialGradient(sx(x), sy(y), 1, sx(x), sy(y), 60 * S); gr.addColorStop(0, `rgba(255,220,140,${0.5 * night})`); gr.addColorStop(1, 'rgba(255,220,140,0)'); g.fillStyle = gr; g.fillRect(sx(x) - 60 * S, sy(y) - 60 * S, 120 * S, 120 * S); }
    }
    g.globalCompositeOperation = 'source-over';
  }
  // traffic and pickups are drawn after, with only a light tint, so they stay easy to see at night
  g.save(); g.beginPath(); g.rect(sx(0), 0, ROAD * S, H); g.clip();
  for (const th of run.things) if (th.kind === 'puddle') drawThing(th, night);
  for (const th of run.things) if (th.kind !== 'puddle') drawThing(th, night);
  g.restore();
  if (L.dark > 0) { g.save(); g.beginPath(); g.rect(sx(0), 0, ROAD * S, H); g.clip(); g.fillStyle = `rgba(10,14,40,${L.dark * 0.3})`; g.fillRect(0, 0, W, H); g.restore(); }
  // wind streaks once the scooter gets going
  if (state === 'ride') {
    const rush = Math.max(0, Math.min(1.6, (run.speed - 480) / 380));
    g.fillStyle = `rgba(255,255,255,${0.22 * rush})`;
    for (let i = 0; i < 10; i++) {
      const wx = (i * 137) % ROAD, wy = ((i * 211 + run.dist * 1.7) % (VIEW + 300)) - 200;
      g.fillRect(sx(wx), sy(wy), 2 * S, (40 + 60 * rush) * S);
    }
  }
  drawScooter(night);
  drawFlung(night);
  for (const p of pops) {
    g.globalAlpha = Math.max(0, 1 - p.t / 0.9); g.fillStyle = '#fff'; g.strokeStyle = 'rgba(0,0,0,.5)'; g.lineWidth = 3;
    g.font = `900 ${Math.round(18 * Math.max(0.8, S))}px ui-rounded, system-ui, sans-serif`; g.textAlign = 'center';
    g.strokeText(p.text, sx(p.x), sy(p.y) - p.t * 50); g.fillText(p.text, sx(p.x), sy(p.y) - p.t * 50);
    g.globalAlpha = 1;
  }
  if (flash > 0) { g.fillStyle = `rgba(255,255,255,${flash})`; g.fillRect(0, 0, W, H); }
  g.restore();
}

// ---------- loop ----------
function frame(now: number) {
  requestAnimationFrame(frame);
  const dt = Math.max(0, Math.min(0.05, (now - last) / 1000)); last = now;
  shake = Math.max(0, shake - dt * 2); flash = Math.max(0, flash - dt * 3);
  for (const p of pops) p.t += dt;
  while (pops.length && pops[0].t > 0.9) pops.shift();
  if (state !== 'paused') for (const f of flung) { f.t += dt; f.th.x += f.vx * dt; f.th.y += f.vy * dt; f.a += f.spin * dt; }
  while (flung.length && flung[0].t > 1.2) flung.shift();
  if (state === 'ride') {
    const steer = (steerKeys.r ? 1 : 0) - (steerKeys.l ? 1 : 0) || touchSteer;
    run.step(dt, steer);
    setRide(true, Math.min(1, (run.speed - 380) / 480));
    for (const e of run.drain()) {
      if (e.type === 'parcel') { sfx('parcel'); pops.push({ x: e.x, y: e.y, text: `+${e.points}`, t: 0 }); }
      else if (e.type === 'ready') { sfx('zone'); }
      else if (e.type === 'turbo') { sfx('go'); banner('Turbo!'); learn('turbo'); }
      else if (e.type === 'smash') { sfx('save'); shake = 0.45; smashes++; const s = Math.sign(e.thing.x - run.x) || (run.x < ROAD / 2 ? 1 : -1); flung.push({ th: e.thing, vx: s * (260 + Math.random() * 160), vy: -520 - Math.random() * 200, spin: s * (4 + Math.random() * 5), a: 0, t: 0 }); }
      else if (e.type === 'helmet') { sfx('helmet'); banner('Helmet on!'); }
      else if (e.type === 'save') { sfx('save'); shake = 0.5; banner('Saved by the helmet!'); }
      else if (e.type === 'splash') sfx('splash');
      else if (e.type === 'near') { sfx('near'); near++; pops.push({ x: run.x, y: PLAYER_Y - 40, text: 'Close! +10', t: 0 }); }
      else if (e.type === 'zone') { sfx('zone'); banner(ZONES[e.zone]); }
      else if (e.type === 'crash') crash(e.kind);
    }
    hud();
    if (Math.abs(run.vx) > 100) learn('steer');
  }
  hint();
  draw();
}
requestAnimationFrame(frame);

// tips while you ride, each until you've done it once
const coarse = matchMedia('(pointer: coarse)').matches;
const learned = new Set((localStorage.getItem('traffic-dodge.learned') || '').split(','));
function learn(what: string) { if (!learned.has(what)) { learned.add(what); localStorage.setItem('traffic-dodge.learned', [...learned].filter(Boolean).join()); } }
function hint() {
  let text = '';
  if (state === 'ride') {
    if (!learned.has('steer')) text = coarse ? 'Hold ◀ or ▶ to steer' : 'Steer with ← and →';
    else if (!learned.has('turbo') && run.fuel >= TURBO_PARCELS) text = `${coarse ? 'Tap ⚡' : 'Press Space'} for turbo: smash through anything!`;
    else if (!learned.has('turbo') && run.fuel === 0 && run.metres > 40) text = `${TURBO_PARCELS} parcels fill your turbo`;
  }
  if ($('hint').textContent !== text) $('hint').textContent = text;
  $('hint').hidden = !text;
}
function hud() {
  const full = run.turbo > 0 ? run.turbo / TURBO_TIME : run.fuel / TURBO_PARCELS;
  $('turbo').style.setProperty('--full', `${Math.round(full * 360)}deg`);
  $('turbo').classList.toggle('ready', run.fuel >= TURBO_PARCELS); $('turbo').classList.toggle('going', run.turbo > 0);
  $('turbo-n').textContent = run.turbo > 0 ? '' : run.fuel >= TURBO_PARCELS ? (coarse ? 'Turbo!' : 'Space') : `${run.fuel}/${TURBO_PARCELS}`;
  $('metres').textContent = String(run.metres);
  $('parcels').textContent = String(run.parcels);
  $('score').textContent = String(run.score);
  $('helmet-pill').hidden = !run.helmet;
}
function banner(text: string) { const b = $('banner'); b.textContent = text; b.classList.remove('show'); void b.offsetWidth; b.classList.add('show'); }

function start() {
  run = new Run((Math.random() * 1e9) | 0);
  near = smashes = 0; pops.length = flung.length = 0; resetParcels();
  state = 'ride';
  hideAll();
  $('hud').hidden = false;
  $('touch').hidden = !coarse; $('turbo').hidden = false;
  steerKeys = { l: false, r: false }; touchSteer = 0;
  sfx('go'); banner('Go!');
  last = performance.now();
  hud();
}
function crash(kind: string) {
  state = 'over'; shake = 1; flash = 0.6;
  setRide(false);
  sfx('crash');
  const score = run.score, m = run.metres;
  const prev = best.score, isBest = score > prev;
  if (isBest) best.score = score;
  if (m > best.metres) best.metres = m;
  setTimeout(() => {
    $('end-title').textContent = kind === 'cone' ? 'Bonk! Hit a cone' : kind === 'van' ? 'Bump! Hit a van' : 'Bump! Hit a car';
    $('end-score').textContent = String(score);
    $('end-text').innerHTML = `${m} m · ${run.parcels} parcel${run.parcels === 1 ? '' : 's'} · ${near} close shave${near === 1 ? '' : 's'}${smashes ? ` · ${smashes} smashed` : ''}${run.zone ? ` · reached ${ZONES[run.zone].toLowerCase()}` : ''}<br>` +
      (isBest ? (prev ? `New best! (was ${prev})` : 'First ride!') : `Your best is ${prev}.`);
    if (isBest && prev) sfx('best');
    show('end');
  }, 900);
}
function pause() { if (state !== 'ride') return; state = 'paused'; setRide(false); show('paused'); }
function resume() { if (state !== 'paused') return; state = 'ride'; hideAll(); last = performance.now(); steerKeys = { l: false, r: false }; touchSteer = 0; }

// ---------- overlays ----------
const OVERLAYS = ['menu', 'how', 'paused', 'end'];
const anyOpen = () => OVERLAYS.some(o => !$(o).hidden);
function show(id: string) {
  for (const o of OVERLAYS) $(o).hidden = o !== id;
  if (id === 'end') (document.activeElement as HTMLElement | null)?.blur();
  else ($(id).querySelector('button') as HTMLElement | null)?.focus({ preventScroll: true });
}
function hideAll() { for (const o of OVERLAYS) $(o).hidden = true; }
function syncToggles() {
  const p = getPrefs();
  $('music-btn').setAttribute('aria-pressed', String(p.music)); $('music-btn').textContent = `♪ Music: ${p.music ? 'On' : 'Off'}`;
  $('sfx-btn').setAttribute('aria-pressed', String(p.sfx)); $('sfx-btn').textContent = `🔊 Sound: ${p.sfx ? 'On' : 'Off'}`;
}
function openMenu() {
  state = 'menu'; setRide(false);
  $('hud').hidden = true; $('touch').hidden = true; $('turbo').hidden = true; flung.length = 0;
  run = new Run(7); // a quiet street behind the menu
  $('records').textContent = best.score ? `Best score ${best.score} · farthest ${best.metres} m` : '';
  syncToggles();
  show('menu');
}

const click = (id: string, fn: () => void) => $(id).addEventListener('click', () => { unlock(); sfx('click'); fn(); });
click('play', start);
click('how-btn', () => show('how'));
click('how-close', () => { localStorage.setItem('traffic-dodge.seenHow', '1'); openMenu(); });
click('pause', pause);
click('resume', resume);
click('restart', start);
click('quit', openMenu);
click('end-primary', start);
click('end-secondary', openMenu);
$('music-btn').addEventListener('click', () => { unlock(); setMusic(!getPrefs().music); syncToggles(); });
$('sfx-btn').addEventListener('click', () => { unlock(); setSfx(!getPrefs().sfx); syncToggles(); sfx('click'); });

// keyboard
addEventListener('keydown', e => {
  unlock();
  const k = e.key.toLowerCase();
  if (k === 'arrowleft' || k === 'a') { steerKeys.l = true; if (state === 'ride') e.preventDefault(); }
  if (k === 'arrowright' || k === 'd') { steerKeys.r = true; if (state === 'ride') e.preventDefault(); }
  if (state === 'ride' && (k === ' ' || k === 'arrowup' || k === 'w')) { e.preventDefault(); if (!e.repeat) run.boost(); }
  if (k === 'escape' || k === 'p') {
    if (state === 'ride') return pause();
    if (state === 'paused') return resume();
    if (k === 'escape' && !$('how').hidden) { localStorage.setItem('traffic-dodge.seenHow', '1'); return openMenu(); }
    if (k === 'escape' && !$('end').hidden) return openMenu();
  }
  if (!$('end').hidden && k === 'enter' && document.activeElement === document.body) { e.preventDefault(); $('end-primary').click(); }
});
addEventListener('keyup', e => {
  const k = e.key.toLowerCase();
  if (k === 'arrowleft' || k === 'a') steerKeys.l = false;
  if (k === 'arrowright' || k === 'd') steerKeys.r = false;
});
$('turbo').addEventListener('pointerdown', e => { e.preventDefault(); unlock(); if (state === 'ride') run.boost(); });
// touch / mouse: hold either side of the screen (or the arrow buttons)
const holds = new Map<number, number>();
function updTouch() {
  let v = 0; for (const s of holds.values()) v = s; touchSteer = v;
  $('t-left').classList.toggle('on', touchSteer < 0); $('t-right').classList.toggle('on', touchSteer > 0);
}
cv.addEventListener('pointerdown', e => { unlock(); if (state !== 'ride') return; holds.set(e.pointerId, e.clientX < W / 2 ? -1 : 1); updTouch(); });
for (const [id, s] of [['t-left', -1], ['t-right', 1]] as const) {
  $(id).addEventListener('pointerdown', e => { e.preventDefault(); unlock(); holds.set(e.pointerId, s); updTouch(); });
}
for (const ev of ['pointerup', 'pointercancel']) addEventListener(ev, e => { holds.delete((e as PointerEvent).pointerId); updTouch(); });
addEventListener('pointermove', e => { if (holds.has(e.pointerId) && e.target === cv) { holds.set(e.pointerId, e.clientX < W / 2 ? -1 : 1); updTouch(); } });
document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });
addEventListener('blur', () => pause());

openMenu();

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  addEventListener('load', () => navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).catch(() => {}));
}

(window as unknown as Record<string, unknown>).__dodge = {
  get run() { return run; },
  get state() { return state; },
  start,
};
