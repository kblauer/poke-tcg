// Generations (g1) Abilities, by card id: the ones the word-for-word reprints (bw-reprints.ts) don't play. Every Ability is a
// kind of its own (agreed: ABILITY). Shadow Ear moves a damage counter as Sinister Hand does (bw7-powers.ts), from the
// player's own Pokémon to the opponent's; Flash Fire is Legends Awakened Heatran's (dp6-powers.ts) as an Ability, from any of
// the player's other Pokémon; Drag Along is Destiny Burst's (xy1-powers.ts) Knocking the Attacking Pokémon Out.
// From the text, agreed with the user (2026-12-13): Shadow Ear may Knock Out the opponent's Pokémon it moves the counter to (as Damage
// Swap) and can't move it to a Pokémon with θ Stop; Flash Fire's Fire Energy is an Energy card providing Fire (Rainbow Energy
// too, as Heatran's), from another of the player's Pokémon; Drag Along works only as the Active Pokémon Knocked Out by the
// opponent's attack's damage, Knocking Out the Pokémon that is the opponent's Active one then (no damage: nothing prevents it
// but θ Stop).
import { type Target } from '../engine.js';
import { ownTargets, pokemonAt, type PowerEffect, type PowerSituation } from '../powers.js';
import { addLog, countersMoved, flipCoin, inPlayDef, pokemonName, thetaStop } from '../status.js';
import { ABILITY, energyCardOf, onlyActive } from './common.js';

/** Flash Fire: the player's other Pokémon with an Energy card providing Fire attached. */
const fireDonors = (s: PowerSituation): Target[] => ownTargets(s.me).filter((t) => t !== s.source && pokemonAt(s.me, t)!.energy.some((e) => !e.provides && energyCardOf(s.cards, e, 'fire')));

/** Shadow Ear: the opponent's Pokémon a damage counter can go to (not one with θ Stop). */
const oppTargets = (s: PowerSituation): Target[] => ownTargets(s.opp).filter((t) => !thetaStop(s.cards, pokemonAt(s.opp, t)!));

export const G1_POWERS: Record<string, PowerEffect> = {
  // Meowstic-EX – Shadow Ear: once a turn, as the Active Pokémon, a damage counter from one of the player's Pokémon to one of the opponent's.
  'g1-37': {
    ...ABILITY,
    oncePerTurn: true,
    blocked(s) {
      const active = onlyActive(s, 'Meowstic-EX');
      if (active) return active;
      if (!ownTargets(s.me).some((t) => pokemonAt(s.me, t)!.damage >= 10)) return 'None of your Pokémon have damage counters';
      return oppTargets(s).length ? null : "There is none of your opponent's Pokémon to move a damage counter to";
    },
    choices: (s) => [
      { kind: 'ownPokemon', field: 'from', options: ownTargets(s.me).filter((t) => pokemonAt(s.me, t)!.damage >= 10), prompt: 'Move a damage counter from' },
      { kind: 'oppPokemon', field: 'oppTo', options: oppTargets(s), prompt: "Move it to which of your opponent's Pokémon?" },
    ],
    use(ctx) {
      const from = pokemonAt(ctx.me, ctx.choices.from!);
      const to = pokemonAt(ctx.opp, ctx.choices.oppTo!);
      if (!from || !to || from.damage < 10) return;
      from.damage -= 10;
      countersMoved(ctx.state, from, 10);
      to.damage += 10;
      ctx.log(`Shadow Ear: moved a damage counter from ${pokemonName(ctx.state, from)} to ${pokemonName(ctx.state, to)}.`);
    },
  },

  // Flareon-EX – Flash Fire: once a turn, a Fire Energy moved from another of the player's Pokémon to it.
  'g1-RC6': {
    ...ABILITY,
    oncePerTurn: true,
    blocked: (s) => (fireDonors(s).length ? null : 'None of your other Pokémon have Fire Energy attached'),
    choices(s, c) {
      const from = c.from === undefined ? null : pokemonAt(s.me, c.from);
      return [
        { kind: 'ownPokemon', field: 'from', options: fireDonors(s), prompt: 'Move a Fire Energy from' },
        ...(from ? [{ kind: 'attachedEnergy' as const, field: 'energyUid' as const, options: from.energy.filter((e) => !e.provides && energyCardOf(s.cards, e, 'fire')), prompt: 'Choose the Fire Energy to move to Flareon-EX' }] : []),
      ];
    },
    use(ctx) {
      const from = ctx.choices.from === undefined ? null : pokemonAt(ctx.me, ctx.choices.from);
      const card = from?.energy.find((e) => e.uid === ctx.choices.energyUid && !e.provides && energyCardOf(ctx.state.cards, e, 'fire'));
      if (!from || !card || from === ctx.source) return;
      from.energy = from.energy.filter((e) => e !== card);
      ctx.source.energy.push(card);
      ctx.log(`Flash Fire: moved a Fire Energy from ${pokemonName(ctx.state, from)} to ${pokemonName(ctx.state, ctx.source)}.`);
    },
  },

  // Froslass – Drag Along: as the Active Pokémon, Knocked Out by the opponent's attack's damage, heads Knocks the Attacking Pokémon Out.
  'g1-RC8': {
    ...ABILITY,
    onKnockedOutByAttack(state, owner, pokemon, taker) {
      if (owner.active !== pokemon || !taker.active || !flipCoin(state, 'Drag Along', owner.id)) return;
      taker.active.damage = Math.max(taker.active.damage, inPlayDef(state.cards, taker.active).hp);
      addLog(state, `Drag Along: ${pokemonName(state, taker.active)} is Knocked Out.`, owner.id);
      return true;
    },
  },
};
