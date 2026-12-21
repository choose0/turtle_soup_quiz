import type { RoundPlayerSummary } from '../../../shared/types.js';
import {
  HINT_PENALTY,
  MIN_SOLVE_POINTS,
  RANK_BONUS_POINTS,
  UNUSED_COIN_BONUS,
  WRONG_DEDUCTION_PENALTY,
} from '../sharedConstants.js';

export interface RoundPlayerSummaryInput {
  playerId: string;
  nickname: string;
  solved: boolean;
  solveRank: number | null;
  basePoints: number;
  wrongDeductions: number;
  usedHint?: boolean;
  unusedCoins: number;
  previousTotalScore: number;
}

export function getRankBonus(solveRank: number | null): number {
  if (solveRank === null || solveRank < 1) {
    return 0;
  }
  return RANK_BONUS_POINTS[solveRank - 1] ?? 0;
}

/**
 * Exact scoring formula:
 * - Solved: max(MIN_SOLVE_POINTS, basePoints - wrongDeductions * WRONG_DEDUCTION_PENALTY - hintPenalty)
 *           + rankBonus + unusedCoins * UNUSED_COIN_BONUS
 * - Not solved: 0
 */
export function calculateRoundPlayerSummary(
  input: RoundPlayerSummaryInput
): RoundPlayerSummary {
  const wrongDeductions = Math.max(0, Math.floor(input.wrongDeductions));
  const unusedCoins = Math.max(0, Math.floor(input.unusedCoins));
  const wrongPenalty = wrongDeductions * WRONG_DEDUCTION_PENALTY;
  const usedHint = Boolean(input.usedHint);
  const hintPenalty = usedHint ? HINT_PENALTY : 0;

  if (!input.solved) {
    return {
      playerId: input.playerId,
      nickname: input.nickname,
      solved: false,
      solveRank: null,
      basePoints: input.basePoints,
      wrongDeductions,
      wrongPenalty,
      usedHint,
      hintPenalty,
      rankBonus: 0,
      unusedCoins,
      unusedCoinBonus: 0,
      roundPoints: 0,
      totalScore: input.previousTotalScore,
    };
  }

  const adjustedBase = Math.max(
    MIN_SOLVE_POINTS,
    input.basePoints - wrongPenalty - hintPenalty
  );
  const rankBonus = getRankBonus(input.solveRank);
  const unusedCoinBonus = unusedCoins * UNUSED_COIN_BONUS;
  const roundPoints = adjustedBase + rankBonus + unusedCoinBonus;

  return {
    playerId: input.playerId,
    nickname: input.nickname,
    solved: true,
    solveRank: input.solveRank,
    basePoints: input.basePoints,
    wrongDeductions,
    wrongPenalty,
    usedHint,
    hintPenalty,
    rankBonus,
    unusedCoins,
    unusedCoinBonus,
    roundPoints,
    totalScore: input.previousTotalScore + roundPoints,
  };
}
