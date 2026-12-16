// Unbroken Bonds (sm10) Abilities, by card id. Every Ability is a kind of its own (agreed: ABILITY). Abilities on cards that
// reprint an SM Black Star Promo word for word are keyed on the promo, their first print (Vikavolt SM208, Mewtwo SM214, Mew
// SM215, Stakataka SM209).
// From older cards: Solid Shell plays as Wall of Sand (20 less) and Armor (30 less), Sound Veil as Stance (mistConcealment),
// Bench Barrier as Sand Veil, Intimidating Fang as Luxray's with 20, Fluffy Cotton as Smooth Coat (cottonSpore), Lazy Eating as
// Rain Dish with 10, Free Flight and Fast-Flight Configuration as Aqua Lift's no Retreat Cost, Roast Reveal as Leaf Draw with
// Fire, Varied Pollen as Miracle Aroma with Asleep, Burned, Confused or Poisoned, Irresistible Aroma as Dark Invitation without
// damage counters (oppHandBasics' `one`), Mind Report as Pal Pad's question with 1 Supporter card on top (discardToDeck's
// `toTop`), Greedy Evolution as Thunder Rod (pickFromTop with Darkness Energy attached to it), Wall of Stone as Gourgantic's
// `hpSet`, Stealthy Body as Dark Condition's `noWeaknessWith`'s cousin (`stealthyBody`, any Stadium in play).
// New rules: Strong Cheer (attacks.ts, 30 however many), Hair Wall (`typeWall`, attacks.ts, each adding up), Ruler of the Night
// (trainerLockError and ATTACH_ENERGY), Force Canceler (attacks.ts' immune: every effect of the opponent's GX attacks on the
// player's Pokémon), Gathering of Cats (attackError: no Energy in the cost of a Pokémon that has the Caturday attack printed),
// Detention Gas (betweenTurns), Swelling Spite (`onKnockedOut`, however it's Knocked Out), Hypnotic Pendulum (resolveKnockouts:
// oppBenchPick's 'promote', asked between turns), Dedechange (the `dedechange` "use it?" question), Cat Walk (the player's
// `gxKnockedOutTurn`), Underground Work (Giovanni's Exile, sm10-trainers.ts).
// From the text, agreed with the user (2026-12-15): Pupate and Emerge follow the usual limits for evolving (the player's first turn,
// a Pokémon put into play this turn: the official rule, as Dusk Stone's text says it overrides them), the card found
// the player's pick; Irresistible Aroma is used only while the opponent's Bench has room, and puts down one Basic Pokémon from
// the shown hand (none if there's none); Varied Pollen's Special Condition goes through the usual protections; Round 'n' Round
// is used only on turn 2 (the second player's first turn); Shadow Pain's 6 damage counters go on the opponent's Pokémon-GX and
// Pokémon-EX one at a time, as the player likes (they may stop: the "may"); Swelling Spite's Haunter are asked as the turn ends,
// so a last Pokémon's Knock Out loses the game first; Hypnotic Pendulum flips only when the opponent has 2 or more Benched
// Pokémon (with one there's nothing to choose); Mysterious Message can be used only with fewer than 7 cards in the hand, and
// Knocks the Pokémon Out as it's used once a card is drawn; Resetting Hole discards the Stadium whoever's it is (a ◇ Stadium too: an Ability isn't an Item or Supporter card), then the
// Pokémon and its cards; Bratty Kick's 3 damage counters go on one Pokémon, then the turn ends whatever the coin; Metal Eater
// discards a Metal Pokémon card (Basic or Evolution) from the hand; Excitable Draw ends the turn whatever the coin; Fairy Feast
// heals every Fairy Pokémon of the player's; Crazy Code attaches a Special Energy card (its own attach rules kept, onAttach run),
// not the turn's attachment; Cat Walk needs a Pokémon-GX or -EX of the player's Knocked Out (any way) during the opponent's last
// turn, and only 1 a turn whichever Persian-GX; Dedechange is once a turn whichever Dedenne-GX, the hand discarded even when empty.
import { hasType, isPokemonGX, lookupCard, namesMatch, type CardLibrary } from '../cards.js';
import { afflictBetweenTurns, evolvesOnto, opponentOf, retireStadium, type InPlayPokemon, type PlayerState } from '../engine.js';
import { pokemonAt, type PowerEffect, type PowerSituation } from '../powers.js';
import { shuffle } from '../rng.js';
import { cardsOf, evolvedFromHand, inPlayDef, openBenchSlot, pokemonName, stadiumInPlay, toDiscard, opponentsLastTurn } from '../status.js';
import { energyEffect, trainerEffect } from './index.js';
import { ABILITY, energyCardOf, inPlay, onEvolveMay, onlyBenched, targetOf } from './common.js';

/** A Pokémon-GX or Pokémon-EX. */
const gxOrEX = (cards: CardLibrary, p: InPlayPokemon) => isPokemonGX(inPlayDef(cards, p)) || !!inPlayDef(cards, p).pokemonEX;

/** Put onto the Bench from the hand (not evolved). */
export const benchedFromHand = (owner: { bench: unknown[] }, pokemon: { evolvedFrom: unknown[] }) => !pokemon.evolvedFrom.length && owner.bench.includes(pokemon);

/** Once a turn whichever card has it (Cat Walk, Dedechange): its name in the player's `powerTurns`. */
const usedThisTurn = (s: PowerSituation, name: string) => ((s.me.powerTurns?.[name] ?? -1) >= s.turn ? `You can't use more than 1 ${name} Ability each turn` : null);

/**
 * Pupate, Emerge: once a turn, a coin; heads, a card from the deck that evolves from it goes onto it. The usual limits for
 * evolving apply (not on the player's first turn, nor on a Pokémon put into play this turn).
 */
const pupate = (power: string): PowerEffect => ({
  ...ABILITY,
  oncePerTurn: true,
  blocked(s) {
    const source = pokemonAt(s.me, s.source)!;
    if (s.turn <= 2) return "You can't evolve a Pokémon during your first turn";
    if (source.playedTurn === s.turn) return `${inPlayDef(s.cards, source).name} was put into play or evolved this turn`;
    return s.counts.deck ? null : 'Your deck is empty';
  },
  use(ctx) {
    if (!ctx.flip()) return ctx.log(`${power} did nothing.`);
    const current = lookupCard(ctx.state.cards, ctx.source.card.defId);
    const names = [...new Set(ctx.me.deck.map((c) => lookupCard(ctx.state.cards, c.defId)).filter((d) => d.kind === 'pokemon' && !d.trainerText && evolvesOnto(d, current)).map((d) => d.name))];
    if (names.length) ctx.pend({ kind: 'evolveFromDeck', source: power, target: ctx.sourceTarget, names, optional: true });
    else {
      ctx.log(`Nothing in the deck evolves from ${current.name}.`);
      [ctx.me.deck, ctx.state.rngState] = shuffle(ctx.me.deck, ctx.state.rngState);
    }
  },
});

/** The player's Metal Pokémon cards in the hand (Metal Eater). */
const metalInHand = (s: Pick<PowerSituation, 'me' | 'cards'>) => s.me.hand.filter((c) => {
  const d = lookupCard(s.cards, c.defId);
  return d.kind === 'pokemon' && !d.trainerText && hasType(d, 'metal');
});

/** The player's Special Energy cards in the hand (Crazy Code). */
const specialInHand = (s: Pick<PowerSituation, 'me' | 'cards'>) => s.me.hand.filter((c) => {
  const d = lookupCard(s.cards, c.defId);
  return d.kind === 'energy' && d.basic === false;
});

/** Fire Energy cards in the hand (Roast Reveal: basic or Special). */
const fireInHand = (s: Pick<PowerSituation, 'me' | 'cards'>) => s.me.hand.filter((c) => lookupCard(s.cards, c.defId).kind === 'energy' && energyCardOf(s.cards, c, 'fire'));

export const SM10_POWERS: Record<string, PowerEffect> = {
  // Caterpie – Pupate; Metapod – Emerge.
  'sm10-2': pupate('Pupate'),
  'sm10-3': pupate('Emerge'),

  // Gloom – Irresistible Aroma: once a turn, with room on the opponent's Bench, a coin; heads, a Basic Pokémon from their shown hand onto their Bench.
  'sm10-7': {
    ...ABILITY,
    oncePerTurn: true,
    blocked: (s) => (openBenchSlot(s.opp as PlayerState, s.cards, s.stadium) >= 0 ? null : "Your opponent's Bench is full"),
    use(ctx) {
      if (!ctx.flip()) return ctx.log('Irresistible Aroma did nothing.');
      ctx.pend({ kind: 'oppHandBasics', source: 'Irresistible Aroma', one: true });
    },
  },

  // Vileplume – Varied Pollen: once a turn, a coin; heads, the opponent's Active Pokémon Asleep, Burned, Confused or Poisoned, as the player picks.
  'sm10-8': {
    ...ABILITY,
    oncePerTurn: true,
    blocked: (s) => (s.opp.active ? null : 'Your opponent has no Active Pokémon'),
    use(ctx) {
      if (!ctx.flip()) return ctx.log('Varied Pollen did nothing.');
      ctx.pend({ kind: 'chooseCondition', source: 'Varied Pollen', options: ['asleep', 'burned', 'confused', 'poisoned'] });
    },
  },

  // Incineroar – Strong Cheer: the player's Pokémon's attacks do 30 more to the opponent's Active Pokémon (only 1 Strong Cheer: attacks.ts).
  'sm10-29': { ...ABILITY, strongCheer: 30 },

  // Salazzle – Roast Reveal: once a turn, a Fire Energy card from the hand discarded, then 3 cards drawn.
  'sm10-31': {
    ...ABILITY,
    oncePerTurn: true,
    blocked: (s) => (fireInHand(s).length ? null : 'You have no Fire Energy cards in your hand'),
    choices: (s) => [{ kind: 'handCard', field: 'cardUid', options: fireInHand(s), prompt: 'Roast Reveal: choose a Fire Energy card to discard' }],
    use(ctx) {
      const card = ctx.me.hand.find((c) => c.uid === ctx.choices.cardUid);
      if (!card) return;
      ctx.me.hand = ctx.me.hand.filter((c) => c !== card);
      toDiscard(ctx.me, card);
      const drawn = ctx.me.deck.splice(0, 3);
      ctx.me.hand.push(...drawn);
      ctx.log(`Roast Reveal: discarded ${lookupCard(ctx.state.cards, card.defId).name}; drew ${drawn.length} card${drawn.length === 1 ? '' : 's'}.`);
    },
  },

  // Wartortle – Solid Shell: 20 less from attacks. Blastoise-GX – Solid Shell: 30 less.
  'sm10-34': { ...ABILITY, damageReduction: 20 },
  'sm10-35': { ...ABILITY, damageReduction: 30 },

  // Poliwag – Round 'n' Round: going second, once during the first turn, the opponent's Active Pokémon Confused.
  'sm10-36': {
    ...ABILITY,
    oncePerTurn: true,
    blocked: (s) => (s.turn !== 2 ? "You can use Round 'n' Round only if you go second, during your first turn" : s.opp.active ? null : 'Your opponent has no Active Pokémon'),
    use(ctx) {
      if (ctx.opp.active) afflictBetweenTurns(ctx.state, ctx.opp.id, ctx.opp.active, 'confused');
    },
  },

  // Dedenne-GX – Dedechange: put onto the Bench from the hand, the hand may be discarded for 6 cards (1 Dedechange a turn).
  'sm10-57': {
    ...ABILITY,
    onPlayFromHand(state, owner, pokemon) {
      if (!benchedFromHand(owner, pokemon) || (owner.powerTurns?.Dedechange ?? -1) >= state.turn) return;
      state.pendingChoice = { player: owner.id, source: 'Dedechange', kind: 'mayUse', power: 'dedechange', target: targetOf(owner, pokemon) };
    },
  },

  // Charjabug – Battery: once a turn, from the hand, attached to the player's Vikavolt or Vikavolt-GX as a Special Energy card
  // providing 2 Lightning Energy (USE_CARD_POWER; attachCard's `provides`, as Buzzap Thunder's card).
  'sm10-58': {
    ...ABILITY,
    fromZone: 'hand',
    blockedFrom: (s) => ([s.me.active, ...s.me.bench].some((p) => p && vikavolt(s.cards, p)) ? null : 'You have no Vikavolt or Vikavolt-GX in play'),
    useFrom(ctx) {
      if (![ctx.me.active, ...ctx.me.bench].some((p) => p && vikavolt(ctx.state.cards, p))) return;
      ctx.me.hand = ctx.me.hand.filter((c) => c !== ctx.card);
      ctx.pend({ kind: 'attachCard', source: 'Battery', card: ctx.card, only: { name: 'Vikavolt' }, provides: { type: 'lightning', amount: 2 } });
    },
  },

  // Vikavolt – Stealthy Body: no Weakness while any Stadium card is in play (attacks.ts).
  'smp-SM208': { ...ABILITY, stealthyBody: true },

  // Crobat – Sound Veil: evolving from the hand, it may be protected from every effect of the opponent's attacks during their next turn (as Stance).
  'sm10-66': { ...ABILITY, ...onEvolveMay('mistConcealment', 'Sound Veil') },

  // Gastly – Swelling Spite: Knocked Out, up to 2 Haunter from the deck onto the Bench (asked as the turn ends).
  'sm10-67': {
    ...ABILITY,
    onKnockedOut(state, owner) {
      if (!owner.deck.length) return;
      (state.queuedChoices ??= []).push({ player: owner.id, source: 'Swelling Spite', kind: 'pickFromDeck', filter: 'named', name: 'Haunter', toBench: true, count: 2, optional: true, betweenTurns: true });
    },
  },

  // Gengar – Shadow Pain: evolving from the hand, 6 damage counters may be put on the opponent's Pokémon-GX and Pokémon-EX as the player likes.
  'sm10-70': {
    ...ABILITY,
    onPlayFromHand(state, owner, pokemon) {
      if (!evolvedFromHand(pokemon)) return;
      const opp = state.players[opponentOf(state, owner.id)]!;
      const all = [opp.active, ...opp.bench].filter((p): p is InPlayPokemon => !!p);
      if (!all.some((p) => gxOrEX(state.cards, p))) return;
      state.pendingChoice = { player: owner.id, source: 'Shadow Pain', kind: 'placeCounters', count: 6, active: true, optional: true, skip: all.filter((p) => !gxOrEX(state.cards, p)).map((p) => p.card.uid), abilityBy: owner.id };
    },
  },

  // Hypno – Hypnotic Pendulum: the opponent's Active Pokémon Knocked Out, a coin; heads, the player picks their new Active Pokémon (resolveKnockouts).
  'sm10-72': { ...ABILITY, hypnoticPendulum: true },

  // Weezing – Detention Gas: as the Active Pokémon, a damage counter on each of the opponent's Basic Pokémon between turns (betweenTurns).
  'sm10-74': { ...ABILITY, detentionGas: true },

  // Mewtwo – Mind Report: put onto the Bench from the hand, a Supporter card from the discard pile may go on top of the deck.
  'smp-SM214': {
    ...ABILITY,
    onPlayFromHand(state, owner, pokemon) {
      if (!benchedFromHand(owner, pokemon) || !owner.discard.some((c) => !!trainerEffect(c.defId)?.supporter)) return;
      state.pendingChoice = { player: owner.id, source: 'Mind Report', kind: 'discardToDeck', count: 1, of: 1, filter: 'supporter', toTop: true };
    },
  },

  // Mew – Bench Barrier: as Sand Veil (no damage from the opponent's attacks to the Benched Pokémon).
  'smp-SM215': { ...ABILITY, sandVeil: true },

  // Mismagius – Mysterious Message: once a turn, cards drawn until there are 7 in the hand; if any were, it's Knocked Out.
  'sm10-78': {
    ...ABILITY,
    oncePerTurn: true,
    blocked: (s) => (s.me.hand.length >= 7 ? 'You already have 7 or more cards in your hand' : s.counts.deck ? null : 'Your deck is empty'),
    use(ctx) {
      const drawn = ctx.me.deck.splice(0, 7 - ctx.me.hand.length);
      ctx.me.hand.push(...drawn);
      ctx.log(`Mysterious Message: drew ${drawn.length} card${drawn.length === 1 ? '' : 's'}.`);
      if (!drawn.length) return;
      ctx.source.damage = Math.max(ctx.source.damage, inPlayDef(ctx.state.cards, ctx.source).hp);
      ctx.log(`${pokemonName(ctx.state, ctx.source)} is Knocked Out.`);
    },
  },

  // Marshadow – Resetting Hole: once a turn, from the Bench, the Stadium in play discarded; then it and its cards discarded.
  'sm10-81': {
    ...ABILITY,
    oncePerTurn: true,
    blocked: (s) => onlyBenched(s, 'Marshadow') ?? (s.stadiumCard ? null : 'There is no Stadium card in play'),
    use(ctx) {
      if (!stadiumInPlay(ctx.state)) return;
      retireStadium(ctx.state);
      const slot = ctx.me.bench.indexOf(ctx.source);
      if (slot < 0) return;
      ctx.me.bench[slot] = null;
      toDiscard(ctx.me, ...cardsOf(ctx.source));
      ctx.log(`Resetting Hole: discarded the Stadium, then ${pokemonName(ctx.state, ctx.source)} and all cards attached to it.`);
    },
  },

  // Diglett – Underground Work: discarded by Giovanni's Exile, the top card of the opponent's deck discarded (sm10-trainers.ts).
  'sm10-85': { ...ABILITY, undergroundWork: true },

  // Gligar – Free Flight: no Retreat Cost with no Energy attached.
  'sm10-98': { ...ABILITY, retreatChange: (pokemon) => (pokemon.energy.length ? 0 : -99) },

  // Tyrogue – Bratty Kick: once a turn, a coin; heads, 3 damage counters on one of the opponent's Pokémon. Then the turn ends.
  'sm10-100': {
    ...ABILITY,
    oncePerTurn: true,
    use(ctx) {
      ctx.state.endTurnNow = true;
      if (!ctx.flip()) return ctx.log('Bratty Kick did nothing.');
      if (inPlay(ctx.opp).length) ctx.pend({ kind: 'placeCounters', source: 'Bratty Kick', count: 3, active: true, together: true, abilityBy: ctx.me.id });
    },
  },

  // Stakataka – Wall of Stone: 200 HP while the opponent has 3 or fewer Prize cards left.
  'smp-SM209': {
    ...ABILITY,
    refresh(state, owner, pokemon) {
      if (state.players[opponentOf(state, owner.id)]!.prizes.length <= 3) pokemon.hpSet = 200;
    },
  },

  // Honchkrow-GX – Ruler of the Night: as the Active Pokémon, the opponent can't play Pokémon Tool, Special Energy or Stadium cards from their hand.
  'sm10-109': { ...ABILITY, rulerOfTheNight: true },

  // Sharpedo – Greedy Evolution: evolving from the hand, any Darkness Energy cards among the top 6 attached to it; the rest shuffled back.
  'sm10-111': {
    ...ABILITY,
    onPlayFromHand(state, owner, pokemon) {
      if (!evolvedFromHand(pokemon) || !owner.deck.length) return;
      state.pendingChoice = { player: owner.id, source: 'Greedy Evolution', kind: 'pickFromTop', looked: owner.deck.slice(0, 6).map((c) => c.uid), take: 6, basicEnergy: true, energyType: 'darkness', attachTo: targetOf(owner, pokemon), shuffleOthers: true };
    },
  },

  // Spiritomb – Building Spite: once a turn, a damage counter on it.
  'sm10-112': {
    ...ABILITY,
    oncePerTurn: true,
    use(ctx) {
      ctx.source.damage += 10;
      ctx.log(`Building Spite: put a damage counter on ${pokemonName(ctx.state, ctx.source)}.`);
    },
  },

  // Sandile – Intimidating Fang: as Luxray's, 20 less.
  'sm10-113': { ...ABILITY, intimidatingFang: 20 },

  // Alolan Dugtrio – Hair Wall: the player's Metal Pokémon take 10 less from the opponent's attacks, for each (attacks.ts).
  'sm10-122': { ...ABILITY, typeWall: { type: 'metal', amount: 10 } },

  // Genesect – Fast-Flight Configuration: no Retreat Cost while the opponent has a Pokémon-GX or Pokémon-EX in play.
  'sm10-127': {
    ...ABILITY,
    retreatChange: (_pokemon, cards, _owner, opp) => (opp && [opp.active, ...opp.bench].some((p) => p && gxOrEX(cards, p)) ? -99 : 0),
  },

  // Melmetal – Metal Eater: once a turn, a Metal Pokémon from the hand discarded; then 100 healed from it.
  'sm10-129': {
    ...ABILITY,
    oncePerTurn: true,
    blocked: (s) => (metalInHand(s).length ? null : 'You have no Metal Pokémon in your hand'),
    choices: (s) => [{ kind: 'handCard', field: 'cardUid', options: metalInHand(s), prompt: 'Metal Eater: choose a Metal Pokémon to discard' }],
    use(ctx) {
      const card = ctx.me.hand.find((c) => c.uid === ctx.choices.cardUid);
      if (!card) return;
      ctx.me.hand = ctx.me.hand.filter((c) => c !== card);
      toDiscard(ctx.me, card);
      const healed = Math.min(100, ctx.source.damage);
      ctx.source.damage -= healed;
      ctx.log(`Metal Eater: discarded ${lookupCard(ctx.state.cards, card.defId).name}; healed ${healed} damage from ${pokemonName(ctx.state, ctx.source)}.`);
    },
  },

  // Cleffa – Excitable Draw: once a turn, a coin; heads, the hand shuffled into the deck and 6 cards drawn. Then the turn ends.
  'sm10-131': {
    ...ABILITY,
    oncePerTurn: true,
    use(ctx) {
      ctx.state.endTurnNow = true;
      if (!ctx.flip()) return ctx.log('Excitable Draw did nothing.');
      [ctx.me.deck, ctx.state.rngState] = shuffle([...ctx.me.deck, ...ctx.me.hand.splice(0)], ctx.state.rngState);
      ctx.me.hand.push(...ctx.me.deck.splice(0, 6));
      ctx.log(`Excitable Draw: shuffled the hand into the deck and drew ${ctx.me.hand.length} cards.`);
    },
  },

  // Togekiss – Fairy Feast: once a turn, 30 healed from each of the player's Fairy Pokémon.
  'sm10-138': {
    ...ABILITY,
    oncePerTurn: true,
    use(ctx) {
      for (const p of inPlay(ctx.me)) {
        if (!hasType(inPlayDef(ctx.state.cards, p), 'fairy') || !p.damage) continue;
        const healed = Math.min(30, p.damage);
        p.damage -= healed;
        ctx.log(`Fairy Feast: healed ${healed} damage from ${pokemonName(ctx.state, p)}.`);
      }
    },
  },

  // Whimsicott-GX – Fluffy Cotton: as Smooth Coat (a coin for any damage from attacks; heads, it's prevented).
  'sm10-140': { ...ABILITY, cottonSpore: true },

  // Persian – Gathering of Cats: the player's Pokémon that have the Caturday attack pay no Energy for their attacks (attackError).
  'sm10-148': { ...ABILITY, gatheringOfCats: true },

  // Persian-GX – Cat Walk: once a turn, with a Pokémon-GX or -EX of the player's Knocked Out during the opponent's last turn, up to
  // 2 cards from the deck (1 Cat Walk a turn).
  'sm10-149': {
    ...ABILITY,
    oncePerTurn: true,
    blocked: (s) => usedThisTurn(s, 'Cat Walk') ?? (s.me.gxKnockedOutTurn === opponentsLastTurn(s.turn, s.opp.lastTurnPlayed) ? (s.counts.deck ? null : 'Your deck is empty') : 'None of your Pokémon-GX or Pokémon-EX was Knocked Out during your opponent\'s last turn'),
    use(ctx) {
      ctx.me.powerTurns = { ...ctx.me.powerTurns, 'Cat Walk': ctx.state.turn };
      ctx.pend({ kind: 'pickFromDeck', source: 'Cat Walk', filter: 'any', count: 2, optional: true });
    },
  },

  // Porygon-Z – Crazy Code: as often as the player likes, a Special Energy card from the hand to one of their Pokémon.
  'sm10-157': {
    ...ABILITY,
    blocked: (s) => (specialInHand(s).length ? null : 'You have no Special Energy cards in your hand'),
    choices: (s, c) => [
      { kind: 'handCard', field: 'cardUid', options: specialInHand(s), prompt: 'Crazy Code: choose a Special Energy card to attach' },
      ...(c.cardUid ? [{ kind: 'ownPokemon' as const, field: 'to' as const, options: [s.me.active ? ('active' as const) : null, ...s.me.bench.map((p, i) => (p ? i : null))].filter((t): t is 'active' | number => t !== null), prompt: 'Crazy Code: attach it to which of your Pokémon?' }] : []),
    ],
    use(ctx) {
      const card = ctx.me.hand.find((c) => c.uid === ctx.choices.cardUid);
      const to = ctx.choices.to === undefined ? null : pokemonAt(ctx.me, ctx.choices.to);
      if (!card || !to) return;
      const notHere = energyEffect(card.defId)?.attachError?.(inPlayDef(ctx.state.cards, to), to, ctx.state.cards);
      if (notHere) return ctx.log(`Crazy Code: ${notHere}.`);
      ctx.me.hand = ctx.me.hand.filter((c) => c !== card);
      to.energy.push(card);
      ctx.log(`Crazy Code: attached ${lookupCard(ctx.state.cards, card.defId).name} to ${pokemonName(ctx.state, to)}.`);
      energyEffect(card.defId)?.onAttach?.(ctx.state, ctx.me, to);
    },
  },

  // Snorlax – Lazy Eating: 10 healed from it between turns (as Rain Dish).
  'sm10-158': { ...ABILITY, rainDish: 10 },

  // Happiny – Playhouse Heal: once a turn, a coin; heads, 60 healed from one of the player's Pokémon. Then the turn ends.
  'sm10-161': {
    ...ABILITY,
    oncePerTurn: true,
    use(ctx) {
      ctx.state.endTurnNow = true;
      if (!ctx.flip()) return ctx.log('Playhouse Heal did nothing.');
      if (inPlay(ctx.me).some((p) => p.damage > 0)) ctx.pend({ kind: 'removeDamage', source: 'Playhouse Heal', amount: 60 });
    },
  },

  // Celesteela-GX – Force Canceler: as the Active Pokémon, every effect of the opponent's GX attacks on the player's Pokémon prevented (attacks.ts).
  'sm10-163': { ...ABILITY, forceCanceler: true },
};

/** A Vikavolt or Vikavolt-GX in play (Battery). */
function vikavolt(cards: CardLibrary, p: InPlayPokemon) {
  const name = inPlayDef(cards, p).name;
  return namesMatch(name, 'Vikavolt') || namesMatch(name, 'Vikavolt-GX');
}
