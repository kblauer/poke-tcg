// Primal Clash (xy5) Trainer cards and Special Energy, by card id: the ones that aren't word-for-word reprints (bw-reprints.ts;
// Energy Retrieval, Escape Rope, Exp. Share, Rare Candy, Enhanced Hammer and Switch play as their first prints, the full art
// Supporters and Dive Ball as these). Archie's Ace in the Hole, Maxie's Hidden Ball Trick, Professor Birch's Observations and
// Teammates are Supporters; Rough Seas, Scorched Earth, Shrine of Memories and Silent Lab are Stadiums (the last two read where
// they apply: recallsAttacks, as Celebi-EX's Time Recall; refreshHideout and garbotoxinStops, cardPowerError); the four Spirit
// Links are Spirit Links (`spiritLink`, megaEndsTurn: Primal Reversion too), Weakness Policy a Pokémon Tool read with Protective
// Orb (attacks.ts); the rest are Items. Shield Energy and Wonder Energy provide Metal and Fairy Energy (card-fixes.ts), go only
// on a Pokémon of their type and are discarded from any other, as Herbal Energy (`onlyType`); Shield Energy's 10 less is read
// in attacks.ts, Wonder Energy's protection with Solar Revelation's (attacks.ts' untouchable and revealedTo).
// From the text, agreed with the user (2026-12-13): Archie's Ace in the Hole and Maxie's Hidden Ball Trick can be played with no Pokémon
// of their type in the discard pile or with a full Bench (then they only draw 5), the Pokémon put onto the Bench is any of the
// type (an Evolution card or a Mega Evolution Pokémon too, not a Pokémon LV.X or BREAK), and the player may decline to put one;
// Acro Bike with 1 card in the deck takes it; Dive Ball's Water Pokémon is any card of the type; Fresh Water Set and Rough
// Seas need a damaged Pokémon to heal (as the agreed healing cards); Repeat Ball's name matches as the other searches do
// (namesMatch: a Pokémon's variants too); Scorched Earth's Fire or Fighting Energy card is basic or Special and the 2 cards
// are drawn even when it's the last card; Shrine of Memories gives Mega Evolution Pokémon their Pokémon-EX's attacks too;
// Silent Lab reads a Pokémon's stage in play as the other Basic Pokémon rules do (isBasicInPlay) and a card's printed stage
// in a hand or discard pile; Teammates can't be played with an empty deck.
import { hasType, lookupCard } from '../cards.js';
import type { PlayerState } from '../engine.js';
import { pokemonAt } from '../powers.js';
import { addLog, inPlayDef, openBenchSlot, pokemonName, activeStadium, opponentsLastTurn } from '../status.js';
import { targetsOf, type EnergyEffect, type TrainerEffect, type TrainerSituation } from '../trainers.js';
import { energyCardOf } from './ex2.js';
import { tool } from './neo1-trainers.js';
import { typedEnergy } from './xy3-trainers.js';

/** A Spirit Link for the Mega Evolution (or Primal Reversion) it names. */
const spiritLink = (what: string, mega: string): TrainerEffect => ({ ...tool(what), spiritLink: mega });

/** Archie's Ace in the Hole, Maxie's Hidden Ball Trick: only as the last card in the hand; a Pokémon of the type from the discard pile onto the Bench, then 5 cards drawn. */
const aceInTheHole = (type: 'water' | 'fighting', name: string): TrainerEffect => ({
  supporter: true,
  blocked: (s) => (s.me.hand.some((c) => c.uid !== s.card.uid) ? `You can play ${name} only when it is the last card in your hand` : null),
  play(ctx) {
    const fits = ctx.me.discard.some((c) => {
      const d = lookupCard(ctx.state.cards, c.defId);
      return d.kind === 'pokemon' && !d.trainerText && d.stage !== 'levelUp' && d.stage !== 'break' && hasType(d, type);
    });
    if (fits && openBenchSlot(ctx.me, ctx.state.cards, activeStadium(ctx.state)?.card) >= 0) return ctx.pend({ kind: 'discardToBench', source: name, filter: 'typedPokemon', type, thenDraw: 5 });
    ctx.draw(ctx.me, 5);
  },
});

/** The player's damaged Pokémon of these types (Rough Seas: Water and Lightning; any, for Fresh Water Set). */
const damaged = (me: Pick<PlayerState, 'active' | 'bench'>, cards: TrainerSituation['cards'], types?: ('water' | 'lightning')[]) =>
  [me.active, ...me.bench].filter((p) => !!p && p.damage > 0 && (!types || types.some((t) => hasType(inPlayDef(cards, p), t))));

/** Heal `amount` from each of `pokemon`, logged. */
const healEach = (log: (text: string) => void, state: Parameters<typeof pokemonName>[0], pokemon: ReturnType<typeof damaged>, amount: number) => {
  for (const p of pokemon) {
    const healed = Math.min(amount, p!.damage);
    p!.damage -= healed;
    log(`Healed ${healed} damage from ${pokemonName(state, p!)}.`);
  }
};

/** Scorched Earth: the Fire and Fighting Energy cards in the hand. */
const scorchable = (me: Pick<PlayerState, 'hand'>, cards: TrainerSituation['cards']) =>
  me.hand.filter((c) => lookupCard(cards, c.defId).kind === 'energy' && (energyCardOf(cards, c, 'fire') || energyCardOf(cards, c, 'fighting')));

export const XY5_TRAINERS: Record<string, TrainerEffect> = {
  // Acro Bike: the top 2 cards looked at, one into the hand, the other discarded.
  'xy5-122': {
    blocked: (s) => (s.deckCount ? null : 'Your deck is empty'),
    play: (ctx) => ctx.pend({ kind: 'pickFromTop', source: 'Acro Bike', looked: ctx.me.deck.slice(0, 2).map((c) => c.uid), take: 1 }),
  },
  // Aggron Spirit Link, Gardevoir Spirit Link, Groudon Spirit Link, Kyogre Spirit Link: becoming the Mega (or Primal) Pokémon doesn't end the turn.
  'xy5-123': spiritLink('Aggron Spirit Link', 'M Aggron-EX'),
  'xy5-130': spiritLink('Gardevoir Spirit Link', 'M Gardevoir-EX'),
  'xy5-131': spiritLink('Groudon Spirit Link', 'Primal Groudon-EX'),
  'xy5-132': spiritLink('Kyogre Spirit Link', 'Primal Kyogre-EX'),
  // Archie's Ace in the Hole (Supporter): only as the last card in the hand; a Water Pokémon from the discard pile onto the Bench, then 5 cards drawn.
  'xy5-124': aceInTheHole('water', "Archie's Ace in the Hole"),
  // Maxie's Hidden Ball Trick (Supporter): the same for a Fighting Pokémon.
  'xy5-133': aceInTheHole('fighting', "Maxie's Hidden Ball Trick"),
  // Dive Ball: a Water Pokémon from the deck into the hand, shown.
  'xy5-125': {
    blocked: (s) => (s.deckCount ? null : 'Your deck is empty'),
    play: (ctx) => ctx.pend({ kind: 'pickFromDeck', source: 'Dive Ball', filter: 'pokemonType', type: 'water', reveal: true, optional: true }),
  },
  // Fresh Water Set: 20 healed from each of the player's Pokémon.
  'xy5-129': {
    blocked: (s) => (damaged(s.me, s.cards).length ? null : 'None of your Pokémon have damage counters'),
    play: (ctx) => healEach(ctx.log, ctx.state, damaged(ctx.me, ctx.state.cards), 20),
  },
  // Professor Birch's Observations (Supporter): the hand shuffled into the deck; heads 7 cards drawn, tails 4.
  'xy5-134': {
    supporter: true,
    play(ctx) {
      const hand = ctx.me.hand.filter((c) => c.uid !== ctx.card.uid);
      ctx.me.hand = ctx.me.hand.filter((c) => c.uid === ctx.card.uid);
      ctx.shuffleIntoDeck(ctx.me, hand);
      ctx.draw(ctx.me, ctx.flip() ? 7 : 4);
    },
  },
  // Repeat Ball: a Pokémon with the same name as one of the player's Pokémon in play, from the deck into the hand, shown.
  'xy5-136': {
    blocked: (s) => (s.deckCount ? null : 'Your deck is empty'),
    play(ctx) {
      const names = [...new Set(targetsOf(ctx.me).map((t) => inPlayDef(ctx.state.cards, pokemonAt(ctx.me, t)!).name))];
      ctx.pend({ kind: 'pickFromDeck', source: 'Repeat Ball', filter: 'named', name: names, reveal: true, optional: true });
    },
  },
  // Rough Seas (Stadium): once during each player's turn, 30 healed from each of their Water and Lightning Pokémon.
  'xy5-137': {
    stadium: true,
    stadiumBlocked: (me, cards) => (damaged(me, cards, ['water', 'lightning']).length ? null : 'Rough Seas: none of your Water or Lightning Pokémon have damage counters'),
    useStadium({ state, me }) {
      healEach((text) => addLog(state, `Rough Seas: ${text}`, me.id), state, damaged(me, state.cards, ['water', 'lightning']), 30);
    },
  },
  // Scorched Earth (Stadium): once during each player's turn, a Fire or Fighting Energy card from the hand discarded, then 2 cards drawn.
  'xy5-138': {
    stadium: true,
    stadiumBlocked: (me, cards) => (scorchable(me, cards).length ? null : 'Scorched Earth: you have no Fire or Fighting Energy card in your hand'),
    useStadium({ state, me }) {
      state.pendingChoice = { player: me.id, source: 'Scorched Earth', kind: 'discardFromHand', count: 1, energyOnly: true, energyTypes: ['fire', 'fighting'], drawEach: 2 };
    },
  },
  // Shrine of Memories (Stadium): each player's Evolved Pokémon can use the attacks of the cards they evolved from (recallsAttacks).
  'xy5-139': { stadium: true },
  // Silent Lab (Stadium): Basic Pokémon, in play, hands and discard piles, have no Abilities (refreshHideout, garbotoxinStops, cardPowerError).
  'xy5-140': { stadium: true },
  // Teammates (Supporter): only if one of the player's Pokémon was Knocked Out during the opponent's last turn; up to 2 cards from the deck.
  'xy5-141': {
    supporter: true,
    blocked: (s) => (s.me.knockedOutTurn !== opponentsLastTurn(s.turn, s.opp.lastTurnPlayed) ? "None of your Pokémon were Knocked Out during your opponent's last turn" : s.deckCount ? null : 'Your deck is empty'),
    play: (ctx) => ctx.pend({ kind: 'pickFromDeck', source: 'Teammates', filter: 'any', count: 2, optional: true }),
  },
  // Weakness Policy: its Pokémon has no Weakness (attacks.ts, with Protective Orb).
  'xy5-142': tool('Weakness Policy'),
};

export const XY5_ENERGY: Record<string, EnergyEffect> = {
  // Shield Energy: Metal Energy for a Metal Pokémon only; the opponent's attacks do 10 less to it, before Weakness and Resistance (attacks.ts).
  'xy5-143': typedEnergy('metal', 'Shield Energy'),
  // Wonder Energy: Fairy Energy for a Fairy Pokémon only; the opponent's attacks' effects but damage don't affect it (attacks.ts).
  'xy5-144': typedEnergy('fairy', 'Wonder Energy'),
};
