// BREAKthrough (xy8) Abilities, by card id. Every Ability is a kind of its own (agreed: ABILITY). Several are the engine's own
// rules, named by a flag: Dignified Fighter (attacks.ts' `allyMore` for Basic Pokémon), Sparkling Induction (`retreatChange`),
// Shining Body (`damageReductionWith`), My Way (retreatCost's `myWay`), Thick Fat (`typeGuard`), Fright Night (refreshHideout's
// `toolsMuted`, as Tool Concealment), Bench Barrier (Black & White Mr. Mime's), Calming Aroma (attackError), Retreat Aid
// (Undaunted Dodrio's), Plump Body (`damageReduction`). Gothic Fear and Twisted Incantation are `mayUse` questions as the
// Pokémon evolves (onEvolveMay); Magnetic Circuit is Deluge's for Lightning; Stand In is Rush In; Premonition is Unown's
// Flash (arrangeTop).
// From the text, agreed with the user (2026-12-13): Energy Color's coin is flipped once a turn, whatever it shows, and its basic Energy
// card goes to any of the player's Pokémon; Abyssal Hand needs fewer than 5 cards in the hand; Dignified Fighter adds up,
// one for each Empoleon (as Fight Song), to the opponent's Active Pokémon only; Sparkling Induction counts the Magnemite
// (any of them) on the Bench; Magnetic Circuit's "Lightning Energy card" is basic or Special; Shining Body's "any Lightning
// Energy attached" is any Energy providing Lightning (Rainbow Energy too); Gothic Fear confuses the opponent's Active Pokémon
// first, then the player's; Twisted Incantation's draw counts the opponent's Prize cards left; My Way's Stadium is either
// player's; Thick Fat stops 30 from the opponent's Fire or Water Pokémon (as the older Thick Fat); Stand In and Premonition
// as their older wordings; Fright Night stops every Pokémon Tool in play while Yveltal is the Active Pokémon, both players'
// (Spirit Links too); Calming Aroma takes 1 Fairy Energy off each attack's cost for each Florges in play (only a Fairy one,
// never a Colorless one); Floral Breeze needs damage or a Special Condition on the Active Pokémon, and removes one Special
// Condition (the player's pick when it has several); Second Coat swaps a basic Energy card on the Active Pokémon for a basic
// Energy card of another type from the discard pile (the old one discarded).
import { isBasicEnergy, lookupCard } from '../cards.js';
import { energyProvided, type InPlayPokemon } from '../engine.js';
import { energyFromHand, ownTargets, pokemonAt, type PowerEffect, type PowerSituation } from '../powers.js';
import { toDiscard, clearSpecialConditions, hasSpecialCondition, pokemonName } from '../status.js';
import { swapActive } from '../trainers.js';
import { ABILITY, energyCardOf, onEvolveMay, onlyBenched } from './common.js';
import { BW9_POWERS } from './bw9-powers.js';

/** Lightning Energy cards (basic or Special) in the hand (Magnetic Circuit). */
const handLightning = (s: Pick<PowerSituation, 'me' | 'cards'>) => s.me.hand.filter((c) => lookupCard(s.cards, c.defId).kind === 'energy' && energyCardOf(s.cards, c, 'lightning'));

/** Second Coat: the basic Energy cards on the Active Pokémon, and those in the discard pile of another type than `not`. */
const coatOn = (s: Pick<PowerSituation, 'me' | 'cards'>) => (s.me.active?.energy ?? []).filter((e) => !e.provides && isBasicEnergy(lookupCard(s.cards, e.defId)));
const coatFrom = (s: Pick<PowerSituation, 'me' | 'cards'>, not?: string) => s.me.discard.filter((c) => {
  const d = lookupCard(s.cards, c.defId);
  return isBasicEnergy(d) && d.kind === 'energy' && d.energyType !== not;
});
const typeOf = (s: Pick<PowerSituation, 'cards'>, uid: string | undefined, among: { uid: string; defId: string }[]) => {
  const c = among.find((e) => e.uid === uid);
  const d = c && lookupCard(s.cards, c.defId);
  return d?.kind === 'energy' ? d.energyType : undefined;
};

/** Floral Breeze: the Active Pokémon has damage or a Special Condition. */
const breezeFor = (p: InPlayPokemon | null) => !!p && (p.damage > 0 || hasSpecialCondition(p));

export const XY8_POWERS: Record<string, PowerEffect> = {
  // Vivillon – Energy Color: once a turn, a coin; heads, a basic Energy card from the deck to any of the player's Pokémon.
  'xy8-15': {
    ...ABILITY,
    oncePerTurn: true,
    blocked: (s) => (s.counts.deck ? null : 'Your deck is empty'),
    use(ctx) {
      if (!ctx.flip()) return ctx.log('Energy Color: tails.');
      ctx.pend({ kind: 'pickFromDeck', source: 'Energy Color', filter: 'basicEnergy', attach: true, optional: true });
    },
  },

  // Octillery – Abyssal Hand: once a turn, cards drawn until the hand has 5.
  'xy8-33': {
    ...ABILITY,
    oncePerTurn: true,
    blocked: (s) => (s.me.hand.length >= 5 ? 'You already have 5 or more cards in your hand' : s.counts.deck ? null : 'Your deck is empty'),
    use(ctx) {
      const drawn = ctx.me.deck.splice(0, 5 - ctx.me.hand.length);
      ctx.me.hand.push(...drawn);
      ctx.log(`Abyssal Hand: drew ${drawn.length} card${drawn.length === 1 ? '' : 's'}.`);
    },
  },

  // Empoleon – Dignified Fighter: the player's Basic Pokémon's attacks do 20 more to the opponent's Active Pokémon (attacks.ts).
  'xy8-38': { ...ABILITY, allyMore: { amount: 20, basicOnly: true } },

  // Magnemite – Sparkling Induction: as the Active Pokémon, 1 less to retreat for each Magnemite on the Bench.
  'xy8-51': {
    ...ABILITY,
    retreatChange: (p, cards, owner) => (owner.active === p ? -owner.bench.filter((q) => q && lookupCard(cards, q.card.defId).name === 'Magnemite').length : 0),
  },

  // Magnezone – Magnetic Circuit: a Lightning Energy card from the hand onto any of the player's Pokémon, as often as they like.
  'xy8-54': {
    ...ABILITY,
    blocked: (s) => (handLightning(s).length ? null : 'No Lightning Energy in your hand'),
    choices: (s) => [
      { kind: 'handCard', field: 'cardUid', options: handLightning(s), prompt: 'Choose a Lightning Energy from your hand' },
      { kind: 'ownPokemon', field: 'to', options: ownTargets(s.me), prompt: 'Attach it to' },
    ],
    use(ctx) {
      const i = ctx.me.hand.findIndex((c) => c.uid === ctx.choices.cardUid);
      const to = ctx.choices.to === undefined ? null : pokemonAt(ctx.me, ctx.choices.to);
      if (i < 0 || !to) return;
      const [energy] = ctx.me.hand.splice(i, 1);
      to.energy.push(energy!);
      ctx.log(`Magnetic Circuit: attached ${lookupCard(ctx.state.cards, energy!.defId).name} to ${pokemonName(ctx.state, to)}.`);
      energyFromHand(ctx.state, ctx.me, ctx.choices.to!, energy!);
    },
  },

  // Raikou – Shining Body: with any Lightning Energy attached, 20 less attack damage to it.
  'xy8-55': { ...ABILITY, damageReductionWith: { amount: 20, type: 'lightning' } },

  // Haunter – Gothic Fear: played from the hand to evolve, both Active Pokémon may be left Confused.
  'xy8-59': { ...ABILITY, ...onEvolveMay('gothicFear', 'Gothic Fear') },

  // Mismagius – Twisted Incantation: played from the hand to evolve, the opponent may shuffle their hand into their deck and draw
  // a card for each of their Prize cards left.
  'xy8-66': { ...ABILITY, ...onEvolveMay('twistedIncantation', 'Twisted Incantation') },

  // Cresselia – My Way: with any Stadium card in play, no Retreat Cost (retreatCost).
  'xy8-70': { ...ABILITY, myWay: true },

  // Mamoswine – Thick Fat: 30 less attack damage to it from Fire and Water Pokémon.
  'xy8-82': { ...ABILITY, typeGuard: { types: ['fire', 'water'], amount: 30 } },

  // Gallade – Premonition: once a turn, the top 5 cards of the deck put back in any order.
  'xy8-84': {
    ...ABILITY,
    oncePerTurn: true,
    blocked: (s) => (s.counts.deck ? null : 'Your deck is empty'),
    use: (ctx) => ctx.pend({ kind: 'arrangeTop', source: 'Premonition', count: Math.min(5, ctx.me.deck.length) }),
  },

  // Zoroark – Stand In: once a turn, from the Bench, switched with the player's Active Pokémon.
  'xy8-91': {
    ...ABILITY,
    oncePerTurn: true,
    blocked: (s) => onlyBenched(s, 'Zoroark') ?? (s.me.active ? null : 'You have no Active Pokémon'),
    use(ctx) {
      if (typeof ctx.sourceTarget === 'number') swapActive(ctx.state, ctx.me, ctx.sourceTarget);
    },
  },

  // Yveltal – Fright Night: as the Active Pokémon, no Pokémon Tool card in play has any effect (refreshHideout).
  'xy8-94': { ...ABILITY, frightNight: true },

  // Mr. Mime – Bench Barrier: no attack damage to the player's Benched Pokémon (Black & White Mr. Mime's).
  'xy8-97': BW9_POWERS['bw9-47']!,

  // Florges – Calming Aroma: the player's Pokémon's attacks cost 1 Fairy Energy less (attackError).
  'xy8-103': { ...ABILITY, calmingAroma: true },

  // Florges BREAK – Floral Breeze: once a turn, 30 healed from the Active Pokémon and a Special Condition removed.
  'xy8-104': {
    ...ABILITY,
    oncePerTurn: true,
    blocked: (s) => (breezeFor(s.me.active) ? null : 'Your Active Pokémon has no damage or Special Conditions'),
    use(ctx) {
      const p = ctx.me.active;
      if (!p) return;
      if (p.damage > 0) {
        const healed = Math.min(30, p.damage);
        p.damage -= healed;
        ctx.log(`Floral Breeze: healed ${healed} damage from ${pokemonName(ctx.state, p)}.`);
      }
      const conditions = (p.condition ? 1 : 0) + (p.poison ? 1 : 0) + (p.burned ? 1 : 0);
      if (conditions > 1) ctx.pend({ kind: 'removeCondition', source: 'Floral Breeze', target: 'active' });
      else if (conditions) {
        clearSpecialConditions(p);
        ctx.log(`Floral Breeze: ${pokemonName(ctx.state, p)} has no Special Condition now.`);
      }
    },
  },

  // Dodrio – Retreat Aid: on the Bench, the Active Pokémon (any) retreats for 2 less (retreatAid).
  'xy8-117': { ...ABILITY, retreatAidCost: 2, retreatAidAll: true },

  // Snorlax – Plump Body: 30 less attack damage to it.
  'xy8-118': { ...ABILITY, damageReduction: 30 },

  // Smeargle – Second Coat: once a turn, a basic Energy card on the Active Pokémon swapped for one of another type from the discard pile.
  'xy8-123': {
    ...ABILITY,
    oncePerTurn: true,
    blocked(s) {
      const on = coatOn(s);
      return on.some((e) => coatFrom(s, typeOf(s, e.uid, on)).length) ? null : 'No basic Energy card on your Active Pokémon to swap for another type in your discard pile';
    },
    choices(s, c) {
      const on = coatOn(s).filter((e) => coatFrom(s, typeOf(s, e.uid, coatOn(s))).length);
      if (c.energyUid === undefined) return [{ kind: 'attachedEnergy', field: 'energyUid', options: on, prompt: 'Second Coat: choose a basic Energy card on your Active Pokémon' }];
      return [
        { kind: 'attachedEnergy', field: 'energyUid', options: on, prompt: 'Second Coat: choose a basic Energy card on your Active Pokémon' },
        { kind: 'discardCard', field: 'cardUid', options: coatFrom(s, typeOf(s, c.energyUid, on)), prompt: 'Second Coat: choose a basic Energy card of another type from your discard pile' },
      ];
    },
    use(ctx) {
      const p = ctx.me.active;
      const old = p?.energy.find((e) => e.uid === ctx.choices.energyUid && !e.provides);
      const swap = old && ctx.me.discard.find((c) => c.uid === ctx.choices.cardUid);
      if (!p || !old || !swap || energyProvided(old, ctx.state.cards).type === energyProvided(swap, ctx.state.cards).type) return;
      p.energy = p.energy.filter((e) => e !== old);
      ctx.me.discard = ctx.me.discard.filter((c) => c !== swap);
      p.energy.push(swap);
      toDiscard(ctx.me, old);
      ctx.log(`Second Coat: swapped ${lookupCard(ctx.state.cards, old.defId).name} on ${pokemonName(ctx.state, p)} for ${lookupCard(ctx.state.cards, swap.defId).name}.`);
    },
  },
};
