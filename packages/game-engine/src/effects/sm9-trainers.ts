// Team Up (sm9) Trainer cards, by card id: the ones that aren't word-for-word reprints (bw-reprints.ts: Brock's Grit plays as
// Evolutions', Unidentified Fossil as Ultra Prism's, the full arts and secret rares as sm9's own). Bill's Analysis, Dana, Erika's
// Hospitality, Evelyn, Ingo & Emmet, Jasmine, Morgan, Nanu, Nita and Sabrina's Suggestion are Supporters; Buff Padding, Fairy
// Charm UB, Grass Memory, Metal Goggles and Water Memory are Pokémon Tools read where they apply (Buff Padding in refreshHideout,
// beside Heavy Boots; Fairy Charm UB and Metal Goggles in attacks.ts, Metal Goggles' damage counters in powers.ts'
// benchCountersGuarded and status.ts' withBenchGuard; the Memories in inPlayDef by name); Black Market ◇ (takePrizes),
// Lavender Town (`useStadium`), Viridian Forest (`useStadium`) and Wondrous Labyrinth ◇ (attackError) are Stadiums. Black Market
// ◇ and Wondrous Labyrinth ◇ can't be discarded by an Item or Supporter card played from the hand (retireStadium, while one is
// being played: GameState.itemOrSupporter); another Stadium played still replaces them, as the rules have it.
// From older cards: Pokémon Communication plays as Base Set's Pokémon Trader (HeartGold & SoulSilver's Pokémon Communication), Bill's
// Analysis's look as PokéGear's (`trainer`, 2 cards), Sabrina's Suggestion as Supernatural's question, Lavender Town's look as
// Psyscan's (`lookOppHand`).
// The user's ruling (2026-12-15): Sabrina's Suggestion's copied effect is a Supporter card's played from the hand (`played`): it
// can't discard a ◇ Stadium (sm8's `guarded`) and does nothing to Blizzard Veil's Pokémon.
// From the text, agreed with the user (2026-12-15): Dangerous Drill's Darkness Pokémon is a Pokémon card of the Darkness type in the hand,
// discarded first; then a Pokémon Tool or Special Energy card on any of the opponent's Pokémon, or the Stadium in play (one card,
// the player's pick, Ω Barrier, Unnerve, Bright Veil and Legendary Body keeping theirs out of reach); Electrocharger can't be
// played with no Electropower card in the discard pile; Erika's Hospitality counts the opponent's Pokémon in play, Active and
// Benched; Ingo & Emmet shows the top card, then asks which way to draw (the `ingoEmmet` question); Jasmine's first turn is turn 2
// (the second player's first); Judge Whistle's Judge is a card named Judge; Lavender Town shows the opponent's hand to the player
// using it, once during each of their turns; Morgan's 3 cards are discarded, then any Energy cards (basic or Special) among the
// top 12 attached to the player's Pokémon as they like, the rest shuffled back; Nanu's Basic Darkness Pokémon takes the place of
// the Pokémon picked, whose Pokémon cards (the cards under it too) go to the discard pile, everything else staying (as Form
// Variation); Nita puts one Energy card from the opponent's Active Pokémon on top of their deck; Return Label takes any card from
// the opponent's discard pile; Viridian Forest's card discarded is any of the hand's, and the search may find nothing.
import { hasType, isBasicInPlay, isPokemonCard, lookupCard, type CardLibrary } from '../cards.js';
import { discardTheirEnergy, discardTool, isSpecialEnergy, retireStadium, type CardInstance, type InPlayPokemon, type PlayerState } from '../engine.js';
import { itemVeiled, pokemonAt, trainerProof } from '../powers.js';
import { cleanCard, energyProtected, inPlayDef, omegaBarrier, pokemonName, stadiumInPlay, toDiscard } from '../status.js';
import { otherHandCards, targetsOf, type TrainerEffect, type TrainerSituation } from '../trainers.js';
import { BASE1_TRAINERS } from './base1-trainers.js';
import { tool } from './neo1-trainers.js';

/** The opponent's Active Pokémon is of `stage` (Dana, Evelyn), or a Basic Pokémon (Nita). */
const oppActiveIs = (s: TrainerSituation, stage: 'basic' | 'stage1' | 'stage2') => {
  const p = s.opp.active;
  if (!p) return false;
  const d = inPlayDef(s.cards, p);
  return stage === 'basic' ? isBasicInPlay(d) : d.stage === stage;
};

/** Darkness Pokémon cards in the hand, other than the card played (Dangerous Drill). */
const darknessInHand = (s: TrainerSituation) => otherHandCards(s).filter((c) => {
  const d = lookupCard(s.cards, c.defId);
  return isPokemonCard(d) && hasType(d, 'darkness');
});

/** The opponent's Pokémon an Item card can reach (Dangerous Drill): not with Ω Barrier or Unnerve, nor the Active one with Legendary Body; none under Bright Veil. */
const reachable = (s: TrainerSituation) => {
  const sides = [s.me, s.opp] as Pick<PlayerState, 'active' | 'bench'>[];
  if (itemVeiled(s.opp, sides as never, s.cards)) return [];
  return [s.opp.active, ...s.opp.bench].filter((p): p is InPlayPokemon => !!p && !omegaBarrier(s.cards, p) && !(p === s.opp.active && trainerProof(s.opp, sides as never, s.cards)));
};

/** Dangerous Drill's cards: a Pokémon Tool or Special Energy card on the opponent's Pokémon it can reach, or the Stadium in play. */
const drillable = (s: TrainerSituation) => [
  ...reachable(s).flatMap((p) => [...(p.attached ?? []).filter((a) => a.tool).map((a) => a.card), ...(energyProtected(s.cards, p) ? [] : p.energy.filter((e) => !e.provides && isSpecialEnergy(s.cards, e)))]),
  ...(s.stadiumCard ? [s.stadiumCard] : []),
];

/** Cards named `name` in a pile (Electropower, Judge). */
const named = (cards: CardLibrary, pile: readonly CardInstance[], name: string) => pile.filter((c) => lookupCard(cards, c.defId).name === name);

/** Morgan: a card named Dana, Evelyn and Nita each among the other cards in the hand. */
const MORGAN_CARDS = ['Dana', 'Evelyn', 'Nita'];
const morganHand = (s: TrainerSituation) => otherHandCards(s).filter((c) => MORGAN_CARDS.includes(lookupCard(s.cards, c.defId).name));

/** Nanu: the Basic Darkness Pokémon cards in the discard pile. */
const nanuCards = (s: Pick<TrainerSituation, 'me' | 'cards'>) => s.me.discard.filter((c) => {
  const d = lookupCard(s.cards, c.defId);
  return isPokemonCard(d) && d.stage === 'basic' && hasType(d, 'darkness');
});

export const SM9_TRAINERS: Record<string, TrainerEffect> = {
  // Bill's Analysis (Supporter): of the top 7 cards, up to 2 Trainer cards into the hand, shown; the rest shuffled back.
  'sm9-133': {
    supporter: true,
    blocked: (s) => (s.deckCount ? null : 'Your deck is empty'),
    play: (ctx) => ctx.pend({ kind: 'pickFromTop', source: "Bill's Analysis", looked: ctx.me.deck.slice(0, 7).map((c) => c.uid), take: 2, trainer: true }),
  },
  // Black Market ◇ (Stadium): a Darkness Pokémon with Darkness Energy attached, Knocked Out by the opponent's attack's damage,
  // gives 1 fewer Prize card (engine.ts' takePrizes).
  'sm9-134': { stadium: true, guarded: true },
  // Buff Padding: with a Retreat Cost of exactly 4 (as it is now), its Pokémon has 50 more HP (refreshHideout).
  'sm9-136': tool('Buff Padding'),
  // Dana (Supporter): only against a Stage 2 Active Pokémon; up to 2 cards from the deck.
  'sm9-137': {
    supporter: true,
    blocked: (s) => (!oppActiveIs(s, 'stage2') ? "You can play Dana only if your opponent's Active Pokémon is a Stage 2 Pokémon" : s.deckCount ? null : 'Your deck is empty'),
    play: (ctx) => ctx.pend({ kind: 'pickFromDeck', source: 'Dana', filter: 'any', count: 2, optional: true }),
  },
  // Dangerous Drill: a Darkness Pokémon discarded from the hand; then a Pokémon Tool or Special Energy card from one of the
  // opponent's Pokémon, or the Stadium in play, discarded.
  'sm9-138': {
    blocked: (s) => (!darknessInHand(s).length ? 'You have no Darkness Pokémon in your hand to discard' : drillable(s).length ? null : 'There is no Pokémon Tool, Special Energy or Stadium card to discard'),
    choices: (s) => [
      { kind: 'cards', field: 'handUids', min: 1, max: 1, options: darknessInHand(s), prompt: 'Dangerous Drill: choose a Darkness Pokémon to discard from your hand' },
      { kind: 'cards', field: 'discardUids', min: 1, max: 1, options: drillable(s), prompt: "Dangerous Drill: choose a Pokémon Tool or Special Energy card on your opponent's Pokémon, or the Stadium in play, to discard" },
    ],
    play(ctx) {
      const cost = ctx.fromHand(ctx.me, ctx.choices.handUids ?? []);
      if (!cost.length) return;
      toDiscard(ctx.me, ...cost);
      ctx.log(`Dangerous Drill: discarded ${lookupCard(ctx.state.cards, cost[0]!.defId).name} from the hand.`);
      const uid = ctx.choices.discardUids?.[0];
      const stadium = stadiumInPlay(ctx.state);
      if (stadium && stadium.card.uid === uid) return retireStadium(ctx.state);
      for (const p of [ctx.opp.active, ...ctx.opp.bench]) {
        if (!p) continue;
        if ((p.attached ?? []).some((a) => a.tool && a.card.uid === uid)) {
          ctx.log(`Discarded ${lookupCard(ctx.state.cards, (p.attached ?? []).find((a) => a.card.uid === uid)!.card.defId).name} from ${pokemonName(ctx.state, p)}.`, ctx.opp.id);
          return discardTool(ctx.state, ctx.opp, p, uid);
        }
        const energy = p.energy.find((e) => e.uid === uid && !e.provides);
        if (energy) {
          p.energy = p.energy.filter((e) => e !== energy);
          ctx.log(`Discarded ${lookupCard(ctx.state.cards, energy.defId).name} from ${pokemonName(ctx.state, p)}.`, ctx.opp.id);
          return discardTheirEnergy(ctx.state, ctx.opp, [energy]);
        }
      }
    },
  },
  // Electrocharger: 2 coins; an Electropower card from the discard pile shuffled into the deck for each heads.
  'sm9-139': {
    blocked: (s) => (named(s.cards, s.me.discard, 'Electropower').length ? null : 'You have no Electropower cards in your discard pile'),
    play(ctx) {
      const heads = [ctx.flip(), ctx.flip()].filter(Boolean).length;
      const back = named(ctx.state.cards, ctx.me.discard, 'Electropower').slice(0, heads);
      if (!back.length) return ctx.log('Electrocharger did nothing.');
      ctx.me.discard = ctx.me.discard.filter((c) => !back.includes(c));
      ctx.shuffleIntoDeck(ctx.me, back);
      ctx.log(`Electrocharger: shuffled ${back.length} Electropower card${back.length === 1 ? '' : 's'} into the deck.`);
    },
  },
  // Erika's Hospitality (Supporter): with 4 or fewer other cards in the hand, a card drawn for each of the opponent's Pokémon in play.
  'sm9-140': {
    supporter: true,
    blocked: (s) => (otherHandCards(s).length > 4 ? "You can play Erika's Hospitality only with 4 or fewer other cards in your hand" : null),
    play: (ctx) => ctx.draw(ctx.me, targetsOf(ctx.opp).length),
  },
  // Evelyn (Supporter): only against a Stage 1 Active Pokémon; 4 cards drawn.
  'sm9-141': {
    supporter: true,
    blocked: (s) => (oppActiveIs(s, 'stage1') ? null : "You can play Evelyn only if your opponent's Active Pokémon is a Stage 1 Pokémon"),
    play: (ctx) => ctx.draw(ctx.me, 4),
  },
  // Fairy Charm UB: no damage to its Fairy Pokémon from the opponent's Ultra Beast Pokémon-GX and -EX's attacks (attacks.ts).
  'sm9-142': tool('Fairy Charm UB'),
  // Grass Memory, Water Memory: the Silvally-GX it's attached to is a Grass, Water Pokémon (inPlayDef).
  'sm9-143': tool('Grass Memory'),
  'sm9-157': tool('Water Memory'),
  // Ingo & Emmet (Supporter): the top card shown; then the hand discarded and 5 cards drawn, from the top or the bottom of the deck.
  'sm9-144': {
    supporter: true,
    play: (ctx) => ctx.pend({ kind: 'ingoEmmet', source: 'Ingo & Emmet' }),
  },
  // Jasmine (Supporter): a Metal Pokémon from the deck, shown; 5 on the second player's first turn.
  'sm9-145': {
    supporter: true,
    blocked: (s) => (s.deckCount ? null : 'Your deck is empty'),
    play: (ctx) => ctx.pend({ kind: 'pickFromDeck', source: 'Jasmine', filter: 'pokemonType', type: 'metal', count: ctx.turn === 2 ? 5 : 1, reveal: true, optional: true }),
  },
  // Judge Whistle: a card drawn, or a Judge card from the discard pile into the hand.
  'sm9-146': {
    blocked: (s) => (s.deckCount || named(s.cards, s.me.discard, 'Judge').length ? null : 'Your deck is empty and you have no Judge in your discard pile'),
    choices(s, c) {
      const judges = named(s.cards, s.me.discard, 'Judge');
      const options = [...(s.deckCount ? [0] : []), ...(judges.length ? [1] : [])];
      const specs: ReturnType<NonNullable<TrainerEffect['choices']>> = [{ kind: 'pick', field: 'pick', options, labels: options.map((o) => (o === 0 ? 'Draw a card' : 'Put a Judge card from your discard pile into your hand')), prompt: 'Judge Whistle: choose 1' }];
      return c.pick === 1 && new Set(judges.map((j) => j.defId)).size > 1 ? [...specs, { kind: 'cards', field: 'discardUids', min: 1, max: 1, options: judges, prompt: 'Judge Whistle: choose a Judge card' }] : specs;
    },
    play(ctx) {
      if (ctx.choices.pick !== 1) return ctx.draw(ctx.me, 1);
      const judges = named(ctx.state.cards, ctx.me.discard, 'Judge');
      const card = judges.find((c) => ctx.choices.discardUids?.includes(c.uid)) ?? judges[0];
      if (!card) return;
      ctx.me.discard = ctx.me.discard.filter((c) => c !== card);
      ctx.me.hand.push(card);
      ctx.log('Judge Whistle: put Judge from the discard pile into the hand.');
    },
  },
  // Lavender Town (Stadium): once during each player's turn, they may see their opponent's hand.
  'sm9-147': {
    stadium: true,
    useStadium({ state, me }) {
      state.pendingChoice = { player: me.id, source: 'Lavender Town', kind: 'lookOppHand' };
    },
  },
  // Metal Goggles: its Metal Pokémon takes 30 less from the opponent's attacks, after Weakness and Resistance (attacks.ts), and
  // the opponent's attacks and Abilities put no damage counters on it (benchCountersGuarded, withBenchGuard).
  'sm9-148': tool('Metal Goggles'),
  // Morgan (Supporter): Dana, Evelyn and Nita discarded from the hand; then any Energy cards among the top 12 attached to the
  // player's Pokémon as they like, the rest shuffled back.
  'sm9-149': {
    supporter: true,
    blocked: (s) => (MORGAN_CARDS.every((n) => morganHand(s).some((c) => lookupCard(s.cards, c.defId).name === n)) ? null : 'You can play Morgan only if you discard Dana, Evelyn and Nita from your hand'),
    choices: (s) => [{ kind: 'cards', field: 'handUids', min: 3, max: 3, options: morganHand(s), prompt: 'Morgan: choose Dana, Evelyn and Nita to discard from your hand' }],
    play(ctx) {
      const picked = ctx.me.hand.filter((c) => ctx.choices.handUids?.includes(c.uid));
      if (!MORGAN_CARDS.every((n) => picked.some((c) => lookupCard(ctx.state.cards, c.defId).name === n))) return ctx.log('Morgan: Dana, Evelyn and Nita must be discarded.');
      const gone = ctx.fromHand(ctx.me, picked.map((c) => c.uid));
      toDiscard(ctx.me, ...gone);
      ctx.log('Morgan: discarded Dana, Evelyn and Nita from the hand.');
      const looked = ctx.me.deck.slice(0, 12).map((c) => c.uid);
      if (looked.length) ctx.pend({ kind: 'pickFromTop', source: 'Morgan', looked, take: looked.length, basicEnergy: true, anyEnergy: true, anyTarget: true });
    },
  },
  // Nanu (Supporter): a Basic Darkness Pokémon from the discard pile takes the place of one of the player's Pokémon in play, with
  // everything on it; that Pokémon's cards go to the discard pile.
  'sm9-150': {
    supporter: true,
    blocked: (s) => (nanuCards(s).length ? null : 'You have no Basic Darkness Pokémon in your discard pile'),
    choices: (s) => [
      { kind: 'cards', field: 'discardUids', min: 1, max: 1, options: nanuCards(s), prompt: 'Nanu: choose a Basic Darkness Pokémon in your discard pile' },
      { kind: 'pokemon', field: 'target', side: 'own', options: targetsOf(s.me), prompt: 'Nanu: choose one of your Pokémon to switch it with' },
    ],
    play(ctx) {
      const card = nanuCards({ me: ctx.me, cards: ctx.state.cards }).find((c) => ctx.choices.discardUids?.includes(c.uid));
      const p = ctx.choices.target === undefined ? null : pokemonAt(ctx.me, ctx.choices.target);
      if (!card || !p) return;
      const old = [...p.evolvedFrom, p.card];
      const was = pokemonName(ctx.state, p);
      ctx.me.discard = ctx.me.discard.filter((c) => c !== card);
      p.card = card;
      p.evolvedFrom = [];
      delete p.levelUpFrom;
      delete p.breakFrom;
      toDiscard(ctx.me, ...old);
      ctx.log(`Nanu: switched ${was} with ${lookupCard(ctx.state.cards, card.defId).name} from the discard pile.`);
    },
  },
  // Nita (Supporter): only against a Basic Active Pokémon; an Energy card from it on top of the opponent's deck.
  'sm9-151': {
    supporter: true,
    blocked: (s) => (!oppActiveIs(s, 'basic') ? "You can play Nita only if your opponent's Active Pokémon is a Basic Pokémon" : s.opp.active?.energy.some((e) => !e.provides) ? null : "Your opponent's Active Pokémon has no Energy attached"),
    choices: (s) => [{ kind: 'cards', field: 'oppEnergyUids', min: 1, max: 1, options: energyProtected(s.cards, s.opp.active!) ? [] : s.opp.active!.energy.filter((e) => !e.provides), prompt: "Nita: choose an Energy card on your opponent's Active Pokémon to put on top of their deck" }],
    play(ctx) {
      const p = ctx.opp.active;
      const energy = p?.energy.find((e) => ctx.choices.oppEnergyUids?.includes(e.uid) && !e.provides);
      if (!p || !energy) return;
      p.energy = p.energy.filter((e) => e !== energy);
      ctx.opp.deck.unshift(cleanCard(energy));
      ctx.log(`Nita: put ${lookupCard(ctx.state.cards, energy.defId).name} from ${pokemonName(ctx.state, p)} on top of the deck.`, ctx.opp.id);
    },
  },
  // Pokémon Communication: as Base Set's Pokémon Trader.
  'sm9-152': BASE1_TRAINERS['base1-77']!,
  // Return Label: a card from the opponent's discard pile on the bottom of their deck.
  'sm9-153': {
    blocked: (s) => (s.opp.discard.length ? null : "Your opponent's discard pile is empty"),
    choices: (s) => [{ kind: 'cards', field: 'discardUids', min: 1, max: 1, options: s.opp.discard, prompt: "Return Label: choose a card in your opponent's discard pile to put on the bottom of their deck" }],
    play(ctx) {
      const card = ctx.opp.discard.find((c) => ctx.choices.discardUids?.includes(c.uid));
      if (!card) return;
      ctx.opp.discard = ctx.opp.discard.filter((c) => c !== card);
      ctx.opp.deck.push(card);
      ctx.log(`Return Label: put ${lookupCard(ctx.state.cards, card.defId).name} from the discard pile on the bottom of the deck.`, ctx.opp.id);
    },
  },
  // Sabrina's Suggestion (Supporter): the opponent's hand shown; the effect of a Supporter card there may be used (Supernatural's question).
  'sm9-154': {
    supporter: true,
    play(ctx) {
      if (!ctx.opp.hand.length) return ctx.log("Sabrina's Suggestion: your opponent has no cards in their hand.");
      ctx.log(`Your opponent's hand: ${ctx.opp.hand.map((c) => lookupCard(ctx.state.cards, c.defId).name).join(', ')}.`);
      ctx.pend({ kind: 'supernatural', source: "Sabrina's Suggestion", played: true });
    },
  },
  // Viridian Forest (Stadium): once during each player's turn, a card from the hand may be discarded, then a basic Energy card from the deck, shown.
  'sm9-156': {
    stadium: true,
    stadiumBlocked: (me) => (me.hand.length ? null : 'You have no cards in your hand to discard'),
    useStadium({ state, me }) {
      state.pendingChoice = { player: me.id, source: 'Viridian Forest', kind: 'discardFromHand', count: 1, upTo: true, thenBasicEnergy: true };
    },
  },
  // Wondrous Labyrinth ◇ (Stadium): the attacks of every Pokémon but Fairy Pokémon cost 1 Colorless more (attackError).
  'sm9-158': { stadium: true, guarded: true },
};
