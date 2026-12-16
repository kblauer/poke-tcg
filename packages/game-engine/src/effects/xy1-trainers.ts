// XY (xy1) Trainer cards and Special Energy, by card id: the ones that aren't word-for-word reprints (bw-reprints.ts). Cassius,
// Shauna and Team Flare Grunt are Supporters; Hard Charm and Muscle Band are Pokémon Tools read where they apply (attacks.ts:
// Hard Charm as Buffer Piece, Muscle Band's `toolMore`); Fairy Garden and Shadow Circle are Stadiums (retreatModifier; Shadow
// Circle in attacks.ts's Weakness). Shauna is Professor Oak's Research (Expedition); Rainbow Energy is Team Rocket's.
// From the text: Cassius can't shuffle away the player's only Pokémon in play (as Super Scoop Up), nor an Active Pokémon held
// in place (Jaw Clamp); Evosoda keeps evolving's usual limits (not on the first turn, nor on a Pokémon played or evolved this
// turn) and finds a card that evolves the Pokémon chosen first; Fairy Garden and Shadow Circle read "any Fairy (Darkness)
// Energy attached" as Energy providing it (Rainbow Energy too); Max Revive takes any Pokémon card; Super Potion needs a damaged
// Pokémon and discards an Energy card from it only if it has one; Team Flare Grunt's Energy card is picked, and Brock's
// Protection, Unown K's Keep and Legendary Body keep it.
import { isPokemonCard, lookupCard, type PokemonCardDef } from '../cards.js';
import { activeLock, counts, discardTheirEnergy, energyPool, evolvesOnto, type InPlayPokemon } from '../engine.js';
import { energyKept, evolutionBlocked, pokemonAt, trainerProof } from '../powers.js';
import { toDiscard, energyProtected, inPlayDef, pokemonName } from '../status.js';
import { targetsOf, type EnergyEffect, type TrainerEffect, type TrainerSituation } from '../trainers.js';
import { shuffleIntoDeck } from './dp1.js';
import { ECARD1_TRAINERS } from './ecard1-trainers.js';
import { tool } from './neo1-trainers.js';
import { ROCKET_ENERGY } from './rocket-trainers.js';

/** The player's Pokémon Evosoda can evolve: in play since before this turn. */
const evosodaTargets = (s: TrainerSituation) => targetsOf(s.me).filter((t) => pokemonAt(s.me, t)!.playedTurn < s.turn);

/** The Pokémon cards in the discard pile (Max Revive). */
const pokemonInDiscard = (s: TrainerSituation) => s.me.discard.filter((c) => isPokemonCard(lookupCard(s.cards, c.defId)));

/** The Energy cards Team Flare Grunt may discard from the opponent's Active Pokémon (none while it's protected). */
const gruntEnergy = (s: TrainerSituation) => {
  const p = s.opp.active;
  if (!p || energyProtected(s.cards, p) || energyKept(s.opp, [s.opp, s.me], s.cards, p) || trainerProof(s.opp, [s.me, s.opp], s.cards, p)) return [];
  return p.energy.filter((e) => !e.provides && !energyKept(s.opp, [s.opp, s.me], s.cards, p, e));
};

/** Has any Energy providing `type` attached (Fairy Garden, Shadow Circle). */
const hasEnergyOf = (p: InPlayPokemon, cards: TrainerSituation['cards'], type: 'fairy' | 'darkness') => energyPool(p, cards).some((e) => counts(e, type));

export const XY1_TRAINERS: Record<string, TrainerEffect> = {
  // Cassius (Supporter): one of the player's Pokémon and every card attached shuffled into the deck.
  'xy1-115': {
    supporter: true,
    blocked: (s) => (targetsOf(s.me).length < 2 ? "You can't shuffle your only Pokémon in play into your deck" : null),
    choices: (s) => [
      { kind: 'pokemon', field: 'target', side: 'own', options: targetsOf(s.me).filter((t) => t !== 'active' || !activeLock(s.me, [s.me, s.opp], s.cards)), prompt: 'Choose a Pokémon to shuffle into your deck' },
    ],
    play(ctx) {
      const p = pokemonAt(ctx.me, ctx.choices.target!);
      if (p) shuffleIntoDeck(ctx, ctx.me, p);
    },
  },
  // Evosoda: a card from the deck that evolves one of the player's Pokémon put onto it.
  'xy1-116': {
    blocked: (s) => (s.turn <= 2 ? "You can't use Evosoda during your first turn" : !evosodaTargets(s).length ? 'None of your Pokémon was in play before this turn' : s.deckCount ? null : 'Your deck is empty'),
    choices: (s) => [{ kind: 'pokemon', field: 'target', side: 'own', options: evosodaTargets(s), prompt: 'Choose a Pokémon to evolve' }],
    play(ctx) {
      const target = ctx.choices.target!;
      const p = pokemonAt(ctx.me, target)!;
      const blocked = evolutionBlocked([ctx.me, ctx.opp], ctx.state.cards);
      const names = blocked
        ? []
        : [...new Set(ctx.me.deck.flatMap((c) => {
            const d = lookupCard(ctx.state.cards, c.defId);
            return isPokemonCard(d) && evolvesOnto(d as PokemonCardDef, inPlayDef(ctx.state.cards, p)) ? [d.name] : [];
          }))];
      if (names.length) return ctx.pend({ kind: 'evolveFromDeck', source: 'Evosoda', target, names });
      ctx.shuffleIntoDeck(ctx.me, []);
      ctx.log(blocked ? `${blocked}.` : `Evosoda: no card in the deck evolves ${pokemonName(ctx.state, p)}.`);
    },
  },
  // Fairy Garden (Stadium): no Retreat Cost for any Pokémon with Fairy Energy attached.
  'xy1-117': { stadium: true, retreatModifier: (_, p, cards) => (hasEnergyOf(p, cards, 'fairy') ? -99 : 0) },
  // Hard Charm: 20 less damage from the opponent's attacks, after Weakness and Resistance (attacks.ts).
  'xy1-119': tool('Hard Charm'),
  // Max Revive: a Pokémon card from the discard pile on top of the deck.
  'xy1-120': {
    blocked: (s) => (pokemonInDiscard(s).length ? null : 'You have no Pokémon in your discard pile'),
    choices: (s) => [{ kind: 'cards', field: 'discardUids', min: 1, max: 1, options: pokemonInDiscard(s), prompt: 'Choose a Pokémon to put on top of your deck' }],
    play(ctx) {
      const card = ctx.me.discard.find((c) => c.uid === ctx.choices.discardUids?.[0]);
      if (!card) return;
      ctx.me.discard = ctx.me.discard.filter((c) => c !== card);
      ctx.me.deck.unshift(card);
      ctx.log(`Put ${lookupCard(ctx.state.cards, card.defId).name} from the discard pile on top of the deck.`);
    },
  },
  // Muscle Band: 20 more from its Pokémon's attacks to the opponent's Active Pokémon, before Weakness and Resistance.
  'xy1-121': { ...tool('Muscle Band'), toolMore: () => 20 },
  // Professor's Letter: up to 2 basic Energy cards from the deck, shown.
  'xy1-123': {
    blocked: (s) => (s.deckCount ? null : 'Your deck is empty'),
    play: (ctx) => ctx.pend({ kind: 'pickFromDeck', source: "Professor's Letter", filter: 'basicEnergy', count: 2, reveal: true, optional: true }),
  },
  // Red Card: the opponent shuffles their hand into their deck and draws 4 cards.
  'xy1-124': {
    play(ctx) {
      const hand = ctx.opp.hand.splice(0);
      ctx.shuffleIntoDeck(ctx.opp, hand);
      ctx.log(`Shuffled ${hand.length} card${hand.length === 1 ? '' : 's'} from the hand into the deck.`, ctx.opp.id);
      ctx.draw(ctx.opp, 4);
    },
  },
  // Roller Skates: heads, 3 cards drawn.
  'xy1-125': {
    play(ctx) {
      if (ctx.flip()) ctx.draw(ctx.me, 3);
      else ctx.log('Roller Skates did nothing.');
    },
  },
  // Shadow Circle (Stadium): no Weakness for any Pokémon with Darkness Energy attached (attacks.ts).
  'xy1-126': { stadium: true },
  // Shauna (Supporter): as Professor Oak's Research (Expedition).
  'xy1-127': ECARD1_TRAINERS['ecard1-149']!,
  // Super Potion: 60 damage off one of the player's Pokémon, then an Energy card attached to it discarded.
  'xy1-128': {
    blocked: (s) => (targetsOf(s.me).some((t) => pokemonAt(s.me, t)!.damage > 0) ? null : 'None of your Pokémon have damage counters'),
    choices(s, c) {
      const specs: ReturnType<NonNullable<TrainerEffect['choices']>> = [
        { kind: 'pokemon', field: 'target', side: 'own', options: targetsOf(s.me).filter((t) => pokemonAt(s.me, t)!.damage > 0), prompt: 'Choose a Pokémon to heal' },
      ];
      const energy = c.target === undefined ? [] : (pokemonAt(s.me, c.target)?.energy.filter((e) => !e.provides) ?? []);
      return energy.length ? [...specs, { kind: 'cards', field: 'energyUids', min: 1, max: 1, options: energy, prompt: 'Choose an Energy card to discard' }] : specs;
    },
    play(ctx) {
      const p = pokemonAt(ctx.me, ctx.choices.target!)!;
      const healed = Math.min(60, p.damage);
      p.damage -= healed;
      ctx.log(`Healed ${healed} damage from ${pokemonName(ctx.state, p)}.`);
      const energy = p.energy.filter((e) => !e.provides);
      const gone = energy.find((e) => ctx.choices.energyUids?.includes(e.uid)) ?? energy[0];
      if (!gone) return;
      p.energy = p.energy.filter((e) => e !== gone);
      toDiscard(ctx.me, gone);
      ctx.log(`Discarded ${lookupCard(ctx.state.cards, gone.defId).name} from ${pokemonName(ctx.state, p)}.`);
    },
  },
  // Team Flare Grunt (Supporter): an Energy card attached to the opponent's Active Pokémon discarded.
  'xy1-129': {
    supporter: true,
    blocked: (s) => (gruntEnergy(s).length ? null : "Your opponent's Active Pokémon has no Energy card you can discard"),
    choices: (s) => [{ kind: 'cards', field: 'oppEnergyUids', min: 1, max: 1, options: gruntEnergy(s), prompt: "Choose an Energy card to discard from your opponent's Active Pokémon" }],
    play(ctx) {
      const p = ctx.opp.active;
      const gone = p?.energy.filter((e) => ctx.choices.oppEnergyUids?.includes(e.uid)) ?? [];
      if (!p || !gone.length) return;
      p.energy = p.energy.filter((e) => !gone.includes(e));
      discardTheirEnergy(ctx.state, ctx.opp, gone);
      ctx.log(`Discarded ${gone.map((e) => lookupCard(ctx.state.cards, e.defId).name).join(', ')} from ${pokemonName(ctx.state, p)}.`, ctx.opp.id);
    },
  },
};

export const XY1_ENERGY: Record<string, EnergyEffect> = {
  // Rainbow Energy: as Team Rocket's (a damage counter when attached from the hand).
  'xy1-131': ROCKET_ENERGY['base5-17']!,
};
