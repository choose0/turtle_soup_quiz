import { useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Award,
  CheckCircle2,
  MailOpen,
  ScrollText,
  Trophy,
  XCircle,
} from 'lucide-react';
import type { RoundEndPayload } from '@shared/types';

interface RoundEndPageProps {
  roundEnd: RoundEndPayload;
  isHost: boolean;
  myPlayerId: string | null;
  onNextRound: () => Promise<{ ok: boolean; error?: string }>;
}

const REASON_LABELS: Record<RoundEndPayload['reason'], { label: string; className: string }> = {
  ALL_SOLVED: {
    label: '전원 진상 해명 완료',
    className: 'bg-forest-green/20 text-forest-green border-forest-green/45',
  },
  ALL_EXHAUSTED: {
    label: '전원 도전 횟수 소진',
    className: 'bg-burgundy/15 text-burgundy border-burgundy/40',
  },
  HOST_FORCED: {
    label: '방장 강제 종료',
    className: 'bg-slate-clue/15 text-slate-clue border-slate-clue/40',
  },
};

export function RoundEndPage({
  roundEnd,
  isHost,
  myPlayerId,
  onNextRound,
}: RoundEndPageProps) {
  const [advancing, setAdvancing] = useState(false);

  const isLastRound = roundEnd.round >= roundEnd.totalRounds;
  const reasonMeta = REASON_LABELS[roundEnd.reason];

  const handleNext = async () => {
    if (advancing) return;
    setAdvancing(true);
    await onNextRound();
    setAdvancing(false);
  };

  return (
    <div className="min-h-screen px-4 pb-10 md:pb-12 safe-pt-lg safe-pb flex flex-col items-center">
      <div className="w-full max-w-4xl space-y-6">
        {/* Dramatic Heading Banner */}
        <header className="text-center space-y-2 animate-fade-up">
          <div className="inline-flex items-center justify-center w-14 h-14 rounded-full wax-seal border-2 border-antique-gold/60 mb-1">
            <MailOpen className="w-7 h-7 text-parchment" />
          </div>
          <p className="text-xs font-serif uppercase tracking-[0.26em] text-antique-gold">
            Round {roundEnd.round} / {roundEnd.totalRounds} — Case Closed
          </p>
          <h1 className="font-serif text-2xl sm:text-3xl md:text-4xl font-bold text-parchment drop-shadow">
            “수수께끼는 모두 풀렸네!”
          </h1>
          <div className="pt-1">
            <span
              className={`inline-flex items-center px-3 py-1 rounded-full text-xs font-bold border bg-parchment ${reasonMeta.className}`}
            >
              {reasonMeta.label}
            </span>
          </div>
        </header>

        {/* Envelope Reveal Truth Card */}
        <section className="parchment-panel dossier-frame rounded-lg p-6 md:p-8 animate-envelope-reveal">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <div className="flex items-center gap-2 text-xs font-serif font-bold text-[#8a6a1c]">
              <ScrollText className="w-4 h-4 text-antique-gold" />
              사건 진상 전문
            </div>
            <span className="text-xs font-medium px-2.5 py-0.5 rounded-full bg-walnut/10 text-ink/75">
              기본 {roundEnd.caseItem.basePoints}pt
            </span>
          </div>

          <h2 className="font-serif text-2xl sm:text-3xl font-bold text-ink mb-3">
            {roundEnd.caseItem.title}
          </h2>

          <p className="text-sm sm:text-base text-ink/70 italic bg-[#EDE2C6]/70 rounded p-3.5 border-l-4 border-antique-gold/70 mb-4 leading-relaxed">
            {roundEnd.caseItem.problemText}
          </p>

          <div className="brass-divider my-4" />

          <p className="font-serif text-base sm:text-lg text-ink leading-9 whitespace-pre-line mb-6">
            {roundEnd.caseItem.truthText}
          </p>

          {/* Required Truth Points Checklist */}
          <div className="rounded-md bg-[#f8f3e5] border border-antique-gold/45 p-4 sm:p-5">
            <h3 className="font-serif text-base font-bold text-ink mb-3 flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4 text-forest-green" />
              필수 진상 핵심 포인트
            </h3>
            <ul className="space-y-2.5">
              {roundEnd.caseItem.requiredTruthPoints.map((pt, idx) => (
                <li key={idx} className="flex items-start gap-2.5 text-base text-ink/90">
                  <span className="w-6 h-6 rounded-full bg-forest-green/15 text-forest-green flex items-center justify-center text-xs font-bold shrink-0 mt-0.5">
                    {idx + 1}
                  </span>
                  <span className="leading-relaxed">{pt}</span>
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* Scoring Breakdown Table */}
        <section className="parchment-panel rounded-lg p-5 md:p-6 animate-fade-up">
          <div className="flex items-center justify-between mb-3">
            <h2 className="font-serif text-lg font-bold text-ink flex items-center gap-2">
              <Award className="w-5 h-5 text-antique-gold" />
              라운드 점수 정산표
            </h2>
            <span className="text-xs text-ink/60">추리 포인트</span>
          </div>

          <div className="brass-divider mb-4" />

          <div className="overflow-x-auto antique-scroll -mx-2 px-2">
            <table className="w-full text-base border-collapse min-w-[640px]">
              <thead>
                <tr className="border-b-2 border-ink/20 text-sm font-serif text-ink/75">
                  <th className="py-2.5 px-3 text-left whitespace-nowrap break-keep">탐정</th>
                  <th className="py-2.5 px-3 text-center whitespace-nowrap break-keep">결과</th>
                  <th className="py-2.5 px-3 text-right whitespace-nowrap break-keep">기본</th>
                  <th className="py-2.5 px-3 text-right whitespace-nowrap break-keep">오답 감점</th>
                  <th className="py-2.5 px-3 text-right whitespace-nowrap break-keep">선착순</th>
                  <th className="py-2.5 px-3 text-right whitespace-nowrap break-keep">남은 코인</th>
                  <th className="py-2.5 px-3 text-right whitespace-nowrap break-keep">라운드 합계</th>
                  <th className="py-2.5 px-3 text-right whitespace-nowrap break-keep">누적 총점</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ink/10">
                {roundEnd.summaries.map((s) => {
                  const isMe = s.playerId === myPlayerId;
                  return (
                    <tr
                      key={s.playerId}
                      className={isMe ? 'bg-antique-gold/10 font-medium' : 'hover:bg-walnut/[0.03]'}
                    >
                      <td className="py-2.5 px-3 font-bold text-ink whitespace-nowrap break-keep">
                        {s.nickname}
                        {isMe && (
                          <span className="ml-1.5 text-[10px] font-semibold px-1.5 py-0.5 rounded bg-burgundy/15 text-burgundy">
                            나
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-center whitespace-nowrap break-keep">
                        {s.solved ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-forest-green/15 text-forest-green text-xs font-bold">
                            <CheckCircle2 className="w-3 h-3" />
                            {s.solveRank ? `${s.solveRank}등` : '정답'}
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-burgundy/15 text-burgundy text-xs font-bold">
                            <XCircle className="w-3 h-3" />
                            실패
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-right tabular-nums text-ink/80 whitespace-nowrap break-keep">
                        {s.solved ? `${s.basePoints}` : '-'}
                      </td>
                      <td className="py-2.5 px-3 text-right tabular-nums text-burgundy whitespace-nowrap break-keep">
                        {s.wrongPenalty > 0 ? `-${s.wrongPenalty}` : '0'}
                      </td>
                      <td className="py-2.5 px-3 text-right tabular-nums text-forest-green whitespace-nowrap break-keep">
                        {s.rankBonus > 0 ? `+${s.rankBonus}` : '0'}
                      </td>
                      <td className="py-2.5 px-3 text-right tabular-nums text-[#8a6a1c] whitespace-nowrap break-keep">
                        {s.unusedCoinBonus > 0 ? `+${s.unusedCoinBonus}` : '0'}
                        {s.unusedCoins > 0 && (
                          <span className="text-[10px] text-ink/45 ml-0.5">({s.unusedCoins})</span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-right tabular-nums font-serif font-bold text-ink whitespace-nowrap break-keep">
                        +{s.roundPoints}pt
                      </td>
                      <td className="py-2.5 px-3 text-right tabular-nums font-serif font-bold text-[#7a5a0d] whitespace-nowrap break-keep">
                        {s.totalScore}pt
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>

        {/* Lie Disclosure Card (shown only when aiReliability < 100) */}
        {roundEnd.aiReliability < 100 && (
          <section className="parchment-panel rounded-lg p-5 md:p-6 border-burgundy/45 animate-fade-up">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <h2 className="font-serif text-lg font-bold text-ink flex items-center gap-2">
                <AlertTriangle className="w-5 h-5 text-burgundy" />
                사회자의 거짓말 기록
                <span className="text-xs font-sans font-bold px-2.5 py-0.5 rounded-full bg-burgundy/15 text-burgundy tabular-nums">
                  {roundEnd.liesDisclosed.length}건
                </span>
              </h2>
              <span className="text-xs font-medium text-ink/65">
                AI 신뢰도 {roundEnd.aiReliability}%
              </span>
            </div>

            <div className="brass-divider mb-4" />

            {roundEnd.liesDisclosed.length === 0 ? (
              <p className="text-sm sm:text-base font-serif text-ink/80 bg-[#f8f3e5] rounded-md border border-antique-gold/40 px-4 py-3.5">
                이번 라운드에서 사회자는 모든 질문에 진실만을 말했습니다.
              </p>
            ) : (
              <ul className="space-y-3">
                {roundEnd.liesDisclosed.map((lie) => {
                  const shownLabel = lie.shownVerdict === 'YES' ? '예 (YES)' : '아니오 (NO)';
                  const actualLabel = lie.actualVerdict === 'YES' ? '예 (YES)' : '아니오 (NO)';
                  return (
                    <li
                      key={lie.id}
                      className="rounded-md bg-[#fdf6f4] border border-burgundy/35 p-4 space-y-2"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0 flex-1">
                          <span className="text-xs font-bold text-ink/75">
                            {lie.playerNickname} 탐정의 질문
                          </span>
                          <p className="text-base font-bold text-ink mt-0.5 break-words">
                            Q. {lie.question}
                          </p>
                        </div>
                        <span className="inline-flex items-center justify-center px-2.5 py-1 rounded-sm border-2 border-double border-burgundy text-burgundy bg-burgundy/10 font-serif font-bold text-xs tracking-wider -rotate-3 shrink-0 select-none">
                          거짓
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 pt-1.5 border-t border-burgundy/15 text-xs sm:text-sm">
                        <span className="px-2.5 py-0.5 rounded bg-burgundy/15 text-burgundy font-semibold">
                          공개된 답: {shownLabel}
                        </span>
                        <span className="text-ink/50 font-bold">→</span>
                        <span className="px-2.5 py-0.5 rounded bg-forest-green/15 text-forest-green font-bold">
                          실제 진실: {actualLabel}
                        </span>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        )}

        {/* Action Button */}
        <div className="flex justify-center pt-1 pb-6">
          {isHost ? (
            <button
              type="button"
              onClick={handleNext}
              disabled={advancing}
              className="inline-flex items-center gap-2.5 px-8 py-3.5 rounded-md wax-seal border border-antique-gold/55 text-parchment font-serif font-bold text-base sm:text-lg hover:brightness-110 active:scale-[0.98] transition disabled:opacity-50"
            >
              {isLastRound ? (
                <>
                  <Trophy className="w-5 h-5 text-antique-gold" />
                  {advancing ? '시상식 준비 중...' : '최종 결과 보기'}
                </>
              ) : (
                <>
                  {advancing ? '다음 사건 봉투 개봉 중...' : '다음 라운드'}
                  <ArrowRight className="w-5 h-5 text-antique-gold" />
                </>
              )}
            </button>
          ) : (
            <div className="walnut-panel rounded-md px-6 py-3 text-sm font-serif text-parchment/85">
              방장이 {isLastRound ? '최종 시상식을' : '다음 라운드를'} 준비하는 중입니다...
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
