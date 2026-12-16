// Furious Fists (xy3) Abilities, by card id. Every Ability is a kind of its own (agreed: ABILITY). Several are the engine's own
// rules, named by a flag: King's Song (attackError), Ice Shield, Shining Spirit, Secret Key and Echolocation (attacks.ts:
// Echolocation is Smooth Coat's coin, `cottonSpore`), Thick Fat (`typeGuard`), Fighting Fury (`allyMore`, as Fight Song).
// Machamp (xy3-46) reprints the XY Black Star Promo XY13 word for word, so its Fighting Fury is keyed on that first print
// (`xyp-XY13`); Hawlucha-EX's Counterattack is Counterattack Quills (Flashfire's Qwilfish).
// Agreed with the user (2026-12-13), every reading here: Wafting Scent's Grass Energy is any Energy providing Grass (as XY's readings), the player's pick when the
// cards differ, and its Special Conditions are checked one by one (afflictBetweenTurns); King's Song and Fighting Fury work
// from anywhere in play, Fighting Fury adding up, one for each Machamp; Ice Shield adds up, one for each Aurorus, and works
// only against the opponent's attacks; Victory Kiss needs damage on the Active Pokémon to heal; Teleport Room discards the
// Stadium in play, whoever's, and takes a Stadium with another name from the player's discard pile (not the one just
// discarded); Thick Fat counts the attacker's types (as the older Thick Fat); Secret Key changes only a Resistance that's
// there (a Fairy Pokémon with none gets none); Bust In works only as Dragonite-EX is benched from the hand (not by an
// effect), moves basic Energy cards from any of the player's other Pokémon one at a time, and switches only if one moved;
// Energy Evolution (XY's) works on a basic Energy card attached from the hand, into a card of the Energy's type, and keeps
// evolving's usual limits (evolveError: not on the first turn, nor on an Eevee played this turn).
import { hasType, isBasicEnergy, lookupCard, type EnergyType, type PokemonCardDef } from '../cards.js';
import { afflictBetweenTurns, counts, energyPool, evolveError, retireStadium, type CardInstance, type InPlayPokemon } from '../engine.js';
import { pokemonAt, type PowerEffect, type PowerSituation } from '../powers.js';
import { toDiscard, cleanCard, pokemonName, stadiumInPlay, activeStadium } from '../status.js';
import { askStadiumFacing } from '../trainers.js';
import { ABILITY, onlyBenched } from './common.js';
import { trainerEffect } from './index.js';
import { XY2_POWERS } from './xy2-powers.js';

/** The Energy cards attached to a Pokémon that provide Grass (Wafting Scent). */
const grassOn = (p: InPlayPokemon, cards: PowerSituation['cards']) => p.energy.filter((e) => !e.provides && energyPool({ ...p, energy: [e] }, cards).some((t) => counts(t, 'grass')));

/** The Stadium cards in the player's discard pile Teleport Room can put into play: not of the name in play. */
const teleportable = (s: { me: Pick<PowerSituation['me'], 'discard'>; cards: PowerSituation['cards']; stadiumCard?: CardInstance | null }) => {
  const inPlay = s.stadiumCard ? lookupCard(s.cards, s.stadiumCard.defId).name : null;
  return inPlay ? s.me.discard.filter((c) => !!trainerEffect(c.defId)?.stadium && lookupCard(s.cards, c.defId).name !== inPlay) : [];
};

const BASIC_TYPES: EnergyType[] = ['grass', 'fire', 'water', 'lightning', 'psychic', 'fighting', 'darkness', 'metal', 'fairy'];

export const XY3_POWERS: Record<string, PowerEffect> = {
  // Victreebel – Wafting Scent: once a turn, a Grass Energy attached to it discarded; the opponent's Active Pokémon is now Confused and Poisoned.
  'xy3-3': {
    ...ABILITY,
    oncePerTurn: true,
    blocked: (s) => (grassOn(pokemonAt(s.me, s.source)!, s.cards).length ? null : 'It has no Grass Energy attached'),
    choices: (s) => [{ kind: 'attachedEnergy', field: 'energyUid', options: grassOn(pokemonAt(s.me, s.source)!, s.cards), prompt: 'Wafting Scent: choose a Grass Energy to discard' }],
    use(ctx) {
      const card = grassOn(ctx.source, ctx.state.cards).find((e) => e.uid === ctx.choices.energyUid);
      if (!card) return;
      ctx.source.energy = ctx.source.energy.filter((e) => e !== card);
      toDiscard(ctx.me, cleanCard(card));
      ctx.log(`Wafting Scent: discarded ${lookupCard(ctx.state.cards, card.defId).name}.`);
      const target = ctx.opp.active;
      if (!target) return;
      afflictBetweenTurns(ctx.state, ctx.opp.id, target, 'confused');
      afflictBetweenTurns(ctx.state, ctx.opp.id, target, 'poisoned');
    },
  },

  // Politoed – King's Song: the player's Poliwag, Poliwhirl and Poliwrath ignore the Colorless Energy in their attacks' costs.
  'xy3-18': { ...ABILITY, kingsSong: ['Poliwag', 'Poliwhirl', 'Poliwrath'] },

  // Aurorus – Ice Shield: 20 less from the opponent's attacks to the player's Water Pokémon with Water Energy attached.
  'xy3-26': { ...ABILITY, allyGuardWith: { type: 'water', amount: 20 } },

  // Jynx – Victory Kiss: once a turn, from the Bench, 10 damage healed from the player's Active Pokémon.
  'xy3-37': {
    ...ABILITY,
    oncePerTurn: true,
    blocked: (s) => onlyBenched(s, 'Jynx') ?? (s.me.active?.damage ? null : 'Your Active Pokémon has no damage to heal'),
    use(ctx) {
      const active = ctx.me.active;
      if (!active?.damage) return;
      active.damage -= 10;
      ctx.log(`Victory Kiss healed 10 damage from ${pokemonName(ctx.state, active)}.`);
    },
  },

  // Gothitelle – Teleport Room: once a turn, the Stadium in play discarded, and a Stadium with another name from the discard pile put into play.
  'xy3-41': {
    ...ABILITY,
    oncePerTurn: true,
    blocked: (s) => (!s.stadiumCard ? 'There is no Stadium card in play' : teleportable(s).length ? null : 'You have no Stadium card with another name in your discard pile'),
    choices: (s) => [{ kind: 'discardCard', field: 'cardUid', options: teleportable(s), prompt: 'Teleport Room: choose a Stadium card to put into play' }],
    use(ctx) {
      const card = teleportable({ me: ctx.me, cards: ctx.state.cards, stadiumCard: stadiumInPlay(ctx.state)?.card ?? null }).find((c) => c.uid === ctx.choices.cardUid);
      if (!card) return;
      retireStadium(ctx.state);
      ctx.me.discard = ctx.me.discard.filter((c) => c !== card);
      ctx.state.stadium = { card, owner: ctx.me.id };
      delete ctx.state.stadiumUsedTurn;
      ctx.log(`Teleport Room: put ${lookupCard(ctx.state.cards, card.defId).name} into play.`);
      // Parallel City: the player says which way it faces.
      askStadiumFacing(ctx.state);
    },
  },

  // Machamp (XY13, reprinted as xy3-46) – Fighting Fury: 20 more from the player's Fighting Pokémon to the opponent's Active Pokémon.
  'xyp-XY13': { ...ABILITY, allyMore: { amount: 20, type: 'fighting' } },

  // Hariyama – Thick Fat: 30 less from attacks by Fire or Water Pokémon.
  'xy3-52': { ...ABILITY, typeGuard: { types: ['fire', 'water'], amount: 30 } },

  // Hawlucha – Shining Spirit: its attacks' damage isn't affected by Weakness or Resistance.
  'xy3-63': { ...ABILITY, shiningSpirit: true },

  // Hawlucha-EX – Counterattack: as Counterattack Quills (Flashfire's Qwilfish).
  'xy3-64': XY2_POWERS['xy2-21']!,

  // Klefki – Secret Key: the player's Fairy Pokémon's Resistance is now -40.
  'xy3-73': { ...ABILITY, resistanceTo: { type: 'fairy', amount: 40 } },

  // Dragonite-EX – Bust In: benched from the hand, basic Energy may move to it from the player's other Pokémon; if any do, it's switched in.
  'xy3-74': {
    ...ABILITY,
    onPlayFromHand(state, owner, pokemon) {
      const slot = owner.bench.indexOf(pokemon);
      if (slot < 0 || pokemon.evolvedFrom.length) return;
      const any = [owner.active, ...owner.bench].some((p) => p && p !== pokemon && p.energy.some((e) => !e.provides && isBasicEnergy(lookupCard(state.cards, e.defId))));
      if (any) state.pendingChoice = { player: owner.id, source: 'Bust In', kind: 'moveAttached', target: slot, switchAfter: true };
    },
  },

  // Noivern – Echolocation: damage to it from any attack prevented on heads (as Smooth Coat).
  'xy3-77': { ...ABILITY, cottonSpore: true },

  // Eevee – Energy Evolution: a basic Energy card attached to it from the hand lets its player evolve it from the deck into a card of that type.
  'xy3-80': {
    ...ABILITY,
    onEnergyFromHand(state, owner, pokemon, target, energy) {
      const card = lookupCard(state.cards, energy.defId);
      if (!isBasicEnergy(card) || card.kind !== 'energy') return;
      const type = card.energyType;
      if (!BASIC_TYPES.includes(type)) return;
      const sides = state.playerOrder.map((id) => state.players[id]!);
      const fits = (d: PokemonCardDef) => !d.trainerText && hasType(d, type) && !evolveError(d, pokemon, state.cards, state.turn, sides, activeStadium(state)?.card, false);
      const names = [...new Set(owner.deck.map((c: CardInstance) => lookupCard(state.cards, c.defId)).filter((d): d is PokemonCardDef => d.kind === 'pokemon' && fits(d)).map((d) => d.name))];
      if (names.length) state.pendingChoice = { player: owner.id, source: 'Energy Evolution', kind: 'evolveFromDeck', target, names, optional: true };
    },
  },
};
