import { useEffect, useRef } from 'react';
import { AlertCircle, Loader2, WifiOff, X } from 'lucide-react';
import { useGameSocket } from './hooks/useGameSocket';
import { playCorrect, playEnvelopeReveal, playReaction, playWrong } from './utils/sound';
import { LandingPage } from './pages/LandingPage';
import { LobbyPage } from './pages/LobbyPage';
import { GameBoardPage } from './pages/GameBoardPage';
import { RoundEndPage } from './pages/RoundEndPage';
import { GameFinishedPage } from './pages/GameFinishedPage';

export default function App() {
  const game = useGameSocket();

  const me = game.roomState?.players.find((p) => p.id === game.myPlayerId) ?? null;
  const isHost = Boolean(me?.isHost);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  }, [game.roomState?.phase, game.roomState?.currentRound]);

  // SFX: deduction result (for me)
  const lastDeductionKeyRef = useRef<string | null>(null);
  useEffect(() => {
    const res = game.lastDeductionResult;
    if (!res || res.playerId !== game.myPlayerId) return;
    const key = `${res.round}-${res.deductionsLeft}-${res.isCorrect}-${res.feedback}`;
    if (key === lastDeductionKeyRef.current) return;
    lastDeductionKeyRef.current = key;
    if (res.isCorrect) {
      playCorrect();
    } else {
      playWrong();
    }
  }, [game.lastDeductionResult, game.myPlayerId]);

  // SFX: round ended envelope reveal
  const lastRoundEndKeyRef = useRef<string | null>(null);
  useEffect(() => {
    if (!game.roundEnd) {
      lastRoundEndKeyRef.current = null;
      return;
    }
    const key = `${game.roomState?.roomCode ?? ''}-${game.roundEnd.round}-${game.roundEnd.reason}`;
    if (key === lastRoundEndKeyRef.current) return;
    lastRoundEndKeyRef.current = key;
    playEnvelopeReveal();
  }, [game.roundEnd, game.roomState?.roomCode]);

  // SFX: spectator emoji reactions
  const lastReactionIdRef = useRef<string | null>(null);
  useEffect(() => {
    if (game.reactions.length === 0) return;
    const latest = game.reactions[game.reactions.length - 1];
    if (latest.id !== lastReactionIdRef.current) {
      lastReactionIdRef.current = latest.id;
      playReaction();
    }
  }, [game.reactions]);

  const renderView = () => {
    if (!game.roomState) {
      return (
        <LandingPage
          connected={game.connected}
          aiMode={game.aiMode}
          enableDevMode={game.enableDevMode}
          onCreateRoom={game.createRoom}
          onJoinRoom={game.joinRoom}
        />
      );
    }

    switch (game.roomState.phase) {
      case 'LOBBY':
        return (
          <LobbyPage
            roomState={game.roomState}
            myPlayerId={game.myPlayerId}
            onUpdateSettings={game.updateSettings}
            onAddBot={game.addBot}
            onRemoveBot={game.removeBot}
            onStartGame={game.startGame}
            onLeaveRoom={game.leaveRoom}
          />
        );

      case 'IN_GAME':
        return (
          <GameBoardPage
            roomState={game.roomState}
            myPlayerId={game.myPlayerId}
            publicQA={game.publicQA}
            secretNotices={game.secretNotices}
            secretEntries={game.secretEntries}
            myTruthReveal={game.myTruthReveal}
            lastDeductionResult={game.lastDeductionResult}
            onAskQuestion={game.askQuestion}
            onSubmitDeduction={game.submitDeduction}
            onSendReaction={game.sendReaction}
            onForceEndRound={game.forceEndRound}
            onSkipReading={game.skipReading}
            onPassTurn={game.passTurn}
            onGiveUpRound={game.giveUpRound}
            onRevealHint={game.revealHint}
            onLeaveRoom={game.leaveRoom}
            onClearLastDeductionResult={game.clearLastDeductionResult}
          />
        );

      case 'ROUND_END':
        if (!game.roundEnd) {
          return (
            <div className="min-h-screen flex items-center justify-center p-6">
              <div className="walnut-panel rounded-lg px-6 py-5 flex items-center gap-3 text-parchment font-serif">
                <Loader2 className="w-5 h-5 text-antique-gold animate-spin" />
                사건 진상 봉투를 개봉하는 중...
              </div>
            </div>
          );
        }
        return (
          <RoundEndPage
            roundEnd={game.roundEnd}
            isHost={isHost}
            myPlayerId={game.myPlayerId}
            onNextRound={game.nextRound}
          />
        );

      case 'GAME_FINISHED':
        if (!game.gameFinished) {
          return (
            <div className="min-h-screen flex items-center justify-center p-6">
              <div className="walnut-panel rounded-lg px-6 py-5 flex items-center gap-3 text-parchment font-serif">
                <Loader2 className="w-5 h-5 text-antique-gold animate-spin" />
                최종 순위를 집계하는 중...
              </div>
            </div>
          );
        }
        return (
          <GameFinishedPage
            gameFinished={game.gameFinished}
            isHost={isHost}
            myPlayerId={game.myPlayerId}
            onRestartGame={game.restartGame}
            onLeaveRoom={game.leaveRoom}
          />
        );
    }
  };

  return (
    <div className="relative min-h-screen text-ink">
      {/* Subtle fixed salon vignette */}
      <div className="fixed inset-0 salon-vignette z-40" aria-hidden="true" />

      {/* Main Routed View */}
      {renderView()}

      {/* Graceful Reconnect Banner */}
      {game.reconnecting && (
        <div
          role="status"
          className="fixed top-3 left-1/2 -translate-x-1/2 z-[60] flex items-center gap-2 px-4 py-2 rounded-full bg-burgundy text-parchment text-xs font-semibold shadow-xl border border-[#f3a6b0]/50"
        >
          <WifiOff className="w-3.5 h-3.5 animate-pulse" />
          서버와의 연결이 끊겼습니다. 재연결 시도 중...
        </div>
      )}

      {/* Floating Error Toast */}
      {game.errorMessage && (
        <div
          role="alert"
          className="fixed top-14 sm:top-5 right-4 left-4 sm:left-auto z-[60] max-w-sm ml-auto flex items-start gap-2.5 px-4 py-3 rounded-md bg-burgundy text-parchment text-xs sm:text-sm shadow-2xl border border-[#f3a6b0]/45 animate-fade-up"
        >
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-[#ffd1d7]" />
          <span className="flex-1 leading-snug">{game.errorMessage}</span>
          <button
            type="button"
            onClick={game.clearError}
            className="text-parchment/75 hover:text-parchment transition shrink-0"
            aria-label="알림 닫기"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Floating Spectator Reaction Bubbles */}
      {game.reactions.length > 0 && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-x-0 bottom-24 z-50 h-44 overflow-hidden"
        >
          {game.reactions.map((r) => (
            <div
              key={r.id}
              style={{ left: `${r.offsetX}%` }}
              className="absolute bottom-0 -translate-x-1/2 flex items-center gap-1.5 px-2.5 py-1 rounded-full walnut-panel shadow-xl animate-float-reaction whitespace-nowrap"
            >
              <span className="text-lg leading-none">{r.emoji}</span>
              <span className="text-[11px] font-medium text-parchment/90">{r.playerNickname}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
