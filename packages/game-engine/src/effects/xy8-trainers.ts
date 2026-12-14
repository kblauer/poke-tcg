// BREAKthrough (xy8) Trainer cards and Special Energy, by card id: the ones that aren't word-for-word reprints (bw-reprints.ts;
// Float Stone, Heavy Ball, Skyla, Town Map and Rainbow Energy play as their first prints). Fisherman plays as HeartGold &
// SoulSilver's, Judge as Unleashed's, Super Rod as Noble Victories'. Brigette, Fisherman, Giovanni's Scheme and Judge are
// Supporters; Parallel City is a Stadium facing a player (`stadiumFacing`, GameState.stadium's `facing`: that player's Bench
// holds 3, refreshHideout's `benchLimit`, crowdedBench discarding down to it; the other player's Grass, Fire and Water
// Pokémon do 20 less, attacks.ts); the three Spirit Links are Spirit Links, Assault Vest (attacks.ts) and Heavy Boots
// (refreshHideout, conditionBarred) Pokémon Tools; the rest are Items. Burning Energy provides Fire Energy (card-fixes.ts),
// goes only on a Fire Pokémon and is discarded from any other (`onlyType`, as Herbal Energy); discarded from its Pokémon by
// that Pokémon's attack, it's attached to it again after the attack (`burning`, endTurn's burningEnergyBack).
// From the text, agreed with the user (2026-12-13): Brigette's player picks first which search (1 Basic Pokémon-EX, or up to 3 Basic
// Pokémon that aren't Pokémon-EX), and may take fewer, while there's room on the Bench; Buddy-Buddy Rescue can be played
// with no Pokémon in either discard pile, each player taking 1 Pokémon card (any) while they have one; Giovanni's Scheme's
// 20 more is for every attack of the player's this turn, to the opponent's Active Pokémon only; Parallel City's player picks
// which player it faces (whose Bench holds 3; the other player's attacks are the weaker), its 20 less taken off the damage
// to any Pokémon, the attacker's own too; Heavy Boots reads the Retreat Cost as it is now (its effects applied: Float Stone
// makes it 0); Assault Vest's "any Special Energy attached" is a Special Energy card on the Attacking Pokémon; Reserved
// Ticket's card goes on top of the deck after it's shuffled; Burning Energy comes back onto its Pokémon only from that
// Pokémon's own attack's discards, while the Pokémon is still in play as a Fire Pokémon.
// The user's (2026-12-13): a Parallel City put into play by an effect, not from the hand (Spatial Distortion, Forecast, Teleport
// Room), asks the player whose turn it is which way it faces (the `stadiumFacing` question, askStadiumFacing; the CPUs face it
// to the opponent unless their discarded Benched Pokémon and weakened Active Pokémon make facing themselves better).
import { isPokemonCard, lookupCard } from '../cards.js';
import type { EnergyEffect, TrainerEffect, TrainerSituation } from '../trainers.js';
import { openBenchSlot } from '../status.js';
import { BW3_TRAINERS } from './bw3-trainers.js';
import { HGSS1_TRAINERS } from './hgss1-trainers.js';
import { HGSS2_TRAINERS } from './hgss2-trainers.js';
import { tool } from './neo1-trainers.js';
import { typedEnergy } from './xy3-trainers.js';
import { spiritLink } from './xy6-trainers.js';

/** Buddy-Buddy Rescue: a Pokémon card in the discard pile. */
const pokemonIn = (cards: TrainerSituation['cards'], discard: { defId: string }[]) => discard.some((c) => isPokemonCard(lookupCard(cards, c.defId)));

export const XY8_TRAINERS: Record<string, TrainerEffect> = {
  // Assault Vest: 40 less attack damage to its Pokémon from the opponent's Pokémon with Special Energy attached (attacks.ts).
  'xy8-133': tool('Assault Vest'),
  // Brigette (Supporter): 1 Basic Pokémon-EX, or 3 Basic Pokémon that aren't Pokémon-EX, from the deck onto the Bench.
  'xy8-134': {
    supporter: true,
    blocked: (s) => (!s.deckCount ? 'Your deck is empty' : openBenchSlot(s.me, s.cards, s.stadium) < 0 ? 'Your Bench is full' : null),
    choices: () => [{ kind: 'pick', field: 'pick', options: [0, 1], labels: ['1 Basic Pokémon-EX', '3 Basic Pokémon (not Pokémon-EX)'], prompt: 'Brigette: what do you search your deck for?' }],
    play(ctx) {
      const ex = ctx.choices.pick === 0;
      ctx.pend({ kind: 'pickFromDeck', source: 'Brigette', filter: ex ? 'basicEX' : 'basicNotEX', toBench: true, optional: true, count: ex ? 1 : 3 });
    },
  },
  // Buddy-Buddy Rescue: each player puts a Pokémon card from their discard pile into their hand, the opponent first.
  'xy8-135': {
    play(ctx) {
      const choice = { source: 'Buddy-Buddy Rescue', kind: 'discardToHand', count: 1, exact: true } as const;
      const mine = pokemonIn(ctx.state.cards, ctx.me.discard);
      if (pokemonIn(ctx.state.cards, ctx.opp.discard)) ctx.state.pendingChoice = { ...choice, player: ctx.opp.id, ...(mine && { then: ctx.me.id }) };
      else if (mine) ctx.pend(choice);
      else ctx.log('Buddy-Buddy Rescue: no Pokémon in either discard pile.');
    },
  },
  // Fisherman (Supporter): as HeartGold & SoulSilver's.
  'xy8-136': HGSS1_TRAINERS['hgss1-92']!,
  // Giovanni's Scheme (Supporter): cards drawn until the hand has 5, or the player's attacks do 20 more to the opponent's Active Pokémon this turn.
  'xy8-138': {
    supporter: true,
    choices: () => [{ kind: 'pick', field: 'pick', options: [0, 1], labels: ['Draw cards until you have 5 in your hand', 'Your attacks do 20 more damage this turn'], prompt: "Giovanni's Scheme: choose 1" }],
    play(ctx) {
      if (ctx.choices.pick === 1) {
        ctx.me.schemeTurn = ctx.turn;
        return ctx.log("Giovanni's Scheme: your Pokémon's attacks do 20 more damage to your opponent's Active Pokémon this turn.");
      }
      const hand = ctx.me.hand.filter((c) => c.uid !== ctx.card.uid).length;
      if (hand >= 5) return ctx.log("Giovanni's Scheme: you already have 5 or more cards in your hand.");
      ctx.draw(ctx.me, 5 - hand);
    },
  },
  // Glalie Spirit Link, Houndoom Spirit Link, Mewtwo Spirit Link: becoming the Mega Pokémon doesn't end the turn.
  'xy8-139': spiritLink('Glalie Spirit Link', 'M Glalie-EX'),
  'xy8-142': spiritLink('Houndoom Spirit Link', 'M Houndoom-EX'),
  'xy8-144': spiritLink('Mewtwo Spirit Link', 'M Mewtwo-EX'),
  // Heavy Boots: with a Retreat Cost of 3 or more, 20 more HP and no Confusion (refreshHideout, conditionBarred).
  'xy8-141': tool('Heavy Boots'),
  // Judge (Supporter): as Unleashed's.
  'xy8-143': HGSS2_TRAINERS['hgss2-78']!,
  // Parallel City (Stadium): it faces the player its player picks (that player's Bench holds 3; the other's Grass, Fire and Water Pokémon do 20 less).
  'xy8-145': {
    stadium: true,
    choices: () => [{ kind: 'pick', field: 'pick', options: [0, 1], labels: ["Your opponent's Bench holds 3 (your Grass, Fire and Water Pokémon do 20 less)", "Your Bench holds 3 (your opponent's Grass, Fire and Water Pokémon do 20 less)"], prompt: 'Parallel City: which way does it face?' }],
    stadiumFacing: (ctx) => (ctx.choices.pick === 1 ? ctx.me.id : ctx.opp.id),
  },
  // Reserved Ticket: heads, a card from the deck put on top of it once it's shuffled.
  'xy8-147': {
    blocked: (s) => (s.deckCount ? null : 'Your deck is empty'),
    play(ctx) {
      if (!ctx.flip()) return ctx.log('Reserved Ticket did nothing.');
      ctx.pend({ kind: 'pickFromDeck', source: 'Reserved Ticket', filter: 'any', toTop: true });
    },
  },
  // Super Rod: as Noble Victories'.
  'xy8-149': BW3_TRAINERS['bw3-95']!,
};

export const XY8_ENERGY: Record<string, EnergyEffect> = {
  // Burning Energy: Fire Energy, for a Fire Pokémon only; discarded by its Pokémon's attack, attached to it again after (engine.ts).
  'xy8-151': typedEnergy('fire', 'Burning Energy', { burning: true }),
};
