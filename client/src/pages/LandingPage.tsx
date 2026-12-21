import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  Bot,
  DoorOpen,
  Download,
  FlaskConical,
  KeyRound,
  Loader2,
  Music,
  Plus,
  RotateCw,
  Search,
  Share2,
  Sparkles,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import {
  isBgmMuted,
  subscribeBgmMuted,
  toggleBgmMuted,
} from '../utils/bgm';
import {
  isSoundMuted,
  subscribeSoundMuted,
  toggleSoundMuted,
} from '../utils/sound';

interface LandingPageProps {
  connected: boolean;
  aiMode: string | null;
  enableDevMode: boolean;
  onCreateRoom: (nickname: string, isDevMode?: boolean) => Promise<{ ok: boolean; error?: string }>;
  onJoinRoom: (roomCode: string, nickname: string) => Promise<{ ok: boolean; error?: string }>;
}

const NICKNAME_STORAGE_KEY = 'turtle-soup-nickname';
const MAX_NICKNAME_LENGTH = 12;

export function LandingPage({
  connected,
  aiMode,
  enableDevMode,
  onCreateRoom,
  onJoinRoom,
}: LandingPageProps) {
  const [nickname, setNickname] = useState(() => {
    try {
      return window.localStorage.getItem(NICKNAME_STORAGE_KEY) ?? '';
    } catch {
      return '';
    }
  });
  const [mode, setMode] = useState<'create' | 'join'>(() => {
    try {
      const code = new URLSearchParams(window.location.search).get('room')?.trim();
      return code ? 'join' : 'create';
    } catch {
      return 'create';
    }
  });
  const [roomCode, setRoomCode] = useState(() => {
    try {
      const code = new URLSearchParams(window.location.search).get('room')?.trim();
      return code ? code.toUpperCase().slice(0, 8) : '';
    } catch {
      return '';
    }
  });
  const [submitting, setSubmitting] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [soundMuted, setSoundMutedState] = useState(() => isSoundMuted());
  const [bgmMuted, setBgmMutedState] = useState(() => isBgmMuted());
  const [localError, setLocalError] = useState<string | null>(null);
  const [showIosInstallTip, setShowIosInstallTip] = useState(false);
  const [appLinkCopied, setAppLinkCopied] = useState(false);
  const nicknameInputRef = useRef<HTMLInputElement | null>(null);
  const { canPromptInstall, isIosInstallable, promptInstall } = usePWAInstall();

  useEffect(() => subscribeSoundMuted(setSoundMutedState), []);
  useEffect(() => subscribeBgmMuted(setBgmMutedState), []);

  useEffect(() => {
    if (mode === 'join' && roomCode) {
      nicknameInputRef.current?.focus();
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const handleRefresh = () => {
    setRefreshing(true);
    window.setTimeout(() => {
      window.location.reload();
    }, 180);
  };

  const handleShareApp = async () => {
    const shareUrl = window.location.origin;
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: '사건 수첩과 사라진 진상',
          text: 'AI 사회자와 함께하는 실시간 수평 사고 추리 파티 게임!',
          url: shareUrl,
        });
        return;
      } catch {
        return;
      }
    }
    try {
      await navigator.clipboard.writeText(shareUrl);
      setAppLinkCopied(true);
      window.setTimeout(() => setAppLinkCopied(false), 2000);
    } catch {
      // ignore
    }
  };

  const persistNickname = (name: string) => {
    try {
      window.localStorage.setItem(NICKNAME_STORAGE_KEY, name);
    } catch {
      // ignore
    }
  };

  const validateNickname = () => {
    const trimmed = nickname.trim();
    if (trimmed.length === 0) {
      setLocalError('탐정 닉네임을 입력해 주세요.');
      nicknameInputRef.current?.focus();
      return null;
    }
    if (trimmed.length > MAX_NICKNAME_LENGTH) {
      setLocalError(`탐정 닉네임은 최대 ${MAX_NICKNAME_LENGTH}자까지 입력할 수 있습니다.`);
      nicknameInputRef.current?.focus();
      return null;
    }
    return trimmed;
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const validName = validateNickname();
    if (!validName) return;

    if (mode === 'join' && roomCode.trim().length < 4) {
      setLocalError('유효한 방 코드를 입력해 주세요.');
      return;
    }

    setLocalError(null);
    persistNickname(validName);
    setSubmitting(true);

    const res =
      mode === 'create'
        ? await onCreateRoom(validName, false)
        : await onJoinRoom(roomCode.trim().toUpperCase(), validName);

    setSubmitting(false);
    if (res.ok) {
      try {
        if (window.location.search.includes('room=')) {
          const url = new URL(window.location.href);
          url.searchParams.delete('room');
          window.history.replaceState({}, '', url.pathname + url.search + url.hash);
        }
      } catch {
        // ignore
      }
    } else if (res.error) {
      setLocalError(res.error);
    }
  };

  const handleSoloDevMode = async () => {
    const validName = validateNickname();
    if (!validName) return;
    setLocalError(null);
    persistNickname(validName);
    setSubmitting(true);
    const res = await onCreateRoom(validName, true);
    setSubmitting(false);
    if (res.ok) {
      try {
        if (window.location.search.includes('room=')) {
          const url = new URL(window.location.href);
          url.searchParams.delete('room');
          window.history.replaceState({}, '', url.pathname + url.search + url.hash);
        }
      } catch {
        // ignore
      }
    } else if (res.error) {
      setLocalError(res.error);
    }
  };

  const aiBadgeLabel =
    aiMode === 'gemini'
      ? 'AI 사회자 (Gemini)'
      : aiMode === 'mock'
      ? 'AI 사회자 (Mock)'
      : aiMode
      ? `AI 사회자 (${aiMode})`
      : 'AI 사회자 연결 중';

  const aiBadgeShort =
    aiMode === 'gemini'
      ? 'Gemini'
      : aiMode === 'mock'
      ? 'Mock'
      : aiMode
      ? aiMode
      : '연결 중';

  return (
    <div className="relative min-h-screen flex flex-col items-center justify-center px-4 pb-10 safe-pt-lg safe-pb overflow-hidden">
      {/* Subtle misty lantern ambiance */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 animate-fog"
        style={{
          background:
            'radial-gradient(ellipse 65% 40% at 50% 18%, rgba(224,185,75,0.16), transparent 70%), radial-gradient(ellipse 50% 35% at 25% 75%, rgba(244,236,216,0.06), transparent 70%), radial-gradient(ellipse 55% 40% at 80% 65%, rgba(197,155,39,0.07), transparent 70%)',
        }}
      />

      {/* Top status badges (compact single row with labels on mobile) */}
      <div className="relative z-10 mb-5 flex items-center justify-center gap-1 sm:gap-2 flex-nowrap max-w-full overflow-x-auto no-scrollbar px-1">
        <span className="inline-flex items-center gap-1 sm:gap-1.5 px-1.5 sm:px-3 py-1 rounded-full walnut-panel text-[10px] sm:text-[11px] font-medium text-parchment/90 whitespace-nowrap shrink-0">
          <Bot className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-antique-gold shrink-0" />
          <span className="sm:hidden">{aiBadgeShort}</span>
          <span className="hidden sm:inline">{aiBadgeLabel}</span>
        </span>
        <span
          className={`inline-flex items-center gap-1 sm:gap-1.5 px-1.5 sm:px-3 py-1 rounded-full walnut-panel text-[10px] sm:text-[11px] font-medium whitespace-nowrap shrink-0 ${
            connected ? 'text-[#9ee0bd]' : 'text-[#f2b5bd]'
          }`}
        >
          <span
            className={`w-1.5 h-1.5 sm:w-2 sm:h-2 rounded-full shrink-0 ${
              connected ? 'bg-[#3ec480]' : 'bg-[#d94d60] animate-pulse'
            }`}
          />
          <span className="sm:hidden">{connected ? '연결됨' : '대기 중'}</span>
          <span className="hidden sm:inline">{connected ? '사무소 연결됨' : '연결 대기 중...'}</span>
        </span>
        <button
          type="button"
          onClick={handleRefresh}
          disabled={refreshing}
          className="inline-flex items-center justify-center gap-1 sm:gap-1.5 px-1.5 sm:px-3 py-1 rounded-full walnut-panel text-[10px] sm:text-[11px] font-medium text-parchment/85 hover:text-parchment hover:border-antique-gold/65 active:scale-95 transition whitespace-nowrap shrink-0"
          title="화면 새로고침"
          aria-label="화면 새로고침"
        >
          <RotateCw className={`w-3 h-3 sm:w-3.5 sm:h-3.5 text-antique-gold ${refreshing ? 'animate-spin' : ''}`} />
          새로고침
        </button>
        <button
          type="button"
          onClick={() => toggleSoundMuted()}
          className="inline-flex items-center justify-center gap-1 sm:gap-1.5 px-1.5 sm:px-3 py-1 rounded-full walnut-panel text-[10px] sm:text-[11px] font-medium text-parchment/85 hover:text-parchment hover:border-antique-gold/65 active:scale-95 transition whitespace-nowrap shrink-0"
          title={soundMuted ? '효과음 켜기' : '효과음 끄기'}
          aria-label={soundMuted ? '효과음 켜기' : '효과음 끄기'}
        >
          {soundMuted ? (
            <VolumeX className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-parchment/55" />
          ) : (
            <Volume2 className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-antique-gold" />
          )}
          <span className="sm:hidden">{soundMuted ? '무음' : '효과'}</span>
          <span className="hidden sm:inline">{soundMuted ? '음소거' : '효과음'}</span>
        </button>
        <button
          type="button"
          onClick={() => toggleBgmMuted()}
          className="inline-flex items-center justify-center gap-1 sm:gap-1.5 px-1.5 sm:px-3 py-1 rounded-full walnut-panel text-[10px] sm:text-[11px] font-medium text-parchment/85 hover:text-parchment hover:border-antique-gold/65 active:scale-95 transition whitespace-nowrap shrink-0"
          title={bgmMuted ? '배경음악 켜기' : '배경음악 끄기'}
          aria-label={bgmMuted ? '배경음악 켜기' : '배경음악 끄기'}
        >
          <Music
            className={`w-3 h-3 sm:w-3.5 sm:h-3.5 ${
              bgmMuted ? 'text-parchment/45' : 'text-antique-gold'
            }`}
          />
          <span className={bgmMuted ? 'text-parchment/55' : ''}>BGM</span>
        </button>
        <button
          type="button"
          onClick={() => void handleShareApp()}
          className={`inline-flex items-center justify-center gap-1 sm:gap-1.5 px-1.5 sm:px-3 py-1 rounded-full walnut-panel text-[10px] sm:text-[11px] font-medium hover:border-antique-gold/65 active:scale-95 transition whitespace-nowrap shrink-0 ${
            appLinkCopied ? 'text-[#9ee0bd]' : 'text-parchment/85 hover:text-parchment'
          }`}
          title="앱 링크 공유"
          aria-label="앱 링크 공유"
        >
          <Share2 className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-antique-gold" />
          <span>{appLinkCopied ? '복사됨' : '공유'}</span>
        </button>
        {(canPromptInstall || isIosInstallable) && (
          <button
            type="button"
            onClick={() => {
              if (canPromptInstall) {
                void promptInstall();
              } else {
                setShowIosInstallTip((prev) => !prev);
              }
            }}
            className="inline-flex items-center justify-center gap-1 sm:gap-1.5 px-2 sm:px-3 py-1 rounded-full border border-antique-gold/60 bg-antique-gold/20 text-[10.5px] sm:text-[11px] font-semibold text-parchment hover:bg-antique-gold/30 active:scale-95 transition whitespace-nowrap shrink-0"
            title="홈 화면에 앱 설치"
            aria-label="홈 화면에 앱 설치"
          >
            <Download className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-antique-gold shrink-0" />
            <span className="sm:hidden">설치</span>
            <span className="hidden sm:inline">앱 설치</span>
          </button>
        )}
      </div>

      {showIosInstallTip && isIosInstallable && (
        <div
          role="status"
          className="relative z-10 mb-4 w-full max-w-lg rounded-md walnut-panel px-4 py-3 text-xs text-parchment/90 flex items-start gap-2.5 animate-fade-up"
        >
          <p className="flex-1 leading-relaxed">
            Safari 하단의 <span className="font-semibold text-antique-gold">공유</span> 버튼을 누른 뒤{' '}
            <span className="font-semibold text-antique-gold">홈 화면에 추가</span>를 선택하면 앱처럼 실행할 수 있습니다.
          </p>
          <button
            type="button"
            onClick={() => setShowIosInstallTip(false)}
            className="text-parchment/60 hover:text-parchment transition shrink-0"
            aria-label="설치 안내 닫기"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Main Dossier Card */}
      <main className="relative z-10 w-full max-w-lg parchment-panel rounded-lg px-5 py-7 sm:p-8 md:p-10 animate-fade-up">
        {/* Wax Seal Emblem */}
        <div className="flex flex-col items-center text-center mb-6">
          <div className="w-16 h-16 rounded-full wax-seal flex items-center justify-center mb-4 border-2 border-antique-gold/50">
            <Search className="w-7 h-7 text-parchment stroke-[2.2]" />
          </div>
          <p className="text-xs font-serif uppercase tracking-[0.28em] text-[#8a6a1c] font-semibold mb-1.5">
            Detective Office
          </p>
          <h1 className="font-serif text-[1.42rem] min-[390px]:text-[1.6rem] sm:text-3xl md:text-4xl font-bold text-ink leading-snug tracking-tight whitespace-nowrap">
            사건 수첩과 사라진 진상
          </h1>
          <p className="text-[13px] sm:text-base text-ink/75 mt-2.5 leading-relaxed">
            AI 사회자와 함께하는
            <br className="sm:hidden" />{' '}
            실시간 수평 사고 추리 파티 게임.
            <br />
            질문을 던지고 비밀 단서를 캐내어
            <br className="sm:hidden" />{' '}
            가장 먼저 진상에 도달하세요.
          </p>
        </div>

        <div className="brass-divider mb-6" />

        {/* Form */}
        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Nickname */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label
                htmlFor="nickname-input"
                className="font-serif text-sm font-bold text-ink/85"
              >
                탐정 닉네임
              </label>
              <span className="text-xs text-ink/50 tabular-nums">
                {nickname.length} / {MAX_NICKNAME_LENGTH}
              </span>
            </div>
            <input
              ref={nicknameInputRef}
              id="nickname-input"
              type="text"
              value={nickname}
              onChange={(e) => {
                setNickname(e.target.value);
                if (localError) setLocalError(null);
              }}
              maxLength={MAX_NICKNAME_LENGTH}
              placeholder={`예) 홈즈 (최대 ${MAX_NICKNAME_LENGTH}자)`}
              className="w-full rounded-md border border-ink/25 bg-[#fffdf7] px-4 py-3 text-base text-ink placeholder:text-ink/40 focus:outline-none focus:ring-2 focus:ring-antique-gold/60 focus:border-antique-gold transition"
            />
          </div>

          {/* Mode Toggle Tabs */}
          <div className="grid grid-cols-2 gap-1.5 p-1 rounded-md bg-walnut/[0.08] border border-ink/10">
            <button
              type="button"
              onClick={() => {
                setMode('create');
                setLocalError(null);
              }}
              className={`inline-flex items-center justify-center gap-1.5 py-2.5 rounded text-sm sm:text-base font-serif font-bold transition ${
                mode === 'create'
                  ? 'bg-walnut text-parchment shadow-sm'
                  : 'text-ink/70 hover:text-ink hover:bg-walnut/5'
              }`}
            >
              <Plus className="w-4 h-4" />
              방 만들기
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('join');
                setLocalError(null);
              }}
              className={`inline-flex items-center justify-center gap-1.5 py-2.5 rounded text-sm sm:text-base font-serif font-bold transition ${
                mode === 'join'
                  ? 'bg-walnut text-parchment shadow-sm'
                  : 'text-ink/70 hover:text-ink hover:bg-walnut/5'
              }`}
            >
              <KeyRound className="w-4 h-4" />
              방 코드로 입장
            </button>
          </div>

          {/* Room Code Input (only in join mode) */}
          {mode === 'join' && (
            <div className="animate-fade-up">
              <label
                htmlFor="room-code-input"
                className="block font-serif text-sm font-bold text-ink/85 mb-1.5"
              >
                초대 방 코드
              </label>
              <input
                id="room-code-input"
                type="text"
                value={roomCode}
                onChange={(e) => {
                  setRoomCode(e.target.value.toUpperCase());
                  if (localError) setLocalError(null);
                }}
                maxLength={8}
                placeholder="예: AB12CD"
                className="w-full rounded-md border border-ink/25 bg-[#fffdf7] px-4 py-3 text-center font-serif font-bold text-xl tracking-[0.25em] uppercase text-ink placeholder:text-ink/30 placeholder:tracking-normal placeholder:font-sans placeholder:text-base focus:outline-none focus:ring-2 focus:ring-antique-gold/60 focus:border-antique-gold transition"
              />
            </div>
          )}

          {localError && (
            <p className="text-sm text-burgundy font-medium text-center">{localError}</p>
          )}

          {/* Submit */}
          <button
            type="submit"
            disabled={submitting || !connected}
            className="w-full inline-flex items-center justify-center gap-2 py-3.5 rounded-md wax-seal text-parchment font-serif font-bold text-lg tracking-wide hover:brightness-110 active:scale-[0.99] transition disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {submitting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                사무소의 문을 여는 중...
              </>
            ) : mode === 'create' ? (
              <>
                <Sparkles className="w-4 h-4 text-antique-gold" />
                방 만들기
              </>
            ) : (
              <>
                <DoorOpen className="w-4 h-4 text-antique-gold" />
                사무소에 입장하기
              </>
            )}
          </button>
        </form>

        {/* Dev Mode Solo Button */}
        {enableDevMode && (
          <div className="mt-5 pt-4 border-t border-dashed border-ink/20">
            <button
              type="button"
              onClick={handleSoloDevMode}
              disabled={submitting || !connected}
              className="w-full inline-flex items-center justify-center gap-2 py-3 rounded-md border border-antique-gold/70 bg-antique-gold/15 hover:bg-antique-gold/25 text-[#614708] font-serif font-bold text-sm sm:text-base transition disabled:opacity-50"
            >
              <FlaskConical className="w-4 h-4" />
              개발자 모드
            </button>
          </div>
        )}
      </main>

      {/* Subtle footer */}
      <footer className="relative z-10 mt-6 text-center text-[11px] text-parchment/45">
        2~8인 실시간 멀티플레이 — 별도 설치 없이 초대 코드로 즉시 참여
      </footer>
    </div>
  );
}
