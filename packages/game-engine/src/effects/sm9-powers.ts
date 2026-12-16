// Team Up (sm9) Abilities, by card id. Every Ability is a kind of its own (agreed: ABILITY). Abilities on cards that reprint an
// SM Black Star Promo word for word are keyed on the promo, their first print (Charizard SM158, Nidoqueen SM160, Jirachi SM161).
// From older cards: Grass Cushion plays as Shining Body with Grass (`damageReductionWith`), Unnerve as Forbidden Light Pyroar's,
// Poison Sacs as Mysterious Treasures Toxicroak's (`poisonSacs`: evolving, and devolving through seaKeeps' `sacsKept`), Magic Odds as
// Magic Evens with the odd numbers up to 250 (`magicUpTo`), Cosmic Guard as Shell Shield (`benchImmuneAll`), Fossilized Memories
// as Sentinel, Twilight Eyes as Unruly Claw (the `unrulyClaw` question), Evolutionary Advantage as Ultra Prism's, Heatproof as Water
// Bubble with Fire (`typeDamageProof`), Metal Symbol as Verdant Wind with Metal Energy, Royal Guard as Wall of Sand with 40
// (`damageReduction`), Key of Secrets as Secret Key with Metal (`resistanceTo`), Luminous Barrier as Burning Shadows Alolan
// Ninetales's, Defensive Scales as First Law (`crystalBody`), Fast Call as Platinum's (a Supporter card, shown), Air Mail as
// pickFromTop's `shuffleRest` with `toBottom`, Stellar Wish's look as PokéGear's (`trainer`).
// New rules: Panic Spores (`checkup`), Floating Shell (refreshHideout's `wimpOut`: no Retreat Cost while its player has a Stadium
// card in play), Blizzard Veil (refreshHideout's `blizzardVeiled`: read with omegaBarrier by the Supporter cards' questions,
// trainers.ts' withoutProof, and every other effect of a Supporter undone, sm8-trainers.ts' withTrainerGuard), Scoop-Up Block
// (`scoopUpBlocked`, powers.ts, read wherever a Pokémon and its cards go into the hand, Narrow Gym's and Seeker's question too;
// the cards attached to such a Pokémon put back on it once each action is done, engine.ts' scoopUpKeeps), Fossil Bind (trainerLockError, as Lonesome the other way round), Dark Ambition (`retreatTaxBasic`: Stages of
// Evolution's tax, on a Basic Active Pokémon only), Adventurous Appetite (Sandy Fear-GX's `sandyFear` question with `items`),
// Nuzzly Gathering and Queen's Call (pickFromDeck's `attackNamed` and `pokemonNotGXorEX`).
// From the text, agreed with the user (2026-12-15): Panic Spores adds up, 2 damage counters for each working Parasect (it doesn't say
// only 1 a turn, as Sand Damage does); Roaring Resolve and Scar Charge put their damage counters on even with nothing in the deck
// (they may Knock Out the Pokémon), and find Fire and Darkness Energy cards, basic or Special; Nine Temptations switches first,
// then the 2 Fire Energy cards (basic or Special) are discarded, the player's pick when they differ (a held opponent's Active
// Pokémon keeps it from being used); Powerful Squall attaches Water Energy cards, basic or Special; Electro Shaker moves Lightning
// Energy cards (basic or Rainbow) between the player's Pokémon, any number, asked as it evolves; Dance of the Ancients' 2 Benched
// Pokémon may include Tapu Koko ◇ itself (whose Energy card then goes with it), each gets a Lightning Energy card (basic or
// Special) while there are any, and it can't be used with none in the discard pile; Adventurous Appetite shows the top 6 cards
// whenever it evolves from the hand (discarding none is not using it), the opponent's deck shuffled after; Stellar Wish's
// Asleep comes even when no Trainer card is taken.
// The user's rulings (2026-12-15): Blizzard Veil stops every effect of the opponent's Supporter cards (played from the hand, or
// copied through Sabrina's Suggestion, and the questions they leave) on the player's Benched Water Pokémon, while Articuno is
// Active; Scoop-Up Block stops any effect, either player's, putting the opponent's damaged Pokémon or any card attached to it into
// their hand (Super Scoop Up, Acerola, Spin Storm, Seeker, Giant Whirlpool…; a card that isn't moved stays where it was); Poison
// Sacs keeps the opponent's Pokémon Poisoned as they devolve too.
import { lookupCard } from '../cards.js';
import { activeLocked, afflictBetweenTurns, counts, energyPool, opponentOf } from '../engine.js';
import { askChoice, type PowerEffect } from '../powers.js';
import { addLog, cardsOf, clearSpecialConditions, evolvedFromHand, hasSpecialCondition, pokemonName, toDiscard } from '../status.js';
import { swapActive } from '../trainers.js';
import { BW7_POWERS } from './bw7-powers.js';
import { ABILITY, energyCardOf, inPlay, onEvolveMay, onlyActive, onlyBenched } from './common.js';
import { DP2_POWERS } from './dp2-powers.js';
import { countersBetween } from './ex6-powers.js';
import { SM1_POWERS } from './sm1-powers.js';
import { SM3_POWERS } from './sm3-powers.js';
import { SM6_POWERS } from './sm6-powers.js';
import { SM7_POWERS } from './sm7-powers.js';

/** Fire Energy cards in the hand, basic or Special (Nine Temptations). */
const fireInHand = (cards: Parameters<typeof energyCardOf>[0], hand: readonly { defId: string; uid: string }[]) => hand.filter((c) => lookupCard(cards, c.defId).kind === 'energy' && energyCardOf(cards, c, 'fire'));

/** Lightning Energy cards in the discard pile, basic or Special (Dance of the Ancients). */
const lightningInDiscard = (cards: Parameters<typeof energyCardOf>[0], pile: readonly { defId: string; uid: string }[]) => pile.filter((c) => lookupCard(cards, c.defId).kind === 'energy' && energyCardOf(cards, c, 'lightning'));

/** Once a turn: N damage counters on it, then up to N `type` Energy cards (basic or Special) from the deck onto it (Roaring Resolve, Scar Charge). */
const resolveCharge = (counters: number, type: 'fire' | 'darkness', source: string): PowerEffect => ({
  ...ABILITY,
  oncePerTurn: true,
  use(ctx) {
    ctx.source.damage += 10 * counters;
    ctx.log(`${source}: put ${counters} damage counters on ${pokemonName(ctx.state, ctx.source)}.`);
    if (ctx.me.deck.length) ctx.pend({ kind: 'pickFromDeck', source, filter: 'typedEnergy', type, count: counters, attachTo: ctx.sourceTarget, optional: true });
  },
});

/** Once a turn: a card from the deck, shown, that `filter` takes (Fast Call, Nuzzly Gathering, Queen's Call). */
const searchOnce = (source: string, find: { filter: 'supporter' | 'attackNamed' | 'pokemonNotGXorEX'; name?: string }): PowerEffect => ({
  ...ABILITY,
  oncePerTurn: true,
  blocked: (s) => (s.counts.deck ? null : 'Your deck is empty'),
  use: (ctx) => ctx.pend({ kind: 'pickFromDeck', source, ...find, reveal: true, optional: true }),
});

export const SM9_POWERS: Record<string, PowerEffect> = {
  // Kakuna – Grass Cushion: 30 less damage with any Grass Energy attached (as Shining Body).
  'sm9-4': { ...ABILITY, damageReductionWith: { amount: 30, type: 'grass' } },

  // Parasect – Panic Spores: 2 damage counters on the opponent's Confused Active Pokémon between turns.
  'sm9-7': {
    ...ABILITY,
    checkup(state, _owner, _pokemon, opp) {
      if (opp.active?.condition === 'confused') countersBetween(state, opp, opp.active, 2, 'Panic Spores');
    },
  },

  // Charizard – Roaring Resolve: once a turn, 2 damage counters on it, then up to 2 Fire Energy cards from the deck onto it.
  'smp-SM158': resolveCharge(2, 'fire', 'Roaring Resolve'),

  // Ninetales – Nine Temptations: once a turn, 2 Fire Energy cards from the hand discarded; one of the opponent's Benched Pokémon switched in.
  'sm9-16': {
    ...ABILITY,
    oncePerTurn: true,
    blocked: (s) => (fireInHand(s.cards, s.me.hand).length < 2 ? 'You need 2 Fire Energy cards in your hand' : s.opp.bench.some(Boolean) ? null : 'Your opponent has no Benched Pokémon'),
    choices: (s) => [{ kind: 'oppPokemon', field: 'oppTo', options: s.opp.bench.flatMap((p, i) => (p ? [i] : [])), prompt: "Nine Temptations: choose one of your opponent's Benched Pokémon to switch in" }],
    use(ctx) {
      const fire = fireInHand(ctx.state.cards, ctx.me.hand);
      if (fire.length < 2) return;
      const locked = activeLocked(ctx.state, ctx.opp.id);
      if (locked) return ctx.log(locked);
      if (typeof ctx.choices.oppTo === 'number' && ctx.opp.bench[ctx.choices.oppTo]) swapActive(ctx.state, ctx.opp, ctx.choices.oppTo);
      if (new Set(fire.map((c) => c.defId)).size > 1 && fire.length > 2) return ctx.pend({ kind: 'discardFromHand', source: 'Nine Temptations', count: 2, energyOnly: true, energyType: 'fire' });
      const gone = fire.slice(0, 2);
      ctx.me.hand = ctx.me.hand.filter((c) => !gone.includes(c));
      toDiscard(ctx.me, ...gone);
      ctx.log(`Nine Temptations: discarded ${gone.map((c) => lookupCard(ctx.state.cards, c.defId).name).join(', ')} from the hand.`);
    },
  },

  // Squirtle – Floating Shell: no Retreat Cost while its player has a Stadium card in play (refreshHideout's `wimpOut`).
  'sm9-22': { ...ABILITY, floatingShell: true },

  // Blastoise – Powerful Squall: once a turn, any Water Energy cards among the top 6 attached to the player's Pokémon as they like; the rest shuffled back.
  'sm9-25': {
    ...ABILITY,
    oncePerTurn: true,
    blocked: (s) => (s.counts.deck ? null : 'Your deck is empty'),
    use(ctx) {
      const looked = ctx.me.deck.slice(0, 6).map((c) => c.uid);
      ctx.pend({ kind: 'pickFromTop', source: 'Powerful Squall', looked, take: looked.length, basicEnergy: true, anyEnergy: true, energyType: 'water', anyTarget: true });
    },
  },

  // Articuno – Blizzard Veil: as the Active Pokémon, the opponent's Supporter cards do nothing to the player's Benched Water Pokémon.
  'sm9-32': { ...ABILITY, blizzardVeil: true },

  // Electrode – Electro Shaker: evolving from the hand, any Lightning Energy may move between the player's Pokémon.
  'sm9-39': {
    ...ABILITY,
    onPlayFromHand(state, owner, pokemon) {
      if (!evolvedFromHand(pokemon) || inPlay(owner).length < 2) return;
      askChoice(state, { player: owner.id, source: 'Electro Shaker', kind: 'energyAnyWay', type: 'lightning' });
    },
  },

  // Emolga – Nuzzly Gathering: once a turn, a Pokémon with the Nuzzle attack from the deck, shown.
  'sm9-46': searchOnce('Nuzzly Gathering', { filter: 'attackNamed', name: 'Nuzzle' }),

  // Galvantula – Unnerve: as Forbidden Light Pyroar's.
  'sm9-48': SM6_POWERS['sm6-19']!,

  // Tapu Koko ◇ – Dance of the Ancients: on the Bench, once a turn, a Lightning Energy card from the discard pile to each of 2 of
  // the player's Benched Pokémon; then it and every card on it leave play (to the Lost Zone, the rest discarded).
  'sm9-51': {
    ...ABILITY,
    oncePerTurn: true,
    blocked(s) {
      if (s.source === 'active') return onlyBenched(s, 'Tapu Koko ◇');
      if (s.me.bench.filter(Boolean).length < 2) return 'You need 2 Benched Pokémon';
      return lightningInDiscard(s.cards, s.me.discard).length ? null : 'You have no Lightning Energy cards in your discard pile';
    },
    choices: (s, c) => [
      { kind: 'ownPokemon', field: 'from', options: s.me.bench.flatMap((p, i) => (p ? [i] : [])), prompt: 'Dance of the Ancients: choose the first of 2 Benched Pokémon to attach a Lightning Energy card to' },
      ...(c.from === undefined ? [] : [{ kind: 'ownPokemon' as const, field: 'to' as const, options: s.me.bench.flatMap((p, i) => (p && i !== c.from ? [i] : [])), prompt: 'Dance of the Ancients: choose the second Benched Pokémon' }]),
    ],
    use(ctx) {
      const slots = [ctx.choices.from, ctx.choices.to].filter((t): t is number => typeof t === 'number' && !!ctx.me.bench[t] && ctx.me.bench[t] !== ctx.source);
      const slot = ctx.me.bench.indexOf(ctx.source);
      // Tapu Koko ◇ and every card on it go: the ◇ card to the Lost Zone (toDiscard), the rest to the discard pile.
      if (slot >= 0) {
        toDiscard(ctx.me, ...cardsOf(ctx.source));
        ctx.me.bench[slot] = null;
        ctx.log('Dance of the Ancients: Tapu Koko ◇ went to the Lost Zone, and its cards to the discard pile.');
      }
      const energy = lightningInDiscard(ctx.state.cards, ctx.me.discard);
      const n = Math.min(slots.length, energy.length);
      if (!n) return;
      const asks = slots.slice(0, n).map((target) => ({ player: ctx.me.id, source: 'Dance of the Ancients', kind: 'attachFromDiscard' as const, count: 1, target, type: 'lightning' as const, typedCards: true }));
      ctx.pend(asks[0]!);
      if (asks[1]) (ctx.state.queuedChoices ??= []).push(asks[1]);
    },
  },

  // Nidoqueen – Queen's Call: once a turn, a Pokémon (not a Pokémon-GX or Pokémon-EX) from the deck, shown.
  'smp-SM160': searchOnce("Queen's Call", { filter: 'pokemonNotGXorEX' }),

  // Muk – Poison Sacs: as Mysterious Treasures Toxicroak's (the opponent's Pokémon stay Poisoned as they evolve or devolve).
  'sm9-63': { ...DP2_POWERS['dp2-36']!, ...ABILITY },

  // Mr. Mime – Scoop-Up Block: the opponent's Pokémon with damage counters, and the cards on them, can't go into their hand (scoopUpBlocked).
  'sm9-66': { ...ABILITY, scoopUpBlock: true },

  // Mr. Mime-GX – Magic Odds: the opponent's attacks' damage of an odd number of tens, 10 to 250, prevented (attacks.ts).
  'sm9-67': { ...ABILITY, magicNumbers: 'odd', magicUpTo: 250 },

  // Cosmog – Cosmic Guard: as Shell Shield (on the Bench, no damage from any attack).
  'sm9-69': BW7_POWERS['bw7-29']!,

  // Omastar – Fossil Bind: while its player has fewer Pokémon in play than the opponent, the opponent can't play Item cards (trainerLockError).
  'sm9-76': { ...ABILITY, fossilBind: true },

  // Kabutops – Fossilized Memories: as Sentinel (as the Active Pokémon, no Supporter cards from the opponent's hand).
  'sm9-78': BW7_POWERS['bw7-122']!,

  // Lycanroc-GX – Twilight Eyes: evolving from the hand, an Energy on the opponent's Active Pokémon may be discarded (as Unruly Claw).
  'sm9-82': {
    ...ABILITY,
    onPlayFromHand(state, owner, pokemon) {
      const opp = state.players[opponentOf(state, owner.id)]!;
      if (opp.active?.energy.some((e) => !e.provides)) onEvolveMay('unrulyClaw', 'Twilight Eyes').onPlayFromHand!(state, owner, pokemon);
    },
  },

  // Alolan Muk – Adventurous Appetite: evolving from the hand, any Item cards among the top 6 of the opponent's deck discarded.
  'sm9-84': {
    ...ABILITY,
    onPlayFromHand(state, owner, pokemon) {
      const opp = state.players[opponentOf(state, owner.id)]!;
      if (!evolvedFromHand(pokemon) || !opp.deck.length) return;
      askChoice(state, { player: owner.id, source: 'Adventurous Appetite', kind: 'sandyFear', looked: opp.deck.slice(0, 6).map((c) => c.uid), items: true });
    },
  },

  // Absol – Dark Ambition: the opponent's Basic Active Pokémon costs 1 more to retreat (retreatTax, `retreatTaxBasic`).
  'sm9-88': { ...ABILITY, retreatTax: 1, retreatTaxBasic: true },

  // Incineroar-GX – Scar Charge: once a turn, 3 damage counters on it, then up to 3 Darkness Energy cards from the deck onto it.
  'sm9-97': resolveCharge(3, 'darkness', 'Scar Charge'),

  // Jirachi – Stellar Wish: as the Active Pokémon, once a turn, a Trainer card among the top 5 into the hand, shown; the rest
  // shuffled back; then it's Asleep.
  'smp-SM161': {
    ...ABILITY,
    oncePerTurn: true,
    blocked: (s) => onlyActive(s, 'Jirachi') ?? (s.counts.deck ? null : 'Your deck is empty'),
    use(ctx) {
      ctx.pend({ kind: 'pickFromTop', source: 'Stellar Wish', looked: ctx.me.deck.slice(0, 5).map((c) => c.uid), take: 1, trainer: true });
      afflictBetweenTurns(ctx.state, ctx.me.id, ctx.source, 'asleep');
    },
  },

  // Bronzor – Evolutionary Advantage: as Ultra Prism's.
  'sm9-100': SM7_POWERS['sm7-41']!,

  // Bronzong – Heatproof: no damage from the opponent's Fire Pokémon's attacks (as Water Bubble).
  'sm9-101': SM1_POWERS['sm1-46']!,

  // Cobalion-GX – Metal Symbol: the player's Pokémon with Metal Energy attached have no Special Conditions and can't get any (as Verdant Wind).
  'sm9-106': {
    ...ABILITY,
    refresh(state, owner) {
      for (const p of inPlay(owner)) {
        if (!energyPool(p, state.cards).some((e) => counts(e, 'metal'))) continue;
        // The flag conditionFree reads (Green Essence's), set again after every action while this holds.
        p.greenEssence = true;
        if (!hasSpecialCondition(p)) continue;
        clearSpecialConditions(p);
        addLog(state, `Metal Symbol: ${pokemonName(state, p)} is no longer affected by Special Conditions.`, owner.id);
      }
    },
  },

  // Aegislash – Royal Guard: 40 less damage from attacks, after Weakness and Resistance.
  'sm9-109': { ...ABILITY, damageReduction: 40 },

  // Klefki – Key of Secrets: the player's Metal Pokémon's Resistance is now -40 (as Secret Key).
  'sm9-110': { ...ABILITY, resistanceTo: { type: 'metal', amount: 40 } },

  // Alolan Ninetales – Luminous Barrier: as Burning Shadows Alolan Ninetales's.
  'sm9-111': SM3_POWERS['sm3-28']!,

  // Dratini – Defensive Scales: as First Law (no effects of the opponent's attacks but damage).
  'sm9-117': SM6_POWERS['sm6-96']!,

  // Dragonite – Fast Call: once a turn, a Supporter card from the deck, shown.
  'sm9-119': searchOnce('Fast Call', { filter: 'supporter' }),

  // Pidgeotto – Air Mail: once a turn, of the top 2 cards, 1 into the hand and the other on the bottom of the deck.
  'sm9-123': {
    ...ABILITY,
    oncePerTurn: true,
    blocked: (s) => (s.counts.deck ? null : 'Your deck is empty'),
    use: (ctx) => ctx.pend({ kind: 'pickFromTop', source: 'Air Mail', looked: ctx.me.deck.slice(0, 2).map((c) => c.uid), take: 1, shuffleRest: true, toBottom: true }),
  },
};
