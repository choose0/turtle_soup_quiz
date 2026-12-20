import { useState } from 'react';
import { Crown, Home, Medal, RotateCcw, Sparkles, Trophy } from 'lucide-react';
import type { GameFinishedPayload, GameRankingEntry } from '@shared/types';

interface GameFinishedPageProps {
  gameFinished: GameFinishedPayload;
  isHost: boolean;
  myPlayerId: string | null;
  onRestartGame: () => Promise<{ ok: boolean; error?: string }>;
  onLeaveRoom: () => void;
}

const PODIUM_STYLE: Record<
  number,
  {
    cardClass: string;
    badgeClass: string;
    iconColor: string;
    heightClass: string;
    label: string;
  }
> = {
  1: {
    cardClass:
      'bg-gradient-to-b from-[#fff7dc] via-[#f4e4ad] to-[#e6c96c] border-2 border-[#c59b27] shadow-[0_12px_32px_rgba(197,155,39,0.4)]',
    badgeClass: 'bg-[#b38714] text-parchment',
    iconColor: 'text-[#b38714]',
    heightClass: 'md:min-h-[210px] md:-mt-4',
    label: '1st — 명탐정',
  },
  2: {
    cardClass:
      'bg-gradient-to-b from-[#f8f9fb] via-[#e6e9ef] to-[#cfd5df] border-2 border-[#8d96a6] shadow-[0_10px_24px_rgba(0,0,0,0.28)]',
    badgeClass: 'bg-[#6b7280] text-white',
    iconColor: 'text-[#5b6472]',
    heightClass: 'md:min-h-[184px]',
    label: '2nd — 수석 조수',
  },
  3: {
    cardClass:
      'bg-gradient-to-b from-[#f8eee3] via-[#e6ccb0] to-[#d0aa82] border-2 border-[#9e6f3d] shadow-[0_10px_24px_rgba(0,0,0,0.28)]',
    badgeClass: 'bg-[#8f5e2c] text-parchment',
    iconColor: 'text-[#8f5e2c]',
    heightClass: 'md:min-h-[168px]',
    label: '3rd — 견습 탐정',
  },
};

export function GameFinishedPage({
  gameFinished,
  isHost,
  myPlayerId,
  onRestartGame,
  onLeaveRoom,
}: GameFinishedPageProps) {
  const [restarting, setRestarting] = useState(false);

  const rankings = gameFinished.rankings;
  const top3 = rankings.slice(0, 3);

  // Order podium visually as 2nd - 1st - 3rd on desktop
  const podiumOrder: GameRankingEntry[] =
    top3.length === 3
      ? [top3[1], top3[0], top3[2]]
      : top3.length === 2
      ? [top3[1], top3[0]]
      : top3;

  const handleRestart = async () => {
    if (restarting) return;
    setRestarting(true);
    await onRestartGame();
    setRestarting(false);
  };

  return (
    <div className="min-h-screen px-4 pb-10 md:pb-12 safe-pt-lg safe-pb flex flex-col items-center">
      <div className="w-full max-w-4xl space-y-7">
        {/* Heading */}
        <header className="text-center space-y-2 animate-fade-up">
          <div className="inline-flex items-center justify-center w-16 h-16 rounded-full bg-gradient-to-br from-[#e7c45a] to-[#a87e12] border-2 border-parchment/80 shadow-xl mb-1">
            <Trophy className="w-8 h-8 text-walnut" />
          </div>
          <p className="text-xs font-serif uppercase tracking-[0.26em] text-antique-gold">
            Final Ceremony — {gameFinished.totalRounds} Rounds
          </p>
          <h1 className="font-serif text-3xl sm:text-4xl font-bold text-parchment drop-shadow">
            최종 추리 시상식
          </h1>
          <p className="text-xs sm:text-sm text-parchment/75">
            런던 사건 수첩의 모든 수수께끼가 막을 내렸습니다.
          </p>
        </header>

        {/* Podium Cards */}
        {podiumOrder.length > 0 && (
          <section className="grid grid-cols-1 md:grid-cols-3 gap-4 items-end animate-fade-up">
            {podiumOrder.map((entry) => {
              const displayRank = Math.min(3, Math.max(1, entry.rank));
              const style = PODIUM_STYLE[displayRank];
              const isMe = entry.playerId === myPlayerId;

              return (
                <div
                  key={entry.playerId}
                  className={`rounded-lg p-5 flex flex-col items-center justify-between text-center text-ink transition ${
                    style.cardClass
                  } ${style.heightClass} ${isMe ? 'ring-2 ring-burgundy ring-offset-2 ring-offset-walnut' : ''}`}
                >
                  <div className="flex flex-col items-center">
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold mb-3 ${style.badgeClass}`}
                    >
                      {style.label}
                    </span>
                    {entry.rank === 1 ? (
                      <Crown className={`w-9 h-9 mb-1 ${style.iconColor} fill-[#b38714]/25`} />
                    ) : (
                      <Medal className={`w-8 h-8 mb-1 ${style.iconColor}`} />
                    )}
                    <h2 className="font-serif text-xl font-bold text-ink mt-1 break-all">
                      {entry.nickname}
                      {isMe && (
                        <span className="ml-1.5 text-[10px] font-sans font-bold px-1.5 py-0.5 rounded bg-burgundy text-parchment align-middle">
                          나
                        </span>
                      )}
                    </h2>
                  </div>

                  <div className="mt-4 pt-3 border-t border-ink/15 w-full">
                    <div className="inline-flex items-center gap-1 font-serif text-2xl font-bold text-ink">
                      <Sparkles className="w-4 h-4 text-[#9e740b]" />
                      {entry.totalScore}
                      <span className="text-sm font-sans font-medium opacity-75">pt</span>
                    </div>
                    <p className="text-[11px] text-ink/70 mt-1">
                      정답 {entry.roundsSolved}회 / 1등 {entry.firstPlaceCount}회
                    </p>
                  </div>
                </div>
              );
            })}
          </section>
        )}

        {/* Full Ranking Table */}
        <section className="parchment-panel dossier-frame rounded-lg p-5 md:p-6 animate-fade-up">
          <h2 className="font-serif text-lg font-bold text-ink mb-3">전체 최종 순위</h2>
          <div className="brass-divider mb-4" />
          <div className="overflow-x-auto antique-scroll">
            <table className="w-full text-base border-collapse min-w-[440px]">
              <thead>
                <tr className="border-b-2 border-ink/20 text-sm font-serif text-ink/75">
                  <th className="py-2 px-3 text-center w-16">순위</th>
                  <th className="py-2 px-3 text-left">탐정</th>
                  <th className="py-2 px-3 text-center">해결 라운드</th>
                  <th className="py-2 px-3 text-center">선착순 1등</th>
                  <th className="py-2 px-3 text-right">최종 포인트</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ink/10">
                {rankings.map((r) => {
                  const isMe = r.playerId === myPlayerId;
                  return (
                    <tr
                      key={r.playerId}
                      className={isMe ? 'bg-antique-gold/15 font-medium' : 'hover:bg-walnut/[0.03]'}
                    >
                      <td className="py-2.5 px-3 text-center font-serif font-bold text-ink">
                        {r.rank}위
                      </td>
                      <td className="py-2.5 px-3 font-bold text-ink">
                        {r.nickname}
                        {isMe && (
                          <span className="ml-1.5 text-[10px] font-semibold px-1.5 py-0.5 rounded bg-burgundy/15 text-burgundy">
                            나
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-center tabular-nums text-ink/80">
                        {r.roundsSolved} / {gameFinished.totalRounds}
                      </td>
                      <td className="py-2.5 px-3 text-center tabular-nums text-ink/80">
                        {r.firstPlaceCount}회
                      </td>
                      <td className="py-2.5 px-3 text-right tabular-nums font-serif font-bold text-[#7a5a0d]">
                        {r.totalScore}pt
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>

        {/* Actions */}
        <div className="flex flex-wrap items-center justify-center gap-3 pb-6">
          {isHost ? (
            <button
              type="button"
              onClick={handleRestart}
              disabled={restarting}
              className="inline-flex items-center gap-2 px-8 py-3.5 rounded-md wax-seal border border-antique-gold/55 text-parchment font-serif font-bold text-lg hover:brightness-110 active:scale-[0.98] transition disabled:opacity-50"
            >
              <RotateCcw className="w-4 h-4 text-antique-gold" />
              {restarting ? '대기실 준비 중...' : '다시 하기'}
            </button>
          ) : (
            <div className="walnut-panel rounded-md px-5 py-3 text-xs sm:text-sm font-serif text-parchment/80">
              방장이 다시 하기를 선택하면 대기실로 돌아갑니다.
            </div>
          )}
          <button
            type="button"
            onClick={onLeaveRoom}
            className="inline-flex items-center gap-2 px-6 py-3 rounded-md walnut-panel text-parchment font-serif font-bold text-base hover:bg-white/10 active:scale-[0.98] transition"
          >
            <Home className="w-4 h-4 text-antique-gold" />
            처음으로
          </button>
        </div>
      </div>
    </div>
  );
}
