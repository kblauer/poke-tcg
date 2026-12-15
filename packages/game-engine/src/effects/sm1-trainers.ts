// Sun & Moon (sm1) Trainer cards, by card id: the ones that aren't word-for-word reprints (bw-reprints.ts: Energy Retrieval,
// Energy Switch, Great Ball, Hau as Tierno's twin, Potion and Switch). Hau, Ilima, Lillie, Professor Kukui and Team Skull Grunt
// are Supporters; Exp. Share and Poison Barb are Pokémon Tools read where they apply (attacks.ts: Exp. Share as Next Destinies'
// by name, Poison Barb beside Rocky Helmet). Crushing Hammer, Pokémon Catcher, Poké Ball, Rare Candy and Ultra Ball play as
// the Black & White series' cards of the same meaning (their wording changed only: "from", "their", "Then, shuffle").
// From the text: Big Malasada heals 20 from the Active Pokémon and removes one Special Condition, the player's pick when it has
// more than one, and can't be played with nothing to do; Ilima is the player first, then the opponent, each shuffling and
// flipping their own coin; Lillie's "your first turn" is the player's first turn of the game (turn 1 or 2); Nest Ball needs room
// on the Bench, and its search may find nothing; Professor Kukui's 20 more is to the opponent's Active Pokémon, before Weakness
// and Resistance, through this turn (as Iris, `moreToActive`); Repel's opponent picks the Pokémon that comes in (as Escape Rope:
// Bright Veil and Legendary Body keep it off, a held Active Pokémon stays), and it needs a Benched Pokémon; Rotom Dex shuffles the
// Prize cards into the deck and takes as many new ones from the top, face down; Team Skull Grunt shows the opponent's hand, the
// player picking the 2 Energy cards (all there are with fewer); Timer Ball's searches find Evolution Pokémon (any card that
// isn't a Basic Pokémon: Stage 1, Stage 2, Mega Evolution, BREAK…) and may find nothing.
import { lookupCard } from '../cards.js';
import { activeLocked, type PlayerState } from '../engine.js';
import { itemVeiled, trainerProof } from '../powers.js';
import { shuffle } from '../rng.js';
import { clearSpecialConditions, flipCoin, openBenchSlot, pokemonName } from '../status.js';
import { swapActive, type TrainerContext, type TrainerEffect, type TrainerSituation } from '../trainers.js';
import { BW1_TRAINERS } from './bw1-trainers.js';
import { BW2_TRAINERS } from './bw2-trainers.js';
import { BW4_TRAINERS } from './bw4-trainers.js';
import { BW5_TRAINERS } from './bw5-trainers.js';
import { tool } from './neo1-trainers.js';

/** The Special Conditions on a Pokémon, by name (Big Malasada). */
const conditionsOf = (p: NonNullable<PlayerState['active']>): string[] => [...(p.condition ? [p.condition] : []), ...(p.poison ? ['poisoned'] : []), ...(p.burned ? ['burned'] : [])];
const LABEL: Record<string, string> = { asleep: 'Asleep', confused: 'Confused', paralyzed: 'Paralyzed', poisoned: 'Poisoned', burned: 'Burned' };

/** Each player shuffles their hand into their deck, flips a coin and draws 6 on heads, 3 on tails (Ilima). */
function ilima(ctx: TrainerContext, side: PlayerState) {
  const hand = side.hand.splice(0);
  ctx.shuffleIntoDeck(side, hand);
  ctx.log(`Shuffled ${hand.length} card${hand.length === 1 ? '' : 's'} from the hand into the deck.`, side.id);
  ctx.draw(side, flipCoin(ctx.state, 'Ilima', side.id) ? 6 : 3);
}

/** The opponent's Energy cards in their hand (Team Skull Grunt). */
const energyInHand = (side: PlayerState, cards: TrainerContext['state']['cards']) => side.hand.filter((c) => lookupCard(cards, c.defId).kind === 'energy');

export const SM1_TRAINERS: Record<string, TrainerEffect> = {
  // Big Malasada: 20 damage healed from the Active Pokémon and a Special Condition removed from it.
  'sm1-114': {
    blocked: (s) => (s.me.active && (s.me.active.damage > 0 || conditionsOf(s.me.active).length) ? null : 'Your Active Pokémon has no damage counters and no Special Conditions'),
    choices(s: TrainerSituation) {
      const conditions = s.me.active ? conditionsOf(s.me.active) : [];
      return conditions.length > 1 ? [{ kind: 'pick', field: 'pick', options: conditions.map((_, i) => i), labels: conditions.map((c) => LABEL[c]!), prompt: 'Big Malasada: remove which Special Condition?' }] : [];
    },
    play(ctx) {
      const p = ctx.me.active;
      if (!p) return;
      const healed = Math.min(20, p.damage);
      p.damage -= healed;
      if (healed) ctx.log(`Healed ${healed} damage from ${pokemonName(ctx.state, p)}.`);
      const conditions = conditionsOf(p);
      const gone = conditions[ctx.choices.pick ?? 0];
      if (!gone) return;
      // Only the one picked: the others are put back as they were.
      const { condition, paralyzedTurn, poison, burned } = p;
      clearSpecialConditions(p);
      if (gone !== condition && condition) Object.assign(p, { condition, ...(paralyzedTurn !== undefined && { paralyzedTurn }) });
      if (gone !== 'poisoned' && poison) p.poison = poison;
      if (gone !== 'burned' && burned) p.burned = burned;
      ctx.log(`${pokemonName(ctx.state, p)} is no longer ${LABEL[gone]}.`);
    },
  },
  // Crushing Hammer: as Emerging Powers'.
  'sm1-115': BW2_TRAINERS['bw2-92']!,
  // Exp. Share: as Next Destinies' (attacks.ts).
  'sm1-118': BW4_TRAINERS['bw4-87']!,
  // Ilima (Supporter): each player shuffles their hand into their deck, then draws 6 on heads, 3 on tails.
  'sm1-121': {
    supporter: true,
    play(ctx) {
      ilima(ctx, ctx.me);
      ilima(ctx, ctx.opp);
    },
  },
  // Lillie (Supporter): cards drawn until the hand has 6, or 8 on the player's first turn.
  'sm1-122': {
    supporter: true,
    blocked: (s) => (s.deckCount ? null : 'Your deck is empty'),
    play: (ctx) => ctx.draw(ctx.me, Math.max(0, (ctx.turn <= 2 ? 8 : 6) - ctx.me.hand.length)),
  },
  // Nest Ball: a Basic Pokémon from the deck onto the Bench.
  'sm1-123': {
    blocked: (s) => (!s.deckCount ? 'Your deck is empty' : openBenchSlot(s.me, s.cards, s.stadium) < 0 ? 'Your Bench is full' : null),
    play: (ctx) => ctx.pend({ kind: 'pickFromDeck', source: 'Nest Ball', filter: 'basic', toBench: true, optional: true }),
  },
  // Poison Barb: the Attacking Pokémon Poisoned when it damages the Active Pokémon with it (attacks.ts).
  'sm1-124': tool('Poison Barb'),
  // Poké Ball: as Black & White's.
  'sm1-125': BW1_TRAINERS['bw1-97']!,
  // Pokémon Catcher: as Emerging Powers'.
  'sm1-126': BW2_TRAINERS['bw2-95']!,
  // Professor Kukui (Supporter): 2 cards drawn; this turn, 20 more to the opponent's Active Pokémon.
  'sm1-128': {
    supporter: true,
    play(ctx) {
      ctx.draw(ctx.me, 2);
      ctx.me.moreToActive = { turn: ctx.turn, amount: 20, source: 'Professor Kukui' };
      ctx.log("This turn, your Pokémon's attacks do 20 more damage to your opponent's Active Pokémon.");
    },
  },
  // Rare Candy: as Dark Explorers'.
  'sm1-129': BW5_TRAINERS['bw5-100']!,
  // Repel: the opponent switches their Active Pokémon with one of their Benched Pokémon.
  'sm1-130': {
    blocked: (s) => (s.opp.bench.some(Boolean) ? null : 'Your opponent has no Benched Pokémon'),
    play(ctx) {
      const sides = [ctx.me, ctx.opp];
      const proof = itemVeiled(ctx.opp, sides, ctx.state.cards) ?? trainerProof(ctx.opp, sides, ctx.state.cards);
      if (proof) return ctx.log(proof, ctx.opp.id);
      const locked = activeLocked(ctx.state, ctx.opp.id);
      if (locked) return ctx.log(`${locked}.`, ctx.opp.id);
      const slots = ctx.opp.bench.flatMap((p, i) => (p ? [i] : []));
      if (slots.length === 1) return swapActive(ctx.state, ctx.opp, slots[0]!);
      ctx.state.pendingChoice = { player: ctx.opp.id, source: 'Repel', kind: 'switchIn' };
    },
  },
  // Rotom Dex: the Prize cards shuffled into the deck, then as many taken from the top as new Prize cards.
  'sm1-131': {
    blocked: (s) => (s.prizes?.me === 0 ? 'You have no Prize cards' : null),
    play(ctx) {
      const prizes = ctx.me.prizes.splice(0);
      if (ctx.me.faceUpPrizes) ctx.me.faceUpPrizes = ctx.me.faceUpPrizes.filter((uid) => !prizes.some((c) => c.uid === uid));
      [ctx.me.deck, ctx.state.rngState] = shuffle([...ctx.me.deck, ...prizes], ctx.state.rngState);
      ctx.me.prizes = ctx.me.deck.splice(0, prizes.length);
      ctx.log(`Rotom Dex: shuffled ${prizes.length} Prize card${prizes.length === 1 ? '' : 's'} into the deck and took ${ctx.me.prizes.length} new one${ctx.me.prizes.length === 1 ? '' : 's'}.`);
    },
  },
  // Team Skull Grunt (Supporter): the opponent's hand shown, 2 Energy cards from it discarded.
  'sm1-133': {
    supporter: true,
    play(ctx) {
      const energy = energyInHand(ctx.opp, ctx.state.cards);
      if (!energy.length) return ctx.pend({ kind: 'lookOppHand', source: 'Team Skull Grunt' });
      ctx.pend({ kind: 'oppHandTrainer', source: 'Team Skull Grunt', filter: 'energy', count: Math.min(2, energy.length), exact: true, place: 'discard' });
    },
  },
  // Timer Ball: 2 coins, an Evolution Pokémon from the deck for each heads, shown.
  'sm1-134': {
    blocked: (s) => (s.deckCount ? null : 'Your deck is empty'),
    play(ctx) {
      const heads = [ctx.flip(), ctx.flip()].filter(Boolean).length;
      if (!heads) return ctx.log('Timer Ball found nothing.');
      ctx.pend({ kind: 'pickFromDeck', source: 'Timer Ball', filter: 'evolution', count: heads, reveal: true, optional: true });
    },
  },
  // Ultra Ball: as Dark Explorers'.
  'sm1-135': BW5_TRAINERS['bw5-102']!,
};
