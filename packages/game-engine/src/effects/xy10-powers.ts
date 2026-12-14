// Fates Collide (xy10) Abilities, by card id. Every Ability is a kind of its own (agreed: ABILITY). Several are the engine's own
// rules, named by a flag: Hand Block (engine.ts' ATTACH_ENERGY), Metal Fortress (attacks.ts' immune, as Aurora Veil for the
// opponent's attacks), Energy Keeper (energyKept, as Unown K's Keep for basic Energy cards on Basic Pokémon), Memories of Dawn
// (usableAttacks, as Fellowship), Regi Power (attacks.ts' `allyMore`, as Fight Song, but Regirock-EX's own), Sparkle Veil
// (`wall`, as Snow Veil), Pressure (`intimidatingFang`, as Intimidating Fang), Safeguard (`guardFrom: 'pokemonEX'`, Black &
// White Sigilyph's). Wormadam First moves damage counters as Black & White Reuniclus's Damage Swap does, only from Wormadam;
// Serpentine Strangle is Freezing Screech's question (`onEvolveMay`); Kinesis is asked as M Alakazam-EX is played onto it
// (`beforeEvolving`, engine.ts' EVOLVE), Raging Roar as Tyranitar evolves (`onEvolveMay`).
// From the text, to confirm with the user: Wormadam First may Knock Out the Pokémon a counter goes to (as Damage Swap, agreed);
// Flare Witch's Fire Energy card is a basic or Special one named Fire Energy (the player may find none), attached to any of
// the player's Pokémon; Restoring Beam needs room on the Bench; Dangerous Tentacle can't switch in a Pokémon-EX with θ Stop,
// nor one while the opponent's Active Pokémon is held in place; Hand Block works only with the Barbaracle player's own
// Stadium in play, and stops Special Energy cards attached from the hand only (by the turn's attachment or any effect that goes
// through it); Kinesis puts its counters as M Alakazam-EX evolves it (before the turn ends: the Mega Evolution rule's), none on a
// Pokémon with θ Stop, the 3 on one Benched Pokémon picked next; Regi Power counts once for each Regirock-EX; Energy Keeper keeps
// basic Energy cards on the player's Basic Pokémon (not a Restored Pokémon) from the opponent's discarding only; Metal Fortress
// stops every effect of the opponent's attacks on the player's Benched Pokémon, damage too (not the player's own attacks');
// Raging Roar attaches up to 1 basic Darkness Energy card for each Prize card the opponent has taken (the player may stop),
// asked only when it's played from the hand to evolve; Drive Change's Tool goes into the hand (only one: Genesect-EX has no
// θ Double); Sparkle Veil's 30 is after Weakness and Resistance, to each of its player's Pokémon; Pressure's 20 is before
// Weakness and Resistance, to each of its player's Pokémon, as Lugia is the Active Pokémon.
import { lookupCard, namesMatch } from '../cards.js';
import { activeLocked, heldTools, type Target } from '../engine.js';
import { ownTargets, pokemonAt, type PowerChoiceSpec, type PowerEffect, type PowerSituation } from '../powers.js';
import { countersMoved, inPlayDef, openBenchSlot, pokemonName, thetaStop } from '../status.js';
import { swapActive } from '../trainers.js';
import { ABILITY, onEvolveMay, targetOf } from './common.js';

const at = (s: PowerSituation, t: Target) => pokemonAt(s.me, t)!;

/** Wormadam First: the player's Wormadam with damage counters on them. */
const wormadams = (s: PowerSituation) => ownTargets(s.me).filter((t) => at(s, t).damage >= 10 && namesMatch(inPlayDef(s.cards, at(s, t)).name, 'Wormadam'));

/** Dangerous Tentacle: the opponent's Benched Pokémon-EX it can switch in (not one with θ Stop). */
const benchedEX = (s: PowerSituation) =>
  s.opp.bench.flatMap((p, i) => (p && inPlayDef(s.cards, p).pokemonEX && !thetaStop(s.cards, p) ? [i] : []));

export const XY10_POWERS: Record<string, PowerEffect> = {
  // Mothim – Wormadam First: as often as the player likes, a damage counter from one of their Wormadam to another of their Pokémon.
  'xy10-4': {
    ...ABILITY,
    blocked: (s) => (ownTargets(s.me).length < 2 ? 'You need another Pokémon to move a damage counter to' : wormadams(s).length ? null : 'None of your Wormadam have damage counters'),
    choices(s, c) {
      const specs: PowerChoiceSpec[] = [{ kind: 'ownPokemon', field: 'from', options: wormadams(s), prompt: 'Move a damage counter from which Wormadam?' }];
      if (c.from === undefined) return specs;
      specs.push({ kind: 'ownPokemon', field: 'to', options: ownTargets(s.me).filter((t) => t !== c.from), prompt: 'Move it to' });
      if (c.to === undefined) return specs;
      const counters = Math.floor(at(s, c.from).damage / 10);
      if (counters < 2) return specs;
      return [...specs, { kind: 'counters', field: 'counters', options: [counters, 1], all: true, prompt: `Move all ${counters} damage counters to ${inPlayDef(s.cards, at(s, c.to)).name}` }];
    },
    use(ctx) {
      const from = pokemonAt(ctx.me, ctx.choices.from!);
      const to = pokemonAt(ctx.me, ctx.choices.to!);
      if (!from || !to || from === to || !namesMatch(inPlayDef(ctx.state.cards, from).name, 'Wormadam')) return;
      const n = Math.min(Math.max(1, ctx.choices.counters ?? 1), Math.floor(from.damage / 10));
      from.damage -= 10 * n;
      countersMoved(ctx.state, from, 10 * n);
      to.damage += 10 * n;
      ctx.log(`Moved ${n === 1 ? 'a damage counter' : `${n} damage counters`} from ${pokemonName(ctx.state, from)} to ${pokemonName(ctx.state, to)}.`);
    },
  },

  // Servine – Serpentine Strangle: played from the hand to evolve, a coin may be flipped; heads, the opponent's Active Pokémon Paralyzed.
  'xy10-6': { ...ABILITY, ...onEvolveMay('freezingScreech', 'Serpentine Strangle') },

  // Delphox BREAK – Flare Witch: once a turn, a Fire Energy card from the deck onto one of the player's Pokémon.
  'xy10-14': {
    ...ABILITY,
    oncePerTurn: true,
    blocked: (s) => (s.counts.deck ? null : 'Your deck is empty'),
    use: (ctx) => ctx.pend({ kind: 'pickFromDeck', source: 'Flare Witch', filter: 'typedEnergy', type: 'fire', attach: true, optional: true }),
  },

  // Omastar – Restoring Beam: once a turn, a Restored Pokémon from the deck onto the Bench.
  'xy10-18': {
    ...ABILITY,
    oncePerTurn: true,
    blocked: (s) => (!s.counts.deck ? 'Your deck is empty' : openBenchSlot(s.me, s.cards) < 0 ? 'Your Bench is full' : null),
    use: (ctx) => ctx.pend({ kind: 'pickFromDeck', source: 'Restoring Beam', filter: 'restored', toBench: true, optional: true }),
  },

  // Omastar BREAK – Dangerous Tentacle: once a turn, one of the opponent's Benched Pokémon-EX switched in.
  'xy10-19': {
    ...ABILITY,
    oncePerTurn: true,
    blocked: (s) => (benchedEX(s).length ? null : 'Your opponent has no Pokémon-EX on their Bench'),
    choices: (s) => [{ kind: 'oppPokemon', field: 'oppTo', options: benchedEX(s), prompt: "Dangerous Tentacle: choose one of your opponent's Benched Pokémon-EX to switch in" }],
    use(ctx) {
      const locked = activeLocked(ctx.state, ctx.opp.id);
      if (locked) return ctx.log(locked);
      if (typeof ctx.choices.oppTo === 'number' && ctx.opp.bench[ctx.choices.oppTo]) swapActive(ctx.state, ctx.opp, ctx.choices.oppTo);
    },
  },

  // Barbaracle – Hand Block: with the player's Stadium in play, the opponent can't attach Special Energy cards from their hand (engine.ts).
  'xy10-23': { ...ABILITY, handBlock: true },

  // Alakazam-EX – Kinesis: M Alakazam-EX played from the hand onto it, 2 damage counters may go on the opponent's Active
  // Pokémon and 3 on one of their Benched Pokémon.
  'xy10-25': {
    ...ABILITY,
    evolvesInto: 'M Alakazam-EX',
    beforeEvolving(state, owner, pokemon) {
      state.pendingChoice = { player: owner.id, source: 'Kinesis', kind: 'mayUse', power: 'kinesis', target: targetOf(owner, pokemon) };
    },
  },

  // Mew – Memories of Dawn: it can use the attacks of the player's Basic Pokémon in play (usableAttacks).
  'xy10-29': { ...ABILITY, memoriesOfDawn: true },

  // Regirock-EX – Regi Power: the player's Fighting Pokémon but Regirock-EX do 10 more to the opponent's Active Pokémon.
  'xy10-43': { ...ABILITY, allyMore: { amount: 10, type: 'fighting', except: 'Regirock-EX' } },

  // Carbink – Energy Keeper: basic Energy on the player's Basic Pokémon can't be discarded by the opponent's effects (energyKept).
  'xy10-49': { ...ABILITY, energyKeeper: true },

  // Carbink – Safeguard: nothing from the opponent's Pokémon-EX's attacks, damage included.
  'xy10-50': { ...ABILITY, guardFrom: 'pokemonEX' },

  // Tyranitar – Raging Roar: played from the hand to evolve, a Darkness Energy from the discard pile for each Prize card the opponent has taken.
  'xy10-56': { ...ABILITY, ...onEvolveMay('ragingRoar', 'Raging Roar') },

  // Bronzong – Metal Fortress: nothing from the opponent's attacks to the player's Benched Pokémon (attacks.ts).
  'xy10-61': { ...ABILITY, metalFortress: true },

  // Genesect-EX – Drive Change: once a turn, its Pokémon Tool into the hand.
  'xy10-64': {
    ...ABILITY,
    oncePerTurn: true,
    blocked: (s) => (heldTools(s.cards, at(s, s.source)).length ? null : 'Genesect-EX has no Pokémon Tool attached'),
    use(ctx) {
      const tool = heldTools(ctx.state.cards, ctx.source)[0];
      if (!tool) return;
      ctx.source.attached = ctx.source.attached!.filter((a) => a !== tool.tool);
      ctx.me.hand.push(tool.tool.card);
      ctx.log(`Drive Change: ${lookupCard(ctx.state.cards, tool.tool.card.defId).name} from ${pokemonName(ctx.state, ctx.source)} into the hand.`);
    },
  },

  // Diancie-EX – Sparkle Veil: as the Active Pokémon, the opponent's attacks do 30 less to each of the player's Pokémon (after Weakness and Resistance).
  'xy10-72': { ...ABILITY, wall: 30 },

  // Lugia – Pressure: as the Active Pokémon, the opponent's attacks do 20 less to each of the player's Pokémon (before Weakness and Resistance).
  'xy10-78': { ...ABILITY, intimidatingFang: 20 },
};
