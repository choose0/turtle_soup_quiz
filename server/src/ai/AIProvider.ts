import type {
  CaseItem,
  DeductionJudgment,
  Difficulty,
  QAEntry,
  QuestionJudgment,
} from '../../../shared/types.js';

export const PRESET_THEMES: readonly string[] = [
  '안개 낀 런던 골목',
  '폭풍우 치는 외딴 등대',
  '야간 특급 침대 열차',
  '빅토리아 시대 대저택',
  '고급 호텔 밀실 객실',
  '한밤중의 병원 병실',
  '유랑 서커스단과 극장',
  '템스 강변 오래된 식당',
  '대서양 횡단 여객선',
  '눈보라 속 산장',
  '고서점과 골동품 가게',
  '오래된 시계탑 광장',
  '사막과 극지 탐험대',
  '가면 무도회 연회장',
];

/**
 * Abstraction for the AI game host so Gemini can be swapped or complemented
 * with Mock, OpenAI, Claude, or local LLM providers.
 */
export interface AIProvider {
  readonly mode: 'mock' | 'gemini';
  judgeQuestion(
    caseItem: CaseItem,
    question: string,
    history: QAEntry[]
  ): Promise<QuestionJudgment>;
  judgeDeduction(
    caseItem: CaseItem,
    answer: string
  ): Promise<DeductionJudgment>;
  generateCase(
    difficulty: Difficulty,
    theme: string,
    avoidTitles: string[]
  ): Promise<CaseItem>;
}
