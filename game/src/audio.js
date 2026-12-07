// All sound is synthesised with WebAudio: no audio files, no network. The
// context is created on the first user gesture (browsers block audio before
// one); in screenshot mode nothing ever calls it, so it stays silent there.

export function createAudio() {
  let context = null;
  let muted = false;
  let noiseBuffer = null;

  function ensure() {
    if (context) return context;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      context = new AC();
      const length = context.sampleRate * 1;
      noiseBuffer = context.createBuffer(1, length, context.sampleRate);
      const data = noiseBuffer.getChannelData(0);
      for (let i = 0; i < length; i += 1) data[i] = Math.random() * 2 - 1;
    } catch {
      context = null;
    }
    return context;
  }

  function tone(freq, dur, type, gain, slideTo) {
    const ctx = ensure();
    if (!ctx || muted) return;
    try {
      const osc = ctx.createOscillator();
      const amp = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, ctx.currentTime);
      if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, ctx.currentTime + dur);
      amp.gain.setValueAtTime(gain, ctx.currentTime);
      amp.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + dur);
      osc.connect(amp).connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + dur);
    } catch { /* sound is decoration: never break the game */ }
  }

  function noise(dur, gain, filterFreq, slideTo) {
    const ctx = ensure();
    if (!ctx || muted || !noiseBuffer) return;
    try {
      const src = ctx.createBufferSource();
      src.buffer = noiseBuffer;
      src.loop = true;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(filterFreq, ctx.currentTime);
      if (slideTo) filter.frequency.exponentialRampToValueAtTime(slideTo, ctx.currentTime + dur);
      const amp = ctx.createGain();
      amp.gain.setValueAtTime(gain, ctx.currentTime);
      amp.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + dur);
      src.connect(filter).connect(amp).connect(ctx.destination);
      src.start();
      src.stop(ctx.currentTime + dur);
    } catch { /* sound is decoration */ }
  }

  return {
    /** Call from a user gesture so the browser allows audio. */
    unlock() {
      const ctx = ensure();
      if (ctx && ctx.state === 'suspended') ctx.resume().catch(() => {});
    },
    toggleMute() {
      muted = !muted;
      return muted;
    },
    isMuted() {
      return muted;
    },
    kick(power) {
      tone(150 + power * 60, 0.12, 'sine', 0.5, 55);
      noise(0.06, 0.25, 900);
    },
    pass() {
      tone(320, 0.08, 'sine', 0.25, 180);
    },
    bounce() {
      tone(190, 0.06, 'sine', 0.12, 120);
    },
    tackle() {
      noise(0.12, 0.3, 500, 200);
    },
    /** One long blast for kickoff, three short ones for full time. */
    whistle(times) {
      const ctx = ensure();
      if (!ctx || muted) return;
      for (let i = 0; i < times; i += 1) {
        const delay = i * 0.35;
        setTimeout(() => tone(2350, 0.28, 'square', 0.12), delay * 1000);
      }
    },
    /** The crowd swells when the ball crosses the line. */
    cheer() {
      noise(2.2, 0.5, 1100, 500);
      tone(523, 0.5, 'triangle', 0.12);
      tone(659, 0.5, 'triangle', 0.1);
      tone(784, 0.7, 'triangle', 0.12);
    },
    click() {
      tone(660, 0.05, 'sine', 0.15);
    },
  };
}
