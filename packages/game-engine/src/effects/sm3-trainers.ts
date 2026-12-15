// Burning Shadows (sm3) Trainer cards, by card id. Its alternate prints and reprints play through bw-reprints.ts (Super Scoop
// Up as Black & White's, Weakness Policy as Primal Clash's, Choice Band, Multi Switch and Rescue Stretcher as Guardians
// Rising's). Escape Rope plays as Plasma Freeze's (its wording differs only in "their").
// By name in the engine: Bodybuilding Dumbbells (refreshHideout's HP), Po Town (EVOLVE), Wishful Baton (attacks.ts, as
// Golden Wing's question: `energyGrounding` with `baton`), Mount Lanakila (its `retreatModifier`).
// From the text, agreed with the user (2026-12-15): Acerola can't take the player's only Pokémon in play (as Scoop Up Cyclone);
// Guzma needs a Benched Pokémon on the opponent's side, and the player's own switch follows only if they have one (and their
// Active Pokémon isn't held); Kiawe's Fire Energy cards are basic or Special and all go to the one Pokémon picked, then the
// turn ends (even with none found); Lana heals each of the player's Pokémon with Energy providing Water attached, and can't be
// played with none damaged; Plumeria can be played with only the 2 cards to discard, its Energy (an Energy card) picked from
// any of the opponent's Pokémon the Trainer can reach; Rotom Dex shows the 4 cards, then the player shuffles them in or puts
// them back in any order; Tormenting Spray picks the card at random from the game's random state; Wicke's player counts their
// hand without Wicke; Wishful Baton moves up to 3 basic Energy cards, all to one Benched Pokémon, the player's pick, before
// the Knock Out discards them.
import { isBasicInPlay, lookupCard } from '../cards.js';
import { activeLock, counts, discardTheirEnergy, energyPool, type InPlayPokemon } from '../engine.js';
import { nextRandom } from '../rng.js';
import { energyKept, pokemonAt, trainerProof, scoopUpBlocked } from '../powers.js';
import { cardsOf, energyProtected, omegaBarrier, pokemonName, toDiscard } from '../status.js';
import { otherHandCards, swapActive, targetsOf, type TrainerEffect, type TrainerSituation } from '../trainers.js';
import { BW8_TRAINERS } from './bw8-trainers.js';
import { trainerEffect } from './index.js';
import { tool } from './neo1-trainers.js';

const at = (side: { active: InPlayPokemon | null; bench: (InPlayPokemon | null)[] }, t: Parameters<typeof pokemonAt>[1]) => pokemonAt(side, t)!;

/** Plumeria: the opponent's Pokémon with an Energy card the Trainer can discard. */
const removable = (s: TrainerSituation, p: InPlayPokemon) => !energyProtected(s.cards, p) && p.energy.some((e) => !e.provides && !energyKept(s.opp, [s.opp, s.me], s.cards, p, e));


/** Lana: the player's damaged Pokémon with Energy providing Water attached. */
const lanaTargets = (s: { me: TrainerSituation['me']; cards: TrainerSituation['cards'] }) =>
  targetsOf(s.me).filter((t) => at(s.me, t).damage > 0 && energyPool(at(s.me, t), s.cards).some((e) => counts(e, 'water')));


export const SM3_TRAINERS: Record<string, TrainerEffect> = {
  // Acerola (Supporter): one of the player's Pokémon with damage counters and every card attached into the hand.
  'sm3-112': {
    supporter: true,
    blocked: (s) => (targetsOf(s.me).length < 2 ? "You can't take back your only Pokémon in play" : targetsOf(s.me).some((t) => at(s.me, t).damage > 0) ? null : 'None of your Pokémon have damage counters'),
    choices: (s) => [{ kind: 'pokemon', field: 'target', side: 'own', options: targetsOf(s.me).filter((t) => at(s.me, t).damage > 0 && (t !== 'active' || !activeLock(s.me, [s.me, s.opp], s.cards))), prompt: 'Choose a Pokémon with damage counters to put into your hand' }],
    play(ctx) {
      const t = ctx.choices.target!;
      const p = at(ctx.me, t);
      const blocked = scoopUpBlocked(ctx.state, ctx.me, p);
      if (blocked) return ctx.log(blocked);
      ctx.me.hand.push(...cardsOf(p));
      if (t === 'active') ctx.me.active = null;
      else ctx.me.bench[t] = null;
      ctx.log(`${pokemonName(ctx.state, p)} and all cards attached to it went into the hand.`);
    },
  },
  // Bodybuilding Dumbbells (Tool): 40 more HP for a Stage 1 Pokémon (refreshHideout).
  'sm3-113': tool('Bodybuilding Dumbbells'),
  // Escape Rope: as Plasma Freeze's.
  'sm3-114': BW8_TRAINERS['bw8-120']!,
  // Guzma (Supporter): one of the opponent's Benched Pokémon switched in; if so, the player's Active Pokémon switched with a Benched one.
  'sm3-115': {
    supporter: true,
    blocked: (s) =>
      omegaBarrier(s.cards, s.opp.active)
        ? "Ω Barrier: Guzma can't switch your opponent's Active Pokémon"
        : (trainerProof(s.opp, [s.me, s.opp], s.cards) ?? (s.opp.bench.some(Boolean) ? activeLock(s.opp, [s.me, s.opp], s.cards) : 'Your opponent has no Benched Pokémon')),
    choices: (s) => {
      const own = s.me.bench.some(Boolean) && !activeLock(s.me, [s.me, s.opp], s.cards) ? targetsOf(s.me).filter((t) => t !== 'active') : [];
      return [
        { kind: 'pokemon', field: 'oppTarget', side: 'opp', options: targetsOf(s.opp).filter((t) => t !== 'active'), prompt: "Choose one of your opponent's Benched Pokémon to switch in" },
        ...(own.length ? [{ kind: 'pokemon' as const, field: 'target' as const, side: 'own' as const, options: own, prompt: 'Choose one of your Benched Pokémon to switch with your Active Pokémon' }] : []),
      ];
    },
    play(ctx) {
      if (!swapActive(ctx.state, ctx.opp, ctx.choices.oppTarget as number)) return;
      if (typeof ctx.choices.target === 'number' && ctx.me.bench[ctx.choices.target]) swapActive(ctx.state, ctx.me, ctx.choices.target);
    },
  },
  // Kiawe (Supporter): up to 4 Fire Energy cards from the deck onto 1 of the player's Pokémon; then the turn ends.
  'sm3-116': {
    supporter: true,
    choices: (s) => [{ kind: 'pokemon', field: 'target', side: 'own', options: targetsOf(s.me), prompt: 'Kiawe: choose one of your Pokémon to attach Fire Energy cards to' }],
    play(ctx) {
      if (ctx.me.deck.length) ctx.pend({ kind: 'pickFromDeck', source: 'Kiawe', filter: 'typedEnergy', type: 'fire', count: 4, optional: true, attachTo: ctx.choices.target! });
      ctx.endTurn();
    },
  },
  // Lana (Supporter): 50 damage healed from each of the player's Pokémon with Water Energy attached.
  'sm3-117': {
    supporter: true,
    blocked: (s) => (lanaTargets(s).length ? null : 'None of your Pokémon with Water Energy attached have damage counters'),
    play(ctx) {
      for (const t of lanaTargets({ me: ctx.me, cards: ctx.state.cards })) {
        const p = at(ctx.me, t);
        const healed = Math.min(50, p.damage);
        p.damage -= healed;
        ctx.log(`Healed ${healed} damage from ${pokemonName(ctx.state, p)}.`);
      }
    },
  },
  // Mount Lanakila (Stadium): each Basic Pokémon in play retreats for 1 more.
  'sm3-118': { stadium: true, retreatModifier: (p) => (isBasicInPlay(p) ? 1 : 0) },
  // Olivia (Supporter): up to 2 Pokémon-GX from the deck into the hand, shown.
  'sm3-119': {
    supporter: true,
    blocked: (s) => (s.deckCount ? null : 'Your deck is empty'),
    play: (ctx) => ctx.pend({ kind: 'pickFromDeck', source: 'Olivia', filter: 'pokemonGX', count: 2, reveal: true, optional: true }),
  },
  // Plumeria (Supporter): 2 cards discarded from the hand; then an Energy card off one of the opponent's Pokémon.
  'sm3-120': {
    supporter: true,
    blocked: (s) => (otherHandCards(s).length < 2 ? 'You must discard 2 other cards from your hand to play Plumeria' : null),
    choices(s, c) {
      const specs: ReturnType<NonNullable<TrainerEffect['choices']>> = [{ kind: 'cards', field: 'handUids', min: 2, max: 2, options: otherHandCards(s), prompt: 'Choose 2 cards to discard from your hand' }];
      const options = targetsOf(s.opp).filter((t) => removable(s, at(s.opp, t)) && !trainerProof(s.opp, [s.me, s.opp], s.cards, at(s.opp, t)) && !omegaBarrier(s.cards, at(s.opp, t)));
      if (!options.length || !c.handUids) return specs;
      specs.push({ kind: 'pokemon', field: 'oppTarget', side: 'opp', options, prompt: "Choose one of your opponent's Pokémon to discard an Energy from" });
      if (c.oppTarget === undefined) return specs;
      const p = at(s.opp, c.oppTarget);
      return [...specs, { kind: 'cards', field: 'oppEnergyUids', min: 1, max: 1, options: p.energy.filter((e) => !e.provides && !energyKept(s.opp, [s.opp, s.me], s.cards, p, e)), prompt: 'Choose an Energy card to discard' }];
    },
    play(ctx) {
      const gone = ctx.fromHand(ctx.me, ctx.choices.handUids!);
      toDiscard(ctx.me, ...gone);
      ctx.log(`Discarded ${gone.map((c) => lookupCard(ctx.state.cards, c.defId).name).join(', ')}.`);
      if (ctx.choices.oppTarget === undefined) return;
      const p = at(ctx.opp, ctx.choices.oppTarget);
      const energy = p.energy.filter((e) => ctx.choices.oppEnergyUids?.includes(e.uid));
      if (!energy.length) return;
      p.energy = p.energy.filter((e) => !energy.includes(e));
      discardTheirEnergy(ctx.state, ctx.opp, energy);
      ctx.log(`Discarded ${energy.map((e) => lookupCard(ctx.state.cards, e.defId).name).join(', ')} from ${pokemonName(ctx.state, p)}.`, ctx.opp.id);
    },
  },
  // Po Town (Stadium): 3 damage counters on any Pokémon evolved from the hand (engine.ts' EVOLVE).
  'sm3-121': { stadium: true },
  // Rotom Dex—Poké Finder Mode: the top 4 cards looked at, then shuffled into the deck or put back in any order.
  'sm3-122': {
    blocked: (s) => (s.deckCount ? null : 'Your deck is empty'),
    play: (ctx) => ctx.pend({ kind: 'lookOppDeck', source: 'Rotom Dex', count: Math.min(4, ctx.me.deck.length), own: true, mayShuffle: 'look', thenArrange: true }),
  },
  // Sophocles (Supporter): 2 cards discarded from the hand, then 4 drawn.
  'sm3-123': {
    supporter: true,
    blocked: (s) => (otherHandCards(s).length < 2 ? 'You must discard 2 other cards from your hand to play Sophocles' : null),
    choices: (s) => [{ kind: 'cards', field: 'handUids', min: 2, max: 2, options: otherHandCards(s), prompt: 'Choose 2 cards to discard from your hand' }],
    play(ctx) {
      const gone = ctx.fromHand(ctx.me, ctx.choices.handUids!);
      toDiscard(ctx.me, ...gone);
      ctx.log(`Discarded ${gone.map((c) => lookupCard(ctx.state.cards, c.defId).name).join(', ')}.`);
      ctx.draw(ctx.me, 4);
    },
  },
  // Tormenting Spray: a random card from the opponent's hand shown; a Supporter card is discarded.
  'sm3-125': {
    play(ctx) {
      if (!ctx.opp.hand.length) return ctx.log("Tormenting Spray: your opponent's hand is empty.");
      const [r, next] = nextRandom(ctx.state.rngState);
      ctx.state.rngState = next;
      const card = ctx.opp.hand[Math.floor(r * ctx.opp.hand.length)];
      if (!card) return;
      const name = lookupCard(ctx.state.cards, card.defId).name;
      if (!trainerEffect(card.defId)?.supporter) return ctx.log(`Tormenting Spray: your opponent revealed ${name}.`);
      ctx.opp.hand = ctx.opp.hand.filter((c) => c !== card);
      toDiscard(ctx.opp, card);
      ctx.log(`Tormenting Spray: your opponent revealed ${name}, a Supporter card, and discarded it.`);
    },
  },
  // Wicke (Supporter): each player shuffles their hand into their deck and draws as many cards.
  'sm3-127': {
    supporter: true,
    play(ctx) {
      const own = ctx.me.hand.filter((c) => c.uid !== ctx.card.uid);
      ctx.me.hand = ctx.me.hand.filter((c) => c.uid === ctx.card.uid);
      const theirs = ctx.opp.hand;
      ctx.opp.hand = [];
      ctx.shuffleIntoDeck(ctx.me, own);
      ctx.shuffleIntoDeck(ctx.opp, theirs);
      ctx.draw(ctx.me, own.length);
      ctx.draw(ctx.opp, theirs.length);
    },
  },
  // Wishful Baton (Tool): Knocked Out as the Active Pokémon by the opponent's attack's damage, up to 3 of its basic Energy cards
  // to 1 of the player's Benched Pokémon (attacks.ts).
  'sm3-128': tool('Wishful Baton'),
};
