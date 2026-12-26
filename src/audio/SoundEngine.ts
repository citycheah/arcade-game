import type { GameEvent } from '../game/types';

const PENTATONIC_HZ = [261.63, 293.66, 329.63, 392.0, 440.0, 523.25, 587.33, 659.25, 783.99];

export class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private ambientGain: GainNode | null = null;
  private ambientOsc: OscillatorNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private muted = false;

  constructor(initialMuted = false) {
    this.muted = initialMuted;
  }

  isMuted(): boolean {
    return this.muted;
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.42, this.ctx.currentTime, 0.03);
    }
  }

  toggleMute(): boolean {
    this.setMuted(!this.muted);
    return this.muted;
  }

  unlock(): void {
    if (typeof window === 'undefined') return;
    const AudioCtor = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtor) return;

    if (!this.ctx) {
      this.ctx = new AudioCtor();
      const compressor = this.ctx.createDynamicsCompressor();
      compressor.threshold.value = -16;
      compressor.knee.value = 18;
      compressor.ratio.value = 4;
      compressor.connect(this.ctx.destination);

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : 0.42;
      this.masterGain.connect(compressor);

      // Build shared white-noise buffer for explosions and impacts.
      const len = this.ctx.sampleRate * 0.5;
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      this.noiseBuffer = buf;

      // Subtle low ambient cosmic hum controlled during active gameplay.
      this.ambientGain = this.ctx.createGain();
      this.ambientGain.gain.value = 0;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 140;
      this.ambientOsc = this.ctx.createOscillator();
      this.ambientOsc.type = 'triangle';
      this.ambientOsc.frequency.value = 55;
      this.ambientOsc.connect(filter);
      filter.connect(this.ambientGain);
      this.ambientGain.connect(this.masterGain);
      this.ambientOsc.start();
    }

    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
  }

  setAmbientActive(active: boolean): void {
    if (!this.ctx || !this.ambientGain) return;
    this.ambientGain.gain.setTargetAtTime(active ? 0.08 : 0, this.ctx.currentTime, 0.25);
  }

  playEvents(events: readonly GameEvent[]): void {
    if (this.muted || !this.ctx || !this.masterGain || this.ctx.state !== 'running') return;

    for (const ev of events) {
      switch (ev.type) {
        case 'orb_launch':
          this.tone(ev.isSpark ? 620 : 320, ev.isSpark ? 980 : 620, 0.09, 'triangle', 0.14);
          break;
        case 'wall_bounce': {
          const hz = PENTATONIC_HZ[ev.combo % PENTATONIC_HZ.length] * 0.85;
          this.tone(hz, hz * 1.03, 0.07, 'sine', 0.09);
          break;
        }
        case 'deflector_bounce':
          this.tone(ev.bonusDamage ? 220 : 180, ev.bonusDamage ? 520 : 360, 0.14, 'triangle', 0.24);
          this.tone(ev.bonusDamage ? 660 : 540, 720, 0.1, 'sine', 0.12);
          break;
        case 'enemy_hit': {
          const hz = PENTATONIC_HZ[Math.min(PENTATONIC_HZ.length - 1, ev.combo % PENTATONIC_HZ.length)];
          this.tone(hz, hz * (ev.critical ? 1.25 : 1.08), 0.08, 'sine', ev.critical ? 0.18 : 0.12);
          break;
        }
        case 'shield_block':
          this.tone(240, 140, 0.1, 'square', 0.12);
          break;
        case 'enemy_destroy':
          this.tone(ev.kind === 'boss' ? 160 : 390, ev.kind === 'boss' ? 50 : 680, ev.kind === 'boss' ? 0.55 : 0.18, 'sawtooth', 0.18);
          this.noise(ev.kind === 'boss' ? 0.42 : 0.14, 900, ev.kind === 'boss' ? 0.3 : 0.16);
          break;
        case 'nova_explosion':
          this.tone(118, 38, ev.isMicro ? 0.2 : 0.34, 'sine', ev.isMicro ? 0.24 : 0.35);
          this.noise(ev.isMicro ? 0.16 : 0.28, ev.isMicro ? 650 : 480, ev.isMicro ? 0.22 : 0.34);
          break;
        case 'chain_lightning':
          this.tone(1100, 420, 0.09, 'sawtooth', 0.12);
          break;
        case 'slingshot_charge':
          this.tone(ev.amplified ? 520 : 440, ev.amplified ? 1040 : 880, 0.16, 'sine', 0.16);
          break;
        case 'gravity_pulse':
          this.tone(150, ev.overclocked ? 460 : 340, 0.22, 'triangle', 0.26);
          break;
        case 'turret_fire':
        case 'boss_beam':
          this.tone(220, 72, 0.26, 'sawtooth', 0.26);
          this.noise(0.18, 520, 0.22);
          break;
        case 'boss_stagger':
          this.tone(520, 260, 0.25, 'triangle', 0.24);
          this.tone(780, 1040, 0.28, 'sine', 0.18);
          break;
        case 'core_breach':
          this.tone(130, 42, 0.3, 'sawtooth', 0.32);
          this.noise(0.24, 380, 0.28);
          break;
        case 'pickup_collect':
          this.tone(523.25, 783.99, 0.18, 'sine', 0.2);
          break;
        case 'wave_clear':
          this.arpeggio([392.0, 493.88, 587.33, 783.99], 0.08, 0.18);
          break;
        case 'relic_pick':
          this.arpeggio([523.25, 659.25, 783.99], 0.06, 0.16);
          break;
        case 'victory':
          this.arpeggio([392.0, 523.25, 659.25, 783.99, 1046.5], 0.1, 0.24);
          break;
        case 'game_over':
          this.arpeggio([329.63, 293.66, 261.63, 196.0], 0.14, 0.22);
          break;
        case 'enemy_heal':
        case 'hitstop':
          break;
      }
    }
  }

  private tone(
    startHz: number,
    endHz: number,
    duration: number,
    type: OscillatorType,
    volume: number,
  ): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(20, startHz), now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, endHz), now + duration);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(volume, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  private noise(duration: number, cutoffHz: number, volume: number): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(cutoffHz, now);
    filter.frequency.exponentialRampToValueAtTime(120, now + duration);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    src.start(now);
    src.stop(now + duration + 0.02);
  }

  private arpeggio(notes: readonly number[], spacing: number, volume: number): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    notes.forEach((hz, i) => {
      if (!this.ctx || !this.masterGain) return;
      const t = now + i * spacing;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(hz, t);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(volume, t + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.24);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.26);
    });
  }

  dispose(): void {
    try {
      this.ambientOsc?.stop();
    } catch {
      // Oscillator may not have started or already stopped.
    }
    this.ambientOsc = null;
    if (this.ctx) {
      void this.ctx.close().catch(() => {});
      this.ctx = null;
    }
    this.masterGain = null;
    this.ambientGain = null;
    this.noiseBuffer = null;
  }
}
