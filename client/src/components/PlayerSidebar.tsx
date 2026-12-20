import { Bot, Coins, Crown, Eye, ShieldAlert, Sparkles, Target, User, WifiOff } from 'lucide-react';
import type { PlayerState, PlayerStatus } from '@shared/types';

interface PlayerSidebarProps {
  players: PlayerState[];
  currentTurnPlayerId: string | null;
  myPlayerId: string | null;
  maxDeductions: number;
}

const STATUS_BADGE: Record<PlayerStatus, { label: string; className: string }> = {
  ACTIVE: {
    label: '활동',
    className: 'bg-forest-green/15 text-forest-green border-forest-green/35',
  },
  SPECTATOR: {
    label: '관전',
    className: 'bg-antique-gold/20 text-[#7d5f0f] border-antique-gold/50',
  },
  EXHAUSTED: {
    label: '소진',
    className: 'bg-burgundy/15 text-burgundy border-burgundy/35',
  },
};

export function PlayerSidebar({
  players,
  currentTurnPlayerId,
  myPlayerId,
  maxDeductions,
}: PlayerSidebarProps) {
  return (
    <aside className="parchment-panel rounded-md p-4 flex flex-col gap-3">
      <div className="flex items-center justify-between">
        <h3 className="font-serif font-bold text-lg text-ink flex items-center gap-2">
          <User className="w-5 h-5 text-antique-gold" />
          참여 탐정단
        </h3>
        <span className="text-sm font-medium text-ink/65 tabular-nums">{players.length}명</span>
      </div>

      <div className="brass-divider" />

      <ul className="space-y-2.5 overflow-y-auto antique-scroll max-h-[420px] pr-0.5">
        {players.map((player) => {
          const isTurn = currentTurnPlayerId === player.id && player.status === 'ACTIVE';
          const isMe = player.id === myPlayerId;
          const isBot = Boolean((player as { isBot?: boolean }).isBot);
          const badge = STATUS_BADGE[player.status];

          return (
            <li
              key={player.id}
              className={`rounded-md p-3 border transition-all ${
                isTurn
                  ? 'bg-[#fff9e8] border-antique-gold ring-2 ring-antique-gold shadow-[0_4px_14px_rgba(197,155,39,0.28)]'
                  : 'bg-[#f8f2e4]/85 border-ink/15'
              } ${!player.isConnected ? 'opacity-65' : ''}`}
            >
              {/* Top row: name + status */}
              <div className="flex items-start justify-between gap-2 mb-2">
                <div className="min-w-0 flex items-center gap-1.5 flex-wrap">
                  {isTurn && (
                    <span
                      className="w-2.5 h-2.5 rounded-full bg-antique-gold animate-pulse shrink-0"
                      title="현재 질문 턴"
                    />
                  )}
                  {player.isHost && (
                    <Crown
                      className="w-3.5 h-3.5 text-antique-gold shrink-0 fill-antique-gold/30"
                      aria-label="방장"
                    />
                  )}
                  <span
                    className={`text-base font-bold truncate ${
                      isMe ? 'text-burgundy' : 'text-ink'
                    }`}
                    title={player.nickname}
                  >
                    {player.nickname}
                  </span>
                  {isMe && (
                    <span className="text-xs font-semibold px-1.5 py-0.5 rounded bg-ink/10 text-ink/75 shrink-0">
                      나
                    </span>
                  )}
                  {isBot && (
                    <span
                      className="inline-flex items-center gap-1 text-[11px] font-semibold px-1.5 py-0.5 rounded bg-slate-clue/15 text-slate-clue border border-slate-clue/35 shrink-0"
                      title="API 토큰을 사용하지 않는 Mock 테스트 봇"
                    >
                      <Bot className="w-3 h-3" />
                      봇 (Mock)
                    </span>
                  )}
                  {!player.isConnected && (
                    <WifiOff className="w-4 h-4 text-burgundy shrink-0" aria-label="연결 끊김" />
                  )}
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  {isTurn && (
                    <span className="inline-flex items-center px-2 py-0.5 rounded bg-antique-gold text-walnut text-xs font-bold shadow-sm">
                      질문 중
                    </span>
                  )}
                  <span
                    className={`inline-flex items-center gap-1 text-xs font-semibold px-2 py-0.5 rounded border shrink-0 ${badge.className}`}
                  >
                    {player.status === 'SPECTATOR' && <Eye className="w-3 h-3" />}
                    {player.status === 'EXHAUSTED' && <ShieldAlert className="w-3 h-3" />}
                    {badge.label}
                    {player.solveRank ? ` ${player.solveRank}등` : ''}
                  </span>
                </div>
              </div>

              {/* Stats row */}
              <div className="flex flex-wrap gap-1.5 text-xs">
                <div
                  className="inline-flex items-center gap-1 px-2 py-1 rounded bg-walnut/[0.07] text-ink"
                  title="누적 추리 포인트"
                >
                  <Sparkles className="w-3.5 h-3.5 text-antique-gold shrink-0" />
                  <span className="text-ink/70">점수</span>
                  <span className="font-bold tabular-nums">{player.score}pt</span>
                </div>
                <div
                  className="inline-flex items-center gap-1 px-2 py-1 rounded bg-walnut/[0.07] text-ink"
                  title="비밀 질문용 힌트 코인"
                >
                  <Coins className="w-3.5 h-3.5 text-[#b58716] shrink-0" />
                  <span className="text-ink/70">코인</span>
                  <span className="font-bold tabular-nums">{player.hintCoins}개</span>
                </div>
                <div
                  className="inline-flex items-center gap-1 px-2 py-1 rounded bg-walnut/[0.07] text-ink"
                  title={`남은 진상 선언 도전 횟수 (최대 ${maxDeductions}회)`}
                >
                  <Target className="w-3.5 h-3.5 text-burgundy shrink-0" />
                  <span className="text-ink/70">도전</span>
                  <span className="font-bold tabular-nums">{player.deductionsLeft}회</span>
                </div>
              </div>
            </li>
          );
        })}
      </ul>
    </aside>
  );
}
