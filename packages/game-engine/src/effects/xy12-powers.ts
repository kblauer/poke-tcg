// Evolutions (xy12) Abilities, by card id. Every Ability is a kind of its own (agreed: ABILITY). Energy Burn is Dark Aura's
// (`energyAs`, Dark Explorers' Hydreigon); Neutral Shield is the Wizards Black Star Promo Mew's (`neutralShield`, attacks.ts:
// only the opponent's Evolved Pokémon); Submerge is EX Emerald Feebas's (`benchImmuneAll`); Counterattack is Counterattack
// Quills (Flashfire's Qwilfish) with 3 counters; Burning Road moves Energy as Bust In does (`moveAttached`); Buzzap Thunder
// Knocks Electrode Out as Energy Grace does (its damage up to its HP), engine.ts' resolveKnockouts attaching its card
// (`buzzapTo`); Mischievous Fang asks a question of its own (`mayUse` `mischievousFang`); Pull Up is Super Rod's pick from the
// discard pile (`discardToHand`, "up to", so the player may take none).
// From the text, to confirm with the user: Burning Road works only for the Active Arcanine that came in from the Bench this
// turn (also after going to the Bench and back), moving basic Fire Energy cards one at a time from any of the player's other
// Pokémon; Buzzap Thunder's Electrode goes to one of the player's other Lightning Pokémon (hasType), the opponent taking a
// Prize card for it as for any Knock Out, and it provides 2 Lightning Energy but, as Base Set Electrode's Buzzap, isn't an
// Energy card for effects that pick Energy cards (Enhanced Hammer, Energy Switch…); Space Beacon needs a card in the hand and
// a basic Energy card in the discard pile, taking 2 (all there are if fewer); Counterattack works only while Machamp is the
// Active Pokémon, even as it's Knocked Out; Mischievous Fang is asked only when it's benched from the hand and the opponent's
// Active Pokémon has a Pokémon Tool (not one with θ Stop); Pull Up is asked only when it's benched from the hand with a Basic
// Pokémon other than Dragonite-EX in the discard pile; Frenzied Escape (Imakuni?'s Doduo, a card not for tournaments) does
// nothing in the game.
import { hasType, isBasicPokemon, lookupCard, type CardDef } from '../cards.js';
import { heldTool, opponentOf } from '../engine.js';
import { ownTargets, pokemonAt, type PowerEffect, type PowerSituation } from '../powers.js';
import { toDiscard, baseUid, inPlayDef, pokemonName, thetaStop } from '../status.js';
import { ABILITY, onlyActive, targetOf } from './common.js';

/** Burning Road: basic Fire Energy cards on the player's other Pokémon. */
const fireElsewhere = (s: PowerSituation) =>
  ownTargets(s.me).some((t) => {
    const p = pokemonAt(s.me, t)!;
    return t !== s.source && p.energy.some((e) => {
      const d = lookupCard(s.cards, e.defId);
      return !e.provides && d.kind === 'energy' && d.basic !== false && d.energyType === 'fire';
    });
  });

/** Buzzap Thunder: the player's other Lightning Pokémon. */
const lightningTargets = (s: PowerSituation) => ownTargets(s.me).filter((t) => t !== s.source && hasType(inPlayDef(s.cards, pokemonAt(s.me, t)!), 'lightning'));

/** Space Beacon: the basic Energy cards in the discard pile. */
const basicEnergyIn = (s: Pick<PowerSituation, 'me' | 'cards'>) => s.me.discard.filter((c) => {
  const d = lookupCard(s.cards, c.defId);
  return d.kind === 'energy' && d.basic !== false;
});

/** Pull Up: a Basic Pokémon card other than Dragonite-EX. */
const pullable = (d: CardDef) => isBasicPokemon(d) && d.name !== 'Dragonite-EX';

export const XY12_POWERS: Record<string, PowerEffect> = {
  // Charizard – Energy Burn: every Energy attached to it is Fire Energy.
  'xy12-11': { ...ABILITY, energyAs: 'fire' },

  // Arcanine – Burning Road: once a turn, having come in from the Bench this turn, Fire Energy moved to it from the player's other Pokémon.
  'xy12-18': {
    ...ABILITY,
    oncePerTurn: true,
    blocked: (s) => onlyActive(s, 'Arcanine') ?? (s.me.active?.becameActiveTurn !== s.turn ? 'Arcanine must have become your Active Pokémon from the Bench this turn' : fireElsewhere(s) ? null : 'None of your other Pokémon have Fire Energy attached'),
    use: (ctx) => ctx.pend({ kind: 'moveAttached', source: 'Burning Road', target: 'active', type: 'fire' }),
  },

  // Starmie – Space Beacon: once a turn, a card from the hand discarded; 2 basic Energy cards from the discard pile into the hand.
  'xy12-31': {
    ...ABILITY,
    oncePerTurn: true,
    blocked: (s) => (!s.me.hand.length ? 'You have no cards in your hand' : basicEnergyIn(s).length ? null : 'You have no basic Energy cards in your discard pile'),
    choices: (s) => [{ kind: 'handCard', field: 'cardUid', options: s.me.hand, prompt: 'Space Beacon: choose a card to discard from your hand' }],
    use(ctx) {
      const card = ctx.me.hand.find((c) => c.uid === ctx.choices.cardUid);
      if (!card) return;
      ctx.me.hand = ctx.me.hand.filter((c) => c !== card);
      toDiscard(ctx.me, card);
      ctx.log(`Space Beacon: discarded ${lookupCard(ctx.state.cards, card.defId).name}.`);
      if (basicEnergyIn({ me: ctx.me, cards: ctx.state.cards }).some((c) => c !== card)) ctx.pend({ kind: 'discardToHand', source: 'Space Beacon', count: 2, filter: 'basicEnergy', exact: true, excludeUid: card.uid });
    },
  },

  // Electrode – Buzzap Thunder: once a turn, Knocked Out and attached to a Lightning Pokémon as 2 Lightning Energy (engine.ts' resolveKnockouts).
  'xy12-40': {
    ...ABILITY,
    oncePerTurn: true,
    blocked: (s) => (lightningTargets(s).length ? null : 'You have no other Lightning Pokémon in play'),
    choices: (s) => [{ kind: 'ownPokemon', field: 'to', options: lightningTargets(s), prompt: 'Buzzap Thunder: attach Electrode to which of your Lightning Pokémon?' }],
    use(ctx) {
      const to = ctx.choices.to === undefined ? null : pokemonAt(ctx.me, ctx.choices.to);
      if (!to || to === ctx.source || !hasType(inPlayDef(ctx.state.cards, to), 'lightning')) return;
      ctx.source.buzzapTo = baseUid(to);
      ctx.source.damage = Math.max(ctx.source.damage, inPlayDef(ctx.state.cards, ctx.source).hp);
      ctx.log(`Buzzap Thunder: ${pokemonName(ctx.state, ctx.source)} is Knocked Out.`);
    },
  },

  // Mew – Neutral Shield: nothing from the opponent's Evolved Pokémon's attacks (attacks.ts).
  'xy12-53': { ...ABILITY, neutralShield: true },

  // Diglett – Submerge: on the Bench, no damage from any attack.
  'xy12-55': { ...ABILITY, benchImmuneAll: true },

  // Machamp – Counterattack: as the Active Pokémon, damaged by the opponent's attack, 3 damage counters on the Attacking Pokémon.
  'xy12-59': {
    ...ABILITY,
    onAttackDamage(ctx, pokemon) {
      if (ctx.opp.active !== pokemon) return;
      ctx.attacker.damage += 30;
      ctx.log(`Counterattack put 3 damage counters on ${ctx.attackerDef.name}.`, ctx.opp.id);
    },
  },

  // Rattata – Mischievous Fang: benched from the hand, the opponent's Active Pokémon's Pokémon Tools may be discarded.
  'xy12-66': {
    ...ABILITY,
    onPlayFromHand(state, owner, pokemon) {
      const opp = state.players[opponentOf(state, owner.id)]!;
      if (pokemon.evolvedFrom.length || !owner.bench.includes(pokemon) || !opp.active || !heldTool(state.cards, opp.active) || thetaStop(state.cards, opp.active)) return;
      state.pendingChoice = { player: owner.id, source: 'Mischievous Fang', kind: 'mayUse', power: 'mischievousFang', target: targetOf(owner, pokemon) };
    },
  },

  // Dragonite-EX – Pull Up: benched from the hand, up to 2 Basic Pokémon (not Dragonite-EX) from the discard pile into the hand.
  'xy12-72': {
    ...ABILITY,
    onPlayFromHand(state, owner, pokemon) {
      if (pokemon.evolvedFrom.length || !owner.bench.includes(pokemon)) return;
      if (!owner.discard.some((c) => pullable(lookupCard(state.cards, c.defId)))) return;
      state.pendingChoice = { player: owner.id, source: 'Pull Up', kind: 'discardToHand', count: 2, filter: 'basic', excludeName: 'Dragonite-EX' };
    },
  },

  // Imakuni?'s Doduo – Frenzied Escape (a Pokémon Power): nothing in the game.
  'xy12-112': {},
};
