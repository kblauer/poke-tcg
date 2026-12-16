// Burning Shadows (sm3) Abilities, by card id. Every Ability is a kind of its own (agreed: ABILITY).
// As older Abilities worded the same: Guts (Dark Explorers Cofagrigus's Durable Body: `fortitude`), Thick Fat (Furious Fists
// Hariyama's), Toppling Wind (Plasma Storm Aggron's). Stance asks Mist Concealment's question (`mayUse` 'mistConcealment',
// the prevention through the opponent's next turn); Evoshock and Initialize ask questions of their own (`mayUse` 'evoshock',
// 'initialize'). Several are the engine's own rules, named by a flag: Disgusting Pollen (`basicLock`, attackError, as
// Intimidating Ring), Luminous Barrier (`guardFrom: 'gxOrEX'`, attacks.ts' neutral), More Poison (`morePoison`, betweenTurns),
// Light's End (`damageProofFrom`, attacks.ts), Heal Block (`healBlock` with `healBlockPartner`: Solrock), Shadow Hunt
// (`shadowHunt`, usableAttacks' `discard`), Wimp Out (`wimpOut`, refreshHideout and retreatCost).
// Its cards first printed as SM Black Star Promos (Seviper, Necrozma-GX, Lucario, Marshadow-GX) are played here,
// each print by its own id, the promos as them (SMP_REPRINTS, smp.ts); its other alternate prints play through bw-reprints.ts.
// From the text, agreed with the user (2026-12-15): More Poison adds up, 1 more for each Seviper with it working (as printed on each);
// Wimp Out's "your first turn" is its player's first turn of the game (turns 1 and 2); Light's End stops the damage of any
// Colorless Pokémon's attack, the player's own too; Shadow Hunt reads the Basic Pokémon cards in the discard pile, each card's
// attacks once however many copies, and their GX attacks go through the GX marker (step 2's rule); Dark Invitation can be
// used with nothing to find (the hand is still shown), and puts down a Basic Pokémon if there is one and room (the player's
// pick); Restoration's Darkness Energy card is basic or Special (energyCardOf), the player's pick; Secret Spring's Fairy
// Energy card too; Honey Gather takes up to 2 basic Energy cards, shown.
import { lookupCard } from '../cards.js';
import { newInPlay } from '../engine.js';
import { attachBlocked, energyFromHand, ownTargets, pokemonAt, type PowerEffect, type PowerSituation } from '../powers.js';
import { activeStadium, openBenchSlot, pokemonName } from '../status.js';
import { BW3_POWERS } from './bw3-powers.js';
import { BW6_POWERS } from './bw6-powers.js';
import { ABILITY, energyCardOf, onEvolveMay } from './common.js';
import { XY3_POWERS } from './xy3-powers.js';

/** The Fairy Energy cards (basic or Special) in the hand (Secret Spring). */
const fairyInHand = (s: Pick<PowerSituation, 'me' | 'cards'>) => s.me.hand.filter((c) => lookupCard(s.cards, c.defId).kind === 'energy' && energyCardOf(s.cards, c, 'fairy'));

/** Necrozma-GX's Light's End and Marshadow-GX's Shadow Hunt (each on 3 prints). */
const LIGHTS_END: PowerEffect = { ...ABILITY, damageProofFrom: 'colorless' };
const SHADOW_HUNT: PowerEffect = { ...ABILITY, shadowHunt: true };

export const SM3_POWERS: Record<string, PowerEffect> = {
  // Vileplume – Disgusting Pollen: as the Active Pokémon, the opponent's Basic Pokémon can't attack.
  'sm3-6': { ...ABILITY, basicLock: true },
  // Heracross – Guts: as Durable Body.
  'sm3-11': BW3_POWERS['bw3-47']!,
  // Wimpod – Wimp Out: no Retreat Cost during its player's first turn.
  'sm3-16': { ...ABILITY, wimpOut: true },
  // Alolan Ninetales – Luminous Barrier: nothing from the opponent's Pokémon-GX or Pokémon-EX's attacks.
  'sm3-28': { ...ABILITY, guardFrom: 'gxOrEX' },
  // Azumarill – Thick Fat: as Furious Fists Hariyama's.
  'sm3-35': XY3_POWERS['xy3-52']!,
  // Raichu – Evoshock: evolved from the hand, the opponent's Active Pokémon may be left Paralyzed.
  'sm3-41': { ...ABILITY, ...onEvolveMay('evoshock', 'Evoshock') },
  // Seviper – More Poison: 1 more damage counter on the opponent's Poisoned Pokémon between turns.
  'sm3-50': { ...ABILITY, morePoison: true },
  // Dusknoir – Dark Invitation: once a turn, the opponent's hand shown, a Basic Pokémon from it onto their Bench with 3 damage counters.
  'sm3-53': {
    ...ABILITY,
    oncePerTurn: true,
    use(ctx) {
      ctx.log(`Dark Invitation: your opponent's hand: ${ctx.opp.hand.map((c) => lookupCard(ctx.state.cards, c.defId).name).join(', ') || 'no cards'}.`);
      ctx.pend({ kind: 'oppHandBasics', source: 'Dark Invitation', counters: 3 });
    },
  },
  // Necrozma-GX – Light's End: no damage from attacks by Colorless Pokémon.
  'sm3-63': LIGHTS_END,
  'sm3-134': LIGHTS_END,
  'sm3-153': LIGHTS_END,
  // Rhyperior – Toppling Wind: as Plasma Storm Aggron's.
  'sm3-67': BW6_POWERS['bw6-80']!,
  // Lunatone – Heal Block: with Solrock in play, no Pokémon can be healed (engine.ts' healBlocked).
  'sm3-68': { ...ABILITY, healBlock: true, healBlockPartner: 'Solrock' },
  // Lucario – Stance: evolved from the hand, every effect of the opponent's attacks on it prevented through their next turn.
  'sm3-71': { ...ABILITY, ...onEvolveMay('mistConcealment', 'Stance') },
  // Marshadow-GX – Shadow Hunt: it can use the attacks of the Basic Pokémon in the discard pile.
  'sm3-80': SHADOW_HUNT,
  'sm3-137': SHADOW_HUNT,
  'sm3-156': SHADOW_HUNT,
  // Darkrai-GX – Restoration: once a turn, from the discard pile onto the Bench, then a Darkness Energy card from the discard pile onto it.
  'sm3-88': {
    ...ABILITY,
    fromZone: 'discard',
    blockedFrom: (s) => (openBenchSlot(s.me, s.cards, s.stadium) < 0 ? 'Your Bench is full' : null),
    useFrom(ctx) {
      const slot = openBenchSlot(ctx.me, ctx.state.cards, activeStadium(ctx.state)?.card);
      if (slot < 0) return;
      ctx.me.discard = ctx.me.discard.filter((c) => c !== ctx.card);
      ctx.me.bench[slot] = newInPlay(ctx.card, ctx.state.turn);
      ctx.log(`Restoration: put ${lookupCard(ctx.state.cards, ctx.card.defId).name} onto the Bench.`);
      if (ctx.me.discard.some((c) => lookupCard(ctx.state.cards, c.defId).kind === 'energy' && energyCardOf(ctx.state.cards, c, 'darkness'))) {
        ctx.pend({ kind: 'attachFromDiscard', source: 'Restoration', count: 1, target: slot, type: 'darkness', typedCards: true });
      }
    },
  },
  // Gardevoir-GX – Secret Spring: once a turn, a Fairy Energy card from the hand onto 1 of the player's Pokémon.
  'sm3-93': {
    ...ABILITY,
    oncePerTurn: true,
    blocked: (s) => (fairyInHand(s).length ? null : 'You have no Fairy Energy card in your hand'),
    choices: (s, c) => [
      { kind: 'handCard', field: 'cardUid', options: fairyInHand(s), prompt: 'Secret Spring: choose a Fairy Energy card from your hand' },
      ...(c.cardUid ? [{ kind: 'ownPokemon' as const, field: 'to' as const, options: ownTargets(s.me), prompt: 'Choose one of your Pokémon to attach it to' }] : []),
    ],
    use(ctx) {
      const card = ctx.me.hand.find((c) => c.uid === ctx.choices.cardUid);
      const p = ctx.choices.to === undefined ? null : pokemonAt(ctx.me, ctx.choices.to);
      if (!card || !p) return;
      const blocked = attachBlocked(ctx.state.cards, [ctx.me, ctx.opp], p, card);
      if (blocked) return ctx.log(blocked);
      ctx.me.hand = ctx.me.hand.filter((c) => c !== card);
      p.energy.push(card);
      ctx.log(`Secret Spring: attached ${lookupCard(ctx.state.cards, card.defId).name} to ${pokemonName(ctx.state, p)}.`);
      energyFromHand(ctx.state, ctx.me, ctx.choices.to!, card);
    },
  },
  // Ribombee – Honey Gather: once a turn, up to 2 basic Energy cards from the deck into the hand, shown.
  'sm3-96': {
    ...ABILITY,
    oncePerTurn: true,
    blocked: (s) => (s.counts.deck ? null : 'Your deck is empty'),
    use: (ctx) => ctx.pend({ kind: 'pickFromDeck', source: 'Honey Gather', filter: 'basicEnergy', count: 2, reveal: true, optional: true }),
  },
  // Porygon-Z – Initialize: evolved from the hand, each of the opponent's Evolved Pokémon may be devolved, the card into their hand.
  'sm3-105': { ...ABILITY, ...onEvolveMay('initialize', 'Initialize') },
};
