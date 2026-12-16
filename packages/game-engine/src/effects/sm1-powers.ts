// Sun & Moon (sm1) Abilities, by card id. Every Ability is a kind of its own (agreed: ABILITY). Abilities on cards that reprint
// an SM Black Star Promo word for word are keyed on the promo, their first print (Decidueye-GX SM37, Shiinotic SM10, Tsareena
// SM26, Vikavolt SM28, Lunala-GX SM17, Solgaleo-GX SM16, Oranguru SM13). Queenly Majesty plays as Claw Snag (Undaunted's
// Weavile), Wall of Sand as Shell Armor (20 less, after Weakness and Resistance), Rough Skin as Spiky Shield, Energy Evolution as
// Furious Fists' Eevee's, Tangling Hair as Stages of Evolution's retreat tax (`retreatTax`), Instruct as Magnetic Draw with 3.
// From the text: Feather Arrow's 2 damage counters go on the one Pokémon clicked; Illuminate shows the Grass Pokémon it finds;
// Cowardice can't take the player's only Pokémon in play, nor an Active Pokémon held in place (as Scoop Up and Cassius), and its
// Pokémon card goes into the hand, every card attached to it discarded; Water Bubble prevents the damage from the opponent's
// Fire Pokémon's attacks only, their other effects still happen (as Poison Enzyme); Innards Out puts its 6 damage counters on
// the Attacking Pokémon as it's Knocked Out by damage from the opponent's attack while Active (as Destiny Burst, no flip), never
// on a Pokémon with θ Stop; Strong Charge finds a Grass Energy card and a Lightning Energy card (one of each, either may be
// missing), each attached to a Pokémon clicked; Power of Alchemy stops the Abilities of every Basic Pokémon (isBasicInPlay) in
// play, the player's own too, and of Basic Pokémon cards in hands and discard piles (garbotoxinStops, cardPowerError); Toxic
// Spikes Poisons the Pokémon that comes in when the opponent's Active Pokémon retreats (not when it's switched by an effect;
// RETREAT), however many work; Psychic Transfer moves an Energy card providing Psychic Energy (Rainbow Energy too, as Fairy
// Transfer); Ultra Road switches the player's own Active Pokémon, from anywhere in play; Treasure Hunt may take an Item card.
import { isPokemonCard, lookupCard, type CardLibrary, type EnergyType } from '../cards.js';
import { activeLock, counts, energyPool, type CardInstance, type InPlayPokemon, type Target } from '../engine.js';
import { pokemonAt, type PowerEffect, type PowerSituation } from '../powers.js';
import { addLog, cardsOf, evolvedFromHand, inPlayDef, pokemonName, thetaStop, toDiscard } from '../status.js';
import { isItemCard, swapActive, targetsOf } from '../trainers.js';
import { BW1_POWERS } from './bw1-powers.js';
import { ABILITY, onEvolveMay } from './common.js';
import { XY1_POWERS } from './xy1-powers.js';
import { XY3_POWERS } from './xy3-powers.js';

/** An Energy card providing `type` (Rainbow Energy too). */
const provides = (cards: CardLibrary, p: InPlayPokemon, e: CardInstance, type: EnergyType) => !e.provides && energyPool({ ...p, energy: [e] }, cards).some((t) => counts(t, type));

/** "As often as you like, you may move a [type] Energy from 1 of your Pokémon to another of your Pokémon" (Psychic Transfer). */
const energyTransfer = (type: EnergyType, name: string, label: string): PowerEffect => ({
  ...ABILITY,
  blocked(s) {
    const own = targetsOf(s.me);
    if (own.length < 2) return 'You need another Pokémon to move Energy to';
    return own.some((t) => pokemonAt(s.me, t)!.energy.some((e) => provides(s.cards, pokemonAt(s.me, t)!, e, type))) ? null : `None of your Pokémon have ${label} Energy`;
  },
  choices(s, c) {
    const typed = (t: Target) => pokemonAt(s.me, t)!.energy.filter((e) => provides(s.cards, pokemonAt(s.me, t)!, e, type));
    const own = targetsOf(s.me);
    const from = [{ kind: 'ownPokemon' as const, field: 'from' as const, options: own.filter((t) => typed(t).length > 0), prompt: `Move a ${label} Energy from` }];
    if (c.from === undefined) return from;
    return [
      ...from,
      { kind: 'attachedEnergy', field: 'energyUid', options: typed(c.from), prompt: `Choose the ${label} Energy` },
      { kind: 'ownPokemon', field: 'to', options: own.filter((t) => t !== c.from), prompt: 'Move it to' },
    ];
  },
  use(ctx) {
    const from = pokemonAt(ctx.me, ctx.choices.from!);
    const to = pokemonAt(ctx.me, ctx.choices.to!);
    const energy = from?.energy.find((e) => e.uid === ctx.choices.energyUid);
    if (!from || !to || !energy || from === to) return;
    from.energy = from.energy.filter((e) => e !== energy);
    to.energy.push(energy);
    ctx.log(`${name}: moved ${lookupCard(ctx.state.cards, energy.defId).name} from ${pokemonName(ctx.state, from)} to ${pokemonName(ctx.state, to)}.`);
  },
});

/** The player's damaged Pokémon (Curative Pollen). */
const damaged = (s: PowerSituation) => targetsOf(s.me).filter((t) => pokemonAt(s.me, t)!.damage > 0);

export const SM1_POWERS: Record<string, PowerEffect> = {
  // Decidueye-GX – Feather Arrow: once a turn, 2 damage counters on 1 of the opponent's Pokémon.
  'smp-SM37': {
    ...ABILITY,
    oncePerTurn: true,
    use: (ctx) => ctx.pend({ kind: 'placeCounters', source: 'Feather Arrow', count: 2, active: true, together: true }),
  },

  // Shiinotic – Illuminate: once a turn, a Grass Pokémon from the deck into the hand, shown.
  'smp-SM10': {
    ...ABILITY,
    oncePerTurn: true,
    blocked: (s) => (s.counts.deck ? null : 'Your deck is empty'),
    use: (ctx) => ctx.pend({ kind: 'pickFromDeck', source: 'Illuminate', filter: 'pokemonType', type: 'grass', reveal: true, optional: true }),
  },

  // Tsareena – Queenly Majesty: as Claw Snag, a card from the opponent's hand discarded as it evolves from the hand.
  'smp-SM26': { ...ABILITY, ...onEvolveMay('clawSnag', 'Queenly Majesty') },

  // Wishiwashi – Cowardice: once a turn, every card attached discarded and it goes back into the hand (not on the first turn or the turn it came into play).
  'sm1-44': {
    ...ABILITY,
    oncePerTurn: true,
    blocked(s) {
      const p = pokemonAt(s.me, s.source)!;
      if (s.turn <= 2) return "You can't use Cowardice during your first turn";
      if (p.playedTurn === s.turn) return `${inPlayDef(s.cards, p).name} was put into play this turn`;
      if (targetsOf(s.me).length < 2) return "You can't return your only Pokémon in play to your hand";
      return s.source === 'active' ? activeLock(s.me, [s.me, s.opp], s.cards) : null;
    },
    use(ctx) {
      const p = ctx.source;
      const pokemon = [...p.evolvedFrom, p.card].filter((c) => isPokemonCard(lookupCard(ctx.state.cards, c.defId)));
      toDiscard(ctx.me, ...cardsOf(p).filter((c) => !pokemon.includes(c)));
      if (ctx.sourceTarget === 'active') ctx.me.active = null;
      else ctx.me.bench[ctx.sourceTarget] = null;
      ctx.me.hand.push(...pokemon);
      ctx.log(`Cowardice: ${pokemonName(ctx.state, p)} went back into the hand, its cards discarded.`);
    },
  },

  // Araquanid – Water Bubble: no damage from the opponent's Fire Pokémon's attacks (attacks.ts).
  'sm1-46': { ...ABILITY, typeDamageProof: 'fire' },

  // Pyukumuku – Innards Out: as the Active Pokémon, Knocked Out by the opponent's attack's damage, 6 damage counters on the Attacking Pokémon.
  'sm1-47': {
    ...ABILITY,
    onKnockedOutByAttack(state, owner, pokemon, taker) {
      if (owner.active !== pokemon || !taker.active || thetaStop(state.cards, taker.active)) return;
      taker.active.damage += 60;
      addLog(state, `Innards Out put 6 damage counters on ${pokemonName(state, taker.active)}.`, owner.id);
      return true;
    },
  },

  // Vikavolt – Strong Charge: once a turn, a Grass Energy card and a Lightning Energy card from the deck, each attached to one of the player's Pokémon.
  'smp-SM28': {
    ...ABILITY,
    oncePerTurn: true,
    blocked: (s) => (s.counts.deck ? null : 'Your deck is empty'),
    use: (ctx) => ctx.pend({ kind: 'pickFromDeck', source: 'Strong Charge', filter: 'energyNamed', name: ['Grass Energy', 'Lightning Energy'], distinct: 'name', count: 2, attach: true, optional: true }),
  },

  // Alolan Muk – Power of Alchemy: Basic Pokémon have no Abilities (garbotoxinStops).
  'sm1-58': { ...ABILITY, powerOfAlchemy: true },

  // Toxapex – Toxic Spikes: the opponent's new Active Pokémon after a retreat is Poisoned (RETREAT).
  'sm1-63': { ...ABILITY, toxicSpikes: true },

  // Lunala-GX – Psychic Transfer: as often as the player likes, a Psychic Energy moved from one of their Pokémon to another.
  'smp-SM17': energyTransfer('psychic', 'Psychic Transfer', 'Psychic'),

  // Palossand – Wall of Sand: as Shell Armor (Black & White's Samurott): 20 less, after Weakness and Resistance.
  'sm1-75': BW1_POWERS['bw1-32']!,

  // Sharpedo – Rough Skin: as Spiky Shield (XY's Chesnaught).
  'sm1-82': XY1_POWERS['xy1-14']!,

  // Alolan Dugtrio – Tangling Hair: the opponent's Active Pokémon's Retreat Cost is 1 more.
  'sm1-87': { ...ABILITY, retreatTax: 1 },

  // Solgaleo-GX – Ultra Road: once a turn, the player's Active Pokémon switched with one of their Benched Pokémon.
  'smp-SM16': {
    ...ABILITY,
    oncePerTurn: true,
    blocked: (s) => (!s.me.bench.some(Boolean) ? 'You have no Benched Pokémon' : activeLock(s.me, [s.me, s.opp], s.cards)),
    choices: (s) => [{ kind: 'ownPokemon', field: 'to', options: s.me.bench.flatMap((p, i) => (p ? [i] : [])), prompt: 'Choose one of your Benched Pokémon to switch with your Active Pokémon' }],
    use(ctx) {
      const slot = ctx.choices.to;
      if (typeof slot === 'number' && ctx.me.bench[slot]) swapActive(ctx.state, ctx.me, slot);
    },
  },

  // Ribombee – Curative Pollen: once a turn, 20 damage healed from one of the player's Pokémon.
  'sm1-93': {
    ...ABILITY,
    oncePerTurn: true,
    blocked: (s) => (damaged(s).length ? null : 'None of your Pokémon have damage counters'),
    choices: (s) => [{ kind: 'ownPokemon', field: 'to', options: damaged(s), prompt: 'Heal 20 damage from' }],
    use(ctx) {
      const p = pokemonAt(ctx.me, ctx.choices.to!);
      if (!p) return;
      const healed = Math.min(20, p.damage);
      p.damage -= healed;
      ctx.log(`Curative Pollen: healed ${healed} damage from ${pokemonName(ctx.state, p)}.`);
    },
  },

  // Eevee – Energy Evolution: as Furious Fists' Eevee's.
  'sm1-101': XY3_POWERS['xy3-80']!,

  // Herdier – Treasure Hunt: played from the hand to evolve, an Item card from the discard pile may go into the hand.
  'sm1-104': {
    ...ABILITY,
    onPlayFromHand(state, owner, pokemon) {
      if (!evolvedFromHand(pokemon) || !owner.discard.some((c) => isItemCard(state.cards, c))) return;
      state.pendingChoice = { player: owner.id, source: 'Treasure Hunt', kind: 'discardToHand', count: 1, filter: 'item' };
    },
  },

  // Gumshoos-GX – Search the Premises: once a turn, the opponent's hand shown.
  'sm1-110': {
    ...ABILITY,
    oncePerTurn: true,
    blocked: (s) => (s.counts.oppHand ? null : 'Your opponent has no cards in their hand'),
    use: (ctx) => ctx.pend({ kind: 'lookOppHand', source: 'Search the Premises' }),
  },

  // Oranguru – Instruct: once a turn, cards drawn until the hand has 3.
  'smp-SM13': {
    ...ABILITY,
    oncePerTurn: true,
    blocked: (s) => (s.me.hand.length >= 3 ? 'You already have 3 or more cards in your hand' : s.counts.deck ? null : 'Your deck is empty'),
    use(ctx) {
      const drawn = ctx.me.deck.splice(0, Math.max(0, 3 - ctx.me.hand.length));
      ctx.me.hand.push(...drawn);
      ctx.log(`Instruct: drew ${drawn.length} card${drawn.length === 1 ? '' : 's'}.`);
    },
  },
};
