(function (global) {
  "use strict";

  const Halcyon = (global.Halcyon = global.Halcyon || {});

  /**
   * Self-contained Web Audio API synthesizer for ambient cove music, gentle
   * water waves, brass ring clicks, alignment chimes, and dash whooshes.
   */
  class AudioManager {
    constructor(config) {
      this.config = config;
      this.ctx = null;
      this.masterGain = null;
      this.ambientStarted = false;
      this.lastTickTime = 0;
      this.enabled = this._loadEnabled();
    }

    _loadEnabled() {
      try {
        const stored = global.localStorage && global.localStorage.getItem("halcyon.soundEnabled");
        return stored === null ? true : stored === "true";
      } catch (_err) {
        return true;
      }
    }

    _saveEnabled() {
      try {
        if (global.localStorage) {
          global.localStorage.setItem("halcyon.soundEnabled", String(this.enabled));
        }
      } catch (_err) {
        // Ignore storage errors
      }
    }

    isEnabled() {
      return this.enabled;
    }

    setEnabled(value) {
      this.enabled = Boolean(value);
      this._saveEnabled();
      if (this.masterGain && this.ctx) {
        this.masterGain.gain.setTargetAtTime(this.enabled ? 0.32 : 0, this.ctx.currentTime, 0.08);
      }
      if (this.enabled) {
        this.unlock();
      }
      return this.enabled;
    }

    toggle() {
      return this.setEnabled(!this.enabled);
    }

    unlock() {
      if (!this.enabled) {
        return;
      }
      const AudioCtx = global.AudioContext || global.webkitAudioContext;
      if (!AudioCtx) {
        return;
      }
      if (!this.ctx) {
        try {
          this.ctx = new AudioCtx();
          this.masterGain = this.ctx.createGain();
          this.masterGain.gain.value = this.enabled ? 0.32 : 0;
          this.masterGain.connect(this.ctx.destination);
        } catch (_err) {
          return;
        }
      }
      if (this.ctx.state === "suspended") {
        this.ctx.resume().catch(() => {});
      }
      if (!this.ambientStarted) {
        this._startAmbience();
      }
    }

    _startAmbience() {
      if (!this.ctx || !this.masterGain || this.ambientStarted) {
        return;
      }
      this.ambientStarted = true;

      // 1. Soft nocturnal background music drone (A minor 9th open fifths)
      const freqs = [110, 164.81, 220];
      for (let i = 0; i < freqs.length; i += 1) {
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = "sine";
        osc.frequency.value = freqs[i];
        gain.gain.value = i === 0 ? 0.055 : 0.025;
        osc.connect(gain);
        gain.connect(this.masterGain);
        osc.start();
      }

      // 2. Gentle filtered water/tide ambience
      const bufferSize = this.ctx.sampleRate * 2;
      const noiseBuffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
      const output = noiseBuffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i += 1) {
        output[i] = Math.random() * 2 - 1;
      }
      const noise = this.ctx.createBufferSource();
      noise.buffer = noiseBuffer;
      noise.loop = true;

      const filter = this.ctx.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.value = 320;

      const waterGain = this.ctx.createGain();
      waterGain.gain.value = 0.04;

      const lfo = this.ctx.createOscillator();
      const lfoGain = this.ctx.createGain();
      lfo.frequency.value = 0.14;
      lfoGain.gain.value = 0.022;
      lfo.connect(lfoGain);
      lfoGain.connect(waterGain.gain);

      noise.connect(filter);
      filter.connect(waterGain);
      waterGain.connect(this.masterGain);
      noise.start();
      lfo.start();
    }

    playRingTick() {
      if (!this.enabled || !this.ctx || !this.masterGain) {
        return;
      }
      const now = this.ctx.currentTime;
      if (now - this.lastTickTime < 0.075) {
        return;
      }
      this.lastTickTime = now;

      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(520, now);
      osc.frequency.exponentialRampToValueAtTime(280, now + 0.035);
      gain.gain.setValueAtTime(0.08, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.04);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.045);
    }

    playAlignChime() {
      if (!this.enabled || !this.ctx || !this.masterGain) {
        return;
      }
      const now = this.ctx.currentTime;
      const notes = [523.25, 659.25, 783.99];
      for (let i = 0; i < notes.length; i += 1) {
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        const start = now + i * 0.07;
        osc.type = "sine";
        osc.frequency.setValueAtTime(notes[i], start);
        gain.gain.setValueAtTime(0.001, start);
        gain.gain.linearRampToValueAtTime(0.14, start + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.001, start + 0.55);
        osc.connect(gain);
        gain.connect(this.masterGain);
        osc.start(start);
        osc.stop(start + 0.58);
      }
    }

    playDashWhoosh() {
      if (!this.enabled || !this.ctx || !this.masterGain) {
        return;
      }
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(260, now);
      osc.frequency.exponentialRampToValueAtTime(110, now + 0.16);
      gain.gain.setValueAtTime(0.11, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.2);
    }
  }

  Halcyon.AudioManager = AudioManager;
})(window);
