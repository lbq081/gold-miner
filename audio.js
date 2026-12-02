// Web Audio API procedural sound effects for Gold Miner
class SoundManager {
  constructor() {
    this.ctx = null;
    this.muted = false;
  }

  ensureContext() {
    if (this.muted) return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === "suspended") {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  toggleMute() {
    this.muted = !this.muted;
    return this.muted;
  }

  playTone(freq, duration, type = "sine", volume = 0.14, slideTo = null, delay = 0) {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (slideTo !== null) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), now + duration);
    }

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(volume, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  playLaunch() {
    this.playTone(320, 0.14, "triangle", 0.12, 160);
  }

  playGrab(kind) {
    if (kind === "diamond") {
      this.playTone(880, 0.12, "sine", 0.15, 1320);
      this.playTone(1320, 0.18, "sine", 0.12, 1760, 0.06);
    } else if (kind === "gold") {
      this.playTone(520, 0.14, "triangle", 0.14, 720);
    } else if (kind === "rock") {
      this.playTone(130, 0.14, "square", 0.09, 80);
    } else {
      this.playTone(440, 0.14, "sine", 0.12, 660);
    }
  }

  playScore(value) {
    if (value >= 500) {
      this.playTone(523.25, 0.1, "triangle", 0.14);
      this.playTone(659.25, 0.1, "triangle", 0.14, null, 0.08);
      this.playTone(783.99, 0.12, "triangle", 0.14, null, 0.16);
      this.playTone(1046.5, 0.24, "triangle", 0.16, null, 0.24);
    } else if (value >= 100) {
      this.playTone(587.33, 0.1, "sine", 0.14);
      this.playTone(880, 0.18, "sine", 0.15, null, 0.09);
    } else {
      this.playTone(400, 0.1, "sine", 0.1, 460);
    }
  }

  playExplosion() {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const duration = 0.42;
    const bufferSize = Math.floor(ctx.sampleRate * duration);
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / bufferSize, 1.8);
    }

    const noise = ctx.createBufferSource();
    noise.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(900, ctx.currentTime);
    filter.frequency.exponentialRampToValueAtTime(90, ctx.currentTime + duration);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.35, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + duration);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    noise.start();
  }

  playBuy() {
    this.playTone(660, 0.08, "sine", 0.14);
    this.playTone(990, 0.18, "sine", 0.14, null, 0.08);
  }

  playLevelClear() {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, idx) => {
      this.playTone(n, 0.18, "triangle", 0.15, null, idx * 0.11);
    });
  }

  playGameOver() {
    const notes = [392, 349.23, 311.13, 261.63];
    notes.forEach((n, idx) => {
      this.playTone(n, 0.22, "sawtooth", 0.08, null, idx * 0.14);
    });
  }

  playTick() {
    this.playTone(880, 0.04, "square", 0.05);
  }
}

window.soundFX = new SoundManager();
