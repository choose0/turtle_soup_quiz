import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  BookOpen,
  BookOpenCheck,
  Check,
  ChevronDown,
  ChevronUp,
  Coins,
  Eye,
  FastForward,
  Feather,
  Flag,
  Gavel,
  Home,
  Lightbulb,
  Lock,
  Music,
  Scale,
  ScrollText,
  Send,
  Settings,
  Share2,
  ShieldAlert,
  SkipForward,
  Sparkles,
  Star,
  Target,
  Users,
  Volume2,
  VolumeX,
  X,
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
  type Verdict,
} from '@shared/types';
import type { TruthRevealPayload } from '../hooks/useGameSocket';
import { useBackTrap } from '../hooks/useBackTrap';
import { DeductionModal } from '../components/DeductionModal';
import { NotebookTabs } from '../components/NotebookTabs';
import { PlayerSidebar } from '../components/PlayerSidebar';
import { StampBadge } from '../components/StampBadge';
import { TimerBar } from '../components/TimerBar';
import {
  isBgmMuted,
  subscribeBgmMuted,
  toggleBgmMuted,
} from '../utils/bgm';
import {
  isSoundMuted,
  playCoin,
  playPaper,
  playStamp,
  playTurnStart,
  subscribeSoundMuted,
  toggleSoundMuted,
} from '../utils/sound';

interface GameBoardPageProps {
  roomState: RoomState;
  myPlayerId: string | null;
  publicQA: QAEntry[];
  secretNotices: SecretNotice[];
  secretEntries: QAEntry[];
  myHints: string[];
  myTruthReveal: TruthRevealPayload | null;
  lastDeductionResult: DeductionResult | null;
  onAskQuestion: (text: string, isSecret: boolean) => Promise<{ ok: boolean; error?: string }>;
  onSubmitDeduction: (answer: string) => Promise<{ ok: boolean; error?: string }>;
  onSendReaction: (reactionId: SpectatorReactionId) => void;
  onForceEndRound: () => Promise<{ ok: boolean; error?: string }>;
  onSkipReading: () => Promise<{ ok: boolean; error?: string }>;
  onPassTurn: () => Promise<{ ok: boolean; error?: string }>;
  onGiveUpRound: () => Promise<{ ok: boolean; error?: string }>;
  onRevealHint: () => Promise<{ ok: boolean; error?: string }>;
  onEnableHostJudge: () => Promise<{ ok: boolean; error?: string }>;
  onJudgeQuestionManual: (
    verdict: Verdict,
    isKeyClue: boolean,
    comment?: string
  ) => Promise<{ ok: boolean; error?: string }>;
  onJudgeDeductionManual: (
    isCorrect: boolean,
    feedback?: string
  ) => Promise<{ ok: boolean; error?: string }>;
  onLeaveRoom: () => void;
  onClearLastDeductionResult: () => void;
}

type MobileTab = 'case' | 'public' | 'secret';

interface QAAlertState {
  entry: QAEntry;
  isSecret: boolean;
}

const DIFFICULTY_META: Record<Difficulty, { label: string; badgeClass: string }> = {
  EASY: {
    label: '쉬움',
    badgeClass: 'bg-forest-green/15 text-forest-green border-forest-green/45',
  },
  NORMAL: {
    label: '보통',
    badgeClass: 'bg-antique-gold/25 text-[#7a5a0d] border-antique-gold/60',
  },
  HARD: {
    label: '어려움',
    badgeClass: 'bg-burgundy/15 text-burgundy border-burgundy/45',
  },
};

export function GameBoardPage({
  roomState,
  myPlayerId,
  publicQA,
  secretNotices,
  secretEntries,
  myHints,
  myTruthReveal,
  lastDeductionResult,
  onAskQuestion,
  onSubmitDeduction,
  onSendReaction,
  onForceEndRound,
  onSkipReading,
  onPassTurn,
  onGiveUpRound,
  onRevealHint,
  onEnableHostJudge,
  onJudgeQuestionManual,
  onJudgeDeductionManual,
  onLeaveRoom,
  onClearLastDeductionResult,
}: GameBoardPageProps) {
  const [mobileTab, setMobileTab] = useState<MobileTab>('case');
  const [questionText, setQuestionText] = useState('');
  const [questionError, setQuestionError] = useState<string | null>(null);
  const [useSecret, setUseSecret] = useState(false);
  const [submittingQuestion, setSubmittingQuestion] = useState(false);
  const [passingTurn, setPassingTurn] = useState(false);
  const [skippingReading, setSkippingReading] = useState(false);
  const [revealingHint, setRevealingHint] = useState(false);
  const [deductionOpen, setDeductionOpen] = useState(false);
  const [truthExpanded, setTruthExpanded] = useState(true);
  const [mobilePlayersOpen, setMobilePlayersOpen] = useState(false);
  const [linkCopied, setLinkCopied] = useState(false);
  const [manualComment, setManualComment] = useState('');
  const [manualKeyClue, setManualKeyClue] = useState(false);
  const [manualSubmitting, setManualSubmitting] = useState(false);

  useBackTrap(mobilePlayersOpen, 'players-drawer', () => setMobilePlayersOpen(false));
  useBackTrap(deductionOpen, 'deduction-modal', () => setDeductionOpen(false));
  const [soundMuted, setSoundMutedState] = useState(() => isSoundMuted());
  const [bgmMuted, setBgmMutedState] = useState(() => isBgmMuted());
  const [readingNow, setReadingNow] = useState(() => Date.now());

  useEffect(() => subscribeSoundMuted(setSoundMutedState), []);
  useEffect(() => subscribeBgmMuted(setBgmMutedState), []);

  // Prominent QA Answer Alert Toast & Mobile Unread Dots
  const [qaAlert, setQaAlert] = useState<QAAlertState | null>(null);
  const [unreadPublic, setUnreadPublic] = useState(false);
  const [unreadSecret, setUnreadSecret] = useState(false);

  const alertTimerRef = useRef<number | null>(null);
  const lastRoundRef = useRef<number>(roomState.currentRound);
  const lastPublicIdRef = useRef<string | null>(
    publicQA.length > 0 ? publicQA[publicQA.length - 1].id : null
  );
  const lastSecretIdRef = useRef<string | null>(
    secretEntries.length > 0 ? secretEntries[secretEntries.length - 1].id : null
  );
  const mobileTabRef = useRef<MobileTab>(mobileTab);
  mobileTabRef.current = mobileTab;

  const isReading = roomState.readingEndsAt !== null;

  const dismissQaAlert = () => {
    if (alertTimerRef.current) {
      window.clearTimeout(alertTimerRef.current);
      alertTimerRef.current = null;
    }
    setQaAlert(null);
  };

  const triggerQaAlert = (entry: QAEntry, isSecret: boolean) => {
    setQaAlert({ entry, isSecret });
    if (alertTimerRef.current) {
      window.clearTimeout(alertTimerRef.current);
    }
    alertTimerRef.current = window.setTimeout(() => {
      setQaAlert(null);
      alertTimerRef.current = null;
    }, 6000);
  };

  // Cleanup timer on unmount
  useEffect(() => {
    return () => {
      if (alertTimerRef.current) {
        window.clearTimeout(alertTimerRef.current);
      }
    };
  }, []);

  // Reset mobile tab, unread dots, and alert refs on round change
  useEffect(() => {
    if (roomState.currentRound !== lastRoundRef.current) {
      lastRoundRef.current = roomState.currentRound;
      setMobileTab('case');
      setUnreadPublic(false);
      setUnreadSecret(false);
      lastPublicIdRef.current = null;
      lastSecretIdRef.current = null;
      dismissQaAlert();
    }
  }, [roomState.currentRound]);

  // Detect new public QA entry
  useEffect(() => {
    if (publicQA.length === 0) return;
    const latest = publicQA[publicQA.length - 1];
    if (latest.id !== lastPublicIdRef.current) {
      lastPublicIdRef.current = latest.id;
      triggerQaAlert(latest, false);
      playStamp(latest.verdict, latest.isKeyClue);
      if (mobileTabRef.current !== 'public') {
        setUnreadPublic(true);
      }
    }
  }, [publicQA]);

  // Detect new secret QA entry
  useEffect(() => {
    if (secretEntries.length === 0) return;
    const latest = secretEntries[secretEntries.length - 1];
    if (latest.id !== lastSecretIdRef.current) {
      lastSecretIdRef.current = latest.id;
      triggerQaAlert(latest, true);
      playStamp(latest.verdict, latest.isKeyClue);
      if (mobileTabRef.current !== 'secret') {
        setUnreadSecret(true);
      }
    }
  }, [secretEntries]);

  // Clear unread indicator when opening that tab on mobile
  const selectMobileTab = (tab: MobileTab) => {
    if (tab !== mobileTab) {
      playPaper();
    }
    setMobileTab(tab);
    if (tab === 'public') setUnreadPublic(false);
    if (tab === 'secret') setUnreadSecret(false);
  };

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
  const isSpectator = me?.status === 'SPECTATOR';
  const isExhausted = me?.status === 'EXHAUSTED';

  // Unanimous reading-ready calculation (all connected non-bot players)
  const nonBotPlayers = roomState.players.filter((p) => !p.isBot && p.isConnected);
  const readyPlayerIds = roomState.readingReadyPlayerIds ?? [];
  const readyCount = readyPlayerIds.filter((id) => nonBotPlayers.some((p) => p.id === id)).length;
  const totalNonBot = Math.max(1, nonBotPlayers.length);
  const isMeReady = Boolean(myPlayerId && readyPlayerIds.includes(myPlayerId));
  const canMarkReadingReady = Boolean(me && !me.isBot);

  const isMyTurn =
    !isReading &&
    Boolean(me) &&
    me?.status === 'ACTIVE' &&
    roomState.currentTurnPlayerId === myPlayerId &&
    !roomState.isJudging;

  const wasMyTurnRef = useRef<boolean>(false);
  useEffect(() => {
    const activeMyTurn = !isReading && Boolean(me) && me?.status === 'ACTIVE' && roomState.currentTurnPlayerId === myPlayerId;
    if (activeMyTurn && !wasMyTurnRef.current) {
      playTurnStart();
    }
    wasMyTurnRef.current = activeMyTurn;
  }, [isReading, me, roomState.currentTurnPlayerId, myPlayerId]);

  const currentTurnPlayer = roomState.players.find(
    (p) => p.id === roomState.currentTurnPlayerId
  );

  const canToggleSecret = Boolean(me && me.hintCoins > 0);
  const effectiveSecret = useSecret && canToggleSecret;

  const handleQuestionSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = questionText.trim();
    if (!trimmed || !isMyTurn || submittingQuestion) return;

    setQuestionError(null);
    setSubmittingQuestion(true);
    const wasSecret = effectiveSecret;
    const res = await onAskQuestion(trimmed, wasSecret);
    setSubmittingQuestion(false);
    if (res.ok) {
      if (wasSecret) {
        playCoin();
      } else {
        playPaper();
      }
      setQuestionText('');
      setUseSecret(false);
      setQuestionError(null);
    } else if (res.error) {
      setQuestionError(res.error);
    }
  };

  const handleSkipReading = async () => {
    if (!canMarkReadingReady || isMeReady || skippingReading) return;
    setSkippingReading(true);
    await onSkipReading();
    setSkippingReading(false);
  };

  const handleRevealTruthClick = async () => {
    const confirmed = window.confirm('현재 라운드를 종료하고 정답(진상)을 공개할까요?');
    if (!confirmed) return;
    await onForceEndRound();
  };

  const totalWrongDeductions = roomState.players.reduce(
    (sum, p) => sum + p.wrongDeductionsThisRound,
    0
  );
  const activeHumans = roomState.players.filter(
    (p) => p.isConnected && !p.isBot && p.status === 'ACTIVE'
  );
  const hintReadyIds = roomState.hintReadyPlayerIds ?? [];
  const hintReadyCount = hintReadyIds.filter((id) =>
    activeHumans.some((p) => p.id === id)
  ).length;
  const activeHumanCount = Math.max(1, activeHumans.length);
  const isMeHintReady = Boolean(myPlayerId && hintReadyIds.includes(myPlayerId));
  const revealedHints = roomState.revealedHints ?? [];
  const hasRevealedHint = revealedHints.length > 0;
  const isHintUnlocked =
    !isReading &&
    !hasRevealedHint &&
    (publicQA.length >= 6 || totalWrongDeductions >= 2);

  const handleRevealHintClick = async () => {
    if (!isHintUnlocked || isMeHintReady || revealingHint) return;
    const msg =
      activeHumanCount <= 1
        ? '사건의 핵심 힌트 하나를 공개할까요? (감점 없음)'
        : `공통 힌트 공개에 동의할까요? 현재 활동 중인 탐정 전원(${activeHumanCount}명)이 동의하면 모두에게 공개됩니다. (감점 없음)`;
    const confirmed = window.confirm(msg);
    if (!confirmed) return;
    setRevealingHint(true);
    const res = await onRevealHint();
    setRevealingHint(false);
    if (res.ok) {
      playPaper();
    }
  };

  const handleGiveUpClick = async () => {
    const confirmed = window.confirm(
      '이번 라운드를 포기할까요? 포기하면 이번 라운드는 0점으로 처리됩니다.'
    );
    if (!confirmed) return;
    await onGiveUpRound();
  };

  const handlePassTurnClick = async () => {
    if (!isMyTurn || passingTurn) return;
    setPassingTurn(true);
    await onPassTurn();
    setPassingTurn(false);
  };

  const handleLeaveClick = () => {
    const confirmed = window.confirm('진행 중인 사건에서 나가고 홈으로 돌아갈까요?');
    if (!confirmed) return;
    onLeaveRoom();
  };

  const inviteUrl = `${window.location.origin}/?room=${encodeURIComponent(roomState.roomCode)}`;
  const canNativeShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  const handleShareInvite = async () => {
    if (canNativeShare) {
      try {
        await navigator.share({
          title: '사건 수첩과 사라진 진상',
          text: `초대 코드 ${roomState.roomCode}로 탐정 사무소에 입장하세요!`,
          url: inviteUrl,
        });
        return;
      } catch {
        // User cancelled or failed; fall back silently
        return;
      }
    }
    try {
      await navigator.clipboard.writeText(inviteUrl);
      setLinkCopied(true);
      window.setTimeout(() => setLinkCopied(false), 2000);
    } catch {
      // ignore
    }
  };

  const difficultyMeta = currentCase ? DIFFICULTY_META[currentCase.difficulty] : null;

  const renderReadingReadyButton = (compact = false) => {
    if (!canMarkReadingReady) return null;
    if (isMeReady) {
      return (
        <button
          type="button"
          disabled
          className={`inline-flex items-center gap-1.5 rounded-md bg-forest-green/80 border border-[#7ad4a5]/60 text-parchment font-serif font-bold cursor-default shrink-0 ${
            compact ? 'px-3.5 py-1.5 text-sm' : 'px-4 py-2 text-sm sm:text-base'
          }`}
        >
          <Check className="w-4 h-4" />
          준비 완료! 대기 중 ({readyCount}/{totalNonBot})
        </button>
      );
    }
    return (
      <button
        type="button"
        onClick={handleSkipReading}
        disabled={skippingReading}
        className={`inline-flex items-center gap-1.5 rounded-md bg-antique-gold text-walnut font-serif font-bold hover:brightness-110 active:scale-[0.98] transition disabled:opacity-50 shrink-0 shadow ${
          compact ? 'px-3.5 py-1.5 text-sm' : 'px-4 py-2 text-sm sm:text-base'
        }`}
      >
        <FastForward className="w-4 h-4" />
        {skippingReading ? '전송 중...' : `바로 질문 시작 (${readyCount}/${totalNonBot})`}
      </button>
    );
  };

  const renderSpectatorTruthPanel = () => {
    if (!isSpectator) return null;
    return (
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
    );
  };

  const renderProblemDossier = () => {
    if (!currentCase) return null;
    return (
      <section
        className={`parchment-panel dossier-frame rounded-lg p-5 sm:p-6 transition-all duration-300 ${
          isReading ? 'ring-2 ring-antique-gold shadow-[0_0_32px_rgba(197,155,39,0.38)]' : ''
        }`}
      >
        {/* Top Row: Case metadata on left, host-only [정답 확인] on top-right */}
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div className="flex flex-wrap items-center gap-2">
            <ScrollText className="w-5 h-5 text-antique-gold shrink-0" />
            <span className="text-xs font-serif uppercase tracking-[0.18em] text-[#8a6a1c] font-bold">
              Case File #{roomState.currentRound}
            </span>
            {difficultyMeta && (
              <span
                className={`px-2.5 py-0.5 rounded-full text-xs font-bold border ${difficultyMeta.badgeClass}`}
              >
                {difficultyMeta.label} ({currentCase.basePoints}pt)
              </span>
            )}
          </div>

          {isHost ? (
            <div className="flex items-center gap-1.5 shrink-0">
              {!roomState.hostJudgeMode && (
                <button
                  type="button"
                  onClick={() => {
                    if (
                      window.confirm(
                        'AI 대신 방장이 진상을 확인하고 직접 질문/정답을 판정하시겠습니까?'
                      )
                    ) {
                      void onEnableHostJudge();
                    }
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded text-xs sm:text-sm font-semibold border border-antique-gold/55 bg-antique-gold/15 text-[#6e500a] hover:bg-antique-gold/25 transition shrink-0"
                  title="AI 한도 초과 시 방장이 직접 사회자로 판정합니다"
                >
                  <Gavel className="w-3.5 h-3.5" />
                  직접 판정
                </button>
              )}
              <button
                type="button"
                onClick={handleRevealTruthClick}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded text-xs sm:text-sm font-semibold border border-ink/25 bg-walnut/[0.06] text-ink/85 hover:bg-walnut/15 hover:text-ink transition shrink-0"
                title="현재 라운드를 종료하고 진상을 공개합니다"
              >
                <BookOpenCheck className="w-4 h-4 text-burgundy" />
                정답 확인
              </button>
            </div>
          ) : me?.status === 'ACTIVE' ? (
            <button
              type="button"
              onClick={handleGiveUpClick}
              disabled={isReading}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded text-xs sm:text-sm font-semibold border border-burgundy/35 bg-burgundy/[0.07] text-burgundy hover:bg-burgundy/15 transition shrink-0 disabled:opacity-45 disabled:cursor-not-allowed"
              title="이번 라운드를 포기합니다 (0점 처리)"
            >
              <Flag className="w-4 h-4" />
              포기
            </button>
          ) : null}
        </div>

        {/* Title & Problem Text */}
        <h1 className="font-serif text-2xl sm:text-3xl font-bold text-ink mb-3 leading-snug">
          {currentCase.title}
        </h1>
        <p className="font-serif text-lg md:text-xl text-ink/95 leading-relaxed md:leading-9 whitespace-pre-line">
          {currentCase.problemText}
        </p>

        {/* Revealed Shared Hint Card */}
        {revealedHints.length > 0 && (
          <div className="mt-4 rounded-md border border-antique-gold/65 bg-antique-gold/15 px-4 py-3 animate-fade-up">
            <div className="flex items-center gap-1.5 text-xs font-bold text-[#7a5a0d] mb-1">
              <Lightbulb className="w-4 h-4 text-antique-gold" />
              공개된 핵심 힌트
            </div>
            <ul className="space-y-1 text-sm sm:text-base text-ink/90 font-medium leading-snug">
              {revealedHints.map((hint, idx) => (
                <li key={idx}>{hint}</li>
              ))}
            </ul>
          </div>
        )}

        {/* Action Footer: [힌트] + [진상 선언] */}
        {!isSpectator && (
          <div className="mt-5 pt-4 border-t border-ink/15 flex flex-wrap items-center justify-between gap-3">
            <span className="text-xs sm:text-sm text-ink/65">
              진상을 깨달았다면 내 턴이 아니어도 언제든 선언할 수 있습니다.
            </span>
            <div className="ml-auto flex items-center gap-2">
              {!isExhausted && (
                hasRevealedHint ? (
                  <span className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-md border border-antique-gold/45 bg-antique-gold/15 text-[#7a5a0d] text-xs sm:text-sm font-semibold">
                    <Lightbulb className="w-4 h-4" />
                    힌트 공개됨
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={handleRevealHintClick}
                    disabled={!isHintUnlocked || isMeHintReady || revealingHint}
                    className={`inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-md border text-xs sm:text-sm font-bold transition ${
                      isHintUnlocked && !isMeHintReady
                        ? 'border-antique-gold bg-antique-gold/25 text-[#5c4308] hover:bg-antique-gold/35 active:scale-[0.98]'
                        : isMeHintReady
                        ? 'border-forest-green/45 bg-forest-green/15 text-forest-green cursor-default'
                        : 'border-ink/20 bg-walnut/[0.05] text-ink/45 cursor-not-allowed'
                    }`}
                    title={
                      isHintUnlocked
                        ? '활동 중인 탐정 전원이 동의하면 핵심 진상 요소 하나가 모두에게 공개됩니다'
                        : `공개 질문 6개(현재 ${publicQA.length}개) 또는 진상 오답 2회(현재 ${totalWrongDeductions}회) 후 열립니다`
                    }
                  >
                    <Lightbulb className="w-4 h-4" />
                    {!isHintUnlocked
                      ? `힌트 (${Math.max(0, 6 - publicQA.length)}질문 남음)`
                      : isMeHintReady
                      ? `동의 완료 (${hintReadyCount}/${activeHumanCount})`
                      : activeHumanCount <= 1
                      ? '힌트 공개'
                      : `힌트 동의 (${hintReadyCount}/${activeHumanCount})`}
                  </button>
                )
              )}
              <button
                type="button"
                onClick={() => {
                  onClearLastDeductionResult();
                  setDeductionOpen(true);
                }}
                disabled={isExhausted || isReading}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-md wax-seal text-parchment font-serif font-bold text-sm sm:text-base hover:brightness-110 active:scale-[0.98] transition disabled:opacity-45 disabled:cursor-not-allowed shadow"
              >
                <Scale className="w-4 h-4" />
                진상 선언
              </button>
            </div>
          </div>
        )}
      </section>
    );
  };

  const renderQuestionBar = () => (
    <section className="walnut-panel rounded-lg p-3.5 sm:p-4 shadow-lg">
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
          {renderReadingReadyButton(true)}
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
          <span>{roomState.hostJudgeMode ? '방장이 직접 판정하는 중...' : '사회자가 수첩을 뒤적이며 판정하는 중...'}</span>
        </div>
      ) : isMyTurn ? (
        /* Active Turn Question Input Bar */
        <form onSubmit={handleQuestionSubmit} className="space-y-2.5">
          <input
            type="text"
            value={questionText}
            onChange={(e) => {
              setQuestionText(e.target.value);
              if (questionError) setQuestionError(null);
            }}
            maxLength={180}
            placeholder={
              effectiveSecret
                ? '비밀 질문 입력 (나만 결과를 확인합니다)...'
                : '예/아니오로 답할 수 있는 질문을 입력하세요...'
            }
            className={`w-full rounded-md px-4 py-3 text-base text-ink placeholder:text-ink/45 focus:outline-none focus:ring-2 transition ${
              questionError
                ? 'bg-[#fff5f5] border-2 border-burgundy focus:ring-burgundy/40'
                : effectiveSecret
                ? 'bg-[#fdf4f2] border-2 border-burgundy/65 focus:ring-burgundy/40'
                : 'bg-parchment border border-antique-gold/50 focus:ring-antique-gold/60'
            }`}
          />

          {questionError && (
            <p className="text-xs sm:text-sm text-[#ffd1d7] font-medium leading-snug">
              {questionError}
            </p>
          )}

          <div className="space-y-2">
            <div className={`grid gap-2 ${canToggleSecret ? 'grid-cols-2' : 'grid-cols-1'}`}>
              {canToggleSecret && (
                <button
                  type="button"
                  onClick={() => setUseSecret((v) => !v)}
                  className={`inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-md text-xs sm:text-sm font-bold border transition whitespace-nowrap ${
                    effectiveSecret
                      ? 'bg-burgundy border-[#f3a6b0] text-parchment shadow-[0_0_12px_rgba(122,31,43,0.5)]'
                      : 'bg-black/30 border-antique-gold/45 text-[#f4d478] hover:bg-antique-gold/15'
                  }`}
                >
                  <Lock className="w-3.5 h-3.5 shrink-0" />
                  비밀 질문 (코인 1)
                </button>
              )}

              <button
                type="button"
                onClick={handlePassTurnClick}
                disabled={passingTurn || submittingQuestion}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-md text-xs sm:text-sm font-medium border border-parchment/30 bg-white/5 text-parchment/90 hover:bg-white/15 hover:text-parchment transition disabled:opacity-45 whitespace-nowrap"
                title="질문 없이 다음 탐정에게 턴을 넘깁니다"
              >
                <SkipForward className="w-3.5 h-3.5 text-antique-gold shrink-0" />
                {passingTurn ? '넘기는 중' : '턴 넘기기'}
              </button>
            </div>

            <button
              type="submit"
              disabled={!questionText.trim() || submittingQuestion || passingTurn}
              className="w-full inline-flex items-center justify-center gap-2 px-6 py-3 rounded-md bg-antique-gold text-walnut font-serif font-bold text-base hover:brightness-110 active:scale-[0.98] transition disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap shadow"
            >
              <Send className="w-4 h-4" />
              {submittingQuestion ? '전송 중' : effectiveSecret ? '비밀 질문 제출' : '질문 제출'}
            </button>
          </div>
        </form>
      ) : (
        /* Off-turn Wait Bar */
        <div className="flex flex-col gap-1 py-1 text-sm sm:text-base text-parchment/85">
          <span>
            현재{' '}
            <strong className="text-[#f4d478]">
              {currentTurnPlayer?.nickname ?? '다른 탐정'}
            </strong>
            의 질문 턴입니다. 수첩의 단서를 분석해 보세요.
          </span>
          <span className="text-xs sm:text-sm text-parchment/65">
            ※ 진상을 깨달았다면 위의 [진상 선언] 버튼으로 언제든 도전할 수 있습니다.
          </span>
        </div>
      )}
    </section>
  );

  const renderHostJudgePanel = () => {
    if (!isHost || !roomState.hostJudgeMode) return null;
    const pending = roomState.pendingJudge;

    if (!pending) {
      return (
        <div className="rounded-lg border border-antique-gold/50 bg-walnut/90 px-4 py-2.5 flex items-center gap-2 text-xs sm:text-sm text-parchment shadow-md">
          <Gavel className="w-4 h-4 text-antique-gold shrink-0" />
          <span>직접 사회자 모드 활성 중. 탐정의 질문 또는 진상 선언을 기다리고 있습니다.</span>
        </div>
      );
    }

    const submitManualQuestion = async (verdict: Verdict) => {
      if (manualSubmitting) return;
      setManualSubmitting(true);
      const res = await onJudgeQuestionManual(verdict, manualKeyClue, manualComment);
      setManualSubmitting(false);
      if (res.ok) {
        setManualComment('');
        setManualKeyClue(false);
      }
    };

    const submitManualDeduction = async (isCorrect: boolean) => {
      if (manualSubmitting) return;
      setManualSubmitting(true);
      const res = await onJudgeDeductionManual(isCorrect, manualComment);
      setManualSubmitting(false);
      if (res.ok) {
        setManualComment('');
      }
    };

    return (
      <section className="rounded-lg border-2 border-antique-gold bg-[#2B2118] p-4 sm:p-5 text-parchment shadow-xl space-y-3 animate-fade-up">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Gavel className="w-5 h-5 text-antique-gold shrink-0" />
            <span className="font-serif font-bold text-base sm:text-lg text-[#f5d57a]">
              {pending.type === 'question' ? '질문 직접 판정' : '진상 선언 직접 판정'}
            </span>
          </div>
          <span className="text-xs px-2 py-0.5 rounded-full bg-white/10 text-parchment/90">
            {pending.playerNickname}
            {pending.isSecret ? ' (비밀 질문)' : ''}
          </span>
        </div>

        <div className="rounded-md bg-black/35 border border-antique-gold/30 p-3.5 text-sm sm:text-base text-parchment leading-relaxed">
          {pending.text}
        </div>

        <input
          type="text"
          value={manualComment}
          onChange={(e) => setManualComment(e.target.value)}
          placeholder="선택 사항: 짧은 코멘트 입력"
          maxLength={180}
          className="w-full rounded px-3 py-2 text-sm bg-parchment/95 text-ink placeholder:text-ink/45 border border-antique-gold/40 focus:outline-none focus:ring-2 focus:ring-antique-gold"
        />

        {pending.type === 'question' ? (
          <div className="space-y-2.5">
            <label className="inline-flex items-center gap-2 text-xs sm:text-sm text-parchment/90 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={manualKeyClue}
                onChange={(e) => setManualKeyClue(e.target.checked)}
                className="accent-antique-gold w-4 h-4"
              />
              핵심 단서로 표시 (반짝임 연출)
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <button
                type="button"
                disabled={manualSubmitting}
                onClick={() => void submitManualQuestion('YES')}
                className="py-2 rounded font-bold text-sm bg-forest-green text-parchment hover:brightness-110 transition disabled:opacity-50"
              >
                YES (예)
              </button>
              <button
                type="button"
                disabled={manualSubmitting}
                onClick={() => void submitManualQuestion('NO')}
                className="py-2 rounded font-bold text-sm bg-burgundy text-parchment hover:brightness-110 transition disabled:opacity-50"
              >
                NO (아니오)
              </button>
              <button
                type="button"
                disabled={manualSubmitting}
                onClick={() => void submitManualQuestion('IRRELEVANT')}
                className="py-2 rounded font-bold text-sm bg-slate-600 text-parchment hover:brightness-110 transition disabled:opacity-50"
              >
                무관
              </button>
              <button
                type="button"
                disabled={manualSubmitting}
                onClick={() => void submitManualQuestion('INVALID')}
                className="py-2 rounded font-bold text-sm bg-white/15 border border-parchment/30 text-parchment hover:bg-white/25 transition disabled:opacity-50"
              >
                무효 (재질문)
              </button>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={manualSubmitting}
              onClick={() => void submitManualDeduction(true)}
              className="py-2.5 rounded font-bold text-sm bg-forest-green text-parchment hover:brightness-110 transition disabled:opacity-50"
            >
              정답 인정
            </button>
            <button
              type="button"
              disabled={manualSubmitting}
              onClick={() => void submitManualDeduction(false)}
              className="py-2.5 rounded font-bold text-sm bg-burgundy text-parchment hover:brightness-110 transition disabled:opacity-50"
            >
              오답 처리
            </button>
          </div>
        )}
      </section>
    );
  };

  return (
    <div className="min-h-screen flex flex-col pb-8 safe-pb">
      {/* Ultra-Clean Sticky Header Bar */}
      <header className="sticky top-0 z-30 walnut-panel border-x-0 border-t-0 px-3 sm:px-5 pb-3 safe-pt">
        <div className="max-w-7xl mx-auto flex flex-col gap-2.5">
          {/* Row 1: Home + Round on left, Mobile Detective Roster button on right */}
          <div className="flex items-center justify-between gap-2">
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
              <span className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-[#e3c46a]/60 bg-gradient-to-b from-[#d8b347] to-[#a9811d] text-ink shadow-inner text-xs sm:text-sm leading-none shrink-0">
                <span className="font-semibold text-ink/80">라운드</span>
                <span className="font-serif font-bold tabular-nums">
                  {roomState.currentRound}
                  <span className="mx-0.5 font-normal text-ink/55">/</span>
                  {roomState.totalRounds}
                </span>
              </span>
              {isReading && (
                <span className="text-xs sm:text-sm text-[#f5d57a] font-bold flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-antique-gold animate-pulse" />
                  사건 숙지 중 ({readingRemainingSec}초)
                </span>
              )}
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setMobilePlayersOpen(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-antique-gold/45 bg-black/30 text-parchment text-xs sm:text-sm font-medium hover:bg-white/10 transition shrink-0"
                title="설정 및 참여 탐정단"
                aria-label="설정 및 참여 탐정단"
              >
                <Settings className="w-4 h-4 text-antique-gold" />
                <span>설정</span>
                <span className="lg:hidden text-[11px] text-parchment/70 tabular-nums">
                  ({roomState.players.length})
                </span>
              </button>
            </div>
          </div>

          {/* Row 2: Player Stat Pills cleanly on their own breathable row */}
          {me && (
            <div className="flex flex-wrap items-center gap-2 text-xs sm:text-sm text-parchment">
              <span
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded bg-black/35 border border-antique-gold/25"
                title="나의 누적 추리 포인트"
              >
                <Sparkles className="w-3.5 h-3.5 text-antique-gold shrink-0" />
                <span className="text-parchment/70">점수</span>
                <strong className="tabular-nums">{me.score}pt</strong>
              </span>
              <span
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded bg-black/35 border border-antique-gold/25"
                title="비밀 질문에 사용할 수 있는 힌트 코인"
              >
                <Coins className="w-3.5 h-3.5 text-antique-gold shrink-0" />
                <span className="text-parchment/70">코인</span>
                <strong className="tabular-nums">{me.hintCoins}개</strong>
              </span>
              <span
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded bg-black/35 border border-antique-gold/25"
                title={`남은 진상 선언 도전 횟수 (최대 ${roomState.settings.maxDeductionsPerRound}회)`}
              >
                <Target className="w-3.5 h-3.5 text-[#e57382] shrink-0" />
                <span className="text-parchment/70">도전</span>
                <strong className="tabular-nums">{me.deductionsLeft}회</strong>
              </span>
            </div>
          )}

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
                  <span>{roomState.hostJudgeMode ? '방장 판정 중...' : '사회자 판정 중...'}</span>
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
                  tickEnabled={isMyTurn && !roomState.isJudging}
                />
              </div>
            </div>
          )}
        </div>
      </header>

      {/* Prominent Floating QA Answer Verdict Alert Toast */}
      {qaAlert && (
        <div
          role="status"
          aria-live="polite"
          className="fixed top-[116px] sm:top-[124px] inset-x-3 sm:left-1/2 sm:-translate-x-1/2 sm:w-full sm:max-w-xl z-40 animate-fade-up"
        >
          <div
            className={`parchment-panel rounded-lg p-4 shadow-2xl border-2 ${
              qaAlert.isSecret
                ? 'border-burgundy/75 bg-[#fdf5f3]'
                : qaAlert.entry.isKeyClue
                ? 'border-antique-gold bg-[#fff9e6]'
                : 'border-antique-gold/80'
            }`}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5 mb-1">
                  {qaAlert.isSecret ? (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-burgundy text-parchment text-xs font-bold">
                      <Lock className="w-3 h-3" />
                      나의 비밀 질문
                    </span>
                  ) : (
                    <span className="text-xs sm:text-sm font-bold text-burgundy">
                      {qaAlert.entry.playerNickname} 탐정의 질문
                    </span>
                  )}
                  {qaAlert.entry.isKeyClue && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-antique-gold text-walnut text-xs font-bold">
                      <Star className="w-3 h-3 fill-walnut" />
                      핵심 단서
                    </span>
                  )}
                </div>
                <p className="text-sm sm:text-base font-bold text-ink leading-snug break-words">
                  Q. {qaAlert.entry.question}
                </p>
                {qaAlert.entry.comment && (
                  <p className="mt-1.5 text-xs sm:text-sm font-serif text-ink/85 leading-relaxed">
                    “{qaAlert.entry.comment}”
                  </p>
                )}
              </div>

              <div className="flex flex-col items-end gap-2 shrink-0">
                <button
                  type="button"
                  onClick={dismissQaAlert}
                  className="p-1 rounded hover:bg-walnut/10 text-ink/60 hover:text-ink transition"
                  aria-label="판정 알림 닫기"
                >
                  <X className="w-4 h-4" />
                </button>
                <StampBadge verdict={qaAlert.entry.verdict} size="md" animate />
              </div>
            </div>

            <div className="mt-3 pt-2.5 border-t border-ink/15 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  selectMobileTab(qaAlert.isSecret ? 'secret' : 'public');
                  dismissQaAlert();
                }}
                className="lg:hidden inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-walnut text-parchment text-xs font-bold hover:brightness-110 transition"
              >
                <BookOpen className="w-3.5 h-3.5 text-antique-gold" />
                수첩에서 보기
              </button>
              <button
                type="button"
                onClick={dismissQaAlert}
                className="px-3 py-1.5 rounded border border-ink/20 text-xs font-medium text-ink/75 hover:bg-walnut/10 transition"
              >
                확인
              </button>
            </div>
          </div>
        </div>
      )}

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
                    모든 탐정이 준비를 누르거나 시간이 지나면 즉시 첫 턴이 시작됩니다.
                  </p>
                </div>
              </div>

              {renderReadingReadyButton(false)}
            </div>

            <div className="h-2.5 w-full rounded-full bg-black/45 border border-antique-gold/35 overflow-hidden">
              <div
                className="h-full rounded-full bg-gradient-to-r from-[#b58716] via-antique-gold to-[#f5d57a] transition-[width] duration-150 ease-linear"
                style={{ width: `${readingRatio}%` }}
              />
            </div>
          </section>
        )}

        {/* MOBILE (< lg) 3-Tab Ergonomic Layout */}
        <div className="lg:hidden space-y-4">
          {/* 3-Tab Switcher */}
          <nav
            aria-label="추리 화면 탭"
            className="grid grid-cols-3 gap-1.5 p-1.5 rounded-lg walnut-panel"
          >
            <button
              type="button"
              onClick={() => selectMobileTab('case')}
              className={`relative flex items-center justify-center gap-1.5 py-2.5 px-2 rounded-md text-xs sm:text-sm font-serif font-bold transition ${
                mobileTab === 'case'
                  ? 'bg-parchment text-ink shadow'
                  : 'text-parchment/80 hover:text-parchment hover:bg-white/10'
              }`}
            >
              <ScrollText className="w-4 h-4 text-antique-gold shrink-0" />
              <span>사건과 질문</span>
            </button>

            <button
              type="button"
              onClick={() => selectMobileTab('public')}
              className={`relative flex items-center justify-center gap-1.5 py-2.5 px-2 rounded-md text-xs sm:text-sm font-serif font-bold transition ${
                mobileTab === 'public'
                  ? 'bg-parchment text-ink shadow'
                  : 'text-parchment/80 hover:text-parchment hover:bg-white/10'
              }`}
            >
              <BookOpen className="w-4 h-4 text-antique-gold shrink-0" />
              <span>공용 수첩</span>
              <span
                className={`text-[11px] font-sans font-bold px-1.5 py-0.5 rounded-full tabular-nums ${
                  mobileTab === 'public'
                    ? 'bg-walnut/15 text-ink'
                    : 'bg-antique-gold/25 text-[#f4d478]'
                }`}
              >
                {publicQA.length}
              </span>
              {unreadPublic && (
                <span
                  className="absolute top-1.5 right-1.5 w-2.5 h-2.5 rounded-full bg-burgundy ring-2 ring-parchment animate-pulse"
                  aria-label="새 공용 단서"
                />
              )}
            </button>

            <button
              type="button"
              onClick={() => selectMobileTab('secret')}
              className={`relative flex items-center justify-center gap-1.5 py-2.5 px-2 rounded-md text-xs sm:text-sm font-serif font-bold transition ${
                mobileTab === 'secret'
                  ? 'bg-parchment text-ink shadow'
                  : 'text-parchment/80 hover:text-parchment hover:bg-white/10'
              }`}
            >
              <Lock className="w-4 h-4 text-[#e57382] shrink-0" />
              <span>개인 수첩</span>
              {secretEntries.length > 0 && (
                <span
                  className={`text-[11px] font-sans font-bold px-1.5 py-0.5 rounded-full tabular-nums ${
                    mobileTab === 'secret'
                      ? 'bg-burgundy/15 text-burgundy'
                      : 'bg-burgundy/60 text-parchment'
                  }`}
                >
                  {secretEntries.length}
                </span>
              )}
              {unreadSecret && (
                <span
                  className="absolute top-1.5 right-1.5 w-2.5 h-2.5 rounded-full bg-burgundy ring-2 ring-parchment animate-pulse"
                  aria-label="새 비밀 단서"
                />
              )}
            </button>
          </nav>

          {/* Mobile Tab Content */}
          {mobileTab === 'case' && (
            <div className="space-y-4 animate-fade-up">
              {renderHostJudgePanel()}
              {renderSpectatorTruthPanel()}
              {renderProblemDossier()}
              {renderQuestionBar()}
            </div>
          )}

          {mobileTab === 'public' && (
            <div className="animate-fade-up">
              <NotebookTabs
                roomCode={roomState.roomCode}
                currentRound={roomState.currentRound}
                publicQA={publicQA}
                secretNotices={secretNotices}
                secretEntries={secretEntries}
                myPlayerId={myPlayerId}
                forcedTab="public"
              />
            </div>
          )}

          {mobileTab === 'secret' && (
            <div className="animate-fade-up">
              <NotebookTabs
                roomCode={roomState.roomCode}
                currentRound={roomState.currentRound}
                publicQA={publicQA}
                secretNotices={secretNotices}
                secretEntries={secretEntries}
                myPlayerId={myPlayerId}
                forcedTab="secret"
              />
            </div>
          )}
        </div>

        {/* DESKTOP (>= lg) Side-by-Side Workspace */}
        <div className="hidden lg:block space-y-4">
          {renderHostJudgePanel()}
          {renderSpectatorTruthPanel()}

          <div className="grid grid-cols-12 gap-5 items-start">
            {/* Left Column: Problem Dossier + Question Bar + Detective Roster */}
            <div className="col-span-5 space-y-4">
              {renderProblemDossier()}
              {renderQuestionBar()}
              <PlayerSidebar
                players={roomState.players}
                currentTurnPlayerId={roomState.currentTurnPlayerId}
                myPlayerId={myPlayerId}
                maxDeductions={roomState.settings.maxDeductionsPerRound}
              />
            </div>

            {/* Right Column: Public & Secret Notebooks right alongside */}
            <div className="col-span-7 sticky top-[128px]">
              <NotebookTabs
                roomCode={roomState.roomCode}
                currentRound={roomState.currentRound}
                publicQA={publicQA}
                secretNotices={secretNotices}
                secretEntries={secretEntries}
                myPlayerId={myPlayerId}
              />
            </div>
          </div>
        </div>
      </main>

      {/* Unified Right Slide-Over Settings & Detective Roster Drawer */}
      {mobilePlayersOpen && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-black/65 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="설정 및 참여 탐정단"
          onClick={() => setMobilePlayersOpen(false)}
        >
          <div
            className="w-[88%] max-w-sm h-full walnut-panel border-y-0 border-r-0 p-4 flex flex-col gap-4 overflow-y-auto antique-scroll animate-fade-up"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <span className="font-serif font-bold text-lg text-parchment flex items-center gap-2">
                <Settings className="w-5 h-5 text-antique-gold" />
                사무소 설정
              </span>
              <button
                type="button"
                onClick={() => setMobilePlayersOpen(false)}
                className="p-1.5 rounded hover:bg-white/10 text-parchment/80 hover:text-parchment transition"
                aria-label="설정 닫기"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Sound Settings */}
            <div className="rounded-md bg-black/30 border border-antique-gold/25 p-3 space-y-2">
              <p className="text-xs font-serif font-bold text-antique-gold">소리 설정</p>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => toggleBgmMuted()}
                  className={`inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded border text-xs font-semibold transition ${
                    bgmMuted
                      ? 'border-parchment/20 bg-white/5 text-parchment/55'
                      : 'border-antique-gold/60 bg-antique-gold/20 text-parchment'
                  }`}
                >
                  <Music className="w-4 h-4 shrink-0" />
                  BGM {bgmMuted ? '꺼짐' : '켜짐'}
                </button>
                <button
                  type="button"
                  onClick={() => toggleSoundMuted()}
                  className={`inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded border text-xs font-semibold transition ${
                    soundMuted
                      ? 'border-parchment/20 bg-white/5 text-parchment/55'
                      : 'border-antique-gold/60 bg-antique-gold/20 text-parchment'
                  }`}
                >
                  {soundMuted ? (
                    <VolumeX className="w-4 h-4 shrink-0" />
                  ) : (
                    <Volume2 className="w-4 h-4 shrink-0" />
                  )}
                  효과음 {soundMuted ? '꺼짐' : '켜짐'}
                </button>
              </div>
            </div>

            {/* Invite Share */}
            <div className="rounded-md bg-black/30 border border-antique-gold/25 p-3 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-serif font-bold text-antique-gold">초대 코드</span>
                <span className="font-serif font-bold tracking-[0.2em] text-parchment">
                  {roomState.roomCode}
                </span>
              </div>
              <button
                type="button"
                onClick={() => void handleShareInvite()}
                className={`w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded text-xs font-bold transition ${
                  linkCopied
                    ? 'bg-forest-green text-parchment'
                    : 'bg-antique-gold text-walnut hover:brightness-110'
                }`}
              >
                {linkCopied ? <Check className="w-4 h-4" /> : <Share2 className="w-4 h-4" />}
                {linkCopied ? '초대 링크 복사됨' : canNativeShare ? '친구에게 공유하기' : '초대 링크 복사'}
              </button>
            </div>

            {/* Detective Roster */}
            <div className="space-y-2">
              <p className="text-xs font-serif font-bold text-antique-gold flex items-center gap-1.5">
                <Users className="w-4 h-4" />
                참여 탐정단 ({roomState.players.length}명)
              </p>
              <PlayerSidebar
                players={roomState.players}
                currentTurnPlayerId={roomState.currentTurnPlayerId}
                myPlayerId={myPlayerId}
                maxDeductions={roomState.settings.maxDeductionsPerRound}
              />
            </div>
          </div>
        </div>
      )}

      {/* Deduction Modal */}
      <DeductionModal
        isOpen={deductionOpen}
        onClose={() => setDeductionOpen(false)}
        roomCode={roomState.roomCode}
        currentRound={roomState.currentRound}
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
