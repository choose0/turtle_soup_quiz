const BGM_SRC = '/audio/bgm-mystery.mp3';
const BGM_MUTE_STORAGE_KEY = 'tsq-bgm-muted';
const BGM_VOLUME = 0.24;

let bgmMuted = readStoredBgmMute();
let userHasInteracted = false;
let playbackStarted = false;
let gestureListenersAttached = false;

// Web Audio API (gapless loop)
let audioCtx: AudioContext | null = null;
let gainNode: GainNode | null = null;
let decodedBuffer: AudioBuffer | null = null;
let bufferLoading: Promise<AudioBuffer | null> | null = null;
let sourceNode: AudioBufferSourceNode | null = null;

// HTMLAudioElement fallback
let fallbackAudio: HTMLAudioElement | null = null;
let usingFallback = false;

const listeners = new Set<(muted: boolean) => void>();

function readStoredBgmMute(): boolean {
  try {
    return window.localStorage.getItem(BGM_MUTE_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!audioCtx) {
    const Ctx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!Ctx) return null;
    audioCtx = new Ctx();
    gainNode = audioCtx.createGain();
    gainNode.gain.value = bgmMuted ? 0 : BGM_VOLUME;
    gainNode.connect(audioCtx.destination);
  }
  return audioCtx;
}

function loadBuffer(): Promise<AudioBuffer | null> {
  if (decodedBuffer) return Promise.resolve(decodedBuffer);
  if (bufferLoading) return bufferLoading;

  const ctx = getAudioContext();
  if (!ctx) return Promise.resolve(null);

  bufferLoading = fetch(BGM_SRC)
    .then((res) => {
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.arrayBuffer();
    })
    .then((arrayBuf) => ctx.decodeAudioData(arrayBuf))
    .then((buf) => {
      decodedBuffer = buf;
      return buf;
    })
    .catch(() => {
      bufferLoading = null;
      return null;
    });

  return bufferLoading;
}

function getFallbackAudio(): HTMLAudioElement | null {
  if (typeof window === 'undefined' || typeof Audio === 'undefined') return null;
  if (!fallbackAudio) {
    const audio = new Audio(BGM_SRC);
    audio.loop = true;
    audio.preload = 'auto';
    audio.volume = BGM_VOLUME;
    fallbackAudio = audio;
  }
  return fallbackAudio;
}

function stopWebAudio(): void {
  if (sourceNode) {
    try {
      sourceNode.stop();
    } catch {
      // ignore if already stopped
    }
    try {
      sourceNode.disconnect();
    } catch {
      // ignore
    }
    sourceNode = null;
  }
}

function removeGestureListeners(): void {
  if (!gestureListenersAttached || typeof window === 'undefined') return;
  gestureListenersAttached = false;
  window.removeEventListener('pointerup', onUserGesture);
  window.removeEventListener('click', onUserGesture);
  window.removeEventListener('touchend', onUserGesture);
  window.removeEventListener('keydown', onUserGesture);
}

async function tryPlayFallback(): Promise<boolean> {
  const audio = getFallbackAudio();
  if (!audio) return false;
  usingFallback = true;
  audio.muted = false;
  audio.volume = BGM_VOLUME;
  if (!audio.paused) return true;
  try {
    await audio.play();
    return true;
  } catch {
    return false;
  }
}

async function tryPlay(): Promise<boolean> {
  if (bgmMuted || !userHasInteracted) return false;
  if (typeof document !== 'undefined' && document.hidden) return false;

  // Prefer Web Audio API for true gapless looping
  if (!usingFallback) {
    const ctx = getAudioContext();
    if (ctx && gainNode) {
      try {
        if (ctx.state === 'suspended') {
          await ctx.resume();
        }
        const buf = await loadBuffer();
        if (buf && !bgmMuted && !document.hidden) {
          if (!sourceNode) {
            const src = ctx.createBufferSource();
            src.buffer = buf;
            src.loop = true;
            // Subtle trim if MP3 encoder padding exists at boundaries
            src.loopStart = 0;
            src.loopEnd = buf.duration;
            src.connect(gainNode);
            gainNode.gain.setValueAtTime(BGM_VOLUME, ctx.currentTime);
            src.start(0);
            sourceNode = src;
          } else {
            gainNode.gain.setValueAtTime(BGM_VOLUME, ctx.currentTime);
          }
          if (ctx.state === 'running') {
            playbackStarted = true;
            removeGestureListeners();
            return true;
          }
          return false;
        }
      } catch {
        // Fall through to HTMLAudioElement fallback
      }
    }
  }

  const ok = await tryPlayFallback();
  if (ok) {
    playbackStarted = true;
    removeGestureListeners();
  }
  return ok;
}

function onUserGesture(): void {
  userHasInteracted = true;
  if (bgmMuted) return;
  void tryPlay();
}

function attachGestureListeners(): void {
  if (gestureListenersAttached || typeof window === 'undefined') return;
  gestureListenersAttached = true;
  window.addEventListener('pointerup', onUserGesture, { passive: true });
  window.addEventListener('click', onUserGesture, { passive: true });
  window.addEventListener('touchend', onUserGesture, { passive: true });
  window.addEventListener('keydown', onUserGesture, { passive: true });
}

export function isBgmMuted(): boolean {
  return bgmMuted;
}

export function setBgmMuted(next: boolean): void {
  bgmMuted = next;
  try {
    window.localStorage.setItem(BGM_MUTE_STORAGE_KEY, String(next));
  } catch {
    // ignore storage errors
  }

  if (next) {
    if (gainNode && audioCtx) {
      gainNode.gain.setValueAtTime(0, audioCtx.currentTime);
    }
    fallbackAudio?.pause();
    stopWebAudio();
    playbackStarted = false;
  } else {
    userHasInteracted = true;
    if (gainNode && audioCtx) {
      gainNode.gain.setValueAtTime(BGM_VOLUME, audioCtx.currentTime);
    }
    void tryPlay();
  }
  listeners.forEach((fn) => fn(bgmMuted));
}

export function toggleBgmMuted(): boolean {
  setBgmMuted(!bgmMuted);
  return bgmMuted;
}

export function subscribeBgmMuted(listener: (muted: boolean) => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

// Start BGM on first successful user gesture and pause/resume on tab visibility changes
if (typeof window !== 'undefined') {
  attachGestureListeners();

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      if (audioCtx && audioCtx.state === 'running') {
        void audioCtx.suspend().catch(() => {});
      }
      fallbackAudio?.pause();
    } else if (!bgmMuted && userHasInteracted) {
      if (audioCtx && sourceNode) {
        void audioCtx.resume().catch(() => {});
      } else if (playbackStarted || !bgmMuted) {
        void tryPlay();
      }
    }
  });
}
