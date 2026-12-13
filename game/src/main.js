// Lantern Pier — A Dusk Fishing Day.
// An original canvas fishing game: cast from a lantern-lit pier at golden
// hour, read the bobber, strike on the bite, then win the reeling duel by
// keeping line tension in the green while the fish fights back. Sell the
// day's catch, fill the journal, and upgrade rod, line, bait and lure.
//
// Plain static files, no network, no assets: every pixel is drawn here and
// every sound is synthesized in audio.js. Deterministic screenshot staging
// lives behind ?shot=start|play|catch|log&seed=7.

import { SPECIES, rarityOf, rollSpecies, rollSpecimen } from './fish.js';
import { sfx, startAmbient, setMuted, isMuted } from './audio.js';

const W = 1280, H = 800;
const HORIZON = 428;              // where sky meets lake
const DECK_Y = 566;               // pier deck surface
const ANGLER = { x: 318, y: DECK_Y };
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');

function fitCanvas() {
  const s = Math.min(window.innerWidth / W, window.innerHeight / H);
  canvas.style.width = `${Math.floor(W * s)}px`;
  canvas.style.height = `${Math.floor(H * s)}px`;
}
window.addEventListener('resize', fitCanvas);
fitCanvas();

// --- deterministic RNG (seeded for screenshot staging) -----------------------
const params = new URLSearchParams(location.search);
const SHOT = params.get('shot');
let seed = (parseInt(params.get('seed') || '7', 10) || 7) >>> 0;
function rng() {
  seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const rand = (a, b) => a + rng() * (b - a);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const TAU = Math.PI * 2;

// --- persistent save ----------------------------------------------------------
const SAVE_KEY = 'lantern-pier-save-v1';
const save = (() => {
  try { return JSON.parse(localStorage.getItem(SAVE_KEY)) || {}; } catch { return {}; }
})();
save.coins = save.coins ?? 40;
save.upgrades = save.upgrades ?? { rod: 0, line: 0, bait: 0, lure: 0 };
save.journal = save.journal ?? {};        // species id -> {count, bestKg, totalCoins}
save.bestDay = save.bestDay ?? null;      // {catches, coins, kg}
function persist() { try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch { /* private mode */ } }

const UPGRADES = [
  { id: 'rod',  name: 'Bamboo Rod → Carbon Rod', icon: '🎣', max: 3, costs: [60, 140, 300],
    blurb: ['Cast 12% farther, steadier aim', 'Cast 25% farther, sweet spot grows', 'Cast 40% farther, feather-light'] },
  { id: 'line', name: 'Silk Line → Braided Line', icon: '🧵', max: 3, costs: [50, 120, 260],
    blurb: ['Tension green zone widens', 'Big fish tire 20% faster', 'Nearly unbreakable in the red'] },
  { id: 'bait', name: 'Worms → Glow Bait', icon: '🪱', max: 3, costs: [45, 110, 240],
    blurb: ['Bites come sooner', 'Rare fish notice you', 'The lake practically queues up'] },
  { id: 'lure', name: 'Tin Spoon → Moon Lure', icon: '🌙', max: 3, costs: [55, 130, 280],
    blurb: ['Epic fish get curious', 'Legendary odds double', 'It hums. Fish cannot resist'] },
];
const up = (id) => save.upgrades[id] || 0;
const castReach = () => 1 + up('rod') * 0.13;
const rareBonus = () => up('bait') * 0.35 + up('lure') * 0.55;
const biteSpeed = () => 1 + up('bait') * 0.3;
const greenZone = () => [34, 74 + up('line') * 5];   // tension % window

// --- game state ---------------------------------------------------------------
const QUESTS = [
  { id: 'q1', text: 'Land 5 fish today',        goal: 5,   reward: 40,  test: (g) => g.catches },
  { id: 'q2', text: 'Earn 250 coins of catch',  goal: 250, reward: 60,  test: (g) => g.dayCoins },
  { id: 'q3', text: 'Catch a Rare (★★★+) fish', goal: 1,   reward: 90,  test: (g) => g.bestRarity >= 2 ? 1 : 0 },
  { id: 'q4', text: 'Land 12 fish today',       goal: 12,  reward: 120, test: (g) => g.catches },
];
const G = {
  mode: 'title',            // title | aim | fly | wait | bite | reel | card | dayend
  overlay: null,            // null | log | shop | help | pause
  time: 0,                  // seconds since load (animation clock)
  dayT: 0.32,               // 0 dawn .. 1 dusk; a day lasts ~7 minutes
  day: 1,
  catches: 0, dayCoins: 0, dayKg: 0, casts: 0, bestRarity: -1,
  questsDone: new Set(),
  toast: null,              // {text, sub, t}
  aim: { x: 880, y: 600 },
  charging: false, power: 0, powerDir: 1,
  bobber: null,             // {x,y,vx,vy,landed,rippleT}
  lure: null,               // underwater point the fish watch
  visitor: null,            // {sp, x, y, state, t} fish circling the bobber
  biteT: 0, waitT: 0, nibbleT: 0,
  fight: null,              // reeling duel state
  card: null,               // last caught specimen + timing
  rodBend: 0, rodSwing: 0,
  shake: 0,
  logTab: 'journal',
  mouse: { x: 880, y: 600, down: false },
  keys: {},
  ambientT: 4,
};
const DAY_SECONDS = 420;
const clockText = () => {
  const mins = 6 * 60 + G.dayT * 14 * 60;    // 06:00 .. 20:00
  return `${String(Math.floor(mins / 60)).padStart(2, '0')}:${String(Math.floor(mins % 60)).padStart(2, '0')}`;
};

function toast(text, sub = '') { G.toast = { text, sub, t: 0 }; }

// Ambient life: cruising fish shadows, dragonflies, fireflies, ripples.
const shadows = Array.from({ length: 9 }, (_, i) => ({
  x: rand(480, 1240), y: rand(HORIZON + 46, 748), sp: SPECIES[i % 8],
  dir: rng() < .5 ? 1 : -1, speed: rand(9, 30), phase: rand(0, TAU), size: rand(.5, 1.15),
}));
const dragonflies = Array.from({ length: 5 }, () => ({
  x: rand(500, 1200), y: rand(380, 520), phase: rand(0, TAU), hue: [190, 150, 320, 45, 265][Math.floor(rand(0, 5))],
}));
const fireflies = Array.from({ length: 26 }, () => ({
  x: rand(20, 1260), y: rand(300, 640), phase: rand(0, TAU), speed: rand(.2, .7),
}));
const stars = Array.from({ length: 90 }, () => ({ x: rand(0, W), y: rand(0, 300), r: rand(.6, 1.8), p: rand(0, TAU) }));
const clouds = Array.from({ length: 7 }, (_, i) => ({
  x: rand(-100, W), y: 46 + i * 34 + rand(-12, 12), s: rand(.7, 1.7), v: rand(2, 6),
}));
const particles = [];       // splashes, sparkles, coin bursts
const ripples = [];         // expanding rings on the water
function burst(x, y, n, color, speed = 130, grav = 320, size = 3) {
  for (let i = 0; i < n; i++) {
    const a = rand(-Math.PI, 0), v = rand(speed * .3, speed);
    particles.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, t: 0, life: rand(.4, .9), color, grav, size: rand(1.4, size) });
  }
}
function ripple(x, y, big = 1) { ripples.push({ x, y, t: 0, big }); }

// --- colour helpers -----------------------------------------------------------
function hexRgb(h) { const n = parseInt(h.slice(1), 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; }
function mix(a, b, t) {
  const A = hexRgb(a), B = hexRgb(b);
  return `rgb(${A.map((v, i) => Math.round(lerp(v, B[i], t))).join(',')})`;
}
function roundRect(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
function panel(x, y, w, h, alpha = .88) {
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,.45)'; ctx.shadowBlur = 24; ctx.shadowOffsetY = 8;
  roundRect(x, y, w, h, 18);
  ctx.fillStyle = `rgba(24,20,48,${alpha})`; ctx.fill();
  ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
  ctx.strokeStyle = 'rgba(255,205,130,.45)'; ctx.lineWidth = 1.6; ctx.stroke();
  roundRect(x + 5, y + 5, w - 10, h - 10, 14);
  ctx.strokeStyle = 'rgba(255,205,130,.16)'; ctx.lineWidth = 1; ctx.stroke();
  ctx.restore();
}
function text(str, x, y, size = 18, color = '#fff3dd', align = 'left', weight = 600, font = 'Georgia, serif') {
  ctx.font = `${weight} ${size}px ${font}`;
  ctx.textAlign = align; ctx.textBaseline = 'middle';
  ctx.fillStyle = color;
  ctx.fillText(str, x, y);
}
function shadowText(str, x, y, size, color, align = 'left', weight = 700) {
  ctx.save();
  ctx.shadowColor = 'rgba(10,6,30,.8)'; ctx.shadowBlur = 6; ctx.shadowOffsetY = 2;
  text(str, x, y, size, color, align, weight);
  ctx.restore();
}

// Sun position/colour follows the day clock: dawn gold -> noon pale -> dusk ember.
function sunState() {
  const t = G.dayT;
  const x = lerp(190, 1050, t);
  const y = HORIZON - Math.sin(Math.PI * clamp(t, 0, 1)) * 300 - 26;
  const warm = 1 - Math.sin(Math.PI * clamp(t, 0, 1));      // 1 at dawn/dusk
  return { x, y, warm, r: 34 + warm * 16 };
}

// --- scene painting -------------------------------------------------------------
function drawSky() {
  const sun = sunState();
  const g = ctx.createLinearGradient(0, 0, 0, HORIZON + 4);
  g.addColorStop(0, mix('#3a5a9c', '#2c2154', sun.warm));
  g.addColorStop(.45, mix('#7fb2d9', '#7a4a7e', sun.warm));
  g.addColorStop(.78, mix('#f6d9a0', '#e2703a', sun.warm));
  g.addColorStop(1, mix('#ffe9bb', '#ffb36b', sun.warm));
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, HORIZON + 4);

  // early stars as dusk deepens
  if (sun.warm > .45) {
    for (const s of stars) {
      const a = (sun.warm - .45) * 1.6 * (.5 + .5 * Math.sin(G.time * 1.7 + s.p));
      ctx.fillStyle = `rgba(255,246,220,${clamp(a, 0, .9)})`;
      ctx.beginPath(); ctx.arc(s.x, s.y, s.r, 0, TAU); ctx.fill();
    }
  }
  // sun with a soft halo
  const halo = ctx.createRadialGradient(sun.x, sun.y, 0, sun.x, sun.y, 240);
  halo.addColorStop(0, `rgba(255,${Math.round(lerp(240, 170, sun.warm))},120,${.55 + sun.warm * .3})`);
  halo.addColorStop(1, 'rgba(255,170,90,0)');
  ctx.fillStyle = halo; ctx.fillRect(sun.x - 240, sun.y - 240, 480, 480);
  ctx.fillStyle = mix('#fff6d8', '#ffcf7a', sun.warm);
  ctx.beginPath(); ctx.arc(sun.x, sun.y, sun.r, 0, TAU); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,.75)';
  ctx.beginPath(); ctx.arc(sun.x, sun.y, sun.r * .72, 0, TAU); ctx.fill();

  // crescent moon rising opposite, for the lantern hours
  const mx = 1150, my = 92;
  ctx.save();
  ctx.globalAlpha = .35 + sun.warm * .65;
  ctx.fillStyle = '#fdf6dc';
  ctx.beginPath(); ctx.arc(mx, my, 26, 0, TAU); ctx.fill();
  ctx.globalCompositeOperation = 'destination-out';
  ctx.beginPath(); ctx.arc(mx + 13, my - 7, 22, 0, TAU); ctx.fill();
  ctx.restore();

  // clouds: layered puffs, rim-lit from below
  for (const c of clouds) {
    const cx = ((c.x + G.time * c.v) % (W + 320)) - 160;
    ctx.save(); ctx.translate(cx, c.y); ctx.scale(c.s, c.s * .62);
    const puffs = [[0, 0, 52], [-46, 8, 36], [48, 9, 40], [-18, -16, 34], [24, -13, 30]];
    ctx.fillStyle = mix('#ffffff', '#8a5a8e', sun.warm * .8);
    for (const [px, py, r] of puffs) { ctx.beginPath(); ctx.arc(px, py, r, 0, TAU); ctx.fill(); }
    ctx.fillStyle = `rgba(255,${Math.round(lerp(230, 150, sun.warm))},110,${.35 + sun.warm * .4})`;
    for (const [px, py, r] of puffs) { ctx.beginPath(); ctx.ellipse(px, py + r * .55, r * .92, r * .34, 0, 0, TAU); ctx.fill(); }
    ctx.restore();
  }

  // distant hills, two ridges, and a lighthouse on the far point
  ridge(0, HORIZON, 150, '#4a3a6e', .55, 11);
  ridge(0, HORIZON, 96, '#382a58', .8, 23);
  drawLighthouse(1186, HORIZON - 66);
  // birds heading home
  ctx.strokeStyle = 'rgba(30,22,54,.75)'; ctx.lineWidth = 2.2; ctx.lineCap = 'round';
  for (let i = 0; i < 6; i++) {
    const bx = ((i * 173 + G.time * 14) % (W + 120)) - 60;
    const by = 120 + (i % 3) * 34 + Math.sin(G.time * 1.3 + i * 2) * 7;
    const flap = Math.sin(G.time * 7 + i * 1.7) * 5;
    ctx.beginPath();
    ctx.moveTo(bx - 11, by - flap); ctx.quadraticCurveTo(bx - 4, by + 3, bx, by);
    ctx.quadraticCurveTo(bx + 4, by + 3, bx + 11, by - flap);
    ctx.stroke();
  }
}
function ridge(x0, baseY, height, color, alpha, seedOff) {
  ctx.save(); ctx.globalAlpha = alpha; ctx.fillStyle = color;
  ctx.beginPath(); ctx.moveTo(x0, baseY);
  for (let x = x0; x <= W; x += 32) {
    const y = baseY - height * (0.35 + 0.65 * Math.abs(Math.sin(x * .004 + seedOff) * .7 + Math.sin(x * .011 + seedOff * 2) * .3));
    ctx.lineTo(x, y);
  }
  ctx.lineTo(W, baseY); ctx.closePath(); ctx.fill();
  // pine silhouettes along the ridge
  ctx.fillStyle = color;
  for (let x = 14; x < W; x += 46) {
    const y = baseY - height * (0.35 + 0.65 * Math.abs(Math.sin(x * .004 + seedOff) * .7 + Math.sin(x * .011 + seedOff * 2) * .3));
    const s = 9 + ((x * 7 + seedOff) % 7);
    ctx.beginPath();
    ctx.moveTo(x, y - s * 2.1); ctx.lineTo(x - s * .55, y); ctx.lineTo(x + s * .55, y);
    ctx.closePath(); ctx.fill();
  }
  ctx.restore();
}
function drawLighthouse(x, y) {
  ctx.save(); ctx.translate(x, y);
  // rotating beam
  const a = Math.sin(G.time * .45) * .5 - .25;
  const beam = ctx.createLinearGradient(0, -52, Math.cos(a) * -340, -52 + Math.sin(a) * -340);
  beam.addColorStop(0, 'rgba(255,236,170,.5)'); beam.addColorStop(1, 'rgba(255,236,170,0)');
  ctx.fillStyle = beam;
  ctx.beginPath(); ctx.moveTo(0, -52);
  ctx.lineTo(Math.cos(a - .07) * -350, -52 + Math.sin(a - .07) * -350);
  ctx.lineTo(Math.cos(a + .07) * -350, -52 + Math.sin(a + .07) * -350);
  ctx.closePath(); ctx.fill();
  // tower with stripes
  for (let i = 0; i < 4; i++) {
    ctx.fillStyle = i % 2 ? '#e8e2d4' : '#c94f3d';
    const wTop = 13 - i * 1.4, wBot = 14.5 - i * 1.4;
    ctx.beginPath();
    ctx.moveTo(-wBot, -i * 15); ctx.lineTo(wBot, -i * 15);
    ctx.lineTo(wTop, -(i + 1) * 15); ctx.lineTo(-wTop, -(i + 1) * 15);
    ctx.closePath(); ctx.fill();
  }
  ctx.fillStyle = '#2c2444'; ctx.fillRect(-10, -70, 20, 12);
  ctx.fillStyle = '#ffe9a8'; ctx.fillRect(-6, -67, 12, 7);
  ctx.beginPath(); ctx.moveTo(-12, -70); ctx.lineTo(0, -84); ctx.lineTo(12, -70); ctx.closePath();
  ctx.fillStyle = '#8a3a2e'; ctx.fill();
  ctx.restore();
}

function drawWater() {
  const sun = sunState();
  const g = ctx.createLinearGradient(0, HORIZON, 0, H);
  g.addColorStop(0, mix('#e8a86b', '#b45a6e', sun.warm * .7));
  g.addColorStop(.18, mix('#5a86a8', '#4a4a7e', sun.warm));
  g.addColorStop(.55, mix('#33617e', '#2c3464', sun.warm));
  g.addColorStop(1, mix('#1e4258', '#1a2048', sun.warm));
  ctx.fillStyle = g; ctx.fillRect(0, HORIZON, W, H - HORIZON);

  // sun glitter path
  ctx.save();
  for (let i = 0; i < 130; i++) {
    const yy = HORIZON + 6 + (i / 130) * (H - HORIZON - 16);
    const spread = 26 + (yy - HORIZON) * .55;
    const xx = sun.x + Math.sin(i * 12.9898) * spread + Math.sin(G.time * 2 + i) * 6;
    const len = 8 + (yy - HORIZON) * .09 * (0.6 + 0.4 * Math.sin(i * 3.7 + G.time * 3));
    const a = .1 + .5 * Math.abs(Math.sin(G.time * 2.4 + i * 1.93));
    ctx.strokeStyle = `rgba(255,${Math.round(lerp(230, 170, sun.warm))},110,${a * (1 - (yy - HORIZON) / (H - HORIZON) * .55)})`;
    ctx.lineWidth = 2.2;
    ctx.beginPath(); ctx.moveTo(xx - len / 2, yy); ctx.lineTo(xx + len / 2, yy); ctx.stroke();
  }
  ctx.restore();

  // cruising fish shadows under the surface
  for (const s of shadows) drawFishShape(s.x, s.y, 54 * s.size, s.sp, s.dir, G.time * 6 + s.phase, .34, true);

  // drifting wave lines
  ctx.lineCap = 'round';
  for (let row = 0; row < 15; row++) {
    const y = HORIZON + 18 + row * 24;
    const amp = 1.5 + row * .22;
    ctx.strokeStyle = `rgba(220,238,255,${.05 + row * .012})`;
    ctx.lineWidth = 1.6 + row * .1;
    ctx.beginPath();
    for (let x = 0; x <= W; x += 26) {
      const yy = y + Math.sin(x * .02 + G.time * 1.6 + row * 1.4) * amp;
      x === 0 ? ctx.moveTo(x, yy) : ctx.lineTo(x, yy);
    }
    ctx.stroke();
  }
  // lily pads with one pink bloom, right foreground
  const pads = [[1138, 726, 34], [1196, 756, 26], [1082, 764, 22], [1218, 700, 18], [516, 756, 20], [470, 728, 15]];
  for (const [x, y, r] of pads) {
    const bob = Math.sin(G.time * 1.4 + x) * 2;
    ctx.fillStyle = '#2e6b4f';
    ctx.beginPath(); ctx.ellipse(x, y + bob, r, r * .38, 0, .5, TAU - .5); ctx.lineTo(x, y + bob); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(140,220,170,.5)'; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.ellipse(x, y + bob, r * .66, r * .24, 0, .6, TAU - .6); ctx.stroke();
  }
  const bloomX = 1146, bloomY = 718 + Math.sin(G.time * 1.4 + 1138) * 2;
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU + .4;
    ctx.fillStyle = i % 2 ? '#f2a7c3' : '#f7c3d6';
    ctx.beginPath();
    ctx.ellipse(bloomX + Math.cos(a) * 8, bloomY + Math.sin(a) * 3.4 - 4, 8, 4.6, a, 0, TAU);
    ctx.fill();
  }
  ctx.fillStyle = '#ffd166'; ctx.beginPath(); ctx.arc(bloomX, bloomY - 5, 4, 0, TAU); ctx.fill();

  // ripples
  for (const r of ripples) {
    const p = r.t / 1.6;
    if (p > 1) continue;
    ctx.strokeStyle = `rgba(255,244,214,${(1 - p) * .55})`;
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.ellipse(r.x, r.y, 8 + p * 54 * r.big, (8 + p * 54 * r.big) * .32, 0, 0, TAU); ctx.stroke();
    ctx.beginPath(); ctx.ellipse(r.x, r.y, 4 + p * 30 * r.big, (4 + p * 30 * r.big) * .32, 0, 0, TAU); ctx.stroke();
  }
  // reed beds framing the shallows
  drawReeds(452, H - 6, 9, 150);
  drawReeds(1246, H - 4, 7, 120);
  drawReeds(38, H - 2, 6, 105);
}
function drawReeds(x, baseY, n, height) {
  ctx.save(); ctx.lineCap = 'round';
  for (let i = 0; i < n; i++) {
    const rx = x + (i - n / 2) * 13 + Math.sin(i * 7.3) * 5;
    const h = height * (0.7 + 0.3 * Math.abs(Math.sin(i * 3.1)));
    const sway = Math.sin(G.time * 1.1 + i * 1.3) * 7;
    ctx.strokeStyle = i % 2 ? '#2c5a44' : '#37755a'; ctx.lineWidth = 3.4;
    ctx.beginPath(); ctx.moveTo(rx, baseY);
    ctx.quadraticCurveTo(rx + sway * .4, baseY - h * .6, rx + sway, baseY - h); ctx.stroke();
    if (i % 3 === 0) {   // cattail head
      ctx.strokeStyle = '#6b4a2f'; ctx.lineWidth = 6;
      ctx.beginPath(); ctx.moveTo(rx + sway * .92, baseY - h + 26); ctx.lineTo(rx + sway, baseY - h + 2); ctx.stroke();
    }
  }
  ctx.restore();
}

// Procedural fish: one painter for shadows, the duel, the card and journal.
function drawFishShape(x, y, len, sp, dir = 1, phase = 0, alpha = 1, shadow = false, tilt = 0) {
  const hgt = len * sp.shape;
  const wag = Math.sin(phase) * len * .07;
  ctx.save();
  ctx.translate(x, y); ctx.rotate(tilt); ctx.scale(dir, 1);
  ctx.globalAlpha = alpha;
  const bodyCol = shadow ? '#16283e' : sp.body;
  const bellyCol = shadow ? '#16283e' : sp.belly;
  const finCol = shadow ? '#16283e' : sp.fin;
  // tail fin
  ctx.fillStyle = finCol;
  ctx.beginPath();
  ctx.moveTo(-len * .42, 0);
  ctx.quadraticCurveTo(-len * .66, -hgt * .75 + wag, -len * .72, -hgt * .95 + wag);
  ctx.quadraticCurveTo(-len * .58, wag * .6, -len * .72, hgt * .95 + wag);
  ctx.quadraticCurveTo(-len * .66, hgt * .75 + wag, -len * .42, 0);
  ctx.fill();
  // dorsal + pectoral fins
  ctx.beginPath();
  ctx.moveTo(-len * .18, -hgt * .82);
  ctx.quadraticCurveTo(len * .02, -hgt * 1.45, len * .22, -hgt * .8);
  ctx.quadraticCurveTo(0, -hgt * .62, -len * .18, -hgt * .82);
  ctx.fill();
  // body
  const bg = ctx.createLinearGradient(0, -hgt, 0, hgt);
  bg.addColorStop(0, bodyCol); bg.addColorStop(.62, bodyCol); bg.addColorStop(1, bellyCol);
  ctx.fillStyle = bg;
  ctx.beginPath();
  ctx.moveTo(-len * .46, 0);
  ctx.quadraticCurveTo(-len * .1, -hgt, len * .3, -hgt * .62);
  ctx.quadraticCurveTo(len * .52, -hgt * .28, len * .54, 0);
  ctx.quadraticCurveTo(len * .52, hgt * .3, len * .3, hgt * .64);
  ctx.quadraticCurveTo(-len * .1, hgt, -len * .46, 0);
  ctx.fill();
  if (!shadow) {
    ctx.save();
    ctx.clip();
    // patterns
    ctx.fillStyle = sp.stripe; ctx.strokeStyle = sp.stripe;
    if (sp.pattern === 'bars') {
      ctx.globalAlpha = alpha * .55;
      for (let i = 0; i < 5; i++) ctx.fillRect(-len * .34 + i * len * .17, -hgt, len * .07, hgt * 2);
    } else if (sp.pattern === 'spots' || sp.pattern === 'mottle') {
      ctx.globalAlpha = alpha * .6;
      for (let i = 0; i < 16; i++) {
        const px = -len * .4 + ((i * 37) % 80) / 100 * len;
        const py = -hgt * .7 + ((i * 53) % 100) / 100 * hgt * 1.3;
        ctx.beginPath(); ctx.arc(px, py, len * .028, 0, TAU); ctx.fill();
      }
    } else if (sp.pattern === 'rainbow' || sp.pattern === 'glowline') {
      ctx.globalAlpha = alpha * .85; ctx.lineWidth = hgt * .34;
      ctx.beginPath(); ctx.moveTo(-len * .44, hgt * .1);
      ctx.quadraticCurveTo(0, -hgt * .15, len * .5, hgt * .05); ctx.stroke();
    } else if (sp.pattern === 'scales') {
      ctx.globalAlpha = alpha * .35; ctx.lineWidth = 1.6;
      for (let r = 0; r < 4; r++) for (let i = 0; i < 7; i++) {
        ctx.beginPath(); ctx.arc(-len * .36 + i * len * .13 + (r % 2) * 6, -hgt * .55 + r * hgt * .36, len * .055, .2, Math.PI - .2); ctx.stroke();
      }
    } else if (sp.pattern === 'patches') {
      ctx.globalAlpha = alpha * .9;
      for (const [px, py, r] of [[-.28, -.3, .16], [.08, .25, .2], [.34, -.35, .13], [-.05, -.55, .11]]) {
        ctx.beginPath(); ctx.ellipse(px * len, py * hgt, r * len, r * hgt * 1.5, .5, 0, TAU); ctx.fill();
      }
    } else if (sp.pattern === 'plates') {
      ctx.globalAlpha = alpha * .8;
      for (let i = 0; i < 6; i++) {
        ctx.beginPath();
        ctx.moveTo(-len * .4 + i * len * .15, -hgt * .18);
        ctx.lineTo(-len * .34 + i * len * .15, -hgt * .62);
        ctx.lineTo(-len * .27 + i * len * .15, -hgt * .18);
        ctx.closePath(); ctx.fill();
      }
    } else if (sp.pattern === 'crest') {
      ctx.globalAlpha = alpha;
      ctx.fillStyle = sp.fin;
      for (let i = 0; i < 7; i++) {
        const px = -len * .42 + i * len * .13;
        ctx.beginPath(); ctx.moveTo(px, -hgt * .55);
        ctx.lineTo(px + len * .05, -hgt * 1.5); ctx.lineTo(px + len * .11, -hgt * .5);
        ctx.closePath(); ctx.fill();
      }
    }
    ctx.restore();
    ctx.save(); ctx.globalAlpha = alpha;
    // pectoral fin, gill, eye, mouth
    ctx.fillStyle = finCol;
    ctx.beginPath();
    ctx.moveTo(len * .16, hgt * .3);
    ctx.quadraticCurveTo(len * .02, hgt * .95, -len * .12, hgt * .8);
    ctx.quadraticCurveTo(len * .02, hgt * .45, len * .16, hgt * .3);
    ctx.fill();
    ctx.strokeStyle = 'rgba(20,16,40,.35)'; ctx.lineWidth = Math.max(1.4, len * .014);
    ctx.beginPath(); ctx.arc(len * .3, 0, hgt * .62, -1.1, 1.1); ctx.stroke();
    ctx.fillStyle = '#fff';
    ctx.beginPath(); ctx.arc(len * .4, -hgt * .28, Math.max(2.4, len * .045), 0, TAU); ctx.fill();
    ctx.fillStyle = '#1c1830';
    ctx.beginPath(); ctx.arc(len * .415, -hgt * .28, Math.max(1.4, len * .026), 0, TAU); ctx.fill();
    ctx.strokeStyle = 'rgba(20,16,40,.55)'; ctx.lineWidth = Math.max(1.4, len * .016);
    ctx.beginPath(); ctx.arc(len * .5, hgt * .12, len * .045, .4, 2.4); ctx.stroke();
    ctx.restore();
  }
  ctx.restore();
}

// The pier, lanterns, and the angler with a bending rod.
function rodTip() {
  const bend = G.rodBend;                       // 0 relaxed .. 1 fully loaded
  const swing = G.rodSwing;                     // cast animation -1..1
  const baseA = -0.92 + swing * 0.85 + bend * 0.38;
  const len = 235;
  const hx = ANGLER.x + 26, hy = ANGLER.y - 96;
  return {
    hx, hy,
    x: hx + Math.cos(baseA) * len - bend * 46,
    y: hy + Math.sin(baseA) * len + bend * 58,
    angle: baseA, len,
  };
}
function drawPier() {
  // posts into the water with reflections
  ctx.fillStyle = '#3d2c22';
  for (const px of [52, 168, 284, 400]) {
    ctx.fillRect(px, DECK_Y, 17, 190);
    ctx.fillStyle = 'rgba(61,44,34,.35)';
    for (let i = 0; i < 7; i++) ctx.fillRect(px + Math.sin(G.time * 2 + i + px) * 3, DECK_Y + 120 + i * 15, 17, 7);
    ctx.fillStyle = '#3d2c22';
  }
  ctx.strokeStyle = '#33241b'; ctx.lineWidth = 9;
  ctx.beginPath(); ctx.moveTo(60, DECK_Y + 96); ctx.lineTo(292, DECK_Y + 168); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(292, DECK_Y + 96); ctx.lineTo(408, DECK_Y + 164); ctx.stroke();
  // deck planks
  for (let i = 0; i < 12; i++) {
    const x = i * 38 - 6;
    ctx.fillStyle = i % 2 ? '#7a5638' : '#86603e';
    ctx.fillRect(x, DECK_Y, 36, 17);
    ctx.fillStyle = 'rgba(255,214,150,.16)'; ctx.fillRect(x, DECK_Y, 36, 3);
    ctx.fillStyle = 'rgba(30,18,10,.5)';
    ctx.beginPath(); ctx.arc(x + 7, DECK_Y + 9, 1.8, 0, TAU); ctx.arc(x + 29, DECK_Y + 9, 1.8, 0, TAU); ctx.fill();
  }
  ctx.fillStyle = '#5c4028'; ctx.fillRect(0, DECK_Y + 17, 452, 12);
  // lantern posts with warm glow + water reflection
  for (const lx of [86, 428]) drawLantern(lx, DECK_Y);
  // tackle crate, bucket, coiled rope
  ctx.fillStyle = '#8a6238'; ctx.fillRect(150, DECK_Y - 40, 58, 40);
  ctx.strokeStyle = '#5c4028'; ctx.lineWidth = 3; ctx.strokeRect(150, DECK_Y - 40, 58, 40);
  ctx.beginPath(); ctx.moveTo(150, DECK_Y - 20); ctx.lineTo(208, DECK_Y - 20); ctx.stroke();
  ctx.fillStyle = '#c94f3d';
  ctx.beginPath(); ctx.moveTo(226, DECK_Y - 34); ctx.lineTo(262, DECK_Y - 34); ctx.lineTo(256, DECK_Y); ctx.lineTo(232, DECK_Y); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#7fc4d8'; ctx.fillRect(228, DECK_Y - 34, 32, 6);
  ctx.strokeStyle = '#d9c49a'; ctx.lineWidth = 4;
  for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.ellipse(120, DECK_Y - 4 - i * 5, 22 - i * 4, 6, 0, 0, TAU); ctx.stroke(); }
  // a cat supervising, because every pier has one
  drawCat(196, DECK_Y - 40);
  drawAngler();
}
function drawLantern(x, deckY) {
  const topY = deckY - 148;
  ctx.fillStyle = '#2c2444'; ctx.fillRect(x - 4, topY, 8, 148);
  ctx.fillRect(x - 16, topY - 4, 32, 6);
  const flicker = .85 + Math.sin(G.time * 9 + x) * .08 + Math.sin(G.time * 23 + x * 2) * .05;
  const glow = ctx.createRadialGradient(x, topY + 22, 0, x, topY + 22, 120);
  glow.addColorStop(0, `rgba(255,196,100,${.5 * flicker})`); glow.addColorStop(1, 'rgba(255,170,80,0)');
  ctx.fillStyle = glow; ctx.fillRect(x - 120, topY - 98, 240, 240);
  // paper lantern body
  ctx.fillStyle = '#ffb85c';
  ctx.beginPath(); ctx.ellipse(x, topY + 22, 17, 21, 0, 0, TAU); ctx.fill();
  ctx.fillStyle = '#ffd98f';
  ctx.beginPath(); ctx.ellipse(x, topY + 22, 11, 16, 0, 0, TAU); ctx.fill();
  ctx.strokeStyle = 'rgba(160,90,30,.65)'; ctx.lineWidth = 1.4;
  for (const off of [-11, -5.5, 0, 5.5, 11]) {
    ctx.beginPath(); ctx.ellipse(x, topY + 22, Math.abs(off) + 2, 20, 0, 0, TAU); ctx.stroke();
  }
  ctx.fillStyle = '#2c2444'; ctx.fillRect(x - 8, topY - 1, 16, 5); ctx.fillRect(x - 8, topY + 40, 16, 5);
  ctx.strokeStyle = '#c94f3d'; ctx.lineWidth = 2.4;
  ctx.beginPath(); ctx.moveTo(x, topY + 45); ctx.lineTo(x + Math.sin(G.time * 2 + x) * 3, topY + 62); ctx.stroke();
  // reflection shimmer below the pier edge
  for (let i = 0; i < 9; i++) {
    const yy = deckY + 44 + i * 17;
    ctx.strokeStyle = `rgba(255,190,100,${.34 - i * .032})`; ctx.lineWidth = 3;
    const wob = Math.sin(G.time * 2.6 + i * 1.8 + x) * (4 + i * 1.6);
    ctx.beginPath(); ctx.moveTo(x - 14 + wob, yy); ctx.lineTo(x + 14 + wob, yy); ctx.stroke();
  }
}
function drawCat(x, y) {
  const tail = Math.sin(G.time * 1.8) * .35;
  ctx.save(); ctx.translate(x, y); ctx.fillStyle = '#2e2a44';
  ctx.beginPath(); ctx.ellipse(0, -12, 17, 13, 0, 0, TAU); ctx.fill();          // body
  ctx.beginPath(); ctx.arc(13, -26, 10, 0, TAU); ctx.fill();                  // head
  ctx.beginPath(); ctx.moveTo(6, -33); ctx.lineTo(8, -44); ctx.lineTo(13, -35); ctx.closePath(); ctx.fill();
  ctx.beginPath(); ctx.moveTo(15, -35); ctx.lineTo(20, -44); ctx.lineTo(22, -33); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = '#2e2a44'; ctx.lineWidth = 5; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(-15, -8);
  ctx.quadraticCurveTo(-30, -16, -27 + Math.sin(tail) * 8, -34 + Math.cos(tail) * 4); ctx.stroke();
  ctx.fillStyle = '#ffd166';
  ctx.beginPath(); ctx.arc(16, -27, 1.7, 0, TAU); ctx.arc(21, -27, 1.7, 0, TAU); ctx.fill();
  ctx.restore();
}
function drawAngler() {
  const { x, y } = ANGLER;
  const bob = Math.sin(G.time * 1.6) * 1.6;
  const lean = G.rodBend * 7 + (G.mode === 'reel' ? Math.sin(G.time * 9) * 1.6 : 0);
  ctx.save(); ctx.translate(x + lean, y + bob * .3);
  // legs + boots
  ctx.strokeStyle = '#3a4468'; ctx.lineWidth = 13; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(-4, -52); ctx.lineTo(-13, -4); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(6, -52); ctx.lineTo(17, -4); ctx.stroke();
  ctx.fillStyle = '#4a3220';
  ctx.fillRect(-24, -8, 20, 8); ctx.fillRect(10, -8, 21, 8);
  // raincoat body
  const coat = ctx.createLinearGradient(0, -128, 0, -44);
  coat.addColorStop(0, '#e8a83c'); coat.addColorStop(1, '#c97e24');
  ctx.fillStyle = coat;
  ctx.beginPath();
  ctx.moveTo(-17, -46); ctx.quadraticCurveTo(-21, -104, -8, -122);
  ctx.lineTo(13, -122); ctx.quadraticCurveTo(24, -100, 19, -46);
  ctx.quadraticCurveTo(0, -38, -17, -46); ctx.fill();
  ctx.fillStyle = 'rgba(120,70,16,.55)'; ctx.fillRect(-2, -120, 4, 74);
  ctx.fillStyle = '#8a5a1e';
  for (let i = 0; i < 4; i++) { ctx.beginPath(); ctx.arc(6, -108 + i * 17, 2.2, 0, TAU); ctx.fill(); }
  // scarf
  ctx.fillStyle = '#c94f3d';
  ctx.beginPath(); ctx.ellipse(3, -124, 14, 7, -.15, 0, TAU); ctx.fill();
  ctx.beginPath(); ctx.moveTo(-8, -120);
  ctx.quadraticCurveTo(-24 - Math.sin(G.time * 2.2) * 4, -104, -18, -84);
  ctx.lineTo(-6, -88); ctx.quadraticCurveTo(-10, -104, -2, -116); ctx.closePath(); ctx.fill();
  // head + wide hat
  ctx.fillStyle = '#f0c39a';
  ctx.beginPath(); ctx.arc(4, -140, 15, 0, TAU); ctx.fill();
  ctx.fillStyle = '#5c4028';
  ctx.beginPath(); ctx.arc(2, -146, 15, Math.PI * 1.02, Math.PI * 1.98); ctx.fill();
  ctx.fillStyle = '#d9b36c';
  ctx.beginPath(); ctx.ellipse(4, -150, 30, 7.5, -.06, 0, TAU); ctx.fill();
  ctx.beginPath(); ctx.ellipse(4, -156, 16, 10, 0, Math.PI, TAU); ctx.fill();
  ctx.fillStyle = '#c94f3d'; ctx.fillRect(-12, -156, 32, 5);
  ctx.fillStyle = '#2c2444';
  ctx.beginPath(); ctx.arc(13, -140, 2.1, 0, TAU); ctx.fill();
  ctx.strokeStyle = '#b8794e'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(11, -132, 5, .3, 1.7); ctx.stroke();
  ctx.fillStyle = 'rgba(240,130,110,.5)';
  ctx.beginPath(); ctx.arc(16, -134, 4, 0, TAU); ctx.fill();
  // arms reaching to the rod grip
  const tip = rodTip();
  const gx = tip.hx - x - lean, gy = tip.hy - y - bob * .3;
  ctx.strokeStyle = '#d9922e'; ctx.lineWidth = 11;
  ctx.beginPath(); ctx.moveTo(12, -112); ctx.quadraticCurveTo(30, -104, gx + 4, gy + 3); ctx.stroke();
  ctx.strokeStyle = '#c97e24';
  ctx.beginPath(); ctx.moveTo(8, -100); ctx.quadraticCurveTo(24, -92, gx - 12, gy + 14); ctx.stroke();
  ctx.fillStyle = '#f0c39a';
  ctx.beginPath(); ctx.arc(gx + 4, gy + 3, 6, 0, TAU); ctx.fill();
  ctx.beginPath(); ctx.arc(gx - 12, gy + 14, 5.6, 0, TAU); ctx.fill();
  ctx.restore();

  // rod: tapered, bends under load; guides + reel
  const bend = G.rodBend;
  const ctrlX = tip.hx + Math.cos(tip.angle) * tip.len * .55;
  const ctrlY = tip.hy + Math.sin(tip.angle) * tip.len * .55 - bend * 8;
  ctx.strokeStyle = '#6b4a2f'; ctx.lineCap = 'round';
  for (let i = 0; i < 5; i++) {
    const t0 = i / 5, t1 = (i + 1) / 5;
    const p = (t) => ({
      x: (1 - t) * (1 - t) * tip.hx + 2 * (1 - t) * t * ctrlX + t * t * tip.x,
      y: (1 - t) * (1 - t) * tip.hy + 2 * (1 - t) * t * ctrlY + t * t * tip.y,
    });
    ctx.lineWidth = 6.5 - i * 1.15;
    ctx.strokeStyle = i < 2 ? '#7a5638' : '#8a6238';
    ctx.beginPath(); ctx.moveTo(p(t0).x, p(t0).y); ctx.lineTo(p(t1).x, p(t1).y); ctx.stroke();
  }
  ctx.fillStyle = '#c9ccd2';
  for (const t of [.45, .68, .88]) {
    const gx2 = (1 - t) * (1 - t) * tip.hx + 2 * (1 - t) * t * ctrlX + t * t * tip.x;
    const gy2 = (1 - t) * (1 - t) * tip.hy + 2 * (1 - t) * t * ctrlY + t * t * tip.y;
    ctx.beginPath(); ctx.arc(gx2, gy2 + 5, 3.4 - t * 1.2, 0, TAU); ctx.fill();
  }
  // reel spool, spins while reeling
  const rx = tip.hx - 16, ry = tip.hy + 18;
  ctx.fillStyle = '#3a4468'; ctx.beginPath(); ctx.arc(rx, ry, 11, 0, TAU); ctx.fill();
  ctx.fillStyle = '#c9a24b'; ctx.beginPath(); ctx.arc(rx, ry, 7.5, 0, TAU); ctx.fill();
  const spin = G.mode === 'reel' && G.fight?.holding ? G.time * 14 : .6;
  ctx.strokeStyle = '#2c2444'; ctx.lineWidth = 2.6;
  ctx.beginPath(); ctx.moveTo(rx, ry); ctx.lineTo(rx + Math.cos(spin) * 13, ry + Math.sin(spin) * 13); ctx.stroke();
  ctx.fillStyle = '#c94f3d';
  ctx.beginPath(); ctx.arc(rx + Math.cos(spin) * 14, ry + Math.sin(spin) * 14, 3.6, 0, TAU); ctx.fill();
}

// --- fishing line, bobber, and the fish on the end of it -----------------------
function lineEnd() {
  if (G.mode === 'reel' && G.fight) return { x: G.fight.x, y: G.fight.y - 6 };
  if (G.bobber) return { x: G.bobber.x, y: G.bobber.y };
  return null;
}
function drawLineAndBobber() {
  const tip = rodTip();
  const end = lineEnd();
  if (G.mode === 'aim' || G.mode === 'title') {
    // idle line dangling from the rod tip, hook glinting
    const sway = Math.sin(G.time * 1.8) * 9;
    ctx.strokeStyle = 'rgba(255,250,235,.75)'; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.moveTo(tip.x, tip.y);
    ctx.quadraticCurveTo(tip.x + 14 + sway, tip.y + 62, tip.x + 4 + sway, tip.y + 118);
    ctx.stroke();
    drawBobber(tip.x + 4 + sway, tip.y + 104, .8);
    ctx.strokeStyle = '#d9dee6'; ctx.lineWidth = 2.2;
    ctx.beginPath(); ctx.arc(tip.x + 4 + sway, tip.y + 124, 6, Math.PI * .9, Math.PI * 2.15); ctx.stroke();
    return;
  }
  if (G.mode === 'card' && G.card) {
    // the catch held high at the end of the line beside the card
    const c = G.card;
    const hx = 492, hy = 404 + Math.sin(G.time * 2.4) * 6;
    ctx.strokeStyle = 'rgba(255,252,240,.9)'; ctx.lineWidth = 1.8;
    ctx.beginPath(); ctx.moveTo(tip.x, tip.y);
    ctx.quadraticCurveTo((tip.x + hx) / 2, Math.min(tip.y, hy) - 40, hx, hy - c.len * .32);
    ctx.stroke();
    drawFishShape(hx, hy, c.len * .62, c.spec.species, 1, G.time * 7, 1, false, Math.sin(G.time * 5) * .14 - .5);
    if (Math.random() < .25) burst(hx + rand(-30, 30), hy + rand(-14, 20), 1, '#ffe9a8', 40, 60, 2.4);
    return;
  }
  if (!end) return;
  const taut = G.mode === 'reel' || G.mode === 'bite';
  const sag = taut ? 6 : Math.max(14, Math.abs(end.x - tip.x) * .09);
  ctx.strokeStyle = taut ? 'rgba(255,252,240,.95)' : 'rgba(255,250,235,.8)';
  ctx.lineWidth = taut ? 2.1 : 1.6;
  ctx.beginPath(); ctx.moveTo(tip.x, tip.y);
  ctx.quadraticCurveTo((tip.x + end.x) / 2, Math.max(tip.y, end.y) + sag - 30, end.x, end.y);
  ctx.stroke();

  if (G.mode === 'fly' && G.bobber) drawBobber(G.bobber.x, G.bobber.y, 1);
  if ((G.mode === 'wait' || G.mode === 'bite') && G.bobber) {
    const dip = G.mode === 'bite' ? 7 + Math.sin(G.time * 26) * 3 : (G.nibbleT > 0 ? Math.sin(G.nibbleT * 22) * 3.5 : Math.sin(G.time * 2.6) * 2);
    drawBobber(G.bobber.x, G.bobber.y + dip, 1);
    if (G.mode === 'bite') {
      // the strike signal: pulsing ring + exclamation
      const p = (G.time * 1.6) % 1;
      ctx.strokeStyle = `rgba(255,209,102,${1 - p})`; ctx.lineWidth = 3.4;
      ctx.beginPath(); ctx.ellipse(G.bobber.x, G.bobber.y + 4, 14 + p * 44, (14 + p * 44) * .34, 0, 0, TAU); ctx.stroke();
      const bounce = Math.abs(Math.sin(G.time * 9)) * 10;
      shadowText('!', G.bobber.x, G.bobber.y - 52 - bounce, 52, '#ffd166', 'center', 900);
    }
  }
  if (G.mode === 'reel' && G.fight) {
    const f = G.fight;
    const thrash = Math.sin(G.time * 17) * .22;
    drawFishShape(f.x, f.y, f.len, f.spec.species, -1, G.time * 15, 1, false, thrash - .12);
    if (Math.random() < .5) burst(f.x + rand(-24, 10), f.y - 4, 2, '#dff2ff', 90, 300, 2.6);
  }
}
function drawBobber(x, y, s) {
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
  ctx.fillStyle = '#f4f1e6';
  ctx.beginPath(); ctx.arc(0, 0, 10, 0, TAU); ctx.fill();
  ctx.fillStyle = '#d94f30';
  ctx.beginPath(); ctx.arc(0, 0, 10, Math.PI, TAU); ctx.fill();
  ctx.fillRect(-10, -2.4, 20, 3.4);
  ctx.fillStyle = 'rgba(255,255,255,.85)';
  ctx.beginPath(); ctx.ellipse(-3.6, -5, 3, 2, -.6, 0, TAU); ctx.fill();
  ctx.strokeStyle = '#2c2444'; ctx.lineWidth = 1.6;
  ctx.beginPath(); ctx.moveTo(0, -10); ctx.lineTo(0, -17); ctx.stroke();
  ctx.fillStyle = '#ffd166'; ctx.beginPath(); ctx.arc(0, -18, 2.6, 0, TAU); ctx.fill();
  ctx.restore();
}
function drawAimGuide() {
  if (G.mode !== 'aim' || G.overlay) return;
  const tip = rodTip();
  const tx = clamp(G.aim.x, 500, 1220), ty = clamp(G.aim.y, HORIZON + 44, 730);
  // dotted trajectory preview toward the aim ring
  const peak = Math.min(tip.y, ty) - 190 - Math.abs(tx - tip.x) * .12;
  ctx.fillStyle = 'rgba(255,240,200,.85)';
  for (let i = 1; i < 22; i++) {
    const t = i / 22;
    const x = lerp(tip.x, tx, t);
    const y = (1 - t) * (1 - t) * tip.y + 2 * (1 - t) * t * peak + t * t * ty;
    ctx.globalAlpha = .25 + t * .65;
    ctx.beginPath(); ctx.arc(x, y, 2.6, 0, TAU); ctx.fill();
  }
  ctx.globalAlpha = 1;
  const pulse = 1 + Math.sin(G.time * 4) * .12;
  ctx.strokeStyle = 'rgba(255,209,102,.95)'; ctx.lineWidth = 2.6;
  ctx.beginPath(); ctx.ellipse(tx, ty, 30 * pulse, 10 * pulse, 0, 0, TAU); ctx.stroke();
  ctx.strokeStyle = 'rgba(255,209,102,.5)';
  ctx.beginPath(); ctx.ellipse(tx, ty, 48 * pulse, 16 * pulse, 0, 0, TAU); ctx.stroke();
  // depth hint: deeper water to the right holds bigger fish
  const reach = (tx - 500) / 720;
  const label = reach < .33 ? 'shallows · quick bites' : reach < .7 ? 'open water · mixed catch' : 'deep water · big & rare';
  shadowText(label, tx, ty + 34, 16, '#ffe9bb', 'center', 600);
  if (G.charging) drawPowerMeter();
}
function drawPowerMeter() {
  const x = ANGLER.x + 96, y = 300, w = 30, h = 210;
  panel(x - 14, y - 44, w + 28, h + 84, .72);
  shadowText('POWER', x + w / 2, y - 24, 15, '#ffe9bb', 'center', 800);
  roundRect(x, y, w, h, 9); ctx.fillStyle = 'rgba(10,8,28,.8)'; ctx.fill();
  const ph = h * G.power / 100;
  const grad = ctx.createLinearGradient(0, y + h, 0, y);
  grad.addColorStop(0, '#5ab0e8'); grad.addColorStop(.55, '#7fd08a'); grad.addColorStop(.82, '#ffd166'); grad.addColorStop(1, '#e2543e');
  roundRect(x + 3, y + h - ph, w - 6, ph, 7); ctx.fillStyle = grad; ctx.fill();
  // sweet spot band
  const sweet = 78;
  ctx.strokeStyle = '#fff3dd'; ctx.lineWidth = 2.4;
  ctx.strokeRect(x - 3, y + h * (1 - (sweet + 9) / 100), w + 6, h * .18);
  shadowText(`${Math.round(G.power)}%`, x + w / 2, y + h + 22, 19, '#fff3dd', 'center', 800);
}

// --- gameplay flow --------------------------------------------------------------
function startDay() {
  G.dayT = 0.06; G.catches = 0; G.dayCoins = 0; G.dayKg = 0; G.casts = 0;
  G.bestRarity = -1; G.questsDone = new Set();
  G.mode = 'aim'; G.overlay = null; G.bobber = null; G.fight = null; G.card = null;
  toast(`Day ${G.day} on Lantern Pier`, 'Aim with the mouse · hold & release to cast');
}
function cast() {
  const tip = rodTip();
  const tx = clamp(G.aim.x, 500, 1220), ty = clamp(G.aim.y, HORIZON + 44, 730);
  // power scales the landing point: sweet spot (69-87) lands on the ring
  const reachScale = clamp(G.power / 78, .25, 1.28) * (0.94 + up('rod') * .02);
  const lx = clamp(tip.x + (tx - tip.x) * reachScale, 478, 1246);
  const ly = clamp(ty + (reachScale - 1) * 90, HORIZON + 36, 742);
  G.bobber = { x: tip.x, y: tip.y, tx: lx, ty: ly, t: 0, dur: .72 + Math.abs(lx - tip.x) / 1600, landed: false };
  G.mode = 'fly'; G.casts++; G.rodSwing = -1; G.rodBend = .25;
  sfx.cast();
}
function landBobber() {
  const b = G.bobber;
  b.landed = true; b.x = b.tx; b.y = b.ty;
  G.mode = 'wait';
  const reach = clamp((b.x - 500) / 720, 0, 1);
  const sp = rollSpecies(rng, reach * castReach(), rareBonus());
  G.visitor = { sp, x: b.x + rand(-190, 190), y: b.y + rand(16, 44), t: 0, state: 'approach' };
  G.waitT = rand(2.2, 5.2) / biteSpeed() * (sp.rarity >= 2 ? 1.35 : 1);
  G.nibbleT = 0;
  ripple(b.x, b.y, 1.2); ripple(b.x, b.y, .7);
  burst(b.x, b.y, 16, '#dff2ff', 120, 340, 3);
  sfx.splash(1);
}
function beginBite() {
  G.mode = 'bite';
  G.biteT = 1.05 + up('bait') * .12;
  sfx.bite();
  burst(G.bobber.x, G.bobber.y, 12, '#ffe9a8', 110, 300, 3);
  ripple(G.bobber.x, G.bobber.y, 1.5);
}
function hookFish() {
  const sp = G.visitor.sp;
  const spec = rollSpecimen(rng, sp);
  const dist = Math.abs(G.bobber.x - ANGLER.x);
  G.fight = {
    spec, x: G.bobber.x, y: G.bobber.y + 12,
    len: clamp(56 + spec.cm * .85, 62, 215),
    dist, maxDist: dist, tension: 46, stamina: 1,
    surgeT: rand(1.2, 2.4), surging: 0, slackT: 0, holding: false, reelClickT: 0,
  };
  G.mode = 'reel'; G.rodBend = .8; G.shake = 5;
  sfx.hook();
  burst(G.bobber.x, G.bobber.y, 22, '#dff2ff', 170, 360, 3.4);
  toast(`${sp.name} on the line!`, 'Hold to reel · keep tension in the green');
}
function loseFish(reason) {
  const name = G.fight ? G.fight.spec.species.name : 'It';
  G.fight = null; G.bobber = null; G.visitor = null; G.mode = 'aim'; G.rodBend = 0;
  if (reason === 'snap') { sfx.snap(); toast('The line snapped!', `${name} keeps the lure as a trophy`); }
  else { sfx.escape(); toast(`${name} slipped away…`, 'Too much slack — keep gentle pressure on'); }
}
function landFish() {
  const spec = G.fight.spec;
  const sp = spec.species;
  G.fight = null; G.bobber = null; G.visitor = null; G.rodBend = .15;
  G.catches++; G.dayCoins += spec.coins; G.dayKg += spec.kg;
  G.bestRarity = Math.max(G.bestRarity, sp.rarity);
  save.coins += spec.coins;
  const j = save.journal[sp.id] || { count: 0, bestKg: 0, totalCoins: 0 };
  const isNew = j.count === 0;
  j.count++; j.bestKg = Math.max(j.bestKg, spec.kg); j.totalCoins += spec.coins;
  save.journal[sp.id] = j;
  persist();
  G.card = { spec, t: 0, isNew, len: clamp(90 + spec.cm * 1.15, 110, 300) };
  G.mode = 'card';
  sfx.catchJingle(sp.rarity); sfx.coin();
  burst(452, 280, 34, sp.rarity >= 2 ? '#ffd166' : '#ffe9bb', 190, 240, 3.6);
  checkQuests();
}
function checkQuests() {
  for (const q of QUESTS) {
    if (!G.questsDone.has(q.id) && q.test(G) >= q.goal) {
      G.questsDone.add(q.id);
      save.coins += q.reward; persist();
      sfx.quest();
      toast(`Quest complete: ${q.text}`, `+${q.reward} coins from the pier keeper`);
    }
  }
}
function endDay() {
  G.mode = 'dayend'; G.overlay = null; G.bobber = null; G.fight = null;
  const prev = save.bestDay;
  if (!prev || G.dayCoins > prev.coins) {
    save.bestDay = { catches: G.catches, coins: G.dayCoins, kg: Math.round(G.dayKg * 10) / 10 };
    persist();
  }
}

function update(dt) {
  G.time += dt;
  if (G.toast) { G.toast.t += dt; if (G.toast.t > 3.6) G.toast = null; }
  G.shake = Math.max(0, G.shake - dt * 16);
  G.rodSwing = lerp(G.rodSwing, 0, dt * 5);
  for (const s of shadows) {
    s.x += s.dir * s.speed * dt;
    s.y += Math.sin(G.time * .8 + s.phase) * 4 * dt;
    if (s.x > 1270) s.dir = -1;
    if (s.x < 462) s.dir = 1;
  }
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i]; p.t += dt;
    p.x += p.vx * dt; p.y += p.vy * dt; p.vy += p.grav * dt;
    if (p.t > p.life) particles.splice(i, 1);
  }
  for (let i = ripples.length - 1; i >= 0; i--) {
    ripples[i].t += dt;
    if (ripples[i].t > 1.7) ripples.splice(i, 1);
  }
  if (G.overlay || G.mode === 'title' || G.mode === 'dayend') return;

  // the day clock only runs while you fish
  G.dayT += dt / DAY_SECONDS;
  if (G.dayT >= 1) { endDay(); return; }
  G.ambientT -= dt;
  if (G.ambientT < 0) {
    G.ambientT = rand(3, 9);
    if (rng() < .55) sfx.bird(); else sfx.frog();
  }

  if (G.mode === 'aim') {
    G.rodBend = lerp(G.rodBend, G.charging ? .45 : .06, dt * 6);
    if (G.charging) {
      G.power += G.powerDir * dt * 115;
      if (G.power >= 100) { G.power = 100; G.powerDir = -1; }
      if (G.power <= 0) { G.power = 0; G.powerDir = 1; }
    }
    // keyboard aim
    const sp = 420 * dt;
    if (G.keys.ArrowLeft) G.aim.x -= sp;
    if (G.keys.ArrowRight) G.aim.x += sp;
    if (G.keys.ArrowUp) G.aim.y -= sp * .6;
    if (G.keys.ArrowDown) G.aim.y += sp * .6;
    G.aim.x = clamp(G.aim.x, 500, 1220);
    G.aim.y = clamp(G.aim.y, HORIZON + 44, 730);
  } else if (G.mode === 'fly' && G.bobber) {
    const b = G.bobber;
    b.t += dt / b.dur;
    const tip = rodTip();
    const peak = Math.min(tip.y, b.ty) - 200 - Math.abs(b.tx - tip.x) * .14;
    const t = clamp(b.t, 0, 1);
    b.x = lerp(tip.x, b.tx, t);
    b.y = (1 - t) * (1 - t) * tip.y + 2 * (1 - t) * t * peak + t * t * b.ty;
    G.rodBend = lerp(G.rodBend, .08, dt * 5);
    if (b.t >= 1) landBobber();
  } else if (G.mode === 'wait' && G.bobber) {
    G.rodBend = lerp(G.rodBend, .1, dt * 4);
    const v = G.visitor;
    if (v) {
      v.t += dt;
      const tx = G.bobber.x + Math.sin(v.t * 1.7) * 34;
      const ty = G.bobber.y + 26 + Math.cos(v.t * 2.3) * 8;
      v.x = lerp(v.x, tx, dt * 1.5);
      v.y = lerp(v.y, ty, dt * 1.5);
    }
    G.waitT -= dt;
    G.nibbleT = Math.max(0, G.nibbleT - dt);
    if (G.waitT < 1.6 && G.nibbleT === 0 && rng() < dt * 1.4) {
      G.nibbleT = .45; sfx.nibble(); ripple(G.bobber.x, G.bobber.y, .55);
    }
    if (G.waitT <= 0) beginBite();
  } else if (G.mode === 'bite') {
    G.rodBend = lerp(G.rodBend, .35, dt * 8);
    G.biteT -= dt;
    if (G.biteT <= 0) {
      // missed the strike: the fish may circle back once, or leave
      if (rng() < .45) { G.mode = 'wait'; G.waitT = rand(1.4, 3) / biteSpeed(); toast('It spat the bait…', 'Stay ready — it may circle back'); }
      else { G.bobber = null; G.visitor = null; G.mode = 'aim'; toast('Too slow — it stole the bait', 'Cast again, and strike on the !'); }
      sfx.escape();
    }
  } else if (G.mode === 'reel' && G.fight) {
    updateFight(dt);
  } else if (G.mode === 'card' && G.card) {
    G.card.t += dt;
    G.rodBend = lerp(G.rodBend, .12, dt * 3);
  }
}

function updateFight(dt) {
  const f = G.fight;
  const sp = f.spec.species;
  const [gLo, gHi] = greenZone();
  f.surgeT -= dt;
  if (f.surgeT <= 0) {
    f.surging = rand(.7, 1.4);
    f.surgeT = rand(1.6, 3.2) / (0.6 + sp.fight * .5);
    if (sp.fight > .7) sfx.creak();
    burst(f.x, f.y, 10, '#dff2ff', 130, 320, 3);
  }
  f.surging = Math.max(0, f.surging - dt);
  const surge = f.surging > 0 ? sp.fight * 26 : 0;

  if (f.holding) {
    f.tension += (30 + surge) * dt;
    f.reelClickT -= dt;
    if (f.reelClickT <= 0) { f.reelClickT = .09; sfx.reel(); }
  } else {
    f.tension -= 34 * dt;
  }
  if (!f.holding) f.tension += surge * .55 * dt;
  f.tension = clamp(f.tension, 0, 112);

  const inGreen = f.tension >= gLo && f.tension <= gHi;
  if (f.holding && inGreen) {
    const pull = (46 + up('rod') * 9) * (1.25 - sp.fight * .28);
    f.dist -= pull * dt;
    f.stamina -= dt * (0.055 + up('line') * .012) * (1 + f.spec.t);
  } else if (f.holding && f.tension > gHi) {
    f.dist -= 16 * dt;                       // muscling it in is slow and risky
    f.stamina -= dt * .03;
  } else if (!f.holding && f.surging > 0) {
    f.dist += sp.fight * 30 * dt;            // it runs while you rest
  }
  f.stamina = clamp(f.stamina, 0, 1);
  if (f.stamina <= 0) { f.dist -= 150 * dt; f.tension = Math.min(f.tension, 62); }

  if (f.tension >= 100) {
    if (up('line') >= 3 && rng() < dt * 2.2) f.tension = 88;   // braided line saves you, sometimes
    else { loseFish('snap'); return; }
  }
  if (f.tension < 9) {
    f.slackT += dt;
    if (f.slackT > 1.5) { loseFish('escape'); return; }
  } else f.slackT = Math.max(0, f.slackT - dt * 2);

  f.dist = clamp(f.dist, 0, f.maxDist * 1.12);
  const targetX = ANGLER.x + 96 + f.dist * .92;
  f.x = lerp(f.x, targetX, dt * 3.2);
  f.y = lerp(f.y, clamp(HORIZON + 92 + (f.dist / f.maxDist) * 190, HORIZON + 80, 700), dt * 2.4)
        + Math.sin(G.time * 13) * 1.6;
  G.rodBend = lerp(G.rodBend, clamp(f.tension / 100, .15, 1), dt * 7);
  if (f.dist <= 26) landFish();
}

// --- HUD -----------------------------------------------------------------------
function drawHUD() {
  if (G.mode === 'title') return;
  // top-left: day clock + sun arc
  panel(18, 16, 252, 86, .78);
  text(`☀ Day ${G.day} · ${clockText()}`, 38, 42, 21, '#ffe9bb', 'left', 800);
  const ax = 52, ay = 88, aw = 184;
  ctx.strokeStyle = 'rgba(255,233,187,.4)'; ctx.lineWidth = 2.4;
  ctx.beginPath(); ctx.ellipse(ax + aw / 2, ay, aw / 2, 30, 0, Math.PI, TAU); ctx.stroke();
  const sa = Math.PI + G.dayT * Math.PI;
  ctx.fillStyle = '#ffd166';
  ctx.beginPath(); ctx.arc(ax + aw / 2 + Math.cos(sa) * aw / 2, ay + Math.sin(sa) * 30, 7, 0, TAU); ctx.fill();
  text('dawn', ax - 14, ay + 2, 12.5, '#cbb8e8', 'left', 600);
  text('dusk', ax + aw + 14, ay + 2, 12.5, '#cbb8e8', 'right', 600);

  // top-center: the counted catch
  panel(462, 16, 356, 86, .78);
  text('🎣 CATCHES TODAY', 640, 38, 15, '#cbb8e8', 'center', 800);
  shadowText(`${G.catches}`, 560, 74, 40, '#fff3dd', 'center', 900);
  text('fish landed', 560, 94, 13.5, '#cbb8e8', 'center', 600);
  ctx.strokeStyle = 'rgba(255,205,130,.35)'; ctx.lineWidth = 1.4;
  ctx.beginPath(); ctx.moveTo(640, 34); ctx.lineTo(640, 92); ctx.stroke();
  shadowText(`${G.dayCoins} 🪙`, 726, 66, 27, '#ffd166', 'center', 900);
  text(`worth · ${G.dayKg.toFixed(1)} kg total`, 726, 92, 13.5, '#cbb8e8', 'center', 600);

  // top-right: purse + buttons
  panel(1010, 16, 252, 86, .78);
  text(`🪙 ${save.coins} coins`, 1030, 42, 21, '#ffd166', 'left', 800);
  text(isMuted() ? '🔇 off (N)' : '🔊 on (N)', 1030, 74, 15, '#cbb8e8', 'left', 600);
  drawButton(1122, 56, 58, 34, '📖 Log', 'log');
  drawButton(1188, 56, 58, 34, '🛒 Shop', 'shop');

  // quest tracker, left under the clock
  const active = QUESTS.filter((q) => !G.questsDone.has(q.id)).slice(0, 2);
  if (active.length && G.mode !== 'dayend') {
    panel(18, 114, 252, 34 + active.length * 44, .68);
    text('✦ PIER QUESTS', 36, 134, 14, '#ffd166', 'left', 800);
    active.forEach((q, i) => {
      const y = 162 + i * 44;
      const prog = clamp(q.test(G), 0, q.goal);
      text(q.text, 36, y, 15.5, '#fff3dd', 'left', 600);
      roundRect(36, y + 12, 190, 8, 4); ctx.fillStyle = 'rgba(10,8,28,.7)'; ctx.fill();
      roundRect(36, y + 12, 190 * prog / q.goal, 8, 4); ctx.fillStyle = '#7fd08a'; ctx.fill();
      text(`${prog}/${q.goal}`, 252, y + 15, 13, '#cbb8e8', 'right', 700);
    });
  }

  // contextual hint bar
  const hints = {
    aim: 'Aim with mouse / arrows · HOLD mouse or Space to charge · release to cast',
    fly: 'Away it goes…',
    wait: 'Watch the bobber… nibbles mean a fish is tasting the bait',
    bite: 'STRIKE! Click or press Space NOW!',
    reel: 'HOLD to reel · release to ease off · keep tension in the GREEN',
    card: 'Click or press Space to keep fishing · L journal · B shop',
    dayend: '',
  };
  if (hints[G.mode] && !G.overlay) {
    ctx.save();
    ctx.font = '600 17px Georgia, serif';
    const w = ctx.measureText(hints[G.mode]).width + 44;
    panel(640 - w / 2, 742, w, 42, .72);
    text(hints[G.mode], 640, 764, 17, G.mode === 'bite' ? '#ffd166' : '#fff3dd', 'center', 700);
    ctx.restore();
  }

  if (G.mode === 'reel' && G.fight) drawTensionMeter();
  if (G.toast && !G.overlay) {
    const a = clamp(1 - Math.max(0, G.toast.t - 2.8) / .8, 0, 1);
    ctx.save(); ctx.globalAlpha = a;
    panel(390, 118, 500, G.toast.sub ? 76 : 54, .85);
    shadowText(G.toast.text, 640, G.toast.sub ? 144 : 145, 24, '#ffe9bb', 'center', 800);
    if (G.toast.sub) text(G.toast.sub, 640, 174, 16, '#d9cdf2', 'center', 600);
    ctx.restore();
  }
}
const buttons = [];
function drawButton(x, y, w, h, label, action, opts = {}) {
  const hover = G.mouse.x >= x && G.mouse.x <= x + w && G.mouse.y >= y && G.mouse.y <= y + h;
  roundRect(x, y, w, h, 10);
  ctx.fillStyle = opts.disabled ? 'rgba(60,54,84,.85)' : hover ? '#e8a83c' : 'rgba(58,48,96,.92)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,205,130,.6)'; ctx.lineWidth = 1.4; ctx.stroke();
  text(label, x + w / 2, y + h / 2 + 1, opts.size || 16, opts.disabled ? '#8a82a8' : hover ? '#2c1c08' : '#ffe9bb', 'center', 800);
  buttons.push({ x, y, w, h, action, disabled: opts.disabled });
}
function drawTensionMeter() {
  const f = G.fight;
  const [gLo, gHi] = greenZone();
  const x = 430, y = 668, w = 520, h = 30;
  panel(x - 18, y - 52, w + 36, 116, .82);
  shadowText(`LINE TENSION — ${f.spec.species.name}`, x + w / 2, y - 28, 17, '#ffe9bb', 'center', 800);
  roundRect(x, y, w, h, 9); ctx.fillStyle = 'rgba(10,8,28,.85)'; ctx.fill();
  // zones: slack blue, green, danger red
  ctx.fillStyle = 'rgba(90,176,232,.55)';
  ctx.fillRect(x + 3, y + 3, w * gLo / 100 - 3, h - 6);
  ctx.fillStyle = 'rgba(127,208,138,.85)';
  ctx.fillRect(x + w * gLo / 100, y + 3, w * (gHi - gLo) / 100, h - 6);
  ctx.fillStyle = 'rgba(226,84,62,.8)';
  ctx.fillRect(x + w * gHi / 100, y + 3, w * (100 - gHi) / 100 - 3, h - 6);
  text('SLACK', x + w * gLo / 200, y + h / 2 + 1, 12.5, '#dff2ff', 'center', 800);
  text('SWEET SPOT', x + w * (gLo + gHi) / 200, y + h / 2 + 1, 13.5, '#12351c', 'center', 900);
  text('SNAP!', x + w * (gHi + 100) / 200, y + h / 2 + 1, 12.5, '#ffe3dd', 'center', 800);
  // needle
  const nx = x + w * clamp(f.tension, 0, 100) / 100;
  ctx.fillStyle = '#fff';
  ctx.beginPath(); ctx.moveTo(nx - 8, y - 9); ctx.lineTo(nx + 8, y - 9); ctx.lineTo(nx, y + 3); ctx.closePath(); ctx.fill();
  ctx.fillRect(nx - 2, y - 2, 4, h + 4);
  // fish stamina + distance
  text('fish stamina', x, y + h + 24, 14, '#cbb8e8', 'left', 700);
  roundRect(x + 104, y + h + 16, 170, 13, 6); ctx.fillStyle = 'rgba(10,8,28,.8)'; ctx.fill();
  roundRect(x + 104, y + h + 16, 170 * f.stamina, 13, 6);
  ctx.fillStyle = f.stamina < .25 ? '#e2543e' : '#ffd166'; ctx.fill();
  const metres = Math.max(0, f.dist / 34).toFixed(1);
  text(`🎣 ${metres} m to the pier`, x + w, y + h + 24, 15, '#fff3dd', 'right', 700);
}

// --- screens ---------------------------------------------------------------------
function drawTitle() {
  ctx.fillStyle = 'rgba(16,12,38,.34)'; ctx.fillRect(0, 0, W, H);
  // wooden sign
  panel(330, 92, 620, 210, .82);
  shadowText('🏮 LANTERN PIER 🏮', 640, 158, 62, '#ffd166', 'center', 900);
  text('— a dusk fishing day —', 640, 206, 24, '#f2c9a0', 'center', 600);
  text('Cast into golden water. Strike on the !. Win the duel of the line.', 640, 246, 18.5, '#fff3dd', 'center', 600);
  if (save.bestDay) {
    text(`Best day so far: ${save.bestDay.catches} fish · ${save.bestDay.coins} coins · ${save.bestDay.kg} kg`,
      640, 276, 16, '#cbb8e8', 'center', 600);
  }
  drawButton(520, 330, 240, 62, '▶  START FISHING', 'start', { size: 22 });
  panel(352, 424, 576, 238, .8);
  text('HOW TO PLAY', 640, 452, 19, '#ffd166', 'center', 900);
  const lines = [
    '🖱  Aim with the mouse (or arrow keys) — deeper water, bigger fish',
    '🎯  Hold & release to cast · land in the ring for a perfect splash',
    '❗  When the bobber plunges and ! appears, click / Space to strike',
    '🎣  Hold to reel, release to ease — keep tension in the green zone',
    '📖  L journal · 🛒 B shop · H help · P pause · N mute · R new day',
    '🌅  One day runs dawn to dusk. Fill the journal, chase the Serpent!',
  ];
  lines.forEach((l, i) => text(l, 386, 486 + i * 29, 17, '#fff3dd', 'left', 600));
}
function drawCatchCard() {
  const c = G.card, sp = c.spec.species, rar = rarityOf(sp);
  const pop = clamp(c.t / .35, 0, 1);
  const ease = 1 - Math.pow(1 - pop, 3);
  ctx.save();
  ctx.translate(640 + 190, 380); ctx.scale(ease, ease); ctx.translate(-(640 + 190), -380);
  panel(620, 168, 420, 424, .93);
  if (c.isNew) {
    roundRect(884, 186, 132, 34, 17); ctx.fillStyle = '#e2543e'; ctx.fill();
    text('★ NEW SPECIES', 950, 204, 15, '#fff', 'center', 900);
  }
  text('🎉 CAUGHT!', c.isNew ? 742 : 830, 208, 20, '#cbb8e8', 'center', 900);
  shadowText(sp.name, 830, 248, 38, rar.color, 'center', 900);
  text(sp.latin, 830, 280, 17, '#cbb8e8', 'center', 600);
  const stars = '★★★★★'.slice(0, rar.stars) + '☆☆☆☆☆'.slice(0, 5 - rar.stars);
  text(`${stars}  ${rar.label}`, 830, 310, 20, rar.color, 'center', 800);
  // specimen portrait in a watery porthole
  ctx.save();
  ctx.beginPath(); ctx.ellipse(830, 392, 168, 62, 0, 0, TAU); ctx.clip();
  const wg = ctx.createLinearGradient(0, 330, 0, 454);
  wg.addColorStop(0, '#4a6a9e'); wg.addColorStop(1, '#24365e');
  ctx.fillStyle = wg; ctx.fillRect(650, 326, 360, 132);
  for (let i = 0; i < 26; i++) {
    ctx.fillStyle = `rgba(255,236,190,${.25 + .4 * Math.abs(Math.sin(G.time * 2 + i * 2.4))})`;
    ctx.beginPath(); ctx.arc(672 + (i * 53) % 320, 344 + (i * 29) % 96, 1.8, 0, TAU); ctx.fill();
  }
  drawFishShape(830, 392 + Math.sin(G.time * 2.2) * 4, clamp(c.len * .92, 120, 300), sp, 1, G.time * 6);
  ctx.restore();
  ctx.strokeStyle = 'rgba(255,205,130,.55)'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.ellipse(830, 392, 168, 62, 0, 0, TAU); ctx.stroke();
  // the numbers that count it
  const stats = [
    [`${c.spec.kg.toFixed(2)} kg`, 'weight'],
    [`${Math.round(c.spec.cm)} cm`, 'length'],
    [`+${c.spec.coins} 🪙`, 'market value'],
  ];
  stats.forEach(([v, l], i) => {
    const x = 712 + i * 118;
    shadowText(v, x, 486, 23, i === 2 ? '#ffd166' : '#fff3dd', 'center', 900);
    text(l, x, 512, 14, '#cbb8e8', 'center', 600);
  });
  text(`“${sp.note}”`, 830, 548, 15, '#e8dcc2', 'center', 600);
  ctx.restore();
  drawButton(712, 616, 236, 50, 'Keep fishing →', 'continue', { size: 19 });
}
function journalTotals() {
  let count = 0, coins = 0, species = 0;
  for (const id of Object.keys(save.journal)) {
    const j = save.journal[id];
    if (j.count > 0) { species++; count += j.count; coins += j.totalCoins; }
  }
  return { count, coins, species };
}
function drawLog() {
  ctx.fillStyle = 'rgba(12,9,30,.55)'; ctx.fillRect(0, 0, W, H);
  panel(150, 64, 980, 672, .95);
  shadowText('📖 The Angler’s Journal', 640, 108, 34, '#ffd166', 'center', 900);
  const tot = journalTotals();
  text(`Today: ${G.catches} fish · ${G.dayKg.toFixed(1)} kg · worth ${G.dayCoins} coins` +
       `     All time: ${tot.count} fish · ${tot.species}/${SPECIES.length} species · ${tot.coins} coins`,
    640, 144, 17, '#fff3dd', 'center', 700);
  // species grid
  const cols = 4, cw = 228, ch = 128, x0 = 186, y0 = 170;
  SPECIES.forEach((sp, i) => {
    const x = x0 + (i % cols) * (cw + 12), y = y0 + Math.floor(i / cols) * (ch + 12);
    const j = save.journal[sp.id];
    const found = j && j.count > 0;
    const rar = rarityOf(sp);
    roundRect(x, y, cw, ch, 14);
    ctx.fillStyle = found ? 'rgba(52,44,92,.9)' : 'rgba(30,26,54,.9)'; ctx.fill();
    ctx.strokeStyle = found ? rar.color : 'rgba(150,140,180,.3)'; ctx.lineWidth = found ? 2 : 1.2; ctx.stroke();
    const portraitLen = clamp(38 / sp.shape, 60, 118);
    if (found) {
      drawFishShape(x + cw / 2, y + 40, portraitLen, sp, 1, G.time * 4 + i);
      text(sp.name, x + cw / 2, y + 82, 17.5, '#fff3dd', 'center', 800);
      text(`×${j.count} caught · best ${j.bestKg.toFixed(2)} kg`, x + cw / 2, y + 104, 14.5, '#cbb8e8', 'center', 600);
      text(`${'★'.repeat(rar.stars)} ${rar.label} · ${j.totalCoins} 🪙 total`, x + cw / 2, y + 122 - 4, 13.5, rar.color, 'center', 700);
    } else {
      drawFishShape(x + cw / 2, y + 40, portraitLen, sp, 1, 1.2, .5, true);
      text('? ? ?', x + cw / 2, y + 82, 19, '#8a82a8', 'center', 800);
      text(`${'★'.repeat(rar.stars)} ${rar.label} — not yet caught`, x + cw / 2, y + 106, 14, '#8a82a8', 'center', 600);
    }
  });
  drawButton(540, 664, 200, 48, 'Back to the pier', 'close', { size: 18 });
}
function drawShop() {
  ctx.fillStyle = 'rgba(12,9,30,.55)'; ctx.fillRect(0, 0, W, H);
  panel(230, 78, 820, 644, .95);
  shadowText('🛒 Pier Tackle Shop', 640, 122, 34, '#ffd166', 'center', 900);
  text(`Your purse: 🪙 ${save.coins} coins   ·   today’s catch is worth ${G.dayCoins} coins`,
    640, 158, 18, '#fff3dd', 'center', 700);
  UPGRADES.forEach((u, i) => {
    const y = 190 + i * 108;
    const lvl = up(u.id);
    roundRect(274, y, 732, 92, 14);
    ctx.fillStyle = 'rgba(52,44,92,.9)'; ctx.fill();
    ctx.strokeStyle = 'rgba(255,205,130,.35)'; ctx.lineWidth = 1.4; ctx.stroke();
    text(u.icon, 322, y + 46, 38, '#fff', 'center', 600);
    text(u.name, 362, y + 30, 20, '#fff3dd', 'left', 800);
    text(lvl >= u.max ? 'Fully upgraded — the finest on the pier' : u.blurb[lvl], 362, y + 58, 16, '#cbb8e8', 'left', 600);
    for (let p = 0; p < u.max; p++) {
      ctx.fillStyle = p < lvl ? '#ffd166' : 'rgba(150,140,180,.35)';
      ctx.beginPath(); ctx.arc(368 + p * 26, y + 78, 7, 0, TAU); ctx.fill();
    }
    if (lvl >= u.max) drawButton(862, y + 24, 122, 46, 'MAX ★', 'none', { disabled: true, size: 17 });
    else drawButton(862, y + 24, 122, 46, `Buy · ${u.costs[lvl]} 🪙`, `buy:${u.id}`,
      { disabled: save.coins < u.costs[lvl], size: 17 });
  });
  drawButton(540, 640, 200, 48, 'Back to the pier', 'close', { size: 18 });
}
function drawHelp() {
  ctx.fillStyle = 'rgba(12,9,30,.55)'; ctx.fillRect(0, 0, W, H);
  panel(320, 120, 640, 560, .95);
  shadowText('How to fish Lantern Pier', 640, 168, 32, '#ffd166', 'center', 900);
  const rows = [
    ['Aim', 'Mouse or ← → ↑ ↓ — the ring marks your landing spot'],
    ['Cast', 'Hold mouse / Space to charge power, release to throw'],
    ['Sweet spot', 'Power 69–87% lands exactly on the ring'],
    ['Bite', 'Nibbles tease; the ! and plunge mean STRIKE (click/Space)'],
    ['Reel', 'Hold to reel in, release to let tension fall'],
    ['Tension', 'Green = winning · red = line snaps · slack = it escapes'],
    ['Journal', 'L — every species, count, best weight, total value'],
    ['Shop', 'B — rod, line, bait & lure upgrades for your coins'],
    ['Pause / mute', 'P or Esc · N for sound'],
    ['New day', 'R restarts the day (journal & upgrades are kept)'],
  ];
  rows.forEach(([k, v], i) => {
    const y = 218 + i * 42;
    text(k, 372, y, 18, '#ffd166', 'left', 800);
    text(v, 540, y, 17, '#fff3dd', 'left', 600);
  });
  drawButton(540, 606, 200, 48, 'Back', 'close', { size: 18 });
}
function drawDayEnd() {
  ctx.fillStyle = 'rgba(14,10,34,.5)'; ctx.fillRect(0, 0, W, H);
  panel(340, 130, 600, 520, .94);
  shadowText('🌇 Dusk settles on the pier', 640, 188, 34, '#ffd166', 'center', 900);
  text(`Day ${G.day} — what the day was worth`, 640, 228, 19, '#f2c9a0', 'center', 700);
  const rows = [
    ['🎣 Fish landed', `${G.catches}`],
    ['⚖️ Total weight', `${G.dayKg.toFixed(1)} kg`],
    ['🪙 Catch value', `${G.dayCoins} coins`],
    ['🎯 Casts made', `${G.casts}`],
    ['⭐ Best rarity', G.bestRarity >= 0 ? rarityOf({ rarity: G.bestRarity }).label : '—'],
    ['🏆 Best day ever', save.bestDay ? `${save.bestDay.catches} fish · ${save.bestDay.coins} coins` : '—'],
  ];
  rows.forEach(([k, v], i) => {
    const y = 282 + i * 46;
    text(k, 420, y, 20, '#cbb8e8', 'left', 700);
    shadowText(v, 860, y, 22, '#fff3dd', 'right', 900);
  });
  drawButton(440, 566, 190, 54, '📖 Journal', 'log', { size: 18 });
  drawButton(656, 566, 190, 54, `▶ Day ${G.day + 1}`, 'nextday', { size: 19 });
}
function drawForeground() {
  // dragonflies skimming, fireflies rising as light fades
  for (const d of dragonflies) {
    const x = d.x + Math.sin(G.time * .7 + d.phase) * 90;
    const y = d.y + Math.sin(G.time * 2.3 + d.phase * 2) * 22;
    const flap = Math.sin(G.time * 42 + d.phase) * .7;
    ctx.save(); ctx.translate(x, y);
    ctx.fillStyle = `hsla(${d.hue},70%,72%,.55)`;
    for (const s of [-1, 1]) {
      ctx.beginPath(); ctx.ellipse(s * 11, -3 - flap * 3, 13, 3.6, s * -.5, 0, TAU); ctx.fill();
      ctx.beginPath(); ctx.ellipse(s * 9, 3 + flap * 2, 10, 3, s * .45, 0, TAU); ctx.fill();
    }
    ctx.fillStyle = `hsl(${d.hue},65%,42%)`;
    ctx.beginPath(); ctx.ellipse(0, 0, 15, 3.2, Math.sin(G.time + d.phase) * .2, 0, TAU); ctx.fill();
    ctx.restore();
  }
  const glowAmt = clamp(sunState().warm - .25, 0, 1);
  if (glowAmt > 0) {
    for (const f of fireflies) {
      const x = f.x + Math.sin(G.time * f.speed + f.phase) * 42;
      const y = f.y + Math.cos(G.time * f.speed * 1.3 + f.phase * 2) * 26;
      const a = glowAmt * Math.max(0, Math.sin(G.time * 1.9 + f.phase * 3));
      if (a < .04) continue;
      const g = ctx.createRadialGradient(x, y, 0, x, y, 13);
      g.addColorStop(0, `rgba(255,240,160,${a})`); g.addColorStop(1, 'rgba(255,240,160,0)');
      ctx.fillStyle = g; ctx.fillRect(x - 13, y - 13, 26, 26);
      ctx.fillStyle = `rgba(255,250,200,${a})`;
      ctx.beginPath(); ctx.arc(x, y, 1.9, 0, TAU); ctx.fill();
    }
  }
  for (const p of particles) {
    ctx.globalAlpha = 1 - p.t / p.life;
    ctx.fillStyle = p.color;
    ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, TAU); ctx.fill();
  }
  ctx.globalAlpha = 1;
  // vignette
  const v = ctx.createRadialGradient(640, 400, 420, 640, 400, 860);
  v.addColorStop(0, 'rgba(10,6,28,0)'); v.addColorStop(1, 'rgba(10,6,28,.38)');
  ctx.fillStyle = v; ctx.fillRect(0, 0, W, H);
}

function render() {
  buttons.length = 0;
  ctx.save();
  if (G.shake > 0) ctx.translate(rand(-G.shake, G.shake), rand(-G.shake, G.shake));
  drawSky();
  drawWater();
  if (G.visitor && (G.mode === 'wait' || G.mode === 'bite')) {
    const v = G.visitor;
    drawFishShape(v.x, v.y, 74 + v.sp.depth * 40, v.sp, v.x < G.bobber.x ? 1 : -1, G.time * 8, .5, true);
  }
  drawPier();
  drawAimGuide();
  drawLineAndBobber();
  drawForeground();
  ctx.restore();
  drawHUD();
  if (G.mode === 'title') drawTitle();
  if (G.mode === 'card' && G.card && !G.overlay) drawCatchCard();
  if (G.mode === 'dayend' && !G.overlay) drawDayEnd();
  if (G.overlay === 'log') drawLog();
  if (G.overlay === 'shop') drawShop();
  if (G.overlay === 'help') drawHelp();
  if (G.overlay === 'pause') {
    ctx.fillStyle = 'rgba(12,9,30,.55)'; ctx.fillRect(0, 0, W, H);
    panel(470, 300, 340, 190, .94);
    shadowText('⏸ Paused', 640, 356, 36, '#ffd166', 'center', 900);
    text('The lake waits for no one… except now.', 640, 398, 16, '#cbb8e8', 'center', 600);
    drawButton(545, 424, 190, 48, 'Resume', 'close', { size: 18 });
  }
}

// --- input -----------------------------------------------------------------------
function toGame(e) {
  const r = canvas.getBoundingClientRect();
  return { x: (e.clientX - r.left) / r.width * W, y: (e.clientY - r.top) / r.height * H };
}
function press() {
  startAmbient();
  if (G.overlay) return;
  if (G.mode === 'aim') { G.charging = true; G.power = 0; G.powerDir = 1; }
  else if (G.mode === 'bite') hookFish();
  else if (G.mode === 'reel' && G.fight) G.fight.holding = true;
  else if (G.mode === 'card' && G.card.t > .5) { G.mode = 'aim'; G.card = null; }
}
function release() {
  if (G.mode === 'aim' && G.charging && !G.overlay) { G.charging = false; cast(); }
  if (G.mode === 'reel' && G.fight) G.fight.holding = false;
}
function handleAction(action) {
  if (!action || action === 'none') return;
  startAmbient(); sfx.click();
  if (action === 'start') startDay();
  else if (action === 'nextday') { G.day++; startDay(); }
  else if (action === 'continue') { G.mode = 'aim'; G.card = null; }
  else if (action === 'log') G.overlay = 'log';
  else if (action === 'shop') G.overlay = 'shop';
  else if (action === 'close') G.overlay = null;
  else if (action.startsWith('buy:')) {
    const u = UPGRADES.find((x) => x.id === action.slice(4));
    const lvl = up(u.id);
    if (lvl < u.max && save.coins >= u.costs[lvl]) {
      save.coins -= u.costs[lvl];
      save.upgrades[u.id] = lvl + 1;
      persist(); sfx.buy();
      toast(`${u.name.split('→')[1].trim()} acquired!`, u.blurb[lvl]);
    } else sfx.denied();
  }
}
canvas.addEventListener('pointermove', (e) => {
  const p = toGame(e);
  G.mouse.x = p.x; G.mouse.y = p.y;
  if (G.mode === 'aim' && !G.charging) { G.aim.x = p.x; G.aim.y = p.y; }
});
canvas.addEventListener('pointerdown', (e) => {
  const p = toGame(e);
  G.mouse.x = p.x; G.mouse.y = p.y; G.mouse.down = true;
  const b = [...buttons].reverse().find((b) => !b.disabled &&
    p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h);
  if (b) { handleAction(b.action); return; }
  press();
});
window.addEventListener('pointerup', () => { G.mouse.down = false; release(); });
window.addEventListener('keydown', (e) => {
  if (['Space', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.code)) e.preventDefault();
  if (e.repeat) return;
  G.keys[e.code] = true;
  const k = e.key.toLowerCase();
  if (k === 'n') { setMuted(!isMuted()); toast(isMuted() ? '🔇 Sound off' : '🔊 Sound on'); return; }
  if (k === 'l') { G.overlay = G.overlay === 'log' ? null : 'log'; return; }
  if (k === 'b') { G.overlay = G.overlay === 'shop' ? null : 'shop'; return; }
  if (k === 'h') { G.overlay = G.overlay === 'help' ? null : 'help'; return; }
  if (k === 'p' || e.key === 'Escape') {
    G.overlay = G.overlay ? null : (G.mode === 'title' ? null : 'pause');
    return;
  }
  if (k === 'r' && G.mode !== 'title') { startDay(); return; }
  if (e.code === 'Space' || e.code === 'Enter') {
    if (G.mode === 'title') { startAmbient(); startDay(); }
    else if (G.mode === 'dayend' && !G.overlay) { G.day++; startDay(); }
    else press();
  }
});
window.addEventListener('keyup', (e) => {
  G.keys[e.code] = false;
  if (e.code === 'Space') release();
});

// --- deterministic screenshot staging (?shot=…&seed=7) -----------------------------
function stageShot() {
  // a rich mid-day state shared by the gameplay shots
  G.day = 3; G.dayT = 0.78; G.time = 12.4;
  G.catches = 7; G.dayCoins = 486; G.dayKg = 14.6; G.casts = 11; G.bestRarity = 2;
  save.coins = 732;
  save.upgrades = { rod: 2, line: 1, bait: 2, lure: 1 };
  save.journal = {
    minnow: { count: 9, bestKg: .34, totalCoins: 96 },
    perch: { count: 7, bestKg: 1.18, totalCoins: 164 },
    bream: { count: 5, bestKg: 2.21, totalCoins: 188 },
    trout: { count: 4, bestKg: 2.64, totalCoins: 342 },
    pike: { count: 3, bestKg: 4.9, totalCoins: 398 },
    catfish: { count: 2, bestKg: 6.7, totalCoins: 356 },
    koi: { count: 2, bestKg: 3.4, totalCoins: 486 },
    eel: { count: 1, bestKg: 2.2, totalCoins: 231 },
    golden: { count: 1, bestKg: 5.8, totalCoins: 1420 },
    boot: { count: 2, bestKg: .9, totalCoins: 2 },
  };
  G.questsDone = new Set(['q1', 'q2', 'q3']);
  if (SHOT === 'start') { G.mode = 'title'; return; }
  if (SHOT === 'play') {
    // mid-duel: line taut, a Lantern Trout thrashing at the surface
    const sp = SPECIES.find((s) => s.id === 'trout');
    G.mode = 'reel';
    G.bobber = { x: 1022, y: 566, landed: true };
    G.fight = {
      spec: { species: sp, kg: 2.64, cm: 54, coins: 153, t: .62 },
      x: 1022, y: 574, len: 168, dist: 600, maxDist: 700,
      tension: 57, stamina: .58, surgeT: 9, surging: 0, slackT: 0, holding: true, reelClickT: 9,
    };
    G.rodBend = .62;
    ripple(1022, 584, 1.6); ripple(994, 594, 1); ripple(1056, 576, .8);
    burst(1022, 568, 18, '#dff2ff', 140, 320, 3);
    toast('Lantern Trout on the line!', 'Hold to reel · keep tension in the green');
    return;
  }
  if (SHOT === 'catch') {
    const sp = SPECIES.find((s) => s.id === 'koi');
    G.mode = 'card';
    G.catches = 8; G.dayCoins = 639; G.dayKg = 18.0;
    G.card = { spec: { species: sp, kg: 3.42, cm: 68, coins: 412, t: .7 }, t: 1, isNew: true, len: 218 };
    G.rodBend = .2;
    burst(452, 280, 26, '#ffd166', 170, 220, 3.4);
    return;
  }
  if (SHOT === 'log') {
    G.mode = 'aim'; G.overlay = 'log';
    G.aim = { x: 902, y: 596 };
    return;
  }
}
if (SHOT) stageShot();

// --- main loop ---------------------------------------------------------------------
let last = performance.now();
function frame(now) {
  const dt = clamp((now - last) / 1000, 0, .05);
  last = now;
  update(dt);
  render();
  requestAnimationFrame(frame);
}
render();                       // full first frame immediately, no rAF dependency
requestAnimationFrame(frame);
