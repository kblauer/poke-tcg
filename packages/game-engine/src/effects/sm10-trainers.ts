// Unbroken Bonds (sm10) Trainer cards and Special Energy, by card id: the ones that aren't word-for-word reprints (bw-reprints.ts:
// the full arts and secret rares play as sm10's own). Giovanni's Exile, Green's Exploration, Janine, Koga's Trap, Lt. Surge's
// Strategy, Molayne, Red's Challenge, Samson Oak, Ultra Forest Kartenvoy and Welder are Supporters; Beast Bringer, Fairy Charm
// Ability, Fairy Charm Lightning, Metal Core Barrier and Stealthy Hood are Pokémon Tools; Dust Island, Martial Arts Dojo and Power
// Plant are Stadiums.
// From older cards: Pokégear 3.0 plays as HeartGold & SoulSilver's (a Supporter card, if the player likes), Chip-Chip Ice Axe as
// Hiker's question on the opponent's top 3 cards, Stealthy Hood as θ Stop (status.ts' thetaStop), Power Plant as Silent Lab for
// Pokémon-GX and Pokémon-EX (refreshHideout's `silentLab`, `noGXAbilities`: not Aquapolis's Power Plant, a card of the same name).
// New rules: Beast Bringer (takePrizes), Fairy Charm Ability and Metal Core Barrier (attacks.ts; Metal Core
// Barrier discarded at the end of the opponent's turn, as Bursting Balloon), Martial Arts Dojo (attacks.ts), Dust Island
// (playTrainer), Lt. Surge's Strategy (`surgeTurn`, trainerLockError), Ultra Forest Kartenvoy (`kartenvoyTurn`, attacks.ts as Zap
// Zone), Triple Acceleration Energy (cardEnergy, refreshHideout's `onlyEvolved`, betweenTurns' `endOfTurn`).
// Koga's Trap, with no question, keeps to the Supporter protections withoutProof gives the questions: Ω Barrier and Unnerve, and
// Mysterious Buzz on a Fairy Active Pokémon.
// From the text, agreed with the user (2026-12-15): Devolution Spray Z shuffles the top Evolution cards of one Evolved Pokémon, as many as
// the player picks, into the deck (a LV.X with the card under it); Dusk Stone evolves a Misdreavus, Murkrow, Lampent or Doublade
// with a card of those names (their -GX too), the player's pick, on any turn and any Pokémon; Dust Island poisons the new Active
// Pokémon of a player whose Poisoned Active Pokémon the card switched to the Bench (either player's, Guzma's too), not switches a
// later question makes; Electromagnetic Radar's and Red's Challenge's 2 cards are discarded first, the search may find nothing;
// Energy Spinner's 3 are for turn 2 (the second player's first turn); Fire Crystal takes Fire Energy cards, basic or Special (3,
// all there are with fewer); Giovanni's Exile discards 1 or 2 Benched Pokémon with no damage counters, picked before it's
// played, and Underground Work discards the opponent's top card for each Diglett discarded with it working; Green's Exploration
// counts Pokémon whose Abilities work (a Pokémon that "has no Abilities", Power Plant's, doesn't stop it); Koga's Trap reaches the
// opponent's Active Pokémon as Trainers do (Unnerve, Legendary Body); Molayne discards 2 Metal Energy cards (basic or Special) and
// can be played with no Trainer card in the discard pile; Samson Oak's 2 more cards need both Active Pokémon to share a type;
// Surprise Box's card is the player's pick; Welder can't be played without a Fire Energy card (basic or Special) in the hand, and
// attaches 1 or 2 to one Pokémon, picked before it's played; Martial Arts Dojo counts basic Fighting Energy cards attached;
// Triple Acceleration Energy is discarded at the end of whichever turn it's attached in, and provides nothing on any Pokémon but
// an Evolution Pokémon (from which it's discarded at once).
import { hasType, lookupCard, typesOf, type CardLibrary } from '../cards.js';
import { afflictBetweenTurns, type CardInstance, type InPlayPokemon } from '../engine.js';
import { garbotoxinStops, pokemonAt, pokemonPower, powerActive, trainerProof } from '../powers.js';
import { cardsOf, clearOnLeavingActive, devolvable, inPlayDef, isEvolved, omegaBarrier, pokemonName, removeTopEvolution, toDiscard } from '../status.js';
import { targetsOf, type EnergyEffect, type TrainerEffect, type TrainerSituation } from '../trainers.js';
import { energyCardOf } from './common.js';
import { HGSS1_TRAINERS } from './hgss1-trainers.js';
import { tool } from './neo1-trainers.js';
import { fairyCharm } from './sm8-trainers.js';

/** The player's Pokémon at a target. */
const own = (s: Pick<TrainerSituation, 'me'>, t: Parameters<typeof pokemonAt>[1]) => pokemonAt(s.me, t)!;

/** The other cards in the hand (Electromagnetic Radar, Red's Challenge). */
const otherHand = (s: Pick<TrainerSituation, 'me' | 'card'>) => s.me.hand.filter((c) => c.uid !== s.card.uid);

/** Energy cards of `type` (basic or Special) among the other cards in the hand. */
const typedInHand = (s: Pick<TrainerSituation, 'me' | 'card' | 'cards'>, type: 'fire' | 'metal') => otherHand(s).filter((c) => lookupCard(s.cards, c.defId).kind === 'energy' && energyCardOf(s.cards, c, type));

/** "You can play this card only if you discard 2 other cards from your hand", then `then`. */
const discardTwo = (name: string, then: TrainerEffect['play']): TrainerEffect => ({
  blocked: (s) => (otherHand(s).length < 2 ? `You must discard 2 other cards from your hand to play ${name}` : null),
  choices: (s) => [{ kind: 'cards', field: 'handUids', min: 2, max: 2, options: otherHand(s), prompt: `${name}: choose 2 cards to discard from your hand` }],
  play(ctx) {
    const gone = ctx.fromHand(ctx.me, ctx.choices.handUids ?? []);
    toDiscard(ctx.me, ...gone);
    ctx.log(`Discarded ${gone.map((c) => lookupCard(ctx.state.cards, c.defId).name).join(', ')}.`);
    then?.(ctx);
  },
});

/** Giovanni's Exile: the player's Benched Pokémon with no damage counters. */
const exileTargets = (s: TrainerSituation) => targetsOf(s.me).filter((t) => t !== 'active' && !own(s, t).damage);

/** Devolution Spray Z: the player's Evolved Pokémon. */
const sprayTargets = (s: TrainerSituation) => targetsOf(s.me).filter((t) => devolvable(s.cards, own(s, t)));

/** Dusk Stone: what each of its Pokémon evolves from, and the cards (their -GX too). */
const DUSK_FROM = ['Misdreavus', 'Murkrow', 'Lampent', 'Doublade'];
const DUSK_INTO = ['Mismagius', 'Mismagius-GX', 'Honchkrow', 'Honchkrow-GX', 'Chandelure', 'Chandelure-GX', 'Aegislash', 'Aegislash-GX'];

/** A Pokémon with a working Ability in play (Green's Exploration). */
const abilityWorks = (s: TrainerSituation, p: InPlayPokemon) => !!inPlayDef(s.cards, p).power && !!pokemonPower(p)?.ability && !garbotoxinStops(p, [s.me, s.opp], s.cards);

export const SM10_TRAINERS: Record<string, TrainerEffect> = {
  // Beast Bringer: 1 more Prize card for the opponent's Active Pokémon-GX or -EX its Ultra Beast's attack Knocks Out, with exactly 6 left (takePrizes).
  'sm10-164': tool('Beast Bringer'),
  // Chip-Chip Ice Axe: of the top 3 cards of the opponent's deck, 1 goes on top once the others are shuffled back (as Hiker's).
  'sm10-165': {
    play(ctx) {
      if (!ctx.opp.deck.length) return ctx.log("Your opponent's deck is empty.");
      ctx.pend({ kind: 'hiker', source: 'Chip-Chip Ice Axe', looked: ctx.opp.deck.slice(0, 3).map((c) => c.uid), own: false });
    },
  },
  // Devolution Spray Z: any number of Evolution cards on one of the player's Evolved Pokémon shuffled into the deck; it can't evolve this turn.
  'sm10-166': {
    blocked: (s) => (sprayTargets(s).length ? null : 'You have no Evolved Pokémon'),
    choices(s, c) {
      const specs: ReturnType<NonNullable<TrainerEffect['choices']>> = [{ kind: 'pokemon', field: 'target', side: 'own', options: sprayTargets(s), prompt: 'Devolution Spray Z: choose one of your Evolved Pokémon to devolve' }];
      if (c.target === undefined || !pokemonAt(s.me, c.target)) return specs;
      const stages = stagesOn(s.cards, own(s, c.target));
      return [...specs, { kind: 'pick', field: 'pick', options: Array.from({ length: stages }, (_, i) => i + 1), labels: Array.from({ length: stages }, (_, i) => `${i + 1} Evolution card${i ? 's' : ''}`), prompt: 'Devolution Spray Z: shuffle how many Evolution cards into your deck?' }];
    },
    play(ctx) {
      const p = ctx.choices.target === undefined ? null : pokemonAt(ctx.me, ctx.choices.target);
      if (!p) return;
      const gone: CardInstance[] = [];
      for (let n = ctx.choices.pick ?? 1; n > 0 && devolvable(ctx.state.cards, p); n--) gone.push(removeTopEvolution(ctx.state, ctx.me, p));
      clearOnLeavingActive(p);
      (p.effects ??= {}).noEvolve = ctx.state.turn;
      ctx.shuffleIntoDeck(ctx.me, gone);
      ctx.log(`Shuffled ${gone.map((c) => lookupCard(ctx.state.cards, c.defId).name).join(', ')} into the deck: it's ${pokemonName(ctx.state, p)} again.`);
    },
  },
  // Dusk Stone: a Mismagius, Honchkrow, Chandelure or Aegislash (their -GX too) from the deck onto the Pokémon it evolves from, any turn.
  'sm10-167': {
    blocked: (s) => (!s.deckCount ? 'Your deck is empty' : targetsOf(s.me).some((t) => DUSK_FROM.includes(inPlayDef(s.cards, own(s, t)).name)) ? null : 'You have no Misdreavus, Murkrow, Lampent or Doublade in play'),
    play: (ctx) => ctx.pend({ kind: 'evolveMany', source: 'Dusk Stone', names: DUSK_FROM, done: [], once: true, into: DUSK_INTO }),
  },
  // Dust Island (Stadium): a Poisoned Active Pokémon switched by a Trainer card's effect, the new Active Pokémon is Poisoned (playTrainer).
  'sm10-168': { stadium: true },
  // Electromagnetic Radar: 2 other cards discarded; up to 2 Lightning Pokémon-GX and -EX from the deck, shown.
  'sm10-169': discardTwo('Electromagnetic Radar', (ctx) => void (ctx.me.deck.length && ctx.pend({ kind: 'pickFromDeck', source: 'Electromagnetic Radar', filter: 'gxOrEX', types: ['lightning'], count: 2, reveal: true, optional: true }))),
  // Energy Spinner: a basic Energy card from the deck, shown; up to 3 on the second player's first turn.
  'sm10-170': {
    blocked: (s) => (s.deckCount ? null : 'Your deck is empty'),
    play: (ctx) => ctx.pend({ kind: 'pickFromDeck', source: 'Energy Spinner', filter: 'basicEnergy', count: ctx.turn === 2 ? 3 : 1, reveal: true, optional: true }),
  },
  // Fairy Charm Ability (attacks.ts: from Pokémon-GX and -EX that have Abilities), Fairy Charm Lightning (Lost Thunder's charmGuards): Fairy
  // Charms as Lost Thunder's (fairyCharm: Charmed Charm asked as one is attached).
  'sm10-171': fairyCharm('Fairy Charm Ability'),
  'sm10-172': fairyCharm('Fairy Charm Lightning'),
  // Fire Crystal: 3 Fire Energy cards from the discard pile into the hand.
  'sm10-173': {
    blocked: (s) => (s.me.discard.some((c) => lookupCard(s.cards, c.defId).kind === 'energy' && energyCardOf(s.cards, c, 'fire')) ? null : 'You have no Fire Energy cards in your discard pile'),
    play: (ctx) => ctx.pend({ kind: 'discardToHand', source: 'Fire Crystal', count: 3, filter: 'energy', energyType: 'fire', exact: true }),
  },
  // Giovanni's Exile (Supporter): up to 2 of the player's Benched Pokémon with no damage counters discarded with their cards.
  'sm10-174': {
    supporter: true,
    blocked: (s) => (exileTargets(s).length ? null : 'You have no Benched Pokémon without damage counters'),
    choices(s, c) {
      const options = exileTargets(s);
      const specs: ReturnType<NonNullable<TrainerEffect['choices']>> = [{ kind: 'pick', field: 'pick', options: options.length > 1 ? [1, 2] : [1], labels: options.length > 1 ? ['1 Pokémon', '2 Pokémon'] : ['1 Pokémon'], prompt: "Giovanni's Exile: discard how many of your Benched Pokémon?" }];
      if (c.pick === undefined) return specs;
      specs.push({ kind: 'pokemon', field: 'target', side: 'own', options, prompt: "Giovanni's Exile: choose a Benched Pokémon to discard" });
      if (c.pick === 2 && c.target !== undefined) specs.push({ kind: 'pokemon', field: 'target2', side: 'own', options: options.filter((t) => t !== c.target), prompt: "Giovanni's Exile: choose another Benched Pokémon to discard" });
      return specs;
    },
    play(ctx) {
      for (const t of [ctx.choices.target, ctx.choices.pick === 2 ? ctx.choices.target2 : undefined]) {
        if (typeof t !== 'number') continue;
        const p = ctx.me.bench[t];
        if (!p || p.damage) continue;
        // Underground Work: a Diglett discarded with it working discards the top card of the opponent's deck.
        const dig = !!pokemonPower(p)?.undergroundWork && !garbotoxinStops(p, [ctx.me, ctx.opp], ctx.state.cards);
        ctx.me.bench[t] = null;
        toDiscard(ctx.me, ...cardsOf(p));
        ctx.log(`Giovanni's Exile: discarded ${pokemonName(ctx.state, p)} and all cards attached to it.`);
        if (dig && ctx.opp.deck.length) {
          const [top] = ctx.opp.deck.splice(0, 1);
          toDiscard(ctx.opp, top!);
          ctx.log(`Underground Work: discarded ${lookupCard(ctx.state.cards, top!.defId).name} from the top of the deck.`, ctx.opp.id);
        }
      }
    },
  },
  // Green's Exploration (Supporter): with no Pokémon with Abilities in play, up to 2 Trainer cards from the deck, shown.
  'sm10-175': {
    supporter: true,
    blocked: (s) => (targetsOf(s.me).some((t) => abilityWorks(s, own(s, t))) ? "You can play Green's Exploration only if you have no Pokémon with Abilities in play" : s.deckCount ? null : 'Your deck is empty'),
    play: (ctx) => ctx.pend({ kind: 'pickFromDeck', source: "Green's Exploration", filter: 'trainer', count: 2, reveal: true, optional: true }),
  },
  // Janine (Supporter): of the top 4 cards, 2 into the hand; the others shuffled back.
  'sm10-176': {
    supporter: true,
    blocked: (s) => (s.deckCount ? null : 'Your deck is empty'),
    play: (ctx) => ctx.pend({ kind: 'pickFromTop', source: 'Janine', looked: ctx.me.deck.slice(0, 4).map((c) => c.uid), take: 2, shuffleRest: true }),
  },
  // Koga's Trap (Supporter): the opponent's Active Pokémon Confused and Poisoned.
  'sm10-177': {
    supporter: true,
    blocked: (s) => (s.opp.active ? null : 'Your opponent has no Active Pokémon'),
    play(ctx) {
      const target = ctx.opp.active!;
      const buzzed = hasType(inPlayDef(ctx.state.cards, target), 'fairy') && ctx.opp.bench.some((p) => !!p && !!pokemonPower(p)?.mysteriousBuzz && powerActive(p, ctx.state.cards, [ctx.me, ctx.opp]));
      const proof = omegaBarrier(ctx.state.cards, target) ? `${pokemonName(ctx.state, target)} isn't affected by your opponent's Supporter cards.` : buzzed ? `Mysterious Buzz: Koga's Trap does nothing to ${pokemonName(ctx.state, target)}.` : trainerProof(ctx.opp, [ctx.me, ctx.opp], ctx.state.cards);
      if (proof) return ctx.log(proof, ctx.opp.id);
      afflictBetweenTurns(ctx.state, ctx.opp.id, target, 'confused');
      afflictBetweenTurns(ctx.state, ctx.opp.id, target, 'poisoned');
    },
  },
  // Lt. Surge's Strategy (Supporter): with more Prize cards left than the opponent, 3 Supporter cards this turn (trainerLockError).
  'sm10-178': {
    supporter: true,
    blocked: (s) => (s.prizes && s.prizes.me > s.prizes.opp ? null : "You can play Lt. Surge's Strategy only if you have more Prize cards remaining than your opponent"),
    play(ctx) {
      ctx.me.surgeTurn = ctx.state.turn;
      ctx.log('You can play 3 Supporter cards this turn.');
    },
  },
  // Martial Arts Dojo (Stadium): attacks by Pokémon with basic Fighting Energy attached do more (attacks.ts).
  'sm10-179': { stadium: true },
  // Metal Core Barrier: 70 less damage to its Metal Pokémon from the opponent's attacks; discarded at the end of the opponent's turn.
  'sm10-180': tool('Metal Core Barrier'),
  // Molayne (Supporter): 2 Metal Energy cards discarded from the hand; a Trainer card from the discard pile shuffled into the deck.
  'sm10-181': {
    supporter: true,
    blocked: (s) => (typedInHand(s, 'metal').length < 2 ? 'You must discard 2 Metal Energy cards from your hand to play Molayne' : null),
    choices(s) {
      const metal = typedInHand(s, 'metal');
      const trainers = s.me.discard.filter((c) => lookupCard(s.cards, c.defId).kind === 'trainer');
      return [
        { kind: 'cards', field: 'handUids', min: 2, max: 2, options: metal, prompt: 'Molayne: choose 2 Metal Energy cards to discard from your hand' },
        ...(trainers.length ? [{ kind: 'cards' as const, field: 'discardUids' as const, min: 1, max: 1, options: trainers, prompt: 'Molayne: choose a Trainer card from your discard pile to shuffle into your deck' }] : []),
      ];
    },
    play(ctx) {
      const back = ctx.me.discard.filter((c) => ctx.choices.discardUids?.includes(c.uid) && lookupCard(ctx.state.cards, c.defId).kind === 'trainer');
      const gone = ctx.fromHand(ctx.me, ctx.choices.handUids ?? []);
      toDiscard(ctx.me, ...gone);
      ctx.log(`Discarded ${gone.map((c) => lookupCard(ctx.state.cards, c.defId).name).join(', ')}.`);
      if (!back.length) return;
      ctx.me.discard = ctx.me.discard.filter((c) => !back.includes(c));
      ctx.shuffleIntoDeck(ctx.me, back);
      ctx.log(`Shuffled ${lookupCard(ctx.state.cards, back[0]!.defId).name} from the discard pile into the deck.`);
    },
  },
  // Pokégear 3.0: as HeartGold & SoulSilver's.
  'sm10-182': HGSS1_TRAINERS['hgss1-96']!,
  // Power Plant (Stadium): Pokémon-GX and Pokémon-EX in play have no Abilities (refreshHideout).
  'sm10-183': { stadium: true, noGXAbilities: true },
  // Red's Challenge (Supporter): 2 other cards discarded; any card from the deck.
  'sm10-184': { ...discardTwo("Red's Challenge", (ctx) => void (ctx.me.deck.length && ctx.pend({ kind: 'pickFromDeck', source: "Red's Challenge", filter: 'any' }))), supporter: true },
  // Samson Oak (Supporter): 2 cards drawn; 2 more if both Active Pokémon are the same type.
  'sm10-185': {
    supporter: true,
    play(ctx) {
      const mine = ctx.me.active ? typesOf(inPlayDef(ctx.state.cards, ctx.me.active)) : [];
      const theirs = ctx.opp.active ? typesOf(inPlayDef(ctx.state.cards, ctx.opp.active)) : [];
      ctx.draw(ctx.me, mine.some((t) => theirs.includes(t)) ? 4 : 2);
    },
  },
  // Stealthy Hood: no effect of the opponent's Abilities on its Pokémon (status.ts' thetaStop).
  'sm10-186': tool('Stealthy Hood'),
  // Surprise Box: a card from the opponent's discard pile into their hand.
  'sm10-187': {
    blocked: (s) => (s.opp.discard.length ? null : "Your opponent's discard pile is empty"),
    choices: (s) => [{ kind: 'cards', field: 'discardUids', min: 1, max: 1, options: s.opp.discard, prompt: "Surprise Box: choose a card from your opponent's discard pile to put into their hand" }],
    play(ctx) {
      const card = ctx.opp.discard.find((c) => ctx.choices.discardUids?.includes(c.uid));
      if (!card) return;
      ctx.opp.discard = ctx.opp.discard.filter((c) => c !== card);
      ctx.opp.hand.push(card);
      ctx.log(`Surprise Box: put ${lookupCard(ctx.state.cards, card.defId).name} into the hand.`, ctx.opp.id);
    },
  },
  // Ultra Forest Kartenvoy (Supporter): this turn, nothing on the opponent's Active Pokémon changes the player's Ultra Beasts' attack damage (attacks.ts).
  'sm10-188': {
    supporter: true,
    play(ctx) {
      ctx.me.kartenvoyTurn = ctx.state.turn;
      ctx.log("This turn, your Ultra Beasts' attack damage isn't affected by any effects on your opponent's Active Pokémon.");
    },
  },
  // Welder (Supporter): up to 2 Fire Energy cards from the hand to one of the player's Pokémon; if any were, 3 cards drawn.
  'sm10-189': {
    supporter: true,
    blocked: (s) => (typedInHand(s, 'fire').length ? null : 'You have no Fire Energy cards in your hand'),
    choices: (s) => [
      { kind: 'pokemon', field: 'target', side: 'own', options: targetsOf(s.me), prompt: 'Welder: choose one of your Pokémon to attach Fire Energy cards to' },
      { kind: 'cards', field: 'handUids', min: 1, max: 2, options: typedInHand(s, 'fire'), prompt: 'Welder: choose up to 2 Fire Energy cards to attach' },
    ],
    play(ctx) {
      const p = ctx.choices.target === undefined ? null : pokemonAt(ctx.me, ctx.choices.target);
      if (!p) return;
      const fire = ctx.fromHand(ctx.me, ctx.choices.handUids ?? []);
      if (!fire.length) return;
      p.energy.push(...fire);
      ctx.log(`Attached ${fire.map((c) => lookupCard(ctx.state.cards, c.defId).name).join(' and ')} to ${pokemonName(ctx.state, p)}.`);
      ctx.draw(ctx.me, 3);
    },
  },
};

export const SM10_ENERGY: Record<string, EnergyEffect> = {
  // Triple Acceleration Energy: only on an Evolution Pokémon (3 Colorless there: cardEnergy); discarded at the end of the turn.
  'sm10-190': {
    onlyEvolved: true,
    endOfTurn: true,
    attachError: (_def, inPlay, cards) => (isEvolved(cards, inPlay) ? null : 'Triple Acceleration Energy can only be attached to an Evolution Pokémon'),
  },
};

/** How many Evolution cards are on an Evolved Pokémon (Devolution Spray Z), a LV.X not counted apart. */
function stagesOn(cards: CardLibrary, p: InPlayPokemon): number {
  return p.evolvedFrom.filter((c) => {
    const d = lookupCard(cards, c.defId);
    return d.kind === 'pokemon' && d.stage !== 'basic' && d.stage !== 'levelUp';
  }).length + (lookupCard(cards, p.card.defId).kind === 'pokemon' && (lookupCard(cards, p.card.defId) as { stage?: string }).stage === 'levelUp' ? 0 : 1);
}
