// BREAKpoint (xy9) Abilities, by card id. Every Ability is a kind of its own (agreed: ABILITY). Several are the engine's own
// rules, named by a flag: Overgrow (attacks.ts' `lowHpBoost`, as Blaze), Wind Charm (attacks.ts, as Solar Revelation for every
// one of its player's Pokémon while it's the Active one), Aqua Tube (retreatCost's `freeRetreatWith`, as Dark Cloak), Zap Zone
// (attacks.ts, as Shred), Nervous Seed (attackError, as Downer Material), Antibodies (conditionFree, refreshHideout removing
// what it has). Garbotoxin plays as Dark Explorers' (its Tool rule), Hyper Transfer as Fairy Transfer for basic Energy, Giant
// Water Shuriken as Water Shuriken with 6 damage counters.
// From the text, agreed with the user (2026-12-13): Hyper Transfer moves a basic Energy card (not a Special Energy card providing a
// basic type); Royal Flash's Energy and Benched Pokémon are picked before the coin, and on heads the Energy card moves (none
// if Brock's Protection keeps it); Wind Charm stops every effect of the opponent's attacks but damage, damage counters put
// by them too (as Solar Revelation), on all of its player's Pokémon; Zap Zone keeps Weakness and Resistance (as Shred), and
// works for the Lightning Pokémon's damage to the opponent's Active Pokémon only; Goodnight, Babies makes the opponent's
// Active Pokémon Asleep first, then the player's, each unless something stops it; Nervous Seed's Colorless is added once
// however many Trevenant; Purifying Fire needs a basic Fire Energy card attached and damage to heal.
import { isBasicEnergy, lookupCard } from '../cards.js';
import { afflictBetweenTurns, type CardInstance, type Target } from '../engine.js';
import { pokemonAt, type PowerEffect, type PowerSituation } from '../powers.js';
import { toDiscard, energyProtected, pokemonName } from '../status.js';
import { targetsOf } from '../trainers.js';
import { BW6_POWERS } from './bw6-powers.js';
import { ABILITY, energyCardOf, onlyActive } from './common.js';

/** A basic Energy card attached (Hyper Transfer). */
const basicCard = (s: Pick<PowerSituation, 'cards'>, e: CardInstance) => !e.provides && isBasicEnergy(lookupCard(s.cards, e.defId));

/** The Water Energy cards in the hand (Giant Water Shuriken). */
const waterInHand = (s: PowerSituation) => s.me.hand.filter((c) => lookupCard(s.cards, c.defId).kind === 'energy' && energyCardOf(s.cards, c, 'water'));

/** The Energy cards attached to the opponent's Active Pokémon (Royal Flash). */
const oppActiveEnergy = (s: Pick<PowerSituation, 'opp'>) => (s.opp.active?.energy ?? []).filter((e) => !e.provides);

export const XY9_POWERS: Record<string, PowerEffect> = {
  // Meganium – Overgrow: with 50 HP or less left, its attacks do 70 more to the opponent's Active Pokémon.
  'xy9-3': { ...ABILITY, lowHpBoost: { hpLeft: 50, more: 70 } },

  // Golduck BREAK – Hyper Transfer: as often as the player likes, a basic Energy moved from one of their Pokémon to another.
  'xy9-18': {
    ...ABILITY,
    blocked(s) {
      const own = targetsOf(s.me);
      if (own.length < 2) return 'You need another Pokémon to move Energy to';
      return own.some((t) => pokemonAt(s.me, t)!.energy.some((e) => basicCard(s, e))) ? null : 'None of your Pokémon have basic Energy attached';
    },
    choices(s, c) {
      const basics = (t: Target) => pokemonAt(s.me, t)!.energy.filter((e) => basicCard(s, e));
      const own = targetsOf(s.me);
      const from = [{ kind: 'ownPokemon' as const, field: 'from' as const, options: own.filter((t) => basics(t).length > 0), prompt: 'Move a basic Energy from' }];
      if (c.from === undefined) return from;
      return [
        ...from,
        { kind: 'attachedEnergy', field: 'energyUid', options: basics(c.from), prompt: 'Choose the basic Energy' },
        { kind: 'ownPokemon', field: 'to', options: own.filter((t) => t !== c.from), prompt: 'Move it to' },
      ];
    },
    use(ctx) {
      const from = pokemonAt(ctx.me, ctx.choices.from!);
      const to = pokemonAt(ctx.me, ctx.choices.to!);
      const energy = from?.energy.find((e) => e.uid === ctx.choices.energyUid && basicCard(ctx.state, e));
      if (!from || !to || !energy || from === to) return;
      from.energy = from.energy.filter((e) => e !== energy);
      to.energy.push(energy);
      ctx.log(`Hyper Transfer: moved ${lookupCard(ctx.state.cards, energy.defId).name} from ${pokemonName(ctx.state, from)} to ${pokemonName(ctx.state, to)}.`);
    },
  },

  // Slowking – Royal Flash: once a turn, a coin; heads moves an Energy from the opponent's Active Pokémon to one of their Benched Pokémon.
  'xy9-21': {
    ...ABILITY,
    oncePerTurn: true,
    blocked: (s) => (!oppActiveEnergy(s).length ? "Your opponent's Active Pokémon has no Energy attached" : s.opp.bench.some(Boolean) ? null : 'Your opponent has no Benched Pokémon'),
    choices: (s) => [
      { kind: 'attachedEnergy', field: 'energyUid', options: oppActiveEnergy(s), prompt: "Royal Flash: choose an Energy on your opponent's Active Pokémon" },
      { kind: 'oppPokemon', field: 'oppTo', options: targetsOf(s.opp).filter((t) => t !== 'active'), prompt: "Royal Flash: choose one of your opponent's Benched Pokémon to move it to" },
    ],
    use(ctx) {
      if (!ctx.flip()) return ctx.log('Royal Flash: tails.');
      const from = ctx.opp.active;
      const to = ctx.choices.oppTo === undefined || ctx.choices.oppTo === 'active' ? null : ctx.opp.bench[ctx.choices.oppTo];
      const energy = from?.energy.find((e) => e.uid === ctx.choices.energyUid && !e.provides);
      if (!from || !to || !energy) return;
      if (energyProtected(ctx.state.cards, from)) return ctx.log(`Brock's Protection: ${pokemonName(ctx.state, from)}'s Energy can't be moved.`);
      from.energy = from.energy.filter((e) => e !== energy);
      to.energy.push(energy);
      ctx.log(`Royal Flash: moved ${lookupCard(ctx.state.cards, energy.defId).name} from ${pokemonName(ctx.state, from)} to ${pokemonName(ctx.state, to)}.`);
    },
  },

  // Suicune – Wind Charm: as the Active Pokémon, the opponent's attacks do nothing but damage to the player's Pokémon (attacks.ts).
  'xy9-30': { ...ABILITY, windCharm: true },

  // Manaphy-EX – Aqua Tube: the player's Pokémon with any Water Energy attached have no Retreat Cost (retreatCost).
  'xy9-32': { ...ABILITY, freeRetreatWith: 'water' },

  // Greninja BREAK – Giant Water Shuriken: once a turn, as the Active Pokémon, a Water Energy card from the hand discarded for
  // 6 damage counters on one of the opponent's Pokémon.
  'xy9-41': {
    ...ABILITY,
    oncePerTurn: true,
    blocked: (s) => onlyActive(s, 'Greninja BREAK') ?? (waterInHand(s).length ? null : 'You have no Water Energy card in your hand'),
    choices: (s) => [{ kind: 'handCard', field: 'cardUid', options: waterInHand(s), prompt: 'Choose a Water Energy card to discard' }],
    use(ctx) {
      const card = ctx.me.hand.find((c) => c.uid === ctx.choices.cardUid);
      if (!card) return;
      ctx.me.hand = ctx.me.hand.filter((c) => c !== card);
      toDiscard(ctx.me, card);
      ctx.log(`Giant Water Shuriken: discarded ${lookupCard(ctx.state.cards, card.defId).name}.`);
      ctx.pend({ kind: 'placeCounters', source: 'Giant Water Shuriken', count: 6, active: true, together: true });
    },
  },

  // Zebstrika – Zap Zone: the player's Lightning Pokémon's attack damage isn't changed by effects on the opponent's Active Pokémon (attacks.ts).
  'xy9-49': { ...ABILITY, zapZone: true },

  // Hypno – Goodnight, Babies: once a turn, both Active Pokémon Asleep.
  'xy9-51': {
    ...ABILITY,
    oncePerTurn: true,
    blocked: (s) => (s.me.active && s.opp.active ? null : 'Both players need an Active Pokémon'),
    use(ctx) {
      for (const side of [ctx.opp, ctx.me]) if (side.active) afflictBetweenTurns(ctx.state, side.id, side.active, 'asleep');
    },
  },

  // Garbodor – Garbotoxin: as Dark Explorers'.
  'xy9-57': BW6_POWERS['bw6-54']!,

  // Trevenant – Nervous Seed: as the Active Pokémon, the opponent's Basic Pokémon's attacks cost 1 Colorless more (attackError).
  'xy9-65': { ...ABILITY, nervousSeed: true },

  // Raticate – Antibodies: no Special Conditions (conditionFree; refreshHideout removes any it has).
  'xy9-88': { ...ABILITY, noConditions: true },

  // Ho-Oh-EX – Purifying Fire: once a turn, with a basic Fire Energy card attached, 50 damage healed from it.
  'xy9-92': {
    ...ABILITY,
    oncePerTurn: true,
    blocked(s) {
      const p = pokemonAt(s.me, s.source)!;
      if (!p.energy.some((e) => !e.provides && lookupCard(s.cards, e.defId).kind === 'energy' && isBasicEnergy(lookupCard(s.cards, e.defId)) && (lookupCard(s.cards, e.defId) as { energyType?: string }).energyType === 'fire')) return 'Ho-Oh-EX has no basic Fire Energy attached';
      return p.damage ? null : 'Ho-Oh-EX has no damage to heal';
    },
    use(ctx) {
      const healed = Math.min(50, ctx.source.damage);
      ctx.source.damage -= healed;
      ctx.log(`Purifying Fire: healed ${healed} damage from ${pokemonName(ctx.state, ctx.source)}.`);
    },
  },
};
