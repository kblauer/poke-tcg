// BREAKpoint (xy9) attack effects, by card id and attack name: the ones the shared wordings (ex-templates.ts, XY_TEMPLATES:
// Stormy Seas) and the word-for-word reprints (bw-reprints.ts) don't play.
// Screech's 60 more is Sand Eject's (`exposed`, after Weakness and Resistance, on the attacking player's next turn); Super Fang
// puts damage counters as False Swipe does; Reflective Shield is Spike Armor's with 5 damage counters; Moon Barrier is
// Safeguard's for Dragon Pokémon (`dragonProof`); Shadow Stitching is Hex Maniac's for the opponent's Pokémon only
// (PlayerState.stitchedUntil, garbotoxinStops); Watch and Learn copies the attack as Sketch does (its own questions, not what
// it costs), from the attack the opponent's Pokémon used last (PlayerState.attackedWith); Parting Shot's 60 less is Charm's;
// Roll Up discards as Flutter Trick does (`oppHandTrainer` with `place: 'discard'`), Act Cute is Professor Oak's Visit's
// question for the opponent (`handToDeck` to the bottom), Never Enough Reheat's (`discardFromHand`'s `drawEach`).
// From the text, agreed with the user (2026-12-13): Boo-Hoo's Asleep comes from any Energy card attached from the opponent's hand to
// the Defending Pokémon on their next turn, by an effect too (energyFromHand), while it stays the Active Pokémon; Scrape Down
// needs damage counters on the attacker as the attack begins; Eruption counts Energy cards, basic or Special, among the 2
// cards discarded (the opponent's first); Walk-Off Homer wins once the attack is over, before anything else is checked;
// Blast Geyser's choice is asked before the attack, its 20 more for each Water Energy provided (Rainbow Energy too), the 2
// cards discarded after the damage (all there are if fewer); Aqua Turbo's 2 Water Energy cards are basic or Special, the
// Benched Pokémon picked before the attack (no search without one; the player may take fewer); Siphon Off attaches exactly
// 3 Energy cards, any kind (all there are if fewer); Shadow Stitching stops every Ability of the opponent's, whatever protects
// their Pokémon from the attack's effects, and doesn't stop the attacking player's own; Moonlight Slash's Water Energy is an
// Energy card providing Water (Rainbow Energy too), asked before the attack; Crashing Bolt reads the printed Resistance (and
// the second one, where a card has two); Energy Present and Mighty Wind's Benched Pokémon is picked before the attack, the
// cards attached one at a time from the hand (the player may stop); Painful Sword counts each Pokémon's damage counters as
// the attack begins, and puts the counters (not damage: protections from damage don't stop them, those from the attack's
// effects do); Watch and Learn copies the attack the opponent's Pokémon used on their last turn wherever that Pokémon is now,
// never Watch and Learn itself; Turbo Assault's Energy card is any kind, to any of the player's Pokémon, picked before the
// attack; Roll Up shows the opponent's hand only with any heads, and the attacking player picks the cards; Otherworldly
// Return's Trainer card is picked before the attack; Parting Shot switches only with a Benched Pokémon (the 60 less still on
// the Defending Pokémon with none); Gale Thrust counts a Pokémon that was Active as the turn began, went to the Bench and
// came back (as Surprise Strike); Iron Crusher's choice is asked before the attack, the card discarded after the damage, the
// Stadium either player's; Spike Lash reads each Retreat Cost as it is now (its effects applied), the Active Pokémon's damage
// with Weakness and Resistance; Dirty Shock discards the Tools after the Poison (both stopped by protection from the attack's
// effects); Big Charge counts Primal Reversion as Mega Evolution; Act Cute does nothing with an empty hand.
import { type AttackContext, type AttackEffect, type AttackSituation, type ChoiceSpec } from '../attacks.js';
import { isTrainerCard, lookupCard, namesMatch, type Attack } from '../cards.js';
import { counts, discardTool, energyPool, isEnergyCardOf, isSpecialEnergy, retireStadium, retreatCost } from '../engine.js';
import { toDiscard, baseUid, cleanCard, inPlayDef, pokemonName, activeStadium, stadiumInPlay, stadiumInPlayName, opponentsLastTurn } from '../status.js';
import { benchedSlots, damageChosen, energyCardOf, headsUntilTails, inPlay, targetOf } from './common.js';
import { putCounters } from './ex2.js';
import { attackEffect } from './index.js';

/** The player's Benched Pokémon, as targets of an `ownBench` question (`optional`: "you may"). */
const ownBenchChoice = (s: Pick<AttackSituation, 'ownBench'>, prompt: string, optional = false): ChoiceSpec[] => {
  const options = benchedSlots(s.ownBench);
  return options.length ? [{ kind: 'ownBench', options: optional ? [-1, ...options] : options, prompt, ...(optional && { optional }) }] : [];
};

/** The chosen Benched Pokémon of `ownBenchChoice`, if it's still there (-1: none). */
const chosenBench = (ctx: AttackContext) => (ctx.choices.ownBenchSlot !== undefined && ctx.choices.ownBenchSlot >= 0 && ctx.me.bench[ctx.choices.ownBenchSlot] ? ctx.choices.ownBenchSlot : undefined);

/** The top `n` cards of `side`'s deck discarded (logged); the cards. */
function discardTop(ctx: AttackContext, side: AttackContext['me'], n: number) {
  const top = side.deck.splice(0, n);
  toDiscard(side, ...top);
  if (top.length) ctx.log(`Discarded ${top.map((c) => lookupCard(ctx.state.cards, c.defId).name).join(', ')} from the top of the deck.`, side.id);
  else ctx.log('The deck is empty.', side.id);
  return top;
}

/** Up to `count` Energy cards from the hand to the Benched Pokémon picked before the attack (Energy Present, Mighty Wind). */
function benchFromHand(ctx: AttackContext, count: number, source: string) {
  const slot = chosenBench(ctx);
  if (slot === undefined || !ctx.me.hand.some((c) => lookupCard(ctx.state.cards, c.defId).kind === 'energy')) return;
  ctx.pend({ source, kind: 'attachFromHand', count, target: slot });
}

/** Watch and Learn: the attack the opponent's Pokémon used on their last turn (never Watch and Learn itself). */
function watched(s: Pick<AttackSituation, 'opponentLastAttack' | 'turn' | 'opponentLastTurn'>): { attack: Attack; source: string } | undefined {
  const last = s.opponentLastAttack;
  return last && last.turn === opponentsLastTurn(s.turn, s.opponentLastTurn) && last.attack.name !== 'Watch and Learn' ? last : undefined;
}

/** Moonlight Slash: the Energy cards on it providing Water. */
const waterOn = (s: Pick<AttackSituation, 'attacker' | 'cards'>) => s.attacker.energy.filter((e) => !e.provides && (energyCardOf(s.cards, e, 'water') || isEnergyCardOf(e, s.cards, 'water')));

/** Iron Crusher: the Special Energy cards on the Defending Pokémon. */
const specialsOn = (s: Pick<AttackSituation, 'defender' | 'cards'>) => s.defender.energy.filter((e) => !e.provides && isSpecialEnergy(s.cards, e));

export const XY9: Record<string, Record<string, AttackEffect>> = {
  // Kricketune – Screech: attacks do 60 more to the Defending Pokémon during the player's next turn.
  'xy9-6': {
    Screech: {
      run(ctx) {
        ctx.affectDefender((e) => {
          e.exposed = { amount: 60, turn: ctx.turn + 2 };
          ctx.log(`Attacks do 60 more damage to ${ctx.defenderDef.name} during your next turn.`);
        });
      },
    },
  },
  // Lilligant – Boo-Hoo: an Energy card attached from the opponent's hand to the Defending Pokémon next turn makes it Asleep.
  'xy9-8': {
    'Boo-Hoo': {
      run(ctx) {
        ctx.hit(20);
        ctx.affectDefender((e) => {
          e.booHoo = ctx.turn + 1;
          ctx.log(`If an Energy card is attached to ${ctx.defenderDef.name} from the hand next turn, it will be Asleep.`, ctx.opp.id);
        });
      },
    },
  },
  // Durant – Scrape Down: with damage counters on it, the top 4 cards of the opponent's deck discarded.
  'xy9-9': {
    'Scrape Down': {
      run(ctx) {
        if (!ctx.attacker.damage) return ctx.log('Scrape Down did nothing.');
        discardTop(ctx, ctx.opp, 4);
      },
    },
  },
  // Camerupt – Eruption: each player's top card discarded, 60 more for each Energy card among them.
  'xy9-13': {
    Eruption: {
      run(ctx) {
        const energy = [ctx.opp, ctx.me].flatMap((side) => discardTop(ctx, side, 1)).filter((c) => lookupCard(ctx.state.cards, c.defId).kind === 'energy').length;
        ctx.hit(80 + 60 * energy);
      },
    },
  },
  // Slowbro – Walk-Off Homer: with only 1 Prize card left, the player wins.
  'xy9-20': {
    'Walk-Off Homer': {
      run(ctx) {
        if (ctx.me.prizes.length !== 1) return ctx.log('Walk-Off Homer did nothing.');
        ctx.state.winner = ctx.me.id;
        ctx.log('Walk-Off Homer: you win the game!');
      },
    },
  },
  // Shellder – Clamp: heads, 30 and Paralyzed; tails, nothing.
  'xy9-23': {
    Clamp: {
      run(ctx) {
        if (!ctx.flip()) return ctx.log('Clamp did nothing.');
        ctx.hit(30);
        ctx.inflict('paralyzed');
      },
    },
  },
  // Cloyster – Sudden Grip: Paralyzed if it evolved from Shellder this turn.
  'xy9-24': {
    'Sudden Grip': {
      run(ctx) {
        ctx.hit(10);
        const under = ctx.attacker.evolvedFrom.at(-1);
        if (ctx.attacker.playedTurn === ctx.turn && under && namesMatch(lookupCard(ctx.state.cards, under.defId).name, 'Shellder')) ctx.inflict('paralyzed');
      },
    },
  },
  // M Gyarados-EX – Blast Geyser: if the player likes, 20 more for each Water Energy attached, and the top 2 cards of their deck discarded.
  'xy9-27': {
    'Blast Geyser': {
      choices: () => [{ kind: 'boost', options: [true, false], prompt: 'Blast Geyser: do 20 more damage for each Water Energy attached to M Gyarados-EX, and discard the top 2 cards of your deck?' }],
      run(ctx) {
        const water = energyPool(ctx.attacker, ctx.state.cards).filter((e) => counts(e, 'water')).length;
        ctx.hit(ctx.choices.boost ? 120 + 20 * water : 120);
        if (ctx.choices.boost) discardTop(ctx, ctx.me, 2);
      },
    },
  },
  // Palkia-EX – Aqua Turbo: 2 Water Energy cards from the deck onto one of the player's Benched Pokémon.
  'xy9-31': {
    'Aqua Turbo': {
      choices: (s) => ownBenchChoice(s, 'Aqua Turbo: choose one of your Benched Pokémon to attach 2 Water Energy cards to'),
      run(ctx) {
        ctx.hit(40);
        const slot = chosenBench(ctx);
        if (slot !== undefined && ctx.me.deck.length) ctx.pend({ kind: 'pickFromDeck', source: 'Aqua Turbo', filter: 'typedEnergy', type: 'water', optional: true, count: 2, attachTo: slot });
      },
    },
  },
  // Seismitoad – Siphon Off: 3 Energy cards from the discard pile onto it.
  'xy9-35': {
    'Siphon Off': {
      choices(s): ChoiceSpec[] {
        const energy = s.ownDiscard.filter((c) => lookupCard(s.cards, c.defId).kind === 'energy');
        const n = Math.min(3, energy.length);
        return n ? [{ kind: 'ownDiscard', min: n, max: n, options: energy, prompt: `Siphon Off: choose ${n} Energy card${n === 1 ? '' : 's'} from your discard pile to attach to Seismitoad` }] : [];
      },
      run(ctx) {
        const picked = ctx.me.discard.filter((c) => ctx.choices.discardUids?.includes(c.uid) && lookupCard(ctx.state.cards, c.defId).kind === 'energy');
        if (!picked.length) return ctx.log('Siphon Off: no Energy cards in the discard pile.');
        ctx.me.discard = ctx.me.discard.filter((c) => !picked.includes(c));
        ctx.attacker.energy.push(...picked);
        ctx.log(`Attached ${picked.map((c) => lookupCard(ctx.state.cards, c.defId).name).join(', ')} from the discard pile to Seismitoad.`);
      },
    },
  },
  // Greninja – Shadow Stitching: the opponent's Pokémon have no Abilities until the end of their next turn. Moonlight Slash:
  // a Water Energy may go back to the hand for 20 more.
  'xy9-40': {
    'Shadow Stitching': {
      run(ctx) {
        ctx.hit(40);
        ctx.opp.stitchedUntil = ctx.turn + 1;
        ctx.log("Shadow Stitching: your opponent's Pokémon have no Abilities until the end of their next turn.");
      },
    },
    'Moonlight Slash': {
      choices: (s): ChoiceSpec[] => (waterOn(s).length ? [{ kind: 'ownEnergyUpTo', max: 1, options: waterOn(s), prompt: 'Moonlight Slash: you may choose a Water Energy to return to your hand for 20 more damage' }] : []),
      run(ctx) {
        const card = waterOn({ attacker: ctx.attacker, cards: ctx.state.cards }).find((e) => ctx.choices.energyUids?.includes(e.uid));
        if (card) {
          ctx.attacker.energy = ctx.attacker.energy.filter((e) => e !== card);
          ctx.me.hand.push(cleanCard(card));
          ctx.log(`Returned ${lookupCard(ctx.state.cards, card.defId).name} to the hand.`);
        }
        ctx.hit(card ? 80 : 60);
      },
    },
  },
  // Zebstrika – Crashing Bolt: 60 more against Fighting Resistance.
  'xy9-49': {
    'Crashing Bolt': {
      run: (ctx) => void ctx.hit(ctx.defenderDef.resistance?.type === 'fighting' || ctx.defenderDef.moreResistance?.includes('fighting') ? 110 : 50),
    },
  },
  // Sigilyph – Reflective Shield: damaged by an attack next turn, 5 damage counters on the Attacking Pokémon.
  'xy9-55': {
    'Reflective Shield': {
      run(ctx) {
        (ctx.attacker.effects ??= {}).reflectiveShield = ctx.turn + 1;
        ctx.log('Reflective Shield: if Sigilyph is damaged by an attack next turn, 5 damage counters go on the Attacking Pokémon.');
      },
    },
  },
  // Meowstic – Energy Present: up to 2 Energy cards from the hand onto one of the player's Benched Pokémon.
  'xy9-59': {
    'Energy Present': {
      choices: (s) => ownBenchChoice(s, 'Energy Present: choose one of your Benched Pokémon to attach up to 2 Energy cards to'),
      run: (ctx) => benchFromHand(ctx, 2, 'Energy Present'),
    },
  },
  // Aegislash – Painful Sword: as many damage counters again on each of the opponent's Pokémon.
  'xy9-62': {
    'Painful Sword': {
      run(ctx) {
        const each = inPlay(ctx.opp).map((p) => [p, Math.floor(p.damage / 10)] as const);
        if (!each.some(([, n]) => n)) return ctx.log("Painful Sword: your opponent's Pokémon have no damage counters.");
        for (const [p, n] of each) putCounters(ctx, ctx.opp, p, n);
      },
    },
  },
  // Sudowoodo – Watch and Learn: the attack the opponent's Pokémon used last turn, as this attack.
  'xy9-67': {
    'Watch and Learn': {
      // The copied attack's own questions (as Sketch).
      choices(s, c) {
        const copied = watched(s);
        return (copied && attackEffect(copied.source, copied.attack.name)?.choices?.(s, c)) ?? [];
      },
      run(ctx) {
        const copied = watched({ opponentLastAttack: ctx.opp.attackedWith, turn: ctx.turn });
        if (!copied) return ctx.log('Watch and Learn: your opponent\'s Pokémon used no attack last turn.');
        ctx.log(`Watch and Learn copies ${copied.attack.name}.`);
        ctx.useAttack(copied.attack, copied.source);
      },
    },
  },
  // Gible – Never Enough: a card from the hand discarded, then 2 drawn.
  'xy9-68': {
    'Never Enough': {
      run(ctx) {
        if (!ctx.me.hand.length) return ctx.log('Never Enough: no cards in the hand to discard.');
        ctx.pend({ source: 'Never Enough', kind: 'discardFromHand', count: 1, drawEach: 2 });
      },
    },
  },
  // Garchomp – Turbo Assault: an Energy card from the discard pile onto one of the player's Pokémon.
  'xy9-70': {
    'Turbo Assault': {
      choices(s): ChoiceSpec[] {
        const energy = s.ownDiscard.filter((c) => lookupCard(s.cards, c.defId).kind === 'energy');
        if (!energy.length) return [];
        return [
          { kind: 'ownDiscard', min: 1, max: 1, options: energy, prompt: 'Turbo Assault: choose an Energy card from your discard pile' },
          { kind: 'ownPokemon', options: ['active', ...benchedSlots(s.ownBench)], prompt: 'Turbo Assault: choose one of your Pokémon to attach it to' },
        ];
      },
      run(ctx) {
        ctx.hit(60);
        const card = ctx.me.discard.find((c) => ctx.choices.discardUids?.includes(c.uid) && lookupCard(ctx.state.cards, c.defId).kind === 'energy');
        const t = ctx.choices.ownTarget ?? 'active';
        const to = t === 'active' ? ctx.me.active : ctx.me.bench[t];
        if (!card || !to) return;
        ctx.me.discard = ctx.me.discard.filter((c) => c !== card);
        to.energy.push(card);
        ctx.log(`Attached ${lookupCard(ctx.state.cards, card.defId).name} from the discard pile to ${pokemonName(ctx.state, to)}.`);
      },
    },
  },
  // Shiftry – Roll Up: 3 coins; with any heads, the opponent's hand shown and a card of it discarded for each heads.
  // Otherworldly Return: a Trainer card from the discard pile into the hand.
  'xy9-73': {
    'Roll Up': {
      run(ctx) {
        const heads = ctx.flips(3);
        if (!heads) return ctx.log('Roll Up did nothing.');
        if (ctx.handGuarded()) return;
        ctx.log(`Your opponent's hand: ${ctx.opp.hand.map((c) => lookupCard(ctx.state.cards, c.defId).name).join(', ') || 'no cards'}.`);
        if (ctx.opp.hand.length) ctx.pend({ source: 'Roll Up', kind: 'oppHandTrainer', any: true, count: Math.min(heads, ctx.opp.hand.length), exact: true, place: 'discard' });
      },
    },
    'Otherworldly Return': {
      choices(s): ChoiceSpec[] {
        const trainers = s.ownDiscard.filter((c) => isTrainerCard(lookupCard(s.cards, c.defId)));
        return trainers.length ? [{ kind: 'ownDiscard', min: 1, max: 1, options: trainers, prompt: 'Otherworldly Return: choose a Trainer card from your discard pile to put into your hand' }] : [];
      },
      run(ctx) {
        ctx.hit(60);
        const card = ctx.me.discard.find((c) => ctx.choices.discardUids?.includes(c.uid) && isTrainerCard(lookupCard(ctx.state.cards, c.defId)));
        if (!card) return;
        ctx.me.discard = ctx.me.discard.filter((c) => c !== card);
        ctx.me.hand.push(card);
        ctx.log(`Put ${lookupCard(ctx.state.cards, card.defId).name} from the discard pile into the hand.`);
      },
    },
  },
  // Pangoro – Parting Shot: it switches with one of the player's Benched Pokémon; the Defending Pokémon's attacks do 60 less next turn.
  'xy9-75': {
    'Parting Shot': {
      choices: (s) => ownBenchChoice(s, 'Parting Shot: choose one of your Benched Pokémon to switch Pangoro with'),
      run(ctx) {
        ctx.hit(10);
        ctx.affectDefender((e) => {
          e.charm = { amount: 60, until: ctx.turn + 1 };
          ctx.log(`${ctx.defenderDef.name}'s attacks do 60 less damage next turn.`, ctx.opp.id);
        });
        const slot = chosenBench(ctx);
        if (slot !== undefined && ctx.me.active === ctx.attacker) ctx.switchOwn(slot);
      },
    },
  },
  // Scizor-EX – Gale Thrust: 60 more if it came in from the Bench this turn.
  'xy9-76': {
    'Gale Thrust': { run: (ctx) => void ctx.hit(ctx.me.turnStartActive !== baseUid(ctx.attacker) || ctx.attacker.becameActiveTurn === ctx.turn ? 110 : 50) },
  },
  // M Scizor-EX – Iron Crusher: if the player likes, a Special Energy card on the Defending Pokémon or the Stadium in play discarded.
  'xy9-77': {
    'Iron Crusher': {
      choices(s): ChoiceSpec[] {
        const specials = specialsOn(s);
        if (!specials.length && !s.stadiumCard) return [];
        const labels = ['Discard nothing', ...specials.map((e) => `Discard ${lookupCard(s.cards, e.defId).name} from your opponent's Active Pokémon`), ...(s.stadiumCard ? [`Discard ${lookupCard(s.cards, s.stadiumCard.defId).name}`] : [])];
        return [{ kind: 'amount', options: labels.map((_, i) => i), labels, prompt: 'Iron Crusher: you may discard a Special Energy card attached to your opponent\'s Active Pokémon or the Stadium in play' }];
      },
      run(ctx) {
        const specials = specialsOn({ defender: ctx.defender, cards: ctx.state.cards });
        ctx.hit(120);
        const pick = ctx.choices.amount ?? 0;
        if (pick >= 1 && pick <= specials.length) ctx.discardDefenderEnergy(specials[pick - 1]!.uid);
        else if (pick === specials.length + 1 && stadiumInPlay(ctx.state)) {
          ctx.log(`Discarded ${stadiumInPlayName(ctx.state)}.`);
          retireStadium(ctx.state);
        }
      },
    },
  },
  // Ferrothorn – Spike Lash: 10 to each of the opponent's Pokémon for each Colorless in its Retreat Cost.
  'xy9-80': {
    'Spike Lash': {
      run(ctx) {
        const each = inPlay(ctx.opp).map((p) => [targetOf(ctx.opp, p), retreatCost(p, ctx.state.cards, [ctx.opp, ctx.me], activeStadium(ctx.state)?.card)] as const);
        for (const [t, cost] of each) if (cost > 0) damageChosen(ctx, t, 10 * cost);
      },
    },
  },
  // Clefable – Moon Barrier: attacks by Dragon Pokémon do nothing to it next turn.
  'xy9-82': {
    'Moon Barrier': {
      run(ctx) {
        ctx.hit(30);
        (ctx.attacker.effects ??= {}).dragonProof = ctx.turn + 1;
        ctx.log("Attacks by Dragon Pokémon do nothing to Clefable during your opponent's next turn.");
      },
    },
  },
  // Togekiss-EX – Mighty Wind: an Energy card from the hand may go onto one of the player's Benched Pokémon.
  'xy9-83': {
    'Mighty Wind': {
      choices: (s) => ownBenchChoice(s, 'Mighty Wind: you may choose one of your Benched Pokémon to attach an Energy card from your hand to', true),
      run(ctx) {
        ctx.hit(20);
        benchFromHand(ctx, 1, 'Mighty Wind');
      },
    },
  },
  // Rattata – Dangerous Suspicion: a card drawn, then it switches with one of the player's Benched Pokémon.
  'xy9-87': {
    'Dangerous Suspicion': {
      choices: (s) => ownBenchChoice(s, 'Dangerous Suspicion: choose one of your Benched Pokémon to switch Rattata with'),
      run(ctx) {
        ctx.draw(1);
        const slot = chosenBench(ctx);
        if (slot !== undefined && ctx.me.active === ctx.attacker) ctx.switchOwn(slot);
      },
    },
  },
  // Raticate – Dirty Shock: the Defending Pokémon Poisoned, and every Pokémon Tool on it discarded.
  'xy9-88': {
    'Dirty Shock': {
      run(ctx) {
        ctx.inflict('poisoned');
        if (!(ctx.defender.attached ?? []).some((a) => a.tool) || !ctx.canAffect(ctx.opp, ctx.defender)) return;
        while ((ctx.defender.attached ?? []).some((a) => a.tool)) discardTool(ctx.state, ctx.opp, ctx.defender);
        ctx.log(`Discarded every Pokémon Tool attached to ${ctx.defenderDef.name}.`, ctx.opp.id);
      },
    },
  },
  // Raticate BREAK – Super Fang: damage counters on the Defending Pokémon until it has 10 HP left.
  'xy9-89': {
    'Super Fang': {
      run(ctx) {
        const left = inPlayDef(ctx.state.cards, ctx.defender).hp - ctx.defender.damage;
        if (left > 10) putCounters(ctx, ctx.opp, ctx.defender, Math.floor((left - 10) / 10));
        else ctx.log('Super Fang did nothing.');
      },
    },
  },
  // Stantler – Big Charge: 50 more with a Mega Evolution Pokémon on the player's Bench.
  'xy9-91': {
    'Big Charge': { run: (ctx) => void ctx.hit(ctx.me.bench.some((p) => p && inPlayDef(ctx.state.cards, p).stage === 'mega') ? 80 : 30) },
  },
  // Glameow – Act Cute: the opponent puts a card from their hand on the bottom of their deck.
  'xy9-93': {
    'Act Cute': {
      run(ctx) {
        if (!ctx.opp.hand.length) return ctx.log('Act Cute: your opponent has no cards in their hand.');
        ctx.opponentChooses({ source: 'Act Cute', kind: 'handToDeck', bottom: true });
      },
    },
  },
};
