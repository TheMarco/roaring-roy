/**
 * Hybrid Audio Engine for Roaring Roy:
 * - Scenario-generated 16-bit chiptune BGM loops (adventure_bgm.mp3, boss_bgm.mp3)
 * - Zero-latency procedural retro Web Audio SFX synthesizer
 */
export class SoundEngine {
  private ctx: AudioContext | null = null;
  private muted = false;
  private unlocked = false;
  private bgmAdventure: HTMLAudioElement;
  private bgmBoss: HTMLAudioElement;
  private currentTrack: 'none' | 'adventure' | 'boss' = 'none';
  private boneCombo = 0;
  private lastBoneTime = 0;

  constructor() {
    this.bgmAdventure = new Audio('./assets/audio/adventure_bgm.mp3');
    this.bgmAdventure.loop = true;
    this.bgmAdventure.volume = 0.34;
    this.bgmAdventure.preload = 'auto';

    this.bgmBoss = new Audio('./assets/audio/boss_bgm.mp3');
    this.bgmBoss.loop = true;
    this.bgmBoss.volume = 0.38;
    this.bgmBoss.preload = 'auto';
  }

  public unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AC) this.ctx = new AC();
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    this.unlocked = true;
    if (!this.muted && this.currentTrack !== 'none') {
      this.playBgm(this.currentTrack);
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public toggleMute(): boolean {
    this.muted = !this.muted;
    if (this.muted) {
      this.bgmAdventure.pause();
      this.bgmBoss.pause();
    } else if (this.unlocked && this.currentTrack !== 'none') {
      this.playBgm(this.currentTrack);
    }
    return this.muted;
  }

  public setDuck(ducked: boolean) {
    this.bgmAdventure.volume = ducked ? 0.14 : 0.34;
    this.bgmBoss.volume = ducked ? 0.15 : 0.38;
  }

  public playBgm(track: 'none' | 'adventure' | 'boss') {
    const prev = this.currentTrack;
    this.currentTrack = track;
    if (this.muted || !this.unlocked) return;

    if (track === 'none') {
      this.bgmAdventure.pause();
      this.bgmBoss.pause();
      return;
    }

    const active = track === 'boss' ? this.bgmBoss : this.bgmAdventure;
    const other = track === 'boss' ? this.bgmAdventure : this.bgmBoss;
    other.pause();
    if (prev !== track) {
      other.currentTime = 0;
    }
    if (active.paused) {
      active.play().catch(() => {
        /* autoplay gated until next gesture */
      });
    }
  }

  private tone(
    type: OscillatorType,
    freqStart: number,
    freqEnd: number,
    duration: number,
    vol = 0.16,
    delay = 0
  ) {
    if (this.muted || !this.ctx) return;
    const now = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(30, freqStart), now);
    if (freqEnd !== freqStart) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(30, freqEnd), now + duration);
    }
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(vol, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.015);
  }

  private noise(duration: number, vol = 0.12, highpass = 600, delay = 0) {
    if (this.muted || !this.ctx) return;
    const now = this.ctx.currentTime + delay;
    const len = Math.max(1, Math.floor(this.ctx.sampleRate * duration));
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(highpass, now);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(vol, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.ctx.destination);
    src.start(now);
  }

  public playJump() {
    this.tone('square', 220, 520, 0.11, 0.12);
    this.tone('triangle', 150, 380, 0.10, 0.10);
  }

  public playSpinJump() {
    this.tone('square', 340, 740, 0.09, 0.11);
    this.tone('square', 520, 960, 0.11, 0.10, 0.05);
  }

  public playWallJump() {
    this.tone('square', 280, 620, 0.09, 0.12);
    this.noise(0.04, 0.08, 1200);
  }

  public playLand() {
    this.tone('triangle', 130, 65, 0.055, 0.10);
    this.noise(0.035, 0.05, 500);
  }

  public playDash() {
    this.noise(0.14, 0.14, 1800);
    this.tone('sawtooth', 420, 170, 0.13, 0.11);
    this.tone('square', 660, 330, 0.09, 0.08);
  }

  public playBark() {
    // Iconic punchy dachshund "ARF-ROAR!"
    this.tone('sawtooth', 320, 580, 0.065, 0.16, 0);
    this.tone('sawtooth', 540, 190, 0.13, 0.18, 0.05);
    this.tone('square', 170, 95, 0.16, 0.14, 0.04);
    this.noise(0.11, 0.11, 1100, 0.03);
  }

  public playPounce() {
    this.tone('square', 280, 560, 0.07, 0.12, 0);
    this.tone('sawtooth', 440, 140, 0.14, 0.13, 0.07);
    this.noise(0.08, 0.10, 900, 0.06);
  }

  public playBone() {
    const now = performance.now();
    if (now - this.lastBoneTime < 900) {
      this.boneCombo = Math.min(7, this.boneCombo + 1);
    } else {
      this.boneCombo = 0;
    }
    this.lastBoneTime = now;
    const scale = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66, 1318.51];
    const base = scale[this.boneCombo];
    this.tone('square', base, base * 1.25, 0.075, 0.11, 0);
    this.tone('triangle', base * 1.5, base * 1.5, 0.09, 0.10, 0.045);
  }

  public playStarBone() {
    const notes = [523.25, 659.25, 783.99, 1046.5, 1318.51];
    notes.forEach((f, idx) => {
      this.tone('square', f, f, 0.11, 0.13, idx * 0.065);
      this.tone('triangle', f * 0.5, f * 0.5, 0.13, 0.09, idx * 0.065);
    });
  }

  public playHeart() {
    this.tone('triangle', 440, 554, 0.09, 0.14, 0);
    this.tone('triangle', 554, 659, 0.09, 0.14, 0.07);
    this.tone('square', 659, 880, 0.15, 0.12, 0.14);
  }

  public playBell() {
    this.tone('sine', 1046.5, 1040, 0.42, 0.16, 0);
    this.tone('triangle', 1567.98, 1555, 0.34, 0.11, 0);
    this.tone('square', 2093, 2080, 0.16, 0.06, 0);
  }

  public playCrateBreak() {
    this.noise(0.14, 0.18, 700);
    this.tone('square', 180, 60, 0.11, 0.14);
    this.tone('triangle', 320, 110, 0.08, 0.11, 0.03);
  }

  public playSpring() {
    this.tone('triangle', 180, 740, 0.22, 0.17);
    this.tone('square', 240, 880, 0.16, 0.10, 0.03);
  }

  public playCheckpoint() {
    const notes = [440, 554.37, 659.25, 880];
    notes.forEach((f, idx) => {
      this.tone('square', f, f, 0.1, 0.12, idx * 0.055);
    });
  }

  public playEnemyFlip() {
    this.tone('square', 290, 620, 0.11, 0.13);
    this.tone('triangle', 620, 460, 0.09, 0.11, 0.08);
  }

  public playEnemyDefeat() {
    this.tone('square', 420, 160, 0.08, 0.14, 0);
    this.tone('square', 520, 920, 0.11, 0.12, 0.05);
    this.noise(0.08, 0.12, 1300, 0.02);
  }

  public playBossSlam() {
    this.tone('sawtooth', 140, 42, 0.28, 0.22);
    this.noise(0.24, 0.22, 320);
  }

  public playBossHurt() {
    this.tone('square', 560, 220, 0.12, 0.17, 0);
    this.tone('sawtooth', 320, 680, 0.14, 0.15, 0.09);
    this.noise(0.12, 0.15, 1000, 0.03);
  }

  public playHurt() {
    this.tone('sawtooth', 360, 120, 0.18, 0.18);
    this.tone('square', 240, 95, 0.16, 0.14, 0.05);
    this.noise(0.12, 0.14, 700);
  }

  public playDeath() {
    const notes = [392, 349.23, 311.13, 261.63, 196];
    notes.forEach((f, i) => {
      this.tone('sawtooth', f, f * 0.92, 0.14, 0.14, i * 0.11);
    });
  }

  public playStageClear() {
    const notes = [523.25, 659.25, 783.99, 1046.5, 783.99, 1046.5, 1318.51];
    const times = [0, 0.09, 0.18, 0.27, 0.39, 0.48, 0.58];
    notes.forEach((f, i) => {
      this.tone('square', f, f, i === notes.length - 1 ? 0.38 : 0.11, 0.13, times[i]);
      this.tone('triangle', f * 0.5, f * 0.5, i === notes.length - 1 ? 0.38 : 0.11, 0.09, times[i]);
    });
  }

  public playSelect() {
    this.tone('square', 660, 880, 0.06, 0.10);
  }

  public playDig() {
    this.noise(0.08, 0.14, 520, 0);
    this.noise(0.08, 0.14, 640, 0.09);
    this.noise(0.08, 0.15, 760, 0.18);
    this.tone('triangle', 180, 320, 0.12, 0.11, 0.24);
  }

  public playChili() {
    const notes = [440, 587.33, 783.99, 1046.5, 1318.51];
    notes.forEach((f, idx) => {
      this.tone('sawtooth', f, f * 1.12, 0.10, 0.13, idx * 0.05);
    });
  }

  public playAwning() {
    this.tone('triangle', 150, 620, 0.20, 0.16);
    this.tone('sine', 240, 780, 0.18, 0.13, 0.02);
  }

  public playBrickSmash() {
    this.noise(0.18, 0.22, 420);
    this.tone('sawtooth', 160, 48, 0.16, 0.18);
    this.tone('square', 220, 75, 0.12, 0.12, 0.04);
  }

  public playRingStart() {
    this.tone('square', 659.25, 880, 0.09, 0.12, 0);
    this.tone('square', 880, 1174.66, 0.12, 0.12, 0.07);
  }

  public playAcornToss() {
    this.tone('triangle', 480, 260, 0.08, 0.09);
  }

  public playBadgerCharge() {
    this.tone('sawtooth', 140, 220, 0.14, 0.14);
    this.noise(0.10, 0.12, 600);
  }
}
