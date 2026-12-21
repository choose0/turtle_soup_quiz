import crypto from 'node:crypto';
import type {
  CaseItem,
  CoinPolicy,
  DeductionResult,
  Difficulty,
  GameFinishedPayload,
  GamePhase,
  GameRankingEntry,
  LieDisclosureEntry,
  PendingJudgeRequest,
  PlayerState,
  QAEntry,
  RoomSettings,
  RoomState,
  RoundEndPayload,
  RoundPlayerSummary,
  SecretNotice,
  SpectatorReactionId,
  SpectatorReactionPayload,
  Verdict,
} from '../../../shared/types.js';
import {
  DEFAULT_ROOM_SETTINGS,
  MAX_PLAYERS,
  MIN_PLAYERS_MULTIPLAYER,
  READING_TIME_SECONDS,
  ROOM_SETTING_OPTIONS,
  SPECTATOR_REACTIONS,
} from '../sharedConstants.js';
import { PRESET_THEMES, type AIProvider } from '../ai/AIProvider.js';
import { MockProvider } from '../ai/MockProvider.js';
import { validateYesNoQuestion } from '../ai/questionValidator.js';
import {
  toPublicCaseView,
  type CaseRepository,
} from '../cases/CaseRepository.js';
import { calculateRoundPlayerSummary } from './Scoring.js';

const ROOM_CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const ROOM_CODE_LENGTH = 6;
const MIN_NICKNAME_LENGTH = 1;
const MAX_NICKNAME_LENGTH = 16;
const MIN_QUESTION_LENGTH = 2;
const MAX_QUESTION_LENGTH = 200;
const MIN_DEDUCTION_LENGTH = 2;
const MAX_DEDUCTION_LENGTH = 500;
const BOT_TURN_DELAY_MS = 3000;
const DISCONNECT_GRACE_MS = 45_000;

const BOT_QUESTIONS: readonly string[] = [
  '이 사건은 살인과 관련이 있나요?',
  '밤에 일어난 사건인가요?',
  '주인공은 혼자 있었나요?',
  '특정한 물건이 핵심 단서인가요?',
  '착각이나 오해가 있었나요?',
  '주인공의 직업이나 신분이 중요한가요?',
  '시간의 흐름이 사건의 핵심인가요?',
];

const FLIPPED_YES_COMMENTS: readonly string[] = [
  '그렇다네. 꽤 흥미로운 지점을 짚어냈군.',
  '맞네. 그 추측은 사건의 정황과 맞아떨어지는군.',
  '그렇소. 수첩 한켠에 적어 둘 만한 단서일세.',
  '고개를 끄덕일 만한 질문이군. 예라고 답하겠네.',
  '정확히 보았네. 그 방향이 맞는 듯하군.',
  '그렇지. 날카로운 눈썰미가 돋보이는 질문이야.',
  '맞아. 안개 속에서 실마리 하나를 건져 올렸군.',
  '예, 그렇습니다. 제법 근접한 추리일세.',
  '그렇다네. 사건의 흐름을 꽤 잘 읽고 있군.',
  '긍정하겠네. 그 부분을 염두에 두고 더 파고들어 보게.',
];

const FLIPPED_NO_COMMENTS: readonly string[] = [
  '아니오. 그 방향으로는 진실에 닿기 어렵겠군.',
  '유감스럽게도 그렇지 않네. 다른 각도에서 살펴보게.',
  '빗나갔어. 사건 기록을 다시 천천히 곱씹어 보게나.',
  '아니라네. 그 가설은 실제 정황과는 거리가 있군.',
  '그렇지 않소. 섣부른 단정은 금물일세.',
  '아쉽지만 아니네. 시선을 조금만 돌려 보게.',
  '그건 사실이 아니야. 다른 단서에 주목해 보는 게 좋겠군.',
  '아니오. 그 추측은 이번 사건의 본질에서 벗어나 있네.',
  '부정하겠네. 표면적인 인상 너머를 들여다보게나.',
  '그렇지 않아. 전혀 다른 곳에 열쇠가 숨어 있을지 모르네.',
];

interface InternalPlayer extends PlayerState {
  socketId: string;
  reconnectToken: string;
  secretEntries: QAEntry[];
  revealedHints: string[];
  disconnectTimer: NodeJS.Timeout | null;
  roundsSolved: number;
  firstPlaceCount: number;
}

interface InternalRoom {
  roomCode: string;
  phase: GamePhase;
  isDevMode: boolean;
  settings: RoomSettings;
  players: InternalPlayer[];
  currentRound: number;
  selectedCases: CaseItem[];
  usedCaseIds: Set<string>;
  usedThemes: Set<string>;
  usedTitles: Set<string>;
  isStartingRound: boolean;
  currentCase: CaseItem | null;
  turnOrder: string[];
  currentTurnPlayerId: string | null;
  readingEndsAt: number | null;
  readingReadyPlayerIds: string[];
  readingTimer: NodeJS.Timeout | null;
  turnEndsAt: number | null;
  remainingTurnMs: number | null;
  turnTimer: NodeJS.Timeout | null;
  botTurnTimer: NodeJS.Timeout | null;
  botQuestionIndex: number;
  turnToken: number;
  roundNonce: number;
  isJudging: boolean;
  hostJudgeMode: boolean;
  pendingJudge: PendingJudgeRequest | null;
  publicQA: QAEntry[];
  secretNotices: SecretNotice[];
  solvedOrder: string[];
  revealedHints: string[];
  hintReadyPlayerIds: string[];
  lies: LieDisclosureEntry[];
}

export interface RoomManagerEvents {
  onStateChange: (roomCode: string, state: RoomState) => void;
  onPublicQA?: (roomCode: string, entry: QAEntry) => void;
  onTruthReveal?: (socketId: string, payload: TruthRevealPayload) => void;
  onRoundEnded: (roomCode: string, payload: RoundEndPayload) => void;
  onGameFinished: (roomCode: string, payload: GameFinishedPayload) => void;
}

export interface AskQuestionOutcome {
  roomCode: string;
  isSecret: boolean;
  entry?: QAEntry;
  secretNotice?: SecretNotice;
  pending?: boolean;
}

export interface TruthRevealPayload {
  caseId: string;
  title: string;
  truthText: string;
  requiredTruthPoints: string[];
}

export interface SubmitDeductionOutcome {
  roomCode: string;
  result?: DeductionResult;
  truthReveal?: TruthRevealPayload;
  roundEnded?: RoundEndPayload;
  pending?: boolean;
}

export interface ManualQuestionJudgeOutcome {
  roomCode: string;
  askerSocketId: string;
  isSecret: boolean;
  entry?: QAEntry;
  secretNotice?: SecretNotice;
  rejectedReason?: string;
}

export interface ManualDeductionJudgeOutcome {
  roomCode: string;
  submitterSocketId: string;
  result: DeductionResult;
  truthReveal?: TruthRevealPayload;
  roundEnded?: RoundEndPayload;
}

export type ActionResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: string };

function shuffleArray<T>(items: T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function sanitizeNickname(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const cleaned = raw.replace(/\s+/g, ' ').trim();
  if (
    cleaned.length < MIN_NICKNAME_LENGTH ||
    cleaned.length > MAX_NICKNAME_LENGTH
  ) {
    return null;
  }
  return cleaned;
}

function normalizeRoomCode(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.trim().toUpperCase();
}

function isOneOf<T>(value: unknown, allowed: readonly T[]): value is T {
  return allowed.includes(value as T);
}

function getCoinsForRound(
  policy: CoinPolicy,
  isFirstRound: boolean
): number | null {
  switch (policy) {
    case 'PER_ROUND_1':
      return 1;
    case 'PER_ROUND_2':
      return 2;
    case 'PER_GAME_2':
      return isFirstRound ? 2 : null;
  }
}

function toPlayerState(player: InternalPlayer): PlayerState {
  return {
    id: player.id,
    nickname: player.nickname,
    isHost: player.isHost,
    ...(player.isBot ? { isBot: true } : {}),
    isConnected: player.isConnected,
    score: player.score,
    roundScore: player.roundScore,
    hintCoins: player.hintCoins,
    deductionsLeft: player.deductionsLeft,
    wrongDeductionsThisRound: player.wrongDeductionsThisRound,
    status: player.status,
    solveRank: player.solveRank,
    solvedAt: player.solvedAt,
  };
}

export class RoomManager {
  private readonly rooms = new Map<string, InternalRoom>();
  private readonly socketToRoom = new Map<
    string,
    { roomCode: string; playerId: string }
  >();
  /** Dedicated mock AI used exclusively for Dev Mode bot turns (zero Gemini tokens). */
  private readonly mockBotAI = new MockProvider();

  constructor(
    private readonly caseRepository: CaseRepository,
    private readonly aiProvider: AIProvider,
    private readonly enableDevMode: boolean,
    private readonly events: RoomManagerEvents
  ) {}

  private generateRoomCode(): string {
    for (let attempt = 0; attempt < 50; attempt += 1) {
      let code = '';
      for (let i = 0; i < ROOM_CODE_LENGTH; i += 1) {
        const idx = crypto.randomInt(0, ROOM_CODE_CHARS.length);
        code += ROOM_CODE_CHARS[idx];
      }
      if (!this.rooms.has(code)) {
        return code;
      }
    }
    throw new Error('Failed to generate unique room code');
  }

  private getContext(
    socketId: string
  ): { room: InternalRoom; player: InternalPlayer } | null {
    const link = this.socketToRoom.get(socketId);
    if (!link) return null;
    const room = this.rooms.get(link.roomCode);
    if (!room) {
      this.socketToRoom.delete(socketId);
      return null;
    }
    const player = room.players.find((p) => p.id === link.playerId);
    if (!player) {
      this.socketToRoom.delete(socketId);
      return null;
    }
    return { room, player };
  }

  /**
   * Produces a strictly sanitized RoomState safe to broadcast to all clients.
   * NEVER includes truthText, requiredTruthPoints, or faqGuidelines.
   */
  public getPublicRoomState(roomCode: string): RoomState | null {
    const room = this.rooms.get(roomCode);
    if (!room) return null;
    return this.buildPublicRoomState(room);
  }

  private buildPublicRoomState(room: InternalRoom): RoomState {
    return {
      roomCode: room.roomCode,
      phase: room.phase,
      isDevMode: room.isDevMode,
      settings: { ...room.settings },
      players: room.players.map(toPlayerState),
      currentRound: room.currentRound,
      totalRounds: room.settings.totalRounds,
      currentCase: room.currentCase
        ? toPublicCaseView(room.currentCase)
        : null,
      turnOrder: [...room.turnOrder],
      currentTurnPlayerId: room.currentTurnPlayerId,
      readingEndsAt: room.readingEndsAt,
      readingReadyPlayerIds: [...room.readingReadyPlayerIds],
      turnEndsAt: room.turnEndsAt,
      isJudging: room.isJudging,
      hostJudgeMode: room.hostJudgeMode,
      pendingJudge: room.pendingJudge ? { ...room.pendingJudge } : null,
      publicQA: room.publicQA.map((entry) => ({ ...entry })),
      secretNotices: room.secretNotices.map((notice) => ({ ...notice })),
      solvedOrder: [...room.solvedOrder],
      revealedHints: [...room.revealedHints],
      hintReadyPlayerIds: [...room.hintReadyPlayerIds],
      totalTruthPoints: room.currentCase
        ? room.currentCase.requiredTruthPoints.length
        : 0,
    };
  }

  private emitState(room: InternalRoom): void {
    this.events.onStateChange(room.roomCode, this.buildPublicRoomState(room));
  }

  private clearBotTurnTimer(room: InternalRoom): void {
    if (room.botTurnTimer) {
      clearTimeout(room.botTurnTimer);
      room.botTurnTimer = null;
    }
  }

  private clearTurnTimer(room: InternalRoom): void {
    this.clearBotTurnTimer(room);
    if (room.turnTimer) {
      clearTimeout(room.turnTimer);
      room.turnTimer = null;
    }
    room.turnToken += 1;
  }

  private clearReadingTimer(room: InternalRoom): void {
    if (room.readingTimer) {
      clearTimeout(room.readingTimer);
      room.readingTimer = null;
    }
    room.readingEndsAt = null;
    room.readingReadyPlayerIds = [];
  }

  private checkHintConsensus(room: InternalRoom): void {
    if (
      room.phase !== 'IN_GAME' ||
      !room.currentCase ||
      room.revealedHints.length >= 1
    ) {
      return;
    }
    const activeHumans = room.players.filter(
      (p) => p.isConnected && !p.isBot && p.status === 'ACTIVE'
    );
    if (activeHumans.length === 0) return;

    const allAgreed = activeHumans.every((p) =>
      room.hintReadyPlayerIds.includes(p.id)
    );
    if (!allAgreed) return;

    const nextHint = room.currentCase.requiredTruthPoints[0];
    if (!nextHint) return;
    room.revealedHints.push(nextHint);
    room.hintReadyPlayerIds = [];
  }

  private areAllHumansReadingReady(room: InternalRoom): boolean {
    const connectedHumans = room.players.filter(
      (p) => p.isConnected && !p.isBot
    );
    if (connectedHumans.length === 0) return false;
    return connectedHumans.every((p) =>
      room.readingReadyPlayerIds.includes(p.id)
    );
  }

  private startReadingPeriod(room: InternalRoom): void {
    this.clearTurnTimer(room);
    this.clearReadingTimer(room);
    room.turnEndsAt = null;
    room.remainingTurnMs = null;

    if (room.phase !== 'IN_GAME' || !room.currentTurnPlayerId) {
      return;
    }

    const durationMs = READING_TIME_SECONDS * 1000;
    const expectedRoundNonce = room.roundNonce;
    room.readingEndsAt = Date.now() + durationMs;

    room.readingTimer = setTimeout(() => {
      if (
        room.phase !== 'IN_GAME' ||
        room.roundNonce !== expectedRoundNonce ||
        room.readingEndsAt === null
      ) {
        return;
      }
      room.readingTimer = null;
      room.readingEndsAt = null;
      room.readingReadyPlayerIds = [];
      this.startTurnTimer(room);
      this.emitState(room);
    }, durationMs);
  }

  private startTurnTimer(
    room: InternalRoom,
    durationMs: number = room.settings.turnSeconds * 1000
  ): void {
    this.clearTurnTimer(room);
    if (room.phase !== 'IN_GAME' || !room.currentTurnPlayerId) {
      room.turnEndsAt = null;
      room.remainingTurnMs = null;
      return;
    }

    const safeDuration = Math.max(1000, durationMs);
    const expectedTurnPlayerId = room.currentTurnPlayerId;
    const expectedRoundNonce = room.roundNonce;
    const token = room.turnToken;

    room.remainingTurnMs = null;
    room.turnEndsAt = Date.now() + safeDuration;

    room.turnTimer = setTimeout(() => {
      if (
        room.turnToken !== token ||
        room.roundNonce !== expectedRoundNonce ||
        room.phase !== 'IN_GAME' ||
        room.isJudging ||
        room.currentTurnPlayerId !== expectedTurnPlayerId
      ) {
        return;
      }
      room.turnTimer = null;
      this.advanceTurn(room);
      this.emitState(room);
    }, safeDuration);

    this.scheduleBotTurnIfNeeded(room, token);
  }

  private scheduleBotTurnIfNeeded(
    room: InternalRoom,
    expectedTurnToken: number
  ): void {
    if (
      room.phase !== 'IN_GAME' ||
      room.readingEndsAt !== null ||
      room.isJudging ||
      !room.currentTurnPlayerId
    ) {
      return;
    }

    const currentPlayer = room.players.find(
      (p) => p.id === room.currentTurnPlayerId
    );
    if (!currentPlayer?.isBot) {
      return;
    }

    this.clearBotTurnTimer(room);
    const botId = currentPlayer.id;
    const expectedRoundNonce = room.roundNonce;

    room.botTurnTimer = setTimeout(() => {
      room.botTurnTimer = null;
      void this.executeBotTurn(
        room,
        botId,
        expectedRoundNonce,
        expectedTurnToken
      );
    }, BOT_TURN_DELAY_MS);
  }

  private async executeBotTurn(
    room: InternalRoom,
    botId: string,
    expectedRoundNonce: number,
    expectedTurnToken: number
  ): Promise<void> {
    if (
      !this.rooms.has(room.roomCode) ||
      room.phase !== 'IN_GAME' ||
      room.roundNonce !== expectedRoundNonce ||
      room.turnToken !== expectedTurnToken ||
      room.readingEndsAt !== null ||
      room.isJudging ||
      room.currentTurnPlayerId !== botId ||
      !room.currentCase
    ) {
      return;
    }

    const bot = room.players.find((p) => p.id === botId && p.isBot);
    if (!bot || bot.status !== 'ACTIVE') {
      return;
    }

    const activeCase = room.currentCase;
    const question = BOT_QUESTIONS[room.botQuestionIndex % BOT_QUESTIONS.length];
    room.botQuestionIndex += 1;

    room.isJudging = true;
    this.pauseTurnTimer(room);
    this.emitState(room);

    try {
      const judgment = await this.mockBotAI.judgeQuestion(
        activeCase,
        question,
        room.publicQA
      );

      if (
        !this.rooms.has(room.roomCode) ||
        room.phase !== 'IN_GAME' ||
        room.roundNonce !== expectedRoundNonce
      ) {
        return;
      }

      const entry: QAEntry = {
        id: crypto.randomUUID(),
        round: room.currentRound,
        playerId: bot.id,
        playerNickname: bot.nickname,
        question,
        verdict: judgment.verdict,
        isKeyClue: judgment.isKeyClue,
        comment: judgment.comment,
        isSecret: false,
        createdAt: Date.now(),
      };

      room.publicQA.push(entry);
      room.isJudging = false;
      this.advanceTurn(room);
      this.emitState(room);
      this.events.onPublicQA?.(room.roomCode, entry);
    } catch {
      if (
        this.rooms.has(room.roomCode) &&
        room.phase === 'IN_GAME' &&
        room.roundNonce === expectedRoundNonce
      ) {
        room.isJudging = false;
        this.advanceTurn(room);
        this.emitState(room);
      }
    }
  }

  private pauseTurnTimer(room: InternalRoom): void {
    if (room.turnEndsAt !== null) {
      room.remainingTurnMs = Math.max(0, room.turnEndsAt - Date.now());
    }
    this.clearTurnTimer(room);
    room.turnEndsAt = null;
  }

  private resumeTurnTimer(room: InternalRoom): void {
    if (room.phase !== 'IN_GAME' || !room.currentTurnPlayerId) {
      room.remainingTurnMs = null;
      room.turnEndsAt = null;
      return;
    }
    const remaining = room.remainingTurnMs;
    if (remaining === null) {
      this.startTurnTimer(room);
      return;
    }
    if (remaining <= 250) {
      this.advanceTurn(room);
      return;
    }
    this.startTurnTimer(room, remaining);
  }

  private getActiveConnectedPlayers(room: InternalRoom): InternalPlayer[] {
    return room.players.filter((p) => p.isConnected && p.status === 'ACTIVE');
  }

  private advanceTurn(room: InternalRoom): void {
    if (room.phase !== 'IN_GAME') {
      room.currentTurnPlayerId = null;
      this.clearTurnTimer(room);
      room.turnEndsAt = null;
      return;
    }

    const activeIds = new Set(
      this.getActiveConnectedPlayers(room).map((p) => p.id)
    );
    if (activeIds.size === 0) {
      room.currentTurnPlayerId = null;
      this.clearTurnTimer(room);
      room.turnEndsAt = null;
      return;
    }

    const order = room.turnOrder;
    const currentIdx = room.currentTurnPlayerId
      ? order.indexOf(room.currentTurnPlayerId)
      : -1;

    let nextPlayerId: string | null = null;
    for (let offset = 1; offset <= order.length; offset += 1) {
      const candidateId = order[(currentIdx + offset + order.length) % order.length];
      if (activeIds.has(candidateId)) {
        nextPlayerId = candidateId;
        break;
      }
    }

    if (!nextPlayerId) {
      nextPlayerId = [...activeIds][0] ?? null;
    }

    room.currentTurnPlayerId = nextPlayerId;
    this.startTurnTimer(room);
  }

  private checkRoundEndReason(
    room: InternalRoom
  ): RoundEndPayload['reason'] | null {
    const connectedHumans = room.players.filter(
      (p) => p.isConnected && !p.isBot
    );
    if (connectedHumans.length === 0) {
      return null;
    }
    if (connectedHumans.every((p) => p.status === 'SPECTATOR')) {
      return 'ALL_SOLVED';
    }
    if (connectedHumans.every((p) => p.status !== 'ACTIVE')) {
      return 'ALL_EXHAUSTED';
    }
    return null;
  }

  private buildRoundEndPayload(
    room: InternalRoom,
    reason: RoundEndPayload['reason']
  ): RoundEndPayload {
    const caseItem = room.currentCase!;
    const summaries: RoundPlayerSummary[] = room.players.map((p) => {
      const solved = p.status === 'SPECTATOR';
      // Solved players already had roundScore added to p.score upon solving
      const previousTotalScore = solved ? p.score - p.roundScore : p.score;
      return calculateRoundPlayerSummary({
        playerId: p.id,
        nickname: p.nickname,
        solved,
        solveRank: p.solveRank,
        basePoints: caseItem.basePoints,
        wrongDeductions: p.wrongDeductionsThisRound,
        usedHint: p.revealedHints.length > 0,
        unusedCoins: p.hintCoins,
        previousTotalScore,
      });
    });

    // Sort summaries: solved first by solveRank, then unsolved by nickname
    summaries.sort((a, b) => {
      if (a.solved && b.solved) {
        return (a.solveRank ?? 999) - (b.solveRank ?? 999);
      }
      if (a.solved) return -1;
      if (b.solved) return 1;
      return a.nickname.localeCompare(b.nickname, 'ko');
    });

    return {
      round: room.currentRound,
      totalRounds: room.settings.totalRounds,
      reason,
      caseItem: {
        id: caseItem.id,
        title: caseItem.title,
        difficulty: caseItem.difficulty,
        basePoints: caseItem.basePoints,
        theme: caseItem.theme,
        problemText: caseItem.problemText,
        truthText: caseItem.truthText,
        requiredTruthPoints: [...caseItem.requiredTruthPoints],
      },
      summaries,
      aiReliability: room.settings.aiReliability,
      liesDisclosed: room.lies.map((entry) => ({ ...entry })),
    };
  }

  private finalizeRound(
    room: InternalRoom,
    reason: RoundEndPayload['reason']
  ): RoundEndPayload {
    room.roundNonce += 1;
    room.phase = 'ROUND_END';
    room.isJudging = false;
    room.pendingJudge = null;
    room.currentTurnPlayerId = null;
    this.clearReadingTimer(room);
    this.clearTurnTimer(room);
    room.turnEndsAt = null;
    room.remainingTurnMs = null;
    return this.buildRoundEndPayload(room, reason);
  }

  private pickDifficulty(room: InternalRoom): Difficulty {
    if (room.settings.difficultyPool !== 'ALL') {
      return room.settings.difficultyPool;
    }
    const pool: readonly Difficulty[] = ['EASY', 'NORMAL', 'HARD'];
    return pool[Math.floor(Math.random() * pool.length)];
  }

  private pickTheme(room: InternalRoom): string {
    const unused = PRESET_THEMES.filter((t) => !room.usedThemes.has(t));
    const candidates = unused.length > 0 ? unused : PRESET_THEMES;
    return candidates[Math.floor(Math.random() * candidates.length)];
  }

  private async resolveCaseForRound(
    room: InternalRoom,
    roundIndexZeroBased: number
  ): Promise<{ item: CaseItem; isNewAiCase: boolean }> {
    if (
      !room.hostJudgeMode &&
      room.settings.caseSourceMode === 'hybrid' &&
      this.aiProvider.mode === 'gemini'
    ) {
      const difficulty = this.pickDifficulty(room);
      const theme = this.pickTheme(room);
      const avoidTitles = [
        ...new Set([
          ...this.caseRepository.getAll().map((c) => c.title),
          ...room.usedTitles,
        ]),
      ];

      try {
        const generated = await this.aiProvider.generateCase(
          difficulty,
          theme,
          avoidTitles
        );
        room.usedThemes.add(theme);
        console.log(
          `[AICase] Generated "${generated.title}" (${difficulty}, ${theme})`
        );
        const savePromise = this.caseRepository.saveCase?.(generated, 'ai');
        if (savePromise) {
          void savePromise.then((saved) => {
            if (saved) {
              this.caseRepository.recordPlay?.(generated.id);
            }
          });
        }
        return { item: generated, isNewAiCase: true };
      } catch (err) {
        console.warn(
          '[AICase] Generation failed, falling back to pool:',
          err instanceof Error ? err.message : String(err)
        );
      }
    }

    const preselected = room.selectedCases[roundIndexZeroBased];
    if (preselected && !room.usedCaseIds.has(preselected.id)) {
      return { item: preselected, isNewAiCase: false };
    }

    const picked = this.caseRepository.selectCases(
      1,
      room.settings.difficultyPool,
      room.usedCaseIds
    );
    if (!picked[0]) {
      throw new Error('사용 가능한 사건 데이터를 찾을 수 없습니다.');
    }
    return { item: picked[0], isNewAiCase: false };
  }

  private async startRound(room: InternalRoom): Promise<boolean> {
    const nextRoundIndex = room.currentRound;
    const expectedNonce = room.roundNonce;

    const { item: nextCase, isNewAiCase } = await this.resolveCaseForRound(
      room,
      nextRoundIndex
    );

    // Guard in case room was closed/restarted while generating AI case
    if (
      !this.rooms.has(room.roomCode) ||
      room.roundNonce !== expectedNonce
    ) {
      return false;
    }

    room.roundNonce += 1;
    room.currentRound += 1;
    const isFirstRound = room.currentRound === 1;

    room.currentCase = nextCase;
    room.usedCaseIds.add(nextCase.id);
    room.usedTitles.add(nextCase.title);
    if (!isNewAiCase) {
      this.caseRepository.recordPlay?.(nextCase.id);
    }
    room.phase = 'IN_GAME';
    room.isJudging = false;
    room.pendingJudge = null;
    room.publicQA = [];
    room.secretNotices = [];
    room.solvedOrder = [];
    room.revealedHints = [];
    room.hintReadyPlayerIds = [];
    room.lies = [];

    const coinReset = getCoinsForRound(room.settings.coinPolicy, isFirstRound);

    for (const player of room.players) {
      player.roundScore = 0;
      player.deductionsLeft = room.settings.maxDeductionsPerRound;
      player.wrongDeductionsThisRound = 0;
      player.status = 'ACTIVE';
      player.solveRank = null;
      player.solvedAt = null;
      player.secretEntries = [];
      player.revealedHints = [];
      if (coinReset !== null) {
        player.hintCoins = coinReset;
      }
    }

    const connectedPlayers = room.players.filter((p) => p.isConnected);
    if (room.hostJudgeMode) {
      const host = room.players.find((p) => p.isHost && p.isConnected);
      const otherPlayers = connectedPlayers.filter((p) => !p.isHost);
      if (host && otherPlayers.length > 0) {
        host.status = 'SPECTATOR';
        room.turnOrder = shuffleArray(otherPlayers.map((p) => p.id));
        this.events.onTruthReveal?.(host.socketId, {
          caseId: nextCase.id,
          title: nextCase.title,
          truthText: nextCase.truthText,
          requiredTruthPoints: [...nextCase.requiredTruthPoints],
        });
      } else {
        room.turnOrder = shuffleArray(connectedPlayers.map((p) => p.id));
        if (host) {
          this.events.onTruthReveal?.(host.socketId, {
            caseId: nextCase.id,
            title: nextCase.title,
            truthText: nextCase.truthText,
            requiredTruthPoints: [...nextCase.requiredTruthPoints],
          });
        }
      }
    } else {
      room.turnOrder = shuffleArray(connectedPlayers.map((p) => p.id));
    }
    room.currentTurnPlayerId = room.turnOrder[0] ?? null;

    this.startReadingPeriod(room);
    return true;
  }

  public createRoom(
    socketId: string,
    payload: { nickname: string; isDevMode?: boolean }
  ): ActionResult<{
    roomCode: string;
    playerId: string;
    reconnectToken: string;
    state: RoomState;
  }> {
    const nickname = sanitizeNickname(payload?.nickname);
    if (!nickname) {
      return {
        ok: false,
        error: `닉네임은 ${MIN_NICKNAME_LENGTH}~${MAX_NICKNAME_LENGTH}자 사이여야 합니다.`,
      };
    }

    const requestedDevMode = Boolean(payload?.isDevMode);
    if (requestedDevMode && !this.enableDevMode) {
      return {
        ok: false,
        error: '현재 서버에서 개발자 모드가 비활성화되어 있습니다.',
      };
    }

    // Leave any previous room this socket belonged to immediately
    this.leaveRoom(socketId);

    const roomCode = this.generateRoomCode();
    const playerId = crypto.randomUUID();
    const reconnectToken = crypto.randomBytes(24).toString('hex');
    const host: InternalPlayer = {
      id: playerId,
      socketId,
      reconnectToken,
      secretEntries: [],
      revealedHints: [],
      disconnectTimer: null,
      nickname,
      isHost: true,
      isConnected: true,
      score: 0,
      roundScore: 0,
      hintCoins: 0,
      deductionsLeft: DEFAULT_ROOM_SETTINGS.maxDeductionsPerRound,
      wrongDeductionsThisRound: 0,
      status: 'ACTIVE',
      solveRank: null,
      solvedAt: null,
      roundsSolved: 0,
      firstPlaceCount: 0,
    };

    const isDevMode = requestedDevMode && this.enableDevMode;
    const players: InternalPlayer[] = [host];

    if (isDevMode) {
      players.push({
        id: `bot-${roomCode}`,
        socketId: `bot-socket-${roomCode}`,
        reconnectToken: '',
        secretEntries: [],
        revealedHints: [],
        disconnectTimer: null,
        nickname: '왓슨 봇',
        isHost: false,
        isBot: true,
        isConnected: true,
        score: 0,
        roundScore: 0,
        hintCoins: 0,
        deductionsLeft: DEFAULT_ROOM_SETTINGS.maxDeductionsPerRound,
        wrongDeductionsThisRound: 0,
        status: 'ACTIVE',
        solveRank: null,
        solvedAt: null,
        roundsSolved: 0,
        firstPlaceCount: 0,
      });
    }

    const room: InternalRoom = {
      roomCode,
      phase: 'LOBBY',
      isDevMode,
      settings: { ...DEFAULT_ROOM_SETTINGS },
      players,
      currentRound: 0,
      selectedCases: [],
      usedCaseIds: new Set<string>(),
      usedThemes: new Set<string>(),
      usedTitles: new Set<string>(),
      isStartingRound: false,
      currentCase: null,
      turnOrder: [],
      currentTurnPlayerId: null,
      readingEndsAt: null,
      readingReadyPlayerIds: [],
      readingTimer: null,
      turnEndsAt: null,
      remainingTurnMs: null,
      turnTimer: null,
      botTurnTimer: null,
      botQuestionIndex: 0,
      turnToken: 0,
      roundNonce: 0,
      isJudging: false,
      hostJudgeMode: false,
      pendingJudge: null,
      publicQA: [],
      secretNotices: [],
      solvedOrder: [],
      revealedHints: [],
      hintReadyPlayerIds: [],
      lies: [],
    };

    this.rooms.set(roomCode, room);
    this.socketToRoom.set(socketId, { roomCode, playerId });

    return {
      ok: true,
      data: {
        roomCode,
        playerId,
        reconnectToken,
        state: this.buildPublicRoomState(room),
      },
    };
  }

  public joinRoom(
    socketId: string,
    payload: { roomCode: string; nickname: string }
  ): ActionResult<{
    roomCode: string;
    playerId: string;
    reconnectToken: string;
    state: RoomState;
  }> {
    const roomCode = normalizeRoomCode(payload?.roomCode);
    if (!roomCode) {
      return { ok: false, error: '방 코드를 입력해 주세요.' };
    }

    const nickname = sanitizeNickname(payload?.nickname);
    if (!nickname) {
      return {
        ok: false,
        error: `닉네임은 ${MIN_NICKNAME_LENGTH}~${MAX_NICKNAME_LENGTH}자 사이여야 합니다.`,
      };
    }

    const room = this.rooms.get(roomCode);
    if (!room) {
      return { ok: false, error: '존재하지 않는 방 코드입니다.' };
    }

    if (room.phase !== 'LOBBY') {
      return { ok: false, error: '이미 게임이 진행 중인 방입니다.' };
    }

    if (room.players.length >= MAX_PLAYERS) {
      return {
        ok: false,
        error: `방 인원이 가득 찼습니다. (최대 ${MAX_PLAYERS}명)`,
      };
    }

    const duplicate = room.players.some(
      (p) => p.nickname.toLowerCase() === nickname.toLowerCase()
    );
    if (duplicate) {
      return { ok: false, error: '이미 사용 중인 닉네임입니다.' };
    }

    this.leaveRoom(socketId);

    const playerId = crypto.randomUUID();
    const reconnectToken = crypto.randomBytes(24).toString('hex');
    const player: InternalPlayer = {
      id: playerId,
      socketId,
      reconnectToken,
      secretEntries: [],
      revealedHints: [],
      disconnectTimer: null,
      nickname,
      isHost: false,
      isConnected: true,
      score: 0,
      roundScore: 0,
      hintCoins: 0,
      deductionsLeft: room.settings.maxDeductionsPerRound,
      wrongDeductionsThisRound: 0,
      status: 'ACTIVE',
      solveRank: null,
      solvedAt: null,
      roundsSolved: 0,
      firstPlaceCount: 0,
    };

    room.players.push(player);
    this.socketToRoom.set(socketId, { roomCode, playerId });

    return {
      ok: true,
      data: {
        roomCode,
        playerId,
        reconnectToken,
        state: this.buildPublicRoomState(room),
      },
    };
  }

  public reconnectRoom(
    socketId: string,
    payload: { roomCode: string; playerId: string; reconnectToken: string }
  ): ActionResult<{
    roomCode: string;
    playerId: string;
    reconnectToken: string;
    state: RoomState;
    secretEntries: QAEntry[];
    myHints: string[];
    truthReveal?: TruthRevealPayload;
  }> {
    const roomCode = normalizeRoomCode(payload?.roomCode);
    const playerId = typeof payload?.playerId === 'string' ? payload.playerId : '';
    const reconnectToken =
      typeof payload?.reconnectToken === 'string' ? payload.reconnectToken : '';

    if (!roomCode || !playerId || !reconnectToken) {
      return { ok: false, error: '재접속 정보가 유효하지 않습니다.' };
    }

    const room = this.rooms.get(roomCode);
    if (!room) {
      return { ok: false, error: '종료되었거나 존재하지 않는 방입니다.' };
    }

    const player = room.players.find(
      (p) => p.id === playerId && !p.isBot && p.reconnectToken === reconnectToken
    );
    if (!player) {
      return { ok: false, error: '이전 탐정 세션을 찾을 수 없습니다.' };
    }

    // Cancel pending grace removal timer if active
    if (player.disconnectTimer) {
      clearTimeout(player.disconnectTimer);
      player.disconnectTimer = null;
    }

    // Clean stale socket link if the old socket is still mapped
    if (player.socketId && player.socketId !== socketId) {
      this.socketToRoom.delete(player.socketId);
    }

    player.socketId = socketId;
    player.isConnected = true;
    this.socketToRoom.set(socketId, { roomCode, playerId });

    let truthReveal: TruthRevealPayload | undefined;
    if (
      room.phase === 'IN_GAME' &&
      room.currentCase &&
      (player.status === 'SPECTATOR' || (room.hostJudgeMode && player.isHost))
    ) {
      truthReveal = {
        caseId: room.currentCase.id,
        title: room.currentCase.title,
        truthText: room.currentCase.truthText,
        requiredTruthPoints: [...room.currentCase.requiredTruthPoints],
      };
    }

    return {
      ok: true,
      data: {
        roomCode,
        playerId: player.id,
        reconnectToken: player.reconnectToken,
        state: this.buildPublicRoomState(room),
        secretEntries: player.secretEntries.map((entry) => ({ ...entry })),
        myHints: [...player.revealedHints],
        truthReveal,
      },
    };
  }

  public updateSettings(
    socketId: string,
    payload: Partial<RoomSettings>
  ): ActionResult<{ roomCode: string }> {
    const ctx = this.getContext(socketId);
    if (!ctx) return { ok: false, error: '입장한 방이 없습니다.' };
    const { room, player } = ctx;

    if (!player.isHost) {
      return { ok: false, error: '방장만 설정을 변경할 수 있습니다.' };
    }
    if (room.phase !== 'LOBBY') {
      return { ok: false, error: '대기실에서만 설정을 변경할 수 있습니다.' };
    }

    const next: RoomSettings = { ...room.settings };

    if (payload.totalRounds !== undefined) {
      if (!isOneOf(payload.totalRounds, ROOM_SETTING_OPTIONS.rounds)) {
        return { ok: false, error: '올바르지 않은 라운드 수입니다.' };
      }
      next.totalRounds = payload.totalRounds;
    }
    // Turn time (90s) and max deductions (3) are fixed rules; ignore any overrides.
    next.turnSeconds = 90;
    next.maxDeductionsPerRound = 3;
    if (payload.coinPolicy !== undefined) {
      if (!isOneOf(payload.coinPolicy, ROOM_SETTING_OPTIONS.coinPolicies)) {
        return { ok: false, error: '올바르지 않은 코인 지급 방식입니다.' };
      }
      next.coinPolicy = payload.coinPolicy;
    }
    if (payload.difficultyPool !== undefined) {
      if (
        !isOneOf(payload.difficultyPool, ROOM_SETTING_OPTIONS.difficultyPools)
      ) {
        return { ok: false, error: '올바르지 않은 난이도 풀입니다.' };
      }
      next.difficultyPool = payload.difficultyPool;
    }
    if (payload.caseSourceMode !== undefined) {
      if (
        !isOneOf(payload.caseSourceMode, ROOM_SETTING_OPTIONS.caseSourceModes)
      ) {
        return { ok: false, error: '올바르지 않은 문제 출제 방식입니다.' };
      }
      next.caseSourceMode = payload.caseSourceMode;
    }
    if (payload.aiReliability !== undefined) {
      if (
        !isOneOf(payload.aiReliability, ROOM_SETTING_OPTIONS.aiReliabilities)
      ) {
        return { ok: false, error: '올바르지 않은 AI 신뢰도 설정입니다.' };
      }
      next.aiReliability = payload.aiReliability;
    }

    room.settings = next;
    this.emitState(room);
    return { ok: true, data: { roomCode: room.roomCode } };
  }

  public addBot(socketId: string): ActionResult<{ roomCode: string }> {
    const ctx = this.getContext(socketId);
    if (!ctx) return { ok: false, error: '입장한 방이 없습니다.' };
    const { room, player } = ctx;

    if (!player.isHost) {
      return { ok: false, error: '방장만 봇을 추가할 수 있습니다.' };
    }
    if (room.phase !== 'LOBBY') {
      return { ok: false, error: '대기실에서만 봇을 추가할 수 있습니다.' };
    }
    if (room.players.length >= MAX_PLAYERS) {
      return {
        ok: false,
        error: `방 인원이 가득 찼습니다. (최대 ${MAX_PLAYERS}명)`,
      };
    }

    const botNamePool = [
      '왓슨 봇',
      '허드슨 봇',
      '레스트레이드 봇',
      '마이크로프트 봇',
      '애들러 봇',
      '토비 봇',
      '모리아티 봇',
    ];
    const usedNames = new Set(
      room.players.map((p) => p.nickname.toLowerCase())
    );
    const botName =
      botNamePool.find((name) => !usedNames.has(name.toLowerCase())) ??
      `탐정 봇 ${room.players.filter((p) => p.isBot).length + 1}`;
    const botId = `bot-${room.roomCode}-${crypto.randomBytes(2).toString('hex')}`;

    room.players.push({
      id: botId,
      socketId: `bot-socket-${botId}`,
      reconnectToken: '',
      secretEntries: [],
      revealedHints: [],
      disconnectTimer: null,
      nickname: botName,
      isHost: false,
      isBot: true,
      isConnected: true,
      score: 0,
      roundScore: 0,
      hintCoins: 0,
      deductionsLeft: room.settings.maxDeductionsPerRound,
      wrongDeductionsThisRound: 0,
      status: 'ACTIVE',
      solveRank: null,
      solvedAt: null,
      roundsSolved: 0,
      firstPlaceCount: 0,
    });

    this.emitState(room);
    return { ok: true, data: { roomCode: room.roomCode } };
  }

  public removeBot(
    socketId: string,
    payload: { botId: string }
  ): ActionResult<{ roomCode: string }> {
    const ctx = this.getContext(socketId);
    if (!ctx) return { ok: false, error: '입장한 방이 없습니다.' };
    const { room, player } = ctx;

    if (!player.isHost) {
      return { ok: false, error: '방장만 봇을 제거할 수 있습니다.' };
    }
    if (room.phase !== 'LOBBY') {
      return { ok: false, error: '대기실에서만 봇을 제거할 수 있습니다.' };
    }

    const botIndex = room.players.findIndex(
      (p) => p.id === payload?.botId && p.isBot
    );
    if (botIndex === -1) {
      return { ok: false, error: '해당 봇을 찾을 수 없습니다.' };
    }

    room.players.splice(botIndex, 1);
    this.emitState(room);
    return { ok: true, data: { roomCode: room.roomCode } };
  }

  public async startGame(
    socketId: string
  ): Promise<ActionResult<{ roomCode: string }>> {
    const ctx = this.getContext(socketId);
    if (!ctx) return { ok: false, error: '입장한 방이 없습니다.' };
    const { room, player } = ctx;

    if (!player.isHost) {
      return { ok: false, error: '방장만 게임을 시작할 수 있습니다.' };
    }
    if (room.phase !== 'LOBBY') {
      return { ok: false, error: '이미 게임이 시작되었습니다.' };
    }
    if (room.isStartingRound) {
      return { ok: false, error: '사건을 준비하고 있습니다. 잠시만 기다려 주세요.' };
    }

    const connectedHumanCount = room.players.filter(
      (p) => p.isConnected && !p.isBot
    ).length;
    const totalParticipantCount = room.players.filter(
      (p) => p.isConnected || p.isBot
    ).length;
    if (connectedHumanCount < 1) {
      return {
        ok: false,
        error: '게임을 시작하려면 최소 1명의 탐정이 필요합니다.',
      };
    }
    const minRequired = room.isDevMode ? 1 : MIN_PLAYERS_MULTIPLAYER;
    if (totalParticipantCount < minRequired) {
      return {
        ok: false,
        error: `게임을 시작하려면 최소 ${minRequired}명(봇 포함)이 필요합니다.`,
      };
    }

    room.isStartingRound = true;
    try {
      room.currentRound = 0;
      room.usedCaseIds.clear();
      room.usedThemes.clear();
      room.usedTitles.clear();
      room.selectedCases = this.caseRepository.selectCases(
        room.settings.totalRounds,
        room.settings.difficultyPool
      );

      for (const p of room.players) {
        p.score = 0;
        p.roundScore = 0;
        p.hintCoins = 0;
        p.roundsSolved = 0;
        p.firstPlaceCount = 0;
      }

      const started = await this.startRound(room);
      if (started) {
        this.emitState(room);
      }
      return { ok: true, data: { roomCode: room.roomCode } };
    } finally {
      room.isStartingRound = false;
    }
  }

  public async askQuestion(
    socketId: string,
    payload: { text: string; isSecret: boolean }
  ): Promise<ActionResult<AskQuestionOutcome>> {
    const ctx = this.getContext(socketId);
    if (!ctx) return { ok: false, error: '입장한 방이 없습니다.' };
    const { room, player } = ctx;

    if (room.phase !== 'IN_GAME' || !room.currentCase) {
      return { ok: false, error: '진행 중인 라운드가 없습니다.' };
    }
    if (room.readingEndsAt !== null) {
      return {
        ok: false,
        error: '사건을 읽는 시간입니다. 잠시 후 질문해 주세요.',
      };
    }
    if (player.status !== 'ACTIVE') {
      return { ok: false, error: '현재 질문할 수 없는 상태입니다.' };
    }
    if (room.currentTurnPlayerId !== player.id) {
      return { ok: false, error: '아직 당신의 질문 턴이 아닙니다.' };
    }
    if (room.isJudging) {
      return {
        ok: false,
        error: 'AI 사회자가 판정을 진행 중입니다. 잠시 후 다시 시도해 주세요.',
      };
    }

    const text =
      typeof payload?.text === 'string'
        ? payload.text.replace(/\s+/g, ' ').trim()
        : '';
    if (text.length < MIN_QUESTION_LENGTH) {
      return {
        ok: false,
        error: `질문은 최소 ${MIN_QUESTION_LENGTH}자 이상 입력해 주세요.`,
      };
    }
    if (text.length > MAX_QUESTION_LENGTH) {
      return {
        ok: false,
        error: `질문은 ${MAX_QUESTION_LENGTH}자 이하로 입력해 주세요.`,
      };
    }

    // Zero-token server-side yes/no question check before judging or spending coin/turn
    const validation = validateYesNoQuestion(text);
    if (!validation.valid) {
      console.log(
        `[Validator] Rejected (pre-check) room=${room.roomCode} player=${player.nickname} q=${JSON.stringify(text)} reason=${JSON.stringify(validation.reason)}`
      );
      return { ok: false, error: validation.reason };
    }

    const isSecret = Boolean(payload?.isSecret);
    if (isSecret && player.hintCoins <= 0) {
      return {
        ok: false,
        error: '힌트 코인이 부족하여 비밀 질문을 사용할 수 없습니다.',
      };
    }

    const activeCase = room.currentCase;
    const expectedNonce = room.roundNonce;
    const expectedRound = room.currentRound;

    room.isJudging = true;
    this.pauseTurnTimer(room);

    // Manual host-judge mode: queue the question for the host instead of calling AI
    if (room.hostJudgeMode) {
      room.pendingJudge = {
        type: 'question',
        playerId: player.id,
        playerNickname: player.nickname,
        text,
        isSecret,
        requestedAt: Date.now(),
      };
      this.emitState(room);
      return {
        ok: true,
        data: {
          roomCode: room.roomCode,
          isSecret,
          pending: true,
        },
      };
    }

    this.emitState(room);

    try {
      const judgment = await this.aiProvider.judgeQuestion(
        activeCase,
        text,
        room.publicQA
      );

      // Guard against round force-end / restart / room deletion while awaiting AI
      if (
        !this.rooms.has(room.roomCode) ||
        room.phase !== 'IN_GAME' ||
        room.roundNonce !== expectedNonce ||
        room.currentRound !== expectedRound
      ) {
        return { ok: false, error: '라운드가 이미 종료되었습니다.' };
      }

      // Safety-net: if the AI judges the question INVALID, preserve turn & hint coin
      if (judgment.verdict === 'INVALID') {
        console.log(
          `[Validator] Rejected (AI INVALID) room=${room.roomCode} player=${player.nickname} q=${JSON.stringify(text)} comment=${JSON.stringify(judgment.comment)}`
        );
        room.isJudging = false;
        this.resumeTurnTimer(room);
        this.emitState(room);
        return {
          ok: false,
          error:
            judgment.comment ||
            '예 또는 아니오로 답할 수 있는 단일 질문으로 다시 입력해 주세요.',
        };
      }

      const now = Date.now();
      const entryId = crypto.randomUUID();
      let finalVerdict = judgment.verdict;
      let finalIsKeyClue = judgment.isKeyClue;
      let finalComment = judgment.comment;

      // AI Reliability: only public YES/NO verdicts may flip; secret questions are ALWAYS 100% truth.
      if (
        !isSecret &&
        (judgment.verdict === 'YES' || judgment.verdict === 'NO') &&
        room.settings.aiReliability < 100 &&
        Math.random() * 100 >= room.settings.aiReliability
      ) {
        const actualVerdict: 'YES' | 'NO' = judgment.verdict;
        const shownVerdict: 'YES' | 'NO' =
          actualVerdict === 'YES' ? 'NO' : 'YES';
        const pool =
          shownVerdict === 'YES' ? FLIPPED_YES_COMMENTS : FLIPPED_NO_COMMENTS;
        finalVerdict = shownVerdict;
        finalIsKeyClue = false;
        finalComment = pool[Math.floor(Math.random() * pool.length)];

        room.lies.push({
          id: entryId,
          playerNickname: player.nickname,
          question: text,
          shownVerdict,
          actualVerdict,
        });
        console.log(
          `[Reliability] Flipped answer in ${room.roomCode}: ${actualVerdict} -> ${shownVerdict}`
        );
      }

      const entry: QAEntry = {
        id: entryId,
        round: room.currentRound,
        playerId: player.id,
        playerNickname: player.nickname,
        question: text,
        verdict: finalVerdict,
        isKeyClue: finalIsKeyClue,
        comment: finalComment,
        isSecret,
        createdAt: now,
      };

      let secretNotice: SecretNotice | undefined;
      if (isSecret) {
        player.hintCoins = Math.max(0, player.hintCoins - 1);
        player.secretEntries.push(entry);
        secretNotice = {
          id: entryId,
          round: room.currentRound,
          playerId: player.id,
          playerNickname: player.nickname,
          createdAt: now,
        };
        room.secretNotices.push(secretNotice);
      } else {
        room.publicQA.push(entry);
      }

      room.isJudging = false;
      this.advanceTurn(room);
      this.emitState(room);

      return {
        ok: true,
        data: {
          roomCode: room.roomCode,
          isSecret,
          entry,
          secretNotice,
        },
      };
    } catch (err) {
      if (
        this.rooms.has(room.roomCode) &&
        room.phase === 'IN_GAME' &&
        room.roundNonce === expectedNonce
      ) {
        room.isJudging = false;
        this.resumeTurnTimer(room);
        this.emitState(room);
      }
      const message =
        err instanceof Error
          ? `${err.message} (방장은 상단 '직접 판정' 버튼으로 사회자 모드 전환 가능)`
          : "AI 판정 중 오류가 발생했습니다. 방장은 상단 '직접 판정' 버튼으로 사회자 모드를 켤 수 있습니다.";
      return { ok: false, error: message };
    }
  }

  public async submitDeduction(
    socketId: string,
    payload: { answer: string }
  ): Promise<ActionResult<SubmitDeductionOutcome>> {
    const ctx = this.getContext(socketId);
    if (!ctx) return { ok: false, error: '입장한 방이 없습니다.' };
    const { room, player } = ctx;

    if (room.phase !== 'IN_GAME' || !room.currentCase) {
      return { ok: false, error: '진행 중인 라운드가 없습니다.' };
    }
    if (room.readingEndsAt !== null) {
      return {
        ok: false,
        error: '사건을 읽는 시간입니다. 잠시 후 진상 선언해 주세요.',
      };
    }
    if (player.status !== 'ACTIVE') {
      return { ok: false, error: '현재 진상 선언을 할 수 없는 상태입니다.' };
    }
    if (player.deductionsLeft <= 0) {
      return { ok: false, error: '남은 도전 횟수가 없습니다.' };
    }
    if (room.isJudging) {
      return {
        ok: false,
        error: 'AI 사회자가 다른 판정을 진행 중입니다. 잠시 후 다시 시도해 주세요.',
      };
    }

    const answer =
      typeof payload?.answer === 'string'
        ? payload.answer.replace(/\s+/g, ' ').trim()
        : '';
    if (answer.length < MIN_DEDUCTION_LENGTH) {
      return {
        ok: false,
        error: `진상 추리는 최소 ${MIN_DEDUCTION_LENGTH}자 이상 입력해 주세요.`,
      };
    }
    if (answer.length > MAX_DEDUCTION_LENGTH) {
      return {
        ok: false,
        error: `진상 추리는 ${MAX_DEDUCTION_LENGTH}자 이하로 입력해 주세요.`,
      };
    }

    const activeCase = room.currentCase;
    const expectedNonce = room.roundNonce;
    const expectedRound = room.currentRound;

    room.isJudging = true;
    this.pauseTurnTimer(room);

    // Manual host-judge mode: queue the deduction for the host instead of calling AI
    if (room.hostJudgeMode) {
      room.pendingJudge = {
        type: 'deduction',
        playerId: player.id,
        playerNickname: player.nickname,
        text: answer,
        isSecret: false,
        requestedAt: Date.now(),
      };
      this.emitState(room);
      return {
        ok: true,
        data: {
          roomCode: room.roomCode,
          pending: true,
        },
      };
    }

    this.emitState(room);

    try {
      const judgment = await this.aiProvider.judgeDeduction(activeCase, answer);

      if (
        !this.rooms.has(room.roomCode) ||
        room.phase !== 'IN_GAME' ||
        room.roundNonce !== expectedNonce ||
        room.currentRound !== expectedRound
      ) {
        return { ok: false, error: '라운드가 이미 종료되었습니다.' };
      }

      player.deductionsLeft = Math.max(0, player.deductionsLeft - 1);

      let solveRank: number | null = null;
      let pointsEarned: number | null = null;
      let truthReveal: TruthRevealPayload | undefined;

      if (judgment.isCorrect) {
        solveRank = room.solvedOrder.length + 1;
        room.solvedOrder.push(player.id);
        player.status = 'SPECTATOR';
        player.solveRank = solveRank;
        player.solvedAt = Date.now();
        player.roundsSolved += 1;
        if (solveRank === 1) {
          player.firstPlaceCount += 1;
        }

        const summary = calculateRoundPlayerSummary({
          playerId: player.id,
          nickname: player.nickname,
          solved: true,
          solveRank,
          basePoints: activeCase.basePoints,
          wrongDeductions: player.wrongDeductionsThisRound,
          usedHint: player.revealedHints.length > 0,
          unusedCoins: player.hintCoins,
          previousTotalScore: player.score,
        });

        player.roundScore = summary.roundPoints;
        player.score = summary.totalScore;
        pointsEarned = summary.roundPoints;

        truthReveal = {
          caseId: activeCase.id,
          title: activeCase.title,
          truthText: activeCase.truthText,
          requiredTruthPoints: [...activeCase.requiredTruthPoints],
        };
      } else {
        player.wrongDeductionsThisRound += 1;
        if (player.deductionsLeft <= 0) {
          player.status = 'EXHAUSTED';
        }
      }

      const result: DeductionResult = {
        round: room.currentRound,
        playerId: player.id,
        playerNickname: player.nickname,
        isCorrect: judgment.isCorrect,
        matchedPoints: judgment.matchedPoints,
        feedback: judgment.feedback,
        deductionsLeft: player.deductionsLeft,
        solveRank,
        pointsEarned,
      };

      const endReason = this.checkRoundEndReason(room);
      let roundEnded: RoundEndPayload | undefined;

      if (endReason) {
        roundEnded = this.finalizeRound(room, endReason);
      } else {
        room.isJudging = false;
        if (
          room.currentTurnPlayerId === player.id &&
          player.status !== 'ACTIVE'
        ) {
          this.advanceTurn(room);
        } else {
          this.resumeTurnTimer(room);
        }
      }

      this.checkHintConsensus(room);
      this.emitState(room);

      return {
        ok: true,
        data: {
          roomCode: room.roomCode,
          result,
          truthReveal,
          roundEnded,
        },
      };
    } catch (err) {
      if (
        this.rooms.has(room.roomCode) &&
        room.phase === 'IN_GAME' &&
        room.roundNonce === expectedNonce
      ) {
        room.isJudging = false;
        this.resumeTurnTimer(room);
        this.emitState(room);
      }
      const message =
        err instanceof Error
          ? `${err.message} (방장은 상단 '직접 판정' 버튼으로 사회자 모드 전환 가능)`
          : "AI 채점 중 오류가 발생했습니다. 방장은 상단 '직접 판정' 버튼으로 사회자 모드를 켤 수 있습니다.";
      return { ok: false, error: message };
    }
  }

  public spectatorReact(
    socketId: string,
    payload: { reactionId: SpectatorReactionId }
  ): ActionResult<{ roomCode: string; reaction: SpectatorReactionPayload }> {
    const ctx = this.getContext(socketId);
    if (!ctx) return { ok: false, error: '입장한 방이 없습니다.' };
    const { room, player } = ctx;

    if (room.phase !== 'IN_GAME') {
      return { ok: false, error: '라운드 진행 중에만 리액션을 보낼 수 있습니다.' };
    }
    if (player.status !== 'SPECTATOR') {
      return { ok: false, error: '관전자만 이모지 리액션을 보낼 수 있습니다.' };
    }

    const def = SPECTATOR_REACTIONS.find((r) => r.id === payload?.reactionId);
    if (!def) {
      return { ok: false, error: '올바르지 않은 리액션입니다.' };
    }

    return {
      ok: true,
      data: {
        roomCode: room.roomCode,
        reaction: {
          id: crypto.randomUUID(),
          playerId: player.id,
          playerNickname: player.nickname,
          reactionId: def.id,
          emoji: def.emoji,
          createdAt: Date.now(),
        },
      },
    };
  }

  public passTurn(socketId: string): ActionResult<{ roomCode: string }> {
    const ctx = this.getContext(socketId);
    if (!ctx) return { ok: false, error: '입장한 방이 없습니다.' };
    const { room, player } = ctx;

    if (room.phase !== 'IN_GAME' || !room.currentCase) {
      return { ok: false, error: '진행 중인 라운드가 없습니다.' };
    }
    if (room.readingEndsAt !== null) {
      return {
        ok: false,
        error: '사건을 읽는 시간에는 턴을 넘길 수 없습니다.',
      };
    }
    if (room.isJudging) {
      return {
        ok: false,
        error: 'AI 사회자가 판정을 진행 중입니다. 잠시 후 다시 시도해 주세요.',
      };
    }
    if (player.status !== 'ACTIVE') {
      return { ok: false, error: '현재 턴을 넘길 수 없는 상태입니다.' };
    }
    if (room.currentTurnPlayerId !== player.id) {
      return { ok: false, error: '자신의 질문 턴에만 넘길 수 있습니다.' };
    }

    this.clearTurnTimer(room);
    this.advanceTurn(room);
    this.emitState(room);
    return { ok: true, data: { roomCode: room.roomCode } };
  }

  public giveUpRound(socketId: string): ActionResult<{ roomCode: string }> {
    const ctx = this.getContext(socketId);
    if (!ctx) return { ok: false, error: '입장한 방이 없습니다.' };
    const { room, player } = ctx;

    if (room.phase !== 'IN_GAME' || !room.currentCase) {
      return { ok: false, error: '진행 중인 라운드가 없습니다.' };
    }
    if (room.readingEndsAt !== null) {
      return {
        ok: false,
        error: '사건을 읽는 시간에는 포기할 수 없습니다.',
      };
    }
    if (player.isBot) {
      return { ok: false, error: '봇은 라운드를 포기할 수 없습니다.' };
    }
    if (player.status !== 'ACTIVE') {
      return { ok: false, error: '현재 라운드를 포기할 수 없는 상태입니다.' };
    }

    player.status = 'EXHAUSTED';
    player.deductionsLeft = 0;
    room.hintReadyPlayerIds = room.hintReadyPlayerIds.filter(
      (id) => id !== player.id
    );

    const endReason = this.checkRoundEndReason(room);
    if (endReason) {
      const roundEnd = this.finalizeRound(room, endReason);
      this.emitState(room);
      this.events.onRoundEnded(room.roomCode, roundEnd);
      return { ok: true, data: { roomCode: room.roomCode } };
    }

    this.checkHintConsensus(room);

    if (room.currentTurnPlayerId === player.id) {
      if (room.isJudging) {
        room.remainingTurnMs = 0;
      } else {
        this.advanceTurn(room);
      }
    }

    this.emitState(room);
    return { ok: true, data: { roomCode: room.roomCode } };
  }

  public revealHint(
    socketId: string
  ): ActionResult<{ roomCode: string; revealed: boolean }> {
    const ctx = this.getContext(socketId);
    if (!ctx) return { ok: false, error: '입장한 방이 없습니다.' };
    const { room, player } = ctx;

    if (room.phase !== 'IN_GAME' || !room.currentCase) {
      return { ok: false, error: '진행 중인 라운드가 없습니다.' };
    }
    if (room.readingEndsAt !== null) {
      return { ok: false, error: '사건을 읽는 시간에는 힌트를 열 수 없습니다.' };
    }
    if (player.isBot) {
      return { ok: false, error: '봇은 힌트 동의에 참여할 수 없습니다.' };
    }
    if (player.status !== 'ACTIVE') {
      return { ok: false, error: '현재 힌트를 요청할 수 없는 상태입니다.' };
    }
    if (room.revealedHints.length >= 1) {
      return { ok: false, error: '이번 라운드의 공통 힌트는 이미 공개되었습니다.' };
    }

    const totalWrongDeductions = room.players.reduce(
      (sum, p) => sum + p.wrongDeductionsThisRound,
      0
    );
    const unlocked = room.publicQA.length >= 6 || totalWrongDeductions >= 2;
    if (!unlocked) {
      return {
        ok: false,
        error: `힌트는 공개 질문 6개(현재 ${room.publicQA.length}개) 또는 진상 오답 2회(현재 ${totalWrongDeductions}회) 이후에 열 수 있습니다.`,
      };
    }

    if (!room.hintReadyPlayerIds.includes(player.id)) {
      room.hintReadyPlayerIds.push(player.id);
    }

    this.checkHintConsensus(room);
    const revealed = room.revealedHints.length > 0;
    this.emitState(room);
    return {
      ok: true,
      data: { roomCode: room.roomCode, revealed },
    };
  }

  public skipReading(socketId: string): ActionResult<{ roomCode: string }> {
    const ctx = this.getContext(socketId);
    if (!ctx) return { ok: false, error: '입장한 방이 없습니다.' };
    const { room, player } = ctx;

    if (player.isBot) {
      return { ok: false, error: '봇은 읽기 완료를 요청할 수 없습니다.' };
    }
    if (room.phase !== 'IN_GAME' || room.readingEndsAt === null) {
      return { ok: false, error: '현재 사건 읽기 시간이 아닙니다.' };
    }

    if (!room.readingReadyPlayerIds.includes(player.id)) {
      room.readingReadyPlayerIds.push(player.id);
    }

    if (this.areAllHumansReadingReady(room)) {
      this.clearReadingTimer(room);
      this.startTurnTimer(room);
    }

    this.emitState(room);
    return { ok: true, data: { roomCode: room.roomCode } };
  }

  public enableHostJudgeMode(
    socketId: string
  ): ActionResult<{ roomCode: string; truthReveal: TruthRevealPayload }> {
    const ctx = this.getContext(socketId);
    if (!ctx) return { ok: false, error: '입장한 방이 없습니다.' };
    const { room, player } = ctx;

    if (!player.isHost) {
      return { ok: false, error: '방장만 직접 사회자 모드를 켤 수 있습니다.' };
    }
    if (room.phase !== 'IN_GAME' || !room.currentCase) {
      return { ok: false, error: '진행 중인 라운드가 없습니다.' };
    }

    room.hostJudgeMode = true;
    const otherActiveExists = room.players.some(
      (p) => p.id !== player.id && p.status === 'ACTIVE' && p.isConnected
    );
    if (otherActiveExists && player.status === 'ACTIVE') {
      player.status = 'SPECTATOR';
      if (room.currentTurnPlayerId === player.id) {
        this.advanceTurn(room);
      }
    }

    const truthReveal: TruthRevealPayload = {
      caseId: room.currentCase.id,
      title: room.currentCase.title,
      truthText: room.currentCase.truthText,
      requiredTruthPoints: [...room.currentCase.requiredTruthPoints],
    };

    this.emitState(room);
    return {
      ok: true,
      data: { roomCode: room.roomCode, truthReveal },
    };
  }

  public judgeQuestionManual(
    socketId: string,
    payload: { verdict: Verdict; isKeyClue: boolean; comment?: string }
  ): ActionResult<ManualQuestionJudgeOutcome> {
    const ctx = this.getContext(socketId);
    if (!ctx) return { ok: false, error: '입장한 방이 없습니다.' };
    const { room, player } = ctx;

    if (!player.isHost) {
      return { ok: false, error: '방장만 판정할 수 있습니다.' };
    }
    if (room.phase !== 'IN_GAME' || !room.currentCase) {
      return { ok: false, error: '진행 중인 라운드가 없습니다.' };
    }
    const pending = room.pendingJudge;
    if (!pending || pending.type !== 'question') {
      return { ok: false, error: '판정 대기 중인 질문이 없습니다.' };
    }

    const asker = room.players.find((p) => p.id === pending.playerId);
    if (!asker) {
      room.pendingJudge = null;
      room.isJudging = false;
      this.advanceTurn(room);
      this.emitState(room);
      return { ok: false, error: '질문자를 찾을 수 없습니다.' };
    }

    const allowedVerdicts: readonly Verdict[] = ['YES', 'NO', 'IRRELEVANT', 'INVALID'];
    const verdict: Verdict = allowedVerdicts.includes(payload?.verdict)
      ? payload.verdict
      : 'IRRELEVANT';
    const isKeyClue = verdict === 'INVALID' ? false : Boolean(payload?.isKeyClue);
    const customComment =
      typeof payload?.comment === 'string'
        ? payload.comment.replace(/\s+/g, ' ').trim().slice(0, 180)
        : '';

    room.pendingJudge = null;
    room.isJudging = false;

    if (verdict === 'INVALID') {
      this.resumeTurnTimer(room);
      this.emitState(room);
      return {
        ok: true,
        data: {
          roomCode: room.roomCode,
          askerSocketId: asker.socketId,
          isSecret: pending.isSecret,
          rejectedReason:
            customComment ||
            '예 또는 아니오로 답할 수 있는 단일 질문으로 다시 입력해 주세요.',
        },
      };
    }

    const fallbackComment =
      verdict === 'YES'
        ? '사회자 판정: 예, 맞습니다.'
        : verdict === 'NO'
          ? '사회자 판정: 아니오, 그렇지 않습니다.'
          : '사회자 판정: 사건 해명과 무관한 질문입니다.';
    const now = Date.now();
    const entryId = crypto.randomUUID();
    const entry: QAEntry = {
      id: entryId,
      round: room.currentRound,
      playerId: asker.id,
      playerNickname: asker.nickname,
      question: pending.text,
      verdict,
      isKeyClue,
      comment: customComment || fallbackComment,
      isSecret: pending.isSecret,
      createdAt: now,
    };

    let secretNotice: SecretNotice | undefined;
    if (pending.isSecret) {
      asker.hintCoins = Math.max(0, asker.hintCoins - 1);
      asker.secretEntries.push(entry);
      secretNotice = {
        id: entryId,
        round: room.currentRound,
        playerId: asker.id,
        playerNickname: asker.nickname,
        createdAt: now,
      };
      room.secretNotices.push(secretNotice);
    } else {
      room.publicQA.push(entry);
    }

    this.advanceTurn(room);
    this.emitState(room);
    return {
      ok: true,
      data: {
        roomCode: room.roomCode,
        askerSocketId: asker.socketId,
        isSecret: pending.isSecret,
        entry,
        secretNotice,
      },
    };
  }

  public judgeDeductionManual(
    socketId: string,
    payload: { isCorrect: boolean; feedback?: string }
  ): ActionResult<ManualDeductionJudgeOutcome> {
    const ctx = this.getContext(socketId);
    if (!ctx) return { ok: false, error: '입장한 방이 없습니다.' };
    const { room, player } = ctx;

    if (!player.isHost) {
      return { ok: false, error: '방장만 판정할 수 있습니다.' };
    }
    if (room.phase !== 'IN_GAME' || !room.currentCase) {
      return { ok: false, error: '진행 중인 라운드가 없습니다.' };
    }
    const pending = room.pendingJudge;
    if (!pending || pending.type !== 'deduction') {
      return { ok: false, error: '판정 대기 중인 진상 선언이 없습니다.' };
    }

    const submitter = room.players.find((p) => p.id === pending.playerId);
    if (!submitter) {
      room.pendingJudge = null;
      room.isJudging = false;
      this.resumeTurnTimer(room);
      this.emitState(room);
      return { ok: false, error: '제출자를 찾을 수 없습니다.' };
    }

    const activeCase = room.currentCase;
    const isCorrect = Boolean(payload?.isCorrect);
    const customFeedback =
      typeof payload?.feedback === 'string'
        ? payload.feedback.replace(/\s+/g, ' ').trim().slice(0, 220)
        : '';

    room.pendingJudge = null;
    submitter.deductionsLeft = Math.max(0, submitter.deductionsLeft - 1);

    let solveRank: number | null = null;
    let pointsEarned: number | null = null;
    let truthReveal: TruthRevealPayload | undefined;

    if (isCorrect) {
      solveRank = room.solvedOrder.length + 1;
      room.solvedOrder.push(submitter.id);
      submitter.status = 'SPECTATOR';
      submitter.solveRank = solveRank;
      submitter.solvedAt = Date.now();
      submitter.roundsSolved += 1;
      if (solveRank === 1) {
        submitter.firstPlaceCount += 1;
      }

      const summary = calculateRoundPlayerSummary({
        playerId: submitter.id,
        nickname: submitter.nickname,
        solved: true,
        solveRank,
        basePoints: activeCase.basePoints,
        wrongDeductions: submitter.wrongDeductionsThisRound,
        usedHint: submitter.revealedHints.length > 0,
        unusedCoins: submitter.hintCoins,
        previousTotalScore: submitter.score,
      });

      submitter.roundScore = summary.roundPoints;
      submitter.score = summary.totalScore;
      pointsEarned = summary.roundPoints;

      truthReveal = {
        caseId: activeCase.id,
        title: activeCase.title,
        truthText: activeCase.truthText,
        requiredTruthPoints: [...activeCase.requiredTruthPoints],
      };
    } else {
      submitter.wrongDeductionsThisRound += 1;
      if (submitter.deductionsLeft <= 0) {
        submitter.status = 'EXHAUSTED';
      }
    }

    const result: DeductionResult = {
      round: room.currentRound,
      playerId: submitter.id,
      playerNickname: submitter.nickname,
      isCorrect,
      matchedPoints: [],
      feedback:
        customFeedback ||
        (isCorrect
          ? '사회자 판정: 훌륭합니다! 진상을 정확히 맞히셨습니다.'
          : '사회자 판정: 아쉽지만 아직 결정적인 진상이 빠졌습니다.'),
      deductionsLeft: submitter.deductionsLeft,
      solveRank,
      pointsEarned,
    };

    const endReason = this.checkRoundEndReason(room);
    let roundEnded: RoundEndPayload | undefined;

    if (endReason) {
      roundEnded = this.finalizeRound(room, endReason);
    } else {
      room.isJudging = false;
      if (
        room.currentTurnPlayerId === submitter.id &&
        submitter.status !== 'ACTIVE'
      ) {
        this.advanceTurn(room);
      } else {
        this.resumeTurnTimer(room);
      }
    }

    this.emitState(room);
    return {
      ok: true,
      data: {
        roomCode: room.roomCode,
        submitterSocketId: submitter.socketId,
        result,
        truthReveal,
        roundEnded,
      },
    };
  }

  public forceEndRound(socketId: string): ActionResult<{ roomCode: string }> {
    const ctx = this.getContext(socketId);
    if (!ctx) return { ok: false, error: '입장한 방이 없습니다.' };
    const { room, player } = ctx;

    if (!player.isHost) {
      return { ok: false, error: '방장만 라운드를 강제 종료할 수 있습니다.' };
    }
    if (room.phase !== 'IN_GAME' || !room.currentCase) {
      return { ok: false, error: '종료할 라운드가 진행 중이지 않습니다.' };
    }

    const roundEnd = this.finalizeRound(room, 'HOST_FORCED');
    this.emitState(room);
    this.events.onRoundEnded(room.roomCode, roundEnd);

    return { ok: true, data: { roomCode: room.roomCode } };
  }

  public async nextRound(
    socketId: string
  ): Promise<ActionResult<{ roomCode: string }>> {
    const ctx = this.getContext(socketId);
    if (!ctx) return { ok: false, error: '입장한 방이 없습니다.' };
    const { room, player } = ctx;

    if (!player.isHost) {
      return { ok: false, error: '방장만 다음 라운드로 진행할 수 있습니다.' };
    }
    if (room.phase !== 'ROUND_END') {
      return { ok: false, error: '라운드 종료 상태에서만 진행할 수 있습니다.' };
    }
    if (room.isStartingRound) {
      return { ok: false, error: '다음 사건을 준비하고 있습니다. 잠시만 기다려 주세요.' };
    }

    if (room.currentRound >= room.settings.totalRounds) {
      room.phase = 'GAME_FINISHED';
      const sorted = [...room.players].sort((a, b) => {
        if (b.score !== a.score) return b.score - a.score;
        if (b.roundsSolved !== a.roundsSolved) {
          return b.roundsSolved - a.roundsSolved;
        }
        return b.firstPlaceCount - a.firstPlaceCount;
      });

      const rankings: GameRankingEntry[] = sorted.map((p, idx) => ({
        rank: idx + 1,
        playerId: p.id,
        nickname: p.nickname,
        totalScore: p.score,
        roundsSolved: p.roundsSolved,
        firstPlaceCount: p.firstPlaceCount,
      }));

      const finished: GameFinishedPayload = {
        roomCode: room.roomCode,
        rankings,
        totalRounds: room.settings.totalRounds,
      };

      this.emitState(room);
      this.events.onGameFinished(room.roomCode, finished);
      return { ok: true, data: { roomCode: room.roomCode } };
    }

    room.isStartingRound = true;
    try {
      const started = await this.startRound(room);
      if (started) {
        this.emitState(room);
      }
      return { ok: true, data: { roomCode: room.roomCode } };
    } finally {
      room.isStartingRound = false;
    }
  }

  public restartGame(socketId: string): ActionResult<{ roomCode: string }> {
    const ctx = this.getContext(socketId);
    if (!ctx) return { ok: false, error: '입장한 방이 없습니다.' };
    const { room, player } = ctx;

    if (!player.isHost) {
      return { ok: false, error: '방장만 게임을 다시 시작할 수 있습니다.' };
    }
    if (room.phase !== 'GAME_FINISHED' && room.phase !== 'ROUND_END') {
      return {
        ok: false,
        error: '게임 종료 후에만 다시 시작할 수 있습니다.',
      };
    }

    this.clearReadingTimer(room);
    this.clearTurnTimer(room);
    room.roundNonce += 1;
    room.phase = 'LOBBY';
    room.isJudging = false;
    room.currentRound = 0;
    room.selectedCases = [];
    room.usedCaseIds.clear();
    room.usedThemes.clear();
    room.usedTitles.clear();
    room.isStartingRound = false;
    room.hostJudgeMode = false;
    room.pendingJudge = null;
    room.currentCase = null;
    room.turnOrder = [];
    room.currentTurnPlayerId = null;
    room.turnEndsAt = null;
    room.remainingTurnMs = null;
    room.publicQA = [];
    room.secretNotices = [];
    room.solvedOrder = [];
    room.revealedHints = [];
    room.hintReadyPlayerIds = [];
    room.lies = [];

    // Drop players who disconnected during the previous match
    for (const p of room.players) {
      if (!p.isConnected && p.disconnectTimer) {
        clearTimeout(p.disconnectTimer);
        p.disconnectTimer = null;
      }
    }
    room.players = room.players.filter((p) => p.isConnected);
    for (const p of room.players) {
      p.score = 0;
      p.roundScore = 0;
      p.hintCoins = 0;
      p.deductionsLeft = room.settings.maxDeductionsPerRound;
      p.wrongDeductionsThisRound = 0;
      p.status = 'ACTIVE';
      p.solveRank = null;
      p.solvedAt = null;
      p.secretEntries = [];
      p.revealedHints = [];
      p.roundsSolved = 0;
      p.firstPlaceCount = 0;
    }

    if (room.players.length > 0 && !room.players.some((p) => p.isHost)) {
      room.players[0].isHost = true;
    }

    this.emitState(room);
    return { ok: true, data: { roomCode: room.roomCode } };
  }

  private finalizeDisconnect(room: InternalRoom, player: InternalPlayer): void {
    if (player.disconnectTimer) {
      clearTimeout(player.disconnectTimer);
      player.disconnectTimer = null;
    }
    if (!this.rooms.has(room.roomCode)) return;
    if (player.isConnected) return;

    const wasHost = player.isHost;

    if (room.phase === 'LOBBY') {
      room.players = room.players.filter((p) => p.id !== player.id);
      const remainingHumans = room.players.filter((p) => !p.isBot);
      if (remainingHumans.length === 0) {
        this.clearReadingTimer(room);
        this.clearTurnTimer(room);
        this.rooms.delete(room.roomCode);
        return;
      }
      if (wasHost) {
        remainingHumans[0].isHost = true;
      }
      this.emitState(room);
      return;
    }

    // During active / post-round phases, retain player record for rankings
    player.isConnected = false;
    player.isHost = false;

    const connectedHumans = room.players.filter(
      (p) => p.isConnected && !p.isBot
    );
    if (connectedHumans.length === 0) {
      this.clearReadingTimer(room);
      this.clearTurnTimer(room);
      room.roundNonce += 1;
      this.rooms.delete(room.roomCode);
      return;
    }

    if (wasHost) {
      connectedHumans[0].isHost = true;
    }

    if (room.phase === 'IN_GAME') {
      room.hintReadyPlayerIds = room.hintReadyPlayerIds.filter(
        (id) => id !== player.id
      );
      const endReason = this.checkRoundEndReason(room);
      if (endReason) {
        const roundEnd = this.finalizeRound(room, endReason);
        this.emitState(room);
        this.events.onRoundEnded(room.roomCode, roundEnd);
        return;
      }
      this.checkHintConsensus(room);

      if (room.currentTurnPlayerId === player.id) {
        if (room.readingEndsAt !== null) {
          const nextActive = this.getActiveConnectedPlayers(room)[0];
          room.currentTurnPlayerId = nextActive ? nextActive.id : null;
        } else if (room.isJudging) {
          room.remainingTurnMs = 0;
        } else {
          this.advanceTurn(room);
        }
      }

      if (room.readingEndsAt !== null) {
        room.readingReadyPlayerIds = room.readingReadyPlayerIds.filter(
          (id) => id !== player.id
        );
        if (this.areAllHumansReadingReady(room)) {
          this.clearReadingTimer(room);
          this.startTurnTimer(room);
        }
      }
    }

    this.emitState(room);
  }

  /** Explicit leave (user clicked "홈으로 나가기"): skip grace period. */
  public leaveRoom(socketId: string): void {
    const ctx = this.getContext(socketId);
    if (!ctx) return;

    const { room, player } = ctx;
    this.socketToRoom.delete(socketId);
    player.isConnected = false;
    this.finalizeDisconnect(room, player);
  }

  /** Unexpected disconnect (network drop / refresh / backgrounded tab): keep seat for 45s. */
  public handleDisconnect(socketId: string): void {
    const ctx = this.getContext(socketId);
    if (!ctx) return;

    const { room, player } = ctx;
    this.socketToRoom.delete(socketId);

    player.isConnected = false;
    if (player.disconnectTimer) {
      clearTimeout(player.disconnectTimer);
    }

    player.disconnectTimer = setTimeout(() => {
      player.disconnectTimer = null;
      this.finalizeDisconnect(room, player);
    }, DISCONNECT_GRACE_MS);

    this.emitState(room);
  }

  public dispose(): void {
    for (const room of this.rooms.values()) {
      for (const player of room.players) {
        if (player.disconnectTimer) {
          clearTimeout(player.disconnectTimer);
          player.disconnectTimer = null;
        }
      }
      this.clearReadingTimer(room);
      this.clearTurnTimer(room);
    }
    this.rooms.clear();
    this.socketToRoom.clear();
  }
}
