/**
 * Runtime mirror of constants in shared/types.ts.
 *
 * Kept inside server/src/ so both `tsx` (dev) and `node dist/server/src/index.js`
 * (prod build) work cleanly even though root package.json lacks `"type": "module"`
 * (which causes tsc with module=NodeNext to emit dist/shared/types.js as CJS).
 */
import type {
  AiReliability,
  CaseSourceMode,
  CoinPolicy,
  Difficulty,
  DifficultyPool,
  RoomSettings,
} from '../../shared/types.js';

export const DIFFICULTY_BASE_POINTS: Record<Difficulty, number> = {
  EASY: 30,
  NORMAL: 50,
  HARD: 70,
};

export const RANK_BONUS_POINTS: readonly number[] = [20, 10, 5];

export const UNUSED_COIN_BONUS = 5;
export const WRONG_DEDUCTION_PENALTY = 10;
export const HINT_PENALTY = 10;
export const MIN_SOLVE_POINTS = 10;

export const MAX_PLAYERS = 8;
export const MIN_PLAYERS_MULTIPLAYER = 2;
export const READING_TIME_SECONDS = 15;

export const ROOM_SETTING_OPTIONS = {
  rounds: [1, 3, 5] as readonly (1 | 3 | 5)[],
  turnSeconds: [90] as readonly (90)[],
  maxDeductions: [3] as readonly (3)[],
  coinPolicies: [
    'PER_ROUND_1',
    'PER_ROUND_2',
    'PER_GAME_2',
  ] as readonly CoinPolicy[],
  difficultyPools: [
    'ALL',
    'EASY',
    'NORMAL',
    'HARD',
  ] as readonly DifficultyPool[],
  caseSourceModes: ['hybrid', 'pool'] as readonly CaseSourceMode[],
  aiReliabilities: [100, 85, 70] as readonly AiReliability[],
};

export const SPECTATOR_REACTIONS = [
  { id: 'surprised', emoji: '😲', label: '놀람' },
  { id: 'clap', emoji: '👏', label: '박수' },
  { id: 'laugh', emoji: '😄', label: '웃음' },
  { id: 'detective', emoji: '🔍', label: '돋보기' },
  { id: 'thinking', emoji: '🤔', label: '고민' },
  { id: 'fire', emoji: '🔥', label: '명추리' },
] as const;

export const DEFAULT_ROOM_SETTINGS: RoomSettings = {
  totalRounds: 3,
  turnSeconds: 90,
  maxDeductionsPerRound: 3,
  coinPolicy: 'PER_ROUND_1',
  difficultyPool: 'ALL',
  caseSourceMode: 'hybrid',
  aiReliability: 100,
};
