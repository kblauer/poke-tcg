// Ancient Origins (xy7) Abilities, by card id. Every Ability is a kind of its own (agreed: ABILITY). Several are the engine's own
// rules, named by a flag: Irritating Pollen (trainerError, as Magic Room for both players), Flare Effect, Aqua Effect and
// Electric Effect (refreshHideout's `stageOneType`), Double Type (refreshHideout's `alwaysTypes`), Renegade Pulse (attacks.ts,
// Safeguard's `guardFrom` for Mega Evolution Pokémon). Hoopa-EX's Scoundrel Ring is keyed on its first print, the promo XY71.
// From the text, agreed with the user (2026-12-13): Irritating Pollen works from the Bench too, for both players (its own player's Items
// too); Poisonous Nest can be used while either Active Pokémon isn't a Grass Pokémon, each non-Grass one Poisoned (the opponent's
// first); Flare Effect, Aqua Effect and Electric Effect add the type to each of the player's Stage 1 Pokémon, themselves
// included (not Stage 2, Mega Evolution or BREAK), and several add up; Farewell Letter discards Unown and everything attached
// (no Prize card), then draws 1, only from the Bench; Double Type is both types while in play (its Weakness and Resistance
// unchanged); Scoundrel Ring finds up to 3 Pokémon-EX (Mega Evolutions too) not named Hoopa-EX, shown, only when Hoopa-EX is
// put onto the Bench from the hand; Magnetic Warp needs a Benched Pokémon of the player's, and the opponent's switch is
// theirs to pick (none with no Bench); Bright Heal needs a damaged Pokémon; Renegade Pulse covers Primal Reversion Pokémon
// too; Water Down's "Water Energy card" is basic or Special, from the hand by any means (the turn's attachment or an effect),
// and its Goomy goes onto the Bench only while there's room. The user's (2026-12-13), θ Stop: Magnetic Warp can't move the
// opponent's θ Stop Pokémon, so their switch is undone when it would take it out of (or put it into) the Active Spot.
import { hasType } from '../cards.js';
import { afflictBetweenTurns, type InPlayPokemon } from '../engine.js';
import type { PowerEffect, PowerSituation } from '../powers.js';
import { toDiscard, addLog, cardsOf, inPlayDef, openBenchSlot, pokemonName, activeStadium } from '../status.js';
import { swapActive, type PendingChoice } from '../trainers.js';
import { ABILITY, benchedSlots, energyCardOf } from './common.js';

/** Bright Heal: the player's Pokémon with damage. */
const damaged = (s: Pick<PowerSituation, 'me'>) => [s.me.active, ...s.me.bench].filter((p): p is InPlayPokemon => !!p && p.damage > 0);

/** Poisonous Nest: the Active Pokémon that aren't Grass Pokémon. */
const nestTargets = (s: Pick<PowerSituation, 'me' | 'opp' | 'cards'>) => [s.opp.active, s.me.active].filter((p): p is InPlayPokemon => !!p && !hasType(inPlayDef(s.cards, p), 'grass'));

export const XY7_POWERS: Record<string, PowerEffect> = {
  // Vileplume – Irritating Pollen: neither player can play Item cards (trainerError).
  'xy7-3': { ...ABILITY, irritatingPollen: true },

  // Ariados – Poisonous Nest: once a turn, both Active Pokémon (but Grass Pokémon) Poisoned.
  'xy7-6': {
    ...ABILITY,
    oncePerTurn: true,
    blocked: (s) => (nestTargets(s).length ? null : 'Both Active Pokémon are Grass Pokémon'),
    use(ctx) {
      for (const [side, p] of [[ctx.opp, ctx.opp.active], [ctx.me, ctx.me.active]] as const) {
        if (p && !hasType(inPlayDef(ctx.state.cards, p), 'grass')) afflictBetweenTurns(ctx.state, side.id, p, 'poisoned');
      }
    },
  },

  // Flareon, Vaporeon, Jolteon – Flare Effect, Aqua Effect, Electric Effect: the player's Stage 1 Pokémon are that type too.
  'xy7-13': { ...ABILITY, stageOneType: 'fire' },
  'xy7-22': { ...ABILITY, stageOneType: 'water' },
  'xy7-26': { ...ABILITY, stageOneType: 'lightning' },

  // Unown – Farewell Letter: once a turn, on the Bench, it and everything attached discarded (not a Knock Out); a card drawn.
  'xy7-30': {
    ...ABILITY,
    oncePerTurn: true,
    blocked: (s) => (s.source === 'active' ? 'Unown must be on your Bench' : null),
    use(ctx) {
      const slot = ctx.sourceTarget;
      if (slot === 'active' || ctx.me.bench[slot] !== ctx.source) return;
      ctx.me.bench[slot] = null;
      toDiscard(ctx.me, ...cardsOf(ctx.source));
      ctx.log(`Farewell Letter: discarded ${pokemonName(ctx.state, ctx.source)} and all cards attached to it.`);
      const drawn = ctx.me.deck.shift();
      if (!drawn) return ctx.log('The deck is empty.');
      ctx.me.hand.push(drawn);
      ctx.log('Drew a card.');
    },
  },

  // Golurk – Double Type: Psychic and Fighting while it's in play (refreshHideout).
  'xy7-35': { ...ABILITY, alwaysTypes: ['psychic', 'fighting'] },

  // Hoopa-EX (XY71, its first print) – Scoundrel Ring: benched from the hand, up to 3 Pokémon-EX (not Hoopa-EX) from the deck, shown.
  'xyp-XY71': {
    ...ABILITY,
    onPlayFromHand(state, owner, pokemon) {
      if (pokemon.evolvedFrom.length || !owner.bench.includes(pokemon) || !owner.deck.length) return;
      state.pendingChoice = { player: owner.id, source: 'Scoundrel Ring', kind: 'pickFromDeck', filter: 'pokemonEXExcept', name: 'Hoopa-EX', reveal: true, optional: true, count: 3 };
    },
  },

  // Metagross – Magnetic Warp: once a turn, the Active Pokémon switched with a Benched one; then the opponent switches theirs.
  'xy7-49': {
    ...ABILITY,
    oncePerTurn: true,
    blocked: (s) => (benchedSlots(s.me.bench).length ? null : 'You have no Benched Pokémon'),
    choices: (s) => [{ kind: 'ownPokemon', field: 'to', options: benchedSlots(s.me.bench), prompt: 'Magnetic Warp: choose one of your Benched Pokémon to switch with your Active Pokémon' }],
    use(ctx) {
      const slot = ctx.choices.to;
      if (slot === undefined || slot === 'active' || !ctx.me.bench[slot] || !swapActive(ctx.state, ctx.me, slot)) return;
      const opp = ctx.opp;
      const slots = benchedSlots(opp.bench);
      if (!opp.active || !slots.length) return;
      addLog(ctx.state, 'Magnetic Warp: your opponent switches their Active Pokémon.', ctx.me.id);
      if (slots.length === 1) return void swapActive(ctx.state, opp, slots[0]!);
      const choice: PendingChoice = { player: opp.id, source: 'Magnetic Warp', kind: 'switchIn' };
      if (ctx.state.pendingChoice) (ctx.state.queuedChoices ??= []).push(choice);
      else ctx.state.pendingChoice = choice;
    },
  },

  // Gardevoir – Bright Heal: once a turn, 20 healed from each of the player's Pokémon.
  'xy7-54': {
    ...ABILITY,
    oncePerTurn: true,
    blocked: (s) => (damaged(s).length ? null : 'None of your Pokémon has any damage'),
    use(ctx) {
      for (const p of damaged(ctx)) {
        const healed = Math.min(20, p.damage);
        p.damage -= healed;
        ctx.log(`Bright Heal: healed ${healed} damage from ${pokemonName(ctx.state, p)}.`);
      }
    },
  },

  // Giratina-EX – Renegade Pulse: nothing from attacks by the opponent's Mega Evolution Pokémon, damage included (attacks.ts).
  'xy7-57': { ...ABILITY, guardFrom: 'mega' },

  // Goomy – Water Down: a Water Energy card attached to it from the hand, a Goomy may come from the deck onto the Bench.
  'xy7-58': {
    ...ABILITY,
    onEnergyFromHand(state, owner, _pokemon, _target, energy) {
      if (!energyCardOf(state.cards, energy, 'water') || !owner.deck.length || openBenchSlot(owner, state.cards, activeStadium(state)?.card) < 0) return;
      const choice: PendingChoice = { player: owner.id, source: 'Water Down', kind: 'pickFromDeck', filter: 'named', name: 'Goomy', toBench: true, optional: true };
      if (state.pendingChoice) (state.queuedChoices ??= []).push(choice);
      else state.pendingChoice = choice;
    },
  },
};
