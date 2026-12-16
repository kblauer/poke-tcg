// Cosmic Eclipse (sm12) Abilities, by card id. Every Ability is a kind of its own (agreed: ABILITY).
// From older cards: Seasonal Blessings plays as Night Sight, Snowed In as Shell Shield (`benchImmuneAll`), Double Type as XY's
// (`alwaysTypes`), Unaware as First Law (`crystalBody`), Bulldoze as Smooth Over, Solid Shell as Armor (30 less), Carry and Run as
// Retreat Aid with 2, Disk Reload as Abyssal Hand, Boiling Blood as Drifting Balloon's `costLess`, Ultra Burst as Airhead's
// `attackBlocked`, Spiritborne Evolution as Pupate's search (evolveFromDeck), Grim Marking and Arf Arf Bark as Aftermath and
// Little Grudge (onKnockedOutByAttack, a question between turns), Shining Vine as Red Signal (oppBenchPick's 'gust').
// New rules: Swaying Strangle (poisonBarred), Power Cheer, Speed Cheer and Vitality Cheer (attacks.ts, attackError, refreshHideout;
// only 1 of each), Beast Boost and Dusty Defense, Armor of the Sunne, Smug Face (guardFrom 'smugFace') in attacks.ts, Shadow Box
// (garbotoxinStops), Obnoxious Whirring (as Mysterious Buzz, the user's, 2026-12-16: every effect of the opponent's Supporter
// cards on it undone, sm8-trainers.ts' withTrainerGuard, and their questions skip it, withoutProof), Fighter's Roar (evolveError), Blow-Away Bomb (Roxie,
// sm12-trainers.ts), Blessing of the Moone (attachCard's `names`).
// From the text (to confirm with the user): Shining Vine is once a turn for each Pokémon with it, for a Grass Energy card (basic
// or Special) attached from the hand by any means while it's the Active Pokémon on its player's turn; Scatter flips at the end of
// the opponent's turn (the Pokémon Checkup after it), the cards shuffled into the deck; Call Signal Knocks Phione's… Magneton Out
// once the search is asked, whatever it finds (the deck was searched), no Prize card question asked but the usual ones; Whirlpool
// Suction's switch is the opponent's pick, then Phione goes to the bottom of the deck with its cards discarded; Spiritborne
// Evolution's 3 cards are discarded first (the player's pick), then the evolving card is found (the usual limits for evolving:
// not on the first turn nor a Pokémon put into play this turn, as Pupate's); Flaming Shot's 2 damage counters go on one Pokémon;
// Dance of Tribute reads a Pokémon of the player's Knocked Out (any way) during the opponent's last turn, 1 a turn whichever
// Oricorio-GX; Blessing of the Moone's Energy cards are any Energy cards, each to a Solgaleo or Lunala clicked; Violent Appetite's
// Pokémon is any Pokémon card; Growing Up and Sleepy Voice end the turn whatever the coin (as Excitable Draw); Scampering Tail
// moves the card unseen; Explosive Fire Dance attaches any of the basic Energy cards among the top 8, one at a time, the rest
// shuffled back; Flower Picking and Arf Arf Bark's "may" are taken whenever they can do something (no question asked); Blinking
// Lights logs the top card for the player (the log is shared: the opponent sees it too).
import { isPokemonCard, isPokemonGX, lookupCard, namesMatch, type CardLibrary } from '../cards.js';
import { afflictBetweenTurns, evolvesOnto, opponentOf, type InPlayPokemon, type PlayerState } from '../engine.js';
import { pokemonAt, type PowerEffect, type PowerSituation } from '../powers.js';
import { shuffle } from '../rng.js';
import { addLog, cardsOf, evolvedFromHand, flipCoin, inPlayDef, pokemonName, toDiscard, opponentsLastTurn } from '../status.js';
import { ABILITY, energyCardOf, inPlay, onlyBenched, targetOf } from './common.js';
import { BW8_POWERS } from './bw8-powers.js';
import { SM7_POWERS } from './sm7-powers.js';
import { XY8_POWERS } from './xy8-powers.js';

/** A Pokémon-GX or Pokémon-EX. */
const gxOrEX = (cards: CardLibrary, p: InPlayPokemon) => isPokemonGX(inPlayDef(cards, p)) || !!inPlayDef(cards, p).pokemonEX;

/** Once a turn whichever card has it (Dance of Tribute): its name in the player's `powerTurns`. */
const usedThisTurn = (s: PowerSituation, name: string) => ((s.me.powerTurns?.[name] ?? -1) >= s.turn ? `You can't use more than 1 ${name} Ability each turn` : null);

/** Heal `amount` from each of the player's damaged Pokémon. */
function healEach(owner: PlayerState, amount: number, log: (t: string) => void, state: Parameters<typeof pokemonName>[0], name: string) {
  for (const p of inPlay(owner)) {
    const healed = Math.min(amount, p.damage);
    if (!healed) continue;
    p.damage -= healed;
    log(`${name}: healed ${healed} damage from ${pokemonName(state, p)}.`);
  }
}

/** Fire Energy cards (basic or Special) in the hand (Flaming Shot). */
const fireInHand = (s: Pick<PowerSituation, 'me' | 'cards'>) => s.me.hand.filter((c) => lookupCard(s.cards, c.defId).kind === 'energy' && energyCardOf(s.cards, c, 'fire'));
/** Pokémon cards in the hand (Violent Appetite). */
const pokemonInHand = (s: Pick<PowerSituation, 'me' | 'cards'>) => s.me.hand.filter((c) => isPokemonCard(lookupCard(s.cards, c.defId)));

/** Flower Picking: `n` random cards from the opponent's hand shuffled into their deck, as the Pokémon evolves from the hand. */
const flowerPicking = (n: number): PowerEffect => ({
  ...ABILITY,
  onPlayFromHand(state, owner, pokemon) {
    if (!evolvedFromHand(pokemon)) return;
    const opp = state.players[opponentOf(state, owner.id)]!;
    if (!opp.hand.length) return;
    let gone: typeof opp.hand = [];
    for (let i = 0; i < n && opp.hand.length; i++) {
      const [picked, rng] = shuffle(opp.hand, state.rngState);
      state.rngState = rng;
      const card = picked[0]!;
      opp.hand = opp.hand.filter((c) => c !== card);
      gone = [...gone, card];
    }
    [opp.deck, state.rngState] = shuffle([...opp.deck, ...gone], state.rngState);
    addLog(state, `Flower Picking: ${gone.map((c) => lookupCard(state.cards, c.defId).name).join(', ')} shuffled from the hand into the deck.`, opp.id);
  },
});

/** Growing Up, Sleepy Voice: once a turn, a coin; then the turn ends. */
const coinThenEnd = (heads: (ctx: Parameters<NonNullable<PowerEffect['use']>>[0]) => void, name: string): PowerEffect => ({
  ...ABILITY,
  oncePerTurn: true,
  use(ctx) {
    ctx.state.endTurnNow = true;
    if (!ctx.flip()) return ctx.log(`${name} did nothing.`);
    heads(ctx);
  },
});

const FRAGRANT_FLOWER_GARDEN: PowerEffect = {
  ...ABILITY,
  oncePerTurn: true,
  blocked: (s) => (inPlay(s.me).some((p) => p.damage > 0) ? null : 'None of your Pokémon has any damage'),
  use: (ctx) => healEach(ctx.me, 30, ctx.log, ctx.state, 'Fragrant Flower Garden'),
};

const BLOW_AWAY_BOMB: PowerEffect = { ...ABILITY, blowAwayBomb: true };

export const SM12_POWERS: Record<string, PowerEffect> = {
  // Venusaur & Snivy-GX – Shining Vine: once a turn, as the Active Pokémon, a Grass Energy card attached to it from the hand lets
  // the player switch one of the opponent's Benched Pokémon with their Active Pokémon (as Red Signal).
  'sm12-1': {
    ...ABILITY,
    onEnergyFromHand(state, owner, pokemon, target, energy) {
      const key = `Shining Vine:${pokemon.card.uid}`;
      const opp = state.players[opponentOf(state, owner.id)]!;
      if (target !== 'active' || state.currentPlayer !== owner.id || (owner.powerTurns?.[key] ?? -1) >= state.turn || !energyCardOf(state.cards, energy, 'grass') || !opp.active || !opp.bench.some(Boolean)) return;
      owner.powerTurns = { ...owner.powerTurns, [key]: state.turn };
      const choice = { player: owner.id, source: 'Shining Vine', kind: 'oppBenchPick' as const, purpose: 'gust' as const, optional: true };
      if (state.pendingChoice) (state.queuedChoices ??= []).push(choice);
      else state.pendingChoice = choice;
    },
  },

  // Vileplume-GX – Fragrant Flower Garden: once a turn, 30 healed from each of the player's Pokémon.
  'sm12-4': FRAGRANT_FLOWER_GARDEN,
  'sm12-211': FRAGRANT_FLOWER_GARDEN,

  // Cradily – Swaying Strangle: the opponent's Pokémon with a Special Condition can't retreat (poisonBarred).
  'sm12-11': { ...ABILITY, swayingStrangle: true },

  // Sawsbuck – Seasonal Blessings: as Night Sight.
  'sm12-16': BW8_POWERS['bw8-55']!,

  // Buzzwole – Beast Boost: 20 more for each Prize card taken (attacks.ts).
  'sm12-21': { ...ABILITY, beastBoost: true },

  // Flareon – Power Cheer; Vaporeon – Vitality Cheer; Jolteon – Speed Cheer.
  'sm12-25': { ...ABILITY, powerCheer: true },
  'sm12-42': { ...ABILITY, vitalityCheer: true },
  'sm12-70': { ...ABILITY, speedCheer: true },

  // Victini – Victory Heal: once a turn, 20 healed from one of the Benched Pokémon.
  'sm12-30': {
    ...ABILITY,
    oncePerTurn: true,
    blocked: (s) => (s.me.bench.some((p) => p && p.damage > 0) ? null : 'None of your Benched Pokémon has any damage'),
    choices: (s) => [{ kind: 'ownPokemon', field: 'to', options: s.me.bench.flatMap((p, i) => (p && p.damage > 0 ? [i] : [])), prompt: 'Victory Heal: heal 20 damage from which of your Benched Pokémon?' }],
    use(ctx) {
      const p = ctx.choices.to === undefined || ctx.choices.to === 'active' ? null : ctx.me.bench[ctx.choices.to];
      if (!p) return;
      const healed = Math.min(20, p.damage);
      p.damage -= healed;
      ctx.log(`Victory Heal: healed ${healed} damage from ${pokemonName(ctx.state, p)}.`);
    },
  },

  // Emboar – Explosive Fire Dance: evolving from the hand, any basic Energy cards among the top 8 attached as the player likes.
  'sm12-33': {
    ...ABILITY,
    onPlayFromHand(state, owner, pokemon) {
      if (!evolvedFromHand(pokemon) || !owner.deck.length) return;
      const top = owner.deck.slice(0, 8);
      const choice = { player: owner.id, source: 'Explosive Fire Dance', kind: 'pickFromTop' as const, looked: top.map((c) => c.uid), take: top.length, basicEnergy: true, anyTarget: true };
      if (state.pendingChoice) (state.queuedChoices ??= []).push(choice);
      else state.pendingChoice = choice;
    },
  },

  // Volcarona-GX – Flaming Shot: once a turn, a Fire Energy card discarded from the hand, 2 damage counters on one of the opponent's Pokémon.
  'sm12-35': {
    ...ABILITY,
    oncePerTurn: true,
    blocked: (s) => (fireInHand(s).length ? null : 'You have no Fire Energy cards in your hand'),
    choices: (s) => [{ kind: 'handCard', field: 'cardUid', options: fireInHand(s), prompt: 'Flaming Shot: choose a Fire Energy card to discard' }],
    use(ctx) {
      const card = ctx.me.hand.find((c) => c.uid === ctx.choices.cardUid);
      if (!card) return;
      ctx.me.hand = ctx.me.hand.filter((c) => c !== card);
      toDiscard(ctx.me, card);
      ctx.log(`Flaming Shot: discarded ${lookupCard(ctx.state.cards, card.defId).name}.`);
      if (inPlay(ctx.opp).length) ctx.pend({ kind: 'placeCounters', source: 'Flaming Shot', count: 2, active: true, together: true, abilityBy: ctx.me.id });
    },
  },

  // Alolan Vulpix – Snowed In: as Shell Shield.
  'sm12-39': { ...ABILITY, benchImmuneAll: true },

  // Phione – Whirlpool Suction: once a turn, on the Bench, the opponent switches their Active Pokémon; then its cards are
  // discarded and it goes to the bottom of the deck.
  'sm12-57': {
    ...ABILITY,
    oncePerTurn: true,
    blocked: (s) => onlyBenched(s, 'Phione') ?? (s.opp.bench.some(Boolean) ? null : 'Your opponent has no Benched Pokémon'),
    use(ctx) {
      (ctx.state.queuedChoices ??= []).push({ player: ctx.opp.id, source: 'Whirlpool Suction', kind: 'switchIn' });
      const slot = ctx.sourceTarget;
      if (slot === 'active') return;
      const p = ctx.me.bench[slot];
      if (!p) return;
      toDiscard(ctx.me, ...cardsOf(p).filter((c) => c !== p.card));
      ctx.me.deck.push(p.card);
      ctx.me.bench[slot] = null;
      ctx.log('Whirlpool Suction: Phione went to the bottom of the deck, its cards discarded.');
    },
  },

  // Wishiwashi – Scatter: at the end of the opponent's turn, with damage counters, a coin; tails, it and its cards are shuffled into the deck.
  'sm12-62': {
    ...ABILITY,
    checkup(state, owner, pokemon) {
      if (state.currentPlayer === owner.id || !pokemon.damage) return;
      const heads = flipCoin(state, 'Scatter', owner.id);
      if (heads) return;
      const t = targetOf(owner, pokemon);
      const cards = cardsOf(pokemon).map(({ provides: _p, converted: _c, windless: _w, ...c }) => c);
      if (t === 'active') owner.active = null;
      else if (t >= 0) owner.bench[t] = null;
      else return;
      [owner.deck, state.rngState] = shuffle([...owner.deck, ...cards], state.rngState);
      addLog(state, `Scatter: ${lookupCard(state.cards, pokemon.card.defId).name} and its cards were shuffled into the deck.`, owner.id);
    },
  },

  // Magneton – Call Signal: once a turn, up to 3 Supporter cards from the deck, shown; then it's Knocked Out.
  'sm12-69': {
    ...ABILITY,
    oncePerTurn: true,
    blocked: (s) => (s.counts.deck ? null : 'Your deck is empty'),
    use(ctx) {
      ctx.pend({ kind: 'pickFromDeck', source: 'Call Signal', filter: 'supporter', count: 3, optional: true, reveal: true });
      ctx.source.damage = Math.max(ctx.source.damage, inPlayDef(ctx.state.cards, ctx.source).hp);
      ctx.log(`Call Signal: ${pokemonName(ctx.state, ctx.source)} is Knocked Out.`);
    },
  },

  // Lanturn – Blinking Lights: any number of times, the top card of the opponent's deck looked at.
  'sm12-72': {
    ...ABILITY,
    blocked: (s) => (s.counts.oppDeck ? null : "Your opponent's deck is empty"),
    use(ctx) {
      const top = ctx.opp.deck[0];
      if (top) ctx.log(`Blinking Lights: the top card of your opponent's deck is ${lookupCard(ctx.state.cards, top.defId).name}.`);
    },
  },

  // Koffing, Weezing – Blow-Away Bomb: discarded by Roxie (sm12-trainers.ts).
  'sm12-76': BLOW_AWAY_BOMB,
  'sm12-77': BLOW_AWAY_BOMB,

  // Gallade – Double Type: Psychic and Fighting.
  'sm12-82': { ...ABILITY, alwaysTypes: ['psychic', 'fighting'] },

  // Duskull – Spiritborne Evolution: once a turn, 3 cards discarded from the hand, then a card that evolves from it put onto it.
  'sm12-83': {
    ...ABILITY,
    oncePerTurn: true,
    blocked(s) {
      const source = pokemonAt(s.me, s.source)!;
      if (s.me.hand.length < 3) return 'You need 3 cards in your hand to discard';
      if (s.turn <= 2) return "You can't evolve a Pokémon during your first turn";
      if (source.playedTurn === s.turn) return `${inPlayDef(s.cards, source).name} was put into play or evolved this turn`;
      return s.counts.deck ? null : 'Your deck is empty';
    },
    use(ctx) {
      ctx.pend({ kind: 'discardFromHand', source: 'Spiritborne Evolution', count: 3 });
      const current = lookupCard(ctx.state.cards, ctx.source.card.defId);
      const names = [...new Set(ctx.me.deck.map((c) => lookupCard(ctx.state.cards, c.defId)).filter((d) => d.kind === 'pokemon' && !d.trainerText && evolvesOnto(d, current)).map((d) => d.name))];
      if (names.length) (ctx.state.queuedChoices ??= []).push({ player: ctx.me.id, source: 'Spiritborne Evolution', kind: 'evolveFromDeck', target: ctx.sourceTarget, names, optional: true });
      else {
        ctx.log(`Nothing in the deck evolves from ${current.name}.`);
        [ctx.me.deck, ctx.state.rngState] = shuffle(ctx.me.deck, ctx.state.rngState);
      }
    },
  },

  // Dusknoir – Grim Marking: Knocked Out as the Active Pokémon by the opponent's attack's damage, 4 damage counters on the
  // opponent's Pokémon as the player likes (asked between turns).
  'sm12-85': {
    ...ABILITY,
    onKnockedOutByAttack(state, owner, pokemon, taker) {
      if (owner.active !== pokemon || !inPlay(taker).length) return;
      (state.queuedChoices ??= []).push({ player: owner.id, source: 'Grim Marking', kind: 'placeCounters', count: 4, active: true, betweenTurns: true, abilityBy: owner.id });
    },
  },

  // Oricorio-GX – Dance of Tribute: once a turn (1 whichever Oricorio-GX), with a Pokémon Knocked Out during the opponent's last turn, 3 cards drawn.
  'sm12-95': {
    ...ABILITY,
    oncePerTurn: true,
    blocked: (s) => usedThisTurn(s, 'Dance of Tribute') ?? (s.me.knockedOutTurn === opponentsLastTurn(s.turn, s.opp.lastTurnPlayed) ? null : "None of your Pokémon were Knocked Out during your opponent's last turn"),
    use(ctx) {
      ctx.me.powerTurns = { ...ctx.me.powerTurns, 'Dance of Tribute': ctx.state.turn };
      const drawn = ctx.me.deck.splice(0, 3);
      ctx.me.hand.push(...drawn);
      ctx.log(`Dance of Tribute: drew ${drawn.length} card${drawn.length === 1 ? '' : 's'}.`);
    },
  },

  // Mimikyu – Shadow Box: Pokémon-GX with damage counters have no Abilities (garbotoxinStops).
  'sm12-97': { ...ABILITY, shadowBox: true },

  // Cosmog – Unaware: as First Law.
  'sm12-100': { ...ABILITY, crystalBody: true },

  // Lunala – Blessing of the Moone: once a turn, with Solgaleo in play, up to 2 Energy cards from the deck to the player's Solgaleo or Lunala.
  'sm12-102': {
    ...ABILITY,
    oncePerTurn: true,
    blocked: (s) => (!inPlay(s.me).some((p) => namesMatch(inPlayDef(s.cards, p).name, 'Solgaleo')) ? 'You have no Solgaleo in play' : s.counts.deck ? null : 'Your deck is empty'),
    use: (ctx) => ctx.pend({ kind: 'pickFromDeck', source: 'Blessing of the Moone', filter: 'energy', count: 2, optional: true, attach: true, attachOnly: { names: ['Solgaleo', 'Lunala'] } }),
  },

  // Vibrava – Obnoxious Whirring: the opponent's Supporter cards do nothing to it (withTrainerGuard, withoutProof).
  'sm12-109': { ...ABILITY, obnoxiousWhirring: true },

  // Flygon-GX – Dusty Defense: as the Active Pokémon, its player's Pokémon take 30 less (attacks.ts).
  'sm12-110': { ...ABILITY, dustyDefense: true },

  // Seismitoad – Bulldoze: as Smooth Over.
  'sm12-117': SM7_POWERS['sm7-24']!,

  // Crabominable – Solid Shell: 30 less from attacks.
  'sm12-122': { ...ABILITY, damageReduction: 30 },

  // Lycanroc – Boiling Blood: its attacks cost 3 Colorless less while the opponent has a Pokémon-GX or -EX in play.
  'sm12-124': { ...ABILITY, costLess: (s) => ([s.defender, ...s.opponentBench].some((p) => p && gxOrEX(s.cards, p)) ? 3 : 0) },

  // Alolan Persian-GX – Smug Face: nothing from attacks by TAG TEAM Pokémon, Ultra Beasts, or Pokémon with Special Energy (attacks.ts).
  'sm12-129': { ...ABILITY, guardFrom: 'smugFace' },

  // Solgaleo – Armor of the Sunne: with Lunala in play, its player's Solgaleo and Lunala take 50 less (attacks.ts).
  'sm12-142': { ...ABILITY, armorOfTheSunne: true },

  // Azurill – Growing Up: once a turn, a coin; heads, a basic Energy card from the discard pile to the Active Pokémon. The turn ends.
  'sm12-146': coinThenEnd((ctx) => {
    if (!ctx.me.active || !ctx.me.discard.some((c) => { const d = lookupCard(ctx.state.cards, c.defId); return d.kind === 'energy' && d.basic !== false; })) return ctx.log('Growing Up: no basic Energy card to attach.');
    ctx.pend({ kind: 'attachFromDiscard', source: 'Growing Up', count: 1, target: 'active' });
  }, 'Growing Up'),

  // Floette, Florges – Flower Picking: evolving from the hand, 1 (Florges: 2) random cards from the opponent's hand shuffled into their deck.
  'sm12-151': flowerPicking(1),
  'sm12-152': flowerPicking(2),

  // Naganadel & Guzzlord-GX – Violent Appetite: once a turn, a Pokémon discarded from the hand, 60 healed from it.
  'sm12-158': {
    ...ABILITY,
    oncePerTurn: true,
    blocked: (s) => (pokemonInHand(s).length ? null : 'You have no Pokémon in your hand'),
    choices: (s) => [{ kind: 'handCard', field: 'cardUid', options: pokemonInHand(s), prompt: 'Violent Appetite: choose a Pokémon to discard' }],
    use(ctx) {
      const card = ctx.me.hand.find((c) => c.uid === ctx.choices.cardUid);
      if (!card) return;
      ctx.me.hand = ctx.me.hand.filter((c) => c !== card);
      toDiscard(ctx.me, card);
      const healed = Math.min(60, ctx.source.damage);
      ctx.source.damage -= healed;
      ctx.log(`Violent Appetite: discarded ${lookupCard(ctx.state.cards, card.defId).name}; healed ${healed} damage.`);
    },
  },

  // Hakamo-o – Fighter's Roar: it may evolve the turn it's played against a Pokémon-GX or -EX (evolveError).
  'sm12-162': { ...ABILITY, fightersRoar: true },

  // Ultra Necrozma – Ultra Burst: it can't attack unless the opponent has 2 or fewer Prize cards left.
  'sm12-164': { ...ABILITY, attackBlocked: (s) => ((s.opponentPrizes ?? 6) > 2 ? "Ultra Burst: Ultra Necrozma can't attack until your opponent has 2 or fewer Prize cards left" : null) },

  // Igglybuff – Sleepy Voice: once a turn, a coin; heads, the opponent's Active Pokémon Asleep. The turn ends.
  'sm12-168': coinThenEnd((ctx) => {
    if (ctx.opp.active) afflictBetweenTurns(ctx.state, ctx.opp.id, ctx.opp.active, 'asleep');
  }, 'Sleepy Voice'),

  // Aipom – Scampering Tail: once a turn, the top card of the opponent's deck put on the bottom, unseen.
  'sm12-169': {
    ...ABILITY,
    oncePerTurn: true,
    blocked: (s) => (s.counts.oppDeck ? null : "Your opponent's deck is empty"),
    use(ctx) {
      const top = ctx.opp.deck.shift();
      if (top) ctx.opp.deck.push(top);
      ctx.log("Scampering Tail: put the top card of your opponent's deck on the bottom.");
    },
  },

  // Stoutland – Arf Arf Bark: evolving from the hand, or Knocked Out as the Active Pokémon by the opponent's attack's damage, an
  // Energy discarded from the opponent's Active Pokémon (removeEach, the player's pick).
  'sm12-176': {
    ...ABILITY,
    onPlayFromHand(state, owner, pokemon) {
      const opp = state.players[opponentOf(state, owner.id)]!;
      if (!evolvedFromHand(pokemon) || !opp.active?.energy.some((e) => !e.provides)) return;
      const choice = { player: owner.id, source: 'Arf Arf Bark', kind: 'removeEach' as const, targets: ['active' as const] };
      if (state.pendingChoice) (state.queuedChoices ??= []).push(choice);
      else state.pendingChoice = choice;
    },
    onKnockedOutByAttack(state, owner, pokemon, taker) {
      if (owner.active !== pokemon || !taker.active?.energy.some((e) => !e.provides)) return;
      (state.queuedChoices ??= []).push({ player: owner.id, source: 'Arf Arf Bark', kind: 'removeEach', targets: ['active'], betweenTurns: true });
    },
  },

  // Bewear – Carry and Run: as Retreat Aid, 2 less.
  'sm12-182': { ...ABILITY, retreatAidCost: 2, retreatAidAll: true },

  // Silvally-GX – Disk Reload: as Abyssal Hand.
  'sm12-184': XY8_POWERS['xy8-33']!,
};

