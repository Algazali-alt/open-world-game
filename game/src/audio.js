// audio.js — Aurelia's sound, all synthesised live with WebAudio:

export function createAudio() {
  let ctx = null;
  let master = null;
  let musicGain = null;
  let started = false;
  let chordIndex = 0;
  let nextChordAt = 0;
  let muted = false;

  const CHORDS = [
    [220.0,261.63,329.63,440.0],
    [174.61,220.0,261.63,349.23],
    [196.0,261.63,329.63,392.0],
    [196.0,246.94,293.66,392.0],
  ];
  const MELODY = [440,523.25,659.25,783.99,880,659.25,587.33,523.25];

  function ensure() {
    if (ctx) return true;
    try {
      ctx = new (window.AudioContext || window.webkitAudioContext)();
    } catch {
      return false;
    }
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.85;
    master.connect(ctx.destination);
    musicGain = ctx.createGain();
    musicGain.gain.value = 0.5;
    musicGain.connect(master);
    return true;
  }

  function tone(freq, { type = 'sine', dur = 0.4, vol = 0.2, when = 0, slide = 0, dest = null } = {}) {
    if (!ctx) return;
    const t0 = ctx.currentTime + when;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slide) osc.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t0 + dur);
    gain.gain.setValueAtTime(0, t0);
    gain.gain.linearRampToValueAtTime(vol, t0 + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(gain).connect(dest || master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.05);
  }
  function noise({ dur = 0.3, vol = 0.15, when = 0, low = 400, high = 2400 } = {}) {
    if (!ctx) return;
    const t0 = ctx.currentTime + when;
    const len = Math.max(1, Math.floor(ctx.sampleRate * dur));
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(low, t0);
    filter.frequency.exponentialRampToValueAtTime(high, t0 + dur);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(vol, t0);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(filter).connect(gain).connect(master);
    src.start(t0);
  }

  function scheduleMusic() {
    if (!ctx || !started) return;
    while (nextChordAt < ctx.currentTime + 2.5) {
      const when = Math.max(0, nextChordAt - ctx.currentTime);
      const chord = CHORDS[chordIndex % CHORDS.length];
      for (const f of chord) {
        tone(f, { type: 'triangle', dur: 6.4, vol: 0.055, when, dest: musicGain });
        tone(f * 2, { type: 'sine', dur: 6.4, vol: 0.016, when, dest: musicGain });
      }
      const notes = [...chord, chord[2] * 2, chord[1] * 2];
      notes.forEach((f, i) => {
        if (Math.random() < 0.16) return;
        tone(f * 2, { type: 'sine', dur: 1.7, vol: 0.075, when: when + i * 0.62, dest: musicGain });
      });
      if (chordIndex % 2 === 0) {
        const m = MELODY[(chordIndex * 3) % MELODY.length];
        tone(m, { type: 'sine', dur: 2.6, vol: 0.06, when: when + 1.4, dest: musicGain });
        tone(m * 0.75, { type: 'sine', dur: 2.2, vol: 0.045, when: when + 3.6, dest: musicGain });
      }
      chordIndex++;
      nextChordAt += 6.2;
    }
  }

  const SFX = {
    coin() { tone(1318, { dur: 0.16, vol: 0.14 }); tone(1760, { dur: 0.24, vol: 0.12, when: 0.06 }); },
    shard() {
      [880,1174.66,1567.98].forEach((f, i) => tone(f, { dur: 0.65, vol: 0.13, when: i * 0.09 }));
    },
    talk() { tone(523.25, { type: 'triangle', dur: 0.16, vol: 0.10 }); tone(659.25, { type: 'triangle', dur: 0.2, vol: 0.09, when: 0.09 }); },
    jump() { tone(330, { type: 'sine', dur: 0.24, vol: 0.11, slide: 240 }); },
    land() { noise({ dur: 0.16, vol: 0.10, low: 220, high: 700 }); },
    enter() { tone(392, { type: 'triangle', dur: 0.2, vol: 0.12 }); tone(587.33, { type: 'triangle', dur: 0.3, vol: 0.12, when: 0.1 }); },
    exit() { tone(587.33, { type: 'triangle', dur: 0.18, vol: 0.10 }); tone(392, { type: 'triangle', dur: 0.26, vol: 0.10, when: 0.09 }); },
    bump() { noise({ dur: 0.22, vol: 0.16, low: 160, high: 500 }); tone(98, { dur: 0.25, vol: 0.16 }); },
    engine() { tone(82 + Math.random() * 14, { type: 'sawtooth', dur: 0.42, vol: 0.028 }); },
    beacon() {
      noise({ dur: 0.7, vol: 0.12, low: 500, high: 3200 });
      [659.25,880,1318.5].forEach((f, i) => tone(f, { dur: 1.1, vol: 0.12, when: 0.08 + i * 0.13 }));
    },
    bell() {
      [523.25,784.88,1046.5,1568].forEach((f, i) =>
        tone(f, { dur: 3.4 - i * 0.5, vol: 0.14 - i * 0.028, when: i * 0.02 }));
    },
    discover() { [587.33,739.99,880].forEach((f, i) => tone(f, { type: 'triangle', dur: 0.8, vol: 0.12, when: i * 0.12 })); },
    quest() {
      [523.25,659.25,783.99,1046.5].forEach((f, i) =>
        tone(f, { type: 'triangle', dur: 0.9, vol: 0.15, when: i * 0.13 }));
      noise({ dur: 0.5, vol: 0.05, low: 2000, high: 6000, when: 0.2 });
    },
    race() { [440,440,880].forEach((f, i) => tone(f, { type: 'square', dur: 0.22, vol: 0.07, when: i * 0.24 })); },
    checkpoint() { tone(987.77, { dur: 0.3, vol: 0.14 }); tone(1318.5, { dur: 0.45, vol: 0.13, when: 0.1 }); },
    fail() { tone(392, { type: 'triangle', dur: 0.4, vol: 0.12 }); tone(311.13, { type: 'triangle', dur: 0.6, vol: 0.12, when: 0.22 }); },
    finale() {
      [261.63,329.63,392,523.25,659.25,783.99,1046.5].forEach((f, i) =>
        tone(f, { type: 'triangle', dur: 2.4, vol: 0.15, when: i * 0.17 }));
      for (let i = 0; i < 5; i++) noise({ dur: 0.8, vol: 0.09, low: 900, high: 4200, when: 0.5 + i * 0.42 });
    },
    swing() { noise({ dur: 0.18, vol: 0.10, low: 900, high: 3800 }); },
    click() { tone(740, { type: 'triangle', dur: 0.1, vol: 0.09 }); },
  };

  return {
    start() {
      if (!ensure()) return;
      if (ctx.state === 'suspended') ctx.resume();
      if (!started) {
        started = true;
        nextChordAt = ctx.currentTime + 0.15;
      }
    },
    update() { scheduleMusic(); },
    play(name) {
      if (!ctx || muted) return;
      if (ctx.state === 'suspended') ctx.resume();
      const fn = SFX[name];
      if (fn) fn();
    },
    toggleMute() {
      muted = !muted;
      if (master) master.gain.value = muted ? 0 : 0.85;
      return muted;
    },
    get muted() { return muted; },
  };
}
