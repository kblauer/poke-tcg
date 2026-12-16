// Flashfire (xy2) Abilities, by card id. Every Ability is a kind of its own (agreed: ABILITY). Big Jump is Leave It to the Wind
// (Plasma Storm's Jumpluff); Thorn Tempest is Evolutionary Thunder's question (a damage counter on each of the opponent's
// Pokémon). Dragalge (xy2-71) reprints the XY Black Star Promo XY10 word for word, so its Poison Barrier is keyed on that first
// print (`xyp-XY10`).
// From the text: Adaptive Evolution lets the Pokémon evolve on its player's first turn or the turn it was played (evolveError),
// keeping evolving's other limits; Leaf Draw takes a Grass Energy card, basic or Special (energyCardOf); Intimidating Mane
// prevents damage only (not other effects) from the opponent's Basic Pokémon, Pokémon-EX among them; Counterattack Quills works
// only while its Pokémon is the Active one, even as it's Knocked Out (as Spiky Shield); Energy Grace Knocks Milotic Out first,
// its Energy cards going to the discard pile with it (so they can be attached again), then up to 3 basic Energy cards from the
// discard pile go to the one Pokémon picked (not a Pokémon-EX), the opponent taking a Prize card for Milotic as usual; Shadow
// Void may Knock Dusknoir Out (as Damage Swap); Flower Veil adds up, one for each Floette (as Dark Shade); Poison Barrier works
// from anywhere in play; Gooey Regeneration needs damage to heal and an Energy card to discard; Stir and Snooze is Deep Sleep
// for its own Pokémon.
import { hasType, isBasicEnergy, lookupCard, type CardLibrary } from '../cards.js';
import type { CardInstance, InPlayPokemon, Target } from '../engine.js';
import { pokemonAt, type PowerEffect, type PowerSituation } from '../powers.js';
import { toDiscard, cleanCard, countersMoved, inPlayDef, pokemonName } from '../status.js';
import { targetsOf } from '../trainers.js';
import { BW6_POWERS } from './bw6-powers.js';
import { ABILITY, energyCardOf, inPlay, onEvolveMay } from './common.js';

/** The Grass Energy cards in the hand (Leaf Draw). */
const grassInHand = (s: Pick<PowerSituation, 'me' | 'cards'>) => s.me.hand.filter((c) => lookupCard(s.cards, c.defId).kind === 'energy' && energyCardOf(s.cards, c, 'grass'));

/** A basic Energy card (Energy Grace). */
const basicEnergy = (cards: CardLibrary, c: CardInstance) => isBasicEnergy(lookupCard(cards, c.defId));

/** The player's Pokémon Energy Grace can attach to: not Milotic itself, nor a Pokémon-EX. */
const graceTargets = (s: Pick<PowerSituation, 'me' | 'cards' | 'source'>) => targetsOf(s.me).filter((t) => t !== s.source && !inPlayDef(s.cards, pokemonAt(s.me, t)!).pokemonEX);

/** The Energy cards attached to a Pokémon (not a Pokémon attached as Energy). */
const energyCardsOn = (p: InPlayPokemon) => p.energy.filter((e) => !e.provides);

export const XY2_POWERS: Record<string, PowerEffect> = {
  // Caterpie, Metapod – Adaptive Evolution: it can evolve on its player's first turn or the turn it's played (evolveError).
  'xy2-1': { ...ABILITY, adaptiveEvolution: true },
  'xy2-2': { ...ABILITY, adaptiveEvolution: true },

  // Shiftry – Leaf Draw: once a turn, a Grass Energy card from the hand discarded, then 3 cards drawn.
  'xy2-7': {
    ...ABILITY,
    oncePerTurn: true,
    blocked: (s) => (grassInHand(s).length ? null : 'You have no Grass Energy card in your hand'),
    choices: (s) => [{ kind: 'handCard', field: 'cardUid', options: grassInHand(s), prompt: 'Leaf Draw: choose a Grass Energy card to discard' }],
    use(ctx) {
      const card = ctx.me.hand.find((c) => c.uid === ctx.choices.cardUid);
      if (!card) return;
      ctx.me.hand = ctx.me.hand.filter((c) => c !== card);
      toDiscard(ctx.me, card);
      const drawn = ctx.me.deck.splice(0, 3);
      ctx.me.hand.push(...drawn);
      ctx.log(`Leaf Draw: discarded ${lookupCard(ctx.state.cards, card.defId).name}; drew ${drawn.length} card${drawn.length === 1 ? '' : 's'}.`);
    },
  },

  // Pyroar – Intimidating Mane: no damage to it from the opponent's Basic Pokémon's attacks (attacks.ts).
  'xy2-20': { ...ABILITY, basicDamageProof: true },

  // Qwilfish – Counterattack Quills: as the Active Pokémon, damaged by the opponent's attack, 2 damage counters on the Attacking Pokémon.
  'xy2-21': {
    ...ABILITY,
    onAttackDamage(ctx, pokemon) {
      if (ctx.opp.active !== pokemon) return;
      ctx.attacker.damage += 20;
      ctx.log(`Counterattack Quills put 2 damage counters on ${ctx.attackerDef.name}.`, ctx.opp.id);
    },
  },

  // Milotic – Energy Grace: once a turn, Milotic Knocked Out; then 3 basic Energy cards from the discard pile to 1 of the player's Pokémon (not a Pokémon-EX).
  'xy2-23': {
    ...ABILITY,
    oncePerTurn: true,
    blocked(s) {
      if (!graceTargets(s).length) return 'You have no other Pokémon (not a Pokémon-EX) to attach Energy to';
      const own = energyCardsOn(pokemonAt(s.me, s.source)!);
      return [...s.me.discard, ...own].some((c) => basicEnergy(s.cards, c)) ? null : 'You have no basic Energy cards to attach';
    },
    choices: (s) => [{ kind: 'ownPokemon', field: 'to', options: graceTargets(s), prompt: 'Energy Grace: attach 3 basic Energy cards from your discard pile to which Pokémon?' }],
    use(ctx) {
      const to: Target | undefined = ctx.choices.to;
      const name = pokemonName(ctx.state, ctx.source);
      // Knocked Out first: its Energy cards are in the discard pile before the ones to attach are picked.
      const energy = energyCardsOn(ctx.source);
      ctx.source.energy = ctx.source.energy.filter((e) => !energy.includes(e));
      toDiscard(ctx.me, ...energy.map(cleanCard));
      ctx.source.damage = Math.max(ctx.source.damage, inPlayDef(ctx.state.cards, ctx.source).hp);
      ctx.log(`Energy Grace: ${name} is Knocked Out.`);
      const target = to === undefined ? undefined : pokemonAt(ctx.me, to);
      if (target && target !== ctx.source && ctx.me.discard.some((c) => basicEnergy(ctx.state.cards, c))) ctx.pend({ kind: 'attachFromDiscard', source: 'Energy Grace', count: 3, target: to! });
    },
  },

  // Dusknoir – Shadow Void: as often as the player likes, a damage counter moved from another of their Pokémon to it.
  'xy2-40': {
    ...ABILITY,
    blocked: (s) => (targetsOf(s.me).some((t) => t !== s.source && pokemonAt(s.me, t)!.damage > 0) ? null : 'None of your other Pokémon have damage counters'),
    choices: (s) => [{ kind: 'ownPokemon', field: 'from', options: targetsOf(s.me).filter((t) => t !== s.source && pokemonAt(s.me, t)!.damage > 0), prompt: 'Shadow Void: move a damage counter from' }],
    use(ctx) {
      const from = pokemonAt(ctx.me, ctx.choices.from!);
      if (!from || from === ctx.source || from.damage < 10) return;
      from.damage -= 10;
      countersMoved(ctx.state, from, 10);
      ctx.source.damage += 10;
      ctx.log(`Shadow Void: moved a damage counter from ${pokemonName(ctx.state, from)} to ${pokemonName(ctx.state, ctx.source)}.`);
    },
  },

  // Forretress – Thorn Tempest: as it evolves from the hand, may put a damage counter on each of the opponent's Pokémon.
  'xy2-60': { ...ABILITY, ...onEvolveMay('evoThunder', 'Thorn Tempest') },

  // Floette – Flower Veil: 20 more HP for each of its player's Grass Pokémon.
  'xy2-64': {
    ...ABILITY,
    refresh(state, owner) {
      for (const p of inPlay(owner)) if (hasType(inPlayDef(state.cards, p), 'grass')) p.hpPlus = (p.hpPlus ?? 0) + 20;
    },
  },

  // Dragalge (XY10, reprinted as xy2-71) – Poison Barrier: the opponent's Poisoned Active Pokémon can't retreat (poisonBarred).
  'xyp-XY10': { ...ABILITY, poisonBarrier: true },

  // Goodra – Gooey Regeneration: as often as the player likes, an Energy card attached to it discarded, 60 healed from it.
  'xy2-74': {
    ...ABILITY,
    blocked(s) {
      const goodra = pokemonAt(s.me, s.source)!;
      if (!energyCardsOn(goodra).length) return `${inPlayDef(s.cards, goodra).name} has no Energy attached`;
      return goodra.damage ? null : `${inPlayDef(s.cards, goodra).name} has no damage to heal`;
    },
    choices: (s) => [{ kind: 'attachedEnergy', field: 'energyUid', options: energyCardsOn(pokemonAt(s.me, s.source)!), prompt: 'Gooey Regeneration: choose an Energy card to discard' }],
    use(ctx) {
      const card = ctx.source.energy.find((e) => e.uid === ctx.choices.energyUid && !e.provides);
      if (!card) return;
      ctx.source.energy = ctx.source.energy.filter((e) => e !== card);
      toDiscard(ctx.me, cleanCard(card));
      const healed = Math.min(60, ctx.source.damage);
      ctx.source.damage -= healed;
      ctx.log(`Gooey Regeneration: discarded ${lookupCard(ctx.state.cards, card.defId).name}; healed ${healed} damage from ${pokemonName(ctx.state, ctx.source)}.`);
    },
  },

  // Snorlax – Stir and Snooze: while it's Asleep, 2 coins between turns; it wakes up only on 2 heads (betweenTurns).
  'xy2-80': { ...ABILITY, stirAndSnooze: true },

  // Lopunny – Big Jump: as Leave It to the Wind (Plasma Storm's Jumpluff).
  'xy2-85': BW6_POWERS['bw6-3']!,
};
