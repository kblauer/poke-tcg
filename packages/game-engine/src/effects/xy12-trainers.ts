// Evolutions (xy12) Trainer cards, by card id: the ones that aren't word-for-word reprints (bw-reprints.ts; Devolution Spray,
// Energy Retrieval, Full Heal, Maintenance, Misty's Determination, Potion, Revive, Super Potion, Switch and Brock's Grit's
// second print play as their first prints). No Special Energy of its own: its Double Colorless Energy is a reprint. Brock's
// Grit, Professor Oak's Hint and Here Comes Team Rocket! are Supporters; the Spirit Links Pokémon Tools (`spiritLink`); the rest
// Items. Pokédex plays as Base Set's (its new wording, "the top 5 cards … in any order", is the same rule), Here Comes Team
// Rocket! as EX Team Rocket Returns', Brock's Grit as Palmer's Contribution with 6 (`discardToDeck`).
// From the text, to confirm with the user: Brock's Grit takes up to 6 (the player may stop sooner), one at a time, and can't be
// played with no Pokémon or basic Energy card in the discard pile; Professor Oak's Hint can't be played with an empty deck (as
// Bianca), and ends the turn even when it draws nothing (7 or more cards in the hand already).
import { isBasicEnergy, isPokemonCard, lookupCard } from '../cards.js';
import type { TrainerEffect } from '../trainers.js';
import { BASE1_TRAINERS } from './base1-trainers.js';
import { EX7_TRAINERS } from './ex7-trainers.js';
import { spiritLink } from './xy6-trainers.js';

export const XY12_TRAINERS: Record<string, TrainerEffect> = {
  // Blastoise, Charizard, Pidgeot, Slowbro and Venusaur Spirit Link: becoming the Mega Pokémon doesn't end the turn.
  'xy12-73': spiritLink('Blastoise Spirit Link', 'M Blastoise-EX'),
  'xy12-75': spiritLink('Charizard Spirit Link', 'M Charizard-EX'),
  'xy12-81': spiritLink('Pidgeot Spirit Link', 'M Pidgeot-EX'),
  'xy12-86': spiritLink('Slowbro Spirit Link', 'M Slowbro-EX'),
  'xy12-89': spiritLink('Venusaur Spirit Link', 'M Venusaur-EX'),
  // Brock's Grit (Supporter): up to 6 Pokémon and basic Energy cards from the discard pile shuffled into the deck.
  'xy12-74': {
    supporter: true,
    blocked: (s) => (s.me.discard.some((c) => isPokemonCard(lookupCard(s.cards, c.defId)) || isBasicEnergy(lookupCard(s.cards, c.defId))) ? null : 'You have no Pokémon or basic Energy cards in your discard pile'),
    play: (ctx) => ctx.pend({ kind: 'discardToDeck', source: "Brock's Grit", count: 6, of: 6, filter: 'pokemonOrBasicEnergy' }),
  },
  // Pokédex: as Base Set's.
  'xy12-82': BASE1_TRAINERS['base1-87']!,
  // Professor Oak's Hint (Supporter): cards drawn until there are 7 in the hand; the turn ends.
  'xy12-84': {
    supporter: true,
    blocked: (s) => (s.deckCount ? null : 'Your deck is empty'),
    play(ctx) {
      ctx.draw(ctx.me, Math.max(0, 7 - ctx.me.hand.length));
      ctx.endTurn();
    },
  },
  // Here Comes Team Rocket! (Supporter): as EX Team Rocket Returns'.
  'xy12-113': EX7_TRAINERS['ex7-111']!,
};
