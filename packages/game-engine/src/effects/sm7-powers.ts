// Celestial Storm (sm7) Abilities, by card id. Every Ability is a kind of its own (agreed: ABILITY). Abilities on cards that
// reprint an SM Black Star Promo word for word are keyed on the promo, their first print (Manectric SM130, Delcatty SM132,
// Salamence SM140).
// From older cards: Fragrance Trap plays as Captivating Rhythm (Ludicolo), Poison Payback as Poison Point (Venipede), Smooth
// Over as Diving Search (Swampert), Legendary Ascent as EX FireRed & LeafGreen Articuno ex's (basic Water Energy cards, as Aero
// Trail's reading), Power Draw as Diving Draw with 3 cards, Aqua Lift as Royal Garden with Water, Swing Dance as Night Sight,
// Icy Barrier as Commanding Aura (no Stadium cards), Floating Electrons as Levitate, Energy Grounding as EX Hidden Legends
// Lanturn's, Magic Evens as Mr. Mime ex's up to 260 (and only from the opponent's attacks, as printed: `magicUpTo`), Sunbeam as
// EX Deoxys Solrock's with 130, Red Eyes as Darkness Restore asked when evolving (optional), Shady Move as Chandelure's as the
// Active Pokémon only, Shadow Shield as Shining Body with Psychic, Excavate as EX Crystal Guardians Sableye's, Danger
// Perception as Overgrow (`lowHpBoost`), Conductive Body as Sparkling Induction, Exoskeleton as Wall of Sand, Full Metal Body as
// Dark Condition (`noWeaknessWith`), Dragon Wind as Captivating Rhythm without the coin and as the Active Pokémon only, Search
// for Friends as Treasure Hunt with 2 Supporter cards, Unit Color 2 as Reactive Colors (Unit Energy LightningPsychicMetal by name).
// Evolutionary Advantage is Ultra Prism's (`evolutionaryAdvantage`, evolveError). New rules: Power of Nature and Ultra Wall
// (attacks.ts), Electric Start (setup's SET_ACTIVE and PLAY_BENCH, `startsActive`: only for the player going second), Sol Shade
// and Lazy (garbotoxinStops), Extend (Steven's Resolve, sm7-trainers.ts), Wish Upon a Star (takePrizes' `wishUponAStar`
// question), Extra Energy Bomb (attachFromDiscard's `notGXorEX` and `excludeUids`), Falling Star (USE_CARD_POWER), Stormy Winds
// (the `stormyWinds` "use it?" question).
// From the text, agreed with the user (2026-12-15): Extra Energy Bomb attaches as many Energy cards (any, basic or Special) as there
// are, up to 5, and can't be used with none in the discard pile or no Pokémon to take them; Electrode-GX is Knocked Out as it's
// used (its own Energy cards aren't among those attached: the text attaches first); Falling Star puts Minior onto the Bench and
// switches it in (a held Active Pokémon keeps it from being used; Heavy Rock-GX and Bell of Silence too); Sol Shade needs the
// Lunatone's own player to have Solrock in play, and stops every Fire Pokémon's Ability in play but Pokémon-GX and -EX (both
// players'); Lazy stops the opponent's Pokémon's Abilities in play while the Slaking is Active, except Abilities named Lazy; Ultra
// Wall's 10 adds up for each Stakataka-GX; Wish Upon a Star is asked as the turn ends (a "may": it's in the hand by then), only
// taken face down on its player's turn, and only with room on the Bench then; Electric Start may be used in the setup only by the player going second (the setup's
// first player is already decided), Overeager's later change of order aside.
import { isBasicPokemon, isPokemonGX, lookupCard, namesMatch, type CardLibrary } from '../cards.js';
import { activeLocked, activeLock, counts, energyPool, handLock, newInPlay, opponentOf, type InPlayPokemon, type PlayerState } from '../engine.js';
import { pokemonAt, type PowerEffect } from '../powers.js';
import { activeStadium, evolvedFromHand, inPlayDef, openBenchSlot, pokemonName, toDiscard } from '../status.js';
import { swapActive, targetsOf } from '../trainers.js';
import { BW7_POWERS } from './bw7-powers.js';
import { BW8_POWERS } from './bw8-powers.js';
import { ABILITY, energyCards, onlyActive, targetOf } from './common.js';
import { EX14_POWERS } from './ex14-powers.js';
import { EX6_POWERS } from './ex6-powers.js';
import { trainerEffect } from './index.js';
import { SM1_POWERS } from './sm1-powers.js';
import { SM2_POWERS } from './sm2-powers.js';
import { XY5_POWERS } from './xy5-powers.js';
import { XYP_POWERS } from './xyp-powers.js';

/** A Pokémon-GX or Pokémon-EX. */
const gxOrEX = (cards: CardLibrary, p: InPlayPokemon) => isPokemonGX(inPlayDef(cards, p)) || !!inPlayDef(cards, p).pokemonEX;

/** Put onto the Bench from the hand (not evolved). */
const benchedFromHand = (owner: { bench: unknown[] }, pokemon: { evolvedFrom: unknown[] }) => !pokemon.evolvedFrom.length && owner.bench.includes(pokemon);

/** Extra Energy Bomb: the player's other Pokémon that may take the Energy cards. */
const bombTargets = (me: Pick<PlayerState, 'active' | 'bench'>, cards: CardLibrary, source: InPlayPokemon) => targetsOf(me).filter((t) => pokemonAt(me, t) !== source && !gxOrEX(cards, pokemonAt(me, t)!));

const shadyMove = SM2_POWERS['sm2-13']!;

export const SM7_POWERS: Record<string, PowerEffect> = {
  // Victreebel – Fragrance Trap: as Captivating Rhythm.
  'sm7-3': XY5_POWERS['xy5-12']!,

  // Sceptile – Power of Nature: no damage from the opponent's Ultra Beasts' attacks to the player's Pokémon with Grass Energy attached (attacks.ts).
  'sm7-10': { ...ABILITY, powerOfNature: true },

  // Cacnea, Cacturne – Poison Payback: as Poison Point.
  'sm7-19': BW7_POWERS['bw7-72']!,
  'sm7-20': BW7_POWERS['bw7-72']!,

  // Magcargo – Smooth Over: once a turn, any card from the deck put on top of it, once it's shuffled.
  'sm7-24': {
    ...ABILITY,
    oncePerTurn: true,
    blocked: (s) => (s.counts.deck ? null : 'Your deck is empty'),
    use: (ctx) => ctx.pend({ kind: 'pickFromDeck', source: 'Smooth Over', filter: 'any', toTop: true }),
  },

  // Articuno-GX – Legendary Ascent: as Articuno ex's.
  'sm7-31': { ...EX6_POWERS['ex6-114']!, ...ABILITY },

  // Swampert – Power Draw: once a turn, a card from the hand discarded, then 3 cards drawn.
  'sm7-35': {
    ...ABILITY,
    oncePerTurn: true,
    blocked: (s) => (s.me.hand.length ? null : 'You have no cards in your hand to discard'),
    choices: (s) => [{ kind: 'handCard', field: 'cardUid', options: s.me.hand, prompt: 'Power Draw: choose a card from your hand to discard' }],
    use(ctx) {
      const card = ctx.me.hand.find((c) => c.uid === ctx.choices.cardUid);
      if (!card) return;
      ctx.me.hand = ctx.me.hand.filter((c) => c !== card);
      toDiscard(ctx.me, card);
      const drawn = ctx.me.deck.splice(0, 3);
      ctx.me.hand.push(...drawn);
      ctx.log(`Power Draw: discarded ${lookupCard(ctx.state.cards, card.defId).name} and drew ${drawn.length} card${drawn.length === 1 ? '' : 's'}.`);
    },
  },

  // Lombre – Aqua Lift: no Retreat Cost with any Water Energy attached.
  'sm7-37': { ...ABILITY, retreatChange: (pokemon, cards) => (energyPool(pokemon, cards).some((e) => counts(e, 'water')) ? -99 : 0) },

  // Ludicolo – Swing Dance: as Night Sight (once a turn, a card drawn).
  'sm7-38': BW8_POWERS['bw8-55']!,

  // Clamperl – Evolutionary Advantage: as Ultra Prism's (going second, it may evolve during the player's first turn).
  'sm7-41': { ...ABILITY, evolutionaryAdvantage: true },

  // Regice – Icy Barrier: as the Active Pokémon, the opponent can't play Stadium cards (as Commanding Aura).
  'sm7-45': { ...ABILITY, commandingAura: true },

  // Voltorb – Floating Electrons: as Levitate.
  'sm7-47': XYP_POWERS['xyp-XY163']!,

  // Electrode-GX – Extra Energy Bomb: once a turn, 5 Energy cards from the discard pile to the player's Pokémon (not Pokémon-GX
  // or -EX) as they like; then it's Knocked Out.
  'sm7-48': {
    ...ABILITY,
    oncePerTurn: true,
    blocked(s) {
      const source = pokemonAt(s.me, s.source)!;
      if (!bombTargets(s.me, s.cards, source).length) return 'You have no Pokémon (not a Pokémon-GX or Pokémon-EX) to attach Energy to';
      return s.me.discard.some((c) => lookupCard(s.cards, c.defId).kind === 'energy') ? null : 'You have no Energy cards in your discard pile';
    },
    use(ctx) {
      // The Energy cards on it aren't among those attached (they're attached first); it's Knocked Out as it's used.
      const own = energyCards(ctx.source).map((e) => e.uid);
      const n = Math.min(5, ctx.me.discard.filter((c) => lookupCard(ctx.state.cards, c.defId).kind === 'energy').length);
      ctx.source.damage = Math.max(ctx.source.damage, inPlayDef(ctx.state.cards, ctx.source).hp);
      ctx.log(`Extra Energy Bomb: ${pokemonName(ctx.state, ctx.source)} is Knocked Out.`);
      ctx.pend({ kind: 'attachFromDiscard', source: 'Extra Energy Bomb', count: n, anyEnergy: true, notGXorEX: true, excludeUids: own });
    },
  },

  // Lanturn – Energy Grounding: as EX Hidden Legends Lanturn's (attacks.ts).
  'sm7-50': { ...ABILITY, energyGrounding: true },

  // Manectric – Electric Start: going second, it may be put down face down in the setup, Active or on the Bench (startsActive).
  'smp-SM130': { ...ABILITY, electricStart: true },

  // Mr. Mime-GX – Magic Evens: the opponent's attacks' damage of an even number of tens, 20 to 260, prevented (attacks.ts).
  'sm7-56': { ...ABILITY, magicNumbers: 'even', magicUpTo: 260 },

  // Lunatone – Sol Shade: with Solrock in play, Fire Pokémon (not Pokémon-GX or -EX) have no Abilities (garbotoxinStops).
  'sm7-61': { ...ABILITY, solShade: true },

  // Solrock – Sunbeam: the player's Lunatone have 130 HP.
  'sm7-62': { ...ABILITY, hpOf: { name: 'Lunatone', hp: 130 } },

  // Banette – Red Eyes: evolving from the hand, a Basic Pokémon from the opponent's discard pile may go onto their Bench.
  'sm7-65': {
    ...ABILITY,
    onPlayFromHand(state, owner, pokemon) {
      if (!evolvedFromHand(pokemon)) return;
      const opp = state.players[opponentOf(state, owner.id)]!;
      if (openBenchSlot(opp, state.cards, activeStadium(state)?.card) < 0 || !opp.discard.some((c) => isBasicPokemon(lookupCard(state.cards, c.defId)))) return;
      state.pendingChoice = { player: owner.id, source: 'Red Eyes', kind: 'darknessRestore', optional: true };
    },
  },

  // Banette-GX – Shady Move: as Chandelure's, as the Active Pokémon only.
  'sm7-66': { ...shadyMove, blocked: (s) => onlyActive(s, 'Banette-GX') ?? shadyMove.blocked?.(s) ?? null },

  // Lunala – Shadow Shield: 20 less damage with any Psychic Energy attached (as Shining Body).
  'sm7-70': { ...ABILITY, damageReductionWith: { amount: 20, type: 'psychic' } },

  // Minior – Falling Star: once a turn, from the hand, the Active Pokémon goes to the Bench and Minior is the new Active Pokémon.
  'sm7-83': {
    ...ABILITY,
    fromZone: 'hand',
    blockedFrom(s) {
      if (openBenchSlot(s.me, s.cards, s.stadium) < 0) return 'Your Bench is full';
      return handLock(lookupCard(s.cards, s.card.defId), s.me as Partial<PlayerState>, s.turn) ?? activeLock(s.me, [s.me, s.opp], s.cards);
    },
    useFrom(ctx) {
      const slot = openBenchSlot(ctx.me, ctx.state.cards, activeStadium(ctx.state)?.card);
      if (slot < 0 || activeLocked(ctx.state, ctx.me.id)) return;
      ctx.me.hand = ctx.me.hand.filter((c) => c !== ctx.card);
      ctx.me.bench[slot] = newInPlay(ctx.card, ctx.state.turn);
      swapActive(ctx.state, ctx.me, slot, `Falling Star: ${lookupCard(ctx.state.cards, ctx.card.defId).name} is the new Active Pokémon.`);
    },
  },

  // Sableye – Excavate: as EX Crystal Guardians Sableye's.
  'sm7-88': { ...EX14_POWERS['ex14-10']!, ...ABILITY },

  // Scizor-GX – Danger Perception: with 100 HP or less left, its attacks do 80 more to the opponent's Active Pokémon.
  'sm7-90': { ...ABILITY, lowHpBoost: { hpLeft: 100, more: 80 } },

  // Beldum – Conductive Body: as the Active Pokémon, 1 less to retreat for each Beldum on the Bench.
  'sm7-92': {
    ...ABILITY,
    retreatChange: (p, cards, owner) => (owner.active === p ? -owner.bench.filter((q) => q && namesMatch(lookupCard(cards, q.card.defId).name, 'Beldum')).length : 0),
  },

  // Metagross – Extend: as the Active Pokémon, the turn doesn't end when the player plays Steven's Resolve (sm7-trainers.ts).
  'sm7-95': { ...ABILITY, extend: true },

  // Registeel – Exoskeleton: as Wall of Sand (20 less).
  'sm7-96': SM1_POWERS['sm1-75']!,

  // Jirachi ◇ – Wish Upon a Star: taken as a face-down Prize card on its player's turn, it may go onto the Bench for 1 more Prize card.
  'sm7-97': { ...ABILITY, wishUponAStar: true },

  // Solgaleo – Full Metal Body: no Weakness with any Metal Energy attached.
  'sm7-99': { ...ABILITY, noWeaknessWith: 'metal' },

  // Stakataka-GX – Ultra Wall: the player's Ultra Beasts take 10 less from the opponent's attacks, after Weakness and Resistance (attacks.ts).
  'sm7-102': { ...ABILITY, ultraWall: 10 },

  // Salamence – Dragon Wind: as the Active Pokémon, once a turn, one of the opponent's Benched Pokémon switched in.
  'smp-SM140': {
    ...ABILITY,
    oncePerTurn: true,
    blocked: (s) => onlyActive(s, 'Salamence') ?? (s.opp.bench.some(Boolean) ? null : 'Your opponent has no Benched Pokémon'),
    choices: (s) => [{ kind: 'oppPokemon', field: 'oppTo', options: s.opp.bench.flatMap((p, i) => (p ? [i] : [])), prompt: "Dragon Wind: choose one of your opponent's Benched Pokémon to switch in" }],
    use(ctx) {
      const locked = activeLocked(ctx.state, ctx.opp.id);
      if (locked) return ctx.log(locked);
      if (typeof ctx.choices.oppTo === 'number' && ctx.opp.bench[ctx.choices.oppTo]) swapActive(ctx.state, ctx.opp, ctx.choices.oppTo);
    },
  },

  // Rayquaza-GX – Stormy Winds: put onto the Bench from the hand, the top 3 cards may be discarded, then a basic Energy card from
  // the discard pile attached to it.
  'sm7-109': {
    ...ABILITY,
    onPlayFromHand(state, owner, pokemon) {
      if (!benchedFromHand(owner, pokemon) || !owner.deck.length) return;
      state.pendingChoice = { player: owner.id, source: 'Stormy Winds', kind: 'mayUse', power: 'stormyWinds', target: targetOf(owner, pokemon) };
    },
  },

  // Slaking – Lazy: as the Active Pokémon, the opponent's Pokémon in play have no Abilities but Lazy (garbotoxinStops).
  'sm7-115': { ...ABILITY, lazyAbilities: true },

  // Delcatty – Search for Friends: evolving from the hand, up to 2 Supporter cards from the discard pile may go into the hand.
  'smp-SM132': {
    ...ABILITY,
    onPlayFromHand(state, owner, pokemon) {
      if (!evolvedFromHand(pokemon) || !owner.discard.some((c) => lookupCard(state.cards, c.defId).kind === 'trainer' && isSupporterCard(c.defId))) return;
      state.pendingChoice = { player: owner.id, source: 'Search for Friends', kind: 'discardToHand', count: 2, filter: 'supporter' };
    },
  },

  // Kecleon – Unit Color 2: with Unit Energy LightningPsychicMetal attached, it's a Lightning, Psychic and Metal Pokémon.
  'sm7-122': { ...ABILITY, colorsNamed: { name: 'Unit Energy LightningPsychicMetal', types: ['lightning', 'psychic', 'metal'] } },
};

/** A Supporter card (Search for Friends). Read when used: the Trainer tables fill as the modules load. */
function isSupporterCard(defId: string) {
  return !!trainerEffect(defId)?.supporter;
}
