// Hidden Fates (sm115) Abilities, by card id. Every Ability is a kind of its own (agreed: ABILITY).
// From older cards: Jolteon's Electromagnetic Wall plays as Boundaries Crossed Ampharos's (the same rule in older words:
// SM115_FIRST_PRINTS, index.ts).
// New rules: Last Pattern (`onKnockedOutByAttack`), Surrender Now (Jessie & James' discard, trainers.ts' `surrenderNow`).
// From the text (to confirm with the user): Last Pattern's 2 cards are discarded at random as the Arbok is Knocked Out (all there
// are with fewer); Surrender Now works for each Weezing card the player discards with their own Jessie & James (each its own
// Ability's "once during your turn": 2 Weezing, 2 cards), is taken without asking (it can only help its player: the "may"), and
// the opponent picks the card from their hand once Jessie & James is done; an Ability stopper out of play (Garbotoxin with a
// Tool, Hex Maniac…) stops it as it stops an Ability used from the discard pile (cardAbilityStopped).
import { lookupCard } from '../cards.js';
import type { PowerEffect } from '../powers.js';
import { nextRandom } from '../rng.js';
import { addLog, toDiscard } from '../status.js';
import { ABILITY } from './common.js';

/** Hidden Fates cards whose Ability is an older card's, worded the same way (index.ts reads it as the reprint table). */
export const SM115_FIRST_PRINTS: Record<string, string> = {
  'sm115-23': 'bw6-40', // Jolteon: Electromagnetic Wall
};

export const SM115_POWERS: Record<string, PowerEffect> = {
  // Arbok – Last Pattern: Knocked Out by damage from the opponent's attack, 2 random cards from the opponent's hand discarded.
  'sm115-27': {
    ...ABILITY,
    onKnockedOutByAttack(state, owner, _pokemon, taker) {
      const gone = [];
      for (let i = 0; i < 2 && taker.hand.length; i++) {
        const [r, next] = nextRandom(state.rngState);
        state.rngState = next;
        gone.push(...taker.hand.splice(Math.floor(r * taker.hand.length), 1));
      }
      if (!gone.length) return;
      toDiscard(taker, ...gone);
      addLog(state, `Last Pattern: discarded ${gone.map((c) => lookupCard(state.cards, c.defId).name).join(' and ')} from the opponent's hand.`, owner.id);
    },
  },
  // Weezing – Surrender Now: discarded by its player's Jessie & James, the opponent discards a card (trainers.ts).
  'sm115-29': { ...ABILITY, surrenderNow: true },
};
