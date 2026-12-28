export class SoundEngine {
  private ctx: AudioContext | null = null;
  public muted = false;

  private ensureContext(): AudioContext | null {
    if (this.muted) return null;
    if (!this.ctx && typeof window !== 'undefined') {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  private playTone(
    freqStart: number,
    freqEnd: number,
    duration: number,
    type: OscillatorType,
    volume: number,
    delay = 0
  ): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), now + duration);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(volume, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  private playNoise(duration: number, volume: number, filterFreq = 1200): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const bufferSize = Math.max(1, Math.floor(ctx.sampleRate * duration));
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = Math.random() * 2 - 1;
    }

    const src = ctx.createBufferSource();
    src.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = filterFreq;

    const gain = ctx.createGain();
    const now = ctx.currentTime;
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    src.start(now);
  }

  public playSlash(): void {
    this.playNoise(0.09, 0.08, 2400);
    this.playTone(320, 120, 0.08, 'triangle', 0.06);
  }

  public playHit(isCrit: boolean): void {
    if (isCrit) {
      this.playTone(680, 960, 0.08, 'triangle', 0.11);
      this.playTone(180, 70, 0.14, 'sawtooth', 0.09);
      this.playNoise(0.11, 0.1, 1800);
    } else {
      this.playTone(190, 85, 0.08, 'triangle', 0.07);
      this.playNoise(0.06, 0.05, 1100);
    }
  }

  public playSkill(skillId: string): void {
    switch (skillId) {
      case 'fireball':
        this.playNoise(0.22, 0.11, 1600);
        this.playTone(260, 110, 0.22, 'sawtooth', 0.08);
        break;
      case 'frost_nova':
        this.playTone(980, 420, 0.28, 'sine', 0.09);
        this.playTone(1420, 720, 0.22, 'triangle', 0.06, 0.03);
        break;
      case 'arcane_blink':
        this.playTone(340, 1180, 0.16, 'sine', 0.09);
        this.playTone(880, 440, 0.18, 'triangle', 0.06, 0.05);
        break;
      case 'shield_charge':
      case 'aegis_bastion':
        this.playTone(220, 390, 0.18, 'triangle', 0.1);
        this.playTone(440, 620, 0.15, 'sine', 0.07, 0.05);
        break;
      case 'whirlwind':
        this.playNoise(0.26, 0.12, 2200);
        this.playTone(280, 150, 0.24, 'sawtooth', 0.08);
        break;
      case 'shadow_step':
      case 'smoke_veil':
        this.playNoise(0.18, 0.09, 900);
        this.playTone(540, 220, 0.18, 'sine', 0.08);
        break;
      case 'fan_of_knives':
        this.playNoise(0.12, 0.09, 3200);
        this.playTone(760, 480, 0.1, 'triangle', 0.07);
        break;
      default:
        this.playTone(420, 260, 0.12, 'triangle', 0.07);
    }
  }

  public playExplosion(): void {
    this.playNoise(0.28, 0.14, 700);
    this.playTone(130, 40, 0.28, 'sawtooth', 0.1);
  }

  public playHeal(): void {
    this.playTone(440, 660, 0.18, 'sine', 0.08);
    this.playTone(660, 880, 0.22, 'sine', 0.07, 0.08);
  }

  public playCoin(): void {
    this.playTone(980, 1320, 0.09, 'sine', 0.07);
    this.playTone(1320, 1560, 0.12, 'sine', 0.06, 0.06);
  }

  public playLevelUp(): void {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, idx) => {
      this.playTone(n, n * 1.02, 0.22, 'triangle', 0.09, idx * 0.08);
    });
  }
}
