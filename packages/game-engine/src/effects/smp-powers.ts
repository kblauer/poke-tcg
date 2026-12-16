// The SM Black Star Promos' (smp) Abilities, by card id. Every Ability is a kind of its own (agreed: ABILITY). Most promos are
// keyed in the Sun & Moon sets' files, as their first prints, or play through the reprint table (bw-reprints.ts); these are
// the rest. The promos reprinting a later set's card word for word play as it (SMP_REPRINTS, smp.ts), and those whose Ability
// is an older card's in the same words as it (SMP_FIRST_PRINTS, index.ts): Hard Coat as Golisopod's Armor, Cursed Body as
// Jellicent's, Pressure as Lugia's (xy10), Time Recall as Celebi-EX's, Trade as Empoleon's Diving Draw.
// From older cards: Shining Mane as Mesprit's Mental Shroud (`noWeaknessWhen`, always met), Flight Support as Family Bonds
// (`familyBonds`), Pika Shield as Self-control (`immuneTo`), Sunny Day as Steelworker with two types and 20 (`allyMore`'s
// `types`), Dragon Lift as EX Deoxys's Salamence ex's (`freeRetreatAll`) but every Pokémon except Pokémon-GX and Pokémon-EX,
// Golden Wing as EX Unseen Forces' Ho-Oh ex's (`goldenWing`) as the Active Pokémon only and with basic Energy cards only, to
// the Bench (`'activeBasic'`), Let Loose as Platinum's Giratina's with exactly 4 cards drawn each (`letLooseFour`, asked as it's
// benched), Ascension DNA as Ditto ◇'s Almighty Evolution (the usual limits for evolving).
// From the text (to confirm with the user): Power Suction moves any Energy card (basic or Special), once a turn for each Deoxys
// with it, to any Deoxys of the player's but the one it comes from; Hydrating Drops heals only an Active Water Pokémon with
// damage on it; Troubleshooting can be used with no damage on Porygon-Z-GX (the Special Energy card is discarded, nothing
// healed); Ascension DNA's card is any Pokémon card whose "Evolves from" is Eevee (Eevee-GX is "Eevee-GX", so it skips
// evolvesOnto), it can't be used during the player's first turn (turns 1 and 2, as Almighty Evolution) or the turn Eevee-GX came
// into play or evolved, all its damage is healed, then the card is played onto it as from the hand (what reacts to evolving
// from the hand does).
import { evolvesFromName, hasType, lookupCard, namesMatch, type CardLibrary } from '../cards.js';
import { isSpecialEnergy, type InPlayPokemon, type Target } from '../engine.js';
import { evolutionBlocked, ownTargets, playedFromHand, pokemonAt, type PowerEffect, type PowerSituation } from '../powers.js';
import { inPlayDef, isEvolved, pokemonName, toDiscard } from '../status.js';
import { evolveWith } from '../trainers.js';
import { ABILITY } from './common.js';
import { onBench } from './dp5-powers.js';

/** A Deoxys (Power Suction). */
const isDeoxys = (cards: CardLibrary, p: InPlayPokemon | null | undefined) => !!p && namesMatch(inPlayDef(cards, p).name, 'Deoxys');

/** Power Suction: the player's Pokémon with an Energy card attached that can go to another of their Deoxys, and those Deoxys. */
const deoxysTargets = (s: Pick<PowerSituation, 'me' | 'cards'>, from?: Target) => ownTargets(s.me).filter((t) => t !== from && isDeoxys(s.cards, pokemonAt(s.me, t)));
const suctionFrom = (s: Pick<PowerSituation, 'me' | 'cards'>) => ownTargets(s.me).filter((t) => pokemonAt(s.me, t)!.energy.some((e) => !e.provides) && deoxysTargets(s, t).length);

/** Ascension DNA: the Pokémon cards in the hand that evolve from Eevee. */
const fromEevee = (s: Pick<PowerSituation, 'me' | 'cards'>) => s.me.hand.filter((c) => {
  const d = lookupCard(s.cards, c.defId);
  return d.kind === 'pokemon' && !d.trainerText && evolvesFromName(d, 'Eevee');
});

export const SMP_POWERS: Record<string, PowerEffect> = {
  // Solgaleo-GX – Shining Mane: the player's Pokémon in play have no Weakness.
  'smp-SM104': { ...ABILITY, noWeaknessWhen: () => true },

  // Salamence-GX – Dragon Lift: the player's Pokémon have no Retreat Cost, but Pokémon-GX and Pokémon-EX.
  'smp-SM139': { ...ABILITY, freeRetreatAll: 'notGXorEX' },

  // Pikachu – Pika Shield: it can't be Paralyzed.
  'smp-SM157': { ...ABILITY, immuneTo: ['paralyzed'] },

  // Deoxys – Power Suction: once a turn, an Energy card from one of the player's Pokémon to one of their Deoxys.
  'smp-SM164': {
    ...ABILITY,
    oncePerTurn: true,
    blocked: (s) => (suctionFrom(s).length ? null : 'None of your Pokémon has an Energy card to move to another of your Deoxys'),
    choices(s, c) {
      const from = c.from === undefined ? null : pokemonAt(s.me, c.from);
      return [
        { kind: 'ownPokemon', field: 'from', options: suctionFrom(s), prompt: 'Power Suction: move an Energy from which of your Pokémon?' },
        ...(from ? [{ kind: 'attachedEnergy' as const, field: 'energyUid' as const, options: from.energy.filter((e) => !e.provides), prompt: 'Power Suction: choose the Energy to move' }] : []),
        ...(from ? [{ kind: 'ownPokemon' as const, field: 'to' as const, options: deoxysTargets(s, c.from), prompt: 'Power Suction: move it to which of your Deoxys?' }] : []),
      ];
    },
    use(ctx) {
      const from = ctx.choices.from === undefined ? null : pokemonAt(ctx.me, ctx.choices.from);
      const to = ctx.choices.to === undefined || ctx.choices.to === ctx.choices.from ? null : pokemonAt(ctx.me, ctx.choices.to);
      const card = from?.energy.find((e) => e.uid === ctx.choices.energyUid && !e.provides);
      if (!from || !to || !card || !isDeoxys(ctx.state.cards, to)) return;
      from.energy = from.energy.filter((e) => e !== card);
      to.energy.push(card);
      ctx.log(`Power Suction: moved ${lookupCard(ctx.state.cards, card.defId).name} from ${pokemonName(ctx.state, from)} to ${pokemonName(ctx.state, to)}.`);
    },
  },

  // Vaporeon-GX – Hydrating Drops: once a turn, 30 healed from the Active Water Pokémon.
  'smp-SM172': {
    ...ABILITY,
    oncePerTurn: true,
    blocked(s) {
      const active = s.me.active;
      if (!active || !hasType(inPlayDef(s.cards, active), 'water')) return 'Your Active Pokémon is not a Water Pokémon';
      return active.damage ? null : 'Your Active Pokémon has no damage';
    },
    use(ctx) {
      const active = ctx.me.active;
      if (!active) return;
      const healed = Math.min(30, active.damage);
      active.damage -= healed;
      ctx.log(`Hydrating Drops: ${pokemonName(ctx.state, active)} healed ${healed} damage.`);
    },
  },

  // Eevee-GX – Ascension DNA: once a turn, all its damage healed, then a Pokémon from the hand that evolves from Eevee put onto it.
  'smp-SM174': {
    ...ABILITY,
    oncePerTurn: true,
    blocked(s) {
      const source = pokemonAt(s.me, s.source)!;
      if (s.turn <= 2) return "You can't use Ascension DNA during your first turn";
      if (source.playedTurn === s.turn) return `You can't use Ascension DNA the turn ${inPlayDef(s.cards, source).name} was put into play`;
      if (isEvolved(s.cards, source)) return `${inPlayDef(s.cards, source).name} has already evolved`;
      if (source.effects?.noEvolve !== undefined) return `${inPlayDef(s.cards, source).name} can't evolve`;
      return evolutionBlocked([s.me, s.opp], s.cards, true, source) ?? (fromEevee(s).length ? null : 'You have no Pokémon in your hand that evolves from Eevee');
    },
    choices: (s) => [{ kind: 'handCard', field: 'cardUid', options: fromEevee(s), prompt: 'Ascension DNA: choose a Pokémon that evolves from Eevee' }],
    use(ctx) {
      const card = ctx.me.hand.find((c) => c.uid === ctx.choices.cardUid);
      if (!card) return;
      if (ctx.source.damage) {
        ctx.log(`Ascension DNA: ${pokemonName(ctx.state, ctx.source)} healed ${ctx.source.damage} damage.`);
        ctx.source.damage = 0;
      }
      ctx.me.hand = ctx.me.hand.filter((c) => c !== card);
      evolveWith(ctx.state, ctx.me, ctx.source, card, 'with Ascension DNA');
      playedFromHand(ctx.state, ctx.me, ctx.source);
    },
  },

  // Porygon-Z-GX – Troubleshooting: once a turn, a Special Energy card discarded from it, then 80 healed from it.
  'smp-SM216': {
    ...ABILITY,
    oncePerTurn: true,
    blocked: (s) => (pokemonAt(s.me, s.source)!.energy.some((e) => !e.provides && isSpecialEnergy(s.cards, e)) ? null : 'Porygon-Z-GX has no Special Energy attached'),
    choices: (s) => [{ kind: 'attachedEnergy', field: 'energyUid', options: pokemonAt(s.me, s.source)!.energy.filter((e) => !e.provides && isSpecialEnergy(s.cards, e)), prompt: 'Troubleshooting: choose a Special Energy to discard' }],
    use(ctx) {
      const card = ctx.source.energy.find((e) => e.uid === ctx.choices.energyUid && !e.provides && isSpecialEnergy(ctx.state.cards, e));
      if (!card) return;
      ctx.source.energy = ctx.source.energy.filter((e) => e !== card);
      toDiscard(ctx.me, card);
      const healed = Math.min(80, ctx.source.damage);
      ctx.source.damage -= healed;
      ctx.log(`Troubleshooting: discarded ${lookupCard(ctx.state.cards, card.defId).name}${healed ? `; ${pokemonName(ctx.state, ctx.source)} healed ${healed} damage` : ''}.`);
    },
  },

  // Lurantis – Sunny Day: the attacks of the player's Grass and Fire Pokémon do 20 more to the opponent's Active Pokémon.
  'smp-SM25': { ...ABILITY, allyMore: { amount: 20, types: ['grass', 'fire'] } },

  // Shining Ho-Oh – Golden Wing: Knocked Out as the Active Pokémon by the opponent's attack's damage, up to 2 basic Energy cards to the Bench.
  'smp-SM70': { ...ABILITY, goldenWing: 'activeBasic' },

  // Marshadow – Let Loose: benched from the hand, each player may shuffle their hand into their deck and draw 4 cards.
  'smp-SM85': { ...ABILITY, ...onBench('letLooseFour', 'Let Loose') },

  // Latias – Flight Support: the player's Latios have no Retreat Cost.
  'smp-SM87': { ...ABILITY, familyBonds: ['Latios'] },
};

