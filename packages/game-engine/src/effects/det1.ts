// Detective Pikachu (det1) effects, by card id: its attacks and Abilities the shared wordings (ex-templates.ts, through
// smWording) don't play. Every Ability is a kind of its own (agreed: ABILITY).
// From older cards: Arcanine's Security Guard plays as BREAKpoint Diancie-EX's Sparkle Veil and Greninja's Evasion Jutsu as
// Cinccino's Smooth Coat (the same rules in older words: DET1_FIRST_PRINTS, index.ts); Panic as Tantrum (Burning Shadows'
// Bewear) with 10; Table Service as Curative Pollen with 30; Pantomime as Rotom's Mischievous Trick, asked as the Pokémon is
// benched (the `pantomime` "use it?" question); Copy Anything as Nightcap and Phantom Gate, with Copy's (Aquapolis's) Energy rule.
// From the text (to confirm with the user): Pantomime works only as the Basic Pokémon is put onto the Bench from the hand, and
// the face-down Prize card is one at random (face down, any is as good as another, as Mischievous Trick); Copy Anything copies
// any attack of any of the opponent's Pokémon in play but Copy Anything, picked before it's used; it does nothing unless Ditto
// has the Energy for the copied attack's cost as printed (canPayCost), and a copied attack's own Energy discard is paid from
// Ditto as Copy pays it (the player's pick, an amount where the attack counts one); a copied GX attack goes through the GX marker.
import { discardOptions, pokemonOn, targetsIn, type AttackEffect, type ChoiceSpec } from '../attacks.js';
import { canPayCost, energyProvided } from '../engine.js';
import { pokemonAt, type PowerEffect, type PowerSituation } from '../powers.js';
import { effectId, inPlayDef, pokemonName } from '../status.js';
import { targetsOf } from '../trainers.js';
import { ABILITY, targetOf } from './common.js';
import { discardFromAttacker } from './gym1.js';
import { attackEffect } from './index.js';

/** Cards whose Ability is an older card's, worded the same way (index.ts reads it as the reprint table). */
export const DET1_FIRST_PRINTS: Record<string, string> = {
  'det1-6': 'xy10-72', // Arcanine: Security Guard (Sparkle Veil)
  'det1-9': 'bw4-85', // Greninja: Evasion Jutsu (Smooth Coat)
};

/** The player's damaged Pokémon (Table Service). */
const damaged = (s: PowerSituation) => targetsOf(s.me).filter((t) => pokemonAt(s.me, t)!.damage > 0);

/** Copy Anything: the opponent's Pokémon with an attack that isn't Copy Anything. */
const copySources = (s: Parameters<NonNullable<AttackEffect['choices']>>[0]) =>
  targetsIn(s.defender, s.opponentBench).filter((t) => inPlayDef(s.cards, pokemonOn(s.defender, s.opponentBench, t)!).attacks.some((a) => a.name !== 'Copy Anything'));

export const DET1_POWERS: Record<string, PowerEffect> = {
  // Ludicolo – Table Service: once a turn, 30 damage healed from one of the player's Pokémon.
  'det1-2': {
    ...ABILITY,
    oncePerTurn: true,
    blocked: (s) => (damaged(s).length ? null : 'None of your Pokémon have damage counters'),
    choices: (s) => [{ kind: 'ownPokemon', field: 'to', options: damaged(s), prompt: 'Heal 30 damage from' }],
    use(ctx) {
      const p = pokemonAt(ctx.me, ctx.choices.to!);
      if (!p) return;
      const healed = Math.min(30, p.damage);
      p.damage -= healed;
      ctx.log(`Table Service: healed ${healed} damage from ${pokemonName(ctx.state, p)}.`);
    },
  },
  // Mr. Mime – Pantomime: benched from the hand, a face-down Prize card may be switched with the top card of the deck.
  'det1-11': {
    ...ABILITY,
    onPlayFromHand(state, owner, pokemon) {
      if (pokemon.evolvedFrom.length || !owner.bench.includes(pokemon) || !owner.deck.length) return;
      if (owner.prizes.every((c) => owner.faceUpPrizes?.includes(c.uid))) return;
      state.pendingChoice = { player: owner.id, source: 'Pantomime', kind: 'mayUse', power: 'pantomime', target: targetOf(owner, pokemon) };
    },
  },
};

export const DET1: Record<string, Record<string, AttackEffect>> = {
  // Psyduck – Panic: it's now Confused.
  'det1-7': {
    Panic: {
      run(ctx) {
        ctx.hit(10);
        ctx.confuseSelf();
      },
    },
  },
  // Ditto – Copy Anything: one of the opponent's Pokémon's attacks, if Ditto has the Energy for it.
  'det1-17': {
    'Copy Anything': {
      choices(s, c) {
        const sources = copySources(s);
        if (!sources.length) return [];
        const specs: ChoiceSpec[] = [{ kind: 'copySource', options: sources, prompt: "Copy Anything: choose one of your opponent's Pokémon to use an attack of" }];
        const from = c.copyFrom !== undefined && sources.includes(c.copyFrom) ? pokemonOn(s.defender, s.opponentBench, c.copyFrom) : null;
        if (!from) return specs;
        const attacks = inPlayDef(s.cards, from).attacks;
        specs.push({ kind: 'copyAttack', of: c.copyFrom, options: attacks.flatMap((a, i) => (a.name === 'Copy Anything' ? [] : [i])), prompt: `Choose one of ${inPlayDef(s.cards, from).name}'s attacks to use` });
        const copied = c.copyIndex !== undefined ? attacks[c.copyIndex] : undefined;
        const effect = copied && attackEffect(effectId(from), copied.name);
        const discard = effect?.discard;
        if (copied && discard && discard.count !== 'all' && canPayCost(s.attacker, copied, s.cards)) {
          const options = discardOptions(s, discard.type);
          specs.push({ kind: 'ownEnergy', count: discard.count, options, ...(discard.amount && { amounts: options.map((e) => energyProvided(e, s.cards).amount) }), prompt: `Choose Energy to discard for ${copied.name}` });
        }
        if (effect?.choices) specs.push(...effect.choices(s, c));
        return specs;
      },
      run(ctx) {
        const from = ctx.choices.copyFrom !== undefined ? pokemonOn(ctx.opp.active, ctx.opp.bench, ctx.choices.copyFrom) : null;
        const copied = from && ctx.choices.copyIndex !== undefined ? inPlayDef(ctx.state.cards, from).attacks[ctx.choices.copyIndex] : undefined;
        if (!from || !copied || copied.name === 'Copy Anything') return ctx.log('Copy Anything had nothing to use.');
        if (!canPayCost(ctx.attacker, copied, ctx.state.cards)) return ctx.log(`Copy Anything did nothing: Ditto doesn't have the Energy for ${copied.name}.`);
        const source = effectId(from);
        const discard = attackEffect(source, copied.name)?.discard;
        if (discard) {
          const uids = new Set(discard.count === 'all' ? ctx.attacker.energy.map((e) => e.uid) : (ctx.choices.energyUids ?? []));
          const gone = ctx.attacker.energy.filter((e) => uids.has(e.uid));
          const paid = discard.amount ? gone.reduce((n, e) => n + energyProvided(e, ctx.state.cards).amount, 0) : gone.length;
          if (discard.count !== 'all' && paid < discard.count) return ctx.log('Copy Anything did nothing: not enough Energy to discard.');
          discardFromAttacker(ctx, gone);
        }
        ctx.log(`Copy Anything uses ${copied.name}.`);
        ctx.useAttack(copied, source);
      },
    },
  },
};
