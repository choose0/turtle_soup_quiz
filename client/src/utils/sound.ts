import type { Verdict } from '@shared/types';

const MUTE_STORAGE_KEY = 'tsq-sound-muted';

let audioCtx: AudioContext | null = null;
let muted = readStoredMute();
const listeners = new Set<(m: boolean) => void>();

function readStoredMute(): boolean {
  try {
    return window.localStorage.getItem(MUTE_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

export function isSoundMuted(): boolean {
  return muted;
}

export function setSoundMuted(next: boolean): void {
  muted = next;
  try {
    window.localStorage.setItem(MUTE_STORAGE_KEY, String(next));
  } catch {
    // ignore storage errors
  }
  listeners.forEach((fn) => fn(muted));
}

export function toggleSoundMuted(): boolean {
  setSoundMuted(!muted);
  if (!muted) {
    playClick();
  }
  return muted;
}

export function subscribeSoundMuted(listener: (m: boolean) => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getContext(): AudioContext | null {
  if (muted || typeof window === 'undefined') return null;
  try {
    if (!audioCtx) {
      const Ctx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctx) return null;
      audioCtx = new Ctx();
    }
    if (audioCtx.state === 'suspended') {
      void audioCtx.resume().catch(() => {});
    }
    return audioCtx;
  } catch {
    return null;
  }
}

// Unlock AudioContext on first user gesture (autoplay-safe)
if (typeof window !== 'undefined') {
  const unlock = () => {
    if (!muted) {
      getContext();
    }
    window.removeEventListener('pointerdown', unlock);
    window.removeEventListener('keydown', unlock);
  };
  window.addEventListener('pointerdown', unlock, { passive: true });
  window.addEventListener('keydown', unlock, { passive: true });
}

function playTone(
  ctx: AudioContext,
  opts: {
    freq: number;
    endFreq?: number;
    type?: OscillatorType;
    startTime: number;
    duration: number;
    gain: number;
    attack?: number;
  }
): void {
  const osc = ctx.createOscillator();
  const gainNode = ctx.createGain();
  osc.type = opts.type ?? 'triangle';
  osc.frequency.setValueAtTime(opts.freq, opts.startTime);
  if (opts.endFreq !== undefined) {
    osc.frequency.exponentialRampToValueAtTime(
      Math.max(20, opts.endFreq),
      opts.startTime + opts.duration
    );
  }

  const attack = opts.attack ?? 0.008;
  gainNode.gain.setValueAtTime(0.0001, opts.startTime);
  gainNode.gain.linearRampToValueAtTime(opts.gain, opts.startTime + attack);
  gainNode.gain.exponentialRampToValueAtTime(0.0001, opts.startTime + opts.duration);

  osc.connect(gainNode);
  gainNode.connect(ctx.destination);
  osc.start(opts.startTime);
  osc.stop(opts.startTime + opts.duration + 0.02);
}

function playFilteredNoise(
  ctx: AudioContext,
  opts: {
    startTime: number;
    duration: number;
    freqStart: number;
    freqEnd?: number;
    q?: number;
    gain: number;
  }
): void {
  const sampleCount = Math.max(1, Math.floor(ctx.sampleRate * opts.duration));
  const buffer = ctx.createBuffer(1, sampleCount, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < sampleCount; i++) {
    data[i] = Math.random() * 2 - 1;
  }

  const source = ctx.createBufferSource();
  source.buffer = buffer;

  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.setValueAtTime(opts.freqStart, opts.startTime);
  if (opts.freqEnd !== undefined) {
    filter.frequency.exponentialRampToValueAtTime(
      Math.max(80, opts.freqEnd),
      opts.startTime + opts.duration
    );
  }
  filter.Q.setValueAtTime(opts.q ?? 1.4, opts.startTime);

  const gainNode = ctx.createGain();
  gainNode.gain.setValueAtTime(0.0001, opts.startTime);
  gainNode.gain.linearRampToValueAtTime(opts.gain, opts.startTime + 0.015);
  gainNode.gain.exponentialRampToValueAtTime(0.0001, opts.startTime + opts.duration);

  source.connect(filter);
  filter.connect(gainNode);
  gainNode.connect(ctx.destination);
  source.start(opts.startTime);
  source.stop(opts.startTime + opts.duration + 0.02);
}

/** Subtle filtered parchment/paper flip puff */
export function playPaper(): void {
  const ctx = getContext();
  if (!ctx) return;
  const t = ctx.currentTime;
  playFilteredNoise(ctx, {
    startTime: t,
    duration: 0.12,
    freqStart: 1900,
    freqEnd: 850,
    q: 1.1,
    gain: 0.14,
  });
}

/** Crisp subtle wooden UI click */
export function playClick(): void {
  const ctx = getContext();
  if (!ctx) return;
  const t = ctx.currentTime;
  playTone(ctx, {
    freq: 760,
    endFreq: 360,
    type: 'triangle',
    startTime: t,
    duration: 0.032,
    gain: 0.09,
    attack: 0.003,
  });
}

/** Crisp metallic antique coin clink (for secret question hint coin) */
export function playCoin(): void {
  const ctx = getContext();
  if (!ctx) return;
  const t = ctx.currentTime;
  playTone(ctx, { freq: 2489, type: 'sine', startTime: t, duration: 0.24, gain: 0.11, attack: 0.003 });
  playTone(ctx, { freq: 3729, type: 'sine', startTime: t + 0.012, duration: 0.28, gain: 0.08, attack: 0.003 });
  playTone(ctx, { freq: 5274, type: 'triangle', startTime: t + 0.025, duration: 0.16, gain: 0.04, attack: 0.003 });
}

/** Ink stamp slam + verdict-specific chime + optional Layton harp arpeggio on key clues */
export function playStamp(verdict: Verdict, isKeyClue = false): void {
  const ctx = getContext();
  if (!ctx) return;
  const t = ctx.currentTime;

  // Low muted stamp thud
  playTone(ctx, {
    freq: 155,
    endFreq: 54,
    type: 'sine',
    startTime: t,
    duration: 0.11,
    gain: 0.24,
    attack: 0.004,
  });
  playFilteredNoise(ctx, {
    startTime: t,
    duration: 0.045,
    freqStart: 1200,
    freqEnd: 400,
    q: 1.5,
    gain: 0.09,
  });

  if (verdict === 'YES') {
    // Warm forest-bell / major third chime
    playTone(ctx, { freq: 659.25, type: 'triangle', startTime: t + 0.04, duration: 0.34, gain: 0.13 });
    playTone(ctx, { freq: 830.61, type: 'sine', startTime: t + 0.11, duration: 0.42, gain: 0.12 });
  } else if (verdict === 'NO') {
    // Gentle low plucked mystery minor double-note
    playTone(ctx, { freq: 293.66, type: 'triangle', startTime: t + 0.05, duration: 0.22, gain: 0.14 });
    playTone(ctx, { freq: 220.0, type: 'triangle', startTime: t + 0.15, duration: 0.3, gain: 0.13 });
  } else if (verdict === 'IRRELEVANT') {
    // Soft short wood/paper tick
    playTone(ctx, { freq: 440, endFreq: 310, type: 'triangle', startTime: t + 0.05, duration: 0.07, gain: 0.1 });
  } else {
    // INVALID: muted double wood tap
    playTone(ctx, { freq: 330, endFreq: 260, type: 'triangle', startTime: t + 0.04, duration: 0.08, gain: 0.1 });
    playTone(ctx, { freq: 260, endFreq: 210, type: 'triangle', startTime: t + 0.13, duration: 0.09, gain: 0.09 });
  }

  // Layton-style sparkling harp/celesta ascending arpeggio for key clues
  if (isKeyClue) {
    const notes = [587.33, 739.99, 880.0, 1174.66, 1479.98]; // D5 F#5 A5 D6 F#6
    notes.forEach((freq, idx) => {
      const start = t + 0.15 + idx * 0.065;
      playTone(ctx, { freq, type: 'sine', startTime: start, duration: 0.45, gain: 0.09, attack: 0.005 });
      playTone(ctx, { freq: freq * 2, type: 'sine', startTime: start, duration: 0.22, gain: 0.025, attack: 0.004 });
    });
  }
}

/** Soft brass/music-box double chime when it becomes my turn */
export function playTurnStart(): void {
  const ctx = getContext();
  if (!ctx) return;
  const t = ctx.currentTime;
  playTone(ctx, { freq: 440.0, type: 'triangle', startTime: t, duration: 0.28, gain: 0.12 });
  playTone(ctx, { freq: 659.25, type: 'sine', startTime: t + 0.11, duration: 0.38, gain: 0.13 });
  playTone(ctx, { freq: 880.0, type: 'sine', startTime: t + 0.11, duration: 0.26, gain: 0.05 });
}

/** Subtle pocket-watch tick during the final 5 seconds of my turn */
export function playTick(): void {
  const ctx = getContext();
  if (!ctx) return;
  const t = ctx.currentTime;
  playTone(ctx, {
    freq: 1950,
    endFreq: 1200,
    type: 'sine',
    startTime: t,
    duration: 0.022,
    gain: 0.075,
    attack: 0.002,
  });
}

/** Triumphant short piano/horn arpeggio ("수수께끼는 모두 풀렸네!") */
export function playCorrect(): void {
  const ctx = getContext();
  if (!ctx) return;
  const t = ctx.currentTime;
  const chord = [523.25, 659.25, 783.99, 1046.5]; // C5 E5 G5 C6
  chord.forEach((freq, idx) => {
    const start = t + idx * 0.08;
    playTone(ctx, { freq, type: 'triangle', startTime: start, duration: 0.55, gain: 0.13, attack: 0.008 });
    playTone(ctx, { freq: freq * 0.5, type: 'sine', startTime: start, duration: 0.5, gain: 0.06, attack: 0.01 });
  });
}

/** Gentle descending muted mystery note on wrong deduction */
export function playWrong(): void {
  const ctx = getContext();
  if (!ctx) return;
  const t = ctx.currentTime;
  const notes = [329.63, 293.66, 261.63]; // E4 D4 C4
  notes.forEach((freq, idx) => {
    playTone(ctx, {
      freq,
      type: 'triangle',
      startTime: t + idx * 0.11,
      duration: 0.28,
      gain: 0.12,
      attack: 0.008,
    });
  });
}

/** Soft paper slide + warm mystery resolve chord on Round End */
export function playEnvelopeReveal(): void {
  const ctx = getContext();
  if (!ctx) return;
  const t = ctx.currentTime;
  playFilteredNoise(ctx, {
    startTime: t,
    duration: 0.24,
    freqStart: 1400,
    freqEnd: 700,
    q: 1.0,
    gain: 0.13,
  });
  const resolve = [293.66, 369.99, 440.0, 587.33]; // D4 F#4 A4 D5
  resolve.forEach((freq, idx) => {
    playTone(ctx, {
      freq,
      type: 'triangle',
      startTime: t + 0.12 + idx * 0.06,
      duration: 0.72,
      gain: 0.095,
      attack: 0.02,
    });
  });
}

/** Tiny soft bubble pop on spectator emoji reaction */
export function playReaction(): void {
  const ctx = getContext();
  if (!ctx) return;
  const t = ctx.currentTime;
  playTone(ctx, {
    freq: 480,
    endFreq: 860,
    type: 'sine',
    startTime: t,
    duration: 0.07,
    gain: 0.08,
    attack: 0.004,
  });
}
