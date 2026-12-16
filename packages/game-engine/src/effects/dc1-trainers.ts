// Double Crisis (dc1) Trainer cards and Special Energy, by card id. Team Aqua Admin, Team Aqua Grunt, Team Magma Admin and Team
// Magma Grunt are Supporters; Team Aqua's Secret Base and Team Magma's Secret Base are Stadiums (Team Magma's read in engine.ts'
// PLAY_BENCH, as Team Magma Hideout); Aqua Diffuser and Magma Pointer are Pokémon Tools with an attack that only a Team Aqua or
// Team Magma Pokémon can use (`technicalMachine` and `machineFor`, as G Booster; their attacks in dc1.ts); the Great Balls are
// Items. Double Aqua Energy and Double Magma Energy provide 2 Water or 2 Fighting Energy (card-fixes.ts), go only on a Pokémon
// with their team in its name and are discarded from any other (`onlyName`, refreshHideout), and are discarded at the end of
// their owner's turn (betweenTurns, as Aqua Energy).
// From the text, agreed with the user (2026-12-13): a Team Aqua (Team Magma) Pokémon is one with the team in its name, the EX series'
// Team Aqua's and Team Magma's Pokémon too; Aqua Diffuser and Magma Pointer can be attached to any Pokémon (only a Team Aqua or
// Team Magma Pokémon can use the attack); Team Aqua Admin's Energy card is any basic Energy card; the Grunts can discard any
// card, the extra card drawn for a Team Aqua (Team Magma) Pokémon card; the Great Balls find a Basic Team Aqua (Team Magma)
// Pokémon and a basic Water (Fighting) Energy card, either or both, one search after the other; Team Magma Admin can't be played
// with no Team Magma Pokémon in the discard pile, and the player may stop sooner (as Super Rod); Team Magma's Secret Base puts
// its 2 damage counters on a Basic Pokémon put onto the Bench from the hand (not a Trainer card played as a Pokémon), either
// player's; Team Aqua's Secret Base adds up with Sludge Festival.
import { isBasicEnergy, isPokemonCard, lookupCard, type Attack, type PokemonCardDef } from '../cards.js';
import { def, otherHandCards, type EnergyEffect, type TrainerEffect, type TrainerSituation } from '../trainers.js';
import { teamPokemon } from './dc1.js';
import { tool } from './neo1-trainers.js';
import { toDiscard } from '../status.js';

/** A Pokémon Tool whose attack only a Pokémon with `team` in its name can use (Aqua Diffuser, Magma Pointer). */
const teamTool = (name: string, team: string, technicalMachine: Attack): TrainerEffect => ({ ...tool(name), technicalMachine, machineFor: (d) => d.name.includes(team) });

/** Grunt: a card from the hand discarded, then 3 drawn (4 for a Pokémon card with `team` in its name). */
const grunt = (team: string): TrainerEffect => ({
  supporter: true,
  blocked: (s) => (otherHandCards(s).length ? null : 'You have no other card in your hand to discard'),
  choices: (s) => [{ kind: 'cards', field: 'handUids', min: 1, max: 1, options: otherHandCards(s), prompt: 'Choose a card from your hand to discard' }],
  play(ctx) {
    const [card] = ctx.fromHand(ctx.me, ctx.choices.handUids!);
    if (!card) return;
    toDiscard(ctx.me, card);
    const d = lookupCard(ctx.state.cards, card.defId);
    ctx.log(`Discarded ${d.name}.`);
    ctx.draw(ctx.me, isPokemonCard(d) && d.name.includes(team) ? 4 : 3);
  },
});

/** Team Great Ball: a Basic Pokémon with `team` in its name and a basic Energy card of `type` from the deck, shown. */
const greatBall = (team: string, type: 'water' | 'fighting'): TrainerEffect => ({
  blocked: (s) => (s.deckCount ? null : 'Your deck is empty'),
  play(ctx) {
    const source = `${team}'s Great Ball`;
    ctx.pend({ kind: 'pickFromDeck', source, filter: 'ownerBasic', name: team, reveal: true, optional: true });
    (ctx.state.queuedChoices ??= []).push({ player: ctx.me.id, source, kind: 'pickFromDeck', filter: 'energyType', type, reveal: true, optional: true });
  },
});

/** Team Aqua Admin: the player's Active Pokémon is a Team Aqua Pokémon, and a basic Energy card is in the discard pile. */
const adminBlocked = (s: TrainerSituation) =>
  !teamPokemon(s.cards, s.me.active, 'Team Aqua') ? 'Your Active Pokémon is not a Team Aqua Pokémon' : s.me.discard.some((c) => isBasicEnergy(def(s, c))) ? null : 'You have no basic Energy cards in your discard pile';

/** A Double Aqua (Magma) Energy: only on a Pokémon with `team` in its name. */
const teamEnergy = (name: string, team: string): EnergyEffect => ({
  onlyName: team,
  attachError: (pokemon: PokemonCardDef) => (pokemon.name.includes(team) ? null : `${name} can only be attached to ${team} Pokémon`),
});

export const DC1_TRAINERS: Record<string, TrainerEffect> = {
  // Aqua Diffuser, Magma Pointer: Pokémon Tools with an attack for a Team Aqua (Team Magma) Pokémon.
  'dc1-23': teamTool('Aqua Diffuser', 'Team Aqua', { name: 'Aqua Diffuser', cost: ['water'], damage: 0, damageText: null, text: "Your opponent's Active Pokémon is now Confused and Poisoned." }),
  'dc1-24': teamTool('Magma Pointer', 'Team Magma', { name: 'Magma Pointer', cost: ['fighting'], damage: 0, damageText: null, text: "This attack does 20 damage to 1 of your opponent's Pokémon. (Don't apply Weakness and Resistance for Benched Pokémon.)" }),

  // Team Aqua Admin (Supporter): a basic Energy card from the discard pile to the player's Active Team Aqua Pokémon.
  'dc1-25': {
    supporter: true,
    blocked: adminBlocked,
    play: (ctx) => ctx.pend({ kind: 'attachFromDiscard', source: 'Team Aqua Admin', count: 1, target: 'active' }),
  },

  // Team Aqua Grunt, Team Magma Grunt (Supporters).
  'dc1-26': grunt('Team Aqua'),
  'dc1-30': grunt('Team Magma'),

  // Team Aqua's Great Ball, Team Magma's Great Ball.
  'dc1-27': greatBall('Team Aqua', 'water'),
  'dc1-31': greatBall('Team Magma', 'fighting'),

  // Team Aqua's Secret Base: a Pokémon without Team Aqua in its name retreats for 1 more.
  'dc1-28': { stadium: true, retreatModifier: (pokemon) => (pokemon.name.includes('Team Aqua') ? 0 : 1) },

  // Team Magma Admin (Supporter): up to 3 Team Magma Pokémon from the discard pile into the hand.
  'dc1-29': {
    supporter: true,
    blocked: (s) => (s.me.discard.some((c) => isPokemonCard(def(s, c)) && def(s, c).name.includes('Team Magma')) ? null : 'You have no Team Magma Pokémon in your discard pile'),
    play: (ctx) => ctx.pend({ kind: 'discardToHand', source: 'Team Magma Admin', count: 3, filter: 'magmaPokemon' }),
  },

  // Team Magma's Secret Base: 2 damage counters on a Basic Pokémon (but a Team Magma Pokémon) put onto the Bench from the hand (engine.ts).
  'dc1-32': { stadium: true },
};

export const DC1_ENERGY: Record<string, EnergyEffect> = {
  // Double Aqua Energy, Double Magma Energy: 2 Water or Fighting Energy on a Team Aqua (Team Magma) Pokémon; discarded at the end of the turn.
  'dc1-33': teamEnergy('Double Aqua Energy', 'Team Aqua'),
  'dc1-34': teamEnergy('Double Magma Energy', 'Team Magma'),
};
