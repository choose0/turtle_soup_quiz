import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type {
  CaseItem,
  DifficultyPool,
  PublicCaseView,
} from '../../../shared/types.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

/**
 * Abstract repository for case data so MVP JSON storage can be swapped
 * for SQLite / PostgreSQL / Prisma in Phase 2 without changing game logic.
 */
export interface CaseRepository {
  getAll(): CaseItem[];
  getById(id: string): CaseItem | undefined;
  getByPool(pool: DifficultyPool): CaseItem[];
  selectCases(
    count: number,
    pool: DifficultyPool,
    excludeIds?: Iterable<string>
  ): CaseItem[];
  count(): number;
  saveCase?(
    item: CaseItem,
    source: 'curated' | 'ai' | 'custom'
  ): Promise<boolean>;
  recordPlay?(id: string): void;
}

/**
 * Strips all secret fields before sending case info to unsolved clients.
 */
export function toPublicCaseView(item: CaseItem): PublicCaseView {
  return {
    id: item.id,
    title: item.title,
    difficulty: item.difficulty,
    basePoints: item.basePoints,
    theme: item.theme,
    problemText: item.problemText,
  };
}

function shuffleArray<T>(items: T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function resolveDefaultCasesPath(): string {
  const candidates = [
    path.resolve(__dirname, 'data', 'cases.json'), // dev: server/src/cases/data/cases.json
    path.resolve(
      __dirname,
      '..',
      '..',
      '..',
      '..',
      'src',
      'cases',
      'data',
      'cases.json'
    ), // dist: server/dist/server/src/cases -> server/src/cases/data/cases.json
    path.resolve(process.cwd(), 'src', 'cases', 'data', 'cases.json'),
    path.resolve(process.cwd(), 'server', 'src', 'cases', 'data', 'cases.json'),
  ];

  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }

  return candidates[0];
}

function validateCaseItem(raw: unknown, index: number): CaseItem {
  if (!raw || typeof raw !== 'object') {
    throw new Error(`Invalid case entry at index ${index}: expected object`);
  }
  const obj = raw as Partial<CaseItem>;
  if (
    typeof obj.id !== 'string' ||
    typeof obj.title !== 'string' ||
    (obj.difficulty !== 'EASY' &&
      obj.difficulty !== 'NORMAL' &&
      obj.difficulty !== 'HARD') ||
    typeof obj.basePoints !== 'number' ||
    typeof obj.theme !== 'string' ||
    typeof obj.problemText !== 'string' ||
    typeof obj.truthText !== 'string' ||
    !Array.isArray(obj.requiredTruthPoints) ||
    !Array.isArray(obj.faqGuidelines)
  ) {
    throw new Error(
      `Invalid case entry at index ${index} (id=${String(obj.id)})`
    );
  }
  return {
    id: obj.id,
    title: obj.title,
    difficulty: obj.difficulty,
    basePoints: obj.basePoints,
    theme: obj.theme,
    problemText: obj.problemText,
    truthText: obj.truthText,
    requiredTruthPoints: obj.requiredTruthPoints.map(String),
    faqGuidelines: obj.faqGuidelines.map(String),
  };
}

export class JsonCaseRepository implements CaseRepository {
  private readonly cases: CaseItem[];
  private readonly byId: Map<string, CaseItem>;

  constructor(jsonPath: string = resolveDefaultCasesPath()) {
    const rawContent = fs.readFileSync(jsonPath, 'utf-8');
    const parsed: unknown = JSON.parse(rawContent);
    if (!Array.isArray(parsed) || parsed.length === 0) {
      throw new Error(`Case pack at ${jsonPath} must be a non-empty JSON array`);
    }

    this.cases = parsed.map((item, idx) => validateCaseItem(item, idx));
    this.byId = new Map(this.cases.map((item) => [item.id, item]));
  }

  getAll(): CaseItem[] {
    return [...this.cases];
  }

  getById(id: string): CaseItem | undefined {
    return this.byId.get(id);
  }

  getByPool(pool: DifficultyPool): CaseItem[] {
    if (pool === 'ALL') {
      return [...this.cases];
    }
    return this.cases.filter((item) => item.difficulty === pool);
  }

  selectCases(
    count: number,
    pool: DifficultyPool,
    excludeIds: Iterable<string> = []
  ): CaseItem[] {
    const safeCount = Math.max(0, Math.floor(count));
    if (safeCount === 0) {
      return [];
    }

    const excluded = new Set(excludeIds);
    const poolCases = this.getByPool(pool);
    const sourcePool = poolCases.length > 0 ? poolCases : this.getAll();

    const fresh = shuffleArray(
      sourcePool.filter((item) => !excluded.has(item.id))
    );
    const selected: CaseItem[] = fresh.slice(0, safeCount);

    // If the filtered pool didn't have enough fresh cases, fill without repeats
    // from the remaining pool items, then from the global catalog if needed.
    if (selected.length < safeCount) {
      const usedIds = new Set(selected.map((c) => c.id));
      const samePoolRemainder = shuffleArray(
        sourcePool.filter((item) => !usedIds.has(item.id))
      );
      for (const item of samePoolRemainder) {
        if (selected.length >= safeCount) break;
        selected.push(item);
        usedIds.add(item.id);
      }
    }

    if (selected.length < safeCount) {
      const usedIds = new Set(selected.map((c) => c.id));
      const globalRemainder = shuffleArray(
        this.cases.filter((item) => !usedIds.has(item.id))
      );
      for (const item of globalRemainder) {
        if (selected.length >= safeCount) break;
        selected.push(item);
        usedIds.add(item.id);
      }
    }

    return selected;
  }

  count(): number {
    return this.cases.length;
  }
}
