import type { CSSProperties } from 'react';
import type { Verdict } from '@shared/types';

interface StampBadgeProps {
  verdict: Verdict;
  size?: 'sm' | 'md';
  animate?: boolean;
}

const STAMP_CONFIG: Record<
  Verdict,
  {
    en: string;
    ko: string;
    classes: string;
    rotation: string;
  }
> = {
  YES: {
    en: 'YES',
    ko: '예',
    classes: 'border-forest-green text-forest-green bg-forest-green/[0.08]',
    rotation: '-4deg',
  },
  NO: {
    en: 'NO',
    ko: '아니오',
    classes: 'border-burgundy text-burgundy bg-burgundy/[0.08]',
    rotation: '4deg',
  },
  IRRELEVANT: {
    en: '무관',
    ko: '상관없음',
    classes: 'border-slate-clue text-slate-clue bg-slate-clue/[0.09]',
    rotation: '-2deg',
  },
  INVALID: {
    en: '재질문',
    ko: '형식 오류',
    classes: 'border-burgundy/80 text-burgundy bg-slate-clue/[0.10]',
    rotation: '2deg',
  },
};

export function StampBadge({ verdict, size = 'md', animate = true }: StampBadgeProps) {
  const cfg = STAMP_CONFIG[verdict];
  const style = {
    '--stamp-rot': cfg.rotation,
    transform: `rotate(${cfg.rotation})`,
  } as CSSProperties;

  const sizeClass =
    size === 'sm'
      ? 'px-2.5 py-1 text-xs border-2 min-w-[64px]'
      : 'px-3.5 py-1.5 text-sm border-2 min-w-[78px]';

  return (
    <span
      style={style}
      className={`inline-flex flex-col items-center justify-center rounded-sm border-double select-none shrink-0 font-serif font-bold tracking-wider leading-tight shadow-sm ${cfg.classes} ${sizeClass} ${
        animate ? 'animate-stamp' : ''
      }`}
      aria-label={`판정: ${cfg.ko}`}
    >
      <span className={size === 'sm' ? 'text-xs leading-none' : 'text-base leading-none'}>
        {cfg.en}
      </span>
      <span
        className={`font-sans font-semibold tracking-normal opacity-90 mt-0.5 ${
          size === 'sm' ? 'text-[11px] leading-none' : 'text-xs leading-none'
        }`}
      >
        {cfg.ko}
      </span>
    </span>
  );
}
