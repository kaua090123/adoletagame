/**
 * Zero-dependency procedural Web Audio synthesizer for ECLIPSE:
 * - Forest wind / leaf rustle ambience (fades out cleanly in Cena 1)
 * - Wood creaks & earth cracking (Cena 2-3)
 * - Deep subterranean rumble (Cena 3-4)
 * - Vorgrath's ancient roar (Cena 5)
 * - Heavy ground-slam impact + slow-motion sub drop (Cena 6)
 * - Combat drone & war pulse + sword/dodge/hit SFX
 */
export class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private ambientGainNode: GainNode | null = null;
  private rumbleGainNode: GainNode | null = null;
  private combatGainNode: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  private muted = false;
  private combatMusicActive = false;
  private combatBeatTimer = 0;
  private disposed = false;

  get isMuted(): boolean {
    return this.muted;
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.72, this.ctx.currentTime, 0.05);
    }
  }

  toggleMute(): boolean {
    this.setMuted(!this.muted);
    return this.muted;
  }

  unlock(): void {
    if (this.disposed) return;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      try {
        this.ctx = new AudioCtx();
        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.value = this.muted ? 0 : 0.72;
        this.masterGain.connect(this.ctx.destination);
        this.noiseBuffer = this.createNoiseBuffer(this.ctx);
        this.setupPersistentBeds(this.ctx);
      } catch {
        this.ctx = null;
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
  }

  private createNoiseBuffer(ctx: AudioContext): AudioBuffer {
    const length = ctx.sampleRate * 2;
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let lastOut = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      // Soft pink/brownian noise for natural wind and earth textures
      data[i] = (lastOut + 0.04 * white) / 1.04;
      lastOut = data[i];
      data[i] *= 2.8;
    }
    return buffer;
  }

  private setupPersistentBeds(ctx: AudioContext): void {
    if (!this.masterGain || !this.noiseBuffer) return;

    // 1. Forest wind bed
    const windSrc = ctx.createBufferSource();
    windSrc.buffer = this.noiseBuffer;
    windSrc.loop = true;

    const windFilter = ctx.createBiquadFilter();
    windFilter.type = 'bandpass';
    windFilter.frequency.value = 340;
    windFilter.Q.value = 1.1;

    this.ambientGainNode = ctx.createGain();
    this.ambientGainNode.gain.value = 0.16;

    windSrc.connect(windFilter);
    windFilter.connect(this.ambientGainNode);
    this.ambientGainNode.connect(this.masterGain);
    windSrc.start();

    // 2. Subterranean tremor rumble bed
    const rumbleOsc = ctx.createOscillator();
    rumbleOsc.type = 'triangle';
    rumbleOsc.frequency.value = 46;

    const rumbleNoise = ctx.createBufferSource();
    rumbleNoise.buffer = this.noiseBuffer;
    rumbleNoise.loop = true;

    const rumbleFilter = ctx.createBiquadFilter();
    rumbleFilter.type = 'lowpass';
    rumbleFilter.frequency.value = 115;

    this.rumbleGainNode = ctx.createGain();
    this.rumbleGainNode.gain.value = 0;

    rumbleOsc.connect(rumbleFilter);
    rumbleNoise.connect(rumbleFilter);
    rumbleFilter.connect(this.rumbleGainNode);
    this.rumbleGainNode.connect(this.masterGain);

    rumbleOsc.start();
    rumbleNoise.start();

    // 3. Dark combat drone bed
    const droneOscA = ctx.createOscillator();
    droneOscA.type = 'sawtooth';
    droneOscA.frequency.value = 55; // A1

    const droneOscB = ctx.createOscillator();
    droneOscB.type = 'sawtooth';
    droneOscB.frequency.value = 82.41; // E2

    const droneFilter = ctx.createBiquadFilter();
    droneFilter.type = 'lowpass';
    droneFilter.frequency.value = 180;

    this.combatGainNode = ctx.createGain();
    this.combatGainNode.gain.value = 0;

    droneOscA.connect(droneFilter);
    droneOscB.connect(droneFilter);
    droneFilter.connect(this.combatGainNode);
    this.combatGainNode.connect(this.masterGain);

    droneOscA.start();
    droneOscB.start();
  }

  updateAmbientAndRumble(ambientFactor: number, rumbleFactor: number, dt: number): void {
    if (!this.ctx || this.disposed) return;
    const now = this.ctx.currentTime;

    if (this.ambientGainNode) {
      this.ambientGainNode.gain.setTargetAtTime(0.18 * ambientFactor, now, 0.15);
    }
    if (this.rumbleGainNode) {
      this.rumbleGainNode.gain.setTargetAtTime(0.32 * rumbleFactor, now, 0.08);
    }

    if (this.combatMusicActive) {
      this.combatBeatTimer += dt;
      if (this.combatBeatTimer >= 0.85) {
        this.combatBeatTimer = 0;
        this.playWarDrumPulse();
      }
    }
  }

  setCombatMusicActive(active: boolean): void {
    this.combatMusicActive = active;
    if (!this.ctx || !this.combatGainNode) return;
    this.combatGainNode.gain.setTargetAtTime(active ? 0.14 : 0, this.ctx.currentTime, 0.45);
  }

  playWoodCreak(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(115, now);
    osc.frequency.exponentialRampToValueAtTime(62, now + 0.45);

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 260;
    filter.Q.value = 4.5;

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.18, now + 0.08);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.5);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.52);
  }

  playVorgrathRoar(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;

    const osc1 = this.ctx.createOscillator();
    const osc2 = this.ctx.createOscillator();
    osc1.type = 'sawtooth';
    osc2.type = 'triangle';
    osc1.frequency.setValueAtTime(132, now);
    osc1.frequency.exponentialRampToValueAtTime(48, now + 1.8);
    osc2.frequency.setValueAtTime(98, now);
    osc2.frequency.exponentialRampToValueAtTime(36, now + 1.8);

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(520, now);
    filter.frequency.exponentialRampToValueAtTime(160, now + 1.8);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.45, now + 0.22);
    gain.gain.setValueAtTime(0.42, now + 1.1);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 1.9);

    osc1.connect(filter);
    osc2.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);

    osc1.start(now);
    osc2.start(now);
    osc1.stop(now + 1.95);
    osc2.stop(now + 1.95);
  }

  playSlamImpact(heavy = true): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;

    const sub = this.ctx.createOscillator();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(heavy ? 110 : 88, now);
    sub.frequency.exponentialRampToValueAtTime(26, now + (heavy ? 0.95 : 0.45));

    const subGain = this.ctx.createGain();
    subGain.gain.setValueAtTime(heavy ? 0.68 : 0.4, now);
    subGain.gain.exponentialRampToValueAtTime(0.001, now + (heavy ? 1.0 : 0.48));

    sub.connect(subGain);
    subGain.connect(this.masterGain);
    sub.start(now);
    sub.stop(now + 1.05);

    if (this.noiseBuffer) {
      const burst = this.ctx.createBufferSource();
      burst.buffer = this.noiseBuffer;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(heavy ? 760 : 480, now);
      filter.frequency.exponentialRampToValueAtTime(90, now + 0.6);

      const nGain = this.ctx.createGain();
      nGain.gain.setValueAtTime(heavy ? 0.48 : 0.26, now);
      nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.65);

      burst.connect(filter);
      filter.connect(nGain);
      nGain.connect(this.masterGain);
      burst.start(now);
      burst.stop(now + 0.7);
    }
  }

  playTitleSting(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(220, now);
    osc.frequency.exponentialRampToValueAtTime(110, now + 0.35);

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 950;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.28, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.45);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.48);
  }

  playSwordSwing(heavy = false): void {
    if (!this.ctx || !this.masterGain || this.muted || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(heavy ? 540 : 880, now);
    filter.frequency.exponentialRampToValueAtTime(220, now + (heavy ? 0.28 : 0.16));
    filter.Q.value = 1.6;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.24, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + (heavy ? 0.3 : 0.18));

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    src.start(now);
    src.stop(now + 0.32);
  }

  playHitConfirm(heavy = false): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(heavy ? 180 : 240, now);
    osc.frequency.exponentialRampToValueAtTime(55, now + 0.14);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(heavy ? 0.38 : 0.24, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.18);
  }

  playDodge(): void {
    if (!this.ctx || !this.masterGain || this.muted || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(520, now);
    filter.frequency.exponentialRampToValueAtTime(160, now + 0.22);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.18, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    src.start(now);
    src.stop(now + 0.25);
  }

  playTreeCrash(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    this.playWoodCreak();
    this.playSlamImpact(true);
  }

  playSwordDraw(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(620, now);
    osc.frequency.exponentialRampToValueAtTime(1450, now + 0.16);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.11, now + 0.04);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.2);
  }

  playHazardErupt(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    this.playSlamImpact(false);
  }

  playSoulPickup(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const notes = [440, 587.33, 880];
    notes.forEach((freq, idx) => {
      if (!this.ctx || !this.masterGain) return;
      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.055);
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.001, now + idx * 0.055);
      gain.gain.linearRampToValueAtTime(0.14, now + idx * 0.055 + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.055 + 0.36);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now + idx * 0.055);
      osc.stop(now + idx * 0.055 + 0.4);
    });
  }

  playRitualChime(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const freqs = [146.83, 220, 293.66, 440];
    freqs.forEach((freq) => {
      if (!this.ctx || !this.masterGain) return;
      const osc = this.ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now);
      osc.frequency.exponentialRampToValueAtTime(freq * 1.03, now + 0.85);
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.12, now + 0.14);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.92);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.95);
    });
  }

  playStoneHit(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'square';
    osc.frequency.setValueAtTime(320, now);
    osc.frequency.exponentialRampToValueAtTime(85, now + 0.11);

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 540;
    filter.Q.value = 2.0;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.26, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.16);
  }

  private playWarDrumPulse(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(72, now);
    osc.frequency.exponentialRampToValueAtTime(34, now + 0.25);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.2, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.3);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.combatMusicActive = false;
    if (this.ctx) {
      void this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }
}
