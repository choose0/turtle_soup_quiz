import type {
  CaseItem,
  DeductionJudgment,
  QAEntry,
  QuestionJudgment,
} from '../../../shared/types.js';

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
}
