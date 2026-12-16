// Ultra Prism (sm5) Abilities, by card id. Every Ability is a kind of its own (agreed: ABILITY). Abilities on cards that reprint
// an SM Black Star Promo word for word are keyed on the promo, their first print (Wash Rotom SM94, Lucario SM95, Xurkitree-GX
// SM68, Dawn Wings Necrozma-GX SM101). Weather Guard plays as Green Shield, Water Bubble as Sun & Moon Araquanid-GX's
// (`typeDamageProof`), Incandescent Body as Blazing Mane (Dark Explorers' Arcanine), Flaming Fighter as Scorching Scales with 6
// damage counters (`scorchingScales` 60), Intimidating Fang as the older Intimidating Fang with 30, Solid Unit as Shell Shield
// (`benchImmuneAll`), Magnetic Circuit as BREAKthrough Magnezone's for Metal Energy cards, Flashing Head as Mighty Shield,
// Change Clothes as Tool Reversal once a turn, Illuminate as Sun & Moon Shiinotic's for a Fairy Pokémon, Invasion as Step In
// (Fossil Dragonite), Rock Hiding as a Retreat Cost lift (`retreatChange`).
// Agreed with the user (2026-12-15), from the text: Breath of the Leaves heals a damaged Pokémon of the player's with any Energy attached, only while Leafeon-GX
// is the Active Pokémon; Roto Motor counts the Pokémon Tool cards in the player's discard pile (`rotoMotor`, attackError);
// Blessings of the Frost is asked as Abomasnow evolves from the hand: a Water Energy card (basic or Special) from the discard
// pile to any of the player's Pokémon, or none; Freezing Gaze works as the Active Pokémon on the opponent's Pokémon-GX and
// Pokémon-EX in play, hands and discard piles, never on a Freezing Gaze (`freezingGaze`, garbotoxinStops, cardPowerError);
// Evolutionary Advantage lets Shinx evolve on turn 2 (the first turn of the player going second), a Shinx played that turn too
// (the user's, 2026-12-15, on Forbidden Light's Flabébé: `evolutionaryAdvantage`, evolveError); Chaotic Star and Nightmare Star are asked as the Pokémon is put onto the Bench
// from the hand during the turn (not in the setup): up to 2 Psychic (Darkness) Energy cards, basic or Special, from the hand
// to it (attachFromHand, not the turn's attachment); Precognitive Aura needs a Garchomp in play (the player's: "you have");
// Power Huddle adds 30 for each Passimian on the Bench to the player's Passimian's attacks against an Evolution Pokémon
// (`allyMore`'s `benchedOnly` and `toEvolved`), each one adding up; Earthen Shield covers each of the player's Metal Pokémon
// from attackers with any Special Energy card attached (`earthenShield`, attacks.ts).
import { lookupCard, namesMatch } from '../cards.js';
import { activeLock, counts, energyPool } from '../engine.js';
import { energyFromHand, ownTargets, pokemonAt, type PowerEffect, type PowerSituation } from '../powers.js';
import { evolvedFromHand, inPlayDef, pokemonName } from '../status.js';
import { swapActive } from '../trainers.js';
import { BW4_POWERS } from './bw4-powers.js';
import { BW7_POWERS } from './bw7-powers.js';
import { BW10_POWERS } from './bw10-powers.js';
import { ABILITY, energyCardOf, inPlay, onlyActive, targetOf } from './common.js';
import { SM1_POWERS } from './sm1-powers.js';
import { XY4_POWERS } from './xy4-powers.js';

/** Roto Motor: the Rotom's attacks cost no Energy with 9 or more Pokémon Tool cards in the discard pile (attackError). */
const ROTO_MOTOR: PowerEffect = { ...ABILITY, rotoMotor: true };

/** Chaotic Star, Nightmare Star: put onto the Bench from the hand, up to 2 `type` Energy cards from the hand attached to it. */
const starOnBench = (type: 'psychic' | 'darkness'): PowerEffect => ({
  ...ABILITY,
  onPlayFromHand(state, owner, pokemon) {
    if (pokemon.evolvedFrom.length || !owner.bench.includes(pokemon)) return;
    if (!owner.hand.some((c) => lookupCard(state.cards, c.defId).kind === 'energy' && energyCardOf(state.cards, c, type))) return;
    state.pendingChoice = { player: owner.id, source: inPlayDef(state.cards, pokemon).power?.name ?? 'Ability', kind: 'attachFromHand', types: [type], count: 2, target: targetOf(owner, pokemon) };
  },
});

/** Breath of the Leaves: the player's damaged Pokémon with any Energy attached. */
const leafTargets = (s: Pick<PowerSituation, 'me' | 'cards'>) => ownTargets(s.me).filter((t) => {
  const p = pokemonAt(s.me, t)!;
  return p.damage > 0 && p.energy.length > 0;
});

/** Magnetic Circuit: Metal Energy cards (basic or Special) in the hand. */
const handMetal = (s: Pick<PowerSituation, 'me' | 'cards'>) => s.me.hand.filter((c) => lookupCard(s.cards, c.defId).kind === 'energy' && energyCardOf(s.cards, c, 'metal'));

export const SM5_POWERS: Record<string, PowerEffect> = {
  // Cherrim – Weather Guard: the player's Grass Pokémon have no Weakness (as Green Shield).
  'sm5-11': { ...ABILITY, greenShield: true },

  // Leafeon-GX – Breath of the Leaves: as the Active Pokémon, once a turn, 50 healed from one of the player's Pokémon with Energy.
  'sm5-13': {
    ...ABILITY,
    oncePerTurn: true,
    blocked: (s) => onlyActive(s, 'Leafeon-GX') ?? (leafTargets(s).length ? null : 'None of your Pokémon with Energy attached have damage counters'),
    choices: (s) => [{ kind: 'ownPokemon', field: 'to', options: leafTargets(s), prompt: 'Breath of the Leaves: heal 50 damage from' }],
    use(ctx) {
      const p = pokemonAt(ctx.me, ctx.choices.to!);
      if (!p) return;
      const healed = Math.min(50, p.damage);
      p.damage -= healed;
      ctx.log(`Breath of the Leaves: healed ${healed} damage from ${pokemonName(ctx.state, p)}.`);
    },
  },

  // The Rotom – Roto Motor.
  'sm5-14': ROTO_MOTOR,
  'sm5-24': ROTO_MOTOR,
  'smp-SM94': ROTO_MOTOR,
  'sm5-41': ROTO_MOTOR,
  'sm5-50': ROTO_MOTOR,
  'sm5-110': ROTO_MOTOR,

  // Araquanid – Water Bubble: nothing from the opponent's Fire Pokémon's attacks' damage.
  'sm5-17': SM1_POWERS['sm1-46']!,

  // Magmortar – Incandescent Body: as the Active Pokémon, damaged by the opponent's attack, the attacker is now Burned (Blazing Mane).
  'sm5-19': BW4_POWERS['bw4-12']!,

  // Infernape – Flaming Fighter: the opponent's Burned Pokémon take 6 damage counters between turns.
  'sm5-23': { ...ABILITY, scorchingScales: 60 },

  // Abomasnow – Blessings of the Frost: evolving from the hand, a Water Energy card from the discard pile to one of the player's Pokémon.
  'sm5-38': {
    ...ABILITY,
    onPlayFromHand(state, owner, pokemon) {
      if (!evolvedFromHand(pokemon) || !owner.discard.some((c) => lookupCard(state.cards, c.defId).kind === 'energy' && energyCardOf(state.cards, c, 'water'))) return;
      state.pendingChoice = { player: owner.id, source: 'Blessings of the Frost', kind: 'attachFromDiscard', count: 1, type: 'water', typedCards: true, optional: true };
    },
  },

  // Glaceon-GX – Freezing Gaze: as the Active Pokémon, the opponent's Pokémon-GX and Pokémon-EX have no Abilities.
  'sm5-39': { ...ABILITY, freezingGaze: true },

  // Shinx – Evolutionary Advantage: it can evolve on the first turn of the player going second.
  'sm5-45': { ...ABILITY, evolutionaryAdvantage: true },

  // Luxray – Intimidating Fang: as the Active Pokémon, the opponent's attacks do 30 less (before Weakness and Resistance).
  'sm5-48': { ...ABILITY, intimidatingFang: 30 },

  // Giratina ◇ – Chaotic Star; Darkrai ◇ – Nightmare Star.
  'sm5-58': starOnBench('psychic'),
  'sm5-77': starOnBench('darkness'),

  // Dawn Wings Necrozma-GX – Invasion: once a turn, from the Bench, switched with the Active Pokémon.
  'smp-SM101': {
    ...ABILITY,
    oncePerTurn: true,
    blocked: (s) => (s.source === 'active' ? 'Dawn Wings Necrozma-GX must be on your Bench' : !s.me.active ? 'No Active Pokémon to switch with' : activeLock(s.me, [s.me, s.opp], s.cards)),
    use(ctx) {
      swapActive(ctx.state, ctx.me, ctx.sourceTarget as number, `Invasion: ${pokemonName(ctx.state, ctx.source)} switched in for ${pokemonName(ctx.state, ctx.me.active!)}.`);
    },
  },

  // Lucario – Precognitive Aura: once a turn, with Garchomp in play, any card from the deck into the hand.
  'smp-SM95': {
    ...ABILITY,
    oncePerTurn: true,
    blocked: (s) => (!inPlay(s.me).some((p) => namesMatch(inPlayDef(s.cards, p).name, 'Garchomp')) ? 'You have no Garchomp in play' : s.counts.deck ? null : 'Your deck is empty'),
    use: (ctx) => ctx.pend({ kind: 'pickFromDeck', source: 'Precognitive Aura', filter: 'any' }),
  },

  // Passimian – Power Huddle: on the Bench, the player's Passimian do 30 more to an Active Evolution Pokémon.
  'sm5-70': { ...ABILITY, allyMore: { amount: 30, only: 'Passimian', benchedOnly: true, toEvolved: true } },

  // Magnemite – Solid Unit: on the Bench, no damage from any attack (as Shell Shield).
  'sm5-81': BW7_POWERS['bw7-29']!,

  // Magnezone – Magnetic Circuit: a Metal Energy card from the hand onto any of the player's Pokémon, as often as they like.
  'sm5-83': {
    ...ABILITY,
    blocked: (s) => (handMetal(s).length ? null : 'No Metal Energy in your hand'),
    choices: (s) => [
      { kind: 'handCard', field: 'cardUid', options: handMetal(s), prompt: 'Choose a Metal Energy from your hand' },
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

  // Bastiodon – Earthen Shield: no damage to the player's Metal Pokémon from attackers with a Special Energy attached.
  'sm5-85': { ...ABILITY, earthenShield: true },

  // Xurkitree-GX – Flashing Head: as Mighty Shield.
  'smp-SM68': XY4_POWERS['xy4-65']!,

  // Magearna – Change Clothes: once a turn, a Pokémon Tool from one of the player's Pokémon into the hand (Tool Reversal).
  'sm5-91': { ...BW10_POWERS['bw10-2']!, oncePerTurn: true },

  // Shiinotic – Illuminate: once a turn, a Fairy Pokémon from the deck into the hand, shown.
  'sm5-93': {
    ...ABILITY,
    oncePerTurn: true,
    blocked: (s) => (s.counts.deck ? null : 'Your deck is empty'),
    use: (ctx) => ctx.pend({ kind: 'pickFromDeck', source: 'Illuminate', filter: 'pokemonType', type: 'fairy', reveal: true, optional: true }),
  },

  // Gible – Rock Hiding: with any Fighting Energy attached, no Retreat Cost.
  'sm5-97': { ...ABILITY, retreatChange: (p, cards) => (energyPool(p, cards).some((e) => counts(e, 'fighting')) ? -99 : 0) },
};
