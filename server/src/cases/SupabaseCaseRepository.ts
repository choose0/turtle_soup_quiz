import type {
  CaseItem,
  Difficulty,
  DifficultyPool,
} from '../../../shared/types.js';
import {
  JsonCaseRepository,
  type CaseRepository,
} from './CaseRepository.js';

export type CaseSource = 'supabase' | 'local-json';
export type CaseOriginTag = 'curated' | 'ai' | 'custom';

interface SupabaseCaseRow {
  id?: unknown;
  title?: unknown;
  difficulty?: unknown;
  base_points?: unknown;
  theme?: unknown;
  problem_text?: unknown;
  truth_text?: unknown;
  required_truth_points?: unknown;
  faq_guidelines?: unknown;
  play_count?: unknown;
}

function shuffleArray<T>(items: T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function parseStringArray(raw: unknown): string[] | null {
  if (Array.isArray(raw)) {
    return raw.map(String);
  }
  if (typeof raw === 'string') {
    try {
      const parsed: unknown = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed.map(String);
      }
    } catch {
      return null;
    }
  }
  return null;
}

function mapRowToEntry(
  raw: unknown
): { item: CaseItem; playCount: number } | null {
  if (!raw || typeof raw !== 'object') return null;
  const row = raw as SupabaseCaseRow;
  const difficulty = row.difficulty;
  if (
    typeof row.id !== 'string' ||
    typeof row.title !== 'string' ||
    (difficulty !== 'EASY' &&
      difficulty !== 'NORMAL' &&
      difficulty !== 'HARD') ||
    typeof row.base_points !== 'number' ||
    typeof row.problem_text !== 'string' ||
    typeof row.truth_text !== 'string'
  ) {
    return null;
  }

  const requiredTruthPoints = parseStringArray(row.required_truth_points);
  const faqGuidelines = parseStringArray(row.faq_guidelines);
  if (!requiredTruthPoints || !faqGuidelines) {
    return null;
  }

  const playCount =
    typeof row.play_count === 'number' &&
    Number.isFinite(row.play_count) &&
    row.play_count >= 0
      ? Math.floor(row.play_count)
      : 0;

  return {
    item: {
      id: row.id,
      title: row.title,
      difficulty: difficulty as Difficulty,
      basePoints: row.base_points,
      theme: typeof row.theme === 'string' ? row.theme : '미스터리',
      problemText: row.problem_text,
      truthText: row.truth_text,
      requiredTruthPoints,
      faqGuidelines,
    },
    playCount,
  };
}

/**
 * Supabase PostgREST-backed CaseRepository using native fetch (zero extra deps).
 * Caches loaded cases in memory and falls back cleanly to JsonCaseRepository on failure.
 */
export class SupabaseCaseRepository implements CaseRepository {
  private cases: CaseItem[] = [];
  private byId = new Map<string, CaseItem>();
  private playCounts = new Map<string, number>();
  private source: CaseSource = 'local-json';

  constructor(
    private readonly supabaseUrl: string,
    private readonly serviceRoleKey: string
  ) {}

  private populateCache(
    entries: Array<{ item: CaseItem; playCount: number }>
  ): void {
    this.cases = entries.map((e) => e.item);
    this.byId = new Map(this.cases.map((item) => [item.id, item]));
    this.playCounts = new Map(entries.map((e) => [e.item.id, e.playCount]));
  }

  private sortByPlayCountWithShuffle(items: CaseItem[]): CaseItem[] {
    // Group by playCount so cases with fewer plays come first,
    // while shuffling within the same playCount tier for variety.
    const buckets = new Map<number, CaseItem[]>();
    for (const item of items) {
      const count = this.playCounts.get(item.id) ?? 0;
      let bucket = buckets.get(count);
      if (!bucket) {
        bucket = [];
        buckets.set(count, bucket);
      }
      bucket.push(item);
    }

    const sortedCounts = Array.from(buckets.keys()).sort((a, b) => a - b);
    const result: CaseItem[] = [];
    for (const count of sortedCounts) {
      result.push(...shuffleArray(buckets.get(count)!));
    }
    return result;
  }

  private fallbackToLocal(reason: string): CaseSource {
    console.warn(
      `[Cases] Supabase load failed (${reason}). Falling back to local cases.json.`
    );
    const localRepo = new JsonCaseRepository();
    this.populateCache(
      localRepo.getAll().map((item) => ({ item, playCount: 0 }))
    );
    this.source = 'local-json';
    return this.source;
  }

  public getSource(): CaseSource {
    return this.source;
  }

  public async load(): Promise<CaseSource> {
    if (!this.supabaseUrl || !this.serviceRoleKey) {
      return this.fallbackToLocal('missing SUPABASE_URL or key');
    }

    try {
      const endpoint = `${this.supabaseUrl}/rest/v1/cases?select=*`;
      const response = await fetch(endpoint, {
        method: 'GET',
        headers: {
          apikey: this.serviceRoleKey,
          Authorization: `Bearer ${this.serviceRoleKey}`,
          Accept: 'application/json',
        },
        signal: AbortSignal.timeout(8000),
      });

      if (!response.ok) {
        return this.fallbackToLocal(`HTTP ${response.status}`);
      }

      const raw: unknown = await response.json();
      if (!Array.isArray(raw)) {
        return this.fallbackToLocal('unexpected non-array response');
      }

      const validEntries = raw
        .map((row) => mapRowToEntry(row))
        .filter(
          (entry): entry is { item: CaseItem; playCount: number } =>
            entry !== null
        );

      if (validEntries.length === 0) {
        return this.fallbackToLocal('cases table returned 0 valid rows');
      }

      this.populateCache(validEntries);
      this.source = 'supabase';
      console.log(
        `[Cases] Loaded ${validEntries.length} cases from Supabase (${this.supabaseUrl}).`
      );
      return this.source;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      return this.fallbackToLocal(msg);
    }
  }

  public async saveCase(
    item: CaseItem,
    source: CaseOriginTag = 'ai'
  ): Promise<boolean> {
    if (!this.supabaseUrl || !this.serviceRoleKey) {
      return false;
    }

    try {
      const endpoint = `${this.supabaseUrl}/rest/v1/cases`;
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: {
          apikey: this.serviceRoleKey,
          Authorization: `Bearer ${this.serviceRoleKey}`,
          'Content-Type': 'application/json',
          Prefer: 'resolution=ignore-duplicates,return=minimal',
        },
        body: JSON.stringify({
          id: item.id,
          title: item.title,
          difficulty: item.difficulty,
          base_points: item.basePoints,
          theme: item.theme,
          problem_text: item.problemText,
          truth_text: item.truthText,
          required_truth_points: item.requiredTruthPoints,
          faq_guidelines: item.faqGuidelines,
          source,
        }),
        signal: AbortSignal.timeout(8000),
      });

      if (!response.ok) {
        console.warn(
          `[Cases] Supabase saveCase failed for ${item.id}: HTTP ${response.status}`
        );
        return false;
      }

      if (!this.byId.has(item.id)) {
        this.cases.push(item);
        this.byId.set(item.id, item);
        this.playCounts.set(item.id, 0);
      }
      return true;
    } catch (err) {
      console.warn(
        `[Cases] Supabase saveCase error for ${item.id}:`,
        err instanceof Error ? err.message : String(err)
      );
      return false;
    }
  }

  public recordPlay(id: string): void {
    // Optimistically update local cache so subsequent selections immediately
    // deprioritize this case even before the async RPC finishes.
    const nextLocal = (this.playCounts.get(id) ?? 0) + 1;
    this.playCounts.set(id, nextLocal);

    if (this.source !== 'supabase' || !this.supabaseUrl || !this.serviceRoleKey) {
      return;
    }

    const endpoint = `${this.supabaseUrl}/rest/v1/rpc/increment_case_play_count`;
    void fetch(endpoint, {
      method: 'POST',
      headers: {
        apikey: this.serviceRoleKey,
        Authorization: `Bearer ${this.serviceRoleKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ target_id: id }),
      signal: AbortSignal.timeout(6000),
    })
      .then(async (response) => {
        if (!response.ok) {
          console.warn(
            `[Cases] recordPlay failed for ${id}: HTTP ${response.status}`
          );
          return;
        }
        const serverCount: unknown = await response.json();
        if (typeof serverCount === 'number' && Number.isFinite(serverCount)) {
          this.playCounts.set(id, Math.max(0, Math.floor(serverCount)));
        }
      })
      .catch((err) => {
        console.warn(
          `[Cases] recordPlay error for ${id}:`,
          err instanceof Error ? err.message : String(err)
        );
      });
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

    const fresh = this.sortByPlayCountWithShuffle(
      sourcePool.filter((item) => !excluded.has(item.id))
    );
    const selected: CaseItem[] = fresh.slice(0, safeCount);

    if (selected.length < safeCount) {
      const usedIds = new Set(selected.map((c) => c.id));
      const samePoolRemainder = this.sortByPlayCountWithShuffle(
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
      const globalRemainder = this.sortByPlayCountWithShuffle(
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
