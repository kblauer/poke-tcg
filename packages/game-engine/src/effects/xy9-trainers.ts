// BREAKpoint (xy9) Trainer cards and Special Energy, by card id: the ones that aren't word-for-word reprints (bw-reprints.ts;
// Great Ball, Pokémon Catcher, Potion, Professor Sycamore, Tierno and Skyla play as their first prints). Max Potion plays as
// Next Destinies'. Delinquent, Misty's Determination and Psychic's Third Eye are Supporters; All-Night Party and Reverse Valley
// Stadiums (Reverse Valley facing a player, as Parallel City: `stadiumFacing`, its rules in attacks.ts); Bursting Balloon
// (attacks.ts, as Rock Guard, discarded at the end of the opponent's turn: engine.ts), Fighting Fury Belt (`toolMore`,
// refreshHideout's HP) and the two Spirit Links Pokémon Tools; the rest are Items. Psychic's Third Eye is Secret Mission's
// question (the hand looked at, then cards discarded and as many drawn); Puzzle of Time's second card comes from the hand as
// it's played, its 2 cards from the discard pile as Fisherman's (`discardToHand`, exact). Splash Energy provides Water Energy
// (card-fixes.ts), goes only on a Water Pokémon (`onlyType`, as Herbal Energy) and saves its Pokémon as Rescue Energy does, only
// from the opponent's attack (`rescue: 'opponent'`).
// From the text, agreed with the user (2026-12-13): All-Night Party's 30 is healed after the Asleep is removed, and needs only an Asleep
// Active Pokémon (no damage needed); Delinquent can be played only with a Stadium in play (either player's), the opponent
// picking their 3 cards (all they have if fewer); Fighting Fury Belt's 40 HP and 10 more are for a Basic Pokémon only (a
// Restored Pokémon isn't one), its 10 more to the opponent's Active Pokémon only; Max Elixir's Benched Basic Pokémon is picked
// before the cards are looked at (no card attached without a basic Energy card among them), and can't be played without one;
// Misty's Determination's card is discarded as it's played, and the card taken is any of the 8 (all there are if fewer);
// Psychic's Third Eye lets the player look at the opponent's hand (it's named in the log), then discard any number of cards;
// Puzzle of Time played alone can be played with an empty deck only if a second one could go with it; played as 2, neither
// card played can be taken back, and with fewer than 2 other cards in the discard pile, all there are; Reverse Valley's player
// picks which player it faces; Bursting Balloon's 6 damage counters go on the Attacking Pokémon only while its Pokémon is the
// Active Pokémon (as Rock Guard), and it's discarded at the end of the opponent's turn however it was attached.
import { isBasicInPlay, lookupCard } from '../cards.js';
import { retireStadium } from '../engine.js';
import { askChoice, pokemonAt } from '../powers.js';
import { toDiscard, addLog, inPlayDef, pokemonName, stadiumInPlay, stadiumInPlayName } from '../status.js';
import { targetsOf, type EnergyEffect, type TrainerEffect, type TrainerSituation } from '../trainers.js';
import { BW2_TRAINERS } from './bw2-trainers.js';
import { tool } from './neo1-trainers.js';
import { typedEnergy } from './xy3-trainers.js';
import { spiritLink } from './xy6-trainers.js';

/** Max Elixir: the player's Benched Basic Pokémon. */
const benchedBasics = (s: Pick<TrainerSituation, 'me' | 'cards'>) => targetsOf(s.me).filter((t) => t !== 'active' && isBasicInPlay(inPlayDef(s.cards, pokemonAt(s.me, t)!)));

/** Puzzle of Time: another Puzzle of Time in the hand, to play with it. */
const secondPuzzle = (s: Pick<TrainerSituation, 'me' | 'cards' | 'card'>) => s.me.hand.find((c) => c.uid !== s.card.uid && lookupCard(s.cards, c.defId).name === 'Puzzle of Time');

export const XY9_TRAINERS: Record<string, TrainerEffect> = {
  // All-Night Party (Stadium): once during each player's turn, their Asleep Active Pokémon wakes up and has 30 healed.
  'xy9-96': {
    stadium: true,
    stadiumBlocked: (me) => (me.active?.condition === 'asleep' ? null : "All-Night Party: your Active Pokémon isn't Asleep"),
    useStadium({ state, me }) {
      const p = me.active;
      if (!p || p.condition !== 'asleep') return;
      p.condition = null;
      const healed = Math.min(30, p.damage);
      p.damage -= healed;
      addLog(state, `All-Night Party: ${pokemonName(state, p)} is no longer Asleep${healed ? ` and healed ${healed} damage` : ''}.`, me.id);
    },
  },
  // Bursting Balloon: on the Active Pokémon damaged by the opponent's attack, 6 damage counters on the attacker (attacks.ts); discarded at the end of the opponent's turn.
  'xy9-97': tool('Bursting Balloon'),
  // Delinquent (Supporter): the Stadium in play discarded; then the opponent discards 3 cards from their hand.
  'xy9-98': {
    supporter: true,
    blocked: (s) => (s.stadiumCard ? null : 'There is no Stadium card in play'),
    play(ctx) {
      if (!stadiumInPlay(ctx.state)) return;
      ctx.log(`Discarded ${stadiumInPlayName(ctx.state)}.`);
      retireStadium(ctx.state);
      if (ctx.opp.hand.length) askChoice(ctx.state, { player: ctx.opp.id, source: 'Delinquent', kind: 'discardFromHand', count: Math.min(3, ctx.opp.hand.length) });
      else ctx.log('Delinquent: your opponent has no cards in their hand.');
    },
  },
  // Fighting Fury Belt: a Basic Pokémon gets 40 more HP (refreshHideout) and its attacks do 10 more to the opponent's Active Pokémon.
  'xy9-99': { ...tool('Fighting Fury Belt'), toolMore: (pokemon) => (isBasicInPlay(pokemon) ? 10 : 0) },
  // Gyarados Spirit Link, Scizor Spirit Link: becoming the Mega Pokémon doesn't end the turn.
  'xy9-101': spiritLink('Gyarados Spirit Link', 'M Gyarados-EX'),
  'xy9-111': spiritLink('Scizor Spirit Link', 'M Scizor-EX'),
  // Max Elixir: a basic Energy card among the top 6 cards of the deck onto one of the player's Benched Basic Pokémon; the rest shuffled back.
  'xy9-102': {
    blocked: (s) => (!s.deckCount ? 'Your deck is empty' : benchedBasics(s).length ? null : 'You have no Basic Pokémon on your Bench'),
    choices: (s) => [{ kind: 'pokemon', field: 'target', side: 'own', options: benchedBasics(s), prompt: 'Max Elixir: choose a Basic Pokémon on your Bench' }],
    play(ctx) {
      const looked = ctx.me.deck.slice(0, 6).map((c) => c.uid);
      ctx.pend({ kind: 'pickFromTop', source: 'Max Elixir', looked, take: 1, basicEnergy: true, attachTo: ctx.choices.target!, shuffleOthers: true, one: true });
    },
  },
  // Max Potion: as Next Destinies'.
  'xy9-103': BW2_TRAINERS['bw2-94']!,
  // Misty's Determination (Supporter): a card from the hand discarded, then 1 of the top 8 cards of the deck into the hand; the rest shuffled back.
  'xy9-104': {
    supporter: true,
    blocked: (s) => (s.me.hand.some((c) => c.uid !== s.card.uid) ? null : 'You have no other card in your hand to discard'),
    choices: (s) => [{ kind: 'cards', field: 'handUids', min: 1, max: 1, options: s.me.hand.filter((c) => c.uid !== s.card.uid), prompt: "Misty's Determination: choose a card to discard" }],
    play(ctx) {
      const discarded = ctx.fromHand(ctx.me, ctx.choices.handUids ?? []);
      if (!discarded.length) return;
      toDiscard(ctx.me, ...discarded);
      ctx.log(`Discarded ${discarded.map((c) => lookupCard(ctx.state.cards, c.defId).name).join(', ')}.`);
      if (!ctx.me.deck.length) return ctx.log('The deck is empty.');
      ctx.pend({ kind: 'pickFromTop', source: "Misty's Determination", looked: ctx.me.deck.slice(0, 8).map((c) => c.uid), take: 1, shuffleRest: true });
    },
  },
  // Psychic's Third Eye (Supporter): the opponent's hand shown; then any number of cards discarded from the hand and as many drawn.
  'xy9-108': {
    supporter: true,
    play(ctx) {
      ctx.log(`Your opponent's hand: ${ctx.opp.hand.map((c) => lookupCard(ctx.state.cards, c.defId).name).join(', ') || 'no cards'}.`);
      ctx.pend({ source: "Psychic's Third Eye", kind: 'secretMission' });
    },
  },
  // Puzzle of Time: played alone, the top 3 cards of the deck put back in any order; played with another, 2 cards from the discard pile into the hand.
  'xy9-109': {
    blocked: (s) => (s.deckCount || secondPuzzle(s) ? null : 'Your deck is empty'),
    choices: (s) =>
      secondPuzzle(s)
        ? [{ kind: 'pick', field: 'pick', options: [0, 1], labels: ['Play 1: look at the top 3 cards of your deck and put them back in any order', 'Play 2: put 2 cards from your discard pile into your hand'], prompt: 'Puzzle of Time: play 1 card or 2?' }]
        : [],
    play(ctx) {
      const other = ctx.choices.pick === 1 ? secondPuzzle({ me: ctx.me, cards: ctx.state.cards, card: ctx.card }) : undefined;
      if (other) {
        ctx.me.hand = ctx.me.hand.filter((c) => c !== other);
        toDiscard(ctx.me, other);
        ctx.log('Played 2 Puzzle of Time cards.');
        if (ctx.me.discard.some((c) => c.uid !== other.uid)) ctx.pend({ source: 'Puzzle of Time', kind: 'discardToHand', count: 2, filter: 'any', exact: true, excludeUid: ctx.card.uid, excludeUids: [other.uid] });
        return;
      }
      if (ctx.me.deck.length) ctx.pend({ source: 'Puzzle of Time', kind: 'arrangeTop', count: Math.min(3, ctx.me.deck.length) });
    },
  },
  // Reverse Valley (Stadium): it faces the player its player picks (their Darkness Pokémon do 10 more, their Metal Pokémon take 10 less: attacks.ts).
  'xy9-110': {
    stadium: true,
    choices: () => [{ kind: 'pick', field: 'pick', options: [0, 1], labels: ["It faces your opponent (their Darkness Pokémon do 10 more; their Metal Pokémon take 10 less)", 'It faces you (your Darkness Pokémon do 10 more; your Metal Pokémon take 10 less)'], prompt: 'Reverse Valley: which way does it face?' }],
    stadiumFacing: (ctx) => (ctx.choices.pick === 1 ? ctx.me.id : ctx.opp.id),
  },
};

export const XY9_ENERGY: Record<string, EnergyEffect> = {
  // Splash Energy: Water Energy, for a Water Pokémon only; Knocked Out by the opponent's attack, its Pokémon goes into the hand (engine.ts).
  'xy9-113': typedEnergy('water', 'Splash Energy', { rescue: 'opponent' }),
};
