// XY (xy1) Abilities, by card id. Every Ability is a kind of its own (agreed: ABILITY). Forest's Curse is Magic Room; Fur Coat is
// Shell Armor (attack damage to it 20 less, after Weakness and Resistance).
// From the text: Spiky Shield and Destiny Burst work only while their Pokémon is the Active one, Spiky Shield even as it's
// Knocked Out; Destiny Burst's flip is its owner's, its 5 damage counters on the Pokémon that attacked (then Knocked Out too if
// that's enough); Water Shuriken takes a Water Energy card, basic or Special (energyCardOf), and its 3 damage counters all go on
// the one Pokémon clicked; Mystical Fire draws until the hand has 6; Upside-Down Evolution keeps evolving's usual limits (not on
// the first turn nor on a Pokémon played or evolved this turn, as Evolution Helper); Stance Change swaps the Pokémon's top card
// for an Aegislash card from the hand, which keeps everything else, its use this turn too (so it can't swap back this turn);
// Fairy Transfer and Sweet Veil read "a Fairy Energy" as an Energy providing Fairy (Rainbow Energy too), Sweet Veil every one of
// its player's Pokémon with any (greenAroma), and Fairy Transfer moves the Energy card; Drive Off needs no Active Swellow (as
// printed), and the opponent picks the Pokémon that comes in.
import { isPokemonCard, lookupCard, namesMatch, type CardLibrary, type PokemonCardDef } from '../cards.js';
import { activeLock, activeLocked, evolvesOnto, isEnergyCardOf, type CardInstance, type InPlayPokemon, type PlayerState, type Target } from '../engine.js';
import { askChoice, pokemonAt, type PowerEffect, type PowerSituation } from '../powers.js';
import { shuffle } from '../rng.js';
import { toDiscard, addLog, flipCoin, inPlayDef, pokemonName } from '../status.js';
import { swapActive, targetsOf } from '../trainers.js';
import { BW1_POWERS } from './bw1-powers.js';
import { BW2_POWERS } from './bw2-powers.js';
import { ABILITY, energyCardOf } from './common.js';

/** An Energy card providing Fairy Energy: a Fairy Energy card, basic or Special, or Rainbow Energy (Fairy Transfer). */
const fairyCard = (cards: CardLibrary, e: CardInstance) => !e.provides && (isEnergyCardOf(e, cards, 'fairy') || energyCardOf(cards, e, 'fairy'));

/** The Water Energy cards in the hand (Water Shuriken). */
const waterInHand = (s: PowerSituation) => s.me.hand.filter((c) => lookupCard(s.cards, c.defId).kind === 'energy' && energyCardOf(s.cards, c, 'water'));

/** The Aegislash cards in the hand (Stance Change). */
const aegislashInHand = (s: Pick<PowerSituation, 'me' | 'cards'>) =>
  s.me.hand.filter((c) => {
    const d = lookupCard(s.cards, c.defId);
    return isPokemonCard(d) && namesMatch(d.name, 'Aegislash');
  });

/** The cards in the deck that evolve this Pokémon (Upside-Down Evolution). */
const evolutionsFor = (cards: CardLibrary, deck: PlayerState['deck'], p: InPlayPokemon) =>
  deck.filter((c) => {
    const d = lookupCard(cards, c.defId);
    return isPokemonCard(d) && evolvesOnto(d as PokemonCardDef, inPlayDef(cards, p));
  });

/** Stance Change: once a turn, an Aegislash card from the hand takes this one's place, keeping everything on it. */
const stanceChange: PowerEffect = {
  ...ABILITY,
  oncePerTurn: true,
  blocked: (s) => (aegislashInHand(s).length ? null : 'You have no Aegislash in your hand'),
  choices: (s) => [{ kind: 'handCard', field: 'cardUid', options: aegislashInHand(s), prompt: 'Choose an Aegislash to switch with' }],
  use(ctx) {
    const card = ctx.me.hand.find((c) => c.uid === ctx.choices.cardUid);
    if (!card) return;
    const old = ctx.source.card;
    ctx.me.hand = [...ctx.me.hand.filter((c) => c !== card), old];
    ctx.source.card = card;
    ctx.log(`Stance Change: switched ${lookupCard(ctx.state.cards, old.defId).name} with the one in the hand.`);
  },
};

export const XY1_POWERS: Record<string, PowerEffect> = {
  // Chesnaught – Spiky Shield: as the Active Pokémon, damaged by the opponent's attack, 3 damage counters on the Attacking Pokémon.
  'xy1-14': {
    ...ABILITY,
    onAttackDamage(ctx, pokemon) {
      if (ctx.opp.active !== pokemon) return;
      ctx.attacker.damage += 30;
      ctx.log(`Spiky Shield put 3 damage counters on ${ctx.attackerDef.name}.`, ctx.opp.id);
    },
  },

  // Delphox – Mystical Fire: once a turn, cards drawn until the hand has 6.
  'xy1-26': {
    ...ABILITY,
    oncePerTurn: true,
    blocked: (s) => (s.me.hand.length >= 6 ? 'You already have 6 or more cards in your hand' : s.counts.deck ? null : 'Your deck is empty'),
    use(ctx) {
      const drawn = ctx.me.deck.splice(0, Math.max(0, 6 - ctx.me.hand.length));
      ctx.me.hand.push(...drawn);
      ctx.log(`Mystical Fire: drew ${drawn.length} card${drawn.length === 1 ? '' : 's'}.`);
    },
  },

  // Greninja – Water Shuriken: once a turn, a Water Energy card from the hand discarded; 3 damage counters on 1 of the opponent's Pokémon.
  'xy1-41': {
    ...ABILITY,
    oncePerTurn: true,
    blocked: (s) => (waterInHand(s).length ? null : 'You have no Water Energy card in your hand'),
    choices: (s) => [{ kind: 'handCard', field: 'cardUid', options: waterInHand(s), prompt: 'Choose a Water Energy card to discard' }],
    use(ctx) {
      const card = ctx.me.hand.find((c) => c.uid === ctx.choices.cardUid);
      if (!card) return;
      ctx.me.hand = ctx.me.hand.filter((c) => c !== card);
      toDiscard(ctx.me, card);
      ctx.log(`Water Shuriken: discarded ${lookupCard(ctx.state.cards, card.defId).name}.`);
      ctx.pend({ kind: 'placeCounters', source: 'Water Shuriken', count: 3, active: true, together: true });
    },
  },

  // Voltorb – Destiny Burst: as the Active Pokémon, Knocked Out by the opponent's attack's damage, heads puts 5 damage counters on the Attacking Pokémon.
  'xy1-44': {
    ...ABILITY,
    onKnockedOutByAttack(state, owner, pokemon, taker) {
      if (owner.active !== pokemon || !taker.active || !flipCoin(state, 'Destiny Burst', owner.id)) return;
      taker.active.damage += 50;
      addLog(state, `Destiny Burst put 5 damage counters on ${pokemonName(state, taker.active)}.`, owner.id);
      return true;
    },
  },

  // Trevenant – Forest's Curse: as Magic Room (Emerging Powers' Gothitelle).
  'xy1-55': BW2_POWERS['bw2-47']!,

  // Inkay – Upside-Down Evolution: once a turn, while Confused, it evolves with a card from the deck.
  'xy1-74': {
    ...ABILITY,
    oncePerTurn: true,
    blocked(s) {
      const p = pokemonAt(s.me, s.source)!;
      if (p.condition !== 'confused') return `${inPlayDef(s.cards, p).name} must be Confused`;
      if (s.turn <= 2) return "You can't evolve on your first turn";
      if (p.playedTurn === s.turn) return `${inPlayDef(s.cards, p).name} was played or evolved this turn`;
      return s.counts.deck ? null : 'Your deck is empty';
    },
    use(ctx) {
      const names = [...new Set(evolutionsFor(ctx.state.cards, ctx.me.deck, ctx.source).map((c) => lookupCard(ctx.state.cards, c.defId).name))];
      if (names.length) return ctx.pend({ kind: 'evolveFromDeck', source: 'Upside-Down Evolution', target: ctx.sourceTarget, names });
      [ctx.me.deck, ctx.state.rngState] = shuffle(ctx.me.deck, ctx.state.rngState);
      ctx.log('Upside-Down Evolution: no card in the deck evolves from it.');
    },
  },

  // Aegislash (both) – Stance Change: once a turn, an Aegislash card from the hand takes this one's place, keeping everything on it.
  'xy1-85': stanceChange,
  'xy1-86': stanceChange,

  // Aromatisse – Fairy Transfer: as often as the player likes, a Fairy Energy moved from one of their Pokémon to another.
  'xy1-93': {
    ...ABILITY,
    blocked(s) {
      const own = targetsOf(s.me);
      if (own.length < 2) return 'You need another Pokémon to move Energy to';
      return own.some((t) => pokemonAt(s.me, t)!.energy.some((e) => fairyCard(s.cards, e))) ? null : 'None of your Pokémon have Fairy Energy';
    },
    choices(s, c) {
      const fairy = (t: Target) => pokemonAt(s.me, t)!.energy.filter((e) => fairyCard(s.cards, e));
      const own = targetsOf(s.me);
      const from = [{ kind: 'ownPokemon' as const, field: 'from' as const, options: own.filter((t) => fairy(t).length > 0), prompt: 'Move a Fairy Energy from' }];
      if (c.from === undefined) return from;
      return [
        ...from,
        { kind: 'attachedEnergy', field: 'energyUid', options: fairy(c.from), prompt: 'Choose the Fairy Energy' },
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
      ctx.log(`Fairy Transfer: moved ${lookupCard(ctx.state.cards, energy.defId).name} from ${pokemonName(ctx.state, from)} to ${pokemonName(ctx.state, to)}.`);
    },
  },

  // Slurpuff – Sweet Veil: its player's Pokémon with Fairy Energy attached have no Special Conditions (greenAroma).
  'xy1-95': { ...ABILITY, sweetVeil: 'fairy' },

  // Swellow – Drive Off: once a turn, the opponent switches their Active Pokémon with a Benched one of their choice.
  'xy1-103': {
    ...ABILITY,
    oncePerTurn: true,
    blocked: (s) => (!s.opp.bench.some(Boolean) ? 'Your opponent has no Benched Pokémon' : activeLock(s.opp, [s.me, s.opp], s.cards)),
    use(ctx) {
      const locked = activeLocked(ctx.state, ctx.opp.id);
      if (locked) return ctx.log(locked);
      const slots = ctx.opp.bench.flatMap((p, i) => (p ? [i] : []));
      if (slots.length === 1) return swapActive(ctx.state, ctx.opp, slots[0]!);
      askChoice(ctx.state, { player: ctx.opp.id, source: 'Drive Off', kind: 'switchIn' });
    },
  },

  // Furfrou – Fur Coat: as Shell Armor (Black & White's Samurott).
  'xy1-114': BW1_POWERS['bw1-32']!,
};

