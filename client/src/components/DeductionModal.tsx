import { useEffect, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Feather,
  Loader2,
  Scale,
  X,
  XCircle,
} from 'lucide-react';
import { WRONG_DEDUCTION_PENALTY, type DeductionResult } from '@shared/types';

interface DeductionHistoryItem {
  id: string;
  answer: string;
  submittedAt: number;
  isCorrect?: boolean;
  feedback?: string;
  matchedPoints?: string[];
}

interface DeductionModalProps {
  isOpen: boolean;
  onClose: () => void;
  roomCode: string;
  currentRound: number;
  deductionsLeft: number;
  maxDeductions: number;
  wrongCount: number;
  isJudging: boolean;
  lastResult: DeductionResult | null;
  myPlayerId: string | null;
  onSubmit: (answer: string) => Promise<{ ok: boolean; error?: string }>;
  onClearFeedback: () => void;
}

export function DeductionModal({
  isOpen,
  onClose,
  roomCode,
  currentRound,
  deductionsLeft,
  maxDeductions,
  wrongCount,
  isJudging,
  lastResult,
  myPlayerId,
  onSubmit,
  onClearFeedback,
}: DeductionModalProps) {
  const draftKey = `tsq-deduction-draft-${roomCode}-r${currentRound}`;
  const historyKey = `tsq-deduction-history-${roomCode}-r${currentRound}`;
  const [answer, setAnswer] = useState(() => {
    try {
      return window.localStorage.getItem(draftKey) ?? '';
    } catch {
      return '';
    }
  });
  const [history, setHistory] = useState<DeductionHistoryItem[]>(() => {
    try {
      const raw = window.localStorage.getItem(historyKey);
      return raw ? (JSON.parse(raw) as DeductionHistoryItem[]) : [];
    } catch {
      return [];
    }
  });
  const [submitting, setSubmitting] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  const myResult = lastResult && lastResult.playerId === myPlayerId ? lastResult : null;

  const persistHistory = (next: DeductionHistoryItem[]) => {
    setHistory(next);
    try {
      window.localStorage.setItem(historyKey, JSON.stringify(next));
    } catch {
      // ignore storage quota errors
    }
  };

  // Sync draft & history when roomCode or round changes
  useEffect(() => {
    try {
      setAnswer(window.localStorage.getItem(draftKey) ?? '');
    } catch {
      setAnswer('');
    }
    try {
      const raw = window.localStorage.getItem(historyKey);
      setHistory(raw ? (JSON.parse(raw) as DeductionHistoryItem[]) : []);
    } catch {
      setHistory([]);
    }
  }, [draftKey, historyKey]);

  // Attach latest verdict feedback to the most recent pending history item
  useEffect(() => {
    if (!myResult) return;
    setHistory((prev) => {
      if (prev.length === 0) return prev;
      const lastIdx = prev.length - 1;
      const target = prev[lastIdx];
      if (
        target.isCorrect !== undefined &&
        target.feedback === myResult.feedback
      ) {
        return prev;
      }
      const updated = [...prev];
      updated[lastIdx] = {
        ...target,
        isCorrect: myResult.isCorrect,
        feedback: myResult.feedback,
        matchedPoints: myResult.matchedPoints,
      };
      try {
        window.localStorage.setItem(historyKey, JSON.stringify(updated));
      } catch {
        // ignore
      }
      return updated;
    });
  }, [myResult, historyKey]);

  useEffect(() => {
    if (isOpen) {
      setLocalError(null);
      try {
        const saved = window.localStorage.getItem(draftKey);
        if (saved !== null) {
          setAnswer(saved);
        }
      } catch {
        // ignore
      }
    } else {
      setSubmitting(false);
    }
  }, [isOpen, draftKey]);

  const handleAnswerChange = (val: string) => {
    setAnswer(val);
    try {
      window.localStorage.setItem(draftKey, val);
    } catch {
      // ignore storage quota errors
    }
  };

  if (!isOpen) return null;

  const busy = submitting || isJudging;
  const canSubmit = deductionsLeft > 0 && !busy && !myResult?.isCorrect;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = answer.trim();
    if (trimmed.length < 5) {
      setLocalError('사건의 진상을 최소 5자 이상 구체적으로 작성해 주세요.');
      return;
    }
    setLocalError(null);
    onClearFeedback();
    setSubmitting(true);
    const res = await onSubmit(trimmed);
    setSubmitting(false);
    if (!res.ok && res.error) {
      setLocalError(res.error);
    } else if (res.ok) {
      persistHistory([
        ...history,
        {
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          answer: trimmed,
          submittedAt: Date.now(),
        },
      ]);
      setAnswer('');
      try {
        window.localStorage.removeItem(draftKey);
      } catch {
        // ignore
      }
    }
  };

  const handleClose = () => {
    if (busy) return;
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="deduction-modal-title"
      onClick={handleClose}
    >
      <div
        className="parchment-panel dossier-frame w-full max-w-xl rounded-md p-6 md:p-7 text-ink animate-fade-up max-h-[90vh] overflow-y-auto antique-scroll"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 mb-4">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-full wax-seal flex items-center justify-center text-parchment shrink-0">
              <Scale className="w-5 h-5" />
            </div>
            <div>
              <h2
                id="deduction-modal-title"
                className="font-serif text-2xl md:text-[26px] font-bold text-ink tracking-tight"
              >
                진상 선언
              </h2>
              <p className="text-sm text-ink/75 mt-0.5">
                내 턴이 아니어도 언제든 사건의 전말을 선언할 수 있습니다.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleClose}
            disabled={busy}
            className="p-1.5 rounded hover:bg-walnut/10 text-ink/70 hover:text-ink transition disabled:opacity-40"
            aria-label="닫기"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="brass-divider mb-4" />

        {/* Attempts & Penalty Warning */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded bg-[#EDE2C6]/80 border border-antique-gold/40 px-4 py-3 mb-4 text-sm">
          <div className="flex items-center gap-2 font-medium">
            <AlertTriangle
              className={`w-4 h-4 shrink-0 ${
                deductionsLeft <= 1 ? 'text-burgundy' : 'text-antique-gold'
              }`}
            />
            <span>
              남은 도전 횟수:{' '}
              <strong
                className={`font-serif text-lg ${
                  deductionsLeft <= 1 ? 'text-burgundy' : 'text-ink'
                }`}
              >
                {deductionsLeft}
              </strong>
              <span className="text-ink/60"> / {maxDeductions}회</span>
            </span>
          </div>
          <div className="text-sm text-burgundy font-semibold">
            오답 시 -{WRONG_DEDUCTION_PENALTY}pt (현재 오답 {wrongCount}회)
          </div>
        </div>

        {/* Inline Verdict Feedback */}
        {myResult && (
          <div
            className={`rounded-md p-4 mb-4 border-2 animate-fade-up ${
              myResult.isCorrect
                ? 'bg-forest-green/10 border-forest-green/60 text-forest-green'
                : 'bg-burgundy/10 border-burgundy/55 text-burgundy'
            }`}
          >
            <div className="flex items-center gap-2 font-serif font-bold text-base mb-1.5">
              {myResult.isCorrect ? (
                <>
                  <CheckCircle2 className="w-5 h-5 shrink-0" />
                  <span>정답일세! {myResult.solveRank}등으로 진상을 밝혀냈군!</span>
                </>
              ) : (
                <>
                  <XCircle className="w-5 h-5 shrink-0" />
                  <span>아직 진상과는 거리가 있네... (남은 도전 {myResult.deductionsLeft}회)</span>
                </>
              )}
            </div>
            <p className="text-base text-ink leading-relaxed">{myResult.feedback}</p>
            {myResult.matchedPoints.length > 0 && (
              <div className="mt-2.5 pt-2.5 border-t border-ink/15">
                <p className="text-sm font-semibold text-ink/80 mb-1">인정된 핵심 요소</p>
                <ul className="space-y-1 text-sm text-ink">
                  {myResult.matchedPoints.map((pt, idx) => (
                    <li key={idx} className="flex items-start gap-1.5">
                      <span className="text-forest-green font-bold">✓</span>
                      <span>{pt}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {myResult.isCorrect && myResult.pointsEarned !== null && (
              <div className="mt-3 text-xs font-semibold text-forest-green">
                예상 획득 추리 포인트: +{myResult.pointsEarned} pt (라운드 종료 시 미사용 코인 보너스 반영)
              </div>
            )}
          </div>
        )}

        {/* Form */}
        {!myResult?.isCorrect ? (
          <form onSubmit={handleSubmit} className="space-y-3">
            <div>
              <label
                htmlFor="deduction-textarea"
                className="block font-serif text-base font-semibold text-ink mb-1.5"
              >
                당신의 최종 추리를 서술하시오
              </label>
              <textarea
                id="deduction-textarea"
                value={answer}
                onChange={(e) => handleAnswerChange(e.target.value)}
                disabled={!canSubmit}
                rows={4}
                maxLength={600}
                placeholder="예: 주인공은 바다거북스프를 먹어본 적이 없다는 사실을 깨닫고, 과거 난파 당시 동료들이 자신에게 먹인 것이..."
                className="w-full rounded-md border border-ink/25 bg-[#fffdf7] px-4 py-3 text-base text-ink placeholder:text-ink/40 focus:outline-none focus:ring-2 focus:ring-antique-gold/60 focus:border-antique-gold disabled:bg-[#EDE2C6]/60 disabled:cursor-not-allowed resize-none leading-relaxed"
              />
              <div className="flex flex-wrap items-center justify-between gap-1 text-xs text-ink/60 mt-1">
                <span>창을 닫아도 작성 중인 내용은 임시 저장됩니다.</span>
                <span className="tabular-nums">{answer.length} / 600</span>
              </div>
            </div>

            {localError && (
              <p className="text-xs text-burgundy font-medium flex items-center gap-1.5">
                <XCircle className="w-3.5 h-3.5 shrink-0" />
                {localError}
              </p>
            )}

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={handleClose}
                disabled={busy}
                className="px-4 py-2.5 rounded border border-ink/25 text-base font-medium text-ink/80 hover:bg-ink/5 transition disabled:opacity-40"
              >
                {myResult ? '닫고 계속 조사' : '취소'}
              </button>
              <button
                type="submit"
                disabled={!canSubmit}
                className="inline-flex items-center gap-2 px-6 py-2.5 rounded wax-seal text-parchment font-serif font-bold text-base hover:brightness-110 active:scale-[0.98] transition disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {busy ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    사회자 채점 중...
                  </>
                ) : (
                  <>
                    <Feather className="w-4 h-4" />
                    진상 선언 제출
                  </>
                )}
              </button>
            </div>
          </form>
        ) : (
          <div className="flex justify-end pt-2">
            <button
              type="button"
              onClick={handleClose}
              className="px-5 py-2 rounded bg-forest-green text-parchment font-serif font-bold text-sm hover:brightness-110 transition"
            >
              관전 모드로 이동
            </button>
          </div>
        )}
        {/* Previous Deduction Attempts History */}
        {history.length > 0 && (
          <div className="mt-5 pt-4 border-t border-ink/15 space-y-2.5">
            <p className="font-serif text-sm font-bold text-ink/80">
              이번 라운드 내 진상 선언 기록 ({history.length}회)
            </p>
            <div className="space-y-2 max-h-48 overflow-y-auto antique-scroll pr-1">
              {[...history].reverse().map((item, idx) => {
                const attemptNo = history.length - idx;
                return (
                  <div
                    key={item.id}
                    className={`rounded-md p-3 border text-xs sm:text-sm space-y-1 ${
                      item.isCorrect === true
                        ? 'bg-forest-green/10 border-forest-green/45'
                        : item.isCorrect === false
                        ? 'bg-burgundy/5 border-burgundy/35'
                        : 'bg-[#EDE2C6]/65 border-ink/15'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-serif font-bold text-ink/80">
                        {attemptNo}차 선언
                      </span>
                      <span
                        className={`text-[11px] font-bold px-2 py-0.5 rounded-full ${
                          item.isCorrect === true
                            ? 'bg-forest-green text-parchment'
                            : item.isCorrect === false
                            ? 'bg-burgundy text-parchment'
                            : 'bg-antique-gold/25 text-[#6d4f0a]'
                        }`}
                      >
                        {item.isCorrect === true
                          ? '정답'
                          : item.isCorrect === false
                          ? '오답'
                          : '판정 대기'}
                      </span>
                    </div>
                    <p className="text-ink leading-relaxed whitespace-pre-wrap break-words">
                      {item.answer}
                    </p>
                    {item.feedback && (
                      <p className="text-xs text-ink/70 pt-1 border-t border-ink/10">
                        {item.feedback}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
