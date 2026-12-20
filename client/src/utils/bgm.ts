const BGM_SRC = '/audio/bgm-mystery.mp3';
const BGM_MUTE_STORAGE_KEY = 'tsq-bgm-muted';
const BGM_VOLUME = 0.24;

let bgmAudio: HTMLAudioElement | null = null;
let bgmMuted = readStoredBgmMute();
let userHasInteracted = false;
const listeners = new Set<(muted: boolean) => void>();

function readStoredBgmMute(): boolean {
  try {
    return window.localStorage.getItem(BGM_MUTE_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

function getOrCreateAudio(): HTMLAudioElement | null {
  if (typeof window === 'undefined' || typeof Audio === 'undefined') return null;
  if (!bgmAudio) {
    const audio = new Audio(BGM_SRC);
    audio.loop = true;
    audio.preload = 'none';
    audio.volume = BGM_VOLUME;
    bgmAudio = audio;
  }
  return bgmAudio;
}

function tryPlay(): void {
  if (bgmMuted || !userHasInteracted) return;
  const audio = getOrCreateAudio();
  if (!audio) return;
  if (audio.paused) {
    void audio.play().catch(() => {
      // Ignore autoplay rejections until next user gesture
    });
  }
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

  const audio = bgmAudio;
  if (next) {
    audio?.pause();
  } else {
    userHasInteracted = true;
    tryPlay();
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

// Start BGM on the first user gesture (autoplay-safe) and pause when tab is hidden
if (typeof window !== 'undefined') {
  const onFirstGesture = () => {
    userHasInteracted = true;
    tryPlay();
    window.removeEventListener('pointerdown', onFirstGesture);
    window.removeEventListener('keydown', onFirstGesture);
  };
  window.addEventListener('pointerdown', onFirstGesture, { passive: true });
  window.addEventListener('keydown', onFirstGesture, { passive: true });

  document.addEventListener('visibilitychange', () => {
    if (!bgmAudio) return;
    if (document.hidden) {
      bgmAudio.pause();
    } else if (!bgmMuted && userHasInteracted) {
      tryPlay();
    }
  });
}
