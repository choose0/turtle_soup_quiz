import type {
  CaseItem,
  DeductionJudgment,
  Difficulty,
  QAEntry,
  QuestionJudgment,
} from '../../../shared/types.js';
import type { AIProvider } from './AIProvider.js';

export interface NamedAIProvider {
  name: string;
  provider: AIProvider;
}

/**
 * Tries each configured AIProvider in priority order. If the primary provider
 * hits a quota limit, network error, or invalid response, automatically falls
 * back to the next backup provider without failing the player's turn.
 */
export class FallbackAIProvider implements AIProvider {
  readonly mode: 'mock' | 'gemini';
  private readonly chain: NamedAIProvider[];

  constructor(chain: NamedAIProvider[]) {
    if (chain.length === 0) {
      throw new Error('FallbackAIProvider requires at least one provider.');
    }
    this.chain = chain;
    this.mode = chain[0].provider.mode;
  }

  private async runWithFallback<T>(
    label: string,
    fn: (provider: AIProvider) => Promise<T>
  ): Promise<T> {
    let lastError: unknown;
    for (let i = 0; i < this.chain.length; i += 1) {
      const { name, provider } = this.chain[i];
      try {
        return await fn(provider);
      } catch (err) {
        lastError = err;
        const next = this.chain[i + 1];
        if (next) {
          console.warn(
            `[AI Fallback] ${label}: "${name}" failed (${
              err instanceof Error ? err.message : String(err)
            }). Trying backup "${next.name}".`
          );
        } else {
          console.error(
            `[AI Fallback] ${label}: all ${this.chain.length} provider(s) failed.`
          );
        }
      }
    }
    throw lastError instanceof Error
      ? lastError
      : new Error('모든 AI 사회자 연결에 실패했습니다. 잠시 후 다시 시도해 주세요.');
  }

  judgeQuestion(
    caseItem: CaseItem,
    question: string,
    history: QAEntry[]
  ): Promise<QuestionJudgment> {
    return this.runWithFallback('judgeQuestion', (p) =>
      p.judgeQuestion(caseItem, question, history)
    );
  }

  judgeDeduction(
    caseItem: CaseItem,
    answer: string
  ): Promise<DeductionJudgment> {
    return this.runWithFallback('judgeDeduction', (p) =>
      p.judgeDeduction(caseItem, answer)
    );
  }

  generateCase(
    difficulty: Difficulty,
    theme: string,
    avoidTitles: string[]
  ): Promise<CaseItem> {
    return this.runWithFallback('generateCase', (p) =>
      p.generateCase(difficulty, theme, avoidTitles)
    );
  }
}
