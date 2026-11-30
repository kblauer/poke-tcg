// The Idle Adventure's decisions in battle (README: Idle Adventure), all settings, so nothing waits on the player:
// - the cooldown rule (Battle.chooseMove): the strongest slot move off cooldown, the basic move while they all cool down;
// - auto-heal (agreed with the user): a Potion-class item when the active Pokémon is at half its HP or less, the one
//   wasting least; a status cure when it has a status (the specific cure before Full Heal); a Revive by the settings'
//   policy (the last one standing, any fainted, boss battles, the lead; none, never);
// - auto-catch (the user's, 2026-10-27): the basic move (or the first slot's, a setting) once, more hits by the share of the wild Pokémon's HP it took
//   (up to 30%: as many as it survives; up to 50%: one more; above: none), then the best ball owned every turn, a
//   sleep or paralysis move whenever it's ready from the first turn on, before any hit or ball;
// - a trainer's items (the game's AI_SwitchOrUseItem, simplified): a healing item at a quarter of its HP or less, a
//   status cure for a status.
import { MEDICINE, type Battle, type Battler, type StatusKind } from './battle.js';
import { throwTick } from './catch.js';
import { moveData } from './data.js';

export type Action = { kind: 'move'; move: string } | { kind: 'item'; item: string; target: number } | { kind: 'ball'; item: string };

const healAmount = (item: string, maxHp: number) => {
  const h = MEDICINE[item]?.heal;
  return h === 'full' ? maxHp : (h ?? 0);
};

/** The healing item wasting least for the HP missing: the biggest that doesn't overheal, else the smallest. */
function bestHeal(items: string[], missing: number, maxHp: number): string | null {
  const heals = items.filter((i) => healAmount(i, maxHp) > 0 && !MEDICINE[i]?.cures).sort((a, b) => healAmount(a, maxHp) - healAmount(b, maxHp));
  if (!heals.length) return items.find((i) => i === 'full-restore') ?? null;
  const fits = heals.filter((i) => healAmount(i, maxHp) <= missing);
  return fits.at(-1) ?? heals[0]!;
}

/** The cure for a status: its own cure first, then Full Heal, then Full Restore. */
function bestCure(items: string[], status: StatusKind): string | null {
  const own = items.find((i) => {
    const c = MEDICINE[i]?.cures;
    return Array.isArray(c) && c.includes(status) && !MEDICINE[i]?.heal;
  });
  return own ?? items.find((i) => MEDICINE[i]?.cures === 'all' && !MEDICINE[i]?.heal) ?? items.find((i) => i === 'full-restore') ?? null;
}

const owned = (b: Battle) => Object.keys(b.bag).filter((k) => (b.bag[k] ?? 0) > 0);

/** The player's auto-heal item for the tick, if any. */
function autoHeal(b: Battle, me: Battler): Action | null {
  const items = owned(b);
  if (!items.length) return null;
  // Revives, by the settings' policy (agreed with the user; none ticked, never): the last one standing, any fainted, a
  // boss battle's last one standing, or the party's lead.
  const policy = b.setup.settings.revives ?? ['last'];
  const others = b.party.filter((p) => p !== me && !p.fainted);
  const lead = b.party[0]!;
  const downed =
    (policy.includes('lead') && lead.fainted && lead) ||
    ((policy.includes('any') || (!others.length && (policy.includes('last') || (policy.includes('boss') && b.setup.boss)))) && b.party.find((p) => p.fainted)) ||
    null;
  if (downed) {
    const revive = items.find((i) => MEDICINE[i]?.revive === 'half') ?? items.find((i) => MEDICINE[i]?.revive === 'full');
    if (revive) return { kind: 'item', item: revive, target: downed.index };
  }
  if (me.status) {
    const cure = bestCure(items, me.status);
    if (cure) return { kind: 'item', item: cure, target: me.index };
  }
  if (me.hp <= Math.floor(me.maxHp / 2)) {
    const heal = bestHeal(items, me.maxHp - me.hp, me.maxHp);
    if (heal) return { kind: 'item', item: heal, target: me.index };
  }
  return null;
}

/** The most a move could do to the target: the highest roll, with a critical hit unless `crit` is false (Weakness included), or its fixed damage. */
export function maxDamage(b: Battle, user: Battler, target: Battler, key: string, crit = true): number {
  const m = moveData(key);
  if (m.power === 0) return 0;
  const type = b.moveType(user, m);
  if (b.immune(user, target, type)) return 0;
  // Nothing either into an ability that takes the move in (Gen 4's absorbers) or Wonder Guard.
  if ((b.gen4 && b.absorber4(user, target, type, m)) || b.wonderGuards(user, target, key, m, type)) return 0;
  switch (m.effect) {
    case 'false_swipe':
      return Math.max(0, target.hp - 1);
    case 'dragon_rage':
      return 40;
    case 'sonicboom':
      return 20;
    case 'level_damage':
      return user.level;
    case 'psywave':
      return Math.floor((user.level * 150) / 100);
    case 'super_fang':
      return Math.max(1, Math.floor(target.hp / 2));
    case 'ohko':
    case 'endeavor':
    case 'counter':
    case 'mirror_coat':
    case 'bide':
    case 'explosion':
      return target.hp;
  }
  const power = m.effect === 'flail' ? 200 : m.effect === 'magnitude' ? 150 : m.effect === 'eruption' ? 150 : m.effect === 'low_kick' ? 120 : m.power;
  const hits = m.effect === 'multi_hit' ? 5 : m.effect === 'double_hit' || m.effect === 'twineedle' ? 2 : m.effect === 'triple_kick' ? 3 : 1;
  const { damage } = b.baseDamage(user, target, m, { power: m.effect === 'triple_kick' ? 30 : power, type: b.moveType(user, m), crit, effect: m.effect });
  return damage * hits * (m.effect === 'rollout' ? 16 : 1);
}

/**
 * Auto-catch's basic hits after the first, by the share of the wild Pokémon's HP the most damaging one did (the user's,
 * 2026-10-27): up to CATCH_MANY, as many as it survives; above that, two in all; above CATCH_TWO, none. Each must leave
 * it standing with CATCH_MARGIN of its HP added to that damage, for the damage roll.
 */
export const CATCH_MANY = 0.3;
export const CATCH_TWO = 0.5;
export const CATCH_MARGIN = 0.03;

/**
 * Status moves that make a catch likelier without hurting the wild Pokémon (the user's): sleep and paralysis (Yawn's sleep
 * too); never poison, burn or confusion (Toxic, Will-O-Wisp, Confuse Ray), which could Knock it Out (the user's, 2026-11-30).
 */
const CATCH_STATUS = new Set(['sleep', 'paralyze', 'yawn']);

/**
 * Whether auto-catch hits with this move now: the hits so far within what the most damaging one allows (CATCH_MANY), and
 * the wild Pokémon surviving it: by what it did before, or a move not yet used only if its highest roll couldn't Knock
 * it Out (a critical hit risked: the user's, 2026-10-27).
 */
function catchHit(b: Battle, me: Battler, target: Battler, key: string): boolean {
  const most = Math.max(0, ...Object.values(b.catchDamage));
  const share = most / target.maxHp;
  const hits = b.catchHits === 0 || share <= CATCH_MANY ? Infinity : share <= CATCH_TWO ? 2 : 1;
  if (b.catchHits >= hits) return false;
  const did = b.catchDamage[key];
  if (did === undefined) {
    const max = maxDamage(b, me, target, key, false);
    return max > 0 && max < target.hp;
  }
  return target.hp > did + Math.ceil(target.maxHp * CATCH_MARGIN);
}

/** Auto-catch's move to hit with (IdleSettings.catchMove, the user's): the first slot's when set, damaging and ready (it then cools down), else the basic move. */
function catchHitMove(b: Battle, me: Battler, target: Battler): string | null {
  const slot = me.slots[0];
  if (b.setup.settings.catchMove === 'slot' && slot && moveData(slot).power > 0 && b.ready(me, slot) && catchHit(b, me, target, slot)) {
    b.startCooldown(me, slot);
    return slot;
  }
  return b.selectable(me, me.basic) && catchHit(b, me, target, me.basic) ? me.basic : null;
}

/**
 * Auto-catch's action for the tick (the user's, 2026-10-27, replacing 2026-10-25's two hits above 60%): its hitting
 * move (catchHitMove: the basic move or the first slot's) until it has hit once, then more hits by what it did
 * (catchHit), then the best ball owned every turn; from the first turn (the user's, 2026-11-30: before it had to hit
 * once), a slot move that puts the wild Pokémon to sleep or paralyses it, whenever it's ready (off cooldown and able to
 * work), before the next hit or ball. A move that can't be used or could Knock it Out first time (its highest roll, no critical hit) is skipped,
 * for the basic move or the balls; no more hits once they start. Out of balls, the battle goes on as any other.
 */
function autoCatch(b: Battle, me: Battler): Action | null {
  const target = b.active[1];
  // Never the Master Ball (the user's, 2026-11-04): only its own button throws it.
  const ball = b.bestBall();
  if (!ball) return null;
  if (me.v.charging || me.v.rampage || me.v.rollout || me.v.uproar || me.v.bide || me.v.recharging) return null;
  // From the first turn, before any hit or ball (the user's, 2026-11-30).
  const status = me.slots.find((k) => CATCH_STATUS.has(moveData(k).effect) && b.ready(me, k));
  if (status) {
    b.startCooldown(me, status);
    return { kind: 'move', move: status };
  }
  const hit = b.catchBalls ? null : catchHitMove(b, me, target);
  if (hit) return { kind: 'move', move: hit };
  b.catchBalls = true;
  return { kind: 'ball', item: ball };
}

/** The player's action for the tick: a ball the player asked for, auto-heal, then auto-catch on a wild Pokémon it should catch, then the cooldown rule. */
export function choosePlayerAction(b: Battle): Action {
  const me = b.active[0];
  const locked = me.v.charging || me.v.rampage || me.v.rollout || me.v.uproar || me.v.bide || me.v.recharging;
  // The player's own throw (the ball button, the user's): the best ball, before anything else, once one is due.
  const due = b.setup.throwAt?.filter((a) => throwTick(a) <= b.tick) ?? [];
  if (b.setup.kind === 'wild' && !locked && due.length > b.throwsMade) {
    // The ball button the best ball but the Master Ball; the Master Ball's button that one (the user's, 2026-11-04).
    const ask = due[b.throwsMade]!;
    const ball = typeof ask === 'number' ? b.bestBall() : (b.bag['master-ball'] ?? 0) > 0 ? 'master-ball' : null;
    if (ball) {
      b.throwsMade += 1;
      return { kind: 'ball', item: ball };
    }
  }
  if (!locked && b.setup.settings.autoHeal) {
    const heal = autoHeal(b, me);
    if (heal) return heal;
  }
  if (!locked && b.setup.kind === 'wild' && b.setup.settings.tryCatch) {
    const c = autoCatch(b, me);
    if (c) return c;
  }
  return { kind: 'move', move: b.chooseMove(me) };
}

/** A trainer's item for the tick, if it would use one: healing at a quarter of its HP or less, a cure for a status. */
export function chooseFoeItem(b: Battle, me: Battler): string | null {
  if (!b.foeItems.length || me.v.charging || me.v.rampage || me.v.recharging) return null;
  if (me.hp <= Math.floor(me.maxHp / 4)) {
    const heal = bestHeal(b.foeItems, me.maxHp - me.hp, me.maxHp);
    if (heal) return heal;
  }
  if (me.status) return bestCure(b.foeItems, me.status);
  return null;
}
