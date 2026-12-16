// Lost Thunder (sm8) Abilities, by card id. Every Ability is a kind of its own (agreed: ABILITY). Abilities on cards that
// reprint an SM Black Star Promo word for word are keyed on the promo, their first print (Suicune SM149, Giratina SM151, Tapu
// Lele SM152).
// From older cards: Sunshine Grace plays as Rising Rivals Beedrill's Flutter Wings (a Grass Pokémon from the deck, shown),
// Sturdy as Black & White Crustle's, Submerge as Feebas's (`benchImmuneAll`: no damage from any attack on the Bench),
// Exoskeleton as Rock Body with 30 (`damageReduction`), Thunderclap Zone as Dark Cloak with Lightning (`freeRetreatWith`), Unit
// Color 1 and 3 as Reactive Colors (`colorsNamed`), Molting as Cast-off Shell from the discard pile only (the `molting` "use
// it?" question), Mysterious Guidance as Delcatty's Search for Friends (a search with no "use it?" question: it may find nothing).
// New rules: Protective Shell (attacks.ts' barriers), Blazing Energy (PlayerState.blazingEnergyTurn: refreshHideout makes every
// Energy on the player's Pokémon Fire, `energyBurn`, through the turn, the Pokémon put into play later too), Harmonics (ATTACH_ENERGY:
// a second Energy card from the hand to the Pokémon that got the turn's first, as α Growth), Shady Tail (garbotoxinStops and
// attackError: ◇ Pokémon in play have no Abilities and can't attack), Double Drive (refreshHideout's `doubleDrive`, read by
// toolLimit; losing it, Tools are discarded down to 1 as θ Double's are), Lost Out (attacks.ts' ko: the opponent's Pokémon
// its attacks' damage Knocks Out go to the Lost Zone, as Darkness Lost), Path of Life (newActives: the `moveAttached` question
// with any Energy from the Bench), Mysterious Buzz (the user's ruling, 2026-12-15: every effect of the opponent's Supporter
// cards done to the player's Fairy Pokémon is negated: sm8-trainers.ts' withTrainerGuard, and their questions skip them,
// trainers.ts' withoutProof), Charmed Charm (the Fairy Charm Pokémon Tools, sm8-trainers.ts), Vessel
// of Life (Shedinja attached as a Pokémon Tool; engine.ts' takePrizes takes 1 fewer Prize card for its Pokémon), Hazardous
// Evolution, Hard Shell Evolution and Mountain Pass ("use it?" questions: `hazardousEvolution`, `hardShellEvolution`,
// `mountainPass`), Distortion Door (placeCounters' `distinct`).
// From the text, agreed with the user (2026-12-15): Quick-Ripening Herb puts a Stage 2 card onto the Basic Pokémon its line starts
// from (as Rare Candy, which it is like), and Almighty Evolution any Stage 1 card onto Ditto ◇, both "evolving" it (what reacts
// to evolving does); Floral Path to the Sky's Jumpluff takes Skiploom's place as a new Pokémon (no damage counters, no cards:
// those went to the Lost Zone), and with no Jumpluff found nothing happens; Fresh Squeezed may find none; Hazardous Evolution
// puts 3 damage counters between turns while it stays Poisoned (as Triple Poison); Floral Heal heals the Active Pokémon only
// if it's a Grass Pokémon; Crushing Charge's basic Energy card is attached to a Pokémon picked once it's seen; Frozen Flow's
// new Active Pokémon is the opponent's pick; Phantom Winds' Pokémon goes into the deck with every card on it; Unseen Flash's 2
// Lightning Energy cards (basic or Special) are the player's pick when they differ, the Active Pokémon Paralyzed once they're
// put in the Lost Zone; Sprint can be used with an empty hand; the Unown's counts are read as the Ability is used (DAMAGE: the
// damage counters on all the player's Benched Pokémon, HAND: the cards in the hand, MISSING: Supporter cards in the opponent's
// Lost Zone); Vessel of Life discards every card with Shedinja (the Nincada it evolved from too: the official ruling) and
// can't go on a Pokémon with no room for a Pokémon Tool; Mirror Counter puts as many damage counters as the attack's damage to
// it (all of the attack's damage this turn); Path of Life is asked only on its player's turn, once a turn; Mountain Pass can't
// be used while the opponent's deck is empty (nothing happens: Trumbeak stays in the hand), and the card looked at is shown to
// the player only; Effect Spore makes the Attacking Pokémon Asleep through the usual protections.
import { hasType, isBasicEnergy, isBasicInPlay, isPokemonGX, lookupCard, type CardLibrary } from '../cards.js';
import { activeLocked, afflictBetweenTurns, energyPool, type InPlayPokemon } from '../engine.js';
import { askChoice, evolutionBlocked, playedFromHand, pokemonAt, type PowerEffect, type PowerSituation } from '../powers.js';
import { activeStadium, cardsOf, evolvedFromHand, hasSpecialCondition, inPlayDef, isEvolved, markNotByAttack, openBenchSlot, pokemonName, toDiscard, toolRoom } from '../status.js';
import { evolveWith, swapActive, targetsOf } from '../trainers.js';
import { BW7_POWERS } from './bw7-powers.js';
import { ABILITY, onEvolveMay, onlyActive, onlyBenched, targetOf } from './common.js';
import { shuffleIntoDeck } from './dp1.js';
import { trainerEffect } from './index.js';
import { PL2_POWERS } from './pl2-powers.js';

/** A Pokémon-GX or Pokémon-EX. */
const gxOrEX = (cards: CardLibrary, p: InPlayPokemon) => isPokemonGX(inPlayDef(cards, p)) || !!inPlayDef(cards, p).pokemonEX;

/** Put onto the Bench from the hand (not evolved). */
const benchedFromHand = (owner: { bench: unknown[] }, pokemon: { evolvedFrom: unknown[] }) => !pokemon.evolvedFrom.length && owner.bench.includes(pokemon);

/** Lightning Energy cards (basic or Special) in a hand (Unseen Flash). */
const lightningIn = (cards: CardLibrary, hand: readonly { defId: string }[]) => hand.filter((c) => {
  const d = lookupCard(cards, c.defId);
  return d.kind === 'energy' && !d.anyType && d.energyType === 'lightning';
});

/** Quick-Ripening Herb: where a Stage 2 card can go, the player's unevolved Basic Pokémon its line starts from. */
const herbTargets = (s: PowerSituation, card: { defId: string }) => {
  const d = lookupCard(s.cards, card.defId);
  if (d.kind !== 'pokemon' || d.stage !== 'stage2' || d.trainerText || !d.evolvesFromBasic) return [];
  return targetsOf(s.me).filter((t) => {
    const p = pokemonAt(s.me, t)!;
    const current = inPlayDef(s.cards, p);
    return !p.evolvedFrom.length && isBasicInPlay(current) && p.effects?.noEvolve === undefined && current.name === d.evolvesFromBasic;
  });
};

/** Almighty Evolution: Stage 1 cards in the hand. */
const stageOnes = (s: Pick<PowerSituation, 'me' | 'cards'>) => s.me.hand.filter((c) => {
  const d = lookupCard(s.cards, c.defId);
  return d.kind === 'pokemon' && d.stage === 'stage1' && !d.trainerText;
});

/** "Once during your turn … you win this game" (the Unown): the player wins. */
const unownWins = (name: string, met: (s: PowerSituation) => boolean, why: string): PowerEffect => ({
  ...ABILITY,
  oncePerTurn: true,
  blocked: (s) => onlyActive(s, 'Unown') ?? (met(s) ? null : why),
  use(ctx) {
    ctx.state.winner = ctx.me.id;
    ctx.log(`${name}: you win the game!`);
  },
});

export const SM8_POWERS: Record<string, PowerEffect> = {
  // Meganium – Quick-Ripening Herb: once a turn, a Stage 2 card from the hand onto the Basic Pokémon it evolves from, even on the
  // first turn or one put into play this turn.
  'sm8-8': {
    ...ABILITY,
    oncePerTurn: true,
    blocked(s) {
      const blocked = evolutionBlocked([s.me, s.opp], s.cards, true);
      if (blocked) return blocked;
      return s.me.hand.some((c) => herbTargets(s, c).length) ? null : 'No Stage 2 card in your hand evolves from one of your Basic Pokémon';
    },
    choices(s, c) {
      const card = s.me.hand.find((x) => x.uid === c.cardUid);
      return [
        { kind: 'handCard', field: 'cardUid', options: s.me.hand.filter((x) => herbTargets(s, x).length), prompt: 'Quick-Ripening Herb: choose a Stage 2 card from your hand' },
        ...(card ? [{ kind: 'ownPokemon' as const, field: 'to' as const, options: herbTargets(s, card), prompt: 'Quick-Ripening Herb: put it onto which Basic Pokémon?' }] : []),
      ];
    },
    use(ctx) {
      const card = ctx.me.hand.find((c) => c.uid === ctx.choices.cardUid);
      const p = ctx.choices.to === undefined ? null : pokemonAt(ctx.me, ctx.choices.to);
      if (!card || !p) return;
      ctx.me.hand = ctx.me.hand.filter((c) => c !== card);
      evolveWith(ctx.state, ctx.me, p, card, 'with Quick-Ripening Herb');
      playedFromHand(ctx.state, ctx.me, p);
    },
  },

  // Skiploom – Floral Path to the Sky: once a turn, Jumpluff from the deck takes its place; it and its cards go to the Lost Zone.
  'sm8-13': {
    ...ABILITY,
    oncePerTurn: true,
    blocked: (s) => (s.counts.deck ? null : 'Your deck is empty'),
    use: (ctx) => ctx.pend({ kind: 'pickFromDeck', source: 'Floral Path to the Sky', filter: 'named', name: 'Jumpluff', optional: true, replaceLost: ctx.sourceTarget }),
  },

  // Shuckle – Fresh Squeezed: benched from the hand, up to 3 basic Energy cards from the deck may be discarded.
  'sm8-16': {
    ...ABILITY,
    onPlayFromHand(state, owner, pokemon) {
      if (!benchedFromHand(owner, pokemon) || !owner.deck.length) return;
      state.pendingChoice = { player: owner.id, source: 'Fresh Squeezed', kind: 'pickFromDeck', filter: 'basicEnergy', count: 3, optional: true, toDiscard: true };
    },
  },

  // Shuckle-GX – Protective Shell: no damage from the opponent's Pokémon with 2 or fewer Energy attached (attacks.ts).
  'sm8-17': { ...ABILITY, protectiveShell: true },

  // Grovyle – Sunshine Grace: as Flutter Wings, once a turn.
  'sm8-21': { ...PL2_POWERS['pl2-15']!, ...ABILITY },

  // Dustox – Hazardous Evolution: evolving from the hand, the opponent's Active Pokémon may be left Paralyzed and Poisoned (3 counters).
  'sm8-28': { ...ABILITY, ...onEvolveMay('hazardousEvolution', 'Hazardous Evolution') },

  // Ninjask – Molting: evolving from the hand, a Shedinja from the discard pile may go onto the Bench.
  'sm8-30': {
    ...ABILITY,
    onPlayFromHand(state, owner, pokemon) {
      if (!evolvedFromHand(pokemon) || openBenchSlot(owner, state.cards, activeStadium(state)?.card) < 0 || !owner.discard.some((c) => lookupCard(state.cards, c.defId).name === 'Shedinja')) return;
      state.pendingChoice = { player: owner.id, source: 'Molting', kind: 'mayUse', power: 'molting', target: targetOf(owner, pokemon) };
    },
  },

  // Shaymin – Floral Heal: once a turn, 20 healed from the Active Grass Pokémon.
  'sm8-33': {
    ...ABILITY,
    oncePerTurn: true,
    blocked(s) {
      const active = s.me.active;
      if (!active || !hasType(inPlayDef(s.cards, active), 'grass')) return 'Your Active Pokémon is not a Grass Pokémon';
      return active.damage ? null : 'Your Active Pokémon has no damage';
    },
    use(ctx) {
      const active = ctx.me.active;
      if (!active) return;
      const healed = Math.min(20, active.damage);
      active.damage -= healed;
      ctx.log(`Floral Heal: ${pokemonName(ctx.state, active)} healed ${healed} damage.`);
    },
  },

  // Typhlosion – Blazing Energy: once a turn, every Energy on the player's Pokémon is Fire Energy through the turn (refreshHideout).
  'sm8-42': {
    ...ABILITY,
    oncePerTurn: true,
    use(ctx) {
      ctx.me.blazingEnergyTurn = ctx.state.turn;
      for (const p of targetsOf(ctx.me).map((t) => pokemonAt(ctx.me, t)!)) {
        (p.effects ??= {}).energyBurn = ctx.state.turn;
        markNotByAttack(p, 'energyBurn');
      }
      ctx.log('Blazing Energy: all Energy attached to your Pokémon is Fire Energy until the end of your turn.');
    },
  },

  // Magcargo-GX – Crushing Charge: once a turn, the top card discarded; a basic Energy card is attached to one of the player's Pokémon instead.
  'sm8-44': {
    ...ABILITY,
    oncePerTurn: true,
    blocked: (s) => (s.counts.deck ? null : 'Your deck is empty'),
    use(ctx) {
      const top = ctx.me.deck.shift();
      if (!top) return;
      const name = lookupCard(ctx.state.cards, top.defId).name;
      if (isBasicEnergy(lookupCard(ctx.state.cards, top.defId))) {
        ctx.log(`Crushing Charge: the top card is ${name}.`);
        return ctx.pend({ kind: 'attachCard', source: 'Crushing Charge', card: top });
      }
      toDiscard(ctx.me, top);
      ctx.log(`Crushing Charge: discarded ${name}.`);
    },
  },

  // Litleo – Wild Dash: no Retreat Cost while the opponent has a Pokémon-GX or Pokémon-EX in play.
  'sm8-50': { ...ABILITY, retreatChange: (_, cards, __, opp) => (opp && [opp.active, ...opp.bench].some((p) => p && gxOrEX(cards, p)) ? -99 : 0) },

  // Alolan Vulpix – Secret Alleyway: no Retreat Cost while the player has a Fairy Pokémon in play.
  'sm8-53': { ...ABILITY, retreatChange: (_, cards, owner) => ([owner.active, ...owner.bench].some((p) => p && hasType(inPlayDef(cards, p), 'fairy')) ? -99 : 0) },

  // Lapras – Go for a Swim: once a turn, the top 2 cards of the deck put back in any order.
  'sm8-56': {
    ...ABILITY,
    oncePerTurn: true,
    blocked: (s) => (s.counts.deck ? null : 'Your deck is empty'),
    use: (ctx) => ctx.pend({ kind: 'arrangeTop', source: 'Go for a Swim', count: Math.min(2, ctx.me.deck.length) }),
  },

  // Mantine – Mantine Surf: no Retreat Cost with any Energy attached.
  'sm8-58': { ...ABILITY, retreatChange: (p, cards) => (energyPool(p, cards).length ? -99 : 0) },

  // Suicune – Frozen Flow: as the Active Pokémon, once a turn, the opponent switches their Active Pokémon (their pick).
  'smp-SM149': {
    ...ABILITY,
    oncePerTurn: true,
    blocked: (s) => onlyActive(s, 'Suicune') ?? (s.opp.bench.some(Boolean) ? null : 'Your opponent has no Benched Pokémon'),
    use(ctx) {
      const locked = activeLocked(ctx.state, ctx.opp.id);
      if (locked) return ctx.log(`${locked}.`);
      const slots = ctx.opp.bench.flatMap((p, i) => (p ? [i] : []));
      if (slots.length === 1) return void swapActive(ctx.state, ctx.opp, slots[0]!);
      askChoice(ctx.state, { player: ctx.opp.id, source: 'Frozen Flow', kind: 'switchIn' });
    },
  },

  // Suicune-GX – Phantom Winds: on the Bench, once a turn, it and its cards shuffled into the deck.
  'sm8-60': {
    ...ABILITY,
    oncePerTurn: true,
    blocked: (s) => onlyBenched(s, 'Suicune-GX'),
    use: (ctx) => shuffleIntoDeck(ctx, ctx.me, ctx.source),
  },

  // Primarina – Harmonics: up to 2 Energy cards from the hand to the Pokémon that gets the turn's attachment (ATTACH_ENERGY).
  'sm8-67': { ...ABILITY, harmonics: true },

  // Mareep – Fluffy Pillow: as the Active Pokémon, once a turn, the opponent's Active Pokémon is Asleep.
  'sm8-75': {
    ...ABILITY,
    oncePerTurn: true,
    blocked: (s) => onlyActive(s, 'Mareep') ?? (s.opp.active ? null : 'Your opponent has no Active Pokémon'),
    use: (ctx) => void (ctx.opp.active && afflictBetweenTurns(ctx.state, ctx.opp.id, ctx.opp.active, 'asleep')),
  },

  // Ampharos – Unseen Flash: once a turn, 2 Lightning Energy cards from the hand put in the Lost Zone; the opponent's Active Pokémon Paralyzed.
  'sm8-78': {
    ...ABILITY,
    oncePerTurn: true,
    blocked: (s) => (lightningIn(s.cards, s.me.hand).length >= 2 ? null : 'You need 2 Lightning Energy cards in your hand'),
    use(ctx) {
      const cards = lightningIn(ctx.state.cards, ctx.me.hand);
      if (cards.length < 2) return;
      if (cards.length === 2 || new Set(cards.map((c) => c.defId)).size === 1) {
        const gone = cards.slice(0, 2);
        ctx.me.hand = ctx.me.hand.filter((c) => !gone.includes(c as (typeof ctx.me.hand)[number]));
        (ctx.me.lostZone ??= []).push(...(gone as typeof ctx.me.hand));
        ctx.log(`Unseen Flash: put ${gone.map((c) => lookupCard(ctx.state.cards, c.defId).name).join(' and ')} in the Lost Zone.`);
      } else ctx.pend({ kind: 'discardFromHand', source: 'Unseen Flash', count: 2, energyOnly: true, energyType: 'lightning', toLostZone: true });
      if (ctx.opp.active) afflictBetweenTurns(ctx.state, ctx.opp.id, ctx.opp.active, 'paralyzed');
    },
  },

  // Zebstrika – Sprint: once a turn, the hand discarded, then 4 cards drawn.
  'sm8-82': {
    ...ABILITY,
    oncePerTurn: true,
    use(ctx) {
      const hand = ctx.me.hand.splice(0);
      toDiscard(ctx.me, ...hand);
      const drawn = ctx.me.deck.splice(0, 4);
      ctx.me.hand.push(...drawn);
      ctx.log(`Sprint: discarded ${hand.length} card${hand.length === 1 ? '' : 's'} and drew ${drawn.length}.`);
    },
  },

  // Zeraora-GX – Thunderclap Zone: no Retreat Cost for the player's Pokémon with Lightning Energy attached (as Dark Cloak).
  'sm8-86': { ...ABILITY, freeRetreatWith: 'lightning' },

  // Unown – DAMAGE, HAND, MISSING: as the Active Pokémon, once a turn, the player wins (66 damage counters on their Benched
  // Pokémon; 35 cards in their hand; 12 Supporter cards in the opponent's Lost Zone).
  'sm8-90': unownWins('DAMAGE', (s) => s.me.bench.reduce((n, p) => n + (p ? Math.floor(p.damage / 10) : 0), 0) >= 66, 'You need 66 or more damage counters on your Benched Pokémon'),
  'sm8-91': unownWins('HAND', (s) => s.me.hand.length >= 35, 'You need 35 or more cards in your hand'),
  'sm8-92': unownWins('MISSING', (s) => (s.opp.lostZone ?? []).filter((c) => !!trainerEffect(c.defId)?.supporter && lookupCard(s.cards, c.defId).kind === 'trainer').length >= 12, "Your opponent needs 12 or more Supporter cards in the Lost Zone"),

  // Wobbuffet – Shady Tail: on the Bench, ◇ Pokémon in play (both players') can't attack and have no Abilities.
  'sm8-93': { ...ABILITY, shadyTail: true },

  // Shedinja – Vessel of Life: once a turn, its cards discarded and it attached to another of the player's Pokémon as a Pokémon
  // Tool; that Pokémon Knocked Out gives 1 fewer Prize card (engine.ts' takePrizes).
  'sm8-95': {
    ...ABILITY,
    oncePerTurn: true,
    blocked: (s) => (targetsOf(s.me).some((t) => t !== s.source && toolRoom(s.cards, pokemonAt(s.me, t)!)) ? null : 'None of your other Pokémon has room for a Pokémon Tool'),
    choices: (s) => [{ kind: 'ownPokemon', field: 'to', options: targetsOf(s.me).filter((t) => t !== s.source && toolRoom(s.cards, pokemonAt(s.me, t)!)), prompt: 'Vessel of Life: attach Shedinja to which of your Pokémon as a Pokémon Tool?' }],
    use(ctx) {
      const to = ctx.choices.to === undefined ? null : pokemonAt(ctx.me, ctx.choices.to);
      if (!to || to === ctx.source || !toolRoom(ctx.state.cards, to)) return;
      const shedinja = ctx.source.card;
      toDiscard(ctx.me, ...cardsOf(ctx.source).filter((c) => c !== shedinja));
      if (ctx.me.active === ctx.source) ctx.me.active = null;
      else ctx.me.bench = ctx.me.bench.map((q) => (q === ctx.source ? null : q));
      (to.attached ??= []).push({ card: shedinja, until: Number.MAX_SAFE_INTEGER, tool: true });
      ctx.log(`Vessel of Life: Shedinja is attached to ${pokemonName(ctx.state, to)} as a Pokémon Tool.`);
    },
  },

  // Giratina – Distortion Door: once a turn, from the discard pile onto the Bench; then a damage counter on 2 of the opponent's Benched Pokémon.
  'smp-SM151': {
    ...ABILITY,
    fromZone: 'discard',
    blockedFrom(s) {
      if ((s.me.powerTurns?.['Distortion Door'] ?? -1) >= s.turn) return 'You already used Distortion Door this turn';
      return openBenchSlot(s.me, s.cards, s.stadium) < 0 ? 'Your Bench is full' : null;
    },
    useFrom(ctx) {
      const slot = openBenchSlot(ctx.me, ctx.state.cards, activeStadium(ctx.state)?.card);
      if (slot < 0) return;
      ctx.me.powerTurns = { ...ctx.me.powerTurns, 'Distortion Door': ctx.state.turn };
      ctx.me.discard = ctx.me.discard.filter((c) => c !== ctx.card);
      ctx.me.bench[slot] = { card: ctx.card, evolvedFrom: [], damage: 0, energy: [], playedTurn: ctx.state.turn };
      ctx.log(`Distortion Door: put ${lookupCard(ctx.state.cards, ctx.card.defId).name} onto the Bench.`);
      const benched = ctx.opp.bench.filter((p): p is InPlayPokemon => !!p);
      if (benched.length > 2) return ctx.pend({ kind: 'placeCounters', source: 'Distortion Door', count: 2, distinct: true });
      for (const p of benched) {
        p.damage += 10;
        ctx.log(`Distortion Door: a damage counter on ${pokemonName(ctx.state, p)}.`);
      }
    },
  },

  // Sigilyph-GX – Mirror Counter: as the Active Pokémon damaged by the opponent's Pokémon-GX or Pokémon-EX, as many damage
  // counters on the Attacking Pokémon as the damage done.
  'sm8-98': {
    ...ABILITY,
    onAttackDamage(ctx, pokemon) {
      const done = pokemon.effects?.attackedOn?.turn === ctx.turn ? pokemon.effects.attackedOn.damage : 0;
      if (ctx.opp.active !== pokemon || !done || !gxOrEX(ctx.state.cards, ctx.attacker)) return;
      ctx.attacker.damage += done;
      ctx.log(`Mirror Counter put ${done / 10} damage counters on ${ctx.attackerDef.name}.`, ctx.opp.id);
    },
  },

  // Naganadel – Charging Up: once a turn, a basic Energy card from the discard pile attached to it.
  'sm8-108': {
    ...ABILITY,
    oncePerTurn: true,
    blocked: (s) => (s.me.discard.some((c) => isBasicEnergy(lookupCard(s.cards, c.defId))) ? null : 'You have no basic Energy cards in your discard pile'),
    use: (ctx) => ctx.pend({ kind: 'attachFromDiscard', source: 'Charging Up', count: 1, target: ctx.sourceTarget }),
  },

  // Donphan – Sturdy: as Crustle's.
  'sm8-112': BW7_POWERS['bw7-85']!,

  // Larvitar – Submerge: on the Bench, no damage from any attack (as Feebas's).
  'sm8-114': { ...ABILITY, benchImmuneAll: true },

  // Pupitar – Hard Shell Evolution: evolving from the hand, no damage to it from the opponent's attacks through their next turn.
  'sm8-116': { ...ABILITY, ...onEvolveMay('hardShellEvolution', 'Hard Shell Evolution') },

  // Tyranitar-GX – Lost Out: the opponent's Pokémon its attacks' damage Knocks Out go to the Lost Zone (attacks.ts).
  'sm8-121': { ...ABILITY, lostOut: true },

  // Scizor – Exoskeleton: 30 less damage from attacks.
  'sm8-126': { ...ABILITY, damageReduction: 30 },

  // Genesect-GX – Double Drive: up to 2 Pokémon Tools (toolLimit).
  'sm8-130': { ...ABILITY, doubleDrive: true },

  // Alolan Ninetales-GX – Mysterious Guidance: evolving from the hand, up to 2 Item cards from the deck, shown.
  'sm8-132': {
    ...ABILITY,
    onPlayFromHand(state, owner, pokemon) {
      if (!evolvedFromHand(pokemon) || !owner.deck.length) return;
      state.pendingChoice = { player: owner.id, source: 'Mysterious Guidance', kind: 'pickFromDeck', filter: 'item', count: 2, reveal: true, optional: true };
    },
  },

  // Xerneas ◇ – Path of Life: moving from the Bench to the Active Spot on its player's turn, once a turn, any Energy from their
  // Benched Pokémon may move to it (newActives).
  'sm8-144': { ...ABILITY, pathOfLife: true },

  // Ribombee – Mysterious Buzz: on the Bench, the opponent's Supporter cards do nothing to the player's Fairy Pokémon (withoutProof).
  'sm8-146': { ...ABILITY, mysteriousBuzz: true },

  // Shiinotic – Effect Spore: as the Active Pokémon damaged by the opponent's attack, the Attacking Pokémon is Asleep.
  'sm8-148': {
    ...ABILITY,
    onAttackDamage(ctx, pokemon) {
      if (ctx.opp.active === pokemon) afflictBetweenTurns(ctx.state, ctx.me.id, ctx.attacker, 'asleep');
    },
  },

  // Tapu Lele – Charmed Charm: a Fairy Charm attached to it from the hand may leave the opponent's Active Pokémon Confused (sm8-trainers.ts).
  'smp-SM152': { ...ABILITY, charmedCharm: true },

  // Blissey – Happiness Supplement: once a turn, a Special Condition removed from the Active Pokémon.
  'sm8-153': {
    ...ABILITY,
    oncePerTurn: true,
    blocked: (s) => (s.me.active && hasSpecialCondition(s.me.active) ? null : 'Your Active Pokémon has no Special Conditions'),
    use: (ctx) => ctx.pend({ kind: 'removeCondition', source: 'Happiness Supplement', target: 'active' }),
  },

  // Ditto ◇ – Almighty Evolution: once a turn, any Stage 1 card from the hand onto it, not on the player's first turn nor the
  // turn it was put into play.
  'sm8-154': {
    ...ABILITY,
    oncePerTurn: true,
    blocked(s) {
      if (s.turn <= 2) return "You can't use Almighty Evolution during your first turn";
      if (pokemonAt(s.me, s.source)!.playedTurn === s.turn) return "You can't use Almighty Evolution the turn Ditto ◇ was put into play";
      if (isEvolved(s.cards, pokemonAt(s.me, s.source)!)) return 'Ditto ◇ has already evolved';
      return evolutionBlocked([s.me, s.opp], s.cards, true, pokemonAt(s.me, s.source)!) ?? (stageOnes(s).length ? null : 'You have no Stage 1 cards in your hand');
    },
    choices: (s) => [{ kind: 'handCard', field: 'cardUid', options: stageOnes(s), prompt: 'Almighty Evolution: choose a Stage 1 card from your hand' }],
    use(ctx) {
      const card = ctx.me.hand.find((c) => c.uid === ctx.choices.cardUid);
      if (!card) return;
      ctx.me.hand = ctx.me.hand.filter((c) => c !== card);
      evolveWith(ctx.state, ctx.me, ctx.source, card, 'with Almighty Evolution');
      playedFromHand(ctx.state, ctx.me, ctx.source);
    },
  },

  // Kecleon – Unit Color 1, Unit Color 3: with the Unit Energy of its types attached, it's those types.
  'sm8-161': { ...ABILITY, colorsNamed: { name: 'Unit Energy GrassFireWater', types: ['grass', 'fire', 'water'] } },
  'sm8-162': { ...ABILITY, colorsNamed: { name: 'Unit Energy FightingDarknessFairy', types: ['fighting', 'darkness', 'fairy'] } },

  // Trumbeak – Mountain Pass: from the hand, shown and put in the Lost Zone; the top card of the opponent's deck looked at, and a
  // Supporter card may be put in their Lost Zone.
  'sm8-165': {
    ...ABILITY,
    fromZone: 'hand',
    useFrom(ctx) {
      if (!ctx.opp.deck.length) return ctx.log("Mountain Pass: your opponent's deck is empty.");
      ctx.me.hand = ctx.me.hand.filter((c) => c !== ctx.card);
      (ctx.me.lostZone ??= []).push(ctx.card);
      ctx.log('Mountain Pass: Trumbeak is put in the Lost Zone.');
      ctx.pend({ kind: 'lookOppDeck', source: 'Mountain Pass', count: 1 });
      const top = ctx.opp.deck[0]!;
      if (trainerEffect(top.defId)?.supporter && lookupCard(ctx.state.cards, top.defId).kind === 'trainer') (ctx.state.queuedChoices ??= []).push({ player: ctx.me.id, source: 'Mountain Pass', kind: 'mayUse', power: 'mountainPass', target: 'active' });
    },
  },
};

