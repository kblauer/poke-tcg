// Steam Siege (xy11) Abilities, by card id (Yanmega's, Volcanion-EX's, Clawitzer's and Magearna-EX's keyed on their first
// prints, the XY Black Star Promos XY144, XY173, XY146 and XY175). Every Ability is a kind of its own (agreed: ABILITY).
// Several are the engine's own rules, named by a flag: Sonic Vision (attackError, as Insight), Steam Up (PlayerState.steamUp,
// attacks.ts), King's Palace (attacks.ts' `allyMore.only`, as Fight Song for one name), Restored Barrier and Poison Enzyme and
// Heavy Bumper and Wonder Lock (attacks.ts), Mystic Heart (Solar Revelation for Metal Energy: `solarRevelation: 'metal'`), Gale
// Wings (engine.ts' startsActive, SET_ACTIVE). Tear Away plays as Plasma Freeze Weavile's Tool Reversal; Sudden Cyclone is
// Lightning Burst's question (`mayUse`), Play Ball a question of its own (`mayUse` `playBall`); Wonder Lock attaches Klefki as
// Unown Q's QUICK does, discarded at the end of the opponent's turn (its `until`).
// From the text, to confirm with the user: Sonic Vision counts the hand as the attack is used; Play Ball takes up to 3 cards
// named Poké Ball (all there are if fewer), asked only when it's benched from the hand with one in the discard pile; Steam Up's
// Fire Energy card is a basic or Special one (energyCardOf), each Volcanion-EX's use adding 30 more (Basic Pokémon that are
// Fire, dual types too), to the opponent's Active Pokémon only; Mega Boost attaches any Special Energy card to any of the
// player's Mega Evolution Pokémon (Primal Reversion too), once a turn for each Clawitzer; Shocking Light can't reach a
// Pokémon-EX with θ Stop; King's Palace adds up for each Nidoking (as Regi Power); Restored Barrier works on the player's
// Restored Pokémon as the Active Pokémon only (where Weakness applies), Poison Enzyme on damage from the opponent's Poisoned
// attacker; Heavy Bumper reads the Retreat Cost of the opponent's Active Pokémon as it is now; Wonder Lock goes to a Pokémon
// with room for a Pokémon Tool (θ Double: 2), Klefki's cards discarded, and protects the Pokémon from Mega Evolution
// Pokémon's damage until it's discarded; Gale Wings puts a Talonflame down as the Active Pokémon only (never on the Bench);
// Sudden Cyclone isn't asked while the opponent's Active Pokémon has θ Stop or they have no Benched Pokémon.
import { lookupCard } from '../cards.js';
import { isSpecialEnergy, type Target } from '../engine.js';
import { attachBlocked, energyFromHand, ownTargets, pokemonAt, type PowerEffect, type PowerSituation } from '../powers.js';
import { toDiscard, cardsOf, inPlayDef, pokemonName, thetaStop, toolRoom } from '../status.js';
import { BW10_POWERS } from './bw10-powers.js';
import { ABILITY, energyCardOf, onlyBenched, targetOf } from './common.js';

const at = (s: PowerSituation, t: Target) => pokemonAt(s.me, t)!;

/** The Fire Energy cards in the hand (Steam Up). */
const fireInHand = (s: Pick<PowerSituation, 'me' | 'cards'>) => s.me.hand.filter((c) => lookupCard(s.cards, c.defId).kind === 'energy' && energyCardOf(s.cards, c, 'fire'));

/** Mega Boost: the Special Energy cards in the hand, and the player's Mega Evolution Pokémon. */
const specialInHand = (s: Pick<PowerSituation, 'me' | 'cards'>) => s.me.hand.filter((c) => isSpecialEnergy(s.cards, c));
const megas = (s: PowerSituation) => ownTargets(s.me).filter((t) => inPlayDef(s.cards, at(s, t)).stage === 'mega');

/** Shocking Light: the opponent's Pokémon-EX (not one with θ Stop). */
const oppEX = (s: PowerSituation): Target[] =>
  ownTargets(s.opp).filter((t) => {
    const p = pokemonAt(s.opp, t)!;
    return !!inPlayDef(s.cards, p).pokemonEX && !thetaStop(s.cards, p);
  });

/** Wonder Lock: the player's other Pokémon with room for a Pokémon Tool. */
const lockTargets = (s: PowerSituation) => ownTargets(s.me).filter((t) => t !== s.source && toolRoom(s.cards, at(s, t)));

export const XY11_POWERS: Record<string, PowerEffect> = {
  // Yanmega (XY144, its first print) – Sonic Vision: with exactly 4 cards in the hand, its attacks cost no Energy (attackError).
  'xyp-XY144': { ...ABILITY, sonicVision: true },

  // Foongus – Play Ball: benched from the hand, up to 3 Poké Ball cards from the discard pile into the hand.
  'xy11-12': {
    ...ABILITY,
    onPlayFromHand(state, owner, pokemon) {
      if (pokemon.evolvedFrom.length || !owner.bench.includes(pokemon) || !owner.discard.some((c) => lookupCard(state.cards, c.defId).name === 'Poké Ball')) return;
      state.pendingChoice = { player: owner.id, source: 'Play Ball', kind: 'mayUse', power: 'playBall', target: targetOf(owner, pokemon) };
    },
  },

  // Volcanion-EX (XY173, its first print) – Steam Up: once a turn, a Fire Energy card from the hand discarded; the player's
  // Basic Fire Pokémon's attacks do 30 more to the opponent's Active Pokémon this turn.
  'xyp-XY173': {
    ...ABILITY,
    oncePerTurn: true,
    blocked: (s) => (fireInHand(s).length ? null : 'You have no Fire Energy card in your hand'),
    choices: (s) => [{ kind: 'handCard', field: 'cardUid', options: fireInHand(s), prompt: 'Steam Up: choose a Fire Energy card to discard' }],
    use(ctx) {
      const card = ctx.me.hand.find((c) => c.uid === ctx.choices.cardUid);
      if (!card) return;
      ctx.me.hand = ctx.me.hand.filter((c) => c !== card);
      toDiscard(ctx.me, card);
      const turn = ctx.state.turn;
      ctx.me.steamUp = { turn, count: ctx.me.steamUp?.turn === turn ? ctx.me.steamUp.count + 1 : 1 };
      ctx.log(`Steam Up: discarded ${lookupCard(ctx.state.cards, card.defId).name}; Basic Fire Pokémon's attacks do ${30 * ctx.me.steamUp.count} more damage this turn.`);
    },
  },

  // Clawitzer (XY146, its first print) – Mega Boost: once a turn, a Special Energy card from the hand onto a Mega Evolution Pokémon.
  'xyp-XY146': {
    ...ABILITY,
    oncePerTurn: true,
    blocked: (s) => (!specialInHand(s).length ? 'You have no Special Energy card in your hand' : megas(s).length ? null : 'You have no Mega Evolution Pokémon in play'),
    choices: (s, c) => [
      { kind: 'handCard', field: 'cardUid', options: specialInHand(s), prompt: 'Mega Boost: choose a Special Energy card from your hand' },
      ...(c.cardUid ? [{ kind: 'ownPokemon' as const, field: 'to' as const, options: megas(s), prompt: 'Choose one of your Mega Evolution Pokémon to attach it to' }] : []),
    ],
    use(ctx) {
      const card = ctx.me.hand.find((c) => c.uid === ctx.choices.cardUid);
      const p = ctx.choices.to === undefined ? null : pokemonAt(ctx.me, ctx.choices.to);
      if (!card || !p || inPlayDef(ctx.state.cards, p).stage !== 'mega') return;
      const blocked = attachBlocked(ctx.state.cards, [ctx.me, ctx.opp], p, card);
      if (blocked) return ctx.log(blocked);
      ctx.me.hand = ctx.me.hand.filter((c) => c !== card);
      p.energy.push(card);
      ctx.log(`Mega Boost: attached ${lookupCard(ctx.state.cards, card.defId).name} to ${pokemonName(ctx.state, p)}.`);
      energyFromHand(ctx.state, ctx.me, ctx.choices.to!, card);
    },
  },

  // Ampharos – Shocking Light: once a turn, 3 damage counters on one of the opponent's Pokémon-EX.
  'xy11-40': {
    ...ABILITY,
    oncePerTurn: true,
    blocked: (s) => (oppEX(s).length ? null : 'Your opponent has no Pokémon-EX in play'),
    choices: (s) => [{ kind: 'oppPokemon', field: 'oppTo', options: oppEX(s), prompt: "Shocking Light: choose one of your opponent's Pokémon-EX to put 3 damage counters on" }],
    use(ctx) {
      const t = ctx.choices.oppTo;
      const p = t === undefined ? null : pokemonAt(ctx.opp, t);
      if (!p || !inPlayDef(ctx.state.cards, p).pokemonEX || thetaStop(ctx.state.cards, p)) return;
      p.damage += 30;
      ctx.log(`Shocking Light: 3 damage counters on ${pokemonName(ctx.state, p)}.`);
    },
  },

  // Nidoking – King's Palace: the player's Nidoqueen's attacks do 20 more to the opponent's Active Pokémon (attacks.ts).
  'xy11-45': { ...ABILITY, allyMore: { amount: 20, only: 'Nidoqueen' } },

  // Chandelure – Sinister Selection: once a turn, one of the top 2 cards into the hand, the other discarded.
  'xy11-50': {
    ...ABILITY,
    oncePerTurn: true,
    blocked: (s) => (s.counts.deck ? null : 'Your deck is empty'),
    use: (ctx) => ctx.pend({ kind: 'pickFromTop', source: 'Sinister Selection', looked: ctx.me.deck.slice(0, 2).map((c) => c.uid), take: 1 }),
  },

  // Anorith – Restored Barrier: the player's Restored Pokémon have no Weakness (attacks.ts).
  'xy11-56': { ...ABILITY, restoredBarrier: true },

  // Toxicroak – Poison Enzyme: no damage to it from the opponent's Poisoned Pokémon's attacks (attacks.ts).
  'xy11-59': { ...ABILITY, poisonedDamageProof: true },

  // Weavile – Tear Away: as Plasma Freeze Weavile's Tool Reversal.
  'xy11-61': BW10_POWERS['bw10-2']!,

  // Klinklang – Heavy Bumper: 10 less from the opponent's attacks for each Colorless in their Active Pokémon's Retreat Cost (attacks.ts).
  'xy11-73': { ...ABILITY, heavyBumper: true },

  // Magearna-EX (XY175, its first print) – Mystic Heart: the opponent's attacks do nothing but damage to the player's Pokémon
  // with Metal Energy attached (attacks.ts, as Solar Revelation).
  'xyp-XY175': { ...ABILITY, solarRevelation: 'metal' },

  // Klefki – Wonder Lock: once a turn, from the Bench, its cards discarded and it attached to another Pokémon as a Pokémon Tool
  // (no damage to it from the opponent's Mega Evolution Pokémon's attacks: attacks.ts), discarded at the end of the opponent's turn.
  'xy11-80': {
    ...ABILITY,
    oncePerTurn: true,
    blocked: (s) => onlyBenched(s, 'Klefki') ?? (lockTargets(s).length ? null : 'None of your other Pokémon can take a Pokémon Tool'),
    choices: (s) => [{ kind: 'ownPokemon', field: 'to', options: lockTargets(s), prompt: 'Wonder Lock: choose one of your Pokémon to attach Klefki to' }],
    use(ctx) {
      const to = ctx.choices.to === undefined ? null : pokemonAt(ctx.me, ctx.choices.to);
      const klefki = ctx.source;
      if (!to || to === klefki || !toolRoom(ctx.state.cards, to) || !ctx.me.bench.includes(klefki)) return;
      toDiscard(ctx.me, ...cardsOf(klefki).filter((c) => c.uid !== klefki.card.uid));
      ctx.me.bench = ctx.me.bench.map((p) => (p === klefki ? null : p));
      (to.attached ??= []).push({ card: klefki.card, until: ctx.state.turn + 1, tool: true, equip: true });
      ctx.log(`Wonder Lock: attached Klefki to ${pokemonName(ctx.state, to)} as a Pokémon Tool.`);
    },
  },

  // Talonflame – Gale Wings: in the opening hand, it may be put face down as the Active Pokémon (engine.ts' startsActive).
  'xy11-96': { ...ABILITY, galeWings: true },

  // Hawlucha – Sudden Cyclone: benched from the hand, the player may have the opponent switch their Active Pokémon.
  'xy11-97': {
    ...ABILITY,
    onPlayFromHand(state, owner, pokemon) {
      const opp = state.players[state.playerOrder.find((id) => id !== owner.id)!]!;
      if (pokemon.evolvedFrom.length || !owner.bench.includes(pokemon) || !opp.active || !opp.bench.some(Boolean) || thetaStop(state.cards, opp.active)) return;
      state.pendingChoice = { player: owner.id, source: 'Sudden Cyclone', kind: 'mayUse', power: 'lightningBurst', target: targetOf(owner, pokemon) };
    },
  },
};
