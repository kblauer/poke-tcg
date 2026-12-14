// Generations (g1) Trainer cards, by card id: the ones that aren't word-for-word reprints (bw-reprints.ts; most of the set's
// Trainers and its Double Colorless Energy play as their first prints). Clemont, Imakuni?, Olympia and Team Flare Grunt are
// Supporters; Floral Crown is a Pokémon Tool (its healing at the end of the opponent's turn: engine.ts, beside Bubble Coat);
// Revitalizer is an Item. Team Flare Grunt's full-art print (73a) is XY's (xy1-trainers.ts): TCGdex adds the Supporter rule
// to its text. Clemont is Cilan's search for an Energy card of a type, basic or Special (`typedEnergy`); Revitalizer is Life
// Saver's (xy5.ts) for Grass Pokémon. Generations has no Special Energy of its own.
// From the text, agreed with the user (2026-12-13): Clemont's Lightning Energy cards are Energy cards of the Lightning type, basic or
// Special, shown, up to 4 (the player may take fewer), and it can't be played with an empty deck; Imakuni? Confuses the
// player's Active Pokémon unless something keeps Special Conditions or Trainer cards off it (it can still be played then:
// nothing happens); Olympia needs a Benched Pokémon and heals 30 from the Pokémon switched to the Bench only if the switch is
// made (none to heal is fine); Revitalizer takes exactly 2 Grass Pokémon (all there are if fewer, as Life Saver) and needs at
// least 1; Floral Crown heals at the end of each of the opponent's turns only while its Pokémon is a Basic Pokémon in play
// (Clefairy Doll and Fossils too: isBasicInPlay), Benched too.
import { afflictBetweenTurns, activeLock } from '../engine.js';
import { trainerProof } from '../powers.js';
import { pokemonName } from '../status.js';
import { swapActive, targetsOf, type TrainerEffect } from '../trainers.js';
import { hasType, isPokemonCard, lookupCard } from '../cards.js';
import { tool } from './neo1-trainers.js';
import { XY1_TRAINERS } from './xy1-trainers.js';

export const G1_TRAINERS: Record<string, TrainerEffect> = {
  // Clemont (Supporter): up to 4 Lightning Energy cards from the deck, shown.
  'g1-59': {
    supporter: true,
    blocked: (s) => (s.deckCount ? null : 'Your deck is empty'),
    play: (ctx) => ctx.pend({ kind: 'pickFromDeck', source: 'Clemont', filter: 'typedEnergy', type: 'lightning', count: 4, reveal: true, optional: true }),
  },
  // Imakuni? (Supporter): the player's Active Pokémon is now Confused.
  'g1-63': {
    supporter: true,
    play(ctx) {
      const p = ctx.me.active;
      if (!p) return;
      const proof = trainerProof(ctx.me, [ctx.me, ctx.opp], ctx.state.cards, p);
      if (proof) return ctx.log(`${proof}.`);
      afflictBetweenTurns(ctx.state, ctx.me.id, p, 'confused');
    },
  },
  // Olympia (Supporter): the Active Pokémon switched with a Benched one; if it is, 30 healed from the one moved to the Bench.
  'g1-66': {
    supporter: true,
    blocked: (s) => trainerProof(s.me, [s.me, s.opp], s.cards) ?? (s.me.bench.some(Boolean) && s.me.active ? activeLock(s.me, [s.me, s.opp], s.cards) : 'You have no Benched Pokémon'),
    choices: (s) => [{ kind: 'pokemon', field: 'target', side: 'own', options: targetsOf(s.me).filter((t) => t !== 'active'), prompt: 'Choose a Benched Pokémon to switch in' }],
    play(ctx) {
      const slot = ctx.choices.target as number;
      const benched = ctx.me.bench[slot];
      if (!benched || !swapActive(ctx.state, ctx.me, slot, `Switched in ${pokemonName(ctx.state, benched)}.`)) return;
      const moved = ctx.me.bench[slot];
      if (!moved?.damage) return;
      const healed = Math.min(30, moved.damage);
      moved.damage -= healed;
      ctx.log(`Healed ${healed} damage from ${pokemonName(ctx.state, moved)}.`);
    },
  },
  // Revitalizer: 2 Grass Pokémon from the discard pile into the hand.
  'g1-70': {
    blocked: (s) => (s.me.discard.some((c) => grassPokemon(s.cards, c.defId)) ? null : 'You have no Grass Pokémon in your discard pile'),
    play(ctx) {
      const grass = ctx.me.discard.filter((c) => grassPokemon(ctx.state.cards, c.defId));
      if (grass.length) ctx.pend({ kind: 'discardToHand', source: 'Revitalizer', count: Math.min(2, grass.length), filter: 'grassPokemon', exact: true });
    },
  },
  // Team Flare Grunt (Supporter, full art): as XY's.
  'g1-73a': XY1_TRAINERS['xy1-129']!,
  // Floral Crown: 20 healed from its Basic Pokémon at the end of the opponent's turn (engine.ts).
  'g1-RC26': tool('Floral Crown'),
};

/** Revitalizer: a Grass Pokémon card. */
function grassPokemon(cards: Parameters<typeof lookupCard>[0], defId: string) {
  const d = lookupCard(cards, defId);
  return isPokemonCard(d) && d.kind === 'pokemon' && hasType(d, 'grass');
}
