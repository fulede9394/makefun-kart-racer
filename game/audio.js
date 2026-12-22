'use strict';
/* Cinder Circuit sound: every noise is synthesized with WebAudio.
   No audio files, no network. The context starts on a user gesture. */
const Sound = (() => {
  let ctx = null;
  let master = null;
  let engineOsc = null;
  let engineGain = null;
  let engineFilter = null;
  let muted = false;

  function ensure() {
    if (ctx) {
      if (ctx.state === 'suspended') ctx.resume();
      return true;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.5;
    master.connect(ctx.destination);
    startEngine();
    return true;
  }

  function startEngine() {
    engineOsc = ctx.createOscillator();
    engineOsc.type = 'sawtooth';
    engineOsc.frequency.value = 55;
    const sub = ctx.createOscillator();
    sub.type = 'square';
    sub.frequency.value = 28;
    engineFilter = ctx.createBiquadFilter();
    engineFilter.type = 'lowpass';
    engineFilter.frequency.value = 420;
    engineFilter.Q.value = 2.2;
    engineGain = ctx.createGain();
    engineGain.gain.value = 0;
    engineOsc.connect(engineFilter);
    sub.connect(engineFilter);
    engineFilter.connect(engineGain);
    engineGain.connect(master);
    engineOsc.start();
    sub.start();
    engineOsc._sub = sub;
  }

  /* speed01: 0..1.2 of top speed, racing: whether the engine should hum */
  function engine(speed01, racing, boosting) {
    if (!ctx || !engineOsc) return;
    const t = ctx.currentTime;
    const rpm = 52 + Math.max(0, speed01) * 165 + (boosting ? 26 : 0);
    engineOsc.frequency.setTargetAtTime(rpm, t, 0.06);
    engineOsc._sub.frequency.setTargetAtTime(rpm * 0.5 + 2, t, 0.06);
    engineFilter.frequency.setTargetAtTime(360 + speed01 * 1500, t, 0.08);
    engineGain.gain.setTargetAtTime(racing ? 0.055 : 0, t, 0.12);
  }

  function tone(freq, dur, type, vol, slideTo, delay) {
    if (!ctx) return;
    const t0 = ctx.currentTime + (delay || 0);
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type || 'sine';
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
    gain.gain.setValueAtTime(vol || 0.18, t0);
    gain.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    osc.connect(gain);
    gain.connect(master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  function noise(dur, vol, filterFreq, delay) {
    if (!ctx) return;
    const t0 = ctx.currentTime + (delay || 0);
    const len = Math.max(1, Math.floor(ctx.sampleRate * dur));
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = filterFreq || 900;
    const gain = ctx.createGain();
    gain.gain.value = vol || 0.2;
    src.connect(filter);
    filter.connect(gain);
    gain.connect(master);
    src.start(t0);
  }

  const api = {
    ensure,
    engine,
    get muted() { return muted; },
    toggleMute() {
      muted = !muted;
      if (master) master.gain.value = muted ? 0 : 0.5;
      return muted;
    },
    countBeep(final) {
      tone(final ? 880 : 440, final ? 0.55 : 0.22, 'square', 0.16);
    },
    pickup() {
      tone(660, 0.12, 'triangle', 0.2);
      tone(990, 0.16, 'triangle', 0.2, null, 0.09);
      tone(1320, 0.22, 'triangle', 0.18, null, 0.18);
    },
    boost() {
      noise(0.55, 0.22, 1400);
      tone(300, 0.5, 'sawtooth', 0.07, 920);
    },
    shield() {
      tone(520, 0.3, 'sine', 0.18, 1040);
      tone(780, 0.35, 'sine', 0.12, 1560, 0.08);
    },
    oil() { tone(500, 0.35, 'sine', 0.16, 140); },
    spark() {
      tone(1500, 0.3, 'square', 0.08, 2400);
      noise(0.25, 0.1, 3200);
    },
    crash() {
      noise(0.22, 0.3, 300);
      tone(120, 0.25, 'triangle', 0.22, 55);
    },
    spin() { tone(900, 0.7, 'triangle', 0.16, 180); },
    lap() {
      tone(784, 0.16, 'square', 0.13);
      tone(1046, 0.28, 'square', 0.13, null, 0.15);
    },
    finish(win) {
      const notes = win ? [523, 659, 784, 1046, 1318] : [392, 370, 349, 311];
      notes.forEach((n, i) => tone(n, 0.34, 'triangle', 0.2, null, i * 0.17));
    },
    click() { tone(720, 0.08, 'triangle', 0.14); },
  };
  return api;
})();
