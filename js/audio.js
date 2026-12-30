/* ============================================================
   audio.js — Procedural arcade sound effects via Web Audio API
   No external sound files: engine, coin, nitro, crash and
   game-over sounds are synthesized on demand.
   ============================================================ */
(function (TR) {
  'use strict';

  class AudioManager {
    constructor(storage) {
      this.storage = storage;
      const settings = storage ? storage.getSettings() : { sound: true };
      this.enabled = settings.sound !== false;
      this.ctx = null;
      this.master = null;
      this.engine = null;
      this.noiseBuffer = null;
    }

    /** Lazily create the AudioContext on the first user gesture. */
    unlock() {
      if (!this.enabled) return false;
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return false;

      if (!this.ctx) {
        this.ctx = new AudioCtx();
        this.master = this.ctx.createGain();
        this.master.gain.value = 0.42;
        this.master.connect(this.ctx.destination);
      }
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(function () {});
      }
      return true;
    }

    setEnabled(enabled) {
      this.enabled = !!enabled;
      if (this.storage) this.storage.setSettings({ sound: this.enabled });
      if (!this.enabled) {
        this.stopEngine();
      } else if (this.unlock() && this.master) {
        this.master.gain.setTargetAtTime(0.42, this.ctx.currentTime, 0.03);
      }
      return this.enabled;
    }

    toggle() {
      return this.setEnabled(!this.enabled);
    }

    /* ---------------- Continuous engine ---------------- */

    startEngine() {
      if (!this.unlock() || this.engine) return;

      const t = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const sub = this.ctx.createOscillator();
      const filter = this.ctx.createBiquadFilter();
      const gain = this.ctx.createGain();

      osc.type = 'sawtooth';
      osc.frequency.value = 62;
      sub.type = 'triangle';
      sub.frequency.value = 31;
      filter.type = 'lowpass';
      filter.frequency.value = 340;
      gain.gain.value = 0.0001;

      osc.connect(filter);
      sub.connect(filter);
      filter.connect(gain);
      gain.connect(this.master);
      osc.start(t);
      sub.start(t);

      this.engine = { osc: osc, sub: sub, filter: filter, gain: gain };
    }

    updateEngine(speedRatio, nitroActive) {
      if (!this.engine || !this.ctx || !this.enabled) return;
      const t = this.ctx.currentTime;
      const ratio = Math.max(0, Math.min(1, speedRatio));
      const freq = 52 + ratio * 105 + (nitroActive ? 34 : 0);

      this.engine.osc.frequency.setTargetAtTime(freq, t, 0.06);
      this.engine.sub.frequency.setTargetAtTime(freq * 0.5, t, 0.06);
      this.engine.filter.frequency.setTargetAtTime(280 + ratio * 760 + (nitroActive ? 460 : 0), t, 0.07);
      this.engine.gain.gain.setTargetAtTime(0.075 + ratio * 0.075 + (nitroActive ? 0.03 : 0), t, 0.06);
    }

    stopEngine() {
      if (!this.engine) return;
      const engine = this.engine;
      this.engine = null;
      if (!this.ctx || !this.master) return;

      const t = this.ctx.currentTime;
      try {
        engine.gain.gain.cancelScheduledValues(t);
        engine.gain.gain.setTargetAtTime(0.0001, t, 0.025);
        engine.osc.stop(t + 0.12);
        engine.sub.stop(t + 0.12);
      } catch (err) {
        /* Oscillator already stopped. */
      }
    }

    /* ---------------- One-shot effects ---------------- */

    /** Simple pitched tone with an envelope and optional pitch slide. */
    tone(options) {
      if (!this.unlock() || !this.master) return;
      const t = this.ctx.currentTime + (options.delay || 0);
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();

      osc.type = options.type || 'square';
      osc.frequency.setValueAtTime(options.freq, t);
      if (options.to) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(1, options.to), t + options.duration);
      }

      const volume = options.volume == null ? 0.2 : options.volume;
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(volume, t + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + options.duration);

      osc.connect(gain);
      gain.connect(this.master);
      osc.start(t);
      osc.stop(t + options.duration + 0.02);
    }

    /** Cached white-noise buffer for skids, impacts and boost whoosh. */
    getNoiseBuffer() {
      if (this.noiseBuffer) return this.noiseBuffer;
      const length = Math.floor(this.ctx.sampleRate * 0.8);
      const buffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < length; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      this.noiseBuffer = buffer;
      return buffer;
    }

    noise(duration, filterFreq, volume, delay) {
      if (!this.unlock() || !this.master) return;
      const t = this.ctx.currentTime + (delay || 0);
      const source = this.ctx.createBufferSource();
      const filter = this.ctx.createBiquadFilter();
      const gain = this.ctx.createGain();

      source.buffer = this.getNoiseBuffer();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(filterFreq, t);
      filter.frequency.exponentialRampToValueAtTime(Math.max(80, filterFreq * 0.2), t + duration);

      gain.gain.setValueAtTime(volume, t);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + duration);

      source.connect(filter);
      filter.connect(gain);
      gain.connect(this.master);
      source.start(t);
      source.stop(t + duration + 0.02);
    }

    playCoin() {
      this.tone({ freq: 988, to: 1319, type: 'square', duration: 0.09, volume: 0.18 });
      this.tone({ freq: 1319, to: 1760, type: 'square', duration: 0.11, volume: 0.16, delay: 0.08 });
    }

    playNitro() {
      this.tone({ freq: 140, to: 760, type: 'sawtooth', duration: 0.35, volume: 0.2 });
      this.noise(0.42, 2600, 0.16);
    }

    playNearMiss() {
      this.tone({ freq: 520, to: 290, type: 'triangle', duration: 0.14, volume: 0.12 });
    }

    playOil() {
      this.tone({ freq: 240, to: 90, type: 'sawtooth', duration: 0.3, volume: 0.16 });
      this.noise(0.3, 900, 0.12);
    }

    playCrash() {
      this.noise(0.55, 1600, 0.45);
      this.tone({ freq: 160, to: 32, type: 'sawtooth', duration: 0.5, volume: 0.32 });
      this.tone({ freq: 90, to: 28, type: 'square', duration: 0.42, volume: 0.2, delay: 0.04 });
    }

    playGameOver() {
      const notes = [392, 330, 262, 196];
      notes.forEach(function (freq, i) {
        this.tone({
          freq: freq,
          type: 'square',
          duration: 0.24,
          volume: 0.17,
          delay: 0.34 + i * 0.18
        });
      }, this);
    }

    playHighScore() {
      const notes = [523, 659, 784, 1047];
      notes.forEach(function (freq, i) {
        this.tone({ freq: freq, type: 'square', duration: 0.14, volume: 0.16, delay: i * 0.09 });
      }, this);
    }

    playUi() {
      this.tone({ freq: 660, to: 880, type: 'square', duration: 0.07, volume: 0.11 });
    }
  }

  TR.AudioManager = AudioManager;
})(window.TurboRush = window.TurboRush || {});
