// Synthesized sound for Lantern Pier — no audio files, everything is built
// from oscillators and filtered noise in the browser. The context is created
// lazily on the first user gesture so autoplay policies stay happy.

let ctx = null;
let master = null;
let muted = false;
let ambientStarted = false;

function ensure() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return true; }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return false;
  ctx = new AC();
  master = ctx.createGain();
  master.gain.value = muted ? 0 : 0.55;
  master.connect(ctx.destination);
  return true;
}

export function setMuted(m) {
  muted = m;
  if (master) master.gain.linearRampToValueAtTime(m ? 0 : 0.55, ctx.currentTime + 0.08);
}
export const isMuted = () => muted;

function tone({ f = 440, f2 = null, type = 'sine', t = 0.2, vol = 0.2, at = 0, curve = 'exp' }) {
  if (!ensure()) return;
  const t0 = ctx.currentTime + at;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(f, t0);
  if (f2) o.frequency.exponentialRampToValueAtTime(Math.max(20, f2), t0 + t);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(vol, t0 + 0.012);
  if (curve === 'exp') g.gain.exponentialRampToValueAtTime(0.0001, t0 + t);
  else g.gain.linearRampToValueAtTime(0.0001, t0 + t);
  o.connect(g).connect(master);
  o.start(t0); o.stop(t0 + t + 0.05);
}

function noise({ t = 0.3, vol = 0.2, at = 0, f = 1200, f2 = null, q = 0.8, type = 'bandpass' }) {
  if (!ensure()) return;
  const t0 = ctx.currentTime + at;
  const len = Math.max(1, Math.floor(ctx.sampleRate * t));
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = ctx.createBufferSource(); src.buffer = buf;
  const filt = ctx.createBiquadFilter(); filt.type = type; filt.Q.value = q;
  filt.frequency.setValueAtTime(f, t0);
  if (f2) filt.frequency.exponentialRampToValueAtTime(Math.max(40, f2), t0 + t);
  const g = ctx.createGain();
  g.gain.setValueAtTime(vol, t0);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + t);
  src.connect(filt).connect(g).connect(master);
  src.start(t0);
}

// --- the pier's sound palette -------------------------------------------------
export const sfx = {
  cast()   { noise({ t: .45, vol: .16, f: 500, f2: 2400, q: 1.4 }); tone({ f: 900, f2: 1600, t: .3, vol: .03, type: 'triangle' }); },
  splash(big = 1) {
    noise({ t: .35 * big, vol: .22, f: 900, f2: 300, q: .6 });
    tone({ f: 320, f2: 90, t: .22, vol: .1, type: 'sine' });
    for (let i = 0; i < 3; i++) tone({ f: 700 + Math.random() * 700, f2: 300, t: .09, vol: .035, at: .05 + i * .07 });
  },
  nibble() { tone({ f: 620, f2: 380, t: .09, vol: .09 }); noise({ t: .08, vol: .05, f: 1600, f2: 700 }); },
  bite()   { tone({ f: 880, f2: 1320, t: .14, vol: .16, type: 'triangle' }); tone({ f: 1320, t: .18, vol: .12, at: .1, type: 'triangle' }); sfx.splash(1.2); },
  hook()   { tone({ f: 240, f2: 720, t: .16, vol: .18, type: 'triangle' }); noise({ t: .2, vol: .12, f: 2000, f2: 500 }); },
  reel()   { noise({ t: .05, vol: .07, f: 2600, q: 3 }); tone({ f: 1900, t: .03, vol: .025, type: 'square' }); },
  creak()  { tone({ f: 140 + Math.random() * 60, f2: 90, t: .25, vol: .06, type: 'sawtooth' }); },
  snap()   { noise({ t: .12, vol: .3, f: 3200, f2: 400, q: 2 }); tone({ f: 1500, f2: 200, t: .3, vol: .12, type: 'triangle' }); },
  escape() { tone({ f: 520, f2: 220, t: .4, vol: .12, type: 'triangle' }); sfx.splash(.8); },
  catchJingle(rarity = 0) {
    const base = [523, 659, 784, 1047];
    base.forEach((f, i) => tone({ f, t: .34, vol: .14, at: i * .11, type: 'triangle' }));
    if (rarity >= 2) [1319, 1568, 2093].forEach((f, i) => tone({ f, t: .5, vol: .12, at: .45 + i * .13, type: 'sine' }));
    noise({ t: .5, vol: .05, f: 6000, q: .4, type: 'highpass', at: .1 });
  },
  coin()   { tone({ f: 1568, t: .09, vol: .1, type: 'square' }); tone({ f: 2093, t: .22, vol: .09, at: .07, type: 'square' }); },
  buy()    { sfx.coin(); tone({ f: 784, t: .2, vol: .1, at: .16, type: 'triangle' }); },
  denied() { tone({ f: 196, t: .18, vol: .12, type: 'square' }); tone({ f: 185, t: .26, vol: .12, at: .14, type: 'square' }); },
  click()  { tone({ f: 740, f2: 560, t: .06, vol: .07, type: 'triangle' }); },
  quest()  { [659, 880, 1109].forEach((f, i) => tone({ f, t: .3, vol: .12, at: i * .1, type: 'triangle' })); },
  bird()   { const f = 2200 + Math.random() * 900; tone({ f, f2: f * 1.35, t: .12, vol: .035 }); tone({ f: f * 1.2, f2: f * .9, t: .14, vol: .03, at: .16 }); },
  frog()   { tone({ f: 180, f2: 120, t: .16, vol: .05, type: 'square' }); tone({ f: 170, f2: 110, t: .14, vol: .04, at: .2, type: 'square' }); },
};

// Gentle looping water: filtered noise with a slow breathing LFO, plus the
// occasional distant bird or frog scheduled by the game loop.
export function startAmbient() {
  if (ambientStarted || !ensure()) return;
  ambientStarted = true;
  const len = ctx.sampleRate * 3;
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = buf.getChannelData(0);
  let last = 0;
  for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1; last = (last + 0.02 * w) / 1.02; d[i] = last * 3.2; }
  const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true;
  const filt = ctx.createBiquadFilter(); filt.type = 'lowpass'; filt.frequency.value = 520;
  const g = ctx.createGain(); g.gain.value = 0.05;
  const lfo = ctx.createOscillator(); lfo.frequency.value = 0.09;
  const lfoGain = ctx.createGain(); lfoGain.gain.value = 0.028;
  lfo.connect(lfoGain).connect(g.gain);
  const lfo2 = ctx.createOscillator(); lfo2.frequency.value = 0.05;
  const lfo2Gain = ctx.createGain(); lfo2Gain.gain.value = 180;
  lfo2.connect(lfo2Gain).connect(filt.frequency);
  src.connect(filt).connect(g).connect(master);
  src.start(); lfo.start(); lfo2.start();
}
