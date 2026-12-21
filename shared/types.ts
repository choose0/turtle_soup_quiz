// ============================================================
// Shared Types, Constants, and Socket.io Event Contracts
// 런던 사건 수첩과 사라진 진상 (Turtle Soup Quiz)
// ============================================================

// --- Game Enums & Unions ---

export type Difficulty = 'EASY' | 'NORMAL' | 'HARD';
export type DifficultyPool = 'ALL' | Difficulty;

export type Verdict = 'YES' | 'NO' | 'IRRELEVANT' | 'INVALID';

export type CoinPolicy = 'PER_ROUND_1' | 'PER_ROUND_2' | 'PER_GAME_2';
export type CaseSourceMode = 'hybrid' | 'pool';
export type AiReliability = 100 | 85 | 70;

export type GamePhase =
  | 'LOBBY'
  | 'IN_GAME'
  | 'ROUND_END'
  | 'GAME_FINISHED';

export type PlayerStatus = 'ACTIVE' | 'SPECTATOR' | 'EXHAUSTED';

// --- Scoring & Game Constants ---

export const DIFFICULTY_BASE_POINTS: Record<Difficulty, number> = {
  EASY: 30,
  NORMAL: 50,
  HARD: 70,
};

export const RANK_BONUS_POINTS: readonly number[] = [20, 10, 5];

export const UNUSED_COIN_BONUS = 5;
export const WRONG_DEDUCTION_PENALTY = 10;
export const HINT_PENALTY = 0;
export const MIN_SOLVE_POINTS = 10;

export const MAX_PLAYERS = 8;
export const MIN_PLAYERS_MULTIPLAYER = 2;
export const READING_TIME_SECONDS = 15;

export const ROOM_SETTING_OPTIONS = {
  rounds: [1, 3, 5] as const,
  turnSeconds: [90] as const,
  maxDeductions: [3] as const,
  coinPolicies: ['PER_ROUND_1', 'PER_ROUND_2', 'PER_GAME_2'] as const,
  difficultyPools: ['ALL', 'EASY', 'NORMAL', 'HARD'] as const,
  caseSourceModes: ['hybrid', 'pool'] as const,
  aiReliabilities: [100, 85, 70] as const,
};

export const SPECTATOR_REACTIONS = [
  { id: 'surprised', emoji: '😲', label: '놀람' },
  { id: 'clap', emoji: '👏', label: '박수' },
  { id: 'laugh', emoji: '😄', label: '웃음' },
  { id: 'detective', emoji: '🔍', label: '돋보기' },
  { id: 'thinking', emoji: '🤔', label: '고민' },
  { id: 'fire', emoji: '🔥', label: '명추리' },
] as const;

export type SpectatorReactionId = (typeof SPECTATOR_REACTIONS)[number]['id'];

export interface RoomSettings {
  totalRounds: 1 | 3 | 5;
  turnSeconds: 90;
  maxDeductionsPerRound: 3;
  coinPolicy: CoinPolicy;
  difficultyPool: DifficultyPool;
  caseSourceMode: CaseSourceMode;
  aiReliability: AiReliability;
}

export const DEFAULT_ROOM_SETTINGS: RoomSettings = {
  totalRounds: 3,
  turnSeconds: 90,
  maxDeductionsPerRound: 3,
  coinPolicy: 'PER_ROUND_1',
  difficultyPool: 'ALL',
  caseSourceMode: 'hybrid',
  aiReliability: 100,
};

// --- Case Data Types ---

/**
 * Full server-side case item.
 * NEVER send truthText, requiredTruthPoints, or faqGuidelines to unsolved clients.
 */
export interface CaseItem {
  id: string;
  title: string;
  difficulty: Difficulty;
  basePoints: number;
  theme: string;
  problemText: string;
  truthText: string;
  requiredTruthPoints: string[];
  faqGuidelines: string[];
}

/**
 * Sanitized case view safe to broadcast to all players during an active round.
 */
export type PublicCaseView = Omit<
  CaseItem,
  'truthText' | 'requiredTruthPoints' | 'faqGuidelines'
>;

// --- AI Judge Response Types ---

export interface QuestionJudgment {
  verdict: Verdict;
  isKeyClue: boolean;
  comment: string;
}

export interface DeductionJudgment {
  isCorrect: boolean;
  matchedPoints: string[];
  feedback: string;
}

// --- Player & Room State Types ---

export interface PlayerState {
  id: string;
  nickname: string;
  isHost: boolean;
  isBot?: boolean;
  isConnected: boolean;
  score: number;
  roundScore: number;
  hintCoins: number;
  deductionsLeft: number;
  wrongDeductionsThisRound: number;
  status: PlayerStatus;
  solveRank: number | null;
  solvedAt: number | null;
}

export interface PendingJudgeRequest {
  type: 'question' | 'deduction';
  playerId: string;
  playerNickname: string;
  text: string;
  isSecret: boolean;
  requestedAt: number;
}

export interface RoomState {
  roomCode: string;
  phase: GamePhase;
  isDevMode: boolean;
  settings: RoomSettings;
  players: PlayerState[];
  currentRound: number;
  totalRounds: number;
  currentCase: PublicCaseView | null;
  turnOrder: string[];
  currentTurnPlayerId: string | null;
  readingEndsAt: number | null;
  readingReadyPlayerIds: string[];
  turnEndsAt: number | null;
  isJudging: boolean;
  hostJudgeMode: boolean;
  pendingJudge: PendingJudgeRequest | null;
  publicQA: QAEntry[];
  secretNotices: SecretNotice[];
  solvedOrder: string[];
  revealedHints: string[];
  hintReadyPlayerIds: string[];
  totalTruthPoints: number;
}

// --- QA & Deduction Types ---

export interface QAEntry {
  id: string;
  round: number;
  playerId: string;
  playerNickname: string;
  question: string;
  verdict: Verdict;
  isKeyClue: boolean;
  comment: string;
  isSecret: boolean;
  createdAt: number;
}

export interface SecretNotice {
  id: string;
  round: number;
  playerId: string;
  playerNickname: string;
  createdAt: number;
}

export interface DeductionResult {
  round: number;
  playerId: string;
  playerNickname: string;
  isCorrect: boolean;
  matchedPoints: string[];
  feedback: string;
  deductionsLeft: number;
  solveRank: number | null;
  pointsEarned: number | null;
}

export interface SpectatorReactionPayload {
  id: string;
  playerId: string;
  playerNickname: string;
  reactionId: SpectatorReactionId;
  emoji: string;
  createdAt: number;
}

// --- Round End & Game Finished Types ---

export interface RoundPlayerSummary {
  playerId: string;
  nickname: string;
  solved: boolean;
  solveRank: number | null;
  basePoints: number;
  wrongDeductions: number;
  wrongPenalty: number;
  usedHint?: boolean;
  hintPenalty?: number;
  rankBonus: number;
  unusedCoins: number;
  unusedCoinBonus: number;
  roundPoints: number;
  totalScore: number;
}

export interface LieDisclosureEntry {
  id: string;
  playerNickname: string;
  question: string;
  shownVerdict: 'YES' | 'NO';
  actualVerdict: 'YES' | 'NO';
}

export interface RoundEndPayload {
  round: number;
  totalRounds: number;
  reason: 'ALL_SOLVED' | 'ALL_EXHAUSTED' | 'HOST_FORCED';
  caseItem: {
    id: string;
    title: string;
    difficulty: Difficulty;
    basePoints: number;
    theme: string;
    problemText: string;
    truthText: string;
    requiredTruthPoints: string[];
  };
  summaries: RoundPlayerSummary[];
  aiReliability: AiReliability;
  liesDisclosed: LieDisclosureEntry[];
}

export interface GameRankingEntry {
  rank: number;
  playerId: string;
  nickname: string;
  totalScore: number;
  roundsSolved: number;
  firstPlaceCount: number;
}

export interface GameFinishedPayload {
  roomCode: string;
  rankings: GameRankingEntry[];
  totalRounds: number;
}

// --- Socket Ack Helper ---

export interface SocketResponse<T = undefined> {
  ok: boolean;
  error?: string;
  data?: T;
}

// --- Socket.io Event Contracts ---

export interface ClientToServerEvents {
  'room:create': (
    payload: { nickname: string; isDevMode?: boolean },
    callback: (
      res: SocketResponse<{
        roomCode: string;
        playerId: string;
        reconnectToken: string;
      }>
    ) => void
  ) => void;
  'room:join': (
    payload: { roomCode: string; nickname: string },
    callback: (
      res: SocketResponse<{
        roomCode: string;
        playerId: string;
        reconnectToken: string;
      }>
    ) => void
  ) => void;
  'room:reconnect': (
    payload: { roomCode: string; playerId: string; reconnectToken: string },
    callback: (
      res: SocketResponse<{
        roomCode: string;
        playerId: string;
        reconnectToken: string;
        secretEntries: QAEntry[];
        myHints?: string[];
        truthReveal?: {
          caseId: string;
          title: string;
          truthText: string;
          requiredTruthPoints: string[];
        };
      }>
    ) => void
  ) => void;
  'room:leave': (callback?: (res: SocketResponse) => void) => void;
  'room:updateSettings': (
    payload: Partial<RoomSettings>,
    callback?: (res: SocketResponse) => void
  ) => void;
  'room:addBot': (callback?: (res: SocketResponse) => void) => void;
  'room:removeBot': (
    payload: { botId: string },
    callback?: (res: SocketResponse) => void
  ) => void;
  'game:start': (callback?: (res: SocketResponse) => void) => void;
  'turn:askQuestion': (
    payload: { text: string; isSecret: boolean },
    callback?: (res: SocketResponse) => void
  ) => void;
  'turn:pass': (callback?: (res: SocketResponse) => void) => void;
  'deduction:submit': (
    payload: { answer: string },
    callback?: (res: SocketResponse) => void
  ) => void;
  'spectator:react': (
    payload: { reactionId: SpectatorReactionId },
    callback?: (res: SocketResponse) => void
  ) => void;
  'game:forceEndRound': (callback?: (res: SocketResponse) => void) => void;
  'round:giveUp': (callback?: (res: SocketResponse) => void) => void;
  'round:skipReading': (callback?: (res: SocketResponse) => void) => void;
  'round:revealHint': (callback?: (res: SocketResponse) => void) => void;
  'round:enableHostJudge': (callback?: (res: SocketResponse) => void) => void;
  'round:judgeQuestionManual': (
    payload: { verdict: Verdict; isKeyClue: boolean; comment?: string },
    callback?: (res: SocketResponse) => void
  ) => void;
  'round:judgeDeductionManual': (
    payload: { isCorrect: boolean; feedback?: string },
    callback?: (res: SocketResponse) => void
  ) => void;
  'game:nextRound': (callback?: (res: SocketResponse) => void) => void;
  'game:restart': (callback?: (res: SocketResponse) => void) => void;
}

export interface ServerToClientEvents {
  'room:state': (state: RoomState) => void;
  'qa:publicEntry': (entry: QAEntry) => void;
  'qa:secretNotice': (notice: SecretNotice) => void;
  'qa:secretEntry': (entry: QAEntry) => void;
  'deduction:result': (result: DeductionResult) => void;
  'spectator:truthReveal': (payload: {
    caseId: string;
    title: string;
    truthText: string;
    requiredTruthPoints: string[];
  }) => void;
  'spectator:reaction': (payload: SpectatorReactionPayload) => void;
  'round:ended': (payload: RoundEndPayload) => void;
  'round:hintReveal': (payload: { hint: string; penalty: number }) => void;
  'game:finished': (payload: GameFinishedPayload) => void;
  'system:error': (payload: { message: string }) => void;
}
