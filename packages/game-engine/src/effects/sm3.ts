// Burning Shadows (sm3) attack effects, by card id and attack name: the ones the shared wordings (ex-template-data.ts, the
// Sun & Moon words read by smWording) and the word-for-word reprints (bw-reprints.ts: the set's alternate prints, and the
// Guardians Rising and older cards it reprints) don't play. Its cards first printed as SM Black Star Promos
// (Golisopod-GX, Charizard-GX, Ho-Oh-GX, Salazzle-GX, Necrozma-GX, Crabominable, Marshadow-GX, Zygarde, Bewear, Tapu
// Bulu-GX) are played here, each print by its own id, the promos as them (SMP_REPRINTS, smp.ts). Brine is a shared wording the generator doesn't
// match (`template`, bw2.ts).
// As older cards worded the same: Quick Guard (Steam Siege Cobalion's), Screech (BREAKpoint Kricketune's), Sparkling Wish
// (Majestic Dawn Phione's Evolution Wish), Hone Claws and Focus Energy (EX Deoxys Ninjask's Swords Dance: the named attack's
// base damage on the player's next turn).
// Agreed with the user (2026-12-15), from the text, the official rulings and the Gen 6 readings carried over: "Discard N
// [type] Energy" is an amount of Energy (the user's Gen 6 ruling: Crimson Storm, Hydro Shot, Tornado Shot, Lycanfang-GX, Core
// Enforcer); "the amount of Energy attached" counts Energy provided (Strength Sap); Peerless Hundred Blows-GX counts basic
// Energy cards; Prismatic Burst counts the Psychic Energy cards it discards (basic or Special, energyCardOf); Diabolical Claws
// counts the Prize cards the player has taken; Small Appetite reads the opponent's Active Pokémon's maximum HP as it is now
// (inPlayDef); Shadowy Knot reads its Retreat Cost as it is now; Rule of Evil hits every Pokémon in play with an Ability, the
// player's own Benched ones too, with Weakness and Resistance for the opponent's Active one only; Eternal Flame-GX puts Basic
// Pokémon only onto the Bench (the official ruling: an Evolution card can't be put onto the Bench); Dead End-GX's Knock Out is
// an effect of the attack (prevented by what prevents its effects); Tapu Storm-GX does nothing with no Benched Pokémon on the
// opponent's side; Vacuum Bolt's 80 to the player's own Active Pokémon (itself) applies its Weakness and Resistance (as Gen 4's
// ownActiveDamage); Intentional Grounding's discard is the player's pick when the Tool cards differ, the 90 done only if one
// was discarded; Dust Storm discards every card attached to both Active Pokémon (Energy and Tools), not the Pokémon or the
// cards they evolved from; Core Enforcer's Darkness Energy goes first, then a Fairy Energy, each the first that fits (as for a
// card providing both).
// The CPUs' GX rules (AttackEffect's `cpuGX`, agreed with the user, 2026-12-15): Eternal Flame-GX with 2 Basic Fire
// Pokémon-GX or -EX to bring back and room for them; Queen's Haze-GX against 3 or more Energy; Tapu Storm-GX against a
// Pokémon-GX or -EX with a Bench to replace it; Tri Hazard-GX to bring a Benched Pokémon-GX or -EX in. Raging Out-GX and
// Twilight-GX have none: the situation the CPUs read doesn't show the decks' sizes, so the CPUs never use them (left so: the
// user gave no rule for them, 2026-12-15).
import type { AttackContext, AttackEffect, AttackSituation, ChoiceSpec } from '../attacks.js';
import { hasType, isBasicInPlay, isBasicPokemon, isPokemonGX, lookupCard, namesMatch, typesOf } from '../cards.js';
import { counts, energyPool, PRIZE_COUNT, retreatCost, type InPlayPokemon } from '../engine.js';
import { pokemonPower } from '../powers.js';
import { activeStadium, baseUid, benchRoom, cardsOf, hasSpecialCondition, inPlayDef, isEvolved, pokemonName, toDiscard } from '../status.js';
import { shuffle } from '../rng.js';
import { template } from './bw2.js';
import { shuffleSelf } from './bw5.js';
import { basicEnergyOn, benchedSlots, discardOwn, discardOwnEnergy, energyCardOf, energyCards, guardNext, inPlay, opponentBenchChoice, opponentTargets, damageChosen, same } from './common.js';
import { DP5 } from './dp5.js';
import { putCounters } from './ex2.js';
import { EX8 } from './ex8.js';
import { ownActiveDamage } from './hgss4.js';
import { trainerEffect } from './index.js';
import { reachesDefender } from './neo3.js';
import { XY11 } from './xy11.js';
import { XY9 } from './xy9.js';

/** A yes-or-no question asked before the attack ("you may …"): yes first. */
const may = (prompt: string): ChoiceSpec => ({ kind: 'boost', options: [true, false], prompt });

/** A Pokémon-GX or Pokémon-EX (the Sun & Moon series' "Pokémon-GX or Pokémon-EX"). */
const gxOrEX = (cards: AttackSituation['cards'], p: InPlayPokemon) => isPokemonGX(inPlayDef(cards, p)) || !!inPlayDef(cards, p).pokemonEX;

/** Eternal Flame-GX: a Basic Fire Pokémon-GX or Pokémon-EX card. */
const fireGXorEX = (cards: AttackSituation['cards'], defId: string) => {
  const d = lookupCard(cards, defId);
  return isBasicPokemon(d) && d.kind === 'pokemon' && (!!d.pokemonGX || !!d.pokemonEX) && hasType(d, 'fire');
};

/** Damage to the attacker's own Pokémon at `t`: the Active one (itself) with its Weakness and Resistance, a Benched one without. */
function damageOwn(ctx: AttackContext, t: number | 'active', amount: number) {
  if (t === 'active') ctx.selfDamage(ownActiveDamage(ctx, amount));
  else ctx.damageBenched(ctx.me, t, amount);
}

/** Every Energy card attached to the opponent's Active Pokémon discarded, as far as its effects can (Queen's Haze-GX). */
export function discardAllDefenderEnergy(ctx: AttackContext) {
  for (const e of [...(ctx.opp.active?.energy ?? [])].filter((x) => !x.provides)) ctx.discardDefenderEnergy(e.uid);
}

/** The named attack does `base` damage on the attacker's next turn, else `printed` (Focus Energy, Hone Claws: Swords Dance's mark). */
const powered = (printed: number, base: number): AttackEffect => ({ run: (ctx) => void ctx.hit(ctx.attacker.effects?.swordsDance === ctx.turn ? base : printed) });

/** The Pokémon in play, both players', that have an Ability (printed and played as one). */
const hasAbility = (cards: AttackSituation['cards'], p: InPlayPokemon) => !!inPlayDef(cards, p).power && !!pokemonPower(p)?.ability;

// Golisopod-GX – First Impression: 90 more if it came in from the Bench this turn (as Surprise Strike).
const GOLISOPOD: Record<string, AttackEffect> = {
  'First Impression': { run: (ctx) => void ctx.hit(ctx.me.turnStartActive !== baseUid(ctx.attacker) || ctx.attacker.becameActiveTurn === ctx.turn ? 120 : 30) },
};

// Charizard-GX – Raging Out-GX: the top 10 cards of the opponent's deck discarded.
const CHARIZARD: Record<string, AttackEffect> = {
  'Raging Out-GX': {
    run(ctx) {
      const gone = ctx.opp.deck.splice(0, 10);
      toDiscard(ctx.opp, ...gone);
      ctx.log(`Raging Out-GX: discarded the top ${gone.length} card${gone.length === 1 ? '' : 's'} of the deck.`, ctx.opp.id);
    },
  },
};

// Ho-Oh-GX – Eternal Flame-GX: up to 3 Basic Fire Pokémon-GX or Pokémon-EX from the discard pile onto the Bench.
const HO_OH: Record<string, AttackEffect> = {
  'Eternal Flame-GX': {
    cpuGX: (s) => s.ownDiscard.filter((c) => fireGXorEX(s.cards, c.defId)).length >= 2 && benchRoom({ bench: s.ownBench, benchLimit: s.ownBenchLimit }, s.cards, s.stadium) >= 2,
    run(ctx) {
      if (ctx.me.discard.some((c) => fireGXorEX(ctx.state.cards, c.defId))) ctx.pend({ kind: 'discardToBench', source: 'Eternal Flame-GX', filter: 'basicGXorEX', type: 'fire', count: 3 });
    },
  },
};

// Salazzle-GX – Diabolical Claws: 50 for each Prize card the player has taken. Queen's Haze-GX: every Energy card off the
// opponent's Active Pokémon.
const SALAZZLE: Record<string, AttackEffect> = {
  'Diabolical Claws': { run: (ctx) => void ctx.hit(50 * Math.max(0, PRIZE_COUNT - ctx.me.prizes.length)) },
  'Queen’s Haze-GX': { cpuGX: (s) => s.defender.energy.filter((e) => !e.provides).length >= 3, run: (ctx) => discardAllDefenderEnergy(ctx) },
};

// Necrozma-GX – Prismatic Burst: every Psychic Energy card discarded, 60 more for each. Black Ray-GX: 100 to each of the
// opponent's Pokémon-GX and Pokémon-EX, with no Weakness or Resistance.
const NECROZMA: Record<string, AttackEffect> = {
  'Prismatic Burst': {
    run(ctx) {
      const psychic = energyCards(ctx.attacker).filter((e) => energyCardOf(ctx.state.cards, e, 'psychic'));
      discardOwn(ctx, psychic);
      ctx.hit(10 + 60 * psychic.length);
    },
  },
  'Black Ray-GX': {
    run(ctx) {
      if (gxOrEX(ctx.state.cards, ctx.defender)) ctx.hit(100, { weakness: false });
      ctx.opp.bench.forEach((p, i) => p && gxOrEX(ctx.state.cards, p) && ctx.damageBenched(ctx.opp, i, 100));
    },
  },
};

// Crabominable – Gutsy Hammer: 10 to itself for each damage counter on it as the attack begins.
const CRABOMINABLE: Record<string, AttackEffect> = {
  'Gutsy Hammer': {
    run(ctx) {
      const counters = ctx.attacker.damage / 10;
      ctx.hit(80);
      if (counters) ctx.selfDamage(10 * counters);
    },
  },
};

// Marshadow-GX – Peerless Hundred Blows-GX: 50 for each basic Energy card attached.
const MARSHADOW: Record<string, AttackEffect> = { 'Peerless Hundred Blows-GX': { run: (ctx) => void ctx.hit(50 * basicEnergyOn(ctx.state.cards, ctx.attacker).length) } };

// Zygarde – Core Enforcer: a Darkness Energy and a Fairy Energy discarded.
const ZYGARDE: Record<string, AttackEffect> = {
  'Core Enforcer': {
    run(ctx) {
      ctx.hit(150);
      discardOwnEnergy(ctx, 1, 'Core Enforcer', ['darkness'], true);
      discardOwnEnergy(ctx, 1, 'Core Enforcer', ['fairy'], true);
    },
  },
};

// Bewear – Mix-Up: heads, the top 3 cards of the opponent's deck discarded. Tantrum: Bewear is now Confused.
const BEWEAR: Record<string, AttackEffect> = {
  'Mix-Up': {
    run(ctx) {
      if (!ctx.flip()) return ctx.log('Mix-Up did nothing.');
      const gone = ctx.opp.deck.splice(0, 3);
      toDiscard(ctx.opp, ...gone);
      ctx.log(`Mix-Up: discarded the top ${gone.length} card${gone.length === 1 ? '' : 's'} of the deck.`, ctx.opp.id);
    },
  },
  Tantrum: {
    run(ctx) {
      ctx.hit(120);
      ctx.confuseSelf();
    },
  },
};

// Tapu Bulu-GX – Nature's Judgment: may discard every Energy card for 60 more. Tapu Wilderness-GX: all its damage healed.
const TAPU_BULU: Record<string, AttackEffect> = {
  'Nature’s Judgment': {
    choices: (s): ChoiceSpec[] => (energyCards(s.attacker).length ? [may("Nature's Judgment: discard all Energy from Tapu Bulu-GX for 60 more damage?")] : []),
    run(ctx) {
      if (ctx.choices.boost) discardOwn(ctx, energyCards(ctx.attacker));
      ctx.hit(ctx.choices.boost ? 180 : 120);
    },
  },
  'Tapu Wilderness-GX': {
    run(ctx) {
      ctx.hit(150);
      ctx.heal('all');
    },
  },
};

export const SM3: Record<string, Record<string, AttackEffect>> = {
  // Butterfree – Bye-Bye Heal: all damage healed from each of the player's Pokémon, then Butterfree and its cards shuffled into the deck.
  'sm3-3': {
    'Bye-Bye Heal': {
      run(ctx) {
        for (const p of inPlay(ctx.me)) {
          if (!p.damage) continue;
          ctx.log(`Healed ${p.damage} damage from ${pokemonName(ctx.state, p)}.`);
          p.damage = 0;
        }
        ctx.after(() => shuffleSelf(ctx));
      },
    },
  },
  // Simisage – Leaf Supply: may attach a Grass Energy card (basic or Special) from the hand to 1 of the player's Pokémon.
  'sm3-13': {
    'Leaf Supply': {
      run(ctx) {
        ctx.hit(50);
        if (ctx.me.hand.some((c) => lookupCard(ctx.state.cards, c.defId).kind === 'energy' && energyCardOf(ctx.state.cards, c, 'grass'))) ctx.pend({ kind: 'attachFromHand', source: 'Leaf Supply', types: ['grass'], count: 1, anyTarget: true });
      },
    },
  },
  // Araquanid – Bubble Net: no Energy from the opponent's hand onto the Defending Pokémon during their next turn (Submission Hold's `noEnergy`).
  'sm3-15': {
    'Bubble Net': {
      run(ctx) {
        ctx.hit(30);
        ctx.affectDefender((e) => {
          e.noEnergy = ctx.turn + 1;
          ctx.log(`Energy can't be attached to ${ctx.defenderDef.name} from your opponent's hand during their next turn.`, ctx.opp.id);
        });
      },
    },
  },
  'sm3-17': GOLISOPOD,
  'sm3-129': GOLISOPOD,
  'sm3-148': GOLISOPOD,
  'sm3-20': CHARIZARD,
  'sm3-150': CHARIZARD,
  'sm3-21': HO_OH,
  'sm3-131': HO_OH,
  // Heatmor – Odor Sleuth: a card from the discard pile into the hand for each of 2 heads.
  'sm3-24': {
    'Odor Sleuth': {
      run(ctx) {
        const heads = ctx.flips(2);
        if (heads && ctx.me.discard.length) ctx.pend({ kind: 'discardToHand', source: 'Odor Sleuth', count: heads, filter: 'any', exact: true });
      },
    },
  },
  'sm3-25': SALAZZLE,
  'sm3-132': SALAZZLE,
  'sm3-151': SALAZZLE,
  // Kingdra – Tornado Shot: a Water Energy discarded, 90, and 30 to 1 of the opponent's Benched Pokémon.
  'sm3-31': {
    Brine: template('snipeIf', 0, 'Brine', 'has any', 90),
    'Tornado Shot': {
      discard: { count: 1, type: 'water', amount: true },
      choices: (s) => opponentBenchChoice(s, "Tornado Shot: choose one of your opponent's Benched Pokémon to do 30 damage to"),
      run(ctx) {
        ctx.hit(90);
        if (ctx.choices.benchSlot !== undefined && ctx.opp.bench[ctx.choices.benchSlot]) ctx.damageBenched(ctx.opp, ctx.choices.benchSlot, 30);
      },
    },
  },
  // Gyarados – Venting Anger: 50 for each Magikarp in the discard pile.
  'sm3-33': {
    'Venting Anger': { run: (ctx) => void ctx.hit(50 * ctx.me.discard.filter((c) => namesMatch(lookupCard(ctx.state.cards, c.defId).name, 'Magikarp')).length) },
  },
  // Simipour – Aqua Reflect: a Water Energy moved from it to one of the player's Benched Pokémon (as Plasma Freeze Glalie's Reflect Energy).
  'sm3-37': {
    'Aqua Reflect': {
      choices(s): ChoiceSpec[] {
        const bench = benchedSlots(s.ownBench);
        const water = energyCards(s.attacker).filter((e) => energyCardOf(s.cards, e, 'water'));
        return bench.length && water.length
          ? [
              { kind: 'ownEnergy', count: 1, options: water, prompt: 'Aqua Reflect: choose a Water Energy to move from Simipour' },
              { kind: 'ownBench', options: bench, prompt: 'Move it to which of your Benched Pokémon?' },
            ]
          : [];
      },
      run(ctx) {
        ctx.hit(50);
        const card = ctx.attacker.energy.find((e) => ctx.choices.energyUids?.includes(e.uid));
        const to = ctx.choices.ownBenchSlot === undefined ? null : ctx.me.bench[ctx.choices.ownBenchSlot];
        if (!card || !to || ctx.me.active !== ctx.attacker) return;
        ctx.attacker.energy = ctx.attacker.energy.filter((e) => e !== card);
        to.energy.push(card);
        ctx.log(`Moved ${lookupCard(ctx.state.cards, card.defId).name} to ${pokemonName(ctx.state, to)}.`);
      },
    },
  },
  // Bruxish – Synchronoise: 20 to each of the opponent's Benched Pokémon sharing a type with their Active Pokémon.
  'sm3-38': {
    Synchronoise: {
      run(ctx) {
        const types = typesOf(ctx.defenderDef);
        ctx.hit(60);
        ctx.opp.bench.forEach((p, i) => {
          if (p && typesOf(inPlayDef(ctx.state.cards, p)).some((t) => types.includes(t))) ctx.damageBenched(ctx.opp, i, 20);
        });
      },
    },
  },
  // Tapu Fini-GX – Hydro Shot: 2 Water Energy discarded, 120 to 1 of the opponent's Pokémon. Tapu Storm-GX: the opponent's Active
  // Pokémon and its cards shuffled into their deck, nothing with no Benched Pokémon.
  'sm3-39': {
    'Hydro Shot': {
      discard: { count: 2, type: 'water', amount: true },
      choices: (s) => opponentTargets(s, "Hydro Shot: choose one of your opponent's Pokémon to do 120 damage to"),
      run: (ctx) => damageChosen(ctx, ctx.choices.oppTarget ?? 'active', 120),
    },
    'Tapu Storm-GX': {
      cpuGX: (s) => gxOrEX(s.cards, s.defender) && s.opponentBench.some(Boolean),
      run(ctx) {
        const defender = ctx.opp.active;
        if (!defender || !ctx.opp.bench.some(Boolean)) return ctx.log('Tapu Storm-GX did nothing.');
        if (!reachesDefender(ctx)) return;
        [ctx.opp.deck, ctx.state.rngState] = shuffle([...ctx.opp.deck, ...cardsOf(defender)], ctx.state.rngState);
        ctx.opp.active = null;
        ctx.log(`${pokemonName(ctx.state, defender)} and all cards attached to it were shuffled into the deck.`, ctx.opp.id);
      },
    },
  },
  // Tynamo – Aqua Shock: 30 more against an Active Pokémon with Water Energy attached (any Energy providing it).
  'sm3-44': { 'Aqua Shock': { run: (ctx) => void ctx.hit(energyPool(ctx.defender, ctx.state.cards).some((t) => counts(t, 'water')) ? 40 : 10) } },
  // Eelektrik – Small Appetite: nothing against an Active Pokémon with 100 HP or more (its maximum HP as it is now).
  'sm3-45': { 'Small Appetite': { run: (ctx) => (inPlayDef(ctx.state.cards, ctx.defender).hp >= 100 ? ctx.log('Small Appetite did nothing.') : void ctx.hit(50)) } },
  // Eelektross – Vacuum Bolt: may do 80 more; then 80 to 1 of the player's own Pokémon.
  'sm3-46': {
    'Vacuum Bolt': {
      choices: (s, c): ChoiceSpec[] => [may('Vacuum Bolt: do 80 more damage (and 80 to 1 of your Pokémon)?'), ...(c.boost ? [{ kind: 'ownPokemon' as const, options: ['active' as const, ...benchedSlots(s.ownBench)], prompt: 'Choose one of your Pokémon to do 80 damage to' }] : [])],
      run(ctx) {
        ctx.hit(ctx.choices.boost ? 160 : 80);
        if (ctx.choices.boost) damageOwn(ctx, ctx.choices.ownTarget ?? 'active', 80);
      },
    },
  },
  // Slowking – Unarmed: no Energy needed with an empty hand.
  'sm3-48': {
    Unarmed: { costNow: (s) => (s.ownHand && !s.ownHand.length ? [] : null), run: (ctx) => void ctx.hit(110) },
  },
  // Wobbuffet – Shadowy Knot: 50 for each Colorless in the opponent's Active Pokémon's Retreat Cost, as it is now.
  'sm3-49': { 'Shadowy Knot': { run: (ctx) => void ctx.hit(50 * retreatCost(ctx.defender, ctx.state.cards, [ctx.opp, ctx.me], activeStadium(ctx.state)?.card)) } },
  // Duskull – Dark Guidance: a Basic Pokémon from the discard pile onto the Bench.
  'sm3-51': {
    'Dark Guidance': {
      blocked: (s) => (benchRoom({ bench: s.ownBench, benchLimit: s.ownBenchLimit }, s.cards, s.stadium) ? null : 'Your Bench is full'),
      run: (ctx) => void (ctx.me.discard.some((c) => isBasicPokemon(lookupCard(ctx.state.cards, c.defId))) && ctx.pend({ kind: 'discardToBench', source: 'Dark Guidance', filter: 'basic' })),
    },
  },
  // Dusclops – Night Roam: a damage counter on each Pokémon in play, both players', Dusclops too.
  'sm3-52': {
    'Night Roam': {
      run(ctx) {
        for (const p of inPlay(ctx.opp)) putCounters(ctx, ctx.opp, p, 1);
        for (const p of inPlay(ctx.me)) {
          p.damage += 10;
          ctx.log(`Put 1 damage counter on ${pokemonName(ctx.state, p)}.`);
        }
      },
    },
  },
  // Toxicroak – Poison Boost: 80 more while it's Poisoned, then it's no longer Poisoned.
  'sm3-55': {
    'Poison Boost': {
      run(ctx) {
        const poisoned = !!ctx.attacker.poison;
        ctx.hit(poisoned ? 160 : 80);
        if (poisoned && ctx.attacker.poison) {
          delete ctx.attacker.poison;
          ctx.log(`${ctx.attackerDef.name} is no longer Poisoned.`);
        }
      },
    },
  },
  // Espurr – Perplexing Eyes: the Defending Pokémon's Weakness is Psychic through the player's next turn (as Conversion 3).
  'sm3-59': {
    'Perplexing Eyes': {
      run(ctx) {
        if (!ctx.defenderDef.weakness) return ctx.log(`Perplexing Eyes: ${ctx.defenderDef.name} has no Weakness.`);
        ctx.affectDefender((e) => {
          e.weakness = 'psychic';
          e.weaknessUntil = ctx.turn + 2;
          ctx.log(`${ctx.defenderDef.name}'s Weakness is now Psychic until the end of your next turn.`, ctx.opp.id);
        });
      },
    },
  },
  // Meowstic – Hand Kinesis: 10 for each card in the player's hand.
  'sm3-60': { 'Hand Kinesis': { run: (ctx) => void ctx.hit(10 * ctx.me.hand.length) } },
  // Palossand – Dust Storm: every card attached to both Active Pokémon (Energy, Pokémon Tools…) discarded, after the damage.
  'sm3-62': {
    'Dust Storm': {
      run(ctx) {
        ctx.hit(100);
        const own = ctx.me.active;
        if (own) {
          const gone = [...energyCards(own), ...(own.attached ?? []).filter((a) => !a.legendHalf).map((a) => a.card)];
          own.energy = own.energy.filter((e) => e.provides);
          own.attached = (own.attached ?? []).filter((a) => a.legendHalf);
          toDiscard(ctx.me, ...gone);
          if (gone.length) ctx.log(`Dust Storm: discarded ${gone.length} card${gone.length === 1 ? '' : 's'} from ${pokemonName(ctx.state, own)}.`);
        }
        const defender = ctx.opp.active;
        if (!defender) return;
        for (const e of energyCards(defender)) ctx.discardDefenderEnergy(e.uid);
        ctx.affectDefender(() => {
          const tools = (defender.attached ?? []).filter((a) => !a.legendHalf);
          if (!tools.length) return;
          defender.attached = (defender.attached ?? []).filter((a) => a.legendHalf);
          toDiscard(ctx.opp, ...tools.map((a) => a.card));
          ctx.log(`Dust Storm: discarded ${tools.length} card${tools.length === 1 ? '' : 's'} from ${pokemonName(ctx.state, defender)}.`, ctx.opp.id);
        });
      },
    },
  },
  'sm3-63': NECROZMA,
  'sm3-134': NECROZMA,
  'sm3-153': NECROZMA,
  // Machamp-GX – Cross-Cut: 60 more against an Evolution Pokémon.
  'sm3-64': {
    'Cross-Cut': { run: (ctx) => void ctx.hit(isEvolved(ctx.state.cards, ctx.defender) ? 120 : 60) },
  },
  // Sawk – Quick Guard: as Steam Siege Cobalion's. Brick Break: nothing on the opponent's Active Pokémon but Weakness changes the damage.
  'sm3-72': {
    'Quick Guard': same(() => XY11['xy11-74']?.['Quick Guard']),
    'Brick Break': { run: (ctx) => void ctx.hit(40, { swift: true, keepWeakness: true }) },
  },
  'sm3-74': CRABOMINABLE,
  // Lycanroc – Dangerous Claws: 30 more against a Basic Pokémon.
  'sm3-75': {
    'Dangerous Claws': { run: (ctx) => void ctx.hit(isBasicInPlay(inPlayDef(ctx.state.cards, ctx.defender)) ? 60 : 30) },
  },
  // Mudsdale – Vigorous Dash: 30 to itself and 30 to 1 of the opponent's Benched Pokémon.
  'sm3-78': {
    'Vigorous Dash': {
      choices: (s) => opponentBenchChoice(s, "Vigorous Dash: choose one of your opponent's Benched Pokémon to do 30 damage to"),
      run(ctx) {
        ctx.hit(130);
        ctx.selfDamage(30);
        if (ctx.choices.benchSlot !== undefined && ctx.opp.bench[ctx.choices.benchSlot]) ctx.damageBenched(ctx.opp, ctx.choices.benchSlot, 30);
      },
    },
  },
  // Passimian – Intentional Grounding: a Pokémon Tool card discarded from the hand, or the attack does nothing.
  'sm3-79': {
    'Intentional Grounding': {
      run(ctx) {
        const tools = ctx.me.hand.filter((c) => lookupCard(ctx.state.cards, c.defId).kind === 'trainer' && !!trainerEffect(c.defId)?.tool);
        if (!tools.length) return ctx.log('Intentional Grounding did nothing.');
        ctx.hit(90);
        if (tools.every((c) => c.defId.replace(/-reverse$/, '') === tools[0]!.defId.replace(/-reverse$/, ''))) {
          ctx.me.hand = ctx.me.hand.filter((c) => c !== tools[0]);
          toDiscard(ctx.me, tools[0]!);
          ctx.log(`Discarded ${lookupCard(ctx.state.cards, tools[0]!.defId).name} from the hand.`);
        } else ctx.pend({ kind: 'discardFromHand', source: 'Intentional Grounding', count: 1, only: 'tool' });
      },
    },
  },
  'sm3-80': MARSHADOW,
  'sm3-137': MARSHADOW,
  'sm3-156': MARSHADOW,
  // Alolan Rattata – Focus Energy: Bite's base damage 60 on the player's next turn.
  'sm3-81': { 'Focus Energy': same(() => EX8['ex8-13']?.['Swords Dance']), Bite: powered(10, 60) },
  // Alolan Muk-GX – Tri Hazard-GX: one of the opponent's Benched Pokémon switched in, then Burned, Paralyzed and Poisoned.
  'sm3-84': {
    'Tri Hazard-GX': {
      cpuGX: (s) => s.opponentBench.some((p) => !!p && gxOrEX(s.cards, p)),
      choices: (s) => opponentBenchChoice(s, "Tri Hazard-GX: choose one of your opponent's Benched Pokémon to switch in"),
      run(ctx) {
        const before = ctx.opp.active;
        if (ctx.choices.benchSlot !== undefined) ctx.switchDefender(ctx.choices.benchSlot, { protectedToo: true });
        if (ctx.opp.active === before) return ctx.log('Tri Hazard-GX did nothing.');
        for (const c of ['burned', 'paralyzed', 'poisoned'] as const) ctx.inflict(c);
      },
    },
  },
  'sm3-85': { 'Hone Claws': same(() => EX8['ex8-13']?.['Swords Dance']), Slash: powered(20, 80) },
  // Weavile – Rule of Evil: 60 to each Pokémon in play with an Ability, both players'.
  'sm3-86': {
    'Rule of Evil': {
      run(ctx) {
        if (hasAbility(ctx.state.cards, ctx.defender)) ctx.hit(60);
        ctx.opp.bench.forEach((p, i) => p && hasAbility(ctx.state.cards, p) && ctx.damageBenched(ctx.opp, i, 60));
        if (ctx.me.active && hasAbility(ctx.state.cards, ctx.me.active)) ctx.selfDamage(60);
        ctx.me.bench.forEach((p, i) => p && hasAbility(ctx.state.cards, p) && ctx.damageBenched(ctx.me, i, 60));
      },
    },
  },
  // Darkrai – Dark Raid: 80 more once the opponent has used their GX attack.
  'sm3-87': { 'Dark Raid': { run: (ctx) => void ctx.hit(ctx.opp.gxUsed ? 160 : 80) } },
  // Darkrai-GX – Dead End-GX: the opponent's Active Pokémon with a Special Condition is Knocked Out.
  'sm3-88': {
    'Dead End-GX': {
      run(ctx) {
        const defender = ctx.opp.active;
        if (!defender || !hasSpecialCondition(defender)) return ctx.log('Dead End-GX did nothing.');
        if (!reachesDefender(ctx)) return;
        defender.damage = Math.max(defender.damage, inPlayDef(ctx.state.cards, defender).hp);
        ctx.log(`Dead End-GX: ${pokemonName(ctx.state, defender)} is Knocked Out.`, ctx.opp.id);
      },
    },
  },
  // Malamar – Energy Slosh: may move every Energy card from it to 1 of the player's Benched Pokémon.
  'sm3-90': {
    'Energy Slosh': {
      choices: (s): ChoiceSpec[] => (s.attacker.energy.length && benchedSlots(s.ownBench).length ? [{ kind: 'ownBench', options: benchedSlots(s.ownBench), optional: true, prompt: 'Energy Slosh: you may move all Energy from Malamar to one of your Benched Pokémon' }] : []),
      run(ctx) {
        ctx.hit(70);
        const slot = ctx.choices.ownBenchSlot;
        const to = slot === undefined || slot < 0 ? null : ctx.me.bench[slot];
        if (!to || ctx.me.active !== ctx.attacker || !ctx.attacker.energy.length) return;
        const moved = ctx.attacker.energy;
        ctx.attacker.energy = [];
        to.energy.push(...moved);
        ctx.log(`Moved ${moved.length} Energy to ${pokemonName(ctx.state, to)}.`);
      },
    },
  },
  // Gardevoir-GX – Twilight-GX: 10 cards from the discard pile (all, with fewer) shuffled into the deck.
  'sm3-93': {
    'Twilight-GX': {
      choices: (s): ChoiceSpec[] => (s.ownDiscard.length ? [{ kind: 'ownDiscard', min: Math.min(10, s.ownDiscard.length), max: Math.min(10, s.ownDiscard.length), options: s.ownDiscard, prompt: 'Twilight-GX: choose 10 cards from your discard pile to shuffle into your deck' }] : []),
      run(ctx) {
        const picked = ctx.me.discard.filter((c) => ctx.choices.discardUids?.includes(c.uid));
        if (!picked.length) return;
        ctx.me.discard = ctx.me.discard.filter((c) => !picked.includes(c));
        [ctx.me.deck, ctx.state.rngState] = shuffle([...ctx.me.deck, ...picked], ctx.state.rngState);
        ctx.log(`Twilight-GX: shuffled ${picked.length} card${picked.length === 1 ? '' : 's'} from the discard pile into the deck.`);
      },
    },
  },
  'sm3-94': { 'Sparkling Wish': same(() => DP5['dp5-12']?.['Evolution Wish']) },
  // Shiinotic – Strength Sap: 30 healed for each Energy attached to the opponent's Active Pokémon (Energy provided).
  'sm3-98': {
    'Strength Sap': {
      run(ctx) {
        const n = energyPool(ctx.defender, ctx.state.cards).length;
        ctx.hit(30);
        if (n) ctx.heal(30 * n);
      },
    },
  },
  // Noivern-GX – Sonic Volume: no Special Energy cards from the opponent's hand during their next turn (Bind Pulse's lock).
  'sm3-99': {
    'Sonic Volume': {
      run(ctx) {
        ctx.hit(120);
        ctx.opp.noSpecialEnergyUntil = ctx.turn + 1;
        ctx.log("Your opponent can't play Special Energy cards from their hand during their next turn.", ctx.opp.id);
      },
    },
  },
  'sm3-100': ZYGARDE,
  'sm3-102': { Screech: same(() => XY9['xy9-6']?.Screech) },
  // Porygon – Code Check: 1 of the opponent's face-down Prize cards looked at (as Investigate).
  'sm3-103': { 'Code Check': { run: (ctx) => void (ctx.opp.prizes.length && ctx.pend({ kind: 'lookOppDeck', source: 'Code Check', count: 1, prizes: true })) } },
  // Noctowl – Night Raid: the opponent's hand shown, a Pokémon card in it discarded (the player's pick).
  'sm3-107': {
    'Night Raid': {
      run(ctx) {
        ctx.hit(70);
        if (ctx.handGuarded()) return;
        ctx.log(`Your opponent's hand: ${ctx.opp.hand.map((c) => lookupCard(ctx.state.cards, c.defId).name).join(', ') || 'no cards'}.`);
        ctx.pend({ kind: 'oppHandTrainer', source: 'Night Raid', filter: 'pokemon', place: 'discard' });
      },
    },
  },
  'sm3-111': BEWEAR,
  'sm3-130': TAPU_BULU,
  'sm3-149': TAPU_BULU,
};
