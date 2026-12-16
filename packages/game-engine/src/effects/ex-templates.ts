// Attack wordings the EX sets share (Sandstorm to Power Keepers) and Generation 4's (Diamond & Pearl to Call of Legends):
// each wording, whatever card it's on, is played by one building block, with the numbers and words in it.
// scripts/generate-ex-templates.ts matches every such card's attack text
// (TCGdex's, normalised: normText) against these and writes the matches to ex-template-data.ts; a set's own effects file
// still has the last word on any attack (index.ts). Only wordings whose rules are settled are here: the EX Ruby & Sapphire
// rulings ("each Defending Pokémon" is the Active one only;
// "Energy attached" counts the Energy provided, "not used to pay" less the cost) and the older cards' that word them alike.
import { applyWeaknessResistance, type AttackContext, type AttackEffect, type ChoiceSpec } from '../attacks.js';
import { hasType, isBasicEnergy, isBasicPokemon, lookupCard, namesMatch, typesOf, type CardLibrary, type EnergyType } from '../cards.js';
import type { PendingChoice } from '../trainers.js';
import { retireStadium, counts, discardTool, energyPool, isSpecialEnergy, newInPlay, PRIZE_COUNT, retreatCost, type Affliction, type CardInstance, type InPlayPokemon, type Target } from '../engine.js';
import { nextRandom, shuffle } from '../rng.js';
import { toDiscard, clearSpecialConditions, devolvable, evolvedFromName, hasSpecialCondition, inPlayDef, openBenchSlot, pokemonName, isEvolved, activeStadium, stadiumInPlay, opponentsLastTurn } from '../status.js';
import { askAfter, benchedSlots, benchSearch, benchTarget, charmFor, discardOwn, discardOwnEnergy, discardToUse, energyCardOf, energyCanMove, extraEnergy, flipToInflict, flipToProtect, guardNext, headsUntilTails, inflicts, inPlay, lure, opponentSwitches, perHeads, recoil, tailsSelfDamage } from './common.js';
import { copyAttack, discardDefenderTrainers } from './ecard2.js';
import { discardAtRandom, eachDefending, energyAmount, restNextTurn } from './ex1.js';
import { devolve, putCounters } from './ex2.js';
import { devolveTop, removeDefenderEnergy } from './dp1.js';
import { smokescreen } from './fossil.js';
import { benchMany, noRetreat } from './gym1.js';
import { returnSelf } from './gym2.js';
import { flipForMore } from './jungle.js';
import { damageOpponent, opponentTargets, rapidSpin } from './neo1.js';
import { evolutionsOf } from './neo2.js';
import { attachFromDiscard, notNextTurn } from './neo3.js';
import { shiftDefenderEnergy } from './ex7.js';
import { flipOrNothing } from './rocket.js';
import { healUpTo } from './si1.js';
import { hasPowerOrBody } from '../powers.js';

/** A number or word from the wording (a type, a Special Condition), or the attack's cost ("water,colorless") where it's needed. */
export type TemplateArg = number | string;

export interface AttackTemplate {
  /** The normalised wording (normText); its captures are the template's arguments, numbers as numbers. */
  pattern: RegExp;
  /** Passes the attack's cost on as the last argument (Energy beyond the cost). */
  cost?: true;
  /** Passes the card's name on as the last argument (the wording names the Pokémon itself: Swarm). */
  named?: true;
  /** Whether the wording fits the card's printed damage (the base damage it repeats must be the same). */
  fits?: (damage: number, args: TemplateArg[]) => boolean;
  /** The effect, from the printed damage, the arguments and the attack's name. */
  make: (damage: number, args: TemplateArg[], attack: string) => AttackEffect;
  /** An XY series wording (XY_TEMPLATES): matched on XY series cards only, so no older card's match can change. */
  xy?: true;
  /** An older wording an XY series card reads otherwise (an XY template of the same words): never matched on XY series cards. */
  notXy?: true;
}

/** A Pokémon's name as its own text repeats it: "Team Magma's Houndoom", "Latias ex", "Flygon δ" also as plain "Houndoom", "Latias", "Flygon". */
const baseName = (name: string) => name.replace(/ (ex|δ|☆|Star)$/, '').replace(/^(Dark|Light|Shining|Team Magma's|Team Aqua's|Rocket's|Holon's) /, '');

const fold = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/**
 * The attack text as the templates read it: lower case, no accents, plain apostrophes and spaces, the Pokémon's own name
 * as "@", no full stop at the end. The Black & White series calls the attacker "this Pokémon" where older cards name it:
 * also "@", so the older wordings match theirs.
 */
export function normText(text: string, name: string): string {
  // Pokémon-EX (Black & White) and Pokémon-ex (EX series) are different kinds (agreed): kept apart before the lower case.
  let s = fold(text.replace(/Pok[ée]mon-EX\b/g, 'pokemon-EXBW')).replace(/[’‘]/g, "'").replace(/\s+/g, ' ').trim().replace(/\.$/, '');
  for (const n of new Set([name, baseName(name)])) s = s.split(fold(n)).join('@');
  return s.replace(/\bthis pokemon\b/g, '@');
}

const TYPE = '(grass|fire|water|lightning|psychic|fighting|darkness|metal)';
const CONDITION = '(paralyzed|confused|asleep|poisoned|burned)';
const BENCH_RULE = " \\(don't apply weakness and resistance for benched pokemon\\.\\)";

const re = (source: string) => new RegExp(`^${source}$`);
const num = (a: TemplateArg | undefined) => a as number;
const word = <T extends string>(a: TemplateArg | undefined) => a as T;
const costOf = (a: TemplateArg | undefined) => String(a).split(',').filter(Boolean) as EnergyType[];

/** Base damage, then `more` if `when` holds ("If the Defending Pokémon is Pokémon-ex, this attack does 30 damage plus 30 more damage"). */
const bonusIf = (base: number, more: number, when: (ctx: AttackContext) => boolean): AttackEffect => ({
  run: (ctx) => void ctx.hit(when(ctx) ? base + more : base),
});

/** Base damage, then `rest`. */
const thenDo = (damage: number, rest: (ctx: AttackContext) => void): AttackEffect => ({
  run(ctx) {
    ctx.hit(damage);
    rest(ctx);
  },
});

/** Its damage counters (10 damage each). */
const counters = (p: InPlayPokemon) => Math.floor(p.damage / 10);

/** Energy cards of `type` attached to the Pokémon, basic or Special (energyCardOf: Darkness and Metal Energy are Special in the EX sets), as Battle Blast counts them. */
const typedCount = (ctx: AttackContext, p: InPlayPokemon, type: EnergyType) => p.energy.filter((e) => energyCardOf(ctx.state.cards, e, type)).length;

/** Energy cards of `type` (or any, or basic) in the discard pile, for "search your discard pile for … and attach it to …". */
const discardMatch = (ctx: AttackContext, kind: string) => (c: CardInstance) => {
  const d = lookupCard(ctx.state.cards, c.defId);
  if (d.kind !== 'energy') return false;
  if (kind === 'any') return true;
  if (kind === 'basic') return isBasicEnergy(d);
  return energyCardOf(ctx.state.cards, c, kind as EnergyType);
};

/** "Choose 1 of your opponent's Pokémon. This attack does 20 damage to that Pokémon." (Weakness and Resistance on the Active one only, unless `noWR`). */
const snipe = (amount: number, noWR: boolean): AttackEffect => ({
  choices: (s): ChoiceSpec[] => [{ kind: 'opponentPokemon', options: ['active', ...benchedSlots(s.opponentBench)], prompt: `Choose one of your opponent's Pokémon to do ${amount} damage to` }],
  run(ctx) {
    const t = ctx.choices.oppTarget ?? 'active';
    if (t === 'active') ctx.hit(amount, noWR ? { weakness: false } : {});
    else ctx.damageBenched(ctx.opp, t, amount);
  },
});

/** Damage to the Defending Pokémon and the same to each of the opponent's Benched Pokémon. */
const spread = (amount: number) => (ctx: AttackContext) => {
  ctx.hit(amount);
  ctx.benchDamage(ctx.opp, amount);
};

/** "Choose 1 of the Defending Pokémon's attacks. That Pokémon can't use that attack during your opponent's next turn." */
const amnesia = (damage: number): AttackEffect => ({
  choices: (s) => {
    const d = lookupCard(s.cards, s.defender.card.defId);
    const options = d.kind === 'pokemon' ? d.attacks.map((_, i) => i) : [];
    return options.length ? [{ kind: 'defenderAttack', options, prompt: "Choose one of the Defending Pokémon's attacks to block" }] : [];
  },
  run(ctx) {
    ctx.hit(damage);
    const attack = ctx.choices.attackIndex !== undefined ? ctx.defenderDef.attacks[ctx.choices.attackIndex] : undefined;
    if (!attack) return;
    ctx.affectDefender((e) => {
      e.amnesia = { attack: attack.name, until: ctx.turn + 1 };
      ctx.log(`${ctx.defenderDef.name} can't use ${attack.name} next turn.`);
    });
  },
});

/** Switch the attacker with one of its player's Benched Pokémon, after the damage (`optional`: "you may"). */
const switchSelf = (damage: number, optional: boolean): AttackEffect => ({
  choices(s): ChoiceSpec[] {
    const options = benchedSlots(s.ownBench);
    return options.length ? [{ kind: 'ownBench', options: optional ? [-1, ...options] : options, optional, prompt: `Choose one of your Benched Pokémon to switch with${optional ? ' (or none)' : ''}` }] : [];
  },
  run(ctx) {
    ctx.hit(damage);
    const slot = ctx.choices.ownBenchSlot;
    if (slot !== undefined && slot >= 0) ctx.switchOwn(slot);
  },
});

/** Heads (chosen before the flip): an Energy card attached to the Defending Pokémon discarded. */
const flipDiscardDefenderEnergy = (damage: number): AttackEffect => ({
  choices: (s): ChoiceSpec[] => (s.defender.energy.length ? [{ kind: 'defenderEnergy', options: s.defender.energy, prompt: 'Choose an Energy card to discard from the Defending Pokémon (if heads)' }] : []),
  run(ctx) {
    ctx.hit(damage);
    if (ctx.flip() && ctx.choices.defenderEnergyUid) ctx.discardDefenderEnergy(ctx.choices.defenderEnergyUid);
  },
});

/** A card from the opponent's hand at random, looked at, then shuffled into their deck. */
function shuffleRandomIntoDeck(ctx: AttackContext) {
  if (ctx.handGuarded()) return;
  if (!ctx.opp.hand.length) return ctx.log("Your opponent's hand is empty.");
  const [r, next] = nextRandom(ctx.state.rngState);
  ctx.state.rngState = next;
  const [card] = ctx.opp.hand.splice(Math.floor(r * ctx.opp.hand.length), 1);
  ctx.opp.deck.push(card!);
  [ctx.opp.deck, ctx.state.rngState] = shuffle(ctx.opp.deck, ctx.state.rngState);
  ctx.log(`Shuffled ${lookupCard(ctx.state.cards, card!.defId).name} from the opponent's hand into their deck.`, ctx.opp.id);
}

/** An Energy card of `type` (basic or Special) attached to the attacker discarded (Fireworks): its player's pick when the cards differ (discardOwnEnergy). */
const discardOwnTyped = (ctx: AttackContext, type: EnergyType) => void discardOwnEnergy(ctx, 1, ctx.attackName ?? 'Discard', [type]);

/** The Defending Pokémon can't attack during the opponent's next turn. */
const noAttack = (ctx: AttackContext) =>
  ctx.affectDefender((e) => {
    e.noAttack = ctx.turn + 1;
    ctx.log(`${ctx.defenderDef.name} can't attack next turn.`, ctx.opp.id);
  });

const noRetreatNow = (ctx: AttackContext) =>
  ctx.affectDefender((e) => {
    e.noRetreat = ctx.turn + 1;
    ctx.log(`${ctx.defenderDef.name} can't retreat next turn.`);
  });

/** How many Special Conditions the Pokémon has (Asleep, Confused or Paralyzed is one; Poisoned and Burned one each). */
const conditionCount = (p: InPlayPokemon) => (p.condition ? 1 : 0) + (p.poison ? 1 : 0) + (p.burned ? 1 : 0);

const sameBase = (index: number) => (damage: number, args: TemplateArg[]) => args[index] === damage;


type DeckSearch = Pick<Extract<PendingChoice, { kind: 'pickFromDeck' }>, 'filter' | 'type'>;

/** What "search your deck for a … card, show it to your opponent, and put it into your hand" names, as a deck search; null for a wording it doesn't know. */
function searchFilter(what: string): DeckSearch | null {
  const typed = new RegExp(`^an? ${TYPE} energy card$`).exec(what);
  if (typed) return { filter: 'typedEnergy', type: typed[1] as EnergyType };
  const basicTyped = new RegExp(`^an? ${TYPE} basic pokemon$`).exec(what);
  if (basicTyped) return { filter: 'basicType', type: basicTyped[1] as EnergyType };
  const plain: Record<string, DeckSearch['filter']> = {
    'a basic energy card': 'basicEnergy',
    'a trainer card': 'trainer',
    'a supporter card': 'supporter',
    'a stadium card': 'stadium',
    'a basic pokemon': 'basic',
    'a pokemon': 'pokemon',
    'an evolution card': 'evolution',
    'an energy card': 'energy',
  };
  return plain[what] ? { filter: plain[what]! } : null;
}

/** "If the Defending Pokémon is Poisoned" (or Burned, Asleep, Confused, Paralyzed). */
const hasCondition = (p: InPlayPokemon, c: Affliction) => (c === 'poisoned' ? !!p.poison : c === 'burned' ? !!p.burned : p.condition === c);

export const ATTACK_TEMPLATES: Record<string, AttackTemplate> = {
  // Coin flips for more damage.
  flipForMore: { pattern: re('flip a coin\\. if heads, this attack does (\\d+) damage plus (\\d+) more damage'), fits: sameBase(0), make: (_, [base, more]) => flipForMore(num(base), num(more)) },
  perHeads: { pattern: re('flip (\\d+) coins\\. this attack does (\\d+) damage times? the number of heads'), fits: sameBase(1), make: (_, [coins, each]) => perHeads(num(coins), num(each)) },
  perHeadsMore: { pattern: re('flip (\\d+) coins\\. this attack does (\\d+) damage plus (\\d+) more damage for each heads'), fits: sameBase(1), make: (_, [coins, base, more]) => ({ run: (ctx) => void ctx.hit(num(base) + num(more) * ctx.flips(num(coins))) }) },
  untilTails: { pattern: re('flip a coin until you get tails\\. this attack does (\\d+) damage times the number of heads'), fits: sameBase(0), make: (_, [each]) => ({ run: (ctx) => void ctx.hit(num(each) * headsUntilTails(ctx)) }) },
  flipPerEnergy: { pattern: re('flip a coin for each energy attached to @\\. this attack does (\\d+) damage times the number of heads'), fits: sameBase(0), make: (_, [each]) => ({ run: (ctx) => void ctx.hit(num(each) * ctx.flips(energyAmount(ctx, ctx.attacker))) }) },
  flipPerTypedMore: { pattern: re(`flip a coin for each ${TYPE} energy attached to @\\. this attack does (\\d+) damage plus (\\d+) more damage for each heads`), fits: sameBase(1), make: (_, [type, base, more]) => ({ run: (ctx) => void ctx.hit(num(base) + num(more) * ctx.flips(typedCount(ctx, ctx.attacker, word(type)))) }) },
  tailsNothing: { pattern: re('flip a coin\\. if tails, this attack does nothing'), make: (d) => flipOrNothing(d) },
  tailsSelfDamage: { pattern: re('flip a coin\\. if tails, @ does (\\d+) damage to itself'), make: (d, [self]) => tailsSelfDamage(d, num(self)) },

  // Special Conditions.
  flipCondition: { pattern: re(`flip a coin\\. if heads, (?:the|each) defending pokemon is now ${CONDITION}`), make: (d, [c]) => flipToInflict(d, word<Affliction>(c)) },
  condition: { pattern: re(`(?:the|each) defending pokemon is now ${CONDITION}`), make: (d, [c]) => inflicts(d, word<Affliction>(c)) },
  twoConditions: { pattern: re(`the defending pokemon is now ${CONDITION} and ${CONDITION}`), make: (d, [a, b]) => thenDo(d, (ctx) => (ctx.inflict(word(a)), ctx.inflict(word(b)))) },
  flipTwoConditions: {
    pattern: re(`flip a coin\\. if heads, the defending pokemon is now ${CONDITION} and ${CONDITION}`),
    make: (d, [a, b]) => thenDo(d, (ctx) => ctx.flip() && (ctx.inflict(word(a)), ctx.inflict(word(b)))),
  },
  headsOrTails: {
    pattern: re(`flip a coin\\. if heads, the defending pokemon is now ${CONDITION}\\. if tails, the defending pokemon is now ${CONDITION}`),
    make: (d, [heads, tails]) => thenDo(d, (ctx) => ctx.inflict(word(ctx.flip() ? heads : tails))),
  },
  toxic: { pattern: re('the defending pokemon is now poisoned\\. put 2 damage counters instead of 1 on the defending pokemon between turns'), make: (d) => inflicts(d, 'toxic') },
  poisonNoRetreat: { pattern: re("the defending pokemon is now poisoned\\. the defending pokemon can't retreat during your opponent's next turn"), make: (d) => thenDo(d, (ctx) => (ctx.inflict('poisoned'), noRetreatNow(ctx))) },
  evolvedCondition: { pattern: re(`if the defending pokemon is an evolved pokemon, the defending pokemon is now ${CONDITION}`), make: (d, [c]) => thenDo(d, (ctx) => isEvolved(ctx.state.cards, ctx.defender) && ctx.inflict(word(c))) },
  exConditions: { pattern: re(`if the defending pokemon is pokemon-ex, the defending pokemon is now ${CONDITION} and ${CONDITION}`), make: (d, [a, b]) => thenDo(d, (ctx) => ctx.defenderDef.ex && (ctx.inflict(word(a)), ctx.inflict(word(b)))) },
  bothConfused: { pattern: re('both @ and the defending pokemon are now confused'), make: (d) => thenDo(d, (ctx) => (ctx.inflict('confused'), ctx.confuseSelf())) },
  selfAsleep: { pattern: re('@ is now asleep'), make: (d) => thenDo(d, (ctx) => ctx.sleepSelf()) },
  flipDamageOrCondition: {
    pattern: re(`flip a coin\\. if heads, this attack does (\\d+) damage to the defending pokemon\\. if tails, the defending pokemon is now ${CONDITION}`),
    fits: (d) => d === 0,
    make: (_, [amount, c]) => ({ run: (ctx) => (ctx.flip() ? void ctx.hit(num(amount)) : ctx.inflict(word(c))) }),
  },
  tailsNothingHeadsCondition: {
    pattern: re(`flip a coin\\. if tails, this attack does nothing\\. if heads, the defending pokemon is now ${CONDITION}`),
    make: (d, [c]) => ({
      run(ctx) {
        if (!ctx.flip()) return ctx.log('The attack did nothing.');
        ctx.hit(d);
        ctx.inflict(word(c));
      },
    }),
  },

  // Damage that depends on the Pokémon in play.
  exMore: { pattern: re('if the defending pokemon is pokemon-ex, this attack does (\\d+) damage plus (\\d+) more damage'), fits: sameBase(0), make: (_, [base, more]) => bonusIf(num(base), num(more), (ctx) => !!ctx.defenderDef.ex) },
  evolvedMore: { pattern: re('if the defending pokemon is an evolved pokemon, this attack does (\\d+) damage plus (\\d+) more damage'), fits: sameBase(0), make: (_, [base, more]) => bonusIf(num(base), num(more), (ctx) => isEvolved(ctx.state.cards, ctx.defender)) },
  stageMore: {
    pattern: re('if the defending pokemon is a stage (1|2) evolved pokemon, this attack does (\\d+) damage plus (\\d+) more damage'),
    fits: sameBase(1),
    make: (_, [stage, base, more]) => bonusIf(num(base), num(more), (ctx) => ctx.defenderDef.stage === `stage${stage}`),
  },
  conditionMore: { pattern: re('if the defending pokemon is affected by a special condition, this attack does (\\d+) damage plus (\\d+) more damage'), fits: sameBase(0), make: (_, [base, more]) => bonusIf(num(base), num(more), (ctx) => hasSpecialCondition(ctx.defender)) },
  damagedMore: { pattern: re('if the defending pokemon (?:already )?has any damage counters on it, this attack does (\\d+) damage plus (\\d+) more damage'), fits: sameBase(0), make: (_, [base, more]) => bonusIf(num(base), num(more), (ctx) => ctx.defender.damage > 0) },
  atLeastMore: {
    pattern: re('if the defending pokemon already has at least (\\d+) damage counters on it, this attack does (\\d+) damage plus (\\d+) more damage'),
    fits: sameBase(1),
    make: (_, [n, base, more]) => bonusIf(num(base), num(more), (ctx) => counters(ctx.defender) >= num(n)),
  },
  powerMore: { pattern: re('if the defending pokemon has any poke-powers or poke-bodies, this attack does (\\d+) damage plus (\\d+) more damage'), fits: sameBase(0), make: (_, [base, more]) => bonusIf(num(base), num(more), (ctx) => hasPowerOrBody(ctx.state.cards, ctx.defender)) },
  toolMore: { pattern: re('if @ has a pokemon tool card attached to it, this attack does (\\d+) damage plus (\\d+) more damage'), fits: sameBase(0), make: (_, [base, more]) => bonusIf(num(base), num(more), (ctx) => (ctx.attacker.attached ?? []).some((a) => a.tool)) },
  lessEnergyMore: {
    pattern: re('if @ has less energy attached to it than the defending pokemon, this attack does (\\d+) damage plus (\\d+) more damage'),
    fits: sameBase(0),
    make: (_, [base, more]) => bonusIf(num(base), num(more), (ctx) => energyAmount(ctx, ctx.attacker) < energyAmount(ctx, ctx.defender)),
  },
  morePrizesMore: {
    pattern: re('if you have more prize cards left than your opponent, this attack does (\\d+) damage plus (\\d+) more damage'),
    fits: sameBase(0),
    make: (_, [base, more]) => bonusIf(num(base), num(more), (ctx) => ctx.me.prizes.length > ctx.opp.prizes.length),
  },
  linkBlast: {
    pattern: re("if @ and the defending pokemon have a different amount of energy attached to them, this attack's base damage is (\\d+) instead of (\\d+)"),
    fits: sameBase(1),
    make: (_, [low, base]) => ({
      run(ctx) {
        const differ = energyAmount(ctx, ctx.attacker) !== energyAmount(ctx, ctx.defender);
        if (differ) ctx.log(`The attack's base damage is ${low}.`);
        ctx.hit(num(differ ? low : base));
      },
    }),
  },
  notAsleepNothing: { pattern: re('if the defending pokemon is not asleep, this attack does nothing'), make: (d) => ({ run: (ctx) => (ctx.defender.condition === 'asleep' ? void ctx.hit(d) : ctx.log('The attack did nothing.')) }) },

  // Damage for each of something.
  rage: { pattern: re('does (\\d+) damage plus (\\d+) more damage for each damage counter on @'), fits: sameBase(0), make: (_, [base, more]) => ({ run: (ctx) => void ctx.hit(num(base) + num(more) * counters(ctx.attacker)) }) },
  flail: { pattern: re('does (\\d+) damage times the number of damage counters on @'), fits: sameBase(0), make: (_, [each]) => ({ run: (ctx) => void ctx.hit(num(each) * counters(ctx.attacker)) }) },
  karateChop: { pattern: re('does (\\d+) damage minus (\\d+) damage for each damage counter on @'), fits: sameBase(0), make: (_, [base, less]) => ({ run: (ctx) => void ctx.hit(Math.max(0, num(base) - num(less) * counters(ctx.attacker))) }) },
  meditate: { pattern: re('does (\\d+) damage plus (\\d+) more damage for each damage counter on the defending pokemon'), fits: sameBase(0), make: (_, [base, more]) => ({ run: (ctx) => void ctx.hit(num(base) + num(more) * counters(ctx.defender)) }) },
  perOwnEnergy: { pattern: re('does (\\d+) damage times the amount of energy attached to @'), fits: sameBase(0), make: (_, [each]) => ({ run: (ctx) => void ctx.hit(num(each) * energyAmount(ctx, ctx.attacker)) }) },
  perOwnEnergyMore: { pattern: re('does (\\d+) damage plus (\\d+) more damage for each energy attached to @'), fits: sameBase(0), make: (_, [base, more]) => ({ run: (ctx) => void ctx.hit(num(base) + num(more) * energyAmount(ctx, ctx.attacker)) }) },
  perDefenderEnergy: { pattern: re('does (\\d+) damage times the amount of energy attached to the defending pokemon'), fits: sameBase(0), make: (_, [each]) => ({ run: (ctx) => void ctx.hit(num(each) * energyAmount(ctx, ctx.defender)) }) },
  perDefenderEnergyMore: { pattern: re('does (\\d+) damage plus (\\d+) more damage for each energy attached to the defending pokemon'), fits: sameBase(0), make: (_, [base, more]) => ({ run: (ctx) => void ctx.hit(num(base) + num(more) * energyAmount(ctx, ctx.defender)) }) },
  energyBurst: {
    pattern: re('does (\\d+) damage times the total amount of energy attached to @ and the defending pokemon'),
    fits: sameBase(0),
    make: (_, [each]) => ({ run: (ctx) => void ctx.hit(num(each) * (energyAmount(ctx, ctx.attacker) + energyAmount(ctx, ctx.defender))) }),
  },
  // An XY series card's counts the Energy provided instead (perTypedProvidedMoreXY, the user's): notXy.
  perTypedMore: { pattern: re(`does (\\d+) damage plus (\\d+) more damage for each ${TYPE} energy attached to @`), notXy: true, fits: sameBase(0), make: (_, [base, more, type]) => ({ run: (ctx) => void ctx.hit(num(base) + num(more) * typedCount(ctx, ctx.attacker, word(type))) }) },
  perOwnTypedAllMore: {
    pattern: re(`does (\\d+) damage plus (\\d+) more damage for each ${TYPE} energy attached to all of your pokemon`),
    fits: sameBase(0),
    make: (_, [base, more, type]) => ({ run: (ctx) => void ctx.hit(num(base) + num(more) * inPlay(ctx.me).reduce((n, p) => n + typedCount(ctx, p, word(type)), 0)) }),
  },
  perOwnEnergyAll: {
    pattern: re('does (\\d+) damage times the amount of energy attached to all of your pokemon \\(including @\\)'),
    fits: sameBase(0),
    make: (_, [each]) => ({ run: (ctx) => void ctx.hit(num(each) * inPlay(ctx.me).reduce((n, p) => n + energyAmount(ctx, p), 0)) }),
  },
  perOppEnergyAllMore: {
    pattern: re("does (\\d+) damage plus (\\d+) more damage for each energy attached to all of your opponent's pokemon"),
    fits: sameBase(0),
    make: (_, [base, more]) => ({ run: (ctx) => void ctx.hit(num(base) + num(more) * inPlay(ctx.opp).reduce((n, p) => n + energyAmount(ctx, p), 0)) }),
  },
  perConditionMore: {
    pattern: re('does (\\d+) damage plus (\\d+) more damage for each special condition affecting the defending pokemon'),
    fits: sameBase(0),
    make: (_, [base, more]) => ({ run: (ctx) => void ctx.hit(num(base) + num(more) * conditionCount(ctx.defender)) }),
  },
  perPrizeTakenMore: {
    pattern: re('does (\\d+) damage plus (\\d+) more damage for each prize card your opponent has taken'),
    fits: sameBase(0),
    make: (_, [base, more]) => ({ run: (ctx) => void ctx.hit(num(base) + num(more) * Math.max(0, PRIZE_COUNT - ctx.opp.prizes.length)) }),
  },
  perOppBenched: { pattern: re("does (\\d+) damage times the number of your opponent's benched pokemon"), fits: sameBase(0), make: (_, [each]) => ({ run: (ctx) => void ctx.hit(num(each) * benchedSlots(ctx.opp.bench).length) }) },
  perInPlay: {
    pattern: re("does (\\d+) damage times the number of pokemon in play \\(both yours and your opponent's\\), excluding @"),
    fits: sameBase(0),
    make: (_, [each]) => ({ run: (ctx) => void ctx.hit(num(each) * (inPlay(ctx.me).length + inPlay(ctx.opp).length - 1)) }),
  },
  extraTyped: {
    pattern: re(`does (\\d+) damage plus (\\d+) more damage for each ${TYPE} energy attached to @ but not used to pay for this attack's energy cost\\. you can't add more than (\\d+) damage in this way`),
    cost: true,
    fits: sameBase(0),
    make: (_, [base, more, type, cap, cost]) => ({ run: (ctx) => void ctx.hit(num(base) + num(more) * extraEnergy(ctx, costOf(cost), word(type), num(cap) / num(more))) }),
  },
  extraEnergy: {
    pattern: re("does (\\d+) damage plus (\\d+) more damage for each energy attached to @ but not used to pay for this attack's energy cost\\. you can't add more than (\\d+) damage in this way"),
    cost: true,
    fits: sameBase(0),
    make: (_, [base, more, cap, cost]) => ({ run: (ctx) => void ctx.hit(num(base) + Math.min(num(cap), num(more) * Math.max(0, energyAmount(ctx, ctx.attacker) - costOf(cost).length))) }),
  },

  // Damage rules.
  swift: { pattern: re("this attack's damage isn't affected by weakness, resistance, poke-powers, poke-bodies,? or any other effects on the defending pokemon"), make: (d) => ({ run: (ctx) => void ctx.hit(d, { swift: true }) }) },
  noResistance: { pattern: re("this attack's damage (?:isn't|is not) affected by resistance"), make: (d) => ({ run: (ctx) => void ctx.hit(d, { resistance: false }) }) },
  noWeaknessResistance: { pattern: re("this attack's damage isn't affected by weakness or resistance"), make: (d) => ({ run: (ctx) => void ctx.hit(d, { weakness: false }) }) },
  recoil: { pattern: re('@ does (\\d+) damage to itself'), make: (d, [self]) => recoil(d, num(self)) },

  // Damage to other Pokémon.
  snipe: { pattern: re(`choose 1 of your opponent's pokemon\\. this attack does (\\d+) damage to that pokemon\\.${BENCH_RULE}`), fits: (d) => d === 0, make: (_, [amount]) => snipe(num(amount), false) },
  // As Aquapolis's Feint Attack: nothing on the chosen Pokémon changes the damage.
  feintAttack: {
    pattern: re("choose 1 of your opponent's pokemon\\. this attack does (\\d+) damage to that pokemon\\. this attack's damage isn't affected by weakness, resistance, poke-powers, poke-bodies,? or any other effects on that pokemon(?:\\. \\(don't apply weakness and resistance for benched pokemon\\.\\))?"),
    fits: (d) => d === 0,
    make: (_, [amount]) => ({
      choices: (s) => opponentTargets(s, `Choose one of your opponent's Pokémon to do ${amount} damage to`),
      run: (ctx) => damageOpponent(ctx, ctx.choices.oppTarget ?? 'active', num(amount), true),
    }),
  },
  snipeNoWR: { pattern: re("choose 1 of your opponent's pokemon\\. this attack does (\\d+) damage to that pokemon\\. this attack's damage isn't affected by weakness or resistance"), fits: (d) => d === 0, make: (_, [amount]) => snipe(num(amount), true) },
  benchOne: { pattern: re(`(?:does (\\d+) damage to 1 of your opponent's benched pokemon|choose 1 of your opponent's benched pokemon\\. this attack does (\\d+) damage to that pokemon)\\.${BENCH_RULE}`), make: (d, [a, b]) => benchTarget(d, num(a ?? b)) },
  benchTwo: { pattern: re(`does (\\d+) damage to 2 of your opponent's benched pokemon \\(1 if there is only 1\\)\\.${BENCH_RULE}`), make: (d, [amount]) => benchMany(2, d, num(amount)) },
  benchAll: { pattern: re(`does (\\d+) damage to each of your opponent's benched pokemon\\.${BENCH_RULE}`), make: (d, [amount]) => thenDo(d, (ctx) => ctx.benchDamage(ctx.opp, num(amount))) },
  ownBench: { pattern: re(`does (\\d+) damage to each of your benched pokemon\\.${BENCH_RULE}`), make: (d, [amount]) => thenDo(d, (ctx) => ctx.benchDamage(ctx.me, num(amount))) },
  bothBenches: {
    pattern: re(`does (\\d+) damage to each benched pokemon \\(both yours and your opponent's\\)\\.${BENCH_RULE}`),
    make: (d, [amount]) => thenDo(d, (ctx) => (ctx.benchDamage(ctx.opp, num(amount)), ctx.benchDamage(ctx.me, num(amount)))),
  },
  spreadAll: {
    pattern: re(`(?:this attack )?does (\\d+) damage to each of your opponent's pokemon\\.${BENCH_RULE}`),
    fits: (d, [amount]) => d === 0 || d === amount,
    make: (_, [amount]) => ({ run: spread(num(amount)) }),
  },
  flipSpreadAll: {
    pattern: re(`flip a coin\\. if heads, this attack does (\\d+) damage to each of your opponent's pokemon\\.${BENCH_RULE}`),
    fits: (d) => d === 0,
    make: (_, [amount]) => ({ run: (ctx) => (ctx.flip() ? spread(num(amount))(ctx) : ctx.log('The attack did nothing.')) }),
  },
  eachDefending: { pattern: re('does (\\d+) damage to each defending pokemon'), fits: (d) => d === 0, make: (_, [amount]) => ({ run: (ctx) => eachDefending(ctx, num(amount)) }) },

  // Protection and limits.
  agility: { pattern: re("flip a coin\\. if heads, prevent all effects of (?:an attack|attacks), including damage, done to @ during your opponent's next turn"), make: (d) => flipToProtect(d, 'preventAll') },
  smokescreen: { pattern: re("if the defending pokemon tries to attack during your opponent's next turn, your opponent flips a coin\\. if tails, (?:that|this) attack does nothing"), make: (d) => smokescreen(d) },
  noRetreat: { pattern: re("the defending pokemon can't retreat (?:during|until the end of) your opponent's next turn"), make: (d) => noRetreat(d) },
  flipNoAttack: { pattern: re("flip a coin\\. if heads, the defending pokemon can't attack during your opponent's next turn"), make: (d) => thenDo(d, (ctx) => ctx.flip() && noAttack(ctx)) },
  flipNoAttackOrRetreat: { pattern: re("flip a coin\\. if heads, the defending pokemon can't attack or retreat during your opponent's next turn"), make: (d) => thenDo(d, (ctx) => ctx.flip() && (noAttack(ctx), noRetreatNow(ctx))) },
  amnesia: { pattern: re("choose 1 of the defending pokemon's attacks\\. that pokemon can't use that attack during your opponent's next turn"), make: (d) => amnesia(d) },
  rest: { pattern: re("@ can't attack during your next turn"), make: (d) => thenDo(d, restNextTurn) },

  // Switching.
  teleport: { pattern: re('switch @ with 1 of your benched pokemon'), make: (d) => switchSelf(d, false) },
  maySwitchSelf: { pattern: re('after your attack, you may switch @ with 1 of your benched pokemon'), make: (d) => switchSelf(d, true) },
  opponentSwitches: { pattern: re('your opponent switches the defending pokemon with 1 of his or her benched pokemon(?:, if any)?'), make: (d, _, attack) => thenDo(d, (ctx) => opponentSwitches(ctx, attack)) },
  rapidSpin: {
    pattern: re('your opponent switches the defending pokemon with 1 of his or her benched pokemon, if any\\. you switch @ with 1 of your benched pokemon, if any'),
    make: (d, _, attack) => rapidSpin(d, attack),
  },

  // Cards.
  draw: { pattern: re('draw (?:a card|(\\d+) cards)'), make: (d, [n]) => thenDo(d, (ctx) => ctx.draw(n === undefined ? 1 : num(n))) },
  evolvedDraw: { pattern: re('if your opponent has any evolved pokemon in play, draw (\\d+) cards'), make: (d, [n]) => thenDo(d, (ctx) => inPlay(ctx.opp).some((p) => isEvolved(ctx.state.cards, p)) && ctx.draw(num(n))) },
  randomDiscard: { pattern: re("choose 1 card from your opponent's hand without looking and discard it"), make: (d) => thenDo(d, discardAtRandom) },
  randomToDeck: {
    pattern: re("choose 1 card from your opponent's hand without looking\\. look at (?:the|that) card you chose, then have your opponent shuffle that card into his or her deck"),
    make: (d) => thenDo(d, shuffleRandomIntoDeck),
  },
  millOpponent: {
    pattern: re('your opponent discards the top card of his or her deck'),
    make: (d) =>
      thenDo(d, (ctx) => {
        const [card] = ctx.opp.deck.splice(0, 1);
        if (!card) return;
        toDiscard(ctx.opp, card);
        ctx.log(`Discarded ${lookupCard(ctx.state.cards, card.defId).name} from the top of the opponent's deck.`, ctx.opp.id);
      }),
  },
  mug: { pattern: re('before doing damage, discard all trainer cards attached to the defending pokemon'), make: (d) => ({ run: (ctx) => (discardDefenderTrainers(ctx), void ctx.hit(d)) }) },
  benchSearch: {
    pattern: re('search your deck for (?:a basic pokemon and put it|up to (\\d+) basic pokemon and put them) onto your bench\\. shuffle your deck afterward'),
    make: (d, [n], attack) =>
      // Nothing to search for with the Bench full (the attack can still be used, for its damage).
      thenDo(d, (ctx) => {
        if (ctx.me.deck.length && openBenchSlot(ctx.me, ctx.state.cards, activeStadium(ctx.state)?.card) >= 0) ctx.pend({ kind: 'pickFromDeck', source: attack, filter: 'basic', toBench: true, optional: true, count: n === undefined ? 1 : num(n) });
      }),
  },

  // Energy.
  discardTyped: { pattern: re(`discard (?:a|an) ${TYPE} energy(?: card)? attached to @`), make: (d, [type]) => discardToUse(d, 1, word(type)) },
  discardAll: { pattern: re('discard all energy(?: cards)? attached to @'), make: (d) => discardToUse(d, 'all', undefined) },
  discardAllTyped: { pattern: re(`discard all ${TYPE} energy(?: cards)? attached to @`), make: (d, [type]) => discardToUse(d, 'all', word(type)) },
  tailsDiscardTyped: { pattern: re(`flip a coin\\. if tails, discard a ${TYPE} energy(?: card)? attached to @`), make: (d, [type]) => thenDo(d, (ctx) => !ctx.flip() && discardOwnTyped(ctx, word(type))) },
  flipDiscardDefenderEnergy: { pattern: re('flip a coin\\. if heads, discard an energy(?: card)? attached to the defending pokemon'), make: (d) => flipDiscardDefenderEnergy(d) },
  attachFromDiscard: {
    pattern: re(`search your discard pile for (?:an energy card|a (basic|${TYPE.slice(1, -1)}) energy card) and attach it to @`),
    make: (d, [kind]) => thenDo(d, (ctx) => attachFromDiscard(ctx, discardMatch(ctx, String(kind ?? 'any')))),
  },
  flipAttachFromDiscard: {
    pattern: re(`flip a coin\\. if heads, search your discard pile for a (basic|${TYPE.slice(1, -1)}) energy card and attach it to @`),
    make: (d, [type]) => thenDo(d, (ctx) => ctx.flip() && attachFromDiscard(ctx, discardMatch(ctx, String(type)))),
  },

  // Healing.
  heal: { pattern: re('remove (\\d+) damage counters? from @'), make: (d, [n]) => thenDo(d, (ctx) => healUpTo(ctx, ctx.me, ctx.attacker, 10 * num(n))) },
  healAll: { pattern: re('remove 1 damage counter from each of your pokemon \\(including @\\)'), make: (d) => thenDo(d, (ctx) => inPlay(ctx.me).forEach((p) => healUpTo(ctx, ctx.me, p, 10))) },
  drain: {
    pattern: re('(?:after your attack, )?remove from @ the number of damage counters equal to the damage you did to the defending pokemon(?:\\. if @ has fewer damage counters than that, remove all of them)?'),
    make: (d) => ({ run: (ctx) => healUpTo(ctx, ctx.me, ctx.attacker, ctx.hit(d)) }),
  },
};

/**
 * The Diamond & Pearl era's wordings (Generation 4). The EX sets' rulings apply to them as to the EX cards (agreed: the era's
 * rules for every set), and "1 of the Defending Pokémon" is the Active Pokémon, as "each Defending Pokémon" is.
 */
const DP_TEMPLATES: Record<string, AttackTemplate> = {
  // Coin flips.
  flipMoreOrSelf: {
    pattern: re('flip a coin\\. if heads, this attack does (\\d+) damage plus (\\d+) more damage\\. if tails, @ does (\\d+) damage to itself'),
    fits: sameBase(0),
    make: (_, [base, more, self]) => ({
      run(ctx) {
        if (ctx.flip()) return void ctx.hit(num(base) + num(more));
        ctx.hit(num(base));
        ctx.selfDamage(num(self));
      },
    }),
  },
  flipMoreCondition: {
    pattern: re(`flip a coin\\. if heads, this attack does (\\d+) damage plus (\\d+) more damage and the defending pokemon is now ${CONDITION}`),
    fits: sameBase(0),
    make: (_, [base, more, c]) => ({
      run(ctx) {
        if (!ctx.flip()) return void ctx.hit(num(base));
        ctx.hit(num(base) + num(more));
        ctx.inflict(word(c));
      },
    }),
  },
  flipMoreHeal: {
    pattern: re('flip a coin\\. if heads, this attack does (\\d+) damage plus (\\d+) more damage and remove (\\d+) damage counters? from @'),
    fits: sameBase(0),
    make: (_, [base, more, n]) => ({
      run(ctx) {
        if (!ctx.flip()) return void ctx.hit(num(base));
        ctx.hit(num(base) + num(more));
        healUpTo(ctx, ctx.me, ctx.attacker, 10 * num(n));
      },
    }),
  },
  flipToxic: { pattern: re('flip a coin\\. if heads, the defending pokemon is now poisoned\\. put 2 damage counters instead of 1 on the defending pokemon between turns'), make: (d) => thenDo(d, (ctx) => ctx.flip() && ctx.inflict('toxic')) },
  flipConditionNoRetreat: {
    pattern: re(`flip a coin\\. if heads, the defending pokemon is now ${CONDITION} and can't retreat during your opponent's next turn`),
    make: (d, [c]) => thenDo(d, (ctx) => ctx.flip() && (ctx.inflict(word(c)), noRetreatNow(ctx))),
  },
  flipConditionDiscard: {
    pattern: re(`flip a coin\\. if heads, the defending pokemon is now ${CONDITION} and discard an energy(?: card)? attached to the defending pokemon`),
    make: (d, [c]) => ({
      choices: (s): ChoiceSpec[] => (s.defender.energy.length ? [{ kind: 'defenderEnergy', options: s.defender.energy, prompt: 'Choose an Energy card to discard from the Defending Pokémon (if heads)' }] : []),
      run(ctx) {
        ctx.hit(d);
        if (!ctx.flip()) return;
        ctx.inflict(word(c));
        if (ctx.choices.defenderEnergyUid) ctx.discardDefenderEnergy(ctx.choices.defenderEnergyUid);
      },
    }),
  },
  flipPreventDamage: { pattern: re("flip a coin\\. if heads, prevent all damage done to @ (?:by attacks )?during your opponent's next turn"), make: (d) => flipToProtect(d, 'preventDamage') },
  flipBenchOne: {
    pattern: re(`flip a coin\\. if heads, this attack does (\\d+) damage to 1 of your opponent's benched pokemon\\.${BENCH_RULE}`),
    make: (d, [amount]) => ({
      choices: (s): ChoiceSpec[] => {
        const options = benchedSlots(s.opponentBench);
        return options.length ? [{ kind: 'opponentBench', options, prompt: `Choose one of your opponent's Benched Pokémon to do ${amount} damage to (if heads)` }] : [];
      },
      run(ctx) {
        ctx.hit(d);
        const slot = ctx.choices.benchSlot;
        if (ctx.flip() && slot !== undefined && ctx.opp.bench[slot]) ctx.damageBenched(ctx.opp, slot, num(amount));
      },
    }),
  },

  // Damage that depends on something.
  evolvedFromMore: {
    pattern: re('if @ is evolved from ([a-z. ]+), this attack does (\\d+) damage plus (\\d+) more damage'),
    fits: sameBase(1),
    make: (_, [name, base, more]) => bonusIf(num(base), num(more), (ctx) => evolvedFromName(ctx.state.cards, ctx.attacker, String(name))),
  },
  sameHandMore: {
    pattern: re('if you have the same number of cards in your hand as your opponent, this attack does (\\d+) damage plus (\\d+) more damage'),
    fits: sameBase(0),
    make: (_, [base, more]) => bonusIf(num(base), num(more), (ctx) => ctx.me.hand.length === ctx.opp.hand.length),
  },
  conditionNamedMore: {
    pattern: re(`if the defending pokemon is ${CONDITION}, this attack does (\\d+) damage plus (\\d+) more damage`),
    fits: sameBase(1),
    make: (_, [c, base, more]) => bonusIf(num(base), num(more), (ctx) => hasCondition(ctx.defender, word(c))),
  },
  stadiumMore: {
    pattern: re('if there is any stadium card in play, this attack does (\\d+) damage plus (\\d+) more damage\\. discard that stadium card'),
    fits: sameBase(0),
    make: (_, [base, more]) => ({
      run(ctx) {
        const stadium = stadiumInPlay(ctx.state);
        ctx.hit(stadium ? num(base) + num(more) : num(base));
        if (stadium && stadiumInPlay(ctx.state) === stadium) retireStadium(ctx.state);
      },
    }),
  },
  swallowUp: {
    pattern: re("before doing damage, count the remaining hp of the defending pokemon and @\\. if the defending pokemon has fewer remaining hp than @'s, this attack does (\\d+) damage instead"),
    make: (d, [more]) => ({ run: (ctx) => void ctx.hit(ctx.defenderDef.hp - ctx.defender.damage < ctx.attackerDef.hp - ctx.attacker.damage ? num(more) : d) }),
  },
  noWRRest: { pattern: re("this attack's damage isn't affected by weakness or resistance\\. @ can't attack during your next turn"), make: (d) => ({ run: (ctx) => (ctx.hit(d, { weakness: false }), restNextTurn(ctx)) }) },

  // Damage to other Pokémon.
  snipeIf: {
    pattern: re(`choose 1 of your opponent's pokemon that (has any|doesn't have any) damage counters on it\\. this attack does (\\d+) damage to that pokemon\\.${BENCH_RULE}`),
    fits: (d) => d === 0,
    make: (_, [which, amount]) => {
      const fits = (p: InPlayPokemon | null | undefined) => !!p && (which === 'has any') === p.damage > 0;
      return {
        choices: (s): ChoiceSpec[] => {
          const options: Target[] = [...(fits(s.defender) ? ['active' as const] : []), ...benchedSlots(s.opponentBench).filter((i) => fits(s.opponentBench[i]))];
          return options.length ? [{ kind: 'opponentPokemon', options, prompt: `Choose one of your opponent's Pokémon to do ${amount} damage to` }] : [];
        },
        run(ctx) {
          const t = ctx.choices.oppTarget;
          if (t === undefined) return ctx.log('The attack did nothing.');
          if (t === 'active') ctx.hit(num(amount));
          else ctx.damageBenched(ctx.opp, t, num(amount));
        },
      };
    },
  },
  snipeRest: {
    pattern: re(`choose 1 of your opponent's pokemon\\. this attack does (\\d+) damage to that pokemon\\.${BENCH_RULE} @ can't attack during your next turn`),
    fits: (d) => d === 0,
    make: (_, [amount]) => {
      const base = snipe(num(amount), false);
      return { ...base, run: (ctx) => (base.run(ctx), restNextTurn(ctx)) };
    },
  },
  benchOneRecoil: {
    pattern: re(`does (\\d+) damage to 1 of your opponent's benched pokemon\\.${BENCH_RULE} @ does (\\d+) damage to itself`),
    make: (d, [amount, self]) => {
      const base = benchTarget(d, num(amount));
      return { ...base, run: (ctx) => (base.run(ctx), ctx.selfDamage(num(self))) };
    },
  },
  benchOneMaySwitch: {
    pattern: re(`does (\\d+) damage to 1 of your opponent's benched pokemon\\.${BENCH_RULE} you may switch @ with 1 of your benched pokemon`),
    make: (d, [amount]) => {
      const bench = benchTarget(d, num(amount));
      const away = switchSelf(0, true);
      return {
        choices: (s, c) => [...(bench.choices?.(s, c) ?? []), ...(away.choices?.(s, c) ?? [])],
        run(ctx) {
          bench.run(ctx);
          const slot = ctx.choices.ownBenchSlot;
          if (slot !== undefined && slot >= 0) ctx.switchOwn(slot);
        },
      };
    },
  },

  // Protection and limits.
  guardAfter: {
    pattern: re("during your opponent's next turn, any damage done to @ by attacks is reduced by (\\d+) \\(after applying weakness and resistance\\)"),
    make: (d, [amount]) => guardNext(d, num(amount)),
  },
  charm: {
    pattern: re("during your opponent's next turn, any damage done by attacks from the defending pokemon is reduced by (\\d+) \\(before applying weakness and resistance\\)"),
    make: (d, [amount]) => charmFor(d, num(amount)),
  },
  harden: {
    pattern: re("during your opponent's next turn, if @ would be damaged by an attack, prevent that attack's damage done to @ if that damage is (\\d+) or less"),
    make: (d, [amount]) =>
      thenDo(d, (ctx) => {
        (ctx.attacker.effects ??= {}).preventUpTo = { amount: num(amount), until: ctx.turn + 1 };
        ctx.log(`Damage of ${amount} or less to ${ctx.attackerDef.name} is prevented next turn.`);
      }),
  },
  bide: {
    pattern: re("flip a coin\\. if heads, during your opponent's next turn, if @ would be knocked out by damage from an attack, @ is not knocked out and its remaining hp becomes 10 instead"),
    make: (d) =>
      thenDo(d, (ctx) => {
        if (!ctx.flip()) return;
        (ctx.attacker.effects ??= {}).endure = ctx.turn + 1;
        ctx.log(`${ctx.attackerDef.name} won't be Knocked Out by an attack next turn.`);
      }),
  },
  sandEject: {
    pattern: re('during your next turn, if an attack does damage to the defending pokemon \\(after applying weakness and resistance\\), that attack does (\\d+) more damage'),
    make: (d, [amount]) =>
      thenDo(d, (ctx) =>
        ctx.affectDefender((e) => {
          e.exposed = { amount: num(amount), turn: ctx.turn + 2 };
          ctx.log(`Attacks that damage ${ctx.defenderDef.name} next turn do ${amount} more damage.`, ctx.opp.id);
        }),
      ),
  },
  maySwitch: { pattern: re('you may switch @ with 1 of your benched pokemon'), make: (d) => switchSelf(d, true) },

  // Cards.
  searchToHand: {
    pattern: re('search your deck for (an? [a-z ]+?), show it to your opponent, and put it into your hand\\. shuffle your deck afterward'),
    fits: (_, [what]) => !!searchFilter(String(what)),
    make: (d, [what], attack) =>
      thenDo(d, (ctx) => {
        if (ctx.me.deck.length) ctx.pend({ kind: 'pickFromDeck', source: attack, ...searchFilter(String(what))!, reveal: true, optional: true });
      }),
  },
  searchAttach: {
    pattern: re(`search your deck for an? ${TYPE} energy card and attach it to (@|1 of your pokemon)\\. shuffle your deck afterward`),
    make: (d, [type, to], attack) =>
      thenDo(d, (ctx) => {
        if (ctx.me.deck.length) ctx.pend({ kind: 'pickFromDeck', source: attack, filter: 'typedEnergy', type: word(type), optional: true, ...(to === '@' ? { attachToActive: true } : { attach: true }) });
      }),
  },
  mime: {
    pattern: re("shuffle your hand into your deck\\. then, draw a number of cards equal to the number of cards in your opponent's hand"),
    make: (d) =>
      thenDo(d, (ctx) => {
        ctx.me.deck.push(...ctx.me.hand.splice(0));
        [ctx.me.deck, ctx.state.rngState] = shuffle(ctx.me.deck, ctx.state.rngState);
        ctx.log('Shuffled their hand into their deck.');
        ctx.draw(ctx.opp.hand.length);
      }),
  },

  // Healing.
  restHeal: {
    pattern: re('remove all special conditions and (\\d+) damage counters from @\\. @ is now asleep'),
    make: (d, [n]) =>
      thenDo(d, (ctx) => {
        clearSpecialConditions(ctx.attacker);
        healUpTo(ctx, ctx.me, ctx.attacker, 10 * num(n));
        ctx.sleepSelf();
      }),
  },
};
/** How many Colorless Energy the Defending Pokémon's Retreat Cost is now (Centrifugal Force). */
const defenderRetreat = (ctx: AttackContext) => retreatCost(ctx.defender, ctx.state.cards, [ctx.opp, ctx.me], activeStadium(ctx.state)?.card);

/** The damage an attack did to the attacker during the opponent's last turn (0 if none). */
const damagedLastTurn = (ctx: AttackContext) => {
  const last = ctx.attacker.effects?.attackedOn;
  return last && last.turn === opponentsLastTurn(ctx.turn, ctx.opp.lastTurnPlayed) ? last.damage : 0;
};

/** All the Energy cards of `type` attached to the attacker, discarded. */
function discardAllTyped(ctx: AttackContext, type: EnergyType) {
  const gone = ctx.attacker.energy.filter((e) => !e.provides && energyCardOf(ctx.state.cards, e, type));
  if (!gone.length) return;
  ctx.attacker.energy = ctx.attacker.energy.filter((e) => !gone.includes(e));
  toDiscard(ctx.me, ...gone);
  ctx.log(`Discarded ${gone.length} ${type} Energy from ${ctx.attackerDef.name}.`);
}

/** More of the Diamond & Pearl era's wordings (Generation 4), each on several cards. */
const DP_TEMPLATES_2: Record<string, AttackTemplate> = {
  // Damage choices and limits.
  mayMoreRecoil: {
    pattern: re('you may do (\\d+) damage plus (\\d+) more damage\\. if you do, @ does (\\d+) damage to itself'),
    fits: sameBase(0),
    make: (_, [base, more, self]) => ({
      choices: () => [{ kind: 'boost', options: [true, false], prompt: `Do ${num(more)} more damage, and ${num(self)} to your own Pokémon?` }],
      run(ctx) {
        if (!ctx.choices.boost) return void ctx.hit(num(base));
        ctx.hit(num(base) + num(more));
        ctx.selfDamage(num(self));
      },
    }),
  },
  eitherTailsNothing: {
    pattern: re('flip (\\d+) coins\\. if either of them is tails, this attack does nothing'),
    make: (d, [n]) => ({ run: (ctx) => (ctx.flips(num(n)) === num(n) ? void ctx.hit(d) : ctx.log('The attack did nothing.')) }),
  },
  notNextTurnSelf: {
    pattern: re("@ can't use ([a-z' -]+) during your next turn"),
    fits: (_, [name]) => !!name,
    make: (d, _, attack) => thenDo(d, (ctx) => notNextTurn(ctx, attack)),
  },
  takeMoreNext: {
    pattern: re("during your opponent's next turn, any damage done to @ by attacks is increased by (\\d+) \\(after applying weakness and resistance\\)"),
    make: (d, [amount]) =>
      thenDo(d, (ctx) => {
        (ctx.attacker.effects ??= {}).takeMore = { amount: num(amount), until: ctx.turn + 1 };
        ctx.log(`Damage to ${ctx.attackerDef.name} is increased by ${amount} next turn.`);
      }),
  },
  swiftKeepWeakness: {
    pattern: re("this attack's damage isn't affected by resistance, poke-powers, poke-bodies, or any other effects on the defending pokemon"),
    make: (d) => ({ run: (ctx) => void ctx.hit(d, { swift: true, keepWeakness: true }) }),
  },
  opponentTypeMore: {
    pattern: re(`if your opponent has any ${TYPE} pokemon in play, this attack does (\\d+) damage plus (\\d+) more damage`),
    fits: sameBase(1),
    make: (_, [type, base, more]) => bonusIf(num(base), num(more), (ctx) => inPlay(ctx.opp).some((p) => hasType(inPlayDef(ctx.state.cards, p), word(type)))),
  },
  typedEnergyMore: {
    pattern: re(`if @ has any ${TYPE} energy attached to it, this attack does (\\d+) damage plus (\\d+) more damage`),
    fits: sameBase(1),
    make: (_, [type, base, more]) => bonusIf(num(base), num(more), (ctx) => energyPool(ctx.attacker, ctx.state.cards).some((e) => counts(e, word(type)))),
  },
  retreatCostMore: {
    pattern: re("does (\\d+) damage plus (\\d+) more damage for each colorless energy in the defending pokemon's retreat cost \\(after applying effects to the retreat cost\\)"),
    fits: sameBase(0),
    make: (_, [base, more]) => ({ run: (ctx) => void ctx.hit(num(base) + num(more) * defenderRetreat(ctx)) }),
  },
  retreatCostTimes: {
    pattern: re("does (\\d+) damage times the number of colorless energy in the defending pokemon's retreat cost \\(after applying effects to the retreat cost\\)"),
    fits: sameBase(0),
    make: (_, [each]) => ({ run: (ctx) => void ctx.hit(num(each) * defenderRetreat(ctx)) }),
  },
  millEnergyTimes: {
    pattern: re('discard the top (\\d+) cards from your deck\\. this attack does (\\d+) damage times the number of energy cards you discarded'),
    fits: sameBase(1),
    make: (_, [n, each]) => ({
      run(ctx) {
        const gone = ctx.me.deck.splice(0, num(n));
        toDiscard(ctx.me, ...gone);
        ctx.log(`Discarded the top ${gone.length} cards of the deck.`);
        ctx.hit(num(each) * gone.filter((c) => lookupCard(ctx.state.cards, c.defId).kind === 'energy').length);
      },
    }),
  },
  damagedLastTurnCondition: {
    pattern: re(`if @ was damaged by an attack during your opponent's last turn, the defending pokemon is now ${CONDITION}`),
    make: (d, [c]) => thenDo(d, (ctx) => damagedLastTurn(ctx) > 0 && ctx.inflict(word(c))),
  },
  damagedLastTurnSame: {
    pattern: re("if @ was damaged by an attack during your opponent's last turn, this attack does the same amount of damage done to @ to the defending pokemon"),
    fits: (d) => d === 0,
    make: () => ({ run: (ctx) => (damagedLastTurn(ctx) ? void ctx.hit(damagedLastTurn(ctx)) : ctx.log('The attack did nothing.')) }),
  },
  flipsTimesSelfCondition: {
    pattern: re('flip (\\d+) coins\\. this attack does (\\d+) damage times the number of heads\\. @ is now (confused|asleep)'),
    fits: sameBase(1),
    make: (_, [coins, each, c]) => ({
      run(ctx) {
        ctx.hit(num(each) * ctx.flips(num(coins)));
        if (c === 'confused') ctx.confuseSelf();
        else ctx.sleepSelf();
      },
    }),
  },
  bothCondition: {
    pattern: re('both @ and the defending pokemon are now asleep'),
    make: (d) => thenDo(d, (ctx) => (ctx.inflict('asleep'), ctx.sleepSelf())),
  },

  // Damage to other Pokémon.
  snipeMany: {
    pattern: re(`choose (\\d+) of your opponent's pokemon\\. this attack does (\\d+) damage to each of them\\.${BENCH_RULE}`),
    fits: (d) => d === 0,
    make: (_, [n, amount]) => ({
      choices: (s): ChoiceSpec[] => [{ kind: 'opponentBenchMany', count: num(n), options: [-1, ...benchedSlots(s.opponentBench)], prompt: `Choose ${n} of your opponent's Pokémon to do ${amount} damage to each` }],
      run(ctx) {
        for (const slot of new Set(ctx.choices.benchSlots ?? [])) {
          if (slot === -1) ctx.hit(num(amount));
          else ctx.damageBenched(ctx.opp, slot, num(amount));
        }
      },
    }),
  },
  benchChooseMany: {
    pattern: re(`choose (\\d+) of your opponent's benched pokemon\\. this attack does (\\d+) damage to each of them\\.${BENCH_RULE}`),
    make: (d, [n, amount]) => benchMany(num(n), d, num(amount)),
  },
  benchDamaged: {
    pattern: re(`does (\\d+) damage to each of your opponent's benched pokemon that has any damage counters on it\\.${BENCH_RULE}`),
    make: (d, [amount]) => thenDo(d, (ctx) => ctx.opp.bench.forEach((p, i) => p && p.damage > 0 && ctx.damageBenched(ctx.opp, i, num(amount)))),
  },
  flipBenchAll: {
    pattern: re(`flip a coin\\. if heads, this attack does (\\d+) damage to each of your opponent's benched pokemon\\.${BENCH_RULE}`),
    make: (d, [amount]) => thenDo(d, (ctx) => ctx.flip() && ctx.benchDamage(ctx.opp, num(amount))),
  },
  lureFirst: {
    pattern: re("switch the defending pokemon with 1 of your opponent's benched pokemon"),
    fits: (d) => d === 0,
    make: () => lure,
  },
  moveDefenderEnergy: {
    pattern: re("move an energy card attached to the defending pokemon to another of your opponent's pokemon"),
    make: (d) => shiftDefenderEnergy(d, false),
  },

  // Energy.
  // An XY series card's is an amount of Energy instead (discardAnyAmountXY, the user's): notXy.
  discardAny: { pattern: re('discard (an|\\d+) energy attached to @'), notXy: true, make: (d, [n]) => discardToUse(d, n === 'an' ? 1 : num(n), undefined) },
  tailsDiscardAllTyped: {
    pattern: re(`flip a coin\\. if tails, discard all ${TYPE} energy attached to @`),
    make: (d, [type]) => thenDo(d, (ctx) => !ctx.flip() && discardAllTyped(ctx, word(type))),
  },
  moveEnergyToBench: {
    pattern: re('move an energy card attached to @ to 1 of your benched pokemon'),
    make: (d) => ({
      choices: (s): ChoiceSpec[] => {
        const options = benchedSlots(s.ownBench);
        const energy = s.attacker.energy.filter((e) => !e.provides);
        return options.length && energy.length
          ? [
              { kind: 'ownEnergy', count: 1, options: energy, prompt: 'Choose an Energy card to move' },
              { kind: 'ownBench', options, prompt: 'Choose one of your Benched Pokémon to move it to' },
            ]
          : [];
      },
      run(ctx) {
        ctx.hit(d);
        const card = ctx.attacker.energy.find((e) => e.uid === ctx.choices.energyUids?.[0]);
        const to = ctx.choices.ownBenchSlot === undefined ? null : ctx.me.bench[ctx.choices.ownBenchSlot];
        if (!card || !to || !energyCanMove(ctx, ctx.attacker)) return;
        ctx.attacker.energy = ctx.attacker.energy.filter((e) => e !== card);
        to.energy.push(card);
        ctx.log(`Moved ${lookupCard(ctx.state.cards, card.defId).name} to ${pokemonName(ctx.state, to)}.`);
      },
    }),
  },
  searchAttachMany: {
    pattern: re(`search your deck for up to (\\d+) ${TYPE} energy cards and attach them to (any of your pokemon in any way you like|1 of your pokemon)\\. shuffle your deck afterward`),
    make: (d, [n, type, how], attack) =>
      thenDo(d, (ctx) => {
        if (ctx.me.deck.length) ctx.pend({ kind: 'pickFromDeck', source: attack, filter: 'typedEnergy', type: word(type), count: num(n), optional: true, attach: true, ...(how === '1 of your pokemon' && { attachSame: true }) });
      }),
  },

  // Healing.
  healEach: {
    pattern: re('remove (\\d+) damage counters? from each of your (benched )?pokemon'),
    make: (d, [n, benched]) => thenDo(d, (ctx) => (benched ? ctx.me.bench.filter((p): p is InPlayPokemon => !!p) : inPlay(ctx.me)).forEach((p) => healUpTo(ctx, ctx.me, p, 10 * num(n)))),
  },
  healOne: {
    pattern: re('remove (\\d+) damage counters? from 1 of your pokemon'),
    make: (d, [n]) => ({
      choices: (s): ChoiceSpec[] => {
        const options: Target[] = [...(s.attacker.damage ? ['active' as const] : []), ...benchedSlots(s.ownBench).filter((i) => s.ownBench[i]!.damage > 0)];
        return options.length ? [{ kind: 'ownPokemon', options, prompt: `Choose one of your Pokémon to remove ${n} damage counter${num(n) === 1 ? '' : 's'} from` }] : [];
      },
      run(ctx) {
        ctx.hit(d);
        const t = ctx.choices.ownTarget;
        const p = t === undefined ? null : t === 'active' ? ctx.me.active : ctx.me.bench[t];
        if (p) healUpTo(ctx, ctx.me, p, 10 * num(n));
      },
    }),
  },

  // Cards.
  lookOppHand: { pattern: re("look at your opponent's hand"), make: (d, _, attack) => thenDo(d, (ctx) => ctx.pend({ kind: 'lookOppHand', source: attack })) },
  drawUntil: { pattern: re('draw cards until you have (\\d+) cards in your hand'), make: (d, [n]) => thenDo(d, (ctx) => ctx.draw(Math.max(0, num(n) - ctx.me.hand.length))) },
  benchSelf: {
    pattern: re('search your deck for @ and put it onto your bench\\. shuffle your deck afterward'),
    named: true,
    make: (d, [name], attack) => {
      const search = benchSearch(attack, { filter: 'basicNamed', name: String(name) });
      return { ...search, run: (ctx) => (d && ctx.hit(d), search.run(ctx)) };
    },
  },
  evolveFromDeck: {
    pattern: re('search your deck for a card that evolves from @ and put it onto @\\. \\(this counts as evolving @\\.\\) shuffle your deck afterward'),
    make: (d, _, attack) =>
      thenDo(d, (ctx) => {
        const names = evolutionsOf(ctx, ctx.attackerDef.name);
        if (ctx.me.deck.some((c) => names.includes(lookupCard(ctx.state.cards, c.defId).name))) return ctx.pend({ kind: 'evolveFromDeck', source: attack, target: 'active', names });
        [ctx.me.deck, ctx.state.rngState] = shuffle(ctx.me.deck, ctx.state.rngState);
        ctx.log('Found nothing in the deck.');
      }),
  },
};

/** An Energy card attached to the attacker discarded ("an Energy"): its player's pick when the cards differ (discardOwnEnergy). */
const discardFirstEnergy = (ctx: AttackContext) => void discardOwnEnergy(ctx, 1, ctx.attackName ?? 'Discard');

/** A third round of the Diamond & Pearl era's wordings (Generation 4), each on 2 or more cards. */
const DP_TEMPLATES_3: Record<string, AttackTemplate> = {
  benchN: {
    pattern: re(`does (\\d+) damage to ([2-9]) of your opponent's benched pokemon\\.${BENCH_RULE}`),
    make: (d, [amount, n]) => benchMany(num(n), d, num(amount)),
  },
  maySwitchMoveEnergy: {
    pattern: re('you may switch @ with 1 of your benched pokemon\\. if you do, move as many energy cards attached to @ as you like to the new active pokemon'),
    make: (d) => ({
      choices(s): ChoiceSpec[] {
        const options = benchedSlots(s.ownBench);
        if (!options.length) return [];
        return [
          { kind: 'ownBench', options: [-1, ...options], optional: true, prompt: 'Choose one of your Benched Pokémon to switch with (or none)' },
          { kind: 'ownEnergyUpTo', options: s.attacker.energy.filter((e) => !e.provides), prompt: 'Choose the Energy cards to move to the new Active Pokémon' },
        ];
      },
      run(ctx) {
        ctx.hit(d);
        const slot = ctx.choices.ownBenchSlot;
        const to = slot !== undefined && slot >= 0 ? ctx.me.bench[slot] : null;
        if (!to) return;
        const moving = ctx.attacker.energy.filter((e) => ctx.choices.energyUids?.includes(e.uid));
        const from = ctx.attacker;
        ctx.switchOwn(slot!);
        if (!moving.length || !energyCanMove(ctx, from)) return;
        from.energy = from.energy.filter((e) => !moving.includes(e));
        to.energy.push(...moving);
        ctx.log(`Moved ${moving.length} Energy card${moving.length === 1 ? '' : 's'} to ${pokemonName(ctx.state, to)}.`);
      },
    }),
  },
  discardTwoTypes: {
    pattern: re(`discard an? ${TYPE} energy and an? ${TYPE} energy attached to @`),
    make: (d, [a, b]) =>
      thenDo(d, (ctx) => {
        // One of each type (two of one when they're the same), basic or Special: the player's pick when the cards differ.
        const source = ctx.attackName ?? 'Discard';
        if (word(a) === word(b)) return void discardOwnEnergy(ctx, 2, source, [word(a)]);
        discardOwnEnergy(ctx, 1, source, [word(a)]);
        discardOwnEnergy(ctx, 1, source, [word(b)]);
      }),
  },
  rageHeal: {
    pattern: re('does (\\d+) damage plus (\\d+) more damage for each damage counter on @\\. then, remove (\\d+) damage counters? from @'),
    fits: sameBase(0),
    make: (_, [base, more, n]) => ({
      run(ctx) {
        ctx.hit(num(base) + num(more) * counters(ctx.attacker));
        healUpTo(ctx, ctx.me, ctx.attacker, 10 * num(n));
      },
    }),
  },
  discardUntil: {
    pattern: re("if your opponent has (\\d+) or more cards in his or her hand, discard a number of cards without looking until your opponent has (\\d+) cards left in his or her hand"),
    make: (d, [, left]) =>
      thenDo(d, (ctx) => {
        while (ctx.opp.hand.length > num(left) && !ctx.handGuarded()) discardAtRandom(ctx);
      }),
  },
  conditionNoRetreat: {
    pattern: re(`the defending pokemon is now ${CONDITION} and can't retreat during your opponent's next turn`),
    make: (d, [c]) => thenDo(d, (ctx) => (ctx.inflict(word(c)), noRetreatNow(ctx))),
  },
  nextTurnMoreSelf: {
    pattern: re("during your next turn, each of @'s attacks does (\\d+) more damage to the defending pokemon \\(before applying weakness and resistance\\)"),
    make: (d, [amount]) =>
      thenDo(d, (ctx) => {
        (ctx.attacker.effects ??= {}).nextTurnMore = { amount: num(amount), turn: ctx.turn + 2 };
        ctx.log(`${ctx.attackerDef.name}'s attacks do ${amount} more damage next turn.`);
      }),
  },
  cureSelf: {
    pattern: re('remove all special conditions from @'),
    make: (d) =>
      thenDo(d, (ctx) => {
        clearSpecialConditions(ctx.attacker);
        ctx.log(`${ctx.attackerDef.name} is no longer affected by Special Conditions.`);
      }),
  },
  arrangeEither: {
    pattern: re("look at the top (\\d+) cards of either player's deck and put them back on top of that player's deck in any order"),
    make: (d, [n], attack) => ({
      choices: (): ChoiceSpec[] => [{ kind: 'deck', options: ['own', 'opponent'], prompt: 'Whose deck do you look at?' }],
      run(ctx) {
        ctx.hit(d);
        const owner = ctx.choices.deck === 'opponent' ? ctx.opp : ctx.me;
        if (owner.deck.length) ctx.pend({ kind: 'arrangeTop', source: attack, count: Math.min(num(n), owner.deck.length), deckOwner: owner.id });
      },
    }),
  },
  flipConditionOrSelf: {
    pattern: re(`flip a coin\\. if heads, the defending pokemon is now ${CONDITION}\\. if tails, @ is now (confused|asleep)`),
    make: (d, [c, self]) => thenDo(d, (ctx) => (ctx.flip() ? ctx.inflict(word(c)) : self === 'confused' ? ctx.confuseSelf() : ctx.sleepSelf())),
  },
  millOne: {
    pattern: re("discard the top card from your opponent's deck"),
    make: (d) =>
      thenDo(d, (ctx) => {
        const [card] = ctx.opp.deck.splice(0, 1);
        if (!card) return;
        toDiscard(ctx.opp, card);
        ctx.log(`Discarded ${lookupCard(ctx.state.cards, card.defId).name} from the top of the opponent's deck.`, ctx.opp.id);
      }),
  },
  healNoRetreat: {
    pattern: re("remove (\\d+) damage counters? from @\\. the defending pokemon can't retreat during your opponent's next turn"),
    make: (d, [n]) => thenDo(d, (ctx) => (healUpTo(ctx, ctx.me, ctx.attacker, 10 * num(n)), noRetreatNow(ctx))),
  },
  searchEnergyToHand: {
    pattern: re(`search your deck for up to (\\d+) ${TYPE} energy cards, show them to your opponent, and put them into your hand\\. shuffle your deck afterward`),
    make: (d, [n, type], attack) =>
      thenDo(d, (ctx) => {
        if (ctx.me.deck.length) ctx.pend({ kind: 'pickFromDeck', source: attack, filter: 'typedEnergy', type: word(type), count: num(n), reveal: true, optional: true });
      }),
  },
  mayDiscardStadium: {
    pattern: re('you may discard any stadium card in play'),
    make: (d) => ({
      choices: (s): ChoiceSpec[] => (s.stadiumCard ? [{ kind: 'boost', options: [true, false], prompt: 'Discard the Stadium card in play?' }] : []),
      run(ctx) {
        ctx.hit(d);
        if (ctx.choices.boost) retireStadium(ctx.state);
      },
    }),
  },
  attachManyFromDiscard: {
    pattern: re('search your discard pile for up to (\\d+) energy cards and attach them to @'),
    make: (d, [n]) =>
      thenDo(d, (ctx) => {
        for (let i = 0; i < num(n); i++) attachFromDiscard(ctx, discardMatch(ctx, 'any'));
      }),
  },
  baseIfDamaged: {
    pattern: re("if the defending pokemon already has any damage counters on it, this attack's base damage is (\\d+) instead of (\\d+)"),
    fits: sameBase(1),
    make: (_, [more, base]) => ({ run: (ctx) => void ctx.hit(ctx.defender.damage > 0 ? num(more) : num(base)) }),
  },
  flipReturnDefender: {
    pattern: re('flip a coin\\. if heads, your opponent returns the defending pokemon and all cards attached to it to his or her hand'),
    make: (d) => thenDo(d, (ctx) => ctx.flip() && ctx.returnDefender()),
  },
  notNextTurnSelf2: {
    pattern: re("during your next turn, @ can't use ([a-z' -]+)"),
    fits: (_, [name]) => !!name,
    make: (d, _, attack) => thenDo(d, (ctx) => notNextTurn(ctx, attack)),
  },
  flipMoreOrCondition: {
    pattern: re(`flip a coin\\. if heads, this attack does (\\d+) damage plus (\\d+) more damage\\. if tails, the defending pokemon is now ${CONDITION}`),
    fits: sameBase(0),
    make: (_, [base, more, c]) => ({
      run(ctx) {
        if (ctx.flip()) return void ctx.hit(num(base) + num(more));
        ctx.hit(num(base));
        ctx.inflict(word(c));
      },
    }),
  },
  tailsDiscardAny: { pattern: re('flip a coin\\. if tails, discard an energy attached to @'), make: (d) => thenDo(d, (ctx) => !ctx.flip() && discardFirstEnergy(ctx)) },
  lureCondition: {
    pattern: re(`(?:switch the defending pokemon with 1 of your opponent's benched pokemon|switch 1 of your opponent's benched pokemon with 1 of the defending pokemon)\\. the new defending pokemon is now ${CONDITION}`),
    make: (d, [c]) => ({
      choices: (s) => lure.choices!(s, {}),
      run(ctx) {
        const before = ctx.opp.active;
        if (ctx.choices.benchSlot !== undefined) ctx.switchDefender(ctx.choices.benchSlot, { protectedToo: true });
        if (d) ctx.hit(d);
        if (ctx.opp.active !== before) ctx.inflict(word(c));
      },
    }),
  },
  discardDefenderEnergy: {
    pattern: re('discard an energy card attached to the defending pokemon'),
    make: (d) => ({
      choices: (s): ChoiceSpec[] => (s.defender.energy.length ? [{ kind: 'defenderEnergy', options: s.defender.energy, prompt: 'Choose an Energy card to discard from the Defending Pokémon' }] : []),
      run(ctx) {
        ctx.hit(d);
        if (ctx.choices.defenderEnergyUid) ctx.discardDefenderEnergy(ctx.choices.defenderEnergyUid);
      },
    }),
  },
  shuffleDrawSelf: {
    pattern: re('shuffle your hand into your deck, then draw (\\d+) cards\\. @ is now (asleep|confused)'),
    make: (d, [n, c]) =>
      thenDo(d, (ctx) => {
        ctx.me.deck.push(...ctx.me.hand.splice(0));
        [ctx.me.deck, ctx.state.rngState] = shuffle(ctx.me.deck, ctx.state.rngState);
        ctx.log('Shuffled their hand into their deck.');
        ctx.draw(num(n));
        if (c === 'asleep') ctx.sleepSelf();
        else ctx.confuseSelf();
      }),
  },
};

/** The Black & White series' own wordings (README: Generation 5), each a printed rule with no older wording to match. */
const BW_TEMPLATES: Record<string, AttackTemplate> = {
  // Chip Away: the Defending Pokémon's effects ignored, its Weakness and Resistance still applied.
  ignoreEffects: { pattern: re("this attack's damage isn't affected by any effects on the defending pokemon"), make: (d) => ({ run: (ctx) => void ctx.hit(d, { swift: true, keepWeakness: true, keepResistance: true }) }) },
  noAttackNext: { pattern: re("the defending pokemon can't attack during your opponent's next turn"), make: (d) => thenDo(d, noAttack) },
  // Gold Breaker: more against a Pokémon-EX (never a Pokémon-ex: agreed).
  pokemonEXMore: {
    pattern: re('if the defending pokemon is a pokemon-exbw, this attack does (\\d+) damage plus (\\d+) more damage'),
    fits: sameBase(0),
    make: (_, [base, more]) => bonusIf(num(base), num(more), (ctx) => !!ctx.defenderDef.pokemonEX),
  },
  // Blue Flare: "Discard 2 Fire Energy attached to this Pokémon" (Energy cards of that type, basic or Special).
  // An XY series card's counts the Energy provided instead (discardTypedAmountXY, the user's): notXy.
  discardTypedBW: { pattern: re(`discard (an?|\\d+) ${TYPE} energy attached to @`), notXy: true, make: (d, [n, type]) => discardToUse(d, typeof n === 'number' ? n : 1, word<EnergyType>(type)) },
  randomDiscardBW: { pattern: re("discard a random card from your opponent's hand"), make: (d) => thenDo(d, (ctx) => discardAtRandom(ctx)) },
  flipRandomDiscard: { pattern: re("flip a coin\\. if heads, discard a random card from your opponent's hand"), make: (d) => thenDo(d, (ctx) => ctx.flip() && discardAtRandom(ctx)) },
  millSelf: {
    pattern: re('discard the top (\\d+) cards of your deck'),
    make: (d, [n]) =>
      thenDo(d, (ctx) => {
        const cards = ctx.me.deck.splice(0, num(n));
        toDiscard(ctx.me, ...cards);
        ctx.log(`Discarded the top ${cards.length} card${cards.length === 1 ? '' : 's'} of the deck.`);
      }),
  },
  revenge: {
    pattern: re("if any of your pokemon were knocked out by damage from an opponent's attack during his or her last turn, this attack does (\\d+) damage plus (\\d+) more damage"),
    fits: sameBase(0),
    make: (_, [base, more]) => bonusIf(num(base), num(more), (ctx) => ctx.me.knockedOutByAttack === opponentsLastTurn(ctx.turn, ctx.opp.lastTurnPlayed)),
  },
  // Round: each of the player's Pokémon in play with an attack called Round, the attacker too.
  round: {
    pattern: re('does (\\d+) damage times the number of your pokemon that have the ([a-z ]+) attack'),
    fits: sameBase(0),
    make: (_, [each, name]) => ({ run: (ctx) => void ctx.hit(num(each) * inPlay(ctx.me).filter((p) => inPlayDef(ctx.state.cards, p).attacks.some((a) => fold(a.name) === name)).length) }),
  },
  // Echoed Voice, Leaf Wallop: the attack named, used again by this Pokémon during its player's next turn.
  attackMoreNext: {
    pattern: re("during your next turn, @'s ([a-z' -]+) attack does (\\d+) more damage \\(before applying weakness and resistance\\)"),
    make: (d, [, more], attack) =>
      thenDo(d, (ctx) => {
        (ctx.attacker.effects ??= {}).attackMore = { attack, amount: num(more), turn: ctx.turn + 2 };
        ctx.log(`${ctx.attackerDef.name}'s ${attack} does ${num(more)} more damage next turn.`);
      }),
  },
  noWeaknessNext: {
    pattern: re("during your opponent's next turn, @ has no weakness"),
    make: (d) =>
      thenDo(d, (ctx) => {
        (ctx.attacker.effects ??= {}).noWeaknessTurn = ctx.turn + 1;
        ctx.log(`${ctx.attackerDef.name} has no Weakness during the opponent's next turn.`);
      }),
  },
  arrangeOwnTop: {
    pattern: re('look at the top (\\d+) cards of your deck and put them back on top of your deck in any order'),
    make: (d, [n], attack) =>
      thenDo(d, (ctx) => {
        if (ctx.me.deck.length) ctx.pend({ kind: 'arrangeTop', source: attack, count: Math.min(num(n), ctx.me.deck.length), deckOwner: ctx.me.id });
      }),
  },
  // Toxic Claws: Poisoned, with 3 (or more) damage counters between turns in place of 1.
  toxicN: {
    pattern: re('the defending pokemon is now poisoned\\. put (\\d+) damage counters instead of 1 on that pokemon between turns'),
    make: (d, [n]) =>
      thenDo(d, (ctx) => {
        const before = ctx.defender.poison ?? 0;
        ctx.inflict('poisoned');
        if (ctx.defender.poison && ctx.defender.poison !== before) ctx.defender.poison = Math.max(ctx.defender.poison, 10 * num(n));
      }),
  },
  untilTailsMore: {
    pattern: re('flip a coin until you get tails\\. this attack does (\\d+) damage plus (\\d+) more damage for each heads'),
    fits: sameBase(0),
    make: (_, [base, more]) => ({ run: (ctx) => void ctx.hit(num(base) + num(more) * headsUntilTails(ctx)) }),
  },
  // Leaf Tornado (Grass), Replace (any): Energy moved between the player's Pokémon one at a time, as they like, after the damage.
  energyAnyWay: {
    pattern: re(`move as many (?:${TYPE} )?energy attached to your pokemon to your other pokemon in any way you like`),
    make: (d, [type], attack) => thenDo(d, (ctx) => ctx.pend({ kind: 'energyAnyWay', source: attack, ...(type && { type: word<EnergyType>(type) }) })),
  },
  // Nasty Plot: any card, not shown.
  searchAny: {
    pattern: re('search your deck for a card and put it into your hand\\. shuffle your deck afterward'),
    make: (d, _, attack) =>
      thenDo(d, (ctx) => {
        if (ctx.me.deck.length) ctx.pend({ kind: 'pickFromDeck', source: attack, filter: 'any' });
      }),
  },
  energyFromBench: {
    pattern: re('move an energy from 1 of your benched pokemon to @'),
    make: (d) => ({
      choices: (s): ChoiceSpec[] => {
        const options = s.ownBench.flatMap((p) => p?.energy.filter((e) => !e.provides) ?? []);
        return options.length ? [{ kind: 'ownEnergy', count: 1, options, prompt: 'Choose an Energy card on your Bench to move to the attacker' }] : [];
      },
      run(ctx) {
        ctx.hit(d);
        const uid = ctx.choices.energyUids?.[0];
        const from = ctx.me.bench.find((p) => p?.energy.some((e) => e.uid === uid));
        if (!from || !energyCanMove(ctx, from)) return;
        const card = from.energy.find((e) => e.uid === uid)!;
        from.energy = from.energy.filter((e) => e !== card);
        ctx.attacker.energy.push(card);
        ctx.log(`Moved ${lookupCard(ctx.state.cards, card.defId).name} from ${pokemonName(ctx.state, from)} to ${ctx.attackerDef.name}.`);
      },
    }),
  },
  // Hurricane: a basic Energy card moved from the attacker to a Benched Pokémon; Stored Power: every Energy card.
  moveToBench: {
    pattern: re('move (a basic energy|all energy attached to @) (?:from @ )?to 1 of your benched pokemon'),
    make: (d, [what]) => ({
      choices: (s): ChoiceSpec[] => {
        const options = benchedSlots(s.ownBench);
        if (!options.length) return [];
        if (what !== 'a basic energy') return [{ kind: 'ownBench', options, prompt: 'Choose one of your Benched Pokémon to move the Energy to' }];
        const energy = s.attacker.energy.filter((e) => !e.provides && isBasicEnergy(lookupCard(s.cards, e.defId)));
        return energy.length
          ? [
              { kind: 'ownEnergy', count: 1, options: energy, prompt: 'Choose a basic Energy card to move' },
              { kind: 'ownBench', options, prompt: 'Choose one of your Benched Pokémon to move it to' },
            ]
          : [];
      },
      run(ctx) {
        ctx.hit(d);
        const to = ctx.choices.ownBenchSlot === undefined ? null : ctx.me.bench[ctx.choices.ownBenchSlot];
        if (!to || !energyCanMove(ctx, ctx.attacker)) return;
        const moving = what === 'a basic energy' ? ctx.attacker.energy.filter((e) => e.uid === ctx.choices.energyUids?.[0]) : ctx.attacker.energy.filter((e) => !e.provides);
        if (!moving.length) return;
        ctx.attacker.energy = ctx.attacker.energy.filter((e) => !moving.includes(e));
        to.energy.push(...moving);
        ctx.log(`Moved ${moving.map((e) => lookupCard(ctx.state.cards, e.defId).name).join(', ')} to ${pokemonName(ctx.state, to)}.`);
      },
    }),
  },
  discardToTop: {
    pattern: re('put a card from your discard pile on top of your deck'),
    make: (d) => ({
      choices: (s): ChoiceSpec[] => (s.ownDiscard.length ? [{ kind: 'ownDiscard', min: 1, max: 1, options: s.ownDiscard, prompt: 'Choose a card from your discard pile to put on top of your deck' }] : []),
      run(ctx) {
        ctx.hit(d);
        const card = ctx.me.discard.find((c) => c.uid === ctx.choices.discardUids?.[0]);
        if (!card) return;
        ctx.me.discard = ctx.me.discard.filter((c) => c !== card);
        ctx.me.deck.unshift(card);
        ctx.log(`Put ${lookupCard(ctx.state.cards, card.defId).name} from the discard pile on top of the deck.`);
      },
    }),
  },
  // Flash Impact: one of the player's own Pokémon, the Active one with its Weakness and Resistance (as Gen 4's ownActiveDamage).
  damageOwn: {
    pattern: re(`does (\\d+) damage to 1 of your pokemon\\.${BENCH_RULE}`),
    make: (d, [amount]) => ({
      choices: (s): ChoiceSpec[] => [{ kind: 'ownPokemon', options: ['active', ...benchedSlots(s.ownBench)], prompt: `Choose one of your Pokémon to do ${num(amount)} damage to` }],
      run(ctx) {
        ctx.hit(d);
        const t = ctx.choices.ownTarget ?? 'active';
        if (t === 'active') ctx.selfDamage(applyWeaknessResistance(num(amount), typesOf(ctx.attackerDef), ctx.attackerDef, ctx.attacker.effects));
        else ctx.damageBenched(ctx.me, t, num(amount));
      },
    }),
  },
  // Lightning Crash: the Energy discarded, then the damage to the Pokémon chosen.
  discardAllSnipe: {
    pattern: re(`discard all ${TYPE} energy attached to @\\. this attack does (\\d+) damage to 1 of your opponent's pokemon\\.${BENCH_RULE}`),
    fits: (d) => d === 0,
    make: (_, [type, amount]) => ({ ...snipe(num(amount), false), discard: { count: 'all', type: word<EnergyType>(type) } }),
  },
  bothHeadsDiscardAll: {
    pattern: re('flip 2 coins\\. if both of them are heads, discard all energy attached to the defending pokemon'),
    make: (d) =>
      thenDo(d, (ctx) => {
        if (ctx.flips(2) < 2) return;
        for (const e of [...ctx.defender.energy]) ctx.discardDefenderEnergy(e.uid);
      }),
  },
  // Cursed Drop: the counters on the opponent's Pokémon one at a time, as the player likes.
  countersAnyWay: {
    pattern: re("put (\\d+) damage counters on your opponent's pokemon in any way you like"),
    make: (d, [n], attack) => thenDo(d, (ctx) => ctx.pend({ kind: 'placeCounters', source: attack, count: num(n), active: true })),
  },
  // Ice Burn: the Energy discarded to use it, then the Special Condition.
  discardCondition: {
    pattern: re(`discard (an?|\\d+) ${TYPE} energy attached to @\\. the defending pokemon is now ${CONDITION}`),
    make: (d, [n, type, c]) => ({ discard: { count: typeof n === 'number' ? n : 1, type: word<EnergyType>(type) }, run: (ctx) => (ctx.hit(d), ctx.inflict(word(c))) }),
  },
  turboEnergize: {
    pattern: re('search your deck for (\\d+) basic energy cards and attach them to your benched pokemon in any way you like\\. shuffle your deck afterward'),
    make: (d, [n], attack) =>
      thenDo(d, (ctx) => {
        if (ctx.me.deck.length && benchedSlots(ctx.me.bench).length) ctx.pend({ kind: 'pickFromDeck', source: attack, filter: 'basicEnergy', count: num(n), optional: true, attach: true, attachOnly: { bench: true } });
      }),
  },
  // Plasma Gale: a Plasma Energy card attached discarded, or nothing.
  plasmaOrNothing: {
    pattern: re("discard a plasma energy attached to @\\. if you can't discard a plasma energy, this attack does nothing"),
    make: (d) => ({
      run(ctx) {
        const card = ctx.attacker.energy.find((e) => lookupCard(ctx.state.cards, e.defId).name === 'Plasma Energy');
        if (!card) return ctx.log('The attack did nothing.');
        ctx.attacker.energy = ctx.attacker.energy.filter((e) => e !== card);
        toDiscard(ctx.me, card);
        ctx.log(`Discarded Plasma Energy from ${ctx.attackerDef.name}.`);
        ctx.hit(d);
      },
    }),
  },
  // Recover: an Energy discarded, then all of its damage healed.
  discardHealAll: { pattern: re('discard an energy attached to @ and heal all damage from @'), make: () => ({ discard: { count: 1 }, run: (ctx) => ctx.heal('all') }) },
  conditionFlipAlso: {
    pattern: re(`the defending pokemon is now ${CONDITION}\\. flip a coin\\. if heads, the defending pokemon is also ${CONDITION}`),
    make: (d, [a, b]) => thenDo(d, (ctx) => (ctx.inflict(word(a)), ctx.flip() && ctx.inflict(word(b)))),
  },
  // Foul Play: one of the Defending Pokémon's attacks, its cost unpaid (as Diamond & Pearl Clefable's Metronome).
  foulPlay: { pattern: re("choose 1 of the defending pokemon's attacks and use it as this attack"), make: (_, __, attack) => copyAttack(attack, { needsEnergy: false, flip: false }) },
  // Fly: tails, nothing; heads, the damage and every effect of attacks on it prevented next turn.
  fly: {
    pattern: re("flip a coin\\. if tails, this attack does nothing\\. if heads, prevent all effects of attacks, including damage, done to @ during your opponent's next turn"),
    make: (d, _, attack) => ({
      run(ctx) {
        if (!ctx.flip()) return ctx.log(`${attack} did nothing.`);
        ctx.hit(d);
        ctx.protect('preventAll');
      },
    }),
  },
  perOwnBenched: { pattern: re('does (\\d+) damage times the number of your benched pokemon'), fits: sameBase(0), make: (_, [each]) => ({ run: (ctx) => void ctx.hit(num(each) * benchedSlots(ctx.me.bench).length) }) },
  // Gyro Ball: the attacker switched first, then the opponent's.
  gyroBall: {
    pattern: re('switch @ with 1 of your benched pokemon\\. then, your opponent switches the defending pokemon with 1 of his or her benched pokemon'),
    make: (d, _, attack) => ({
      choices(s): ChoiceSpec[] {
        const options = benchedSlots(s.ownBench);
        return options.length ? [{ kind: 'ownBench', options, prompt: 'Choose one of your Benched Pokémon to switch with' }] : [];
      },
      run(ctx) {
        ctx.hit(d);
        if (ctx.choices.ownBenchSlot !== undefined) ctx.switchOwn(ctx.choices.ownBenchSlot);
        opponentSwitches(ctx, attack);
      },
    }),
  },
  // Incinerate (before the damage), Gnaw Through (after it): a Pokémon Tool attached to the Defending Pokémon discarded.
  discardDefenderTool: {
    pattern: re('(before doing damage, )?discard a pokemon tool card attached to the defending pokemon'),
    make: (d, [before]) => ({
      // θ Double: with 2 Pokémon Tools on it, the attacking player picks which (pokemonEnergy: a card attached to it).
      choices(s): ChoiceSpec[] {
        const tools = (s.defender.attached ?? []).filter((a) => a.tool).map((a) => a.card);
        return tools.length > 1 ? [{ kind: 'pokemonEnergy', options: tools, prompt: 'Choose the Pokémon Tool to discard from the Defending Pokémon' }] : [];
      },
      run(ctx) {
        const off = () => {
          if ((ctx.defender.attached ?? []).some((a) => a.tool) && ctx.canAffect(ctx.opp, ctx.defender)) discardTool(ctx.state, ctx.opp, ctx.defender, ctx.choices.oppEnergyUid);
        };
        if (before) off();
        ctx.hit(d);
        if (!before) off();
      },
    }),
  },
  // Net Force: each of the player's Pokémon in play with this one's name (any variant: namesMatch).
  perNamed: {
    pattern: re('does (\\d+) damage times the number of @ you have in play'),
    named: true,
    fits: sameBase(0),
    make: (_, [each, name]) => ({ run: (ctx) => void ctx.hit(num(each) * inPlay(ctx.me).filter((p) => namesMatch(inPlayDef(ctx.state.cards, p).name, String(name))).length) }),
  },
  untilTailsMill: {
    pattern: re("flip a coin until you get tails\\. for each heads, discard the top card of your opponent's deck"),
    make: (d) =>
      thenDo(d, (ctx) => {
        const cards = ctx.opp.deck.splice(0, headsUntilTails(ctx));
        toDiscard(ctx.opp, ...cards);
        if (cards.length) ctx.log(`Discarded ${cards.map((c) => lookupCard(ctx.state.cards, c.defId).name).join(', ')} from the top of the opponent's deck.`, ctx.opp.id);
      }),
  },
  // Disconnect: no Item cards from the hand during the opponent's next turn.
  itemLock: {
    pattern: re("your opponent can't play any item cards from his or her hand during his or her next turn"),
    make: (d) =>
      thenDo(d, (ctx) => {
        ctx.opp.noItemCardsUntil = ctx.turn + 1;
        ctx.log("The opponent can't play Item cards during their next turn.", ctx.opp.id);
      }),
  },
  fewerHpMore: {
    pattern: re('if @ has fewer remaining hp than the defending pokemon, this attack does (\\d+) damage plus (\\d+) more damage'),
    fits: sameBase(0),
    make: (_, [base, more]) => bonusIf(num(base), num(more), (ctx) => ctx.attackerDef.hp - ctx.attacker.damage < ctx.defenderDef.hp - ctx.defender.damage),
  },
  // Energy Assist: a basic Energy card from the discard pile onto one of the player's Benched Pokémon.
  assistFromDiscard: {
    pattern: re('attach a basic energy card from your discard pile to 1 of your benched pokemon'),
    make: (d) => ({
      choices: (s): ChoiceSpec[] => {
        const energy = s.ownDiscard.filter((c) => isBasicEnergy(lookupCard(s.cards, c.defId)));
        const bench = benchedSlots(s.ownBench);
        return energy.length && bench.length
          ? [
              { kind: 'ownDiscard', min: 1, max: 1, options: energy, prompt: 'Choose a basic Energy card from your discard pile' },
              { kind: 'ownBench', options: bench, prompt: 'Choose one of your Benched Pokémon to attach it to' },
            ]
          : [];
      },
      run(ctx) {
        ctx.hit(d);
        const card = ctx.me.discard.find((c) => c.uid === ctx.choices.discardUids?.[0]);
        const to = ctx.choices.ownBenchSlot === undefined ? null : ctx.me.bench[ctx.choices.ownBenchSlot];
        if (!card || !to) return;
        ctx.me.discard = ctx.me.discard.filter((c) => c !== card);
        to.energy.push(card);
        ctx.log(`Attached ${lookupCard(ctx.state.cards, card.defId).name} from the discard pile to ${pokemonName(ctx.state, to)}.`);
      },
    }),
  },
  perInPlayAll: {
    pattern: re("does (\\d+) damage times the number of pokemon in play \\(both yours and your opponent's\\)"),
    fits: sameBase(0),
    make: (_, [each]) => ({ run: (ctx) => void ctx.hit(num(each) * (inPlay(ctx.me).length + inPlay(ctx.opp).length)) }),
  },
  // Tag Draw: the partner anywhere on the player's Bench.
  tagDraw: {
    pattern: re('shuffle your hand into your deck\\. then, draw (\\d+) cards\\. if ([a-z]+) is on your bench, draw (\\d+) more cards'),
    make: (d, [n, partner, more]) =>
      thenDo(d, (ctx) => {
        ctx.me.deck.push(...ctx.me.hand.splice(0));
        [ctx.me.deck, ctx.state.rngState] = shuffle(ctx.me.deck, ctx.state.rngState);
        ctx.log('Shuffled their hand into their deck.');
        const tagged = ctx.me.bench.some((p) => p && fold(inPlayDef(ctx.state.cards, p).name) === partner);
        ctx.draw(num(n) + (tagged ? num(more) : 0));
      }),
  },
  perPrizeTaken: {
    pattern: re('does (\\d+) damage times the number of prize cards you have taken'),
    fits: sameBase(0),
    make: (_, [each]) => ({ run: (ctx) => void ctx.hit(num(each) * Math.max(0, PRIZE_COUNT - ctx.me.prizes.length)) }),
  },
  perTypeInPlay: {
    pattern: re(`does (\\d+) damage times the number of ${TYPE} pokemon you have in play`),
    fits: sameBase(0),
    make: (_, [each, type]) => ({ run: (ctx) => void ctx.hit(num(each) * inPlay(ctx.me).filter((p) => hasType(inPlayDef(ctx.state.cards, p), word(type))).length) }),
  },
  specialEnergyMore: {
    pattern: re('if @ has any special energy attached to it, this attack does (\\d+) damage plus (\\d+) more damage'),
    fits: sameBase(0),
    make: (_, [base, more]) => bonusIf(num(base), num(more), (ctx) => ctx.attacker.energy.some((e) => isSpecialEnergy(ctx.state.cards, e))),
  },
  bothHeadsMore: {
    pattern: re('flip 2 coins\\. if both of them are heads, this attack does (\\d+) damage plus (\\d+) more damage'),
    fits: sameBase(0),
    make: (_, [base, more]) => ({ run: (ctx) => void ctx.hit(num(base) + (ctx.flips(2) === 2 ? num(more) : 0)) }),
  },
  bothTailsNothing: {
    pattern: re('flip 2 coins\\. if both of them are tails, this attack does nothing'),
    make: (d) => ({ run: (ctx) => (ctx.flips(2) === 0 ? ctx.log('The attack did nothing.') : void ctx.hit(d)) }),
  },
  perOppEnergyAll: {
    pattern: re("does (\\d+) damage times the amount of energy attached to all of your opponent's pokemon"),
    fits: sameBase(0),
    make: (_, [each]) => ({ run: (ctx) => void ctx.hit(num(each) * inPlay(ctx.opp).reduce((n, p) => n + energyAmount(ctx, p), 0)) }),
  },
  perOppBenchedMore: {
    pattern: re("does (\\d+) damage plus (\\d+) more damage for each of your opponent's benched pokemon"),
    fits: sameBase(0),
    make: (_, [base, more]) => ({ run: (ctx) => void ctx.hit(num(base) + num(more) * benchedSlots(ctx.opp.bench).length) }),
  },
  // Devolution Punch: the highest Stage Evolution card into the opponent's hand (devolvable: never a Pokémon LV.X's own level).
  devolveToHand: {
    pattern: re("devolve the defending pokemon and put the highest stage evolution card on it into your opponent's hand"),
    make: (d) =>
      thenDo(d, (ctx) => {
        const p = ctx.opp.active;
        if (p && devolvable(ctx.state.cards, p) && ctx.canAffect(ctx.opp, p)) ctx.opp.hand.push(devolve(ctx, ctx.opp, p));
      }),
  },
  attachTypedFromDiscard: {
    pattern: re(`attach (\\d+) ${TYPE} energy cards from your discard pile to @`),
    make: (d, [n, type]) =>
      thenDo(d, (ctx) => {
        for (let i = 0; i < num(n); i++) attachFromDiscard(ctx, discardMatch(ctx, String(type)));
      }),
  },
  flipLure: {
    pattern: re("flip a coin\\. if heads, switch 1 of your opponent's benched pokemon with the defending pokemon"),
    make: (d) => ({
      choices: lure.choices,
      run(ctx) {
        ctx.hit(d);
        if (ctx.flip() && ctx.choices.benchSlot !== undefined) ctx.switchDefender(ctx.choices.benchSlot);
      },
    }),
  },
  flipShuffleRandom: {
    pattern: re("flip a coin\\. if heads, choose a random card from your opponent's hand\\. your opponent reveals that card and shuffles it into his or her deck"),
    make: (d) => thenDo(d, (ctx) => ctx.flip() && shuffleRandomIntoDeck(ctx)),
  },
  discardSpecialDefender: {
    pattern: re('discard a special energy attached to the defending pokemon'),
    make: (d) => ({
      choices: (s): ChoiceSpec[] => {
        const options = s.defender.energy.filter((e) => isSpecialEnergy(s.cards, e));
        return options.length ? [{ kind: 'defenderEnergy', options, prompt: 'Choose a Special Energy card to discard from the Defending Pokémon' }] : [];
      },
      run(ctx) {
        ctx.hit(d);
        if (ctx.choices.defenderEnergyUid) ctx.discardDefenderEnergy(ctx.choices.defenderEnergyUid);
      },
    }),
  },
};

/** A type as the XY series' wordings name it: the older ones and Fairy. */
const XY_TYPE = '(grass|fire|water|lightning|psychic|fighting|darkness|metal|fairy)';

/** What "search your deck for … , reveal it(them), and put it(them) into your hand" names, as a deck search (XY wordings); null for one it doesn't know. */
function xySearchFilter(what: string): DeckSearch | null {
  const typedPokemon = new RegExp(`^an? ${XY_TYPE} pokemon$|^${XY_TYPE} pokemon$`).exec(what);
  if (typedPokemon) return { filter: 'pokemonType', type: (typedPokemon[1] ?? typedPokemon[2]) as EnergyType };
  const typedEnergy = new RegExp(`^an? ${XY_TYPE} energy card$|^${XY_TYPE} energy cards$`).exec(what);
  if (typedEnergy) return { filter: 'typedEnergy', type: (typedEnergy[1] ?? typedEnergy[2]) as EnergyType };
  const plural: Record<string, DeckSearch['filter']> = { 'supporter cards': 'supporter', 'basic energy cards': 'basicEnergy', pokemon: 'pokemon', 'basic pokemon': 'basic', 'special energy cards': 'specialEnergy' };
  return searchFilter(what) ?? (plural[what] ? { filter: plural[what]! } : null);
}

/** Its own Pokémon with this name (lower case, as the wording has it) on its player's Bench. */
const benchedNamed = (ctx: AttackContext, name: string) => ctx.me.bench.some((p) => p && fold(inPlayDef(ctx.state.cards, p).name) === name);

/**
 * The XY series' recurring wordings (matched on XY series cards only: `xy`), in their own words: "your opponent's Active
 * Pokémon" is the Defending Pokémon, as the older wordings' (agreed). From the text: "Energy attached" counts the Energy
 * provided (as the older wordings); "a [type] Energy card" is basic or Special (energyCardOf, typedEnergy); "both Active
 * Pokémon" are the Defending Pokémon, then the attacker; the attacking player picks every Pokémon and card the wording
 * leaves to "you", before the attack where the board shows it, after it where the deck does.
 */
const XY_TEMPLATES: Record<string, AttackTemplate> = {
  // Full Metal Impact: "Discard 2 Metal Energy attached to this Pokémon" is an amount of Energy, not cards (the user's,
  // 2026-12-13, after Dual Blizzard: a Double Aqua Energy alone is 2 Water); the older sets' discardTypedBW counts cards.
  discardTypedAmountXY: {
    pattern: re(`discard (an?|\\d+) ${XY_TYPE} energy attached to @`),
    make: (d, [n, type]) => ({ discard: { count: typeof n === 'number' ? n : 1, type: word<EnergyType>(type), amount: true }, run: (ctx) => void ctx.hit(d) }),
  },
  // Royal Flare, Dragon Ascent: "Discard 2 Energy attached to this Pokémon" is an amount too (Double Colorless Energy 2, the user's).
  discardAnyAmountXY: {
    pattern: re('discard (an|\\d+) energy attached to @'),
    make: (d, [n]) => ({ discard: { count: n === 'an' ? 1 : num(n), amount: true }, run: (ctx) => void ctx.hit(d) }),
  },
  // Hydro Pump, Wonder Blast: "more for each [type] Energy attached to this Pokémon" counts the Energy of that type
  // provided (Rainbow Energy too), not the cards (the user's, 2026-12-13; the older sets' perTypedMore counts cards).
  perTypedProvidedMoreXY: {
    pattern: re(`does (\\d+) damage plus (\\d+) more damage for each ${TYPE} energy attached to @`),
    fits: sameBase(0),
    make: (_, [base, more, type]) => ({ run: (ctx) => void ctx.hit(num(base) + num(more) * energyPool(ctx.attacker, ctx.state.cards).filter((e) => counts(e, word(type))).length) }),
  },
  stadiumMoreXY: {
    pattern: re('if there is any stadium card in play, this attack does (\\d+) more damage'),
    make: (d, [more]) => bonusIf(d, num(more), (ctx) => !!stadiumInPlay(ctx.state)),
  },
  defenderToolMore: {
    pattern: re("if your opponent's active pokemon has a pokemon tool card attached to it, this attack does (\\d+) more damage"),
    make: (d, [more]) => bonusIf(d, num(more), (ctx) => (ctx.defender.attached ?? []).some((a) => a.tool)),
  },
  defenderTypeMore: {
    pattern: re(`if your opponent's active pokemon is an? ${XY_TYPE} pokemon, this attack does (\\d+) more damage`),
    make: (d, [type, more]) => bonusIf(d, num(more), (ctx) => hasType(ctx.defenderDef, word(type))),
  },
  benchedNamedMore: {
    pattern: re("if ([a-z.' -]+) is on your bench, this attack does (\\d+) more damage"),
    make: (d, [name, more]) => bonusIf(d, num(more), (ctx) => benchedNamed(ctx, String(name))),
  },
  sameEnergyMore: {
    pattern: re("if @ and your opponent's active pokemon have the same amount of energy attached to them, this attack does (\\d+) more damage"),
    make: (d, [more]) => bonusIf(d, num(more), (ctx) => energyAmount(ctx, ctx.attacker) === energyAmount(ctx, ctx.defender)),
  },
  // Evil Ball: each Energy attached to either Active Pokémon (Energy provided).
  bothActivesEnergyMore: {
    pattern: re('this attack does (\\d+) more damage times the amount of energy attached to both active pokemon'),
    make: (d, [more]) => ({ run: (ctx) => void ctx.hit(d + num(more) * (energyAmount(ctx, ctx.attacker) + energyAmount(ctx, ctx.defender))) }),
  },
  bothActivesEnergyTimes: {
    pattern: re('this attack does (\\d+) damage times the amount of energy attached to both active pokemon'),
    fits: sameBase(0),
    make: (_, [each]) => ({ run: (ctx) => void ctx.hit(num(each) * (energyAmount(ctx, ctx.attacker) + energyAmount(ctx, ctx.defender))) }),
  },
  typedEnergyTimes: {
    pattern: re(`this attack does (\\d+) damage times the amount of ${XY_TYPE} energy attached to @`),
    fits: sameBase(0),
    make: (_, [each, type]) => ({ run: (ctx) => void ctx.hit(num(each) * energyPool(ctx.attacker, ctx.state.cards).filter((e) => counts(e, word(type))).length) }),
  },
  handTimes: {
    pattern: re('this attack does (\\d+) damage times the number of cards in your hand'),
    fits: sameBase(0),
    make: (_, [each]) => ({ run: (ctx) => void ctx.hit(num(each) * ctx.me.hand.length) }),
  },
  // Colorful Wind: the types of the basic Energy cards attached.
  basicTypesMore: {
    pattern: re('this attack does (\\d+) more damage for each different type of basic energy attached to @'),
    make: (d, [more]) => ({
      run(ctx) {
        const types = new Set(ctx.attacker.energy.flatMap((e) => {
          const c = lookupCard(ctx.state.cards, e.defId);
          return !e.provides && isBasicEnergy(c) && c.kind === 'energy' ? [c.energyType] : [];
        }));
        ctx.hit(d + num(more) * types.size);
      },
    }),
  },
  flipPerCounterTimes: {
    pattern: re('flip a coin for each damage counter on @\\. this attack does (\\d+) damage times the number of heads'),
    fits: sameBase(0),
    make: (_, [each]) => ({ run: (ctx) => void ctx.hit(num(each) * ctx.flips(counters(ctx.attacker))) }),
  },
  // Rock Blast: a coin for each Energy card of the type attached (as flipPerTypedMore).
  flipPerTypedTimes: {
    pattern: re(`flip a coin for each ${XY_TYPE} energy attached to @\\. this attack does (\\d+) damage times the number of heads`),
    fits: sameBase(1),
    make: (_, [type, each]) => ({ run: (ctx) => void ctx.hit(num(each) * ctx.flips(typedCount(ctx, ctx.attacker, word(type)))) }),
  },
  // Electron Crush: an Energy card attached may be discarded (asked first) for more damage.
  mayDiscardMore: {
    pattern: re('you may discard an energy attached to @\\. if you do, this attack does (\\d+) more damage'),
    make: (d, [more]) => ({
      choices: (s): ChoiceSpec[] => {
        const own = s.attacker.energy.filter((e) => !e.provides);
        return own.length ? [{ kind: 'ownEnergyUpTo', max: 1, options: own, prompt: `You may choose an Energy card to discard for ${num(more)} more damage` }] : [];
      },
      run(ctx) {
        const card = ctx.attacker.energy.find((e) => ctx.choices.energyUids?.includes(e.uid));
        if (card) discardOwn(ctx, [card]);
        ctx.hit(card ? d + num(more) : d);
      },
    }),
  },
  tailsNoAttackNext: {
    pattern: re("flip a coin\\. if tails, @ can't attack during your next turn"),
    make: (d) => thenDo(d, (ctx) => !ctx.flip() && restNextTurn(ctx)),
  },
  tailsDiscardEnergy: {
    pattern: re('flip a coin\\. if tails, discard (\\d+) energy attached to @'),
    // An amount of Energy (the user's: Double Colorless Energy is 2).
    make: (d, [n], attack) => thenDo(d, (ctx) => !ctx.flip() && discardOwnEnergy(ctx, num(n), attack, undefined, true)),
  },
  // Joust: every Pokémon Tool on it, before the damage (unless the attack can't affect it).
  discardDefenderToolsFirst: {
    pattern: re("before doing damage, discard all pokemon tool cards attached to your opponent's active pokemon"),
    make: (d) => ({
      run(ctx) {
        if ((ctx.defender.attached ?? []).some((a) => a.tool) && ctx.canAffect(ctx.opp, ctx.defender)) {
          while ((ctx.defender.attached ?? []).some((a) => a.tool)) discardTool(ctx.state, ctx.opp, ctx.defender);
        }
        ctx.hit(d);
      },
    }),
  },
  discardStadium: {
    pattern: re('discard any stadium card in play'),
    make: (d) => thenDo(d, (ctx) => stadiumInPlay(ctx.state) && retireStadium(ctx.state)),
  },
  // Its player picks the Pokémon that comes in, once the attack is done (as Whirlwind); asked first whether to.
  mayOpponentSwitch: {
    pattern: re('you may have your opponent switch his or her active pokemon with 1 of his or her benched pokemon'),
    make: (d, _, attack) => ({
      choices: (s): ChoiceSpec[] => (s.opponentBench.some(Boolean) ? [{ kind: 'boost', options: [true, false], prompt: `${attack}: have your opponent switch their Active Pokémon?` }] : []),
      run(ctx) {
        ctx.hit(d);
        if (ctx.choices.boost) opponentSwitches(ctx, attack);
      },
    }),
  },
  lureXY: {
    pattern: re("switch 1 of your opponent's benched pokemon with your opponent's active pokemon"),
    fits: (d) => d === 0,
    make: () => lure,
  },
  flipSwitchSelf: {
    pattern: re('flip a coin\\. if heads, switch @ with 1 of your benched pokemon'),
    make: (d) => ({
      choices: (s): ChoiceSpec[] => {
        const options = benchedSlots(s.ownBench);
        return options.length ? [{ kind: 'ownBench', options, prompt: 'Choose one of your Benched Pokémon to switch with (if heads)' }] : [];
      },
      run(ctx) {
        ctx.hit(d);
        const slot = ctx.choices.ownBenchSlot;
        if (ctx.flip() && slot !== undefined && ctx.me.bench[slot]) ctx.switchOwn(slot);
      },
    }),
  },
  // Y Cyclone: as moveEnergyToBench.
  moveEnergyFromXY: {
    pattern: re('move an energy from @ to 1 of your benched pokemon'),
    make: (d, args, attack) => DP_TEMPLATES_2.moveEnergyToBench!.make(d, args, attack),
  },
  returnSelfXY: {
    pattern: re('return @ and all cards attached to it to your hand'),
    make: (d) => thenDo(d, (ctx) => ctx.after(() => returnSelf(ctx))),
  },
  damageOwnBench: {
    pattern: re(`this attack does (\\d+) damage to 1 of your benched pokemon\\.${BENCH_RULE}`),
    make: (d, [amount]) => ({
      choices: (s): ChoiceSpec[] => {
        const options = benchedSlots(s.ownBench);
        return options.length ? [{ kind: 'ownBench', options, prompt: `Choose one of your Benched Pokémon to do ${num(amount)} damage to` }] : [];
      },
      run(ctx) {
        ctx.hit(d);
        const slot = ctx.choices.ownBenchSlot;
        if (slot !== undefined && ctx.me.bench[slot]) ctx.damageBenched(ctx.me, slot, num(amount));
      },
    }),
  },
  // The Energy discarded, then the damage to the Pokémon chosen (as Lightning Crash).
  discardSnipeXY: {
    pattern: re(`discard (an|\\d+) energy attached to @\\. this attack does (\\d+) damage to 1 of your opponent's pokemon\\.${BENCH_RULE}`),
    fits: (d) => d === 0,
    make: (_, [n, amount]) => ({ ...snipe(num(amount), false), discard: { count: n === 'an' ? 1 : num(n), amount: true } }),
  },
  putCountersDefender: {
    pattern: re("put (\\d+) damage counters? on your opponent's active pokemon"),
    make: (d, [n]) => thenDo(d, (ctx) => putCounters(ctx, ctx.opp, ctx.defender, num(n))),
  },
  putCountersEach: {
    pattern: re("put (\\d+) damage counters? on each of your opponent's pokemon"),
    make: (d, [n]) => thenDo(d, (ctx) => inPlay(ctx.opp).forEach((p) => putCounters(ctx, ctx.opp, p, num(n)))),
  },
  conditionNoRetreatXY: {
    pattern: re(`your opponent's active pokemon is now ${CONDITION}\\. that pokemon can't retreat during your opponent's next turn`),
    make: (d, [c]) => thenDo(d, (ctx) => (ctx.inflict(word(c)), noRetreatNow(ctx))),
  },
  flipConditionDiscardXY: {
    pattern: re(`flip a coin\\. if heads, your opponent's active pokemon is now ${CONDITION} and discard an energy attached to that pokemon`),
    make: (d, args, attack) => DP_TEMPLATES.flipConditionDiscard!.make(d, args, attack),
  },
  bothActivesCondition: {
    pattern: re('both active pokemon are now (asleep|confused)'),
    make: (d, [c]) => thenDo(d, (ctx) => (ctx.inflict(word(c)), c === 'asleep' ? ctx.sleepSelf() : ctx.confuseSelf())),
  },
  randomToDeckXY: {
    pattern: re("choose a random card from your opponent's hand\\. your opponent reveals that card and shuffles it into his or her deck"),
    make: (d) => thenDo(d, shuffleRandomIntoDeck),
  },
  healOwnBenched: {
    pattern: re('heal (\\d+) damage from 1 of your benched pokemon'),
    make: (d, [n]) => ({
      choices: (s): ChoiceSpec[] => {
        const options = benchedSlots(s.ownBench).filter((i) => s.ownBench[i]!.damage > 0);
        return options.length ? [{ kind: 'ownBench', options, prompt: `Choose one of your Benched Pokémon to heal ${num(n)} damage from` }] : [];
      },
      run(ctx) {
        ctx.hit(d);
        const p = ctx.choices.ownBenchSlot === undefined ? null : ctx.me.bench[ctx.choices.ownBenchSlot];
        if (p) healUpTo(ctx, ctx.me, p, num(n));
      },
    }),
  },
  healCureSelf: {
    pattern: re('heal (\\d+) damage and remove all special conditions from @'),
    make: (d, [n]) =>
      thenDo(d, (ctx) => {
        healUpTo(ctx, ctx.me, ctx.attacker, num(n));
        clearSpecialConditions(ctx.attacker);
        ctx.log(`${ctx.attackerDef.name} has no Special Conditions.`);
      }),
  },
  healSleepSelf: {
    pattern: re('heal (\\d+) damage from @\\. @ is now asleep'),
    make: (d, [n]) => thenDo(d, (ctx) => (healUpTo(ctx, ctx.me, ctx.attacker, num(n)), ctx.sleepSelf())),
  },
  // Recover (Starmie): "heal all damage from it".
  discardHealAllXY: {
    pattern: re('discard an energy attached to @ and heal all damage from it'),
    make: () => ({ discard: { count: 1 }, run: (ctx) => ctx.heal('all') }),
  },
  // A card of the type from the discard pile onto one of the player's Benched Pokémon (both picked before the attack).
  attachTypedToBench: {
    pattern: re(`attach an? ${XY_TYPE} energy card from your discard pile to 1 of your benched pokemon`),
    make: (d, [type]) => ({
      choices: (s): ChoiceSpec[] => {
        const energy = s.ownDiscard.filter((c) => lookupCard(s.cards, c.defId).kind === 'energy' && energyCardOf(s.cards, c, word(type)));
        const bench = benchedSlots(s.ownBench);
        return energy.length && bench.length
          ? [
              { kind: 'ownDiscard', min: 1, max: 1, options: energy, prompt: `Choose a ${word<string>(type)} Energy card from your discard pile` },
              { kind: 'ownBench', options: bench, prompt: 'Choose one of your Benched Pokémon to attach it to' },
            ]
          : [];
      },
      run(ctx) {
        ctx.hit(d);
        const card = ctx.me.discard.find((c) => c.uid === ctx.choices.discardUids?.[0]);
        const to = ctx.choices.ownBenchSlot === undefined ? null : ctx.me.bench[ctx.choices.ownBenchSlot];
        if (!card || !to) return;
        ctx.me.discard = ctx.me.discard.filter((c) => c !== card);
        to.energy.push(card);
        ctx.log(`Attached ${lookupCard(ctx.state.cards, card.defId).name} from the discard pile to ${pokemonName(ctx.state, to)}.`);
      },
    }),
  },
  // "Search your deck for a Supporter card, reveal it, and put it into your hand" (and "up to 2 … cards, reveal them"), on heads when it says so.
  searchRevealXY: {
    pattern: re('(flip a coin\\. if heads, )?search your deck for (?:up to (\\d+) )?([a-z ]+?), reveal (?:it|them), and put (?:it|them) into your hand\\. shuffle your deck afterward'),
    fits: (_, args) => !!xySearchFilter(String(args.find((a) => typeof a === 'string' && !a.startsWith('flip')))),
    make: (d, args, attack) => {
      const flip = args.some((a) => typeof a === 'string' && a.startsWith('flip'));
      const count = args.find((a) => typeof a === 'number');
      const what = xySearchFilter(String(args.find((a) => typeof a === 'string' && !a.startsWith('flip'))))!;
      return thenDo(d, (ctx) => {
        if (flip && !ctx.flip()) return;
        if (ctx.me.deck.length) ctx.pend({ kind: 'pickFromDeck', source: attack, ...what, reveal: true, optional: true, ...(count !== undefined && { count: num(count) }) });
      });
    },
  },
  // Energy Glide: a card of the type from the deck onto it; if one was, it switches with a Benched Pokémon (thenSwitchIn).
  searchAttachSwitch: {
    pattern: re(`search your deck for an? ${XY_TYPE} energy card and attach it to @\\. shuffle your deck afterward\\. if you attached energy in this way, switch @ with 1 of your benched pokemon`),
    make: (d, [type], attack) =>
      thenDo(d, (ctx) => {
        if (ctx.me.deck.length) ctx.pend({ kind: 'pickFromDeck', source: attack, filter: 'typedEnergy', type: word(type), optional: true, attachToActive: true, thenSwitchIn: true });
      }),
  },
  // Stormy Seas: a card of the type from the deck onto it for each heads before the first tails (fewer if the deck has fewer).
  headsSearchAttachXY: {
    pattern: re(`flip a coin until you get tails\\. for each heads, search your deck for an? ${XY_TYPE} energy card and attach it to @\\. shuffle your deck afterward`),
    make: (d, [type], attack) =>
      thenDo(d, (ctx) => {
        const heads = headsUntilTails(ctx);
        if (heads && ctx.me.deck.length) ctx.pend({ kind: 'pickFromDeck', source: attack, filter: 'typedEnergy', type: word(type), optional: true, attachToActive: true, count: heads });
      }),
  },
  // Geomancy: a card of the type from the deck onto each of the Benched Pokémon chosen (different ones), one search each.
  benchEachSearchAttach: {
    pattern: re(`choose (\\d+) of your benched pokemon\\. for each of those pokemon, search your deck for an? ${XY_TYPE} energy card and attach it to that pokemon\\. shuffle your deck afterward`),
    fits: (_, [n]) => n === 2,
    make: (d, [, type], attack) => ({
      choices(s, c): ChoiceSpec[] {
        const bench = benchedSlots(s.ownBench);
        if (!bench.length) return [];
        const first: ChoiceSpec = { kind: 'ownBench', options: bench, prompt: `${attack}: choose one of your Benched Pokémon` };
        const rest = bench.filter((i) => i !== c.ownBenchSlot);
        return c.ownBenchSlot === undefined || !rest.length ? [first] : [first, { kind: 'ownPokemonTo', options: rest, prompt: `${attack}: choose another of your Benched Pokémon` }];
      },
      run(ctx) {
        ctx.hit(d);
        const slots = [ctx.choices.ownBenchSlot, ctx.choices.ownTo].filter((t): t is number => typeof t === 'number' && !!ctx.me.bench[t]);
        if (!ctx.me.deck.length) return;
        for (const slot of new Set(slots)) askAfter(ctx, { kind: 'pickFromDeck', source: attack, filter: 'typedEnergy', type: word(type), optional: true, attachTo: slot });
      },
    }),
  },
  attachBasicsToBench: {
    pattern: re('attach (\\d+) basic energy cards from your discard pile to 1 of your benched pokemon'),
    make: (d, [n]) => ({
      choices: (s): ChoiceSpec[] => {
        const energy = s.ownDiscard.filter((c) => isBasicEnergy(lookupCard(s.cards, c.defId)));
        const bench = benchedSlots(s.ownBench);
        const max = Math.min(num(n), energy.length);
        return max && bench.length
          ? [
              { kind: 'ownDiscard', min: max, max, options: energy, prompt: `Choose ${max} basic Energy card${max === 1 ? '' : 's'} from your discard pile` },
              { kind: 'ownBench', options: bench, prompt: 'Choose one of your Benched Pokémon to attach them to' },
            ]
          : [];
      },
      run(ctx) {
        ctx.hit(d);
        const cards = ctx.me.discard.filter((c) => ctx.choices.discardUids?.includes(c.uid));
        const to = ctx.choices.ownBenchSlot === undefined ? null : ctx.me.bench[ctx.choices.ownBenchSlot];
        if (!cards.length || !to) return;
        ctx.me.discard = ctx.me.discard.filter((c) => !cards.includes(c));
        to.energy.push(...cards);
        ctx.log(`Attached ${cards.map((c) => lookupCard(ctx.state.cards, c.defId).name).join(', ')} from the discard pile to ${pokemonName(ctx.state, to)}.`);
      },
    }),
  },
  shuffleHandDraw: {
    pattern: re('shuffle your hand into your deck\\. then, draw (\\d+) cards'),
    make: (d, [n]) =>
      thenDo(d, (ctx) => {
        ctx.me.deck.push(...ctx.me.hand.splice(0));
        [ctx.me.deck, ctx.state.rngState] = shuffle(ctx.me.deck, ctx.state.rngState);
        ctx.log('Shuffled their hand into their deck.');
        ctx.draw(num(n));
      }),
  },
  discardTopOwn: {
    pattern: re('discard the top card of your deck'),
    make: (d) =>
      thenDo(d, (ctx) => {
        const cards = ctx.me.deck.splice(0, 1);
        toDiscard(ctx.me, ...cards);
        if (cards.length) ctx.log(`Discarded ${lookupCard(ctx.state.cards, cards[0]!.defId).name} from the top of the deck.`);
      }),
  },
  // Dig Out: the top card of the deck discarded; an Energy card of the type goes onto it instead.
  digOutTyped: {
    pattern: re(`discard the top card of your deck\\. if that card is an? ${XY_TYPE} energy card, attach it to @`),
    make: (d, [type]) =>
      thenDo(d, (ctx) => {
        const [card] = ctx.me.deck.splice(0, 1);
        if (!card) return;
        const name = lookupCard(ctx.state.cards, card.defId).name;
        if (lookupCard(ctx.state.cards, card.defId).kind === 'energy' && energyCardOf(ctx.state.cards, card, word(type)) && ctx.me.active === ctx.attacker) {
          ctx.attacker.energy.push(card);
          ctx.log(`Discarded the top card of the deck: ${name}, attached to ${ctx.attackerDef.name}.`);
        } else {
          toDiscard(ctx.me, card);
          ctx.log(`Discarded ${name} from the top of the deck.`);
        }
      }),
  },
  // Mine: the top card of the opponent's deck shown to the player, who then may have it shuffled (lookOppDeck's `mayShuffle`).
  mineXY: {
    pattern: re("look at the top card of your opponent's deck\\. then, you may have your opponent shuffle his or her deck"),
    make: (d, _, attack) => thenDo(d, (ctx) => ctx.opp.deck.length && ctx.pend({ kind: 'lookOppDeck', source: attack, count: 1, mayShuffle: 'look' })),
  },
  // Whiplash, Hyper Whirlpool: coins until tails, an Energy card off the Defending Pokémon for each heads (the player's picks when they differ).
  untilTailsDiscardEnergyXY: {
    pattern: re('flip a coin until you get tails\\. for each heads, discard an energy attached to the defending pokemon'),
    make: (d, _, attack) => thenDo(d, (ctx) => removeDefenderEnergy(ctx, headsUntilTails(ctx), attack)),
  },
  // Thorough Crunch, Twin Grapple: N coins, an Energy card off the Defending Pokémon for each heads (the player's picks when they differ).
  flipsDiscardEnergyXY: {
    pattern: re('flip (\\d+) coins\\. for each heads, discard an energy attached to the defending pokemon'),
    make: (d, [coins], attack) => thenDo(d, (ctx) => removeDefenderEnergy(ctx, ctx.flips(num(coins)), attack)),
  },
  // Grenade Hammer: damage to N of the player's own Benched Pokémon (their pick, ownBenchMany; all of them, with no question,
  // when they have N or fewer). "1 of your Benched Pokémon" (Raging Thunder, Overhead Throw) is the older damageOwnBench.
  ownBenchManyXY: {
    pattern: re(`this attack does (\\d+) damage to (\\d+|1) of your benched pokemon\\.${BENCH_RULE}`),
    make: (d, [amount, n]) => ({
      choices(s): ChoiceSpec[] {
        const options = benchedSlots(s.ownBench);
        return options.length ? [{ kind: 'ownBenchMany', count: num(n), options, prompt: `Choose ${num(n)} of your Benched Pokémon to do ${num(amount)} damage to` }] : [];
      },
      run(ctx) {
        ctx.hit(d);
        for (const slot of new Set(ctx.choices.ownBenchSlots ?? [])) if (ctx.me.bench[slot]) ctx.damageBenched(ctx.me, slot, num(amount));
      },
    }),
  },
  // Corkscrew Smash, Intelligence Gathering: the player may draw until their hand has N cards (asked before the attack).
  mayDrawUntilXY: {
    pattern: re('you may draw cards until you have (\\d+) cards in your hand'),
    make: (d, [n], attack) => ({
      choices: (s): ChoiceSpec[] => ((s.ownHand?.length ?? 0) < num(n) ? [{ kind: 'boost', options: [true, false], prompt: `${attack}: draw cards until you have ${num(n)} cards in your hand?` }] : []),
      run(ctx) {
        ctx.hit(d);
        if (ctx.choices.boost) ctx.draw(Math.max(0, num(n) - ctx.me.hand.length));
      },
    }),
  },
  // Fang Snipe, Stressful Eye: the opponent's hand shown, a Trainer card in it (the player's pick) discarded.
  oppHandTrainerDiscardXY: {
    pattern: re('your opponent reveals his or her hand\\. discard a trainer card you find there'),
    make: (d, _, attack) => thenDo(d, (ctx) => ctx.opp.hand.length && ctx.pend({ kind: 'oppHandTrainer', source: attack, place: 'discard' })),
  },
  // Brilliant Search, Aero Blitz: up to N cards from the deck into the hand.
  searchCardsXY: {
    pattern: re('search your deck for up to (\\d+) cards and put them into your hand\\. shuffle your deck afterward'),
    make: (d, [count], attack) => thenDo(d, (ctx) => ctx.me.deck.length && ctx.pend({ kind: 'pickFromDeck', source: attack, filter: 'any', count: num(count), optional: true })),
  },
  // Revival, Head Walking: a Basic Pokémon from the opponent's discard pile (the player's pick) onto their Bench, then damage
  // counters on it; nothing with their Bench full.
  oppDiscardToBenchXY: {
    pattern: re("put a basic pokemon from your opponent's discard pile onto his or her bench(?:\\. then, put (\\d+) damage counters on that pokemon)?"),
    make: (d, [counters]) => ({
      choices(s): ChoiceSpec[] {
        const options = (s.opponentDiscard ?? []).filter((c) => isBasicPokemon(lookupCard(s.cards, c.defId)));
        return options.length && openBenchSlot({ bench: s.opponentBench, benchLimit: s.opponentBenchLimit }, s.cards, s.stadium) >= 0 ? [{ kind: 'oppDiscard', options, prompt: "Choose a Basic Pokémon from your opponent's discard pile to put onto their Bench" }] : [];
      },
      run(ctx) {
        if (d) ctx.hit(d);
        const card = ctx.opp.discard.find((c) => c.uid === ctx.choices.oppDiscardUid && isBasicPokemon(lookupCard(ctx.state.cards, c.defId)));
        const slot = openBenchSlot(ctx.opp, ctx.state.cards, activeStadium(ctx.state)?.card);
        if (!card || slot < 0) return;
        ctx.opp.discard = ctx.opp.discard.filter((c) => c !== card);
        const p = newInPlay(card, ctx.turn);
        ctx.opp.bench[slot] = p;
        ctx.log(`Put ${lookupCard(ctx.state.cards, card.defId).name} from the discard pile onto the Bench.`, ctx.opp.id);
        if (counters !== undefined) putCounters(ctx, ctx.opp, p, num(counters));
      },
    }),
  },
  // Leaf Storm, Diamond Storm: each of the player's Pokémon of the type (the attacker too) healed, after the damage.
  healTypeEachXY: {
    pattern: re(`heal (\\d+) damage from each of your ${XY_TYPE} pokemon`),
    make: (d, [amount, type]) =>
      thenDo(d, (ctx) => {
        for (const p of inPlay(ctx.me)) {
          if (!p.damage || !hasType(inPlayDef(ctx.state.cards, p), word(type))) continue;
          const healed = Math.min(num(amount), p.damage);
          p.damage -= healed;
          ctx.log(`Healed ${healed} damage from ${pokemonName(ctx.state, p)}.`);
        }
      }),
  },
  // Light Pulse: the opponent's attacks do nothing to it but damage, through their next turn (as Light Wave: `effectProof`).
  effectProofNextXY: {
    pattern: re("prevent all effects of your opponent's attacks, except damage, done to @ during your opponent's next turn"),
    make: (d) =>
      thenDo(d, (ctx) => {
        (ctx.attacker.effects ??= {}).effectProof = ctx.turn + 1;
        ctx.log(`Attacks' effects other than damage don't affect ${ctx.attackerDef.name} during your opponent's next turn.`);
      }),
  },
  // Submission Hold, Cross Slicer: no Energy from the hand onto the Defending Pokémon through the opponent's next turn (as Freeze Lock: `noEnergy`).
  noEnergyNextXY: {
    pattern: re("your opponent can't attach energy from his or her hand to the defending pokemon during his or her next turn"),
    make: (d) =>
      thenDo(d, (ctx) =>
        ctx.affectDefender((e) => {
          e.noEnergy = ctx.turn + 1;
          ctx.log(`Energy cards can't be attached to ${ctx.defenderDef.name} from the hand next turn.`, ctx.opp.id);
        }),
      ),
  },
  // B Cancel, Time Freeze: no Pokémon from the hand evolving the Defending Pokémon through the opponent's next turn (`noEvolve`, as Primal Breath).
  noEvolveNextXY: {
    pattern: re("your opponent can't play any pokemon from his or her hand to evolve the defending pokemon during his or her next turn"),
    make: (d) =>
      thenDo(d, (ctx) =>
        ctx.affectDefender((e) => {
          e.noEvolve = ctx.turn + 1;
          ctx.log(`${ctx.defenderDef.name} can't be evolved from the hand next turn.`, ctx.opp.id);
        }),
      ),
  },
  // Parabolic Spark, Explosive Jet: any Energy cards providing the type, from any of the player's Pokémon (their pick, asked
  // first), discarded; the damage for each card.
  discardTypedAnyTimesXY: {
    pattern: re(`discard as many ${XY_TYPE} energy attached to your pokemon as you like\\. this attack does (\\d+) damage times the number of energy cards you discarded`),
    fits: sameBase(1),
    make: (_, [type, each], attack) => discardTypedAny(word(type), num(each), attack, false),
  },
  // Rock Stomp, Dark Burn: as Parabolic Spark, the damage for each Energy of the type the cards provided (Double Magma Energy 2).
  discardTypedAnyAmountXY: {
    pattern: re(`discard as many ${XY_TYPE} energy attached to your pokemon as you like\\. this attack does (\\d+) damage times the amount of ${XY_TYPE} energy you discarded(?: in this way)?`),
    fits: (d, args) => args[1] === d && args[0] === args[2],
    make: (_, [type, each], attack) => discardTypedAny(word(type), num(each), attack, true),
  },
  // Grass Fire, Heartfelt Song: an Energy card of the type off the Defending Pokémon (the player's pick when they differ).
  discardDefenderTypedXY: {
    pattern: re(`discard an? ${XY_TYPE} energy attached to the defending pokemon`),
    make: (d, [type], attack) => thenDo(d, (ctx) => removeDefenderEnergy(ctx, 1, attack, { types: [word(type)] })),
  },
  // Powerful Storm, Life Stream, Brilliant Arrow: the Energy (of the type) provided by every Pokémon the player has in play.
  allEnergyTimesXY: {
    pattern: re(`this attack does (\\d+) damage times the amount of (?:${XY_TYPE} )?energy attached to all of your pokemon`),
    fits: sameBase(0),
    make: (_, [each, type]) => ({
      run: (ctx) => void ctx.hit(num(each) * inPlay(ctx.me).reduce((n, p) => n + energyPool(p, ctx.state.cards).filter((e) => type === undefined || counts(e, word(type))).length, 0)),
    }),
  },
  // Electricannon, Iron Cannon, Inferno Fang: every Energy card providing the type attached to it may be discarded (asked first) for more damage.
  mayDiscardAllTypedMoreXY: {
    pattern: re(`you may discard all ${XY_TYPE} energy attached to @\\. if you do, this attack does (\\d+) more damage`),
    make: (d, [type, more], attack) => ({
      choices: (s): ChoiceSpec[] => (providing(s.cards, s.attacker, word(type)).length ? [{ kind: 'boost', options: [true, false], prompt: `${attack}: discard all ${word<string>(type)[0]!.toUpperCase()}${word<string>(type).slice(1)} Energy attached to it for ${num(more)} more damage?` }] : []),
      run(ctx) {
        const cards = ctx.choices.boost ? providing(ctx.state.cards, ctx.attacker, word(type)) : [];
        discardOwn(ctx, cards);
        ctx.hit(cards.length ? d + num(more) : d);
      },
    }),
  },
  // Rock Shower, Soprano Wave: the damage for each heads to each of the opponent's Pokémon (Weakness and Resistance on the Active one).
  flipsEachOpponentTimesXY: {
    pattern: re(`flip (\\d+) coins\\. this attack does (\\d+) damage times the number of heads to each of your opponent's pokemon\\.${BENCH_RULE}`),
    fits: (d) => d === 0,
    make: (_, [coins, each]) => ({
      run(ctx) {
        const amount = num(each) * ctx.flips(num(coins));
        if (amount) spread(amount)(ctx);
      },
    }),
  },
  // Resistance Desert, Resistance Blizzard: the opponent's Pokémon-EX's attacks do nothing to it during their next turn (`pokemonEXShield`, as Psychic Shield's Pokémon-ex).
  pokemonEXShieldXY: {
    pattern: re("during your opponent's next turn, prevent all effects of attacks, including damage, done to @ by pokemon-exbw"),
    make: (d) =>
      thenDo(d, (ctx) => {
        (ctx.attacker.effects ??= {}).pokemonEXShield = ctx.turn + 1;
        ctx.log(`Attacks by Pokémon-EX do nothing to ${ctx.attackerDef.name} during your opponent's next turn.`);
      }),
  },
  // Hunt, Drag Off: one of the opponent's Benched Pokémon (the player's pick) switched in, then the damage to whichever is Active (as Slurp Shakedown).
  lureThenHitXY: {
    pattern: re("switch 1 of your opponent's benched pokemon with his or her active pokemon\\. this attack does (\\d+) damage to the new active pokemon"),
    fits: (d) => d === 0,
    make: (_, [amount]) => ({
      choices: (s, c) => lure.choices!(s, c),
      run(ctx) {
        if (ctx.choices.benchSlot !== undefined) ctx.switchDefender(ctx.choices.benchSlot, { protectedToo: true });
        ctx.hit(num(amount));
      },
    }),
  },
  // Jagged Fang, Flare Destroy: an Energy card off it, then one off the Defending Pokémon (each the player's pick when they differ).
  discardOwnThenDefenderXY: {
    pattern: re('discard an energy attached to @\\. then, discard an energy attached to the defending pokemon'),
    make: (d, _, attack) =>
      thenDo(d, (ctx) => {
        discardOwnEnergy(ctx, 1, attack);
        removeDefenderEnergy(ctx, 1, attack);
      }),
  },
  // Afterimage Assault, Water Duplicates, Division: up to N cards of its own name from the deck onto the Bench (any Stage).
  benchCopiesXY: {
    pattern: re('search your deck for up to (\\d+) @ and put them onto your bench\\. shuffle your deck afterward'),
    named: true,
    make: (d, [n, name], attack) =>
      thenDo(d, (ctx) => {
        if (ctx.me.deck.length && openBenchSlot(ctx.me, ctx.state.cards, activeStadium(ctx.state)?.card) >= 0) ctx.pend({ kind: 'pickFromDeck', source: attack, filter: 'named', name: String(name), toBench: true, optional: true, count: num(n) });
      }),
  },
  // Rewind, Miraculous Shine: every one of the opponent's Evolved Pokémon the attack can reach loses its highest Stage
  // Evolution card, into the opponent's hand (devolveTop: a LV.X card on it discarded; its Special Conditions end).
  devolveEachOppXY: {
    pattern: re("devolve each of your opponent's evolved pokemon and put the highest stage evolution card on it into your opponent's hand"),
    make: (d) =>
      thenDo(d, (ctx) => {
        for (const p of inPlay(ctx.opp)) if (devolvable(ctx.state.cards, p) && ctx.canAffect(ctx.opp, p)) devolveTop(ctx, ctx.opp, p, 'hand');
      }),
  },
  // Fire Fling, Water Fling, Green Fling, Returning Flames: "Put 3 Fire Energy cards from your discard pile into your hand",
  // basic or Special (energyCardOf), exactly that many (all there are if fewer), as Fisherman's.
  typedEnergyToHandXY: {
    pattern: re(`put (\\d+) ${XY_TYPE} energy cards from your discard pile into your hand`),
    make: (d, [n, type], attack) =>
      thenDo(d, (ctx) => {
        if (ctx.me.discard.some((c) => energyCardOf(ctx.state.cards, c, word(type)))) ctx.pend({ kind: 'discardToHand', source: attack, count: num(n), filter: 'energy', energyType: word(type), exact: true });
      }),
  },
  // Pain Amplifier, Shining Eyes: damage counters on each of the opponent's Pokémon with any on it (ex2's putCounters).
  countersOnDamagedXY: {
    pattern: re("put (\\d+) damage counters on each of your opponent's pokemon that has any damage counters on it"),
    make: (d, [n]) =>
      thenDo(d, (ctx) => {
        for (const p of inPlay(ctx.opp)) if (p.damage > 0) putCounters(ctx, ctx.opp, p, num(n));
      }),
  },
};

/**
 * "Discard as many [type] Energy attached to your Pokémon as you like": any Energy cards providing the type, from any of the
 * player's Pokémon (their pick, asked first), discarded; `each` damage for each card, or (`perAmount`) for each Energy of the
 * type they provided.
 */
const discardTypedAny = (type: EnergyType, each: number, attack: string, perAmount: boolean): AttackEffect => ({
  choices(s): ChoiceSpec[] {
    const options = [s.attacker, ...s.ownBench].flatMap((p) => (p ? providing(s.cards, p, type) : []));
    return options.length ? [{ kind: 'ownEnergyAny', options, prompt: `${attack}: discard any ${type[0]!.toUpperCase()}${type.slice(1)} Energy attached to your Pokémon (${each} damage each)` }] : [];
  },
  run(ctx) {
    const uids = new Set(ctx.choices.energyUids ?? []);
    let discarded = 0;
    for (const p of inPlay(ctx.me)) {
      const gone = providing(ctx.state.cards, p, type).filter((e) => uids.has(e.uid));
      if (!gone.length) continue;
      if (perAmount) discarded += gone.reduce((n, e) => n + energyPool({ ...p, energy: [e] }, ctx.state.cards).filter((t) => counts(t, type)).length, 0);
      else discarded += gone.length;
      p.energy = p.energy.filter((e) => !gone.includes(e));
      toDiscard(ctx.me, ...gone);
      ctx.log(`Discarded ${gone.length} Energy card${gone.length === 1 ? '' : 's'} from ${pokemonName(ctx.state, p)}.`);
    }
    ctx.hit(each * discarded);
  },
});

/** The Energy cards attached to a Pokémon that provide `type` ("a [type] Energy attached", the XY readings: Rainbow Energy too). */
const providing = (cards: CardLibrary, p: InPlayPokemon, type: EnergyType) => p.energy.filter((e) => !e.provides && energyPool({ ...p, energy: [e] }, cards).some((t) => counts(t, type)));

// Every table's keys are new: a template with another's key would replace it, and the cards matched to it (by key, in
// ex-template-data.ts) would play by the wrong one. A clash fails at load, so every test fails.
for (const table of [DP_TEMPLATES, DP_TEMPLATES_2, DP_TEMPLATES_3, BW_TEMPLATES, Object.fromEntries(Object.entries(XY_TEMPLATES).map(([key, t]) => [key, { ...t, xy: true as const }]))]) {
  const clash = Object.keys(table).find((key) => key in ATTACK_TEMPLATES);
  if (clash) throw new Error(`Two attack templates are called ${clash}`);
  Object.assign(ATTACK_TEMPLATES, table);
}

/** An attack's template and its arguments, as ex-template-data.ts stores them: the key, the printed damage, then the arguments. */
export type TemplateUse = [key: string, damage: number, ...args: TemplateArg[]];

/**
 * The Black & White series' "more damage" wordings in the older cards' words: on a card printed "30+", "this attack does
 * 30 more damage" is "this attack does 30 damage plus 30 more damage", and "Does 10 more damage for each…" is "Does 30
 * damage plus 10 more damage for each…" (the same rule), so the older templates play them.
 */
const olderWording = (t: string, damage: number) =>
  t
    .replace(/\bthis attack does (\d+) more damage\b/g, `this attack does ${damage} damage plus $1 more damage`)
    .replace(/^does (\d+) more damage\b/, `does ${damage} damage plus $1 more damage`)
    // "Heal 30 damage from…" is "Remove 3 damage counters from…".
    .replace(/\bheal (\d+) damage from (@|each of your (?:benched )?pokemon|1 of your pokemon)(?![\w ]*pokemon)/g, (_, n: string, who: string) => `remove ${Number(n) / 10} damage counter${Number(n) === 10 ? '' : 's'} from ${who}`)
    // "Heal from this Pokémon the same amount of damage you did" is the older drain.
    .replace(/^heal from @ the same amount of damage you did to the defending pokemon$/, 'remove from @ the number of damage counters equal to the damage you did to the defending pokemon')
    // "During your next turn, each of this Pokémon's attacks does 20 more damage" is to the Defending Pokémon, as the older wording says.
    .replace(/^during your next turn, each of @'s attacks does (\d+) more damage ?\(before applying weakness and resistance\)$/, "during your next turn, each of @'s attacks does $1 more damage to the defending pokemon (before applying weakness and resistance)")
    // "A Stage 2 Pokémon" is the older "a Stage 2 Evolved Pokémon".
    .replace(/^if the defending pokemon is a stage (1|2) pokemon, /, 'if the defending pokemon is a stage $1 evolved pokemon, ')
    // "Attach a [type] Energy card from your discard pile to this Pokémon" is the older "Search your discard pile for … and attach it".
    .replace(/^attach (an energy card|an? (?:basic|grass|fire|water|lightning|psychic|fighting|darkness|metal) energy card) from your discard pile to @$/, 'search your discard pile for $1 and attach it to @')
    // "1 of your opponent's Pokémon that has any damage counters on it" is the older "Choose 1 … that has any damage counters".
    .replace(/^does (\d+) damage to 1 of your opponent's pokemon that (has any|doesn't have any) damage counters on it\./, "choose 1 of your opponent's pokemon that $2 damage counters on it. this attack does $1 damage to that pokemon.")
    // "This attack does 20 damage to 1 of your opponent's Pokémon" is the older "Choose 1 of your opponent's Pokémon…".
    .replace(/^this attack does (\d+) damage to 1 of your opponent's pokemon\./, "choose 1 of your opponent's pokemon. this attack does $1 damage to that pokemon.")
    .replace(/^this attack does (\d+) damage to 1 of your opponent's benched pokemon\./, "does $1 damage to 1 of your opponent's benched pokemon.")
    // "An Energy" attached is an Energy card; Swift's "any other effects" are the older list's (Poké-Powers, Poké-Bodies: Abilities).
    .replace(/^discard an energy attached to the defending pokemon$/, 'discard an energy card attached to the defending pokemon')
    .replace(/^you may do (\d+) more damage\./, `you may do ${damage} damage plus $1 more damage.`)
    .replace(/^this attack does (\d+) damage to ([2-9]) of your opponent's pokemon\./, "choose $2 of your opponent's pokemon. this attack does $1 damage to each of them.")
    // "Search your deck for 2 Basic Pokémon" finds as many as there are: the older "up to 2".
    .replace(/^search your deck for (\d+) basic pokemon and put them onto your bench\./, 'search your deck for up to $1 basic pokemon and put them onto your bench.')
    .replace(/^your opponent reveals his or her hand$/, "look at your opponent's hand")
    .replace(/^move an energy attached to the defending pokemon to 1 of your opponent's benched pokemon$/, "move an energy card attached to the defending pokemon to another of your opponent's pokemon")
    .replace(/times the amount of energy attached to @ and the defending pokemon$/, 'times the total amount of energy attached to @ and the defending pokemon')
    .replace(/^flip a coin\. if heads, attach a (basic|grass|fire|water|lightning|psychic|fighting|darkness|metal) energy card from your discard pile to @$/, 'flip a coin. if heads, search your discard pile for a $1 energy card and attach it to @')
    .replace(/^discard the top card of your opponent's deck$/, "discard the top card from your opponent's deck")
    // A Retreat Cost is read as it is now (retreatCost), with its effects.
    .replace(/for each colorless in the defending pokemon's retreat cost$/, "for each colorless energy in the defending pokemon's retreat cost (after applying effects to the retreat cost)")
    .replace(/^this attack's damage isn't affected by weakness, resistance, or any other effects on the defending pokemon$/, "this attack's damage isn't affected by weakness, resistance, poke-powers, poke-bodies, or any other effects on the defending pokemon");

/** The Energy symbols' letters (Double Crisis's text: "{F} Energy"), as words. */
const ENERGY_SYMBOLS: Record<string, string> = { g: 'grass', r: 'fire', w: 'water', l: 'lightning', p: 'psychic', f: 'fighting', d: 'darkness', m: 'metal', y: 'fairy', c: 'colorless', n: 'dragon' };

/**
 * The XY series' wordings in the older cards' words, for XY cards only (so no older card's match changes): "your opponent's
 * Active Pokémon" is "the Defending Pokémon" (the opponent's Active Pokémon only, agreed), then the Black & White
 * rewordings, then "This attack does 10 damage…" is the older "Does 10 damage…".
 */
const xyWording = (t: string, damage: number) =>
  olderWording(
    t
      // Double Crisis prints Energy as symbols: {F} is Fighting.
      .replace(/\{([grwlpfdmycn])\}/g, (_, letter: string) => ENERGY_SYMBOLS[letter]!)
      .replace(/\byour opponent's active pokemon\b/g, 'the defending pokemon')
      .replace(/\byour opponent switches his or her active pokemon with\b/g, 'your opponent switches the defending pokemon with')
      .replace(/\bswitch 1 of your opponent's benched pokemon with his or her active pokemon\b/g, "switch the defending pokemon with 1 of your opponent's benched pokemon")
      // Deep Hurricane: "Then, discard that Stadium card" is Gaia Volcano's "Discard that Stadium card".
      .replace(/\. then, discard that stadium card$/, '. discard that stadium card')
      // Curly Ribbon: "to 1 of his or her Benched Pokémon" is the opponent's.
      .replace(/^move an energy attached to the defending pokemon to 1 of his or her benched pokemon$/, "move an energy attached to the defending pokemon to 1 of your opponent's benched pokemon"),
    damage,
  ).replace(/^this attack does (\d+) damage\b/, 'does $1 damage');

/**
 * The Sun & Moon series' wordings in the XY series' words, so the XY wordings and, through xyWording, the older ones read
 * them: the opponent's "their" is "his or her" (and "they" "he or she"); "Then, shuffle your deck" is "Shuffle your deck
 * afterward"; "N damage for each heads" is "N damage times the number of heads"; Energy discarded "from" a Pokémon is
 * discarded "attached to" it; "N more damage times the amount of [type] Energy" is "N more damage for each [type] Energy";
 * "this Pokémon's attacks do N more damage" next turn is "each of this Pokémon's attacks does N more damage". A GX attack's
 * reminder ("You can't use more than 1 GX attack in a game.") is left out: the GX rule is the attack name's (isGXAttack).
 */
const smWording = (t: string) =>
  t
    .replace(/\.? ?\(you can't use more than 1 gx attack in a game\.\)$/, '')
    .replace(/\btheir\b/g, 'his or her')
    .replace(/^during your next turn, @'s attacks do (\d+) more damage to\b/, "during your next turn, each of @'s attacks does $1 more damage to")
    .replace(/\bthey\b/g, 'he or she')
    .replace(/\. then, shuffle your deck(?=\.|$)/g, '. shuffle your deck afterward')
    .replace(/\bthis attack does (\d+) damage for each heads\b/g, 'this attack does $1 damage times the number of heads')
    .replace(/\b(discard (?:an?|all|\d+) (?:[a-z]+ )?energy(?: and an? [a-z]+ energy)?) from\b/g, '$1 attached to')
    .replace(/\b(\d+) more damage times the amount of ((?:[a-z]+ )?energy)\b/g, '$1 more damage for each $2')
    // Spelunk's "put them back in any order" is on top of the deck; Gnaw Through's and Obsidian Fang's Tools "from" the
    // Active Pokémon are those attached to it (with no damage, before or after it is the same).
    .replace(/^look at the top (\d+) cards of your deck and put them back in any order$/, 'look at the top $1 cards of your deck and put them back on top of your deck in any order')
    .replace(/^(?:before doing damage, )?discard all pokemon tool cards from your opponent's active pokemon$/, "before doing damage, discard all pokemon tool cards attached to your opponent's active pokemon")
    // Guard Press's "takes 20 less damage from attacks" and Ferocious Bellow's "attacks do 50 less damage" next turn are the older reductions.
    .replace(/^during your opponent's next turn, @ takes (\d+) less damage from attacks \(after applying weakness and resistance\)$/, "during your opponent's next turn, any damage done to @ by attacks is reduced by $1 (after applying weakness and resistance)")
    .replace(/^during your opponent's next turn, the defending pokemon's attacks do (\d+) less damage \(before applying weakness and resistance\)$/, "during your opponent's next turn, any damage done by attacks from the defending pokemon is reduced by $1 (before applying weakness and resistance)");

/**
 * The template an attack's wording matches, if any (for the generator): its key and arguments, or why the wording didn't fit.
 * `xy`: an XY series card, read in the older words by xyWording; `sm`: a Sun & Moon series card (also `xy`), read in the XY
 * series' words first by smWording.
 */
export function matchTemplate(text: string, name: string, damage: number, cost: string[], xy = false, sm = false): TemplateUse | { misfit: string } | null {
  const printed = sm ? smWording(normText(text, name)) : normText(text, name);
  const older = xy ? xyWording(printed, damage) : olderWording(printed, damage);
  for (const [key, template] of Object.entries(ATTACK_TEMPLATES)) {
    if (template.xy ? !xy : template.notXy && xy) continue;
    const t = template.pattern.test(printed) ? printed : older;
    const m = template.pattern.exec(t);
    if (!m) continue;
    // Optional captures are alternatives or last, so leaving out the missing ones keeps the others in place.
    const args: TemplateArg[] = m.slice(1).flatMap((a) => (a === undefined ? [] : [/^\d+$/.test(a) ? Number(a) : a]));
    if (template.fits && !template.fits(damage, args)) return { misfit: key };
    return [key, damage, ...args, ...(template.cost ? [cost.map((c) => c.toLowerCase()).join(',')] : []), ...(template.named ? [name] : [])];
  }
  return null;
}

/** The attack effects of every card in the generated data (by card id, then attack name). */
export const templateEffects = (data: Record<string, Record<string, TemplateUse>>): Record<string, Record<string, AttackEffect>> =>
  Object.fromEntries(
    Object.entries(data).map(([id, attacks]) => [id, Object.fromEntries(Object.entries(attacks).map(([name, [key, damage, ...args]]) => [name, ATTACK_TEMPLATES[key]!.make(damage, args, name)]))]),
  );
