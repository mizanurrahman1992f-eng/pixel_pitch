import type { SoundEventType } from '../shared/footballEngine.ts';

export interface ChiptuneTrack {
  id: string;
  title: string;
  subtitle: string;
  bpm: number;
  leadNotes: number[]; // MIDI note numbers (0 = rest)
  bassNotes: number[];
}

export const CHIPTUNE_TRACKS: ChiptuneTrack[] = [
  {
    id: 'kickoff',
    title: 'Stadium Kickoff',
    subtitle: 'Upbeat 16-bit arcade opener',
    bpm: 138,
    leadNotes: [
      64, 0, 67, 71, 72, 0, 71, 67,
      69, 0, 67, 64, 62, 0, 64, 67,
      64, 0, 67, 71, 74, 0, 72, 71,
      69, 67, 64, 62, 64, 0, 0, 0,
    ],
    bassNotes: [
      40, 40, 52, 40, 43, 43, 55, 43,
      45, 45, 57, 45, 43, 43, 55, 43,
      40, 40, 52, 40, 47, 47, 59, 47,
      45, 43, 40, 38, 40, 0, 40, 0,
    ],
  },
  {
    id: 'overtime',
    title: 'Overtime Rush',
    subtitle: 'High-tempo golden goal synth',
    bpm: 154,
    leadNotes: [
      69, 72, 76, 0, 74, 72, 71, 0,
      69, 71, 72, 76, 79, 0, 76, 0,
      77, 76, 74, 72, 71, 72, 74, 0,
      76, 74, 72, 71, 69, 0, 69, 0,
    ],
    bassNotes: [
      45, 45, 57, 45, 43, 43, 55, 43,
      41, 41, 53, 41, 40, 40, 52, 40,
      45, 45, 57, 45, 43, 43, 55, 43,
      40, 40, 52, 40, 45, 0, 45, 0,
    ],
  },
  {
    id: 'trophy',
    title: 'Trophy Parade',
    subtitle: 'Victory terrace chiptune',
    bpm: 124,
    leadNotes: [
      60, 64, 67, 72, 0, 71, 67, 64,
      65, 69, 72, 77, 0, 76, 72, 69,
      67, 71, 74, 79, 0, 76, 74, 72,
      74, 72, 71, 67, 72, 0, 72, 0,
    ],
    bassNotes: [
      36, 48, 36, 48, 36, 48, 36, 48,
      41, 53, 41, 53, 41, 53, 41, 53,
      43, 55, 43, 55, 43, 55, 43, 55,
      43, 43, 47, 43, 36, 0, 36, 0,
    ],
  },
];

function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

class ChiptuneEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private timer: number | null = null;
  private step = 0;
  private playing = false;
  private muted = false;
  private volume = 0.45;
  private trackIndex = 0;
  private listeners = new Set<() => void>();
  private currentStepLevels = [0.1, 0.1, 0.1, 0.1, 0.1, 0.1, 0.1, 0.1];

  private ensureCtx(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.musicGain = this.ctx.createGain();
      this.sfxGain = this.ctx.createGain();
      this.musicGain.gain.value = 0.5;
      this.sfxGain.gain.value = 0.85;
      this.masterGain.gain.value = this.muted ? 0 : this.volume;
      this.musicGain.connect(this.masterGain);
      this.sfxGain.connect(this.masterGain);
      this.masterGain.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private emit() {
    for (const fn of this.listeners) fn();
  }

  getState() {
    return {
      playing: this.playing,
      muted: this.muted,
      volume: this.volume,
      trackIndex: this.trackIndex,
      track: CHIPTUNE_TRACKS[this.trackIndex],
      step: this.step,
      levels: this.currentStepLevels,
    };
  }

  setVolume(v: number) {
    this.volume = Math.max(0, Math.min(1, v));
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setValueAtTime(this.muted ? 0 : this.volume, this.ctx.currentTime);
    }
    this.emit();
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setValueAtTime(this.muted ? 0 : this.volume, this.ctx.currentTime);
    }
    this.emit();
  }

  selectTrack(index: number) {
    this.trackIndex = ((index % CHIPTUNE_TRACKS.length) + CHIPTUNE_TRACKS.length) % CHIPTUNE_TRACKS.length;
    this.step = 0;
    if (this.playing) {
      this.stopMusicLoop();
      this.startMusicLoop();
    }
    this.emit();
  }

  togglePlay() {
    if (this.playing) {
      this.stop();
    } else {
      this.play();
    }
  }

  play() {
    const ctx = this.ensureCtx();
    if (!ctx) return;
    if (this.playing) return;
    this.playing = true;
    this.startMusicLoop();
    this.emit();
  }

  stop() {
    this.playing = false;
    this.stopMusicLoop();
    this.currentStepLevels = [0.08, 0.08, 0.08, 0.08, 0.08, 0.08, 0.08, 0.08];
    this.emit();
  }

  private stopMusicLoop() {
    if (this.timer !== null) {
      window.clearInterval(this.timer);
      this.timer = null;
    }
  }

  private startMusicLoop() {
    this.stopMusicLoop();
    const track = CHIPTUNE_TRACKS[this.trackIndex];
    const stepMs = (60 / track.bpm / 2) * 1000; // Eighth-note grid
    this.tickMusicStep();
    this.timer = window.setInterval(() => this.tickMusicStep(), stepMs);
  }

  private tickMusicStep() {
    const ctx = this.ensureCtx();
    if (!ctx || !this.musicGain || !this.playing) return;
    const track = CHIPTUNE_TRACKS[this.trackIndex];
    const idx = this.step % track.leadNotes.length;
    const lead = track.leadNotes[idx];
    const bass = track.bassNotes[idx];
    const now = ctx.currentTime;

    if (lead > 0) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(midiToFreq(lead), now);
      gain.gain.setValueAtTime(0.14, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
      osc.connect(gain);
      gain.connect(this.musicGain);
      osc.start(now);
      osc.stop(now + 0.17);
    }

    if (bass > 0) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(midiToFreq(bass), now);
      gain.gain.setValueAtTime(0.24, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.19);
      osc.connect(gain);
      gain.connect(this.musicGain);
      osc.start(now);
      osc.stop(now + 0.2);
    }

    // Crisp retro drum pulse every beat / offbeat
    if (idx % 2 === 0) {
      const kick = ctx.createOscillator();
      const kGain = ctx.createGain();
      kick.type = 'sine';
      kick.frequency.setValueAtTime(idx % 4 === 0 ? 135 : 95, now);
      kick.frequency.exponentialRampToValueAtTime(38, now + 0.08);
      kGain.gain.setValueAtTime(idx % 4 === 0 ? 0.22 : 0.1, now);
      kGain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
      kick.connect(kGain);
      kGain.connect(this.musicGain);
      kick.start(now);
      kick.stop(now + 0.095);
    }

    this.currentStepLevels = this.currentStepLevels.map((_, barIdx) => {
      const base = lead > 0 ? 0.45 + ((lead + barIdx * 3) % 5) * 0.11 : 0.15;
      const pulse = bass > 0 && barIdx < 3 ? 0.28 : 0.05;
      return Math.min(1, base + pulse);
    });

    this.step += 1;
    this.emit();
  }

  playSfx(type: SoundEventType) {
    const ctx = this.ensureCtx();
    if (!ctx || !this.sfxGain || this.muted) return;
    const now = ctx.currentTime;

    if (type === 'kick' || type === 'pass' || type === 'save') {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type === 'kick' ? 'triangle' : 'square';
      const startFreq = type === 'kick' ? 190 : type === 'save' ? 320 : 260;
      const endFreq = type === 'kick' ? 52 : 90;
      osc.frequency.setValueAtTime(startFreq, now);
      osc.frequency.exponentialRampToValueAtTime(endFreq, now + 0.09);
      gain.gain.setValueAtTime(type === 'kick' ? 0.35 : 0.18, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
      osc.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(now);
      osc.stop(now + 0.11);
      return;
    }

    if (type === 'post') {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(740, now);
      osc.frequency.exponentialRampToValueAtTime(520, now + 0.18);
      gain.gain.setValueAtTime(0.24, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
      osc.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(now);
      osc.stop(now + 0.21);
      return;
    }

    if (type === 'tackle') {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(140, now);
      osc.frequency.exponentialRampToValueAtTime(60, now + 0.08);
      gain.gain.setValueAtTime(0.18, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
      osc.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(now);
      osc.stop(now + 0.1);
      return;
    }

    if (type === 'whistle') {
      for (const offset of [0, 0.11]) {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(2450, now + offset);
        osc.frequency.setValueAtTime(2650, now + offset + 0.04);
        gain.gain.setValueAtTime(0.18, now + offset);
        gain.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.09);
        osc.connect(gain);
        gain.connect(this.sfxGain);
        osc.start(now + offset);
        osc.stop(now + offset + 0.1);
      }
      return;
    }

    if (type === 'goal') {
      const fanfare = [523.25, 659.25, 783.99, 1046.5, 1318.5];
      fanfare.forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'square';
        const t = now + i * 0.08;
        osc.frequency.setValueAtTime(freq, t);
        gain.gain.setValueAtTime(0.22, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.24);
        osc.connect(gain);
        gain.connect(this.sfxGain!);
        osc.start(t);
        osc.stop(t + 0.26);
      });
    }
  }
}

export const chiptune = new ChiptuneEngine();
