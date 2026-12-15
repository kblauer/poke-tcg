// BREAKthrough (xy8) attack effects, by card id and attack name: the ones the shared wordings (ex-templates.ts, XY_TEMPLATES:
// Fire Fling, Water Fling, Green Fling, Pain Amplifier) and the word-for-word reprints (bw-reprints.ts) don't play.
// Mewtwo-EX's Damage Change is keyed on its first print, the promo XY107 (its reprints play it as that).
// Odor Sleuth is Black & White Dialga-EX's Reverse Edge with no damage; Startling Bark is Astonish (Amoonguss's); Wish is
// Present; Call for Pals is Call for Family for Starly; Returning Echo returns Swoobat as the XY wording does (returnSelf);
// Heavy Perfume's 6 damage counters are Magical Step's 60 (PokemonEffects.magicalStep); Cyclone Slash's switch is Koga's
// Ninja Trick's question for the opponent before the attack (`askOpponent: 'switchFirst'`, the question `forced`); Colorful
// Spores searches as Lady Outing does (`distinct: 'type'`), each card to another of the player's Pokémon (`attachApart`).
// From the text, agreed with the user (2026-12-13): Colorful Spores attaches up to 3 basic Energy cards, each a different type and to a
// different Pokémon, each picked as it's found (the player may stop); Mini Eruption's and Massive Eruption's "Energy card"
// is any Energy card; Soaking Horn's and Power Creation's "healed during this turn" is damage taken off it this turn by any
// effect but damage counters moved (markHealed); Cryo Mouth's 10 damage counters are counted as the attack begins; Frigid
// Breath stops both players' Supporter and Stadium cards from the hand through the attacker's next turn; Thunderclap Shot
// does 50 to the Active Pokémon-EX with Weakness and Resistance; Sinister Fog's counters go on the Bench whatever stops
// damage there (counters aren't damage); Creep Show counts the counters as the attack begins; Damage Change does nothing
// when the Defending Pokémon is protected from the attack's effects, and moves counters (Heal Block doesn't stop it);
// Vanishing Strike's "any Stadium card" is either player's; Psychic Infinity counts the Energy provided; Mind Bullet counts
// the Energy provided by the Pokémon it picks; Bone Windmill switches after the damage, the player's pick of their Benched
// Pokémon (nothing with none); Gathering Footsteps counts every Swinub, Piloswine and Mamoswine of the player's in play,
// the attacker too, each Retreat Cost as it is now; Primordial Boom's Stadium is whoever played it, the heal after the
// damage; Sensitive Blade counts any Supporter the player played this turn; Accelerating Spin's Fighting Energy cards are
// basic or Special, exactly 2 (all there are if fewer), the switch the player's pick before the attack (attached to
// Meloetta wherever it is); Pitch-Black Spear's target is the player's pick of the opponent's Benched Pokémon-EX (no damage
// with none); Payback's "only 1 Prize card left" is the opponent's; Rainbow Force counts the types of the player's Benched
// Pokémon (a Pokémon of two types counts both); Dragon Dance (Haxorus's) stays on it while it's the Active Pokémon, its
// attacks then doing 100 more to the opponent's Active Pokémon, however many times it's used; High Flight counts the Item
// cards in both hands; Cyclone Slash's switch is the opponent's pick, and the attack does nothing more with no Benched
// Pokémon of theirs.
import type { AttackContext, AttackEffect, ChoiceSpec } from '../attacks.js';
import { hasType, lookupCard, typesOf, type EnergyType } from '../cards.js';
import { retreatCost } from '../engine.js';
import { isItemCard } from '../trainers.js';
import { toDiscard, countersMoved, inPlayDef, pokemonName, activeStadium, stadiumInPlay } from '../status.js';
import { BW7 } from './bw7.js';
import { BW8 } from './bw8.js';
import { benchedSlots, damageChosen, inPlay, opponentBenchChoice, opponentTargets, same } from './common.js';
import { energyAmount } from './ex1.js';
import { putCounters } from './ex2.js';
import { returnSelf } from './gym2.js';
import { trainerEffect } from './index.js';

/** Base damage, `more` while `when` holds. */
const moreIf = (base: number, more: number, when: (ctx: AttackContext) => boolean): AttackEffect => ({ run: (ctx) => void ctx.hit(when(ctx) ? base + more : base) });

/** The top `n` cards of the player's deck discarded; how many of them were Energy cards (Mini Eruption, Massive Eruption). */
function discardTopEnergy(ctx: AttackContext, n: number): number {
  const top = ctx.me.deck.splice(0, n);
  if (!top.length) {
    ctx.log('The deck is empty.');
    return 0;
  }
  toDiscard(ctx.me, ...top);
  ctx.log(`Discarded ${top.map((c) => lookupCard(ctx.state.cards, c.defId).name).join(', ')} from the top of the deck.`);
  return top.filter((c) => lookupCard(ctx.state.cards, c.defId).kind === 'energy').length;
}

/** Soaking Horn, Power Creation: `more` if the attacker was healed this turn. */
const healedMore = (base: number, more: number) => moreIf(base, more, (ctx) => ctx.attacker.healedTurn === ctx.turn);

/** The player's Benched Pokémon, as targets of an `ownBench` question. */
const ownBenchChoice = (s: { ownBench: readonly unknown[] }, prompt: string): ChoiceSpec[] => {
  const options = benchedSlots(s.ownBench);
  return options.length ? [{ kind: 'ownBench', options, prompt }] : [];
};

export const XY8: Record<string, Record<string, AttackEffect>> = {
  // Parasect – Colorful Spores: up to 3 basic Energy cards from the deck, each a different type, each to a different Pokémon.
  'xy8-2': {
    'Colorful Spores': {
      run: (ctx) => void (ctx.me.deck.length && ctx.pend({ kind: 'pickFromDeck', source: 'Colorful Spores', filter: 'basicEnergy', attach: true, attachApart: true, distinct: 'type', count: 3, optional: true })),
    },
  },
  // Chesnaught BREAK – Tough Hammer: 30 to itself, and 30 to one of the opponent's Benched Pokémon.
  'xy8-12': {
    'Tough Hammer': {
      choices: (s) => opponentBenchChoice(s, "Tough Hammer: choose one of your opponent's Benched Pokémon to do 30 damage to"),
      run(ctx) {
        ctx.hit(160);
        ctx.selfDamage(30);
        if (ctx.choices.benchSlot !== undefined && ctx.opp.bench[ctx.choices.benchSlot]) ctx.damageBenched(ctx.opp, ctx.choices.benchSlot, 30);
      },
    },
  },
  // Quilava – Mini Eruption: the top card discarded, 30 more if it's an Energy card.
  'xy8-19': { 'Mini Eruption': { run: (ctx) => void ctx.hit(discardTopEnergy(ctx, 1) ? 60 : 30) } },
  // Typhlosion – Massive Eruption: the top 5 discarded, 80 for each Energy card among them.
  'xy8-20': { 'Massive Eruption': { run: (ctx) => void ctx.hit(80 * discardTopEnergy(ctx, 5)) } },
  // Houndoom-EX – Melting Horn: the top 2 cards of the opponent's deck discarded.
  'xy8-21': {
    'Melting Horn': {
      run(ctx) {
        const top = ctx.opp.deck.splice(0, 2);
        toDiscard(ctx.opp, ...top);
        ctx.log(`Melting Horn: discarded the top ${top.length} card${top.length === 1 ? '' : 's'} of the deck.`, ctx.opp.id);
      },
    },
  },
  // Seaking – Soaking Horn: 80 more if it was healed this turn.
  'xy8-28': { 'Soaking Horn': healedMore(10, 80) },
  // Starmie – Balance Bind: with as many Benched Pokémon as the opponent, the Defending Pokémon is Paralyzed.
  'xy8-30': {
    'Balance Bind': {
      run(ctx) {
        ctx.hit(30);
        if (ctx.me.bench.filter(Boolean).length === ctx.opp.bench.filter(Boolean).length) ctx.inflict('paralyzed');
      },
    },
  },
  // M Glalie-EX – Cryo Mouth: 150 more with 10 or more damage counters on it.
  'xy8-35': { 'Cryo Mouth': moreIf(100, 150, (ctx) => ctx.attacker.damage >= 100) },
  // Abomasnow – Ice Age: a Dragon Defending Pokémon is Paralyzed.
  'xy8-40': {
    'Ice Age': {
      run(ctx) {
        ctx.hit(80);
        if (hasType(ctx.defenderDef, 'dragon')) ctx.inflict('paralyzed');
      },
    },
  },
  // Vanilluxe – Frigid Breath: no Supporter or Stadium cards from either player's hand until the end of the player's next turn.
  'xy8-45': {
    'Frigid Breath': {
      run(ctx) {
        ctx.hit(30);
        ctx.me.noSupportersUntil = ctx.turn + 2;
        ctx.me.noStadiumsUntil = ctx.turn + 2;
        ctx.opp.noSupportersUntil = Math.max(ctx.opp.noSupportersUntil ?? 0, ctx.turn + 1);
        ctx.opp.noStadiumsUntil = Math.max(ctx.opp.noStadiumsUntil ?? 0, ctx.turn + 1);
        ctx.log("Frigid Breath: neither player can play Supporter or Stadium cards from the hand until the end of your next turn.");
      },
    },
  },
  // Raichu – Thunderclap Shot: 50 to each of the opponent's Pokémon-EX.
  'xy8-49': {
    'Thunderclap Shot': {
      run(ctx) {
        for (const p of inPlay(ctx.opp)) {
          if (!inPlayDef(ctx.state.cards, p).pokemonEX) continue;
          damageChosen(ctx, p === ctx.opp.active ? 'active' : ctx.opp.bench.indexOf(p), 50);
        }
      },
    },
  },
  // Gengar – Sinister Fog: the Defending Pokémon Poisoned, a damage counter on each Benched one. Creep Show: 3 or more damage
  // counters on the Defending Pokémon, it's Knocked Out.
  'xy8-60': {
    'Sinister Fog': {
      run(ctx) {
        ctx.inflict('poisoned');
        for (const p of ctx.opp.bench) if (p) putCounters(ctx, ctx.opp, p, 1);
      },
    },
    'Creep Show': {
      run(ctx) {
        if (ctx.defender.damage < 30) return ctx.log('Creep Show did nothing.');
        ctx.affectDefender(() => {
          ctx.defender.damage = Math.max(ctx.defender.damage, ctx.defenderDef.hp);
          ctx.log(`Creep Show: ${ctx.defenderDef.name} is Knocked Out.`, ctx.opp.id);
        });
      },
    },
  },
  // Mewtwo-EX (XY107, its first print) – Damage Change: its damage counters and the Defending Pokémon's switched.
  'xyp-XY107': {
    'Damage Change': {
      run(ctx) {
        const [mine, theirs] = [ctx.attacker.damage, ctx.defender.damage];
        if (mine === theirs) return ctx.log('Damage Change did nothing.');
        ctx.affectDefender(() => {
          ctx.attacker.damage = theirs;
          ctx.defender.damage = mine;
          if (mine > theirs) countersMoved(ctx.state, ctx.attacker, mine - theirs);
          else countersMoved(ctx.state, ctx.defender, theirs - mine);
          ctx.log(`Damage Change: switched the damage counters on ${pokemonName(ctx.state, ctx.attacker)} and ${pokemonName(ctx.state, ctx.defender)}.`);
        });
      },
    },
  },
  // M Mewtwo-EX – Vanishing Strike: with a Stadium in play, 50 more, its damage changed by nothing on the Defending Pokémon but Weakness.
  'xy8-63': {
    'Vanishing Strike': {
      run: (ctx) => void (stadiumInPlay(ctx.state) ? ctx.hit(200, { swift: true, keepWeakness: true }) : ctx.hit(150)),
    },
  },
  // M Mewtwo-EX – Psychic Infinity: 30 more for each Energy on both Active Pokémon; no Weakness.
  'xy8-64': {
    'Psychic Infinity': {
      run: (ctx) => void ctx.hit(10 + 30 * (energyAmount(ctx, ctx.attacker) + energyAmount(ctx, ctx.defender)), { noWeakness: true }),
    },
  },
  // Kirlia – Beckon: a Supporter card from the discard pile into the hand.
  'xy8-69': {
    Beckon: { run: (ctx) => void (ctx.me.discard.some((c) => !!trainerEffect(c.defId)?.supporter) && ctx.pend({ kind: 'discardToHand', source: 'Beckon', count: 1, filter: 'supporter', exact: true })) },
  },
  // Woobat – Odor Sleuth: heads, a card from the discard pile into the hand (Reverse Edge, with no damage).
  'xy8-71': {
    'Odor Sleuth': {
      run(ctx) {
        if (ctx.flip() && ctx.me.discard.length) ctx.pend({ kind: 'discardToHand', source: 'Odor Sleuth', count: 1, filter: 'any' });
      },
    },
  },
  // Swoobat – Returning Echo: tails, it and its cards return to the hand.
  'xy8-72': {
    'Returning Echo': {
      run(ctx) {
        ctx.hit(60);
        if (!ctx.flip()) ctx.after(() => returnSelf(ctx));
      },
    },
  },
  // Beheeyem – Mind Bullet: 20 to one of the opponent's Pokémon for each Energy attached to it.
  'xy8-74': {
    'Mind Bullet': {
      choices: (s) => opponentTargets(s, "Mind Bullet: choose one of your opponent's Pokémon (20 damage for each Energy attached to it)"),
      run(ctx) {
        const t = ctx.choices.oppTarget ?? 'active';
        const p = t === 'active' ? ctx.opp.active : ctx.opp.bench[t];
        if (p) damageChosen(ctx, t, 20 * energyAmount(ctx, p));
      },
    },
  },
  // Marowak – Bone Windmill: against a Pokémon-EX, it switches with one of the player's Benched Pokémon after the damage.
  'xy8-78': {
    'Bone Windmill': {
      choices: (s) => (inPlayDef(s.cards, s.defender).pokemonEX ? ownBenchChoice(s, 'Bone Windmill: choose one of your Benched Pokémon to switch with Marowak') : []),
      run(ctx) {
        ctx.hit(60);
        const slot = ctx.choices.ownBenchSlot;
        if (ctx.defenderDef.pokemonEX && slot !== undefined && ctx.me.bench[slot]) ctx.after(() => ctx.me.active === ctx.attacker && ctx.switchOwn(slot));
      },
    },
  },
  // Piloswine – Gathering Footsteps: 10 more for each Colorless in the Retreat Costs of the player's Swinub, Piloswine and Mamoswine.
  'xy8-81': {
    'Gathering Footsteps': {
      run(ctx) {
        const line = inPlay(ctx.me).filter((p) => ['Swinub', 'Piloswine', 'Mamoswine'].includes(inPlayDef(ctx.state.cards, p).name));
        ctx.hit(30 + 10 * line.reduce((n, p) => n + retreatCost(p, ctx.state.cards, [ctx.me, ctx.opp], activeStadium(ctx.state)?.card), 0));
      },
    },
  },
  // Mamoswine – Primordial Boom: 40 more with the player's Stadium in play; 40 healed from it with the opponent's.
  'xy8-82': {
    'Primordial Boom': {
      run(ctx) {
        const owner = stadiumInPlay(ctx.state)?.owner;
        ctx.hit(owner === ctx.me.id ? 120 : 80);
        if (owner === ctx.opp.id) ctx.heal(40);
      },
    },
  },
  // Gallade – Sensitive Blade: 70 more if the player played a Supporter card this turn.
  'xy8-84': { 'Sensitive Blade': moreIf(60, 70, (ctx) => ctx.me.supporterTurn === ctx.turn) },
  // Meloetta – Accelerating Spin: 2 Fighting Energy cards from the discard pile attached to it, then it switches with a Benched Pokémon.
  'xy8-85': {
    'Accelerating Spin': {
      choices: (s) => ownBenchChoice(s, 'Accelerating Spin: choose one of your Benched Pokémon to switch with Meloetta'),
      run(ctx) {
        const slot = ctx.choices.ownBenchSlot;
        const switched = slot !== undefined && !!ctx.me.bench[slot];
        if (switched) ctx.switchOwn(slot);
        const at = ctx.me.active === ctx.attacker ? 'active' : ctx.me.bench.indexOf(ctx.attacker);
        if (at === -1) return;
        if (ctx.me.discard.some((c) => { const d = lookupCard(ctx.state.cards, c.defId); return d.kind === 'energy' && !d.anyType && d.energyType === 'fighting'; })) {
          ctx.pend({ kind: 'attachFromDiscard', source: 'Accelerating Spin', count: 2, target: at, type: 'fighting', typedCards: true });
        }
      },
    },
  },
  // Yveltal – Pitch-Black Spear: 60 to one of the opponent's Benched Pokémon-EX.
  'xy8-94': {
    'Pitch-Black Spear': {
      choices(s): ChoiceSpec[] {
        const options = benchedSlots(s.opponentBench).filter((i) => inPlayDef(s.cards, s.opponentBench[i]!).pokemonEX);
        return options.length ? [{ kind: 'opponentBench', options, prompt: "Pitch-Black Spear: choose one of your opponent's Benched Pokémon-EX to do 60 damage to" }] : [];
      },
      run(ctx) {
        const slot = ctx.choices.benchSlot;
        const p = slot === undefined ? null : ctx.opp.bench[slot];
        if (!p || !inPlayDef(ctx.state.cards, p).pokemonEX) return ctx.log('Pitch-Black Spear did nothing.');
        ctx.damageBenched(ctx.opp, slot!, 60);
      },
    },
  },
  // Bronzor – Payback: 60 more if the opponent has only 1 Prize card left.
  'xy8-95': { Payback: moreIf(10, 60, (ctx) => ctx.opp.prizes.length === 1) },
  // Granbull – Startling Bark: Amoonguss's Astonish. Tantrum: it's Confused.
  'xy8-99': {
    'Startling Bark': same(() => BW8['bw8-13']?.Astonish),
    Tantrum: {
      run(ctx) {
        ctx.hit(120);
        ctx.confuseSelf();
      },
    },
  },
  // Flabébé – Wish: Delibird's Present.
  'xy8-101': { Wish: same(() => BW7['bw7-38']?.Present) },
  // Aromatisse – Heavy Perfume: the Defending Pokémon Confused, 6 damage counters on it for Confusion instead of 3 (Magical Step's 60).
  'xy8-106': {
    'Heavy Perfume': {
      run(ctx) {
        ctx.inflict('confused');
        if (ctx.defender.condition === 'confused') ctx.affectDefender((e) => (e.magicalStep = true));
      },
    },
  },
  // Xerneas – Rainbow Force: 30 more for each type among the player's Benched Pokémon. Power Creation: 80 more if healed this turn.
  'xy8-107': {
    'Rainbow Force': {
      run(ctx) {
        const types = new Set<EnergyType>(ctx.me.bench.flatMap((p) => (p ? typesOf(inPlayDef(ctx.state.cards, p)) : [])));
        ctx.hit(10 + 30 * types.size);
      },
    },
    'Power Creation': healedMore(80, 80),
  },
  // Fraxure – Dragon Slayer: 40 more to a Dragon Pokémon.
  'xy8-110': { 'Dragon Slayer': moreIf(60, 40, (ctx) => hasType(ctx.defenderDef, 'dragon')) },
  // Haxorus – Dragon Dance: while it's the Active Pokémon, its attacks do 100 more (PokemonEffects.danceBoost, attacks.ts).
  'xy8-111': {
    'Dragon Dance': {
      run(ctx) {
        (ctx.attacker.effects ??= {}).danceBoost = true;
        ctx.log(`Dragon Dance: while ${pokemonName(ctx.state, ctx.attacker)} is your Active Pokémon, its attacks do 100 more damage.`);
      },
    },
  },
  // Meowth – Exhausted Tackle: heads 30 to the Defending Pokémon, tails 30 to itself.
  'xy8-114': {
    'Exhausted Tackle': {
      run(ctx) {
        if (ctx.flip()) ctx.hit(30);
        else ctx.selfDamage(30);
      },
    },
  },
  // Noctowl – High Flight: both hands shown, 20 for each Item card among them.
  'xy8-120': {
    'High Flight': {
      run(ctx) {
        // Bodyguard: only the player's own hand is revealed and counted.
        const sides = ctx.handGuarded() ? [ctx.me] : [ctx.me, ctx.opp];
        const items = sides.flatMap((p) => p.hand).filter((c) => isItemCard(ctx.state.cards, c)).length;
        for (const p of sides) ctx.log(`High Flight: revealed ${p.hand.length ? p.hand.map((c) => lookupCard(ctx.state.cards, c.defId).name).join(', ') : 'an empty hand'}.`, p.id);
        ctx.hit(20 * items);
      },
    },
  },
  // Starly – Call for Pals: any number of Starly from the deck onto the Bench.
  'xy8-125': { 'Call for Pals': { run: (ctx) => void (ctx.me.deck.length && ctx.pend({ kind: 'pickFromDeck', source: 'Call for Pals', filter: 'basicNamed', name: 'Starly', toBench: true, optional: true, count: 8 })) } },
  // Staraptor – Cyclone Slash: the opponent switches first, their pick (engine.ts' preAttackQuestion), then 70.
  'xy8-127': { 'Cyclone Slash': { askOpponent: 'switchFirst', run: (ctx) => void ctx.hit(70) } },
};
