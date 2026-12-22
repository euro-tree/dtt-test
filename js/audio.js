// Synthesized Web Audio API Arcade Sound Engine (zero external mp3 files)

class ArcadeAudio {
  constructor() {
    this.ctx = null;
    this.enabled = true;
  }

  setEnabled(flag) {
    this.enabled = !!flag;
  }

  ensureContext() {
    if (!this.enabled) return null;
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      this.ctx = new AC();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  tone(freq, { duration = 0.14, type = 'triangle', gain = 0.14, delay = 0, slideTo = null } = {}) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const start = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const amp = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, start + duration);
    amp.gain.setValueAtTime(0.0001, start);
    amp.gain.linearRampToValueAtTime(gain, start + 0.015);
    amp.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    osc.connect(amp);
    amp.connect(ctx.destination);
    osc.start(start);
    osc.stop(start + duration + 0.02);
  }

  tap() {
    this.tone(420, { duration: 0.045, type: 'sine', gain: 0.06, slideTo: 520 });
  }

  correct(streak = 1) {
    // Rising pentatonic pitch with streak for juicy game feel
    const boost = Math.min(streak - 1, 8) * 32;
    this.tone(523.25 + boost, { duration: 0.13, type: 'triangle', gain: 0.14, delay: 0 });
    this.tone(659.25 + boost, { duration: 0.16, type: 'triangle', gain: 0.15, delay: 0.065 });
    if (streak >= 3) {
      this.tone(783.99 + boost, { duration: 0.22, type: 'sine', gain: 0.13, delay: 0.13 });
    }
  }

  wrong() {
    this.tone(210, { duration: 0.16, type: 'sawtooth', gain: 0.07, slideTo: 155, delay: 0 });
    this.tone(165, { duration: 0.2, type: 'triangle', gain: 0.09, slideTo: 118, delay: 0.09 });
  }

  heartBreak() {
    this.tone(300, { duration: 0.12, type: 'sawtooth', gain: 0.09, slideTo: 110, delay: 0 });
    this.tone(180, { duration: 0.28, type: 'triangle', gain: 0.11, slideTo: 65, delay: 0.08 });
  }

  tick(critical = false) {
    this.tone(critical ? 920 : 620, { duration: 0.04, type: 'square', gain: critical ? 0.045 : 0.025 });
  }

  levelUp() {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, i) => {
      this.tone(n, { duration: 0.22, type: 'triangle', gain: 0.13, delay: i * 0.075 });
    });
  }

  passFanfare() {
    const notes = [523.25, 659.25, 783.99, 1046.5, 1318.5];
    notes.forEach((n, i) => {
      this.tone(n, { duration: 0.28, type: 'triangle', gain: 0.12, delay: i * 0.09 });
    });
  }

  finishFail() {
    this.tone(330, { duration: 0.18, type: 'triangle', gain: 0.1, delay: 0 });
    this.tone(277.2, { duration: 0.26, type: 'triangle', gain: 0.1, delay: 0.14 });
  }
}

export const audio = new ArcadeAudio();
