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

/* ============================================================
   八音盒 BGM：纯 Web Audio 合成的 3/4 拍小圆舞曲
   ============================================================ */
class MusicBox {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.playing = false;
    this.muted = false;
    this.timer = null;
    this.step = 0;
    this.nextTime = 0;
    this.volume = 0.085;

    // 8 小节 × 3 拍，C 大调五声音阶，甜而不腻
    this.melody = [76, 79, 84, 81, 79, 76, 77, 81, 84, 83, 79, 74,
                   76, 79, 84, 84, 83, 81, 81, 79, 77, 74, 79, 83];
    this.bass = [48, 45, 41, 43, 48, 45, 41, 43];
    this.beat = 0.6;      // 100 BPM
    this.beatsPerBar = 3;
    this.stepsPerLoop = this.melody.length;
  }

  midiToFreq(m) {
    return 440 * Math.pow(2, (m - 69) / 12);
  }

  ensureContext() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.0001;
      this.master.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
    return this.ctx;
  }

  // 单颗音粒：两个正弦叠加，短促起音 + 长衰减，像金属琴片
  pluck(freq, time, dur, vol) {
    const ctx = this.ctx;
    const o1 = ctx.createOscillator();
    const o2 = ctx.createOscillator();
    const g = ctx.createGain();
    const g2 = ctx.createGain();

    o1.type = 'sine';
    o1.frequency.value = freq;
    o2.type = 'sine';
    o2.frequency.value = freq * 2.005;
    g2.gain.value = 0.24;

    g.gain.setValueAtTime(0.0001, time);
    g.gain.exponentialRampToValueAtTime(vol, time + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, time + dur);

    o1.connect(g);
    o2.connect(g2);
    g2.connect(g);
    g.connect(this.master);

    o1.start(time);
    o2.start(time);
    o1.stop(time + dur + 0.05);
    o2.stop(time + dur + 0.05);
  }

  playStep(step, time) {
    const beatInBar = step % this.beatsPerBar;
    const bar = Math.floor(step / this.beatsPerBar);

    // 低音：每小节第一拍
    if (beatInBar === 0) {
      this.pluck(this.midiToFreq(this.bass[bar % this.bass.length]), time, 1.6, 0.16);
    }

    // 主旋律
    const m = this.melody[step];
    if (m) this.pluck(this.midiToFreq(m), time, 1.3, 0.2);

    // 高音点缀：每小节第三拍，偶尔加一颗
    if (beatInBar === 2 && Math.random() < 0.45) {
      this.pluck(this.midiToFreq(m + 12), time + 0.03, 0.9, 0.06);
    }
  }

  scheduler() {
    if (!this.playing) return;
    const ctx = this.ctx;
    while (this.nextTime < ctx.currentTime + 0.7) {
      this.playStep(this.step, this.nextTime);
      this.step = (this.step + 1) % this.stepsPerLoop;
      this.nextTime += this.beat;
    }
  }

  start(fadeIn) {
    if (this.playing) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    this.playing = true;
    this.step = 0;
    this.nextTime = ctx.currentTime + 0.12;

    const target = this.muted ? 0.0001 : this.volume;
    this.master.gain.cancelScheduledValues(ctx.currentTime);
    this.master.gain.setValueAtTime(0.0001, ctx.currentTime);
    this.master.gain.exponentialRampToValueAtTime(target, ctx.currentTime + (fadeIn || 2.2));

    clearInterval(this.timer);
    this.timer = setInterval(() => this.scheduler(), 120);
  }

  stop(fadeOut) {
    if (!this.playing) return;
    this.playing = false;
    clearInterval(this.timer);
    this.timer = null;
    const ctx = this.ctx;
    if (!ctx) return;
    this.master.gain.cancelScheduledValues(ctx.currentTime);
    this.master.gain.setTargetAtTime(0.0001, ctx.currentTime, (fadeOut || 0.9) / 3);
  }

  setMuted(muted) {
    this.muted = !!muted;
    const ctx = this.ctx;
    if (!ctx) return;
    this.master.gain.cancelScheduledValues(ctx.currentTime);
    this.master.gain.setTargetAtTime(
      this.muted ? 0.0001 : (this.playing ? this.volume : 0.0001),
      ctx.currentTime,
      0.25
    );
  }
}

window.musicBox = new MusicBox();
