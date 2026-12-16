// Unified Minds (sm11) Abilities, by card id. Every Ability is a kind of its own (agreed: ABILITY). Amoonguss's Bursting Spores
// is keyed on the SM Black Star Promo it reprints word for word (SM202), its first print; the full arts and secret rares play as
// sm11's own (bw-reprints.ts).
// From older cards: Swaddling Leaves and Crustle's Shell Armor play as Samurott's Shell Armor (10 and 30 less), Burning Road as
// Arcanine's (Steam Siege: Fire Energy moved as Bust In does, `moveAttached`), Pure Heart as Luminous Barrier (`guardFrom`
// 'gxOrEX'), Emergency Exit as Free Flight's no Retreat Cost (2 Energy or fewer, Energy provided), Double Type as Hoopa's
// (`alwaysTypes`), Ominous Posture as Reuniclus's Damage Swap once a turn, 1 damage counter, Primal Winds as Nervous Seed (the
// opponent's Basic Pokémon's attacks 1 Colorless more), Cellular Companions as Power Huddle (`allyMore`, from the Bench, for
// Zygarde and Zygarde-GX: its `only` takes several names), Shadow Connection as Dark Trance with basic Darkness Energy only
// (bw6-powers.ts' moveTyped, `basic`), Prowl as EX Delta Species Persian's, Aqua Lift as Lombre's, Unnerve as Pyroar's, Counterattack
// as Machamp's (Steam Siege) with 4 damage counters, Unaware as Crystal Body (the opponent's attacks do nothing to it but damage),
// Captivating Wink as Erika's Perfume (`oppHandBasics`), Dimension Breach's discard as Super Removal's (`removeEach`, Special
// Energy only), Snack Search as Mind Report's question with any card (discardToDeck's `toTop`, filter 'any'), Peppy Pick's and
// Snack Search's turn ending as Excitable Draw's (`endTurnNow`).
// New rules, each small: Blanket Weaver and Tag Coach (attacks.ts' Hair Wall `typeWall`: `once` for Blanket Weaver's "only 1",
// `tagTeam` for Tag Coach's TAG TEAM Pokémon, each Tag Coach adding up), Bursting Spores (powers.ts' playedFromHand, a `mayUse`
// question), Ancient Custom (refreshHideout's `toolsMuted`, the opponent's Pokémon only; not one with θ Stop), Perfection
// (usableAttacks: the Benched Pokémon-GX and -EX and those cards in the discard pile, each card once; their GX attacks go through
// the GX marker as every borrowed attack does), Psychic Zone (attacks.ts' `weaknessIgnore`, as Dark Hole, either player's),
// Secret Territory (attacks.ts' `weaknessTimes`, as Allergy Panic), Durable Blade (resolveKnockouts, as Rebirth), Avenging Aura
// (attacks.ts, beside Reversal Aura: only more damage), Drowsing (`checkup`, after the Special Conditions between turns), Electric
// Swamp (USE_CARD_POWER from the hand, as Falling Star).
// From the text (to confirm with the user): Blanket Weaver's 40 reaches the player's Grass Pokémon (Leavanny too) from the
// opponent's attacks; Tag Coach's 20 adds up, one for each Lucario (the card sets no limit); Bursting Spores is asked once for a
// Pokémon with the Spore attack printed, played onto the Bench or to evolve, however many Amoonguss work; Queenly Reward's Grass
// Energy card is basic or Special; Burning Road works only for an Active Heatran-GX that came in from the Bench this turn, moving
// basic Fire Energy cards one at a time (as Arcanine's); Mermaid's Call takes a Misty's Favor card without a question (they're all
// the same card); Ancient Custom mutes every Tool on the opponent's Pokémon while it works, from anywhere in play; Emergency Exit
// counts Energy provided (a Double Colorless Energy is 2); Electric Swamp counts Lightning Energy cards (basic or Special) on the
// player's Pokémon in play, then moves basic Lightning Energy cards one at a time from their other Pokémon (as Burning Road); it's
// played onto the Bench from the hand, so it's a Pokémon played from the hand (Bursting Spores and the like see it); Perfection
// borrows the attacks of every Pokémon-GX and -EX on the Bench (TAG TEAMs too) and of each such card in the discard pile; Ominous
// Posture may Knock Out the Pokémon the damage counter goes to (as Damage Swap, agreed for Reuniclus); Peppy Pick and Snack Search
// can't be used with nothing they could take (the opponent's hand, the player's discard pile empty), and end the turn whatever the
// coin; Power Bind counts every Pokémon of the player's in play, the Active one too; Psychic Zone works from either player's Bench
// too; Secret Territory needs a Mesprit and an Azelf of Uxie's player in play (any of them, by name), every Weakness ×4 in every
// attack, both players'; Tag Transport needs a TAG TEAM Pokémon as the Active Pokémon and a Benched Pokémon (the player's pick);
// Dimension Breach is asked only with a Special Energy card on the opponent's Active Pokémon; Durable Blade puts only the Aegislash
// card into the hand (the Evolution cards under it are discarded with the rest: "it" read as the card), the opponent taking their
// Prize cards as usual; Avenging Aura's 80 is for the Active Pokémon only; Cellular Companions' 20 adds up, one for each Benched
// Zygarde, the Active Zygarde's own Ability not counting; Captivating Wink is asked as Erika's Perfume (the player may put down
// none), only with room on the opponent's Bench and a Basic Pokémon in their hand; Prowl's card is any card; Hurricane Charge asks
// for a Water Energy card, then a Lightning Energy card (basic or Special, each "may"), each to any of the player's Pokémon; Grind
// Up discards the Stadium whoever's it is (a ◇ Stadium too: an Ability isn't an Item or Supporter card), then up to 3 Fire and
// Metal Energy cards (basic or Special) from the hand go onto Haxorus; Ultra Conversion's Ultra Beast card is a Pokémon card with
// the mark; Counterattack works only while Slaking is the Active Pokémon, even as it's Knocked Out; Hearing needs a card in the
// deck; Drowsing puts its 6 damage counters on the opponent's Active Pokémon when Komala is still Asleep once the checkup's coin is
// flipped (whatever made it Asleep).
import { isBasicPokemon, isUltraBeast, lookupCard, type CardLibrary } from '../cards.js';
import { activeLock, energyPool, handLock, isSpecialEnergy, newInPlay, retireStadium, type InPlayPokemon, type PlayerState } from '../engine.js';
import { playedFromHand, type PowerChoiceSpec, type PowerEffect } from '../powers.js';
import { addLog, activeStadium, inPlayDef, openBenchSlot, pokemonName, stadiumInPlay, toDiscard } from '../status.js';
import { nextRandom, shuffle } from '../rng.js';
import { swapActive } from '../trainers.js';
import { BW1_POWERS } from './bw1-powers.js';
import { moveTyped } from './bw6-powers.js';
import { ABILITY, energyCardOf, onlyActive, targetOf } from './common.js';
import { EX11_POWERS } from './ex11-powers.js';
import { benchedFromHand } from './sm10-powers.js';
import { SM6_POWERS } from './sm6-powers.js';
import { SM7_POWERS } from './sm7-powers.js';
import { XY12_POWERS } from './xy12-powers.js';
import { XY7_POWERS } from './xy7-powers.js';
import { XY9_POWERS } from './xy9-powers.js';

/** Energy cards of `type` (basic or Special) among the cards. */
const typedIn = (cards: CardLibrary, pile: readonly { defId: string }[], type: Parameters<typeof energyCardOf>[2]) => pile.filter((c) => lookupCard(cards, c.defId).kind === 'energy' && energyCardOf(cards, c as never, type));

/** Electric Swamp: the Lightning Energy cards (basic or Special) on the player's Pokémon in play. */
const lightningInPlay = (cards: CardLibrary, me: Pick<PlayerState, 'active' | 'bench'>) => [me.active, ...me.bench].reduce((n, p) => n + (p ? p.energy.filter((e) => !e.provides && energyCardOf(cards, e, 'lightning')).length : 0), 0);

/** Basic Lightning Energy cards on the player's Pokémon other than `p` (what Electric Swamp's move can take). */
const otherBasicLightning = (cards: CardLibrary, me: Pick<PlayerState, 'active' | 'bench'>, p: InPlayPokemon) =>
  [me.active, ...me.bench].some((q) => q && q !== p && q.energy.some((e) => { const d = lookupCard(cards, e.defId); return !e.provides && d.kind === 'energy' && d.basic !== false && d.energyType === 'lightning'; }));

/** "Your turn ends": Peppy Pick, Snack Search. */
const endsTurn = (ctx: { state: { endTurnNow?: boolean } }) => (ctx.state.endTurnNow = true);

const MISTYS_FAVOR = /^Misty[’']s Favor$/;

/** Burning Road: as Arcanine's (Steam Siege), its reasons in Heatran-GX's name. */
const ARCANINE = XY12_POWERS['xy12-18']!;

/** Ominous Posture: Damage Swap (Black & White Reuniclus), once a turn and 1 damage counter (no question of how many). */
const DAMAGE_SWAP = BW1_POWERS['bw1-57']!;

export const SM11_POWERS: Record<string, PowerEffect> = {
  // Sewaddle, Swadloon – Swaddling Leaves: 10 (30) less damage from attacks, after Weakness and Resistance. Crustle – Shell Armor: 30.
  'sm11-7': { ...ABILITY, damageReduction: 10 },
  'sm11-8': { ...ABILITY, damageReduction: 30 },
  'sm11-11': { ...ABILITY, damageReduction: 30 },

  // Leavanny – Blanket Weaver: the player's Grass Pokémon take 40 less from the opponent's attacks (only 1 Blanket Weaver).
  'sm11-9': { ...ABILITY, typeWall: { type: 'grass', amount: 40, once: true } },

  // Amoonguss – Bursting Spores: a Pokémon with the Spore attack played from the hand, the opponent's Active Pokémon may be left
  // Asleep and Poisoned (powers.ts' playedFromHand).
  'smp-SM202': { ...ABILITY, burstingSpores: true },

  // Tsareena – Queenly Reward: once a turn, a Grass Energy card from the discard pile to the Active Pokémon.
  'sm11-19': {
    ...ABILITY,
    oncePerTurn: true,
    blocked: (s) => (!s.me.active ? 'You have no Active Pokémon' : typedIn(s.cards, s.me.discard, 'grass').length ? null : 'You have no Grass Energy cards in your discard pile'),
    use: (ctx) => ctx.pend({ kind: 'attachFromDiscard', source: 'Queenly Reward', count: 1, target: 'active', type: 'grass', typedCards: true }),
  },

  // Heatran-GX – Burning Road: as Arcanine's, once a turn, having come in from the Bench this turn.
  'sm11-25': { ...ARCANINE, blocked: (s) => ARCANINE.blocked!(s)?.replace('Arcanine', 'Heatran-GX') ?? null },

  // Lapras – Mermaid's Call: once a turn, a Misty's Favor card from the discard pile into the hand.
  'sm11-36': {
    ...ABILITY,
    oncePerTurn: true,
    blocked: (s) => (s.me.discard.some((c) => MISTYS_FAVOR.test(lookupCard(s.cards, c.defId).name)) ? null : "You have no Misty's Favor cards in your discard pile"),
    use(ctx) {
      const card = ctx.me.discard.find((c) => MISTYS_FAVOR.test(lookupCard(ctx.state.cards, c.defId).name));
      if (!card) return;
      ctx.me.discard = ctx.me.discard.filter((c) => c !== card);
      ctx.me.hand.push(card);
      ctx.log("Mermaid's Call: put Misty's Favor into the hand.");
    },
  },

  // Carracosta – Ancient Custom: the opponent's Pokémon Tools have no effect (refreshHideout).
  'sm11-45': { ...ABILITY, ancientCustom: true },

  // Keldeo-GX – Pure Heart: the opponent's Pokémon-GX and Pokémon-EX's attacks do nothing to it (as Luminous Barrier).
  'sm11-47': { ...ABILITY, guardFrom: 'gxOrEX' },

  // Golisopod – Emergency Exit: no Retreat Cost with 2 Energy or fewer attached.
  'sm11-51': { ...ABILITY, retreatChange: (pokemon, cards) => (energyPool(pokemon, cards).length <= 2 ? -99 : 0) },

  // Magnezone – Double Type: Lightning and Metal while in play.
  'sm11-60': { ...XY7_POWERS['xy7-35']!, alwaysTypes: ['lightning', 'metal'] },

  // Eelektross – Electric Swamp: once a turn, from the hand with 4 or more Lightning Energy cards in play, onto the Bench; then
  // Lightning Energy may move to it from the player's other Pokémon.
  'sm11-66': {
    ...ABILITY,
    fromZone: 'hand',
    blockedFrom(s) {
      if (lightningInPlay(s.cards, s.me) < 4) return 'You need at least 4 Lightning Energy cards in play';
      if (openBenchSlot(s.me, s.cards, s.stadium) < 0) return 'Your Bench is full';
      return handLock(lookupCard(s.cards, s.card.defId), s.me as Partial<PlayerState>, s.turn);
    },
    useFrom(ctx) {
      const slot = openBenchSlot(ctx.me, ctx.state.cards, activeStadium(ctx.state)?.card);
      if (slot < 0 || lightningInPlay(ctx.state.cards, ctx.me) < 4) return;
      ctx.me.hand = ctx.me.hand.filter((c) => c !== ctx.card);
      const p = newInPlay(ctx.card, ctx.state.turn);
      ctx.me.bench[slot] = p;
      ctx.log(`Electric Swamp: put ${pokemonName(ctx.state, p)} onto the Bench.`);
      playedFromHand(ctx.state, ctx.me, p);
      if (otherBasicLightning(ctx.state.cards, ctx.me, p)) {
        const choice = { player: ctx.me.id, source: 'Electric Swamp', kind: 'moveAttached' as const, target: slot, type: 'lightning' as const };
        if (ctx.state.pendingChoice) (ctx.state.queuedChoices ??= []).push(choice);
        else ctx.pend(choice);
      }
    },
  },

  // Mewtwo & Mew-GX – Perfection: the attacks of its player's Benched Pokémon-GX and -EX and those in the discard pile (usableAttacks).
  'sm11-71': { ...ABILITY, perfection: true },

  // Jynx – Ominous Posture: once a turn, a damage counter from one of the player's Pokémon to another.
  'sm11-76': {
    ...DAMAGE_SWAP,
    oncePerTurn: true,
    choices: (s, c) => DAMAGE_SWAP.choices!(s, c).filter((spec: PowerChoiceSpec) => spec.field !== 'counters'),
  },

  // Wynaut – Peppy Pick: once a turn, a coin; heads, a random card from the opponent's hand shown and shuffled into their deck. Then the turn ends.
  'sm11-77': {
    ...ABILITY,
    oncePerTurn: true,
    blocked: (s) => (s.counts.oppHand ? null : "Your opponent's hand is empty"),
    use(ctx) {
      endsTurn(ctx);
      if (!ctx.flip() || !ctx.opp.hand.length) return ctx.log('Peppy Pick did nothing.');
      const [r, next] = nextRandom(ctx.state.rngState);
      ctx.state.rngState = next;
      const card = ctx.opp.hand[Math.floor(r * ctx.opp.hand.length)]!;
      ctx.opp.hand = ctx.opp.hand.filter((c) => c !== card);
      [ctx.opp.deck, ctx.state.rngState] = shuffle([...ctx.opp.deck, card], ctx.state.rngState);
      ctx.log(`Peppy Pick: your opponent showed ${lookupCard(ctx.state.cards, card.defId).name} and shuffled it into their deck.`);
    },
  },

  // Latios-GX – Power Bind: it can't attack with 4 or fewer Pokémon of its player's in play.
  'sm11-78': { ...ABILITY, attackBlocked: (s) => ([s.attacker, ...s.ownBench].filter(Boolean).length <= 4 ? 'Power Bind: you have 4 or fewer Pokémon in play' : null) },

  // Jirachi-GX – Psychic Zone: no Psychic Weakness for any Pokémon (attacks.ts).
  'sm11-79': { ...ABILITY, psychicZone: true },

  // Drifblim – Tag Transport: once a turn, the player's Active TAG TEAM Pokémon switched with a Benched Pokémon.
  'sm11-81': {
    ...ABILITY,
    oncePerTurn: true,
    blocked(s) {
      if (!s.me.active || !inPlayDef(s.cards, s.me.active).tagTeam) return 'Your Active Pokémon is not a TAG TEAM Pokémon';
      if (!s.me.bench.some(Boolean)) return 'You have no Benched Pokémon';
      return activeLock(s.me, [s.me, s.opp], s.cards);
    },
    choices: (s) => [{ kind: 'ownPokemon', field: 'to', options: s.me.bench.flatMap((p, i) => (p ? [i] : [])), prompt: 'Tag Transport: choose a Benched Pokémon to switch with your Active TAG TEAM Pokémon' }],
    use(ctx) {
      const slot = ctx.choices.to;
      if (typeof slot === 'number' && ctx.me.bench[slot]) swapActive(ctx.state, ctx.me, slot);
    },
  },

  // Uxie – Secret Territory: with its player's Mesprit and Azelf in play, every Weakness is ×4 (attacks.ts).
  'sm11-83': { ...ABILITY, secretTerritory: true },

  // Giratina – Dimension Breach: put onto the Bench from the hand, a Special Energy card may be discarded from the opponent's Active Pokémon.
  'sm11-86': {
    ...ABILITY,
    onPlayFromHand(state, owner, pokemon) {
      const opp = Object.values(state.players).find((p) => p !== owner)!;
      if (!benchedFromHand(owner, pokemon) || !opp.active?.energy.some((e) => !e.provides && isSpecialEnergy(state.cards, e))) return;
      state.pendingChoice = { player: owner.id, source: 'Dimension Breach', kind: 'mayUse', power: 'dimensionBreach', target: targetOf(owner, pokemon) };
    },
  },

  // Aegislash – Durable Blade: Knocked Out by the opponent's attack's damage, its card goes into the hand (resolveKnockouts).
  'sm11-95': { ...ABILITY, durableBlade: true },

  // Aerodactyl-GX – Primal Winds: as Nervous Seed (as the Active Pokémon, the opponent's Basic Pokémon's attacks 1 Colorless more).
  'sm11-106': XY9_POWERS['xy9-65']!,

  // Garchomp – Avenging Aura: while its player has more Prize cards left, its attacks do 80 more to the Active Pokémon.
  'sm11-114': { ...ABILITY, avengingAura: 80 },

  // Lucario – Tag Coach: the player's TAG TEAM Pokémon take 20 less from the opponent's attacks, for each.
  'sm11-117': { ...ABILITY, typeWall: { tagTeam: true, amount: 20 } },

  // Zygarde – Cellular Companions: from the Bench, the player's Zygarde and Zygarde-GX do 20 more to the Active Pokémon.
  'sm11-124': { ...ABILITY, allyMore: { amount: 20, only: ['Zygarde', 'Zygarde-GX'], benchedOnly: true } },

  // Weavile-GX – Shadow Connection: a basic Darkness Energy from one of the player's Pokémon to another, as often as they like.
  'sm11-132': moveTyped('darkness', 'basic Darkness', true),

  // Mawile-GX – Captivating Wink: put onto the Bench from the hand, any Basic Pokémon in the opponent's hand may go onto their Bench.
  'sm11-141': {
    ...ABILITY,
    onPlayFromHand(state, owner, pokemon) {
      const opp = Object.values(state.players).find((p) => p !== owner)!;
      if (!benchedFromHand(owner, pokemon) || openBenchSlot(opp, state.cards, activeStadium(state)?.card) < 0) return;
      if (!opp.hand.some((c) => { const d = lookupCard(state.cards, c.defId); return isBasicPokemon(d); })) return;
      state.pendingChoice = { player: owner.id, source: 'Captivating Wink', kind: 'oppHandBasics' };
    },
  },

  // Whimsicott – Prowl: as EX Delta Species Persian's (evolving from the hand, any card from the deck into the hand).
  'sm11-144': { ...EX11_POWERS['ex11-50']!, ...ABILITY },

  // Dratini – Aqua Lift: as Lombre's (no Retreat Cost with Water Energy attached).
  'sm11-148': SM7_POWERS['sm7-37']!,

  // Dragonite – Hurricane Charge: once a turn, a Water Energy card, a Lightning Energy card, or 1 of each from the hand, to the player's Pokémon.
  'sm11-151': {
    ...ABILITY,
    oncePerTurn: true,
    blocked: (s) => (typedIn(s.cards, s.me.hand, 'water').length || typedIn(s.cards, s.me.hand, 'lightning').length ? null : 'You have no Water or Lightning Energy cards in your hand'),
    use(ctx) {
      const asks = (['water', 'lightning'] as const).filter((t) => typedIn(ctx.state.cards, ctx.me.hand, t).length).map((t) => ({ player: ctx.me.id, source: 'Hurricane Charge', kind: 'attachFromHand' as const, types: [t], count: 1, anyTarget: true }));
      ctx.pend(asks[0]!);
      if (asks[1]) (ctx.state.queuedChoices ??= []).push(asks[1]);
    },
  },

  // Axew – Unnerve: as Pyroar's (the opponent's Item and Supporter cards do nothing to it).
  'sm11-154': SM6_POWERS['sm6-19']!,

  // Haxorus – Grind Up: once a turn, the Stadium in play discarded; then up to 3 Fire and Metal Energy cards from the hand onto it.
  'sm11-156': {
    ...ABILITY,
    oncePerTurn: true,
    blocked: (s) => (s.stadiumCard ? null : 'There is no Stadium card in play'),
    use(ctx) {
      if (!stadiumInPlay(ctx.state)) return;
      retireStadium(ctx.state);
      if (stadiumInPlay(ctx.state)) return;
      ctx.log('Grind Up: discarded the Stadium.');
      if (typedIn(ctx.state.cards, ctx.me.hand, 'fire').length || typedIn(ctx.state.cards, ctx.me.hand, 'metal').length) ctx.pend({ kind: 'attachFromHand', source: 'Grind Up', types: ['fire', 'metal'], count: 3, target: ctx.sourceTarget });
    },
  },

  // Naganadel-GX – Ultra Conversion: once a turn, an Ultra Beast card discarded from the hand; then 3 cards drawn.
  'sm11-160': {
    ...ABILITY,
    oncePerTurn: true,
    blocked: (s) => (s.me.hand.some((c) => isUltraBeast(lookupCard(s.cards, c.defId))) ? null : 'You have no Ultra Beast cards in your hand'),
    choices: (s) => [{ kind: 'handCard', field: 'cardUid', options: s.me.hand.filter((c) => isUltraBeast(lookupCard(s.cards, c.defId))), prompt: 'Ultra Conversion: choose an Ultra Beast card to discard' }],
    use(ctx) {
      const card = ctx.me.hand.find((c) => c.uid === ctx.choices.cardUid && isUltraBeast(lookupCard(ctx.state.cards, c.defId)));
      if (!card) return;
      ctx.me.hand = ctx.me.hand.filter((c) => c !== card);
      toDiscard(ctx.me, card);
      const drawn = ctx.me.deck.splice(0, 3);
      ctx.me.hand.push(...drawn);
      ctx.log(`Ultra Conversion: discarded ${lookupCard(ctx.state.cards, card.defId).name} and drew ${drawn.length} card${drawn.length === 1 ? '' : 's'}.`);
    },
  },

  // Slaking – Counterattack: as the Active Pokémon, damaged by the opponent's attack, 4 damage counters on the Attacking Pokémon.
  'sm11-170': {
    ...ABILITY,
    onAttackDamage(ctx, pokemon) {
      if (ctx.opp.active !== pokemon) return;
      ctx.attacker.damage += 40;
      ctx.log(`Counterattack put 4 damage counters on ${ctx.attackerDef.name}.`, ctx.opp.id);
    },
  },

  // Bibarel – Unaware: the opponent's attacks do nothing to it but damage (as Crystal Body).
  'sm11-172': { ...ABILITY, crystalBody: true },

  // Munchlax – Snack Search: once a turn, a coin; heads, a card from the discard pile on top of the deck. Then the turn ends.
  'sm11-173': {
    ...ABILITY,
    oncePerTurn: true,
    blocked: (s) => (s.me.discard.length ? null : 'Your discard pile is empty'),
    use(ctx) {
      endsTurn(ctx);
      if (!ctx.flip()) return ctx.log('Snack Search did nothing.');
      ctx.pend({ kind: 'discardToDeck', source: 'Snack Search', count: 1, of: 1, filter: 'any', toTop: true });
    },
  },

  // Audino – Hearing: once a turn, as the Active Pokémon, a card drawn.
  'sm11-177': {
    ...ABILITY,
    oncePerTurn: true,
    blocked: (s) => onlyActive(s, 'Audino') ?? (s.counts.deck ? null : 'Your deck is empty'),
    use(ctx) {
      ctx.me.hand.push(...ctx.me.deck.splice(0, 1));
      ctx.log('Hearing: drew a card.');
    },
  },

  // Komala – Drowsing: still Asleep once the Special Conditions are checked between turns, 6 damage counters on the opponent's Active Pokémon.
  'sm11-185': {
    ...ABILITY,
    checkup(state, owner, pokemon, opp) {
      if (owner.active !== pokemon || pokemon.condition !== 'asleep' || !opp.active) return;
      opp.active.damage += 60;
      addLog(state, `Drowsing: 6 damage counters on ${pokemonName(state, opp.active)}.`, owner.id);
    },
  },
};
