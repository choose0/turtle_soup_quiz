import { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  EyeOff,
  Filter,
  Lock,
  PenLine,
  ScrollText,
  Star,
} from 'lucide-react';
import type { QAEntry, SecretNotice } from '@shared/types';
import { StampBadge } from './StampBadge';

interface NotebookTabsProps {
  roomCode: string;
  currentRound: number;
  publicQA: QAEntry[];
  secretNotices: SecretNotice[];
  secretEntries: QAEntry[];
  myPlayerId: string | null;
  forcedTab?: 'public' | 'secret';
}

type TimelineItem =
  | { kind: 'qa'; createdAt: number; data: QAEntry }
  | { kind: 'notice'; createdAt: number; data: SecretNotice };

function formatTime(ts: number): string {
  const date = new Date(ts);
  return date.toLocaleTimeString('ko-KR', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

export function NotebookTabs({
  roomCode,
  currentRound,
  publicQA,
  secretNotices,
  secretEntries,
  myPlayerId,
  forcedTab,
}: NotebookTabsProps) {
  const [internalTab, setInternalTab] = useState<'public' | 'secret'>('public');
  const activeTab = forcedTab ?? internalTab;
  const [keyClueOnly, setKeyClueOnly] = useState(false);

  const storageKey = `turtle-soup-memo:${roomCode}:r${currentRound}`;
  const [memo, setMemo] = useState('');
  const publicListRef = useRef<HTMLDivElement | null>(null);
  const prevCountRef = useRef(0);

  // Load scratchpad memo per room+round
  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(storageKey);
      setMemo(saved ?? '');
    } catch {
      setMemo('');
    }
  }, [storageKey]);

  const handleMemoChange = (value: string) => {
    setMemo(value);
    try {
      window.localStorage.setItem(storageKey, value);
    } catch {
      // ignore storage quota failures
    }
  };

  const timeline = useMemo<TimelineItem[]>(() => {
    const qaItems: TimelineItem[] = publicQA
      .filter((entry) => !keyClueOnly || entry.isKeyClue)
      .map((data) => ({
        kind: 'qa',
        createdAt: data.createdAt,
        data,
      }));

    const noticeItems: TimelineItem[] = keyClueOnly
      ? []
      : secretNotices.map((data) => ({
          kind: 'notice',
          createdAt: data.createdAt,
          data,
        }));

    return [...qaItems, ...noticeItems].sort((a, b) => b.createdAt - a.createdAt);
  }, [publicQA, secretNotices, keyClueOnly]);

  const sortedSecretEntries = useMemo(
    () => [...secretEntries].sort((a, b) => b.createdAt - a.createdAt),
    [secretEntries]
  );

  const keyClueCount = useMemo(
    () => publicQA.filter((q) => q.isKeyClue).length,
    [publicQA]
  );

  // Auto-scroll to top when a new public entry or secret notice arrives (newest-first)
  useEffect(() => {
    const total = publicQA.length + secretNotices.length;
    if (total > prevCountRef.current && activeTab === 'public') {
      publicListRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
    }
    prevCountRef.current = total;
  }, [publicQA.length, secretNotices.length, activeTab]);

  return (
    <section className="parchment-panel rounded-md flex flex-col min-h-[380px] lg:min-h-[540px] overflow-hidden">
      {/* Tab Header */}
      {!forcedTab ? (
        <div className="flex flex-wrap items-center justify-between gap-2 px-3 pt-3 pb-2 bg-[#EDE2C6]/90 border-b border-antique-gold/35">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setInternalTab('public')}
              className={`inline-flex items-center gap-1.5 px-4 py-2.5 rounded-t-md text-sm md:text-base font-serif font-bold border transition ${
                activeTab === 'public'
                  ? 'bg-parchment text-ink border-antique-gold/60 border-b-parchment shadow-sm -mb-[9px] pb-[11px]'
                  : 'bg-walnut/[0.06] text-ink/65 border-transparent hover:text-ink hover:bg-walnut/10'
              }`}
            >
              <BookOpen className="w-4 h-4 text-antique-gold" />
              공용 사건 수첩
              <span className="ml-0.5 text-xs font-sans font-semibold px-2 py-0.5 rounded-full bg-ink/10 text-ink/75 tabular-nums">
                {publicQA.length}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setInternalTab('secret')}
              className={`inline-flex items-center gap-1.5 px-4 py-2.5 rounded-t-md text-sm md:text-base font-serif font-bold border transition ${
                activeTab === 'secret'
                  ? 'bg-parchment text-ink border-antique-gold/60 border-b-parchment shadow-sm -mb-[9px] pb-[11px]'
                  : 'bg-walnut/[0.06] text-ink/65 border-transparent hover:text-ink hover:bg-walnut/10'
              }`}
            >
              <Lock className="w-4 h-4 text-burgundy" />
              개인 비밀 수첩
              {secretEntries.length > 0 && (
                <span className="ml-0.5 text-xs font-sans font-semibold px-2 py-0.5 rounded-full bg-burgundy/15 text-burgundy tabular-nums">
                  {secretEntries.length}
                </span>
              )}
            </button>
          </div>

          {/* Key Clue Filter Toggle (Public tab only) */}
          {activeTab === 'public' && (
            <button
              type="button"
              onClick={() => setKeyClueOnly((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium border transition ${
                keyClueOnly
                  ? 'bg-antique-gold/25 border-antique-gold text-[#6c510a] font-semibold'
                  : 'bg-white/40 border-ink/20 text-ink/70 hover:bg-white/70'
              }`}
            >
              <Filter className="w-3 h-3" />
              핵심 단서만
              <span className="tabular-nums opacity-80">({keyClueCount})</span>
            </button>
          )}
        </div>
      ) : activeTab === 'public' ? (
        <div className="flex items-center justify-between gap-2 px-4 py-2.5 bg-[#EDE2C6]/90 border-b border-antique-gold/35">
          <span className="inline-flex items-center gap-1.5 font-serif font-bold text-sm text-ink">
            <BookOpen className="w-4 h-4 text-antique-gold" />
            공용 사건 수첩 ({publicQA.length})
          </span>
          <button
            type="button"
            onClick={() => setKeyClueOnly((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium border transition ${
              keyClueOnly
                ? 'bg-antique-gold/25 border-antique-gold text-[#6c510a] font-semibold'
                : 'bg-white/40 border-ink/20 text-ink/70 hover:bg-white/70'
            }`}
          >
            <Filter className="w-3 h-3" />
            핵심 단서만
            <span className="tabular-nums opacity-80">({keyClueCount})</span>
          </button>
        </div>
      ) : null}

      {/* Body */}
      {activeTab === 'public' ? (
        <div
          ref={publicListRef}
          className="flex-1 overflow-y-auto antique-scroll p-3.5 md:p-4 space-y-3 max-h-[64vh] lg:max-h-[620px]"
        >
          {timeline.length === 0 ? (
            <div className="h-full min-h-[240px] flex flex-col items-center justify-center text-center text-ink/55 px-4">
              <ScrollText className="w-10 h-10 mb-3 text-antique-gold/60" />
              <p className="font-serif text-lg font-semibold text-ink/80">
                {keyClueOnly
                  ? '아직 표시할 핵심 단서가 없습니다.'
                  : '사건 수첩이 아직 비어 있습니다.'}
              </p>
              <p className="text-sm mt-1.5">
                {keyClueOnly
                  ? '필터를 해제하면 모든 질문 기록을 볼 수 있습니다.'
                  : '첫 번째 질문을 던져 안개 속 진실의 실마리를 찾아보세요.'}
              </p>
            </div>
          ) : (
            timeline.map((item) => {
              if (item.kind === 'notice') {
                return (
                  <div
                    key={`notice-${item.data.id}`}
                    className="flex items-center gap-2.5 px-4 py-2.5 rounded-md bg-walnut/[0.06] border border-dashed border-burgundy/35 text-sm text-ink/80 italic animate-fade-up"
                  >
                    <EyeOff className="w-4 h-4 text-burgundy shrink-0" />
                    <span className="flex-1">
                      <strong className="not-italic text-ink font-semibold">
                        {item.data.playerNickname}
                      </strong>{' '}
                      탐정이 비밀리에 단서를 조사했습니다.
                    </span>
                    <span className="text-xs not-italic text-ink/50 tabular-nums shrink-0">
                      {formatTime(item.data.createdAt)}
                    </span>
                  </div>
                );
              }

              const entry = item.data;
              const isMine = entry.playerId === myPlayerId;
              return (
                <article
                  key={`qa-${entry.id}`}
                  className={`rounded-md p-3.5 transition-all animate-fade-up ${
                    entry.isKeyClue
                      ? 'bg-[#fff8e1] border border-antique-gold animate-key-clue'
                      : 'parchment-card'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2 mb-1.5">
                        <span
                          className={`text-sm font-bold ${
                            isMine ? 'text-burgundy' : 'text-ink'
                          }`}
                        >
                          {entry.playerNickname}
                        </span>
                        <span className="text-xs text-ink/50 tabular-nums">
                          {formatTime(entry.createdAt)}
                        </span>
                        {entry.isKeyClue && (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-antique-gold text-walnut text-xs font-bold shadow-sm">
                            <Star className="w-3 h-3 fill-walnut" />
                            핵심 단서
                          </span>
                        )}
                      </div>
                      <p className="text-base md:text-[17px] font-medium text-ink leading-relaxed break-words">
                        Q. {entry.question}
                      </p>
                    </div>
                    <StampBadge verdict={entry.verdict} size="md" animate />
                  </div>

                  {entry.comment && (
                    <div className="mt-3 pt-2.5 border-t border-ink/10 flex items-start gap-2.5">
                      <span className="text-xs font-serif font-bold text-antique-gold bg-walnut text-parchment px-2 py-0.5 rounded shrink-0 mt-0.5">
                        사회자
                      </span>
                      <p className="text-sm md:text-base font-serif text-ink/90 leading-relaxed">
                        {entry.comment}
                      </p>
                    </div>
                  )}
                </article>
              );
            })
          )}
        </div>
      ) : (
        <div className="flex-1 flex flex-col gap-4 p-3.5 md:p-4 overflow-y-auto antique-scroll max-h-[64vh] lg:max-h-[620px]">
          {/* Secret QA section */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <h4 className="font-serif font-bold text-base text-burgundy flex items-center gap-1.5">
                <Lock className="w-4 h-4" />
                나의 비밀 질문 기록
              </h4>
              <span className="text-xs text-ink/60">나에게만 보입니다</span>
            </div>

            {sortedSecretEntries.length === 0 ? (
              <div className="rounded-md border border-dashed border-ink/25 bg-[#EDE2C6]/50 p-4 text-center text-sm text-ink/65 leading-relaxed">
                아직 사용한 비밀 질문이 없습니다.
                <br />
                힌트 코인을 소모해 다른 탐정 몰래 결정적 단서를 캐내 보세요.
              </div>
            ) : (
              <div className="space-y-3">
                {sortedSecretEntries.map((entry) => (
                  <article
                    key={`secret-${entry.id}`}
                    className={`rounded-md p-3.5 border-2 border-dashed ${
                      entry.isKeyClue
                        ? 'bg-[#fff7df] border-antique-gold animate-key-clue'
                        : 'bg-[#fdf6f4] border-burgundy/40'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5 mb-1.5">
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-burgundy text-parchment text-xs font-bold">
                            <Lock className="w-3 h-3" />
                            비밀
                          </span>
                          <span className="text-xs text-ink/50 tabular-nums">
                            {formatTime(entry.createdAt)}
                          </span>
                          {entry.isKeyClue && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-antique-gold text-walnut text-xs font-bold">
                              <Star className="w-3 h-3 fill-walnut" />
                              핵심 단서
                            </span>
                          )}
                        </div>
                        <p className="text-base font-medium text-ink leading-relaxed break-words">
                          Q. {entry.question}
                        </p>
                      </div>
                      <StampBadge verdict={entry.verdict} size="md" animate />
                    </div>
                    {entry.comment && (
                      <div className="mt-2.5 pt-2 border-t border-burgundy/15 flex items-start gap-2">
                        <span className="text-xs font-serif font-bold bg-burgundy text-parchment px-2 py-0.5 rounded shrink-0 mt-0.5">
                          밀담
                        </span>
                        <p className="text-sm md:text-base font-serif text-ink/90 leading-relaxed">
                          {entry.comment}
                        </p>
                      </div>
                    )}
                  </article>
                ))}
              </div>
            )}
          </div>

          <div className="brass-divider" />

          {/* Local Freeform Scratchpad */}
          <div className="flex-1 flex flex-col min-h-[160px]">
            <div className="flex items-center justify-between mb-1.5">
              <label
                htmlFor="secret-memo"
                className="font-serif font-bold text-base text-ink flex items-center gap-1.5"
              >
                <PenLine className="w-4 h-4 text-antique-gold" />
                자유 추리 메모장
              </label>
              <span className="text-xs text-ink/55">브라우저에 자동 저장</span>
            </div>
            <textarea
              id="secret-memo"
              value={memo}
              onChange={(e) => handleMemoChange(e.target.value)}
              placeholder="떠오르는 가설, 모순되는 단서, 의심스러운 인물 등을 자유롭게 메모하세요..."
              className="flex-1 w-full min-h-[140px] rounded-md border border-ink/25 parchment-ruled px-4 py-2 text-base text-ink placeholder:text-ink/40 leading-8 focus:outline-none focus:ring-2 focus:ring-antique-gold/60 resize-y"
            />
          </div>
        </div>
      )}
    </section>
  );
}
