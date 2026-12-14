// Double Crisis (dc1) attack effects, by card id and attack name: the ones the shared wordings (ex-templates.ts, XY_TEMPLATES:
// Aqua Impact, Rock Stomp; Double Crisis prints its Energy as symbols, "{F}", which xyWording reads as words) don't play,
// and the attacks on Aqua Diffuser and Magma Pointer (Pokémon Tools whose attack a Team Aqua or Team Magma Pokémon can use,
// as G Booster's: dc1-trainers.ts). A "Team Aqua Pokémon" or "Team Magma Pokémon" is one with the team in its name, the EX
// series' Team Aqua's and Team Magma's Pokémon too (`teamPokemon`).
// From the text, agreed with the user (2026-12-13): Hail Storm and Hostile Fang read the Defending Pokémon's name as it is in play;
// Dual Blizzard discards 2 Water Energy, an amount (the user's, 2026-12-13: Double Aqua Energy alone is 2), then its 80 goes to 2 different
// Pokémon of the opponent's (the Active Pokémon with Weakness and Resistance, Benched ones without; only 1 if that's all
// there is); Venom Tail's Energy is discarded after the damage, if the Defending Pokémon has a Special Condition as the attack
// starts, the player's pick when the cards differ; Teampact flips a coin for each of the player's Team Aqua Pokémon in play,
// Team Aqua's Mightyena too; Call for Family finds up to 2 Basic Team Magma Pokémon (Team Magma's Groudon-EX too), as many
// as the Bench has room for; Team Play counts the Team Magma Pokémon on the player's Bench.
import type { AttackEffect } from '../attacks.js';
import type { CardLibrary } from '../cards.js';
import type { InPlayPokemon } from '../engine.js';
import { hasSpecialCondition, inPlayDef } from '../status.js';
import { template } from './bw2.js';
import { inPlay } from './common.js';
import { removeDefenderEnergy } from './dp1.js';

/** A Team Aqua or Team Magma Pokémon in play: one with the team in its name. */
export const teamPokemon = (cards: CardLibrary, p: InPlayPokemon | null | undefined, team: string) => !!p && inPlayDef(cards, p).name.includes(team);

/** "If your opponent's Active Pokémon is a [team] Pokémon, this attack does N more damage" (Hail Storm, Hostile Fang). */
const moreAgainst = (team: string, base: number, more: number): AttackEffect => ({ run: (ctx) => void ctx.hit(teamPokemon(ctx.state.cards, ctx.defender, team) ? base + more : base) });

export const DC1: Record<string, Record<string, AttackEffect>> = {
  // Team Aqua's Sealeo – Hail Storm: 60 more against a Team Magma Pokémon.
  'dc1-4': { 'Hail Storm': moreAgainst('Team Magma', 60, 60) },
  // Team Aqua's Walrein – Dual Blizzard: 2 Water Energy discarded, then 80 to 2 of the opponent's Pokémon (Dual Bullet's).
  'dc1-5': { 'Dual Blizzard': { ...template('snipeMany', 0, 'Dual Blizzard', 2, 80), discard: { count: 2, type: 'water', amount: true } } },
  // Team Aqua's Seviper – Venom Tail: with the Defending Pokémon affected by a Special Condition, an Energy off it.
  'dc1-9': {
    'Venom Tail': {
      run(ctx) {
        const poisoned = hasSpecialCondition(ctx.defender);
        ctx.hit(30);
        if (poisoned && ctx.opp.active === ctx.defender) removeDefenderEnergy(ctx, 1, 'Venom Tail');
      },
    },
  },
  // Team Aqua's Mightyena – Teampact: a coin for each of the player's Team Aqua Pokémon in play, 30 for each heads.
  'dc1-18': { Teampact: { run: (ctx) => void ctx.hit(30 * ctx.flips(inPlay(ctx.me).filter((p) => teamPokemon(ctx.state.cards, p, 'Team Aqua')).length)) } },
  // Team Magma's Mightyena – Hostile Fang: 40 more against a Team Aqua Pokémon.
  'dc1-19': { 'Hostile Fang': moreAgainst('Team Aqua', 80, 40) },
  // Team Magma's Zangoose – Call for Family: up to 2 Basic Team Magma Pokémon from the deck onto the Bench. Team Play: 20 for each
  // Team Magma Pokémon on the player's Bench.
  'dc1-22': {
    'Call for Family': { run: (ctx) => void (ctx.me.deck.length && ctx.pend({ kind: 'pickFromDeck', source: 'Call for Family', filter: 'ownerBasic', name: 'Team Magma', toBench: true, count: 2, optional: true })) },
    'Team Play': { run: (ctx) => void ctx.hit(20 * ctx.me.bench.filter((p) => teamPokemon(ctx.state.cards, p, 'Team Magma')).length) },
  },
  // Aqua Diffuser (the Pokémon Tool's attack, a Team Aqua Pokémon's): the Defending Pokémon is Confused and Poisoned.
  'dc1-23': {
    'Aqua Diffuser': {
      run(ctx) {
        ctx.inflict('confused');
        ctx.inflict('poisoned');
      },
    },
  },
  // Magma Pointer (the Pokémon Tool's attack, a Team Magma Pokémon's): 20 to 1 of the opponent's Pokémon.
  'dc1-24': { 'Magma Pointer': template('snipe', 0, 'Magma Pointer', 20) },
};
