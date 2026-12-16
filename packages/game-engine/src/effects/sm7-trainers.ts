// Celestial Storm (sm7) Trainer cards, by card id: the ones that aren't word-for-word reprints (bw-reprints.ts: Acro Bike,
// Energy Switch, Fisherman, Hau, Rare Candy, Super Scoop Up, Switch and Rainbow Energy play as their first prints, and the full
// arts and secret rares as sm7's own). Apricorn Maker, Bill's Maintenance, Copycat, Hiker, Lisia, The Masked Royal, Steven's
// Resolve, Tate & Liza, TV Reporter and Underground Expedition are Supporters; Hustle Belt is a Pokémon Tool (toolMore); Shrine
// of Punishment (betweenTurns) and Sky Pillar (attacks.ts' immune, and the placeCounters question) are Stadiums.
// From older cards: Lure Ball plays as Skyridge's, PokéNav as EX Ruby & Sapphire's (a Basic Pokémon, Evolution or Energy card),
// Life Herb as Pokémon Center Lady on heads, Energy Recycle System as Rescue Stretcher with basic Energy cards, Beast Ball as
// Gladion's question with Ultra Beasts only (`ultraBeast`).
// From the text, agreed with the user (2026-12-15): Apricorn Maker's cards are Item cards with "Ball" as a word in their names; Bill's
// Maintenance needs another card in the hand; Friend Ball looks for a Pokémon of any type of any of the opponent's Pokémon in play;
// Hiker's deck is picked before it's played, and the card chosen goes on top once the rest are shuffled; Last Chance Potion can be
// played only on a Pokémon with damage counters and 30 HP or less left; Life Herb's Pokémon is picked before the coin; Lisia
// finds any ◇ cards (Pokémon, Trainer or Energy); The Masked Royal's Pokémon is a Stage 2 Pokémon of any of the three types,
// with a basic Energy card from the hand (its pick when they differ); Rainbow Brush's new card is attached as the old one is
// shuffled into the deck (pickFromDeck's `tradeUid` with `attachTo`), and nothing changes when the deck has no basic Energy
// card; Steven's Resolve's turn ends even with nothing found, unless the player's Active Pokémon has a working Extend; Tate &
// Liza's switch can be picked only with a Benched Pokémon; TV Reporter can't be played with an empty deck, and the card
// discarded is any of the hand's; Underground Expedition takes 2 of the bottom 4 cards (all there are with fewer), the others
// going back on the bottom as they were (the order isn't asked); Sky Pillar stops the opponent's attacks' effects and damage on
// either player's Benched Pokémon, and the damage counters their questions place; Shrine of Punishment puts its counters on
// every Pokémon-GX and Pokémon-EX in play between turns, both players'.
import { hasType, isBasicEnergy, lookupCard, typesOf } from '../cards.js';
import { powerActive, pokemonAt, pokemonPower } from '../powers.js';
import { clearSpecialConditions, hasSpecialCondition, inPlayDef, pokemonName } from '../status.js';
import { swapActive, targetsOf, type TrainerEffect, type TrainerSituation } from '../trainers.js';
import { ECARD3_TRAINERS } from './ecard3-trainers.js';
import { EX1_TRAINERS } from './ex1-trainers.js';
import { tool } from './neo1-trainers.js';

/** The player's Pokémon at a target. */
const own = (s: Pick<TrainerSituation, 'me'>, t: Parameters<typeof pokemonAt>[1]) => pokemonAt(s.me, t)!;

/** Basic Energy cards in the discard pile (Energy Recycle System). */
const basicInDiscard = (s: Pick<TrainerSituation, 'me' | 'cards'>) => s.me.discard.filter((c) => isBasicEnergy(lookupCard(s.cards, c.defId)));

/** Last Chance Potion: the player's Pokémon with damage counters and 30 HP or less left. */
const lastChance = (s: TrainerSituation) => targetsOf(s.me).filter((t) => own(s, t).damage > 0 && inPlayDef(s.cards, own(s, t)).hp - own(s, t).damage <= 30);

/** Life Herb: the player's Pokémon with damage counters or a Special Condition. */
const herbTargets = (s: TrainerSituation) => targetsOf(s.me).filter((t) => own(s, t).damage > 0 || hasSpecialCondition(own(s, t)));

/** The Masked Royal: the player's Stage 2 Grass, Fire or Water Pokémon. */
const royalTargets = (s: TrainerSituation) => targetsOf(s.me).filter((t) => {
  const d = inPlayDef(s.cards, own(s, t));
  return d.stage === 'stage2' && (['grass', 'fire', 'water'] as const).some((type) => hasType(d, type));
});

/** The other cards in the hand (Bill's Maintenance, TV Reporter). */
const otherHand = (s: Pick<TrainerSituation, 'me' | 'card'>) => s.me.hand.filter((c) => c.uid !== s.card.uid);

export const SM7_TRAINERS: Record<string, TrainerEffect> = {
  // Apricorn Maker (Supporter): up to 2 Item cards with "Ball" in their names from the deck, shown.
  'sm7-124': {
    supporter: true,
    blocked: (s) => (s.deckCount ? null : 'Your deck is empty'),
    play: (ctx) => ctx.pend({ kind: 'pickFromDeck', source: 'Apricorn Maker', filter: 'ballItem', count: 2, reveal: true, optional: true }),
  },
  // Beast Ball: an Ultra Beast card among the face-down Prize cards may be taken, Beast Ball taking its place; then they're shuffled.
  'sm7-125': {
    blocked: (s) => (s.prizes?.me === 0 ? 'You have no Prize cards' : null),
    play: (ctx) => ctx.pend({ kind: 'gladion', source: 'Beast Ball', cardUid: ctx.card.uid, ultraBeast: true }),
  },
  // Bill's Maintenance (Supporter): a card from the hand shuffled into the deck, then 3 cards drawn.
  'sm7-126': {
    supporter: true,
    blocked: (s) => (otherHand(s).length ? null : 'You have no other cards in your hand'),
    choices: (s) => [{ kind: 'cards', field: 'handUids', min: 1, max: 1, options: otherHand(s), prompt: "Bill's Maintenance: choose a card from your hand to shuffle into your deck" }],
    play(ctx) {
      const cards = ctx.fromHand(ctx.me, ctx.choices.handUids ?? []);
      if (!cards.length) return;
      ctx.shuffleIntoDeck(ctx.me, cards);
      ctx.log('Shuffled a card from the hand into the deck.');
      ctx.draw(ctx.me, 3);
    },
  },
  // Copycat (Supporter): the hand shuffled into the deck, then a card drawn for each card in the opponent's hand.
  'sm7-127': {
    supporter: true,
    play(ctx) {
      ctx.shuffleIntoDeck(ctx.me, ctx.me.hand.splice(0));
      ctx.log('Shuffled the hand into the deck.');
      ctx.draw(ctx.me, ctx.opp.hand.length);
    },
  },
  // Energy Recycle System: a basic Energy card from the discard pile into the hand, or 3 shuffled into the deck.
  'sm7-128': {
    blocked: (s) => (basicInDiscard(s).length ? null : 'You have no basic Energy cards in your discard pile'),
    choices(s, c) {
      const specs: ReturnType<NonNullable<TrainerEffect['choices']>> = [{ kind: 'pick', field: 'pick', options: [0, 1], labels: ['Put a basic Energy card from your discard pile into your hand', 'Shuffle 3 basic Energy cards from your discard pile into your deck'], prompt: 'Energy Recycle System: choose 1' }];
      if (c.pick === undefined) return specs;
      const n = c.pick === 0 ? 1 : Math.min(3, basicInDiscard(s).length);
      return [...specs, { kind: 'cards', field: 'discardUids', min: n, max: n, options: basicInDiscard(s), prompt: c.pick === 0 ? 'Choose a basic Energy card to put into your hand' : `Choose ${n} basic Energy cards to shuffle into your deck` }];
    },
    play(ctx) {
      const cards = ctx.me.discard.filter((c) => ctx.choices.discardUids?.includes(c.uid) && isBasicEnergy(lookupCard(ctx.state.cards, c.defId)));
      ctx.me.discard = ctx.me.discard.filter((c) => !cards.includes(c));
      const names = cards.map((c) => lookupCard(ctx.state.cards, c.defId).name).join(', ');
      if (ctx.choices.pick === 0) {
        ctx.me.hand.push(...cards);
        ctx.log(`Put ${names} from the discard pile into the hand.`);
      } else {
        ctx.shuffleIntoDeck(ctx.me, cards);
        ctx.log(`Shuffled ${names} from the discard pile into the deck.`);
      }
    },
  },
  // Friend Ball: a Pokémon of the same type as one of the opponent's Pokémon in play, from the deck, shown.
  'sm7-131': {
    blocked: (s) => (s.deckCount ? null : 'Your deck is empty'),
    play(ctx) {
      const types = [...new Set(targetsOf(ctx.opp).flatMap((t) => typesOf(inPlayDef(ctx.state.cards, pokemonAt(ctx.opp, t)!))))];
      ctx.pend({ kind: 'pickFromDeck', source: 'Friend Ball', filter: 'pokemonTypes', types, reveal: true, optional: true });
    },
  },
  // Hiker (Supporter): of the top 5 cards of either player's deck, one goes on top once the others are shuffled back.
  'sm7-133': {
    supporter: true,
    choices: () => [{ kind: 'pick', field: 'pick', options: [0, 1], labels: ['Your deck', "Your opponent's deck"], prompt: 'Hiker: look at the top 5 cards of which deck?' }],
    play(ctx) {
      const own = ctx.choices.pick !== 1;
      const deck = own ? ctx.me.deck : ctx.opp.deck;
      if (!deck.length) return;
      ctx.pend({ kind: 'hiker', source: 'Hiker', looked: deck.slice(0, 5).map((c) => c.uid), own });
    },
  },
  // Hustle Belt: with damage counters and 30 HP or less left, its Pokémon's attacks do 60 more to the opponent's Active Pokémon.
  'sm7-134': { ...tool('Hustle Belt'), toolMore: (d, _, p) => (p && p.damage > 0 && d.hp - p.damage <= 30 ? 60 : 0) },
  // Last Chance Potion: 120 damage healed from one of the player's Pokémon with 30 HP or less left.
  'sm7-135': {
    blocked: (s) => (lastChance(s).length ? null : 'None of your Pokémon with damage counters has 30 HP or less left'),
    choices: (s) => [{ kind: 'pokemon', field: 'target', side: 'own', options: lastChance(s), prompt: 'Last Chance Potion: choose a Pokémon to heal' }],
    play(ctx) {
      const p = pokemonAt(ctx.me, ctx.choices.target!);
      if (!p) return;
      const healed = Math.min(120, p.damage);
      p.damage -= healed;
      ctx.log(`Healed ${healed} damage from ${pokemonName(ctx.state, p)}.`);
    },
  },
  // Life Herb: heads, 60 damage healed and every Special Condition removed from one of the player's Pokémon.
  'sm7-136': {
    blocked: (s) => (herbTargets(s).length ? null : 'None of your Pokémon have damage counters or Special Conditions'),
    choices: (s) => [{ kind: 'pokemon', field: 'target', side: 'own', options: herbTargets(s), prompt: 'Life Herb: choose a Pokémon to heal (if heads)' }],
    play(ctx) {
      const p = pokemonAt(ctx.me, ctx.choices.target!);
      if (!p || !ctx.flip()) return ctx.log('Life Herb did nothing.');
      const healed = Math.min(60, p.damage);
      p.damage -= healed;
      clearSpecialConditions(p);
      ctx.log(`Healed ${healed} damage from ${pokemonName(ctx.state, p)}; it has no Special Conditions.`);
    },
  },
  // Lisia (Supporter): up to 2 ◇ (Prism Star) cards from the deck, shown.
  'sm7-137': {
    supporter: true,
    blocked: (s) => (s.deckCount ? null : 'Your deck is empty'),
    play: (ctx) => ctx.pend({ kind: 'pickFromDeck', source: 'Lisia', filter: 'prismStar', count: 2, reveal: true, optional: true }),
  },
  // Lure Ball: as Skyridge's: 3 coins, an Evolution Pokémon from the discard pile into the hand for each heads.
  'sm7-138': ECARD3_TRAINERS['ecard3-128']!,
  // The Masked Royal (Supporter): a basic Energy card from the hand to one of the player's Stage 2 Grass, Fire or Water Pokémon.
  'sm7-139': {
    supporter: true,
    blocked(s) {
      if (!royalTargets(s).length) return 'You have no Stage 2 Grass, Fire or Water Pokémon';
      return otherHand(s).some((c) => isBasicEnergy(lookupCard(s.cards, c.defId))) ? null : 'You have no basic Energy cards in your hand';
    },
    choices: (s) => [{ kind: 'pokemon', field: 'target', side: 'own', options: royalTargets(s), prompt: 'The Masked Royal: choose a Stage 2 Grass, Fire or Water Pokémon to attach a basic Energy card to' }],
    play(ctx) {
      if (ctx.choices.target === undefined || !pokemonAt(ctx.me, ctx.choices.target)) return;
      ctx.pend({ kind: 'attachFromHand', source: 'The Masked Royal', count: 1, basic: true, target: ctx.choices.target });
    },
  },
  // PokéNav: as EX Ruby & Sapphire's.
  'sm7-140': EX1_TRAINERS['ex1-88']!,
  // Rainbow Brush: an Energy card on one of the player's Pokémon switched with a basic Energy card from the deck, then shuffled into it.
  'sm7-141': {
    blocked: (s) => (!s.deckCount ? 'Your deck is empty' : targetsOf(s.me).some((t) => own(s, t).energy.some((e) => !e.provides)) ? null : 'None of your Pokémon have Energy attached'),
    choices(s, c) {
      const specs: ReturnType<NonNullable<TrainerEffect['choices']>> = [{ kind: 'pokemon', field: 'target', side: 'own', options: targetsOf(s.me).filter((t) => own(s, t).energy.some((e) => !e.provides)), prompt: 'Rainbow Brush: choose one of your Pokémon with Energy attached' }];
      if (c.target === undefined || !pokemonAt(s.me, c.target)) return specs;
      return [...specs, { kind: 'cards', field: 'energyUids', min: 1, max: 1, options: own(s, c.target).energy.filter((e) => !e.provides), prompt: 'Rainbow Brush: choose the Energy card to switch' }];
    },
    play(ctx) {
      const t = ctx.choices.target;
      const p = t === undefined ? null : pokemonAt(ctx.me, t);
      const old = p?.energy.find((e) => e.uid === ctx.choices.energyUids?.[0] && !e.provides);
      if (!p || !old) return;
      ctx.pend({ kind: 'pickFromDeck', source: 'Rainbow Brush', filter: 'basicEnergy', attachTo: t!, tradeUid: old.uid, optional: true });
    },
  },
  // Shrine of Punishment (Stadium): a damage counter on each Pokémon-GX and Pokémon-EX between turns (engine.ts' betweenTurns).
  'sm7-143': { stadium: true },
  // Sky Pillar (Stadium): the opponent's attacks do nothing to Benched Pokémon, either player's (attacks.ts).
  'sm7-144': { stadium: true },
  // Steven's Resolve (Supporter): up to 3 cards from the deck; then the turn ends, unless the Active Pokémon has a working Extend.
  'sm7-145': {
    supporter: true,
    play(ctx) {
      if (ctx.me.deck.length) ctx.pend({ kind: 'pickFromDeck', source: "Steven's Resolve", filter: 'any', count: 3, optional: true });
      const active = ctx.me.active;
      if (active && pokemonPower(active)?.extend && powerActive(active, ctx.state.cards, [ctx.me, ctx.opp])) return ctx.log(`Extend: the turn doesn't end.`);
      ctx.endTurn();
    },
  },
  // Tate & Liza (Supporter): the hand shuffled into the deck and 5 cards drawn, or the Active Pokémon switched with a Benched one.
  'sm7-148': {
    supporter: true,
    choices(s, c) {
      const bench = targetsOf(s.me).filter((t) => t !== 'active');
      const specs: ReturnType<NonNullable<TrainerEffect['choices']>> = [{ kind: 'pick', field: 'pick', options: bench.length ? [0, 1] : [0], labels: bench.length ? ['Shuffle your hand into your deck, then draw 5 cards', 'Switch your Active Pokémon with 1 of your Benched Pokémon'] : ['Shuffle your hand into your deck, then draw 5 cards'], prompt: 'Tate & Liza: choose 1' }];
      return c.pick === 1 ? [...specs, { kind: 'pokemon', field: 'target', side: 'own', options: bench, prompt: 'Tate & Liza: choose a Benched Pokémon to switch in' }] : specs;
    },
    play(ctx) {
      if (ctx.choices.pick === 1) {
        if (typeof ctx.choices.target === 'number' && ctx.me.bench[ctx.choices.target]) swapActive(ctx.state, ctx.me, ctx.choices.target);
        return;
      }
      ctx.shuffleIntoDeck(ctx.me, ctx.me.hand.splice(0));
      ctx.log('Shuffled the hand into the deck.');
      ctx.draw(ctx.me, 5);
    },
  },
  // TV Reporter (Supporter): 3 cards drawn, then a card discarded from the hand.
  'sm7-149': {
    supporter: true,
    blocked: (s) => (s.deckCount ? null : 'You have no cards in your deck'),
    play(ctx) {
      ctx.draw(ctx.me, 3);
      if (ctx.me.hand.length) ctx.pend({ kind: 'discardFromHand', source: 'TV Reporter', count: 1 });
    },
  },
  // Underground Expedition (Supporter): of the bottom 4 cards, 2 into the hand; the others back on the bottom.
  'sm7-150': {
    supporter: true,
    blocked: (s) => (s.deckCount ? null : 'Your deck is empty'),
    play: (ctx) => ctx.pend({ kind: 'pickFromTop', source: 'Underground Expedition', looked: ctx.me.deck.slice(-4).map((c) => c.uid), take: 2, shuffleRest: true, toBottom: true }),
  },
};

