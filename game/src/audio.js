// Skyseed's sound is made entirely with the Web Audio API: short tones and filtered noise for the
// tool, warm plucks when a living block climbs, a rising arpeggio for a shard and a chime for the
// crystal. Nothing is downloaded, and the audio context only wakes on the player's first click.
export class Sound {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.lastGrow = 0;
  }

  /** Called from a real click; browsers only let audio start from a gesture. */
  wake() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.32;
      this.master.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
  }

  /** A single shaped tone, optionally sliding from one pitch to another. */
  tone(freq, duration, { type = 'sine', gain = 0.2, slide = 0, delay = 0 } = {}) {
    if (!this.ctx) return;
    const now = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const amp = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (slide) osc.frequency.exponentialRampToValueAtTime(Math.max(30, slide), now + duration);
    amp.gain.setValueAtTime(0.0001, now);
    amp.gain.exponentialRampToValueAtTime(gain, now + 0.012);
    amp.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(amp);
    amp.connect(this.master);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  /** A puff of filtered noise, for soil and stone giving way. */
  crunch(duration = 0.09, gain = 0.16, cutoff = 1400) {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const frames = Math.floor(this.ctx.sampleRate * duration);
    const buffer = this.ctx.createBuffer(1, frames, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < frames; i += 1) {
      const fade = 1 - i / frames;
      data[i] = (Math.random() * 2 - 1) * fade * fade;
    }
    const source = this.ctx.createBufferSource();
    source.buffer = buffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = cutoff;
    const amp = this.ctx.createGain();
    amp.gain.value = gain;
    source.connect(filter);
    filter.connect(amp);
    amp.connect(this.master);
    source.start(now);
  }

  mine() {
    this.crunch(0.1, 0.2, 1100);
    this.tone(150, 0.08, { type: 'triangle', gain: 0.12, slide: 90 });
  }

  prune() {
    this.crunch(0.12, 0.16, 2600);
    this.tone(420, 0.1, { type: 'triangle', gain: 0.1, slide: 260 });
  }

  place() {
    this.tone(210, 0.09, { type: 'square', gain: 0.09, slide: 150 });
    this.crunch(0.06, 0.12, 900);
  }

  plant() {
    this.tone(520, 0.12, { type: 'sine', gain: 0.12, slide: 700 });
    this.tone(780, 0.16, { type: 'sine', gain: 0.08, delay: 0.05 });
  }

  /** A gentle chime, thinned out so a field of towers does not turn into a siren. */
  grow(volume = 1) {
    if (!this.ctx) return;
    if (this.ctx.currentTime - this.lastGrow < 0.09) return;
    this.lastGrow = this.ctx.currentTime;
    this.tone(660, 0.14, { type: 'sine', gain: 0.07 * volume, slide: 880 });
  }

  spread() {
    this.tone(300, 0.2, { type: 'triangle', gain: 0.11, slide: 220 });
  }

  shard() {
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
      this.tone(f, 0.28, { type: 'sine', gain: 0.11, delay: i * 0.07 });
    });
  }

  seal() {
    this.tone(180, 0.5, { type: 'sawtooth', gain: 0.05, slide: 320 });
  }

  win() {
    [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, i) => {
      this.tone(f, 0.9, { type: 'sine', gain: 0.12, delay: i * 0.11 });
      this.tone(f / 2, 0.9, { type: 'triangle', gain: 0.06, delay: i * 0.11 });
    });
  }

  lose() {
    [392, 329.63, 261.63, 196].forEach((f, i) => {
      this.tone(f, 0.55, { type: 'triangle', gain: 0.13, delay: i * 0.13 });
    });
  }

  click() {
    this.tone(880, 0.05, { type: 'sine', gain: 0.07 });
  }
}
