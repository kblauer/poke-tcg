// Evolutions (xy12) attack effects, by card id and attack name: the ones the shared wordings (ex-templates.ts) and the
// word-for-word reprints (bw-reprints.ts) don't play. Its Base Set Pokémon play by their XY wording, not their older prints'.
// Mirror Move is Vengeful Wish's (`attackedOn`: the damage done to it during the opponent's last turn, done again with
// Weakness and Resistance); Lure is Lure's switch with Rumble's "can't retreat" on the new Active Pokémon; Super Deep Dive is
// Phantom Forces Alomomola's with 40; Loll Roll Spin sets the next turn's extra damage (`nextTurnMore`, as Crystal Laser: M
// Slowbro-EX has no other attack); Boomerang Lariat is Crystal Laser's; Conversion 3 is Trick Sticker's for a chosen type;
// Barrier is Base Set Mewtwo's (`preventAll`); Dashing Punch is Surprise Strike's (`becameActiveTurn`, the user's reading).
// From the text, to confirm with the user: Swarming Sting counts the player's Beedrill in play (namesMatch), the attacker
// too; Explosive Fireball's Fire Energy cards are basic or Special (energyCardOf), counted as cards; Spark Bolt's "all
// Energy" is every Energy card (a Buzzap'd Electrode too), asked only when it has any; Little Grudge discards an Energy card
// of the Attacking Pokémon's picked by Gastly's player (asked between turns), only when the damage of the opponent's attack
// Knocks it Out during their next turn (engine.ts' knockOut); Barrier can't be used when the player's last attack (their
// last turn's, whichever Pokémon used it) was Barrier; Break Star does 100 to each of the opponent's Pokémon BREAK, Weakness
// and Resistance only on the Active one (nothing without any); Tail Swing's Basic Pokémon are isBasicInPlay's; Shadowy Bite
// counts the Special Energy cards in the opponent's discard pile; Conversion 3's type is asked only when the Defending
// Pokémon has a Weakness (none: no effect), any of the 10 types but Colorless, through the player's next turn; Slack Off and
// Super Deep Dive heal what damage there is (none: nothing healed, the rest still done); Harmonize (Imakuni?'s Doduo, a
// card not for tournaments) does its 30 damage at once (the song isn't sung); the Japanese Exeggutor's Stomp is a coin for
// 10 more.
import { type AttackContext, type AttackEffect, type ChoiceSpec } from '../attacks.js';
import { isBasicInPlay, namesMatch, typeName, type EnergyType } from '../cards.js';
import { isSpecialEnergy } from '../engine.js';
import { toDiscard, baseUid, cleanCard, inPlayDef, opponentsLastTurn } from '../status.js';
import { benchedSlots, damageChosen, energyCardOf, inPlay, lure, opponentTargets } from './common.js';

/** "Switch this Pokémon with 1 of your Benched Pokémon": the Benched Pokémon, asked first, when there is one. */
const switchChoice = (s: { ownBench: Parameters<typeof benchedSlots>[0] }): ChoiceSpec[] => {
  const options = benchedSlots(s.ownBench);
  return options.length ? [{ kind: 'ownBench', options, prompt: 'Choose one of your Benched Pokémon to switch with' }] : [];
};

/** The damage an attack did to the attacker during the opponent's last turn (0 if none). */
const damagedLastTurn = (ctx: AttackContext) => {
  const last = ctx.attacker.effects?.attackedOn;
  return last && last.turn === opponentsLastTurn(ctx.turn, ctx.opp.lastTurnPlayed) ? last.damage : 0;
};

/** It came in from the Bench this turn (Surprise Strike's reading: also when it went to the Bench and came back). */
const cameInThisTurn = (ctx: AttackContext) => ctx.me.turnStartActive !== baseUid(ctx.attacker) || ctx.attacker.becameActiveTurn === ctx.turn;

/** The types Conversion 3 can choose (every type but Colorless). */
const CONVERSION_TYPES: EnergyType[] = ['grass', 'fire', 'water', 'lightning', 'psychic', 'fighting', 'darkness', 'metal', 'fairy', 'dragon'];

/** "During your next turn, this Pokémon's attacks do N more damage" (Crystal Laser's `nextTurnMore`). */
const moreNextTurn = (ctx: AttackContext, amount: number, what: string) => {
  (ctx.attacker.effects ??= {}).nextTurnMore = { amount, turn: ctx.turn + 2 };
  ctx.log(`${ctx.attackerDef.name}'s ${what} ${amount} more damage next turn.`);
};

export const XY12: Record<string, Record<string, AttackEffect>> = {
  // Beedrill – Swarming Sting: 40 for each of the player's Beedrill in play, to one of the opponent's Pokémon.
  'xy12-7': {
    'Swarming Sting': {
      choices: (s) => opponentTargets(s, "Swarming Sting: choose one of your opponent's Pokémon"),
      run(ctx) {
        const n = inPlay(ctx.me).filter((p) => namesMatch(inPlayDef(ctx.state.cards, p).name, 'Beedrill')).length;
        damageChosen(ctx, ctx.choices.oppTarget ?? 'active', 40 * n);
      },
    },
  },
  // Ninetales – Lure: one of the opponent's Benched Pokémon switched in; it can't retreat during their next turn.
  'xy12-15': {
    Lure: {
      choices: (s, c) => lure.choices!(s, c),
      run(ctx) {
        if (ctx.choices.benchSlot === undefined || !ctx.opp.bench[ctx.choices.benchSlot]) return ctx.log('Lure did nothing.');
        ctx.switchDefender(ctx.choices.benchSlot, { protectedToo: true });
        ctx.affectDefender((e) => {
          e.noRetreat = ctx.turn + 1;
          ctx.log(`${inPlayDef(ctx.state.cards, ctx.opp.active!).name} can't retreat next turn.`, ctx.opp.id);
        });
      },
    },
  },
  // Ninetales BREAK – Explosive Fireball: every Fire Energy card on it discarded, 60 more for each.
  'xy12-16': {
    'Explosive Fireball': {
      run(ctx) {
        const fire = ctx.attacker.energy.filter((e) => !e.provides && energyCardOf(ctx.state.cards, e, 'fire'));
        ctx.attacker.energy = ctx.attacker.energy.filter((e) => !fire.includes(e));
        toDiscard(ctx.me, ...fire.map(cleanCard));
        if (fire.length) ctx.log(`Discarded ${fire.length} Fire Energy card${fire.length === 1 ? '' : 's'} from ${ctx.attackerDef.name}.`);
        ctx.hit(10 + 60 * fire.length);
      },
    },
  },
  // Poliwrath – Dashing Punch: 50 more if it came in from the Bench this turn.
  'xy12-25': { 'Dashing Punch': { run: (ctx) => void ctx.hit(cameInThisTurn(ctx) ? 100 : 50) } },
  // Slowbro-EX – Slack Off: 60 healed from it; it can't attack during the player's next turn.
  'xy12-26': {
    'Slack Off': {
      run(ctx) {
        ctx.heal(60);
        (ctx.attacker.effects ??= {}).noAttack = ctx.turn + 2;
        ctx.log(`${ctx.attackerDef.name} can't attack next turn.`);
      },
    },
  },
  // M Slowbro-EX – Loll Roll Spin: it's now Confused; its next turn's Loll Roll Spin does 100 more.
  'xy12-27': {
    'Loll Roll Spin': {
      run(ctx) {
        ctx.hit(100);
        ctx.confuseSelf();
        moreNextTurn(ctx, 100, 'Loll Roll Spin does');
      },
    },
  },
  // Dewgong – Super Deep Dive: 40 healed from it, then it switches with a Benched Pokémon.
  'xy12-29': {
    'Super Deep Dive': {
      choices: switchChoice,
      run(ctx) {
        ctx.heal(40);
        if (ctx.choices.ownBenchSlot !== undefined && ctx.me.bench[ctx.choices.ownBenchSlot]) ctx.switchOwn(ctx.choices.ownBenchSlot);
      },
    },
  },
  // Starmie BREAK – Break Star: 100 to each of the opponent's Pokémon BREAK.
  'xy12-32': {
    'Break Star': {
      run(ctx) {
        const isBreak = (p: typeof ctx.defender) => inPlayDef(ctx.state.cards, p).stage === 'break';
        const any = inPlay(ctx.opp).some(isBreak);
        if (!any) return ctx.log('Break Star: your opponent has no Pokémon BREAK.');
        if (ctx.opp.active && isBreak(ctx.opp.active)) ctx.hit(100);
        ctx.opp.bench.forEach((p, slot) => p && isBreak(p) && ctx.damageBenched(ctx.opp, slot, 100));
      },
    },
  },
  // Raichu – Spark Bolt: every Energy on it may be discarded for 70 more.
  'xy12-36': {
    'Spark Bolt': {
      choices: (s): ChoiceSpec[] => (s.attacker.energy.length ? [{ kind: 'boost', options: [true, false], prompt: 'Spark Bolt: discard all Energy attached to it for 70 more damage?' }] : []),
      run(ctx) {
        const gone = ctx.choices.boost ? [...ctx.attacker.energy] : [];
        if (gone.length) {
          ctx.attacker.energy = [];
          toDiscard(ctx.me, ...gone.map(cleanCard));
          ctx.log(`Discarded all Energy from ${ctx.attackerDef.name}.`);
        }
        ctx.hit(gone.length ? 140 : 70);
      },
    },
  },
  // Nidoking – Tail Swing: 20 to each of the opponent's Benched Basic Pokémon.
  'xy12-45': {
    'Tail Swing': {
      run(ctx) {
        ctx.hit(100);
        ctx.opp.bench.forEach((p, slot) => p && isBasicInPlay(inPlayDef(ctx.state.cards, p)) && ctx.damageBenched(ctx.opp, slot, 20));
      },
    },
  },
  // Gastly – Little Grudge: Knocked Out by the opponent's attack next turn, an Energy discarded from the Attacking Pokémon (engine.ts).
  'xy12-47': {
    'Little Grudge': {
      run(ctx) {
        (ctx.attacker.effects ??= {}).littleGrudge = ctx.turn + 1;
        ctx.log(`If ${ctx.attackerDef.name} is Knocked Out by an attack next turn, an Energy is discarded from the Attacking Pokémon.`);
      },
    },
  },
  // Mewtwo – Barrier: every effect of attacks, damage too, prevented next turn; not twice in a row.
  'xy12-51': {
    Barrier: {
      blocked: (s) => (s.ownLastAttack?.attack.name === 'Barrier' && s.ownLastAttack.turn === s.turn - 2 ? 'One of your Pokémon used Barrier during your last turn' : null),
      run(ctx) {
        ctx.protect('preventAll');
        ctx.log(`Every effect of attacks, damage too, is prevented on ${ctx.attackerDef.name} next turn.`);
      },
    },
  },
  // Pidgeot-EX – Mirror Move: the damage done to it during the opponent's last turn, to the Defending Pokémon.
  'xy12-64': {
    'Mirror Move': { run: (ctx) => (damagedLastTurn(ctx) ? void ctx.hit(damagedLastTurn(ctx)) : ctx.log('Mirror Move did nothing.')) },
  },
  // Raticate – Shadowy Bite: 60 for each Special Energy card in the opponent's discard pile.
  'xy12-67': { 'Shadowy Bite': { run: (ctx) => void ctx.hit(60 * ctx.opp.discard.filter((c) => isSpecialEnergy(ctx.state.cards, c)).length) } },
  // Porygon – Conversion 3: the Defending Pokémon's Weakness is the chosen type through the player's next turn.
  'xy12-71': {
    'Conversion 3': {
      choices: (s): ChoiceSpec[] => (inPlayDef(s.cards, s.defender).weakness ? [{ kind: 'type', options: CONVERSION_TYPES, prompt: "Conversion 3: choose the Defending Pokémon's new Weakness" }] : []),
      run(ctx) {
        const type = ctx.choices.type;
        if (!ctx.defenderDef.weakness || !type) return ctx.log(`Conversion 3: ${ctx.defenderDef.name} has no Weakness.`);
        ctx.affectDefender((e) => {
          e.weakness = type;
          e.weaknessUntil = ctx.turn + 2;
          ctx.log(`${ctx.defenderDef.name}'s Weakness is now ${typeName(type)} until the end of your next turn.`, ctx.opp.id);
        });
      },
    },
  },
  // Machamp BREAK – Boomerang Lariat: 100 more from its attacks next turn.
  'xy12-60': {
    'Boomerang Lariat': {
      run(ctx) {
        ctx.hit(100);
        moreNextTurn(ctx, 100, 'attacks do');
      },
    },
  },
  // Exeggutor (the Japanese print) – Stomp: heads, 10 more.
  'xy12-109': { 'ふみつけ[Stomp]': { run: (ctx) => void ctx.hit(ctx.flip() ? 30 : 20) } },
  // Imakuni?'s Doduo – Harmonize: 30 damage.
  'xy12-112': { Harmonize: { run: (ctx) => void ctx.hit(30) } },
};
