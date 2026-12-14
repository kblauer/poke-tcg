// Double Crisis (dc1) Abilities, by card id. Every Ability is a kind of its own (agreed: ABILITY). Power Saver is EX Team
// Magma vs Team Aqua's (attackError) with 4 in place of 3 (`powerSaverMax`); Sludge Festival is the engine's (retreatBodies);
// Magma Switch is EX Team Magma vs Team Aqua's the other way round (to a Team Magma Pokémon, from any of the player's).
// From the text, agreed with the user (2026-12-13): Power Saver counts both players' Team Aqua (Team Magma) Pokémon in play, the EX
// series' Team Aqua's and Team Magma's Pokémon too, and while Abilities are switched off (Garbotoxin) its Pokémon can attack;
// Sludge Festival adds up, 1 for each working Team Aqua's Muk in play, either player's; Burning Draft's Fighting or Fire
// Energy card is basic or Special (energyCardOf, as Dynamotor's); Magma Switch moves one basic Energy card from any of the
// player's Pokémon to another of them with Team Magma in its name, once a turn for each Claydol; Aqua Search finds any Team
// Aqua Pokémon card (Team Aqua's Kyogre-EX too), once a turn for each Sharpedo.
import { isBasicEnergy, lookupCard } from '../cards.js';
import type { Target } from '../engine.js';
import { attachBlocked, ownTargets, pokemonAt, type PowerEffect, type PowerSituation } from '../powers.js';
import { pokemonName } from '../status.js';
import { ABILITY } from './common.js';
import { teamPokemon } from './dc1.js';
import { energyCardOf } from './ex2.js';

/** The Fighting or Fire Energy cards in the player's discard pile (Burning Draft). */
const draftable = (s: Pick<PowerSituation, 'me' | 'cards'>) => s.me.discard.filter((c) => lookupCard(s.cards, c.defId).kind === 'energy' && (energyCardOf(s.cards, c, 'fighting') || energyCardOf(s.cards, c, 'fire')));

/** Magma Switch: the player's Pokémon with a basic Energy card attached, and the Team Magma Pokémon they can go to. */
const basicOn = (s: Pick<PowerSituation, 'me' | 'cards'>, t: Target) => pokemonAt(s.me, t)!.energy.filter((e) => !e.provides && isBasicEnergy(lookupCard(s.cards, e.defId)));
const magmaTargets = (s: Pick<PowerSituation, 'me' | 'cards'>, from?: Target) => ownTargets(s.me).filter((t) => t !== from && teamPokemon(s.cards, pokemonAt(s.me, t), 'Team Magma'));
const switchFrom = (s: Pick<PowerSituation, 'me' | 'cards'>) => ownTargets(s.me).filter((t) => basicOn(s, t).length && magmaTargets(s, t).length);

export const DC1_POWERS: Record<string, PowerEffect> = {
  // Team Magma's Camerupt – Burning Draft: once a turn, a Fighting or Fire Energy card from the discard pile to it.
  'dc1-2': {
    ...ABILITY,
    oncePerTurn: true,
    blocked: (s) => (draftable(s).length ? null : 'No Fighting or Fire Energy cards in your discard pile'),
    choices: (s) => [{ kind: 'discardCard', field: 'cardUid', options: draftable(s), prompt: 'Choose a Fighting or Fire Energy card from your discard pile' }],
    use(ctx) {
      const card = ctx.me.discard.find((c) => c.uid === ctx.choices.cardUid);
      if (!card) return;
      const blocked = attachBlocked(ctx.state.cards, [ctx.me, ctx.opp], ctx.source, card);
      if (blocked) return ctx.log(blocked);
      ctx.me.discard = ctx.me.discard.filter((c) => c !== card);
      ctx.source.energy.push(card);
      ctx.log(`Burning Draft: attached ${lookupCard(ctx.state.cards, card.defId).name} to ${pokemonName(ctx.state, ctx.source)}.`);
    },
  },

  // Team Aqua's Kyogre-EX, Team Magma's Groudon-EX – Power Saver: it can't attack while 4 or fewer Pokémon in play have its team in their names.
  'dc1-6': { ...ABILITY, powerSaver: 'Team Aqua', powerSaverMax: 4 },
  'dc1-15': { ...ABILITY, powerSaver: 'Team Magma', powerSaverMax: 4 },

  // Team Aqua's Muk – Sludge Festival: every Pokémon in play but Team Aqua Pokémon retreats for 1 more (retreatBodies).
  'dc1-8': { ...ABILITY, sludgeFestival: 'Team Aqua' },

  // Team Magma's Claydol – Magma Switch: once a turn, a basic Energy card from one of the player's Pokémon to a Team Magma Pokémon.
  'dc1-11': {
    ...ABILITY,
    oncePerTurn: true,
    blocked: (s) => (switchFrom(s).length ? null : 'None of your Pokémon has a basic Energy card to move to another of your Team Magma Pokémon'),
    choices(s, c) {
      const from = c.from === undefined ? null : pokemonAt(s.me, c.from);
      return [
        { kind: 'ownPokemon', field: 'from', options: switchFrom(s), prompt: 'Choose one of your Pokémon to move a basic Energy card from' },
        ...(from ? [{ kind: 'attachedEnergy' as const, field: 'energyUid' as const, options: basicOn(s, c.from!), prompt: 'Choose the basic Energy card to move' }] : []),
        ...(from ? [{ kind: 'ownPokemon' as const, field: 'to' as const, options: magmaTargets(s, c.from), prompt: 'Choose the Team Magma Pokémon to move it to' }] : []),
      ];
    },
    use(ctx) {
      const from = ctx.choices.from === undefined ? null : pokemonAt(ctx.me, ctx.choices.from);
      const to = ctx.choices.to === undefined || ctx.choices.to === ctx.choices.from ? null : pokemonAt(ctx.me, ctx.choices.to);
      const card = from?.energy.find((e) => e.uid === ctx.choices.energyUid && !e.provides && isBasicEnergy(lookupCard(ctx.state.cards, e.defId)));
      if (!from || !to || !card || !teamPokemon(ctx.state.cards, to, 'Team Magma')) return;
      from.energy = from.energy.filter((e) => e !== card);
      to.energy.push(card);
      ctx.log(`Magma Switch: moved ${lookupCard(ctx.state.cards, card.defId).name} from ${pokemonName(ctx.state, from)} to ${pokemonName(ctx.state, to)}.`);
    },
  },

  // Team Aqua's Sharpedo – Aqua Search: once a turn, a Team Aqua Pokémon from the deck, shown.
  'dc1-21': {
    ...ABILITY,
    oncePerTurn: true,
    blocked: (s) => (s.counts.deck ? null : 'Your deck is empty'),
    use: (ctx) => ctx.pend({ kind: 'pickFromDeck', source: 'Aqua Search', filter: 'ownerPokemon', name: 'Team Aqua', reveal: true, optional: true }),
  },
};
