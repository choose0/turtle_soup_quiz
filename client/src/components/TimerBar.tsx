import { useEffect, useRef, useState } from 'react';
import { Clock } from 'lucide-react';
import { playTick } from '../utils/sound';

interface TimerBarProps {
  turnEndsAt: number | null;
  totalSeconds: number;
  paused?: boolean;
  tickEnabled?: boolean;
}

export function TimerBar({
  turnEndsAt,
  totalSeconds,
  paused = false,
  tickEnabled = false,
}: TimerBarProps) {
  const [now, setNow] = useState(() => Date.now());
  const lastTickSecRef = useRef<number | null>(null);

  useEffect(() => {
    if (!turnEndsAt || paused) {
      lastTickSecRef.current = null;
      return;
    }
    setNow(Date.now());
    const id = window.setInterval(() => {
      setNow(Date.now());
    }, 150);
    return () => window.clearInterval(id);
  }, [turnEndsAt, paused]);

  const remainingMs = turnEndsAt ? Math.max(0, turnEndsAt - now) : 0;
  const remainingSec = Math.ceil(remainingMs / 1000);

  useEffect(() => {
    if (!tickEnabled || paused || !turnEndsAt) {
      lastTickSecRef.current = null;
      return;
    }
    if (remainingSec >= 1 && remainingSec <= 5 && remainingSec !== lastTickSecRef.current) {
      lastTickSecRef.current = remainingSec;
      playTick();
    }
  }, [tickEnabled, paused, turnEndsAt, remainingSec]);
  const ratio =
    turnEndsAt && totalSeconds > 0
      ? Math.min(100, Math.max(0, (remainingMs / (totalSeconds * 1000)) * 100))
      : 0;

  const isWarning = turnEndsAt !== null && remainingSec <= 10 && !paused;
  const isCritical = turnEndsAt !== null && remainingSec <= 5 && !paused;

  const barColor = isWarning
    ? 'bg-gradient-to-r from-burgundy via-[#a62939] to-burgundy'
    : 'bg-gradient-to-r from-[#a67f1a] via-antique-gold to-[#e0b94b]';

  const textColor = isWarning ? 'text-[#f8b4bc]' : 'text-[#f4ecd8]';

  return (
    <div className="w-full">
      <div className="flex items-center justify-between text-xs sm:text-sm mb-1.5">
        <span className="inline-flex items-center gap-1.5 text-parchment/85 font-medium">
          <Clock
            className={`w-4 h-4 ${
              isWarning ? 'text-[#e57382]' : 'text-antique-gold'
            } ${isCritical ? 'animate-pulse' : ''}`}
          />
          {paused ? '판정 대기 중' : '남은 시간'}
        </span>
        <span
          className={`font-serif font-bold tabular-nums text-base ${textColor} ${
            isCritical ? 'animate-pulse' : ''
          }`}
        >
          {turnEndsAt ? `${remainingSec}초` : '--초'}
        </span>
      </div>
      <div className="h-3 w-full rounded-full bg-black/40 border border-antique-gold/25 overflow-hidden shadow-inner">
        <div
          className={`h-full rounded-full transition-[width] duration-150 ease-linear ${barColor}`}
          style={{ width: `${ratio}%` }}
        />
      </div>
    </div>
  );
}
