import { useEffect, useState } from 'react';
import {
  Bot,
  Check,
  Copy,
  Crown,
  FlaskConical,
  Home,
  Link2,
  Play,
  Plus,
  QrCode,
  Settings2,
  Share2,
  Users,
  WifiOff,
  X,
} from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { useBackTrap } from '../hooks/useBackTrap';
import {
  MAX_PLAYERS,
  MIN_PLAYERS_MULTIPLAYER,
  ROOM_SETTING_OPTIONS,
  type AiReliability,
  type CaseSourceMode,
  type CoinPolicy,
  type DifficultyPool,
  type RoomSettings,
  type RoomState,
} from '@shared/types';

interface LobbyPageProps {
  roomState: RoomState;
  myPlayerId: string | null;
  onUpdateSettings: (patch: Partial<RoomSettings>) => Promise<{ ok: boolean; error?: string }>;
  onAddBot: () => Promise<{ ok: boolean; error?: string }>;
  onRemoveBot: (botId: string) => Promise<{ ok: boolean; error?: string }>;
  onStartGame: () => Promise<{ ok: boolean; error?: string }>;
  onLeaveRoom: () => void;
}

const COIN_POLICY_LABELS: Record<CoinPolicy, string> = {
  PER_ROUND_1: '라운드당 1개',
  PER_ROUND_2: '라운드당 2개',
  PER_GAME_2: '게임당 2개',
};

const DIFFICULTY_POOL_LABELS: Record<DifficultyPool, string> = {
  ALL: '전체 난이도',
  EASY: '쉬움 (30pt)',
  NORMAL: '보통 (50pt)',
  HARD: '어려움 (70pt)',
};

const CASE_SOURCE_META: Record<CaseSourceMode, { label: string; description: string }> = {
  hybrid: {
    label: 'AI 랜덤 생성 (추천)',
    description: '매 라운드 테마와 난이도를 랜덤으로 출제 (한도 초과 시 저장된 사건으로 자동 전환)',
  },
  pool: {
    label: '저장된 사건 팩',
    description: 'DB 및 기본 20개 검증 사건에서 랜덤 출제',
  },
};

const AI_RELIABILITY_LABELS: Record<AiReliability, string> = {
  100: '100% 정직',
  85: '85% 의심',
  70: '70% 혼돈',
};

export function LobbyPage({
  roomState,
  myPlayerId,
  onUpdateSettings,
  onAddBot,
  onRemoveBot,
  onStartGame,
  onLeaveRoom,
}: LobbyPageProps) {
  const [copied, setCopied] = useState(false);
  const [linkCopied, setLinkCopied] = useState(false);
  const [showQrModal, setShowQrModal] = useState(false);
  const [starting, setStarting] = useState(false);

  useBackTrap(showQrModal, 'lobby-qr', () => setShowQrModal(false));

  const inviteUrl = `${window.location.origin}/?room=${encodeURIComponent(roomState.roomCode)}`;
  const canNativeShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  useEffect(() => {
    if (!showQrModal) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowQrModal(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showQrModal]);

  const me = roomState.players.find((p) => p.id === myPlayerId);
  const isHost = Boolean(me?.isHost);
  const minPlayers = roomState.isDevMode ? 1 : MIN_PLAYERS_MULTIPLAYER;
  const canStart = isHost && roomState.players.length >= minPlayers;
  const { settings } = roomState;

  const handleCopyCode = async () => {
    try {
      await navigator.clipboard.writeText(roomState.roomCode);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback silent copy failure
    }
  };

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(inviteUrl);
      setLinkCopied(true);
      window.setTimeout(() => setLinkCopied(false), 2000);
    } catch {
      // Fallback silent copy failure
    }
  };

  const handleShareInvite = async () => {
    if (!canNativeShare) {
      await handleCopyLink();
      return;
    }
    try {
      await navigator.share({
        title: '사건 수첩과 사라진 진상',
        text: `초대 코드 ${roomState.roomCode}로 탐정 사무소에 입장하세요!`,
        url: inviteUrl,
      });
    } catch {
      // User cancelled share sheet
    }
  };

  const handleStart = async () => {
    if (!canStart || starting) return;
    setStarting(true);
    await onStartGame();
    setStarting(false);
  };

  const settingChipClass = (active: boolean, editable: boolean) =>
    `px-3.5 py-2 rounded text-sm font-medium border transition ${
      active
        ? 'bg-walnut text-parchment border-walnut font-bold shadow-sm'
        : editable
        ? 'bg-[#fffdf7] text-ink/80 border-ink/20 hover:border-antique-gold hover:text-ink'
        : 'bg-[#EDE2C6]/60 text-ink/50 border-ink/10 cursor-default'
    }`;

  return (
    <div className="min-h-screen px-4 pb-8 md:pb-10 safe-pt-lg safe-pb flex flex-col items-center">
      <div className="w-full max-w-5xl space-y-5 animate-fade-up">
        {/* Top Bar */}
        <header className="walnut-panel rounded-lg px-5 py-4 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div>
              <p className="text-[11px] font-serif uppercase tracking-[0.2em] text-antique-gold">
                Detective Waiting Room
              </p>
              <div className="flex items-center gap-2.5 mt-0.5">
                <h1 className="font-serif text-2xl md:text-3xl font-bold text-parchment">
                  사건 의뢰 대기실
                </h1>
                {roomState.isDevMode && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-antique-gold/25 border border-antique-gold/60 text-[#f3d47c] text-xs font-bold">
                    <FlaskConical className="w-3.5 h-3.5" />
                    개발자 모드
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Room Code Copy Pill */}
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex items-center gap-2.5 pl-4 pr-2 py-1.5 rounded-md bg-black/35 border border-antique-gold/45">
              <div className="flex flex-col">
                <span className="text-[10px] text-parchment/60 leading-none">초대 코드</span>
                <span className="font-serif text-lg md:text-xl font-bold tracking-[0.22em] text-[#f0ce6e] leading-tight">
                  {roomState.roomCode}
                </span>
              </div>
              <button
                type="button"
                onClick={handleCopyCode}
                className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded text-xs font-semibold transition ${
                  copied
                    ? 'bg-forest-green text-parchment'
                    : 'bg-antique-gold text-walnut hover:brightness-110'
                }`}
              >
                {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                {copied ? '복사됨' : '복사'}
              </button>
              <button
                type="button"
                onClick={() => void handleShareInvite()}
                className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded text-xs font-semibold border transition ${
                  linkCopied
                    ? 'bg-forest-green border-forest-green text-parchment'
                    : 'bg-parchment/15 hover:bg-parchment/25 text-parchment border-parchment/25'
                }`}
                title={canNativeShare ? '친구에게 공유하기' : '초대 링크 복사'}
              >
                {linkCopied ? (
                  <Check className="w-3.5 h-3.5" />
                ) : (
                  <Share2 className="w-3.5 h-3.5 text-antique-gold" />
                )}
                {linkCopied ? '복사됨' : '공유'}
              </button>
              <button
                type="button"
                onClick={() => setShowQrModal(true)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded bg-parchment/15 hover:bg-parchment/25 text-parchment text-xs font-semibold border border-parchment/25 transition"
                title="QR 코드로 초대"
              >
                <QrCode className="w-3.5 h-3.5 text-antique-gold" />
                QR
              </button>
            </div>

            <button
              type="button"
              onClick={onLeaveRoom}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md border border-parchment/25 text-parchment/85 hover:text-parchment hover:bg-white/10 text-sm font-medium transition"
            >
              <Home className="w-4 h-4 text-antique-gold" />
              홈으로
            </button>
          </div>
        </header>

        {/* Main 2-column grid */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Detective Cards */}
          <section className="lg:col-span-7 parchment-panel rounded-lg p-5 md:p-6 flex flex-col">
            <div className="flex items-center justify-between gap-2 mb-3">
              <h2 className="font-serif text-lg font-bold text-ink flex items-center gap-2">
                <Users className="w-5 h-5 text-antique-gold" />
                입장한 탐정들
              </h2>
              <div className="flex items-center gap-2">
                {isHost && (
                  <button
                    type="button"
                    onClick={() => void onAddBot()}
                    disabled={roomState.players.length >= MAX_PLAYERS}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full border border-slate-clue/40 bg-slate-clue/10 text-ink/85 hover:bg-slate-clue/20 text-xs font-semibold transition disabled:opacity-40 disabled:cursor-not-allowed"
                    title="API 토큰을 쓰지 않는 Mock 봇을 추가합니다"
                  >
                    <Plus className="w-3.5 h-3.5 text-antique-gold" />
                    봇 추가
                  </button>
                )}
                <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-walnut/10 text-ink tabular-nums">
                  {roomState.players.length} / {MAX_PLAYERS}명
                </span>
              </div>
            </div>

            <div className="brass-divider mb-4" />

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 flex-1 content-start">
              {roomState.players.map((player) => {
                const isMe = player.id === myPlayerId;
                const isBot = Boolean((player as { isBot?: boolean }).isBot);
                return (
                  <div
                    key={player.id}
                    className={`parchment-card rounded-md p-3.5 flex items-center gap-3 ${
                      isMe ? 'ring-1 ring-burgundy/45 bg-[#fff8ee]' : ''
                    }`}
                  >
                    <div
                      className={`w-10 h-10 rounded-full flex items-center justify-center font-serif font-bold text-base shrink-0 border ${
                        player.isHost
                          ? 'bg-antique-gold/25 border-antique-gold text-[#6c4f0a]'
                          : isBot
                          ? 'bg-slate-clue/15 border-slate-clue/40 text-slate-clue'
                          : 'bg-walnut/10 border-ink/20 text-ink'
                      }`}
                    >
                      {isBot ? <Bot className="w-5 h-5" /> : player.nickname.slice(0, 1)}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        {player.isHost && (
                          <Crown className="w-3.5 h-3.5 text-antique-gold fill-antique-gold/30 shrink-0" />
                        )}
                        <span className="font-bold text-base text-ink truncate">
                          {player.nickname}
                        </span>
                        {isMe && (
                          <span className="text-xs font-semibold px-1.5 py-0.5 rounded bg-burgundy/15 text-burgundy shrink-0">
                            나
                          </span>
                        )}
                        {isBot && (
                          <span
                            className="inline-flex items-center gap-1 text-[11px] font-semibold px-1.5 py-0.5 rounded bg-slate-clue/15 text-slate-clue border border-slate-clue/35 shrink-0"
                            title="API 토큰을 사용하지 않는 Mock 테스트 봇"
                          >
                            <Bot className="w-3 h-3" />
                            봇 (Mock)
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-ink/65 mt-0.5 flex items-center gap-1">
                        {!player.isConnected ? (
                          <>
                            <WifiOff className="w-3 h-3 text-burgundy" />
                            연결 불안정
                          </>
                        ) : player.isHost ? (
                          '방장 (사건 진행 권한)'
                        ) : isBot ? (
                          'Mock 테스트 봇 (API 미사용)'
                        ) : (
                          '추리 준비 완료'
                        )}
                      </p>
                    </div>
                    {isHost && isBot && (
                      <button
                        type="button"
                        onClick={() => void onRemoveBot(player.id)}
                        className="p-1.5 rounded text-ink/45 hover:text-burgundy hover:bg-burgundy/10 transition shrink-0"
                        title={`${player.nickname} 제거`}
                        aria-label={`${player.nickname} 제거`}
                      >
                        <X className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                );
              })}

              {/* Empty slot placeholders (up to 4 visual min) */}
              {Array.from({
                length: Math.max(0, Math.min(MAX_PLAYERS, 4) - roomState.players.length),
              }).map((_, idx) => (
                <div
                  key={`empty-${idx}`}
                  className="rounded-md border border-dashed border-ink/20 bg-[#EDE2C6]/35 p-3.5 flex items-center gap-3 text-ink/40"
                >
                  <div className="w-10 h-10 rounded-full border border-dashed border-ink/25 flex items-center justify-center text-sm font-serif">
                    ?
                  </div>
                  <span className="text-xs font-serif">동료 탐정을 기다리는 중...</span>
                </div>
              ))}
            </div>

            <p className="text-xs text-ink/60 mt-4 pt-3 border-t border-ink/10">
              {roomState.isDevMode
                ? '개발자 모드에서는 왓슨 봇과 함께 즉시 게임을 시작할 수 있습니다.'
                : '친구를 초대하거나 봇 추가 버튼으로 봇을 넣어 2명 이상 모이면 시작할 수 있습니다.'}
            </p>
          </section>

          {/* Settings Panel */}
          <section className="lg:col-span-5 parchment-panel rounded-lg p-5 md:p-6 flex flex-col gap-4">
            <div className="flex items-center justify-between">
              <h2 className="font-serif text-lg font-bold text-ink flex items-center gap-2">
                <Settings2 className="w-5 h-5 text-antique-gold" />
                사건 규칙 설정
              </h2>
              {!isHost && (
                <span className="text-[11px] font-medium text-ink/55">방장만 변경 가능</span>
              )}
            </div>

            <div className="brass-divider" />

            <div className="space-y-4 flex-1">
              {/* Total Rounds */}
              <div>
                <p className="text-sm font-serif font-bold text-ink/85 mb-2">라운드 수</p>
                <div className="flex flex-wrap gap-1.5">
                  {ROOM_SETTING_OPTIONS.rounds.map((r) => (
                    <button
                      key={r}
                      type="button"
                      disabled={!isHost}
                      onClick={() => void onUpdateSettings({ totalRounds: r })}
                      className={settingChipClass(settings.totalRounds === r, isHost)}
                    >
                      {r}라운드
                    </button>
                  ))}
                </div>
              </div>

              {/* Coin Policy */}
              <div>
                <p className="text-sm font-serif font-bold text-ink/85 mb-2">
                  힌트 코인 (비밀 질문) 지급 방식
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {ROOM_SETTING_OPTIONS.coinPolicies.map((policy) => (
                    <button
                      key={policy}
                      type="button"
                      disabled={!isHost}
                      onClick={() => void onUpdateSettings({ coinPolicy: policy })}
                      className={settingChipClass(settings.coinPolicy === policy, isHost)}
                    >
                      {COIN_POLICY_LABELS[policy]}
                    </button>
                  ))}
                </div>
              </div>

              {/* Case Source Mode */}
              <div>
                <p className="text-sm font-serif font-bold text-ink/85 mb-2">문제 출제 방식</p>
                <div className="flex flex-wrap gap-1.5">
                  {ROOM_SETTING_OPTIONS.caseSourceModes.map((mode) => (
                    <button
                      key={mode}
                      type="button"
                      disabled={!isHost}
                      onClick={() => void onUpdateSettings({ caseSourceMode: mode })}
                      title={CASE_SOURCE_META[mode].description}
                      className={settingChipClass(settings.caseSourceMode === mode, isHost)}
                    >
                      {CASE_SOURCE_META[mode].label}
                    </button>
                  ))}
                </div>
                <p className="text-xs text-ink/60 mt-1.5 leading-snug">
                  {CASE_SOURCE_META[settings.caseSourceMode].description}
                </p>
              </div>

              {/* Difficulty Pool */}
              <div>
                <p className="text-sm font-serif font-bold text-ink/85 mb-2">난이도 풀</p>
                <div className="flex flex-wrap gap-1.5">
                  {ROOM_SETTING_OPTIONS.difficultyPools.map((pool) => (
                    <button
                      key={pool}
                      type="button"
                      disabled={!isHost}
                      onClick={() => void onUpdateSettings({ difficultyPool: pool })}
                      className={settingChipClass(settings.difficultyPool === pool, isHost)}
                    >
                      {DIFFICULTY_POOL_LABELS[pool]}
                    </button>
                  ))}
                </div>
              </div>

              {/* AI Reliability */}
              <div>
                <p className="text-sm font-serif font-bold text-ink/85 mb-2">AI 신뢰도</p>
                <div className="flex flex-wrap gap-1.5">
                  {ROOM_SETTING_OPTIONS.aiReliabilities.map((rel) => (
                    <button
                      key={rel}
                      type="button"
                      disabled={!isHost}
                      onClick={() => void onUpdateSettings({ aiReliability: rel })}
                      className={settingChipClass(settings.aiReliability === rel, isHost)}
                    >
                      {AI_RELIABILITY_LABELS[rel]}
                    </button>
                  ))}
                </div>
                <p className="text-xs text-ink/60 mt-1.5 leading-snug">
                  공용 질문에만 적용됩니다. 비밀 질문(코인 1개)은 항상 100% 진실입니다.
                </p>
              </div>
            </div>

            <div className="brass-divider" />

            {/* Start Button / Waiting Notice */}
            {isHost ? (
              <div className="space-y-2">
                <button
                  type="button"
                  onClick={handleStart}
                  disabled={!canStart || starting}
                  className="w-full inline-flex items-center justify-center gap-2 py-3.5 rounded-md wax-seal text-parchment font-serif font-bold text-lg tracking-wide hover:brightness-110 active:scale-[0.99] transition disabled:opacity-45 disabled:cursor-not-allowed"
                >
                  <Play className="w-4 h-4 fill-current" />
                  {starting ? '사건 봉투를 여는 중...' : '게임 시작'}
                </button>
                {roomState.players.length < minPlayers && (
                  <p className="text-xs text-burgundy font-medium text-center">
                    일반 모드에서는 최소 {MIN_PLAYERS_MULTIPLAYER}명의 탐정이 필요합니다.
                  </p>
                )}
              </div>
            ) : (
              <div className="rounded-md bg-walnut/[0.08] border border-ink/15 px-4 py-3 text-center text-xs font-serif text-ink/75">
                방장이 사건을 시작할 때까지 잠시 기다려 주세요...
              </div>
            )}
          </section>
        </div>
      </div>

      {/* QR Invite Modal */}
      {showQrModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-[2px]"
          onClick={() => setShowQrModal(false)}
          role="dialog"
          aria-modal="true"
          aria-labelledby="qr-modal-title"
        >
          <div
            className="w-full max-w-sm parchment-panel rounded-lg p-6 text-center shadow-2xl animate-fade-up"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-3">
              <h2
                id="qr-modal-title"
                className="font-serif text-lg font-bold text-ink flex items-center gap-2"
              >
                <QrCode className="w-5 h-5 text-antique-gold" />
                초대 QR 코드
              </h2>
              <button
                type="button"
                onClick={() => setShowQrModal(false)}
                className="p-1 rounded text-ink/55 hover:text-ink hover:bg-walnut/10 transition"
                aria-label="닫기"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="brass-divider mb-4" />

            <div className="inline-flex items-center justify-center p-4 rounded-lg bg-white border border-ink/15 shadow-sm">
              <QRCodeSVG
                value={inviteUrl}
                size={196}
                level="M"
                fgColor="#2C221E"
                bgColor="#FFFFFF"
              />
            </div>

            <p className="mt-4 text-xs text-ink/65">
              휴대폰 카메라로 스캔하면 초대 코드가 자동으로 입력됩니다.
            </p>
            <p className="mt-1 font-serif text-2xl font-bold tracking-[0.24em] text-burgundy">
              {roomState.roomCode}
            </p>

            <div className="mt-5 grid grid-cols-2 gap-2">
              {canNativeShare && (
                <button
                  type="button"
                  onClick={handleShareInvite}
                  className="col-span-2 inline-flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-md wax-seal text-parchment text-sm font-serif font-bold hover:brightness-110 transition"
                >
                  <Share2 className="w-4 h-4 text-antique-gold" />
                  친구에게 공유하기
                </button>
              )}
              <button
                type="button"
                onClick={handleCopyLink}
                className={`inline-flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-md text-sm font-serif font-bold transition ${
                  linkCopied
                    ? 'bg-forest-green text-parchment'
                    : 'bg-walnut text-parchment hover:brightness-110'
                }`}
              >
                {linkCopied ? <Check className="w-4 h-4" /> : <Link2 className="w-4 h-4 text-antique-gold" />}
                {linkCopied ? '복사됨' : '링크 복사'}
              </button>
              <button
                type="button"
                onClick={() => setShowQrModal(false)}
                className="py-2.5 px-3 rounded-md border border-ink/25 bg-[#fffdf7] text-ink text-sm font-serif font-bold hover:bg-walnut/5 transition"
              >
                닫기
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
