import React from 'react';
import { ChevronUp, ChevronDown } from 'lucide-react';

interface Props {
  years: number[];
  active: number | null;
  onJump: (year: number) => void;
}

// Right-edge scrubber (Photos): chevron up, a bar for the current position, the year labels, chevron down
export default function YearScrubber({ years, active, onJump }: Props) {
  if (years.length < 1) return null;
  const first = years[0];
  const last = years[years.length - 1];
  return (
    <div className="pointer-events-auto absolute bottom-3 right-3 top-[56px] z-20 flex w-12 flex-col items-center justify-between py-1">
      <div className="flex flex-col items-center gap-2">
        <button type="button" aria-label="Newest" onClick={() => first != null && onJump(first)} className="text-muted-foreground hover:text-foreground cursor-pointer"><ChevronUp className="h-4 w-4" /></button>
        <span className="block h-[3px] w-5 rounded-full bg-foreground" />
      </div>
      <div className="flex flex-1 flex-col items-center justify-end gap-3 pb-1">
        {years.slice(1).map((y) => (
          <button key={y} type="button" onClick={() => onJump(y)} className={`text-[12px] leading-4 cursor-pointer ${active === y ? 'font-semibold text-foreground' : 'text-muted-foreground hover:text-foreground'}`}>{y}</button>
        ))}
      </div>
      <button type="button" aria-label="Oldest" onClick={() => last != null && onJump(last)} className="text-muted-foreground hover:text-foreground cursor-pointer"><ChevronDown className="h-4 w-4" /></button>
    </div>
  );
}
