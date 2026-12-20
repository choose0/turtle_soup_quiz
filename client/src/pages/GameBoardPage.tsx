import { useEffect, useState, type FormEvent } from 'react';
import {
  BookOpen,
  BookOpenCheck,
  ChevronDown,
  ChevronUp,
  Coins,
  Eye,
  FastForward,
  Feather,
  Home,
  Lock,
  Scale,
  ScrollText,
  Send,
  ShieldAlert,
  Sparkles,
  Target,
  Users,
} from 'lucide-react';
import {
  READING_TIME_SECONDS,
  SPECTATOR_REACTIONS,
  type DeductionResult,
  type Difficulty,
  type QAEntry,
  type RoomState,
  type SecretNotice,
  type SpectatorReactionId,
} from '@shared/types';
import type { TruthRevealPayload } from '../hooks/useGameSocket';
import { DeductionModal } from '../components/DeductionModal';
import { NotebookTabs } from '../components/NotebookTabs';
import { PlayerSidebar } from '../components/PlayerSidebar';
import { TimerBar } from '../components/TimerBar';

interface GameBoardPageProps {
  roomState: RoomState;
  myPlayerId: string | null;
  publicQA: QAEntry[];
  secretNotices: SecretNotice[];
  secretEntries: QAEntry[];
  myTruthReveal: TruthRevealPayload | null;
  lastDeductionResult: DeductionResult | null;
  onAskQuestion: (text: string, isSecret: boolean) => Promise<{ ok: boolean; error?: string }>;
  onSubmitDeduction: (answer: string) => Promise<{ ok: boolean; error?: string }>;
  onSendReaction: (reactionId: SpectatorReactionId) => void;
  onForceEndRound: () => Promise<{ ok: boolean; error?: string }>;
  onSkipReading: () => Promise<{ ok: boolean; error?: string }>;
  onLeaveRoom: () => void;
  onClearLastDeductionResult: () => void;
}

const DIFFICULTY_META: Record<Difficulty, { label: string; badgeClass: string }> = {
  EASY: {
    label: '쉬움',
    badgeClass: 'bg-forest-green/20 text-[#9ee0bd] border-forest-green/50',
  },
  NORMAL: {
    label: '보통',
    badgeClass: 'bg-antique-gold/25 text-[#f4d478] border-antique-gold/55',
  },
  HARD: {
    label: '어려움',
    badgeClass: 'bg-burgundy/40 text-[#f9bec6] border-burgundy/70',
  },
};

export function GameBoardPage({
  roomState,
  myPlayerId,
  publicQA,
  secretNotices,
  secretEntries,
  myTruthReveal,
  lastDeductionResult,
  onAskQuestion,
  onSubmitDeduction,
  onSendReaction,
  onForceEndRound,
  onSkipReading,
  onLeaveRoom,
  onClearLastDeductionResult,
}: GameBoardPageProps) {
  const [questionText, setQuestionText] = useState('');
  const [useSecret, setUseSecret] = useState(false);
  const [submittingQuestion, setSubmittingQuestion] = useState(false);
  const [skippingReading, setSkippingReading] = useState(false);
  const [deductionOpen, setDeductionOpen] = useState(false);
  const [truthExpanded, setTruthExpanded] = useState(true);
  const [mobileShowPlayers, setMobileShowPlayers] = useState(false);
  const [readingNow, setReadingNow] = useState(() => Date.now());

  const isReading = roomState.readingEndsAt !== null;

  useEffect(() => {
    if (!roomState.readingEndsAt) return;
    setReadingNow(Date.now());
    const id = window.setInterval(() => {
      setReadingNow(Date.now());
    }, 150);
    return () => window.clearInterval(id);
  }, [roomState.readingEndsAt]);

  const readingRemainingMs = roomState.readingEndsAt
    ? Math.max(0, roomState.readingEndsAt - readingNow)
    : 0;
  const readingRemainingSec = Math.ceil(readingRemainingMs / 1000);
  const readingRatio = roomState.readingEndsAt
    ? Math.min(100, Math.max(0, (readingRemainingMs / (READING_TIME_SECONDS * 1000)) * 100))
    : 0;

  const me = roomState.players.find((p) => p.id === myPlayerId) ?? null;
  const currentCase = roomState.currentCase;
  const isHost = Boolean(me?.isHost);
  const canSkipReading = isHost || roomState.isDevMode;
  const isSpectator = me?.status === 'SPECTATOR';
  const isExhausted = me?.status === 'EXHAUSTED';
  const isMyTurn =
    !isReading &&
    Boolean(me) &&
    me?.status === 'ACTIVE' &&
    roomState.currentTurnPlayerId === myPlayerId &&
    !roomState.isJudging;

  const currentTurnPlayer = roomState.players.find(
    (p) => p.id === roomState.currentTurnPlayerId
  );

  const canToggleSecret = Boolean(me && me.hintCoins > 0);
  const effectiveSecret = useSecret && canToggleSecret;

  const handleQuestionSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = questionText.trim();
    if (!trimmed || !isMyTurn || submittingQuestion) return;

    setSubmittingQuestion(true);
    const res = await onAskQuestion(trimmed, effectiveSecret);
    setSubmittingQuestion(false);
    if (res.ok) {
      setQuestionText('');
      setUseSecret(false);
    }
  };

  const handleSkipReading = async () => {
    if (!canSkipReading || skippingReading) return;
    setSkippingReading(true);
    await onSkipReading();
    setSkippingReading(false);
  };

  const handleRevealTruthClick = async () => {
    const confirmed = window.confirm('현재 라운드를 종료하고 정답(진상)을 공개할까요?');
    if (!confirmed) return;
    await onForceEndRound();
  };

  const handleLeaveClick = () => {
    const confirmed = window.confirm('진행 중인 사건에서 나가고 홈으로 돌아갈까요?');
    if (!confirmed) return;
    onLeaveRoom();
  };

  const difficultyMeta = currentCase ? DIFFICULTY_META[currentCase.difficulty] : null;

  return (
    <div className="min-h-screen flex flex-col pb-[122px] md:pb-[112px]">
      {/* Sticky Header Bar */}
      <header className="sticky top-0 z-30 walnut-panel border-x-0 border-t-0 px-3 sm:px-5 py-3">
        <div className="max-w-7xl mx-auto flex flex-col gap-2.5">
          {/* Top row */}
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            {/* Round & Case badges */}
            <div className="flex flex-wrap items-center gap-2 min-w-0">
              <button
                type="button"
                onClick={handleLeaveClick}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded border border-parchment/25 text-parchment/85 hover:text-parchment hover:bg-white/10 text-xs sm:text-sm font-medium transition shrink-0"
                title="홈 화면으로 돌아가기"
              >
                <Home className="w-4 h-4 text-antique-gold" />
                홈으로
              </button>
              <span className="px-3 py-1 rounded bg-antique-gold text-walnut font-serif font-bold text-sm sm:text-base shrink-0">
                R{roomState.currentRound} / {roomState.totalRounds}
              </span>
              {currentCase && difficultyMeta && (
                <span
                  className={`px-2.5 py-0.5 rounded-full text-xs font-bold border shrink-0 ${difficultyMeta.badgeClass}`}
                >
                  {difficultyMeta.label} ({currentCase.basePoints}pt)
                </span>
              )}
              {isReading && (
                <span className="text-sm text-[#f5d57a] font-bold flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-antique-gold animate-pulse" />
                  사건 숙지 중 ({readingRemainingSec}초)
                </span>
              )}
            </div>

            {/* My Stats & Action Buttons */}
            <div className="flex flex-wrap items-center gap-2">
              {me && (
                <div className="flex flex-wrap items-center gap-2 px-3 py-1.5 rounded bg-black/35 border border-antique-gold/25 text-xs sm:text-sm text-parchment">
                  <span
                    className="inline-flex items-center gap-1"
                    title="나의 누적 추리 포인트"
                  >
                    <Sparkles className="w-3.5 h-3.5 text-antique-gold shrink-0" />
                    <span className="text-parchment/70">점수</span>
                    <strong className="tabular-nums">{me.score}pt</strong>
                  </span>
                  <span className="text-parchment/30">|</span>
                  <span
                    className="inline-flex items-center gap-1"
                    title="비밀 질문에 사용할 수 있는 힌트 코인"
                  >
                    <Coins className="w-3.5 h-3.5 text-antique-gold shrink-0" />
                    <span className="text-parchment/70">코인</span>
                    <strong className="tabular-nums">{me.hintCoins}개</strong>
                  </span>
                  <span className="text-parchment/30">|</span>
                  <span
                    className="inline-flex items-center gap-1"
                    title={`남은 진상 선언 도전 횟수 (최대 ${roomState.settings.maxDeductionsPerRound}회)`}
                  >
                    <Target className="w-3.5 h-3.5 text-[#e57382] shrink-0" />
                    <span className="text-parchment/70">도전</span>
                    <strong className="tabular-nums">{me.deductionsLeft}회</strong>
                  </span>
                </div>
              )}

              {!isSpectator && (
                <button
                  type="button"
                  onClick={() => {
                    onClearLastDeductionResult();
                    setDeductionOpen(true);
                  }}
                  disabled={isExhausted || isReading}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded wax-seal text-parchment font-serif font-bold text-sm sm:text-base hover:brightness-110 active:scale-[0.98] transition disabled:opacity-45 disabled:cursor-not-allowed"
                >
                  <Scale className="w-4 h-4" />
                  진상 선언
                </button>
              )}

              {isHost && (
                <button
                  type="button"
                  onClick={handleRevealTruthClick}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded text-xs sm:text-sm font-medium border border-parchment/30 text-parchment/90 hover:text-parchment hover:bg-white/10 transition"
                  title="현재 라운드를 종료하고 진상을 공개합니다"
                >
                  <BookOpenCheck className="w-4 h-4 text-antique-gold" />
                  정답 확인
                </button>
              )}
            </div>
          </div>

          {/* Prominent Turn Indicator + Timer Bar (shown once reading period ends) */}
          {!isReading && (
            <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
              <div
                className={`inline-flex items-center justify-center gap-2 px-4 py-1.5 rounded-md font-serif font-bold text-sm sm:text-base shrink-0 transition-all ${
                  roomState.isJudging
                    ? 'bg-antique-gold/15 border border-antique-gold/50 text-[#f5d57a]'
                    : isMyTurn
                    ? 'bg-antique-gold/25 border-2 border-antique-gold text-[#ffe79c] shadow-[0_0_16px_rgba(197,155,39,0.45)]'
                    : 'bg-black/35 border border-parchment/25 text-parchment'
                }`}
              >
                <span
                  className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                    isMyTurn ? 'bg-[#ffe07d] animate-ping' : 'bg-antique-gold animate-pulse'
                  }`}
                />
                {roomState.isJudging ? (
                  <span>사회자 판정 중...</span>
                ) : isMyTurn ? (
                  <span>내 질문 턴입니다!</span>
                ) : currentTurnPlayer ? (
                  <span>현재 질문 턴: {currentTurnPlayer.nickname} 탐정</span>
                ) : (
                  <span>대기 중</span>
                )}
              </div>

              <div className="flex-1 min-w-0">
                <TimerBar
                  turnEndsAt={roomState.turnEndsAt}
                  totalSeconds={roomState.settings.turnSeconds}
                  paused={roomState.isJudging}
                />
              </div>
            </div>
          )}
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 w-full max-w-7xl mx-auto px-3 sm:px-5 pt-4 space-y-4">
        {/* Initial Case-Reading Period Countdown Banner */}
        {isReading && (
          <section
            role="status"
            className="rounded-lg border-2 border-antique-gold/80 bg-gradient-to-r from-[#2c2117] via-[#3c2d1d] to-[#2c2117] text-parchment px-4 sm:px-6 py-4 shadow-[0_8px_28px_rgba(197,155,39,0.28)] animate-fade-up"
          >
            <div className="flex flex-wrap items-center justify-between gap-3 mb-2.5">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-full bg-antique-gold/20 border border-antique-gold/60 flex items-center justify-center shrink-0">
                  <BookOpen className="w-5 h-5 text-[#f4d478]" />
                </div>
                <div>
                  <p className="font-serif text-base sm:text-lg font-bold text-[#f7dc88] leading-snug">
                    사건을 숙지하는 시간입니다 —{' '}
                    <span className="tabular-nums text-white">{readingRemainingSec}초</span> 후 첫
                    번째 질문이 시작됩니다
                  </p>
                  <p className="text-xs sm:text-sm text-parchment/75 mt-0.5">
                    아래 사건 파일을 천천히 읽고 첫 질문을 구상해 보세요.
                  </p>
                </div>
              </div>

              {canSkipReading && (
                <button
                  type="button"
                  onClick={handleSkipReading}
                  disabled={skippingReading}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md bg-antique-gold text-walnut font-serif font-bold text-sm sm:text-base hover:brightness-110 active:scale-[0.98] transition disabled:opacity-50 shrink-0 shadow"
                >
                  <FastForward className="w-4 h-4" />
                  {skippingReading ? '시작 중...' : '바로 질문 시작'}
                </button>
              )}
            </div>

            <div className="h-2.5 w-full rounded-full bg-black/45 border border-antique-gold/35 overflow-hidden">
              <div
                className="h-full rounded-full bg-gradient-to-r from-[#b58716] via-antique-gold to-[#f5d57a] transition-[width] duration-150 ease-linear"
                style={{ width: `${readingRatio}%` }}
              />
            </div>
          </section>
        )}

        {/* Spectator Truth Reveal Toggle Panel */}
        {isSpectator && (
          <section className="rounded-lg border-2 border-antique-gold/75 bg-gradient-to-r from-[#2c2219] via-[#3a2c1e] to-[#2c2219] text-parchment shadow-lg overflow-hidden animate-fade-up">
            <button
              type="button"
              onClick={() => setTruthExpanded((v) => !v)}
              className="w-full px-5 py-3.5 flex items-center justify-between gap-2 text-left hover:bg-white/5 transition"
            >
              <div className="flex items-center gap-2.5">
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-antique-gold text-walnut text-xs font-bold">
                  <Eye className="w-3.5 h-3.5" />
                  관전 모드
                </span>
                <span className="font-serif font-bold text-base sm:text-lg text-[#f4d478]">
                  진상 전문 열람 {myTruthReveal ? `— ${myTruthReveal.title}` : ''}
                </span>
              </div>
              {truthExpanded ? (
                <ChevronUp className="w-5 h-5 text-antique-gold shrink-0" />
              ) : (
                <ChevronDown className="w-5 h-5 text-antique-gold shrink-0" />
              )}
            </button>
            {truthExpanded && (
              <div className="px-5 pb-5 pt-2 border-t border-antique-gold/25 animate-flap">
                {myTruthReveal ? (
                  <div className="space-y-3">
                    <p className="font-serif text-base sm:text-lg leading-relaxed text-parchment/95 whitespace-pre-line">
                      {myTruthReveal.truthText}
                    </p>
                    {myTruthReveal.requiredTruthPoints.length > 0 && (
                      <div className="rounded bg-black/25 p-3.5 border border-antique-gold/25">
                        <p className="text-xs font-semibold text-antique-gold mb-1.5">
                          핵심 진상 요소
                        </p>
                        <ul className="space-y-1.5 text-sm text-parchment/90">
                          {myTruthReveal.requiredTruthPoints.map((pt, i) => (
                            <li key={i} className="flex items-start gap-2">
                              <span className="text-antique-gold">•</span>
                              <span>{pt}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                    <p className="text-xs text-parchment/65">
                      스포일러에 유의하세요! 하단의 이모지 리액션으로 남은 탐정들을 응원할 수 있습니다.
                    </p>
                  </div>
                ) : (
                  <p className="text-sm text-parchment/75">진상 데이터를 불러오는 중입니다...</p>
                )}
              </div>
            )}
          </section>
        )}

        {/* Problem Card */}
        {currentCase && (
          <section
            className={`parchment-panel dossier-frame rounded-lg p-5 sm:p-7 transition-all duration-300 ${
              isReading
                ? 'ring-2 ring-antique-gold shadow-[0_0_32px_rgba(197,155,39,0.38)]'
                : ''
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <div className="flex items-center gap-2">
                <ScrollText className="w-5 h-5 text-antique-gold shrink-0" />
                <span className="text-xs font-serif uppercase tracking-[0.18em] text-[#8a6a1c] font-bold">
                  Case File #{roomState.currentRound}
                </span>
              </div>
              <span className="text-xs font-medium px-2.5 py-0.5 rounded bg-walnut/[0.08] text-ink/75">
                {currentCase.theme}
              </span>
            </div>
            <h1 className="font-serif text-2xl sm:text-3xl font-bold text-ink mb-3 leading-snug">
              {currentCase.title}
            </h1>
            <p className="font-serif text-lg md:text-xl text-ink/95 leading-relaxed md:leading-9 whitespace-pre-line">
              {currentCase.problemText}
            </p>
          </section>
        )}

        {/* Mobile Toggle for Player Sidebar */}
        <div className="lg:hidden flex justify-end">
          <button
            type="button"
            onClick={() => setMobileShowPlayers((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md walnut-panel text-sm font-medium text-parchment"
          >
            <Users className="w-4 h-4 text-antique-gold" />
            참여 탐정단 ({roomState.players.length}명)
            {mobileShowPlayers ? (
              <ChevronUp className="w-4 h-4" />
            ) : (
              <ChevronDown className="w-4 h-4" />
            )}
          </button>
        </div>

        {mobileShowPlayers && (
          <div className="lg:hidden animate-fade-up">
            <PlayerSidebar
              players={roomState.players}
              currentTurnPlayerId={roomState.currentTurnPlayerId}
              myPlayerId={myPlayerId}
              maxDeductions={roomState.settings.maxDeductionsPerRound}
            />
          </div>
        )}

        {/* Workspace Grid: Notebook + Desktop Sidebar */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          <div className="lg:col-span-8 xl:col-span-9">
            <NotebookTabs
              roomCode={roomState.roomCode}
              currentRound={roomState.currentRound}
              publicQA={publicQA}
              secretNotices={secretNotices}
              secretEntries={secretEntries}
              myPlayerId={myPlayerId}
            />
          </div>
          <div className="hidden lg:block lg:col-span-4 xl:col-span-3 lg:sticky lg:top-[126px]">
            <PlayerSidebar
              players={roomState.players}
              currentTurnPlayerId={roomState.currentTurnPlayerId}
              myPlayerId={myPlayerId}
              maxDeductions={roomState.settings.maxDeductionsPerRound}
            />
          </div>
        </div>
      </main>

      {/* Bottom Fixed Action Bar */}
      <footer className="fixed bottom-0 inset-x-0 z-30 walnut-panel border-x-0 border-b-0 px-3 sm:px-5 py-3.5 shadow-[0_-8px_28px_rgba(0,0,0,0.45)]">
        <div className="max-w-7xl mx-auto">
          {isSpectator ? (
            /* Spectator Emoji Reaction Bar */
            <div className="flex flex-wrap items-center justify-center gap-2">
              <span className="text-sm font-serif text-parchment/80 mr-1 hidden sm:inline">
                관전자 리액션:
              </span>
              {SPECTATOR_REACTIONS.map((reaction) => (
                <button
                  key={reaction.id}
                  type="button"
                  onClick={() => onSendReaction(reaction.id)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-white/10 hover:bg-antique-gold/25 border border-antique-gold/30 text-parchment text-sm font-medium active:scale-90 transition"
                >
                  <span className="text-lg leading-none">{reaction.emoji}</span>
                  <span>{reaction.label}</span>
                </button>
              ))}
            </div>
          ) : isReading ? (
            /* Case-Reading Notice Bar */
            <div className="flex flex-wrap items-center justify-between gap-2 py-1 text-sm sm:text-base text-parchment/90">
              <div className="flex items-center gap-2 font-serif">
                <BookOpen className="w-4 h-4 text-antique-gold shrink-0" />
                <span>
                  사건을 읽은 뒤 질문할 수 있습니다.{' '}
                  <strong className="text-[#f4d478] tabular-nums">({readingRemainingSec}초)</strong>
                </span>
              </div>
              {canSkipReading && (
                <button
                  type="button"
                  onClick={handleSkipReading}
                  disabled={skippingReading}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded bg-antique-gold/90 text-walnut font-serif font-bold text-sm hover:brightness-110 transition disabled:opacity-50"
                >
                  <FastForward className="w-4 h-4" />
                  바로 질문 시작
                </button>
              )}
            </div>
          ) : isExhausted ? (
            /* Exhausted Banner */
            <div className="flex items-center justify-center gap-2 py-2 text-sm sm:text-base text-[#f2b5bd] font-serif">
              <ShieldAlert className="w-5 h-5 shrink-0" />
              도전 횟수를 모두 소진했습니다. 다른 탐정들의 추리를 지켜보세요.
            </div>
          ) : roomState.isJudging ? (
            /* AI Judging Spinner */
            <div className="flex items-center justify-center gap-2.5 py-2 text-base font-serif text-[#f4d478]">
              <Feather className="w-5 h-5 animate-quill" />
              <span>사회자가 수첩을 뒤적이며 판정하는 중...</span>
            </div>
          ) : isMyTurn ? (
            /* Active Turn Question Input Bar */
            <form onSubmit={handleQuestionSubmit} className="flex flex-col sm:flex-row gap-2.5">
              <div className="flex items-center gap-2 flex-1">
                <input
                  type="text"
                  value={questionText}
                  onChange={(e) => setQuestionText(e.target.value)}
                  maxLength={180}
                  placeholder={
                    effectiveSecret
                      ? '비밀 질문 입력 (나만 결과를 확인합니다)...'
                      : '예/아니오로 답할 수 있는 질문을 입력하세요...'
                  }
                  className={`flex-1 rounded-md px-4 py-3 text-base text-ink placeholder:text-ink/45 focus:outline-none focus:ring-2 transition ${
                    effectiveSecret
                      ? 'bg-[#fdf4f2] border-2 border-burgundy/65 focus:ring-burgundy/40'
                      : 'bg-parchment border border-antique-gold/50 focus:ring-antique-gold/60'
                  }`}
                />
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {canToggleSecret && (
                  <button
                    type="button"
                    onClick={() => setUseSecret((v) => !v)}
                    className={`inline-flex items-center gap-1.5 px-3.5 py-3 rounded-md text-sm font-bold border transition whitespace-nowrap ${
                      effectiveSecret
                        ? 'bg-burgundy border-[#f3a6b0] text-parchment shadow-[0_0_12px_rgba(122,31,43,0.5)]'
                        : 'bg-black/30 border-antique-gold/45 text-[#f4d478] hover:bg-antique-gold/15'
                    }`}
                  >
                    <Lock className="w-4 h-4" />
                    비밀 질문 (코인 1)
                  </button>
                )}

                <button
                  type="submit"
                  disabled={!questionText.trim() || submittingQuestion}
                  className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-6 py-3 rounded-md bg-antique-gold text-walnut font-serif font-bold text-base hover:brightness-110 active:scale-[0.98] transition disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap"
                >
                  <Send className="w-4 h-4" />
                  {submittingQuestion ? '전송 중' : '질문 제출'}
                </button>
              </div>
            </form>
          ) : (
            /* Off-turn Wait Bar */
            <div className="flex flex-wrap items-center justify-between gap-2 py-1.5 text-sm sm:text-base text-parchment/85">
              <span>
                현재{' '}
                <strong className="text-[#f4d478]">
                  {currentTurnPlayer?.nickname ?? '다른 탐정'}
                </strong>
                의 질문 턴입니다. 수첩의 단서를 분석해 보세요.
              </span>
              <span className="text-xs sm:text-sm text-parchment/65">
                ※ 진상을 깨달았다면 언제든 상단 [진상 선언] 버튼으로 도전할 수 있습니다.
              </span>
            </div>
          )}
        </div>
      </footer>

      {/* Deduction Modal */}
      <DeductionModal
        isOpen={deductionOpen}
        onClose={() => setDeductionOpen(false)}
        deductionsLeft={me?.deductionsLeft ?? 0}
        maxDeductions={roomState.settings.maxDeductionsPerRound}
        wrongCount={me?.wrongDeductionsThisRound ?? 0}
        isJudging={roomState.isJudging}
        lastResult={lastDeductionResult}
        myPlayerId={myPlayerId}
        onSubmit={onSubmitDeduction}
        onClearFeedback={onClearLastDeductionResult}
      />
    </div>
  );
}
