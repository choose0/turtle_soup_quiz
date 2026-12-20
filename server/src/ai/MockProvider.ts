import type {
  CaseItem,
  DeductionJudgment,
  Difficulty,
  QAEntry,
  QuestionJudgment,
  Verdict,
} from '../../../shared/types.js';
import type { AIProvider } from './AIProvider.js';
import { validateYesNoQuestion } from './questionValidator.js';

const STOP_WORDS = new Set([
  '남자',
  '여자',
  '사람',
  '사건',
  '그녀',
  '자신',
  '때문',
  '사실',
  '부분',
  '진짜',
  '정말',
  '매우',
  '결국',
  '어느',
  '어떤',
  '무엇',
  '어떻게',
  '대체',
  '있었',
  '였다',
  '했다',
  '인가요',
  '있나요',
  '일까요',
  '것인가요',
  '있다는',
  '했다는',
  '라는',
  '다는',
  '였다는',
  '그것은',
  '아니',
  '않았',
  '않는',
  '있고',
  '하고',
  '해서',
  '에서',
  '으로',
  '에게',
  '까지',
  '부터',
  '보다',
  '처럼',
  '모든',
  '하나',
  '다른',
  '같은',
  '관련',
  '중요한',
  '의미',
  '이유',
]);

const SUFFIX_PATTERN =
  /(인가요|있나요|였나요|했나요|었나요|았나요|나요|가요|까요|인지|인가|였는지|했는지|이라는|라는|다는|이라는점|였다는|했다는|있다는|에서|에게|으로|부터|까지|처럼|보다|은|는|이|가|을|를|의|에|로|와|과|도|만|점|것)$/;

function hashString(input: string): number {
  let hash = 0;
  for (let i = 0; i < input.length; i += 1) {
    hash = (hash * 31 + input.charCodeAt(i)) | 0;
  }
  return Math.abs(hash);
}

function normalizeKorean(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function tokenize(text: string): string[] {
  const normalized = normalizeKorean(text);
  if (!normalized) return [];

  const tokens = new Set<string>();
  for (const rawWord of normalized.split(' ')) {
    if (rawWord.length < 2) continue;
    if (!STOP_WORDS.has(rawWord)) {
      tokens.add(rawWord);
    }
    const stripped = rawWord.replace(SUFFIX_PATTERN, '');
    if (stripped.length >= 2 && !STOP_WORDS.has(stripped)) {
      tokens.add(stripped);
    }
  }
  return [...tokens];
}

function computeOverlapScore(queryTokens: string[], targetText: string): number {
  if (queryTokens.length === 0) return 0;
  const targetNormalized = normalizeKorean(targetText);
  const targetTokens = tokenize(targetText);
  if (targetTokens.length === 0) return 0;

  let matched = 0;
  for (const q of queryTokens) {
    if (
      targetNormalized.includes(q) ||
      targetTokens.some((t) => t.length >= 2 && q.includes(t))
    ) {
      matched += 1;
    }
  }
  return matched / Math.max(1, Math.min(queryTokens.length, targetTokens.length));
}

function computeTargetCoverage(answerText: string, targetText: string): number {
  const targetTokens = tokenize(targetText);
  if (targetTokens.length === 0) return 0;

  const answerNormalized = normalizeKorean(answerText);
  const answerTokens = tokenize(answerText);

  let matched = 0;
  for (const t of targetTokens) {
    const stem = t.slice(0, Math.min(t.length, 3));
    if (
      answerNormalized.includes(t) ||
      (stem.length >= 2 && answerNormalized.includes(stem)) ||
      answerTokens.some((a) => a.includes(t) || t.includes(a))
    ) {
      matched += 1;
    }
  }
  return matched / targetTokens.length;
}

interface ParsedGuideline {
  questionText: string;
  verdict: Verdict;
}

function parseGuidelines(guidelines: string[]): ParsedGuideline[] {
  const result: ParsedGuideline[] = [];
  for (const line of guidelines) {
    const arrowIdx = line.indexOf('->');
    if (arrowIdx === -1) continue;
    const questionText = line.slice(0, arrowIdx).trim();
    const rhs = line.slice(arrowIdx + 2).trim().toUpperCase();
    let verdict: Verdict = 'IRRELEVANT';
    if (rhs.startsWith('YES')) verdict = 'YES';
    else if (rhs.startsWith('NO')) verdict = 'NO';
    else if (rhs.startsWith('IRRELEVANT')) verdict = 'IRRELEVANT';
    else continue;

    result.push({ questionText, verdict });
  }
  return result;
}

const YES_KEY_COMMENTS = [
  '오호, 예리하군! 진상으로 향하는 결정적인 실마리를 짚었네.',
  '훌륭한 질문이야. 그 부분이 바로 이 사건의 핵심 조각이지.',
  '그렇다네. 안개가 조금씩 걷히기 시작하는군.',
];

const YES_COMMENTS = [
  '맞네. 그 추측은 사실과 부합하군.',
  '그렇소. 수첩에 적어 둘 만한 정보야.',
];

const NO_COMMENTS = [
  '아니오. 그 방향으로는 진실에 닿기 어렵겠군.',
  '유감스럽게도 그렇지 않네. 다른 각도에서 바라보게.',
  '빗나갔어. 사건의 문장을 다시 천천히 읽어 보게나.',
];

const IRRELEVANT_COMMENTS = [
  '그 질문은 이 사건의 진상과는 무관한 듯하군.',
  '흥미롭긴 하지만, 핵심을 파고드는 질문은 아니네.',
  '그 점은 수수께끼를 푸는 데 도움이 되지 않는군.',
];

const FANTASY_NO_KEYWORDS = ['유령', '귀신', '외계인', '마법', '초능력', '타임머신', '좀비'];

function pickDeterministic(list: string[], seed: string): string {
  return list[hashString(seed) % list.length];
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export class MockProvider implements AIProvider {
  readonly mode = 'mock' as const;

  async judgeQuestion(
    caseItem: CaseItem,
    question: string,
    _history: QAEntry[]
  ): Promise<QuestionJudgment> {
    await delay(120);

    const cleanQuestion = question.trim();
    const validation = validateYesNoQuestion(cleanQuestion);
    if (!validation.valid) {
      return {
        verdict: 'INVALID',
        isKeyClue: false,
        comment: validation.reason,
      };
    }

    const qTokens = tokenize(cleanQuestion);
    const normalizedQ = normalizeKorean(cleanQuestion);

    // 1. Check FAQ guidelines first for highest consistency
    const guidelines = parseGuidelines(caseItem.faqGuidelines);
    let bestGuideline: ParsedGuideline | null = null;
    let bestScore = 0;

    for (const g of guidelines) {
      const score = computeOverlapScore(qTokens, g.questionText);
      if (score > bestScore) {
        bestScore = score;
        bestGuideline = g;
      }
    }

    if (bestGuideline && bestScore >= 0.45) {
      const verdict = bestGuideline.verdict;
      const isKeyClue =
        verdict === 'YES' &&
        (bestScore >= 0.6 ||
          caseItem.requiredTruthPoints.some(
            (pt) => computeOverlapScore(qTokens, pt) >= 0.35
          ));

      const comment =
        verdict === 'YES'
          ? pickDeterministic(
              isKeyClue ? YES_KEY_COMMENTS : YES_COMMENTS,
              cleanQuestion
            )
          : verdict === 'NO'
            ? pickDeterministic(NO_COMMENTS, cleanQuestion)
            : pickDeterministic(IRRELEVANT_COMMENTS, cleanQuestion);

      return { verdict, isKeyClue, comment };
    }

    // 2. Supernatural / unrelated keywords that aren't in the truth -> NO
    const truthNorm = normalizeKorean(
      `${caseItem.truthText} ${caseItem.problemText}`
    );
    if (
      FANTASY_NO_KEYWORDS.some(
        (kw) => normalizedQ.includes(kw) && !truthNorm.includes(kw)
      )
    ) {
      return {
        verdict: 'NO',
        isKeyClue: false,
        comment: pickDeterministic(NO_COMMENTS, cleanQuestion),
      };
    }

    // 3. Direct overlap against requiredTruthPoints
    let maxRequiredScore = 0;
    for (const point of caseItem.requiredTruthPoints) {
      const score = computeOverlapScore(qTokens, point);
      if (score > maxRequiredScore) {
        maxRequiredScore = score;
      }
    }

    if (maxRequiredScore >= 0.5) {
      return {
        verdict: 'YES',
        isKeyClue: true,
        comment: pickDeterministic(YES_KEY_COMMENTS, cleanQuestion),
      };
    }

    // 4. Overlap against full truthText
    const truthScore = computeOverlapScore(qTokens, caseItem.truthText);
    if (truthScore >= 0.55) {
      return {
        verdict: 'YES',
        isKeyClue: maxRequiredScore >= 0.3,
        comment: pickDeterministic(
          maxRequiredScore >= 0.3 ? YES_KEY_COMMENTS : YES_COMMENTS,
          cleanQuestion
        ),
      };
    }

    // 5. Fallback for explicit murder/crime guesses not in truth
    const isCrimeQuestion = ['살인', '타살', '독살', '자살', '도둑', '강도'].some(
      (kw) => normalizedQ.includes(kw)
    );
    if (isCrimeQuestion) {
      const mentioned = ['살인', '타살', '독살', '자살', '도둑', '강도'].some(
        (kw) => normalizedQ.includes(kw) && truthNorm.includes(kw)
      );
      return {
        verdict: mentioned ? 'YES' : 'NO',
        isKeyClue: false,
        comment: pickDeterministic(
          mentioned ? YES_COMMENTS : NO_COMMENTS,
          cleanQuestion
        ),
      };
    }

    return {
      verdict: 'IRRELEVANT',
      isKeyClue: false,
      comment: pickDeterministic(IRRELEVANT_COMMENTS, cleanQuestion),
    };
  }

  async judgeDeduction(
    caseItem: CaseItem,
    answer: string
  ): Promise<DeductionJudgment> {
    await delay(150);

    const cleanAnswer = answer.trim();
    const normalizedAnswer = normalizeKorean(cleanAnswer);

    // Easy deterministic pass for local dev / smoke testing
    if (
      cleanAnswer.includes('정답테스트') ||
      cleanAnswer.includes('__MOCK_SOLVE__')
    ) {
      return {
        isCorrect: true,
        matchedPoints: [...caseItem.requiredTruthPoints],
        feedback: '명추리일세! 사건의 모든 진상을 정확히 꿰뚫어 보았군. (Mock 판정)',
      };
    }

    const matchedPoints: string[] = [];
    for (const point of caseItem.requiredTruthPoints) {
      const coverage = computeTargetCoverage(normalizedAnswer, point);
      if (coverage >= 0.4) {
        matchedPoints.push(point);
      }
    }

    const totalPoints = Math.max(1, caseItem.requiredTruthPoints.length);
    const pointRatio = matchedPoints.length / totalPoints;
    const truthCoverage = computeTargetCoverage(
      normalizedAnswer,
      caseItem.truthText
    );

    const isCorrect =
      pointRatio >= 0.66 ||
      (totalPoints <= 2 && matchedPoints.length === totalPoints) ||
      truthCoverage >= 0.55;

    if (isCorrect) {
      return {
        isCorrect: true,
        matchedPoints:
          matchedPoints.length > 0
            ? matchedPoints
            : [...caseItem.requiredTruthPoints],
        feedback:
          '훌륭하군! 수수께끼의 장막을 걷고 핵심 진상을 모두 밝혀냈네.',
      };
    }

    if (matchedPoints.length > 0) {
      return {
        isCorrect: false,
        matchedPoints: matchedPoints.slice(0, 1),
        feedback:
          '결정적인 단서 하나는 짚었지만, 아직 진상의 나머지 퍼즐이 어긋나 있군.',
      };
    }

    return {
      isCorrect: false,
      matchedPoints: [],
      feedback:
        '아쉽게도 진실과는 거리가 있네. 공용 수첩의 단서들을 다시 곱씹어 보게.',
    };
  }

  async generateCase(
    _difficulty: Difficulty,
    _theme: string,
    _avoidTitles: string[]
  ): Promise<CaseItem> {
    throw new Error('Mock mode uses pooled cases');
  }
}
