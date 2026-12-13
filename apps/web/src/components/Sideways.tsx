import type { ReactNode } from 'react';

/**
 * A Pokémon BREAK card (stage "BREAK", TCGdex's or the engine's "break"). TCGdex's images of them are portrait scans of the
 * card on its side, read bottom to top, so they're shown in `Sideways`.
 */
export const isBreakCard = (card: { kind?: string; stage?: string | null }) => /^break$/i.test(card.stage ?? '');

/**
 * A landscape box (a card's height wide, its width tall: `className` sizes it by its width) holding a portrait card turned a
 * quarter clockwise about its centre, so a sideways card (a Pokémon BREAK) reads upright. Its child is sized by its width, as
 * the card images and HoloCard are.
 */
export function Sideways({ className = '', children }: { className?: string; children: ReactNode }) {
  return (
    <div className={`relative aspect-[88/63] ${className}`}>
      <div className="absolute left-1/2 top-1/2 w-[71.59%] -translate-x-1/2 -translate-y-1/2 rotate-90">{children}</div>
    </div>
  );
}
