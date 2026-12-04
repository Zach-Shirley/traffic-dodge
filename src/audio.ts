// All sound is synthesised with Web Audio: no audio files.
// Music: an original, bouncy synth-pop loop in G major that picks up its beat with your speed.

let ctx: AudioContext | null = null;
let master: GainNode, sfxBus: GainNode, musicBus: GainNode, verb: ConvolverNode;
const KEY = 'traffic-dodge';
const prefs = { music: localStorage.getItem(`${KEY}.music`) !== '0', sfx: localStorage.getItem(`${KEY}.sfx`) !== '0' };
const MUSIC_VOL = 0.32;

function ensure() {
  if (ctx) return ctx;
  const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  if (!AC) return null;
  ctx = new AC();
  master = ctx.createGain(); master.gain.value = 0.85; master.connect(ctx.destination);
  verb = ctx.createConvolver();
  const len = ctx.sampleRate * 2.5, buf = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) { const d = buf.getChannelData(ch); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.5); }
  verb.buffer = buf;
  const wet = ctx.createGain(); wet.gain.value = 0.4; verb.connect(wet).connect(master);
  sfxBus = ctx.createGain(); sfxBus.gain.value = prefs.sfx ? 0.8 : 0; sfxBus.connect(master);
  musicBus = ctx.createGain(); musicBus.gain.value = prefs.music ? MUSIC_VOL : 0; musicBus.connect(master); musicBus.connect(verb);
  return ctx;
}
export function unlock() {
  const c = ensure();
  if (c && c.state === 'suspended') c.resume();
  if (c && !timer) startMusic();
}
export const getPrefs = () => ({ ...prefs });
export function setMusic(on: boolean) {
  prefs.music = on; localStorage.setItem(`${KEY}.music`, on ? '1' : '0');
  if (ctx) musicBus.gain.setTargetAtTime(on ? MUSIC_VOL : 0, ctx.currentTime, 0.1);
}
export function setSfx(on: boolean) {
  prefs.sfx = on; localStorage.setItem(`${KEY}.sfx`, on ? '1' : '0');
  if (ctx) sfxBus.gain.setTargetAtTime(on ? 0.8 : 0, ctx.currentTime, 0.05);
}

const mtof = (m: number) => 440 * 2 ** ((m - 69) / 12);
function tone(bus: AudioNode, t: number, f: number, vol: number, dur: number, type: OscillatorType = 'sine', f2?: number) {
  const c = ctx!;
  const o = c.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, t);
  if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + dur);
  const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.005); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(bus); o.start(t); o.stop(t + dur + 0.05);
}
// music-box tine: sine plus a bright, fast-decaying overtone
function tine(bus: AudioNode, t: number, f: number, vol: number) {
  tone(bus, t, f, vol, 1.4, 'sine');
  tone(bus, t, f * 4.02, vol * 0.25, 0.25, 'sine');
}
function noiseHit(t: number, vol: number, dur: number, freq: number) {
  const c = ctx!;
  const b = c.createBuffer(1, c.sampleRate * dur, c.sampleRate);
  const d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  const n = c.createBufferSource(); n.buffer = b;
  const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = freq;
  const g = c.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  n.connect(f).connect(g).connect(sfxBus); n.start(t);
}

export type Sfx = 'parcel' | 'helmet' | 'save' | 'splash' | 'near' | 'crash' | 'zone' | 'click' | 'best' | 'go';
let parcelRun = 0;
export function sfx(kind: Sfx) {
  const c = ensure(); if (!c || !prefs.sfx) return;
  const t = c.currentTime + 0.005;
  switch (kind) {
    case 'parcel': { const m = 76 + [0, 2, 4, 7, 9, 12][parcelRun++ % 6]; tone(sfxBus, t, mtof(m), 0.07, 0.12, 'square'); tone(sfxBus, t + 0.06, mtof(m + 7), 0.05, 0.14, 'square'); break; }
    case 'helmet': [67, 71, 74, 79].forEach((m, i) => tone(sfxBus, t + i * 0.05, mtof(m), 0.06, 0.12, 'triangle')); break;
    case 'save': tone(sfxBus, t, 900, 0.09, 0.25, 'square', 200); noiseHit(t, 0.1, 0.15, 1800); break;
    case 'splash': noiseHit(t, 0.08, 0.35, 900); tone(sfxBus, t, 500, 0.03, 0.2, 'sine', 180); break;
    case 'near': tone(sfxBus, t, 1300, 0.03, 0.08, 'sine', 1900); break;
    case 'crash': noiseHit(t, 0.22, 0.5, 600); tone(sfxBus, t, 160, 0.16, 0.5, 'sawtooth', 50); tone(sfxBus, t + 0.05, 1200, 0.04, 0.3, 'square', 400); break;
    case 'zone': [79, 83, 86].forEach((m, i) => tine(sfxBus, t + i * 0.08, mtof(m), 0.06)); break;
    case 'best': [79, 83, 86, 91].forEach((m, i) => tine(sfxBus, t + 0.5 + i * 0.1, mtof(m), 0.07)); break;
    case 'go': tone(sfxBus, t, 220, 0.06, 0.3, 'sawtooth', 440); break;
    case 'click': tone(sfxBus, t, mtof(84), 0.04, 0.06, 'square'); break;
  }
}
export function resetParcels() { parcelRun = 0; }

// ---- music: 4/4, sixteenth-note grid, G major; tempo follows riding speed ----
let timer = 0, step = 0, next = 0, bpm = 112, riding = false;
export function setRide(on: boolean, speed01 = 0) { riding = on; bpm = 108 + 28 * speed01; }
// G – Em – C – D
const ROOTS = [43, 40, 36, 38];
const BASS = [0, -1, 12, -1, 0, -1, 12, 7, 0, -1, 12, -1, 0, 7, 12, 7];
const LEAD = [
  [79, -1, 83, -1, 86, -1, 83, 81, 79, -1, -1, -1, 76, -1, 79, -1],
  [76, -1, 79, -1, 83, -1, 81, 79, 76, -1, -1, -1, 74, -1, 76, -1],
  [72, -1, 76, -1, 79, -1, 76, 74, 72, -1, 74, -1, 76, -1, 79, -1],
  [74, -1, 78, -1, 81, -1, 78, 76, 74, -1, -1, -1, 78, -1, 81, -1],
];
function scheduleStep(t: number, s: number) {
  const bar = Math.floor(s / 16) % 4, pos = s % 16, cyc = Math.floor(s / 64);
  const r = ROOTS[bar];
  const b = BASS[pos];
  if (b >= 0) tone(musicBus, t, mtof(r + b), 0.06, 0.14, 'triangle');
  if (pos % 4 === 0) tone(musicBus, t, 120, 0.12, 0.12, 'sine', 45);           // kick
  if (riding && pos % 8 === 4) noiseHit(t, 0.06, 0.1, 1500);                 // snare once riding
  if (riding && pos % 2 === 1) noiseHit(t, 0.012, 0.03, 7000);               // hats
  const n = LEAD[bar][pos];
  if (n > 0 && (riding || cyc % 2 === 1)) tone(musicBus, t, mtof(n), 0.025, 0.16, 'square');
}
function startMusic() {
  const c = ctx!;
  next = c.currentTime + 0.1;
  timer = window.setInterval(() => {
    if (c.state !== 'running') return;
    while (next < c.currentTime + 0.25) { scheduleStep(next, step++); next += 60 / bpm / 4; }
  }, 40);
}
document.addEventListener('visibilitychange', () => {
  if (!ctx) return;
  if (document.hidden) ctx.suspend(); else { ctx.resume(); next = ctx.currentTime + 0.1; }
});
