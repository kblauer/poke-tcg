import { lookupCard, type CardInstance, type CardLibrary } from '@poke-tcg/game-engine';
import { useState } from 'react';
import { Card } from './Card';
import { DiscardPane } from './DiscardPane';

/**
 * A player's Lost Zone (Call of Legends, Sun & Moon series: cards out of play for the rest of the game, Prism Star cards
 * instead of the discard pile), a small face-up pile tucked at the inner bottom corner of the discard pile, on both layouts
 * (DeckAndDiscard, PhonePiles); only while it has cards. `inner`: the side towards the middle of the table. A click spreads
 * it out (DiscardPane). Its parent is the discard pile's `relative` box. Checked by typecheck and build only.
 */
export function LostZonePile({ lostZone, cards, owner, inner }: { lostZone: CardInstance[] | undefined; cards: CardLibrary; owner: string; inner: 'left' | 'right' }) {
  const [browsing, setBrowsing] = useState(false);
  const top = lostZone?.at(-1);
  if (!lostZone || !top) return null;
  return (
    <>
      <div
        data-keep-action
        role="button"
        tabIndex={0}
        title={`${owner} Lost Zone: ${lostZone.length}`}
        aria-label={`${owner} Lost Zone: ${lostZone.length} cards`}
        className={`absolute bottom-0 z-10 w-1/2 cursor-pointer opacity-90 grayscale-[35%] transition hover:-translate-y-1 hover:opacity-100 ${inner === 'left' ? 'right-[85%]' : 'left-[85%]'}`}
        onClick={() => setBrowsing(true)}
        onKeyDown={(e) => e.key === 'Enter' && setBrowsing(true)}
      >
        <div className="rounded-md ring-2 ring-violet-500/80">
          <Card def={lookupCard(cards, top.defId)} small />
        </div>
        <span className="pointer-events-none absolute -bottom-1.5 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full bg-violet-900 px-1.5 text-[10px] font-bold leading-4 text-slate-50 ring-1 ring-violet-500">
          Lost {lostZone.length}
        </span>
      </div>
      {browsing && <DiscardPane title={`${owner} Lost Zone`} note={`${lostZone.length}, out of play`} discard={lostZone} cards={cards} onClose={() => setBrowsing(false)} />}
    </>
  );
}

/** The GX marker turned over (Sun & Moon series): the player has used their GX attack this game. A small tag on the pile column; nothing until it's used. */
export function GxMarker({ used, owner }: { used: boolean | undefined; owner: string }) {
  if (!used) return null;
  return (
    <span title={`${owner} GX attack is used for this game`} className="pointer-events-auto rounded-full bg-slate-950/80 px-1.5 text-[10px] font-bold leading-4 text-slate-400 line-through ring-1 ring-slate-600">
      GX
    </span>
  );
}
