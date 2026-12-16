// Guardians Rising (sm2) attack effects, by card id and attack name: the ones the shared wordings (ex-template-data.ts, the
// Sun & Moon words read by smWording) and the word-for-word reprints (bw-reprints.ts: the set's alternate prints, and
// Decidueye-GX, Incineroar-GX and Primarina-GX as Sun & Moon's) don't play. Its reprints of SM Black Star Promos
// (Tapu Koko-GX, Kommo-o-GX…) are played here, the promos as them (SMP_REPRINTS, smp.ts); Feint Attack and Future Sight are shared wordings the
// generator doesn't match (`template`, bw2.ts). Doom News is Supreme Victors Absol G's, Limitation EX Deoxys
// Sableye's, Sweet Kiss Plasma Storm Togetic's, Blown Kiss EX Unseen Forces Smoochum's; Copycat copies as Watch and Learn
// does; Shell Trap is Spike Armor's with 8 damage counters (`shellTrap`); Doom News's Knock Out is Doom Desire's (`delayed`).
// The CPUs' GX rules (AttackEffect's `cpuGX`; agreed with the user, 2026-12-15): Nitro Tank-GX with 3 or more Fire Energy cards
// in the discard pile, Tapu Cure-GX with 100 damage or more on the 2 most damaged Benched Pokémon, Algorithm-GX with 2 cards
// or fewer in the hand, Big Wheel-GX with 3 or fewer, Plea-GX with 2 Benched Pokémon or more, one of them evolved or with 2
// Energy cards or more.
// Agreed with the user (2026-12-15), from the text: Pollen Hazard's three Special Conditions are given Burned, Confused, then Poisoned
// (each through the usual protections); Kindle's own Energy is discarded as the attack's cost (an amount: Double Colorless
// Energy pays it), then one of the Defending Pokémon's Energy cards, picked before the attack; Bright Flame's "2 Fire Energy"
// and Blizzard Edge's and Super Zap Cannon's "2 Energy" are amounts (Gen 6's reading, the user's); Shell Trap's 8 counters go
// on the Attacking Pokémon whatever attack damages Turtonator-GX as the Active Pokémon during the opponent's next turn;
// Nitro Tank-GX's Fire Energy cards are basic or Special, each to one of the player's Pokémon clicked; Ice Path-GX moves the
// counters (not damage: no Weakness, Resistance or damage protections), nothing while the Defending Pokémon is protected from
// the attack's effects; Sludge Shock's Pokémon can't be healed through the opponent's next turn while it stays Active
// (`noHeal`, engine.ts' healBlock: every way of healing, damage counters moved off still allowed); Hyper Jump and Frozen
// Breath ask before the attack; Frozen Breath's "2 Water Energy" is an amount, from Energy cards providing Water (asked after
// the attack when the cards differ), Paralyzed only once they're discarded; All the Presents takes a card for each heads, the
// player may stop sooner; Roll Call finds each of the three names once, the player may stop sooner (Bench room permitting);
// Borne Ashore's Basic Pokémon is picked before the attack, from a discard pile whose owner has room on their Bench; Raging
// Floe, Facade and Berserk read the Pokémon as the attack begins; Heavy Slam reads the Retreat Cost as it is now (its effects
// applied), never below 0 damage; Feather Dance's 100 is Pom-Pom Punch's base damage on the player's next turn while
// Oricorio stays Active; Supernatural Dance counts the Pokémon cards in the opponent's discard pile; Copycat never copies
// Copycat; Finishing Stinger looks at the damage counters as the attack begins; Landslip counts the Energy cards, basic or
// Special, among the cards discarded (all there are if fewer than 3); Karate Chop never goes below 0; Raven's Claw counts the
// counters on all of the opponent's Pokémon, Active and Benched; Settle the Score counts the Prize cards the opponent took
// during their last turn (`PlayerState.prizesTaken`); The Wages of Fluff's 2 more Prize cards are for the Defending Pokémon
// Knocked Out (any way) during the player's next turn while it stays the Active Pokémon (`wagesOfFluff`); Power Whip counts
// the Energy provided; Bind Wound's Pokémon is picked before the coin; Swallow Dive needs Agility used by this Pokémon on the
// player's last turn; Hypno Roll does nothing unless Komala is Asleep; Plea-GX's 2 Benched Pokémon are the player's pick (all
// there are if fewer), none the attack can't affect; Tapu Cure-GX's 2 Benched Pokémon are the player's pick among the damaged
// ones; Hustling Strike counts the Benched Fire Pokémon; Bubble Beat counts the Water Energy provided on all of the player's
// Pokémon (Rainbow Energy too).
import { type AttackContext, type AttackEffect, type AttackSituation, type ChoiceSpec } from '../attacks.js';
import { scoopUpBlocked } from '../powers.js';
import { isBasicInPlay, isBasicPokemon, isGXAttack, isPokemonCard, isPokemonGX, lookupCard, type CardLibrary } from '../cards.js';
import { counts, energyPool, newInPlay, retreatCost, type CardInstance, type InPlayPokemon } from '../engine.js';
import { activeStadium, cardsOf, countersMoved, openBenchSlot, pokemonName, stadiumInPlay, toDiscard, opponentsLastTurn } from '../status.js';
import { isItemCard } from '../trainers.js';
import { attackEffect } from './index.js';
import { benchedSlots, discardOwnEnergy, energyCardOf, energyCards, headsUntilTails, inPlay, same } from './common.js';
import { shuffleIntoDeck } from './dp1.js';
import { energyAmount } from './ex1.js';
import { EX8 } from './ex8.js';
import { EX10 } from './ex10.js';
import { BW8 } from './bw8.js';
import { PL3 } from './pl3.js';
import { snipeChosen, template } from './bw2.js';

/** The opponent's Pokémon used an attack that isn't a GX attack (nor Copycat) during their last turn: that attack (Copycat). */
const copied = (s: Pick<AttackSituation, 'opponentLastAttack' | 'turn' | 'opponentLastTurn'>) => {
  const last = s.opponentLastAttack;
  return last && last.turn === opponentsLastTurn(s.turn, s.opponentLastTurn) && !isGXAttack(last.attack) && last.attack.name !== 'Copycat' ? last : undefined;
};

/** The Pokémon cards in a discard pile. */
const pokemonCards = (cards: AttackContext['state']['cards'], pile: CardInstance[]) => pile.filter((c) => isPokemonCard(lookupCard(cards, c.defId)));

/** Basic Pokémon in either discard pile whose owner has room on their Bench (Borne Ashore). */
const ashoreOptions = (s: AttackSituation) => {
  const basics = (pile: CardInstance[]) => pile.filter((c) => isBasicPokemon(lookupCard(s.cards, c.defId)));
  const room = (bench: (InPlayPokemon | null)[], limit?: number) => openBenchSlot({ bench, benchLimit: limit }, s.cards, s.stadium) >= 0;
  return [...(room(s.ownBench, s.ownBenchLimit) ? basics(s.ownDiscard) : []), ...(room(s.opponentBench, s.opponentBenchLimit) ? basics(s.opponentDiscard ?? []) : [])];
};

/** "Move all Energy from this Pokémon to your Benched Pokémon in any way you like" (Blue Surge-GX, Wings of the Moone): each where the player clicks. */
const energyToBench = (ctx: AttackContext, source: string) => {
  if (!ctx.attacker.energy.length || !ctx.me.bench.some(Boolean) || ctx.me.active !== ctx.attacker) return;
  const cards = ctx.attacker.energy;
  ctx.attacker.energy = [];
  ctx.pend({ kind: 'distributeEnergy', source, cards });
};

/** Its player's damaged Pokémon, as targets (Bind Wound). */
const damagedOwn = (s: AttackSituation) => [...(s.attacker.damage ? (['active'] as const) : []), ...benchedSlots(s.ownBench).filter((i) => s.ownBench[i]!.damage > 0)];

/** A Fire Energy card, basic or Special (Nitro Tank-GX). */
const fireCard = (cards: CardLibrary, c: CardInstance) => lookupCard(cards, c.defId).kind === 'energy' && energyCardOf(cards, c, 'fire');

// The set's Pokémon-GX.
const TURTONATOR_GX: Record<string, AttackEffect> = {
  // Shell Trap: damaged by an attack during the opponent's next turn, 8 damage counters on the Attacking Pokémon (attacks.ts).
  'Shell Trap': {
    run(ctx) {
      ctx.hit(20);
      (ctx.attacker.effects ??= {}).shellTrap = ctx.turn + 1;
      ctx.log(`Shell Trap: damage to ${ctx.attackerDef.name} next turn puts 8 damage counters on the Attacking Pokémon.`);
    },
  },
  // Nitro Tank-GX: 5 Fire Energy cards from the discard pile, each to one of the player's Pokémon.
  'Nitro Tank-GX': {
    cpuGX: (s) => s.ownDiscard.filter((c) => fireCard(s.cards, c)).length >= 3,
    run(ctx) {
      if (ctx.me.discard.some((c) => fireCard(ctx.state.cards, c))) ctx.pend({ kind: 'attachFromDiscard', source: 'Nitro Tank-GX', count: 5, type: 'fire', typedCards: true });
      else ctx.log('Nitro Tank-GX: no Fire Energy cards in the discard pile.');
    },
  },
};

const NINETALES_GX: Record<string, AttackEffect> = {
  // Ice Path-GX: every damage counter on it moved to the Defending Pokémon.
  'Ice Path-GX': {
    run(ctx) {
      const n = ctx.attacker.damage;
      if (!n) return ctx.log('Ice Path-GX: there are no damage counters to move.');
      if (!ctx.canAffect(ctx.opp, ctx.defender)) return;
      ctx.attacker.damage = 0;
      countersMoved(ctx.state, ctx.attacker, n);
      ctx.defender.damage += n;
      ctx.log(`Ice Path-GX: moved ${n / 10} damage counter${n === 10 ? '' : 's'} to ${ctx.defenderDef.name}.`);
    },
  },
};

const WISHIWASHI_GX: Record<string, AttackEffect> = {
  'Blue Surge-GX': {
    run(ctx) {
      ctx.hit(220);
      energyToBench(ctx, 'Blue Surge-GX');
    },
  },
};

const TOXAPEX_GX: Record<string, AttackEffect> = {
  'Total Shelter-GX': {
    run(ctx) {
      ctx.hit(150);
      ctx.protect('preventAll');
    },
  },
};

const TAPU_LELE_GX: Record<string, AttackEffect> = {
  // Energy Drive: 20 for each Energy attached to both Active Pokémon, without Weakness or Resistance.
  'Energy Drive': { run: (ctx) => void ctx.hit(20 * (energyAmount(ctx, ctx.attacker) + energyAmount(ctx, ctx.defender)), { weakness: false }) },
  // Tapu Cure-GX: all damage healed from 2 of the player's damaged Benched Pokémon.
  'Tapu Cure-GX': {
    cpuGX: (s) => s.ownBench.map((p) => p?.damage ?? 0).sort((a, b) => b - a).slice(0, 2).reduce((n, d) => n + d, 0) >= 100,
    choices(s): ChoiceSpec[] {
      const options = benchedSlots(s.ownBench).filter((i) => s.ownBench[i]!.damage > 0);
      return options.length ? [{ kind: 'ownBenchMany', count: 2, options, prompt: 'Choose 2 of your Benched Pokémon to heal all damage from' }] : [];
    },
    run(ctx) {
      for (const slot of ctx.choices.ownBenchSlots ?? []) {
        const p = ctx.me.bench[slot];
        if (!p?.damage) continue;
        ctx.log(`Tapu Cure-GX: healed ${p.damage} damage from ${pokemonName(ctx.state, p)}.`);
        p.damage = 0;
      }
    },
  },
};

const LYCANROC_GX: Record<string, AttackEffect> = { 'Dangerous Rogue-GX': { run: (ctx) => void ctx.hit(50 * benchedSlots(ctx.opp.bench).length) } };

const METAGROSS_GX: Record<string, AttackEffect> = {
  'Algorithm-GX': { ...template('searchCardsXY', 0, 'Algorithm-GX', 5), cpuGX: (s) => (s.ownHand?.length ?? 99) <= 2 && s.turn > 2 },
};

const SYLVEON_GX: Record<string, AttackEffect> = {
  // Plea-GX: 2 of the opponent's Benched Pokémon and every card with them into their hand.
  'Plea-GX': {
    cpuGX: (s) => {
      const bench = s.opponentBench.filter((p): p is InPlayPokemon => !!p);
      return bench.length >= 2 && bench.some((p) => p.evolvedFrom.length || p.energy.length >= 2);
    },
    choices(s): ChoiceSpec[] {
      const options = benchedSlots(s.opponentBench);
      return options.length ? [{ kind: 'opponentBenchMany', count: 2, options, prompt: "Choose 2 of your opponent's Benched Pokémon to put into their hand" }] : [];
    },
    run(ctx) {
      for (const slot of ctx.choices.benchSlots ?? []) {
        const p = ctx.opp.bench[slot];
        if (!p || !ctx.canAffect(ctx.opp, p)) continue;
        const blocked = scoopUpBlocked(ctx.state, ctx.opp, p);
        if (blocked) {
          ctx.log(blocked, ctx.opp.id);
          continue;
        }
        ctx.opp.bench[slot] = null;
        ctx.opp.hand.push(...cardsOf(p));
        ctx.log(`Plea-GX: ${pokemonName(ctx.state, p)} and all cards attached to it were put into the hand.`, ctx.opp.id);
      }
    },
  },
};

const KOMMO_O_GX: Record<string, AttackEffect> = {
  'Ultra Uppercut-GX': { run: (ctx) => void ctx.hit(240) },
};

const DRAMPA_GX: Record<string, AttackEffect> = {
  // Berserk: 70 more if any of the player's Benched Pokémon has damage counters.
  Berserk: { run: (ctx) => void ctx.hit(ctx.me.bench.some((p) => p && p.damage > 0) ? 150 : 80) },
  'Big Wheel-GX': { ...template('shuffleHandDraw', 0, 'Big Wheel-GX', 10), cpuGX: (s) => (s.ownHand?.length ?? 99) <= 3 && s.turn > 2 },
};

export const SM2: Record<string, Record<string, AttackEffect>> = {
  // Victreebel – Pollen Hazard: Burned, Confused and Poisoned. Stick and Absorb: 20 healed; it can't retreat next turn.
  'sm2-3': {
    'Pollen Hazard': {
      run(ctx) {
        ctx.hit(20);
        for (const a of ['burned', 'confused', 'poisoned'] as const) ctx.inflict(a);
      },
    },
  },
  // Trevenant – Poltergeist: the opponent's hand shown, 30 for each Trainer card there. Horn Leech: 30 healed.
  'sm2-7': {
    Poltergeist: {
      run(ctx) {
        if (ctx.handGuarded()) return;
        ctx.log(`Your opponent's hand: ${ctx.opp.hand.map((c) => lookupCard(ctx.state.cards, c.defId).name).join(', ') || 'no cards'}.`);
        ctx.hit(30 * ctx.opp.hand.filter((c) => lookupCard(ctx.state.cards, c.defId).kind === 'trainer').length);
      },
    },
  },
  // Wimpod – Scamper Away: it and every card attached shuffled into the deck.
  'sm2-8': {
    'Scamper Away': {
      run(ctx) {
        if (ctx.me.active === ctx.attacker) shuffleIntoDeck(ctx, ctx.me, ctx.attacker);
      },
    },
  },
  // Golisopod – Resolute Claws: 70 more to a Pokémon-GX or Pokémon-EX.
  'sm2-9': { 'Resolute Claws': { run: (ctx) => void ctx.hit(isPokemonGX(ctx.defenderDef) || ctx.defenderDef.pokemonEX ? 150 : 80) } },
  // Oricorio – Passionate Dance: up to 3 Basic Fire Pokémon from the deck onto the Bench. Kindle: an Energy off it, then one off the Defending Pokémon.
  'sm2-14': {
    'Passionate Dance': {
      blocked: (s) => (openBenchSlot({ bench: s.ownBench, benchLimit: s.ownBenchLimit }, s.cards, s.stadium) < 0 ? 'Your Bench is full' : null),
      run: (ctx) => ctx.pend({ kind: 'pickFromDeck', source: 'Passionate Dance', filter: 'basicType', type: 'fire', toBench: true, count: 3, optional: true }),
    },
    Kindle: {
      discard: { count: 1, amount: true },
      choices: (s): ChoiceSpec[] => (energyCards(s.defender).length ? [{ kind: 'defenderEnergy', options: energyCards(s.defender), prompt: 'Choose an Energy card to discard from the Defending Pokémon' }] : []),
      run(ctx) {
        ctx.hit(30);
        if (ctx.choices.defenderEnergyUid) ctx.discardDefenderEnergy(ctx.choices.defenderEnergyUid);
      },
    },
  },
  'sm2-18': TURTONATOR_GX,
  'sm2-22': NINETALES_GX,
  // Tentacool – Sludge Shock: the Defending Pokémon can't be healed during the opponent's next turn (engine.ts' healBlock).
  'sm2-23': {
    'Sludge Shock': {
      run(ctx) {
        ctx.hit(10);
        ctx.affectDefender((e) => {
          e.noHeal = ctx.turn + 1;
          ctx.log(`${ctx.defenderDef.name} can't be healed next turn.`, ctx.opp.id);
        });
      },
    },
  },
  // Politoed – Roll Call: a Poliwag, a Poliwhirl and a Poliwrath from the deck onto the Bench. Hyper Jump: it may be shuffled into the deck.
  'sm2-25': {
    'Roll Call': {
      blocked: (s) => (openBenchSlot({ bench: s.ownBench, benchLimit: s.ownBenchLimit }, s.cards, s.stadium) < 0 ? 'Your Bench is full' : null),
      run: (ctx) => ctx.pend({ kind: 'pickFromDeck', source: 'Roll Call', filter: 'named', name: ['Poliwag', 'Poliwhirl', 'Poliwrath'], toBench: true, count: 3, distinct: 'name', optional: true }),
    },
    'Hyper Jump': {
      choices: (): ChoiceSpec[] => [{ kind: 'boost', options: [true, false], prompt: 'Shuffle Politoed and all cards attached to it into your deck?' }],
      run(ctx) {
        ctx.hit(100);
        if (ctx.choices.boost && ctx.me.active === ctx.attacker) shuffleIntoDeck(ctx, ctx.me, ctx.attacker);
      },
    },
  },
  // Delibird – All the Presents: coins until tails; for each heads, a card from the deck. Surprise Attack.
  'sm2-26': {
    'All the Presents': {
      run(ctx) {
        const heads = headsUntilTails(ctx);
        if (heads && ctx.me.deck.length) ctx.pend({ kind: 'pickFromDeck', source: 'All the Presents', filter: 'any', count: heads, optional: true });
      },
    },
  },
  // Glalie – Crunch: heads, an Energy card off the Defending Pokémon. Raging Floe: 80 more with damage counters on it.
  'sm2-32': { 'Raging Floe': { run: (ctx) => void ctx.hit(ctx.attacker.damage > 0 ? 150 : 70) } },
  // Vanilluxe – Hail: 20 to each of the opponent's Pokémon. Frozen Breath: 2 Water Energy may be discarded for Paralysis.
  'sm2-35': {
    'Frozen Breath': {
      choices: (s): ChoiceSpec[] => (energyPool(s.attacker, s.cards).filter((e) => counts(e, 'water')).length >= 2 ? [{ kind: 'boost', options: [true, false], prompt: 'Discard 2 Water Energy from Vanilluxe to Paralyze the Defending Pokémon?' }] : []),
      run(ctx) {
        ctx.hit(80);
        if (ctx.choices.boost && discardOwnEnergy(ctx, 2, 'Frozen Breath', ['water'], true) >= 2) ctx.inflict('paralyzed');
      },
    },
  },
  // Alomomola – Borne Ashore: a Basic Pokémon from either discard pile onto its owner's Bench.
  'sm2-36': {
    'Borne Ashore': {
      choices: (s): ChoiceSpec[] => (ashoreOptions(s).length ? [{ kind: 'eitherDiscard', options: ashoreOptions(s), prompt: "Choose a Basic Pokémon in either discard pile to put onto its owner's Bench" }] : []),
      run(ctx) {
        const uid = ctx.choices.discardUids?.[0];
        const owner = [ctx.me, ctx.opp].find((p) => p.discard.some((c) => c.uid === uid));
        const slot = owner ? openBenchSlot(owner, ctx.state.cards, activeStadium(ctx.state)?.card) : -1;
        if (!owner || slot < 0) return ctx.log('Borne Ashore did nothing.');
        const card = owner.discard.find((c) => c.uid === uid)!;
        owner.discard = owner.discard.filter((c) => c !== card);
        owner.bench[slot] = newInPlay(card, ctx.turn);
        ctx.log(`Borne Ashore: put ${lookupCard(ctx.state.cards, card.defId).name} onto the Bench.`, owner.id);
      },
    },
  },
  'sm2-38': WISHIWASHI_GX,
  // Mareanie – Bail Out: a Pokémon from the discard pile into the hand.
  'sm2-39': {
    'Bail Out': {
      run(ctx) {
        if (pokemonCards(ctx.state.cards, ctx.me.discard).length) ctx.pend({ kind: 'discardToHand', source: 'Bail Out', count: 1, exact: true });
      },
    },
  },
  // Alolan Geodude – Rock Polish: no Retreat Cost during the player's next turn (Tailwind's).
  'sm2-40': {
    'Rock Polish': {
      run(ctx) {
        (ctx.attacker.effects ??= {}).tailwind = ctx.turn + 2;
        ctx.log(`${ctx.attackerDef.name} has no Retreat Cost next turn.`);
      },
    },
  },
  // Alolan Golem – Electromagnetic Rock Wrecker: a coin for each Lightning Energy, 80 each. Heavy Slam: 30 less for each Colorless in the Defending Pokémon's Retreat Cost.
  'sm2-42': {
    'Heavy Slam': { run: (ctx) => void ctx.hit(Math.max(0, 200 - 30 * retreatCost(ctx.defender, ctx.state.cards, [ctx.opp, ctx.me], activeStadium(ctx.state)?.card))) },
  },
  // Oricorio – Feather Dance: Pom-Pom Punch's base damage is 100 next turn.
  'sm2-46': {
    'Feather Dance': {
      run(ctx) {
        (ctx.attacker.effects ??= {}).boostedAttack = { attack: 'Pom-Pom Punch', turn: ctx.turn + 2 };
        ctx.log(`${ctx.attackerDef.name}'s Pom-Pom Punch does 100 base damage next turn.`);
      },
    },
    'Pom-Pom Punch': { run: (ctx) => void ctx.hit(ctx.attacker.effects?.boostedAttack?.attack === 'Pom-Pom Punch' && ctx.attacker.effects.boostedAttack.turn === ctx.turn ? 100 : 20) },
  },
  // Slowbro – Amnesia. Facade: 80 more while it's Burned or Poisoned.
  'sm2-49': { Facade: { run: (ctx) => void ctx.hit(ctx.attacker.burned || ctx.attacker.poison ? 130 : 50) } },
  // Garbodor – Trashalanche: 20 for each Item card in the opponent's discard pile. Acid Spray: heads, an Energy card off the Defending Pokémon.
  'sm2-51': {
    Trashalanche: { run: (ctx) => void ctx.hit(20 * ctx.opp.discard.filter((c) => isItemCard(ctx.state.cards, c)).length) },
  },
  // Gothita – Blown Kiss: as EX Unseen Forces Smoochum's.
  'sm2-52': { 'Blown Kiss': same(() => EX10['ex10-31']?.['Blown Kiss']) },
  // Oricorio – Supernatural Dance: a damage counter for each Pokémon in the opponent's discard pile, on their Pokémon as the player likes. Revelation Dance: nothing without a Stadium in play.
  'sm2-56': {
    'Supernatural Dance': {
      run(ctx) {
        const n = pokemonCards(ctx.state.cards, ctx.opp.discard).length;
        if (!n) return ctx.log("Supernatural Dance: there are no Pokémon in your opponent's discard pile.");
        ctx.pend({ kind: 'placeCounters', source: 'Supernatural Dance', count: n, active: true });
      },
    },
    'Revelation Dance': { run: (ctx) => (stadiumInPlay(ctx.state) ? void ctx.hit(30) : ctx.log('Revelation Dance did nothing: there is no Stadium card in play.')) },
  },
  'sm2-57': TOXAPEX_GX,
  // Mimikyu – Filch. Copycat: the opponent's last turn's attack (not a GX attack), as this attack.
  'sm2-58': {
    Copycat: {
      choices(s, c) {
        const last = copied(s);
        return (last && attackEffect(last.source, last.attack.name)?.choices?.(s, c)) ?? [];
      },
      run(ctx) {
        const last = copied({ opponentLastAttack: ctx.opp.attackedWith, turn: ctx.turn });
        if (!last) return ctx.log("Copycat: your opponent's Pokémon used no attack it can copy last turn.");
        ctx.log(`Copycat copies ${last.attack.name}.`);
        ctx.useAttack(last.attack, last.source);
      },
    },
  },
  'sm2-60': TAPU_LELE_GX,
  // Lunala – Shatter Shot: 40 for each Psychic Energy on it. Wings of the Moone: every Energy on it to the Benched Pokémon.
  'sm2-61': {
    'Wings of the Moone': {
      run(ctx) {
        ctx.hit(130);
        energyToBench(ctx, 'Wings of the Moone');
      },
    },
  },
  // Machamp – Settle the Score: 80 more for each Prize card the opponent took on their last turn. Submission: 30 to itself.
  'sm2-65': {
    'Settle the Score': {
      run(ctx) {
        const taken = ctx.opp.prizesTaken?.turn === opponentsLastTurn(ctx.turn, ctx.opp.lastTurnPlayed) ? ctx.opp.prizesTaken.count : 0;
        ctx.hit(20 + 80 * taken);
      },
    },
  },
  // Gliscor – Finishing Stinger: nothing unless the Defending Pokémon already had damage counters.
  'sm2-68': { 'Finishing Stinger': { run: (ctx) => (ctx.defender.damage > 0 ? void ctx.hit(70) : ctx.log("Finishing Stinger did nothing: your opponent's Active Pokémon has no damage counters on it.")) } },
  // Whiscash – Water Pulse. Landslip: the top 3 cards discarded, 100 for each Energy card among them.
  'sm2-71': {
    Landslip: {
      run(ctx) {
        const top = ctx.me.deck.splice(0, 3);
        toDiscard(ctx.me, ...top);
        ctx.log(`Landslip: discarded ${top.map((c) => lookupCard(ctx.state.cards, c.defId).name).join(', ') || 'nothing'}.`);
        ctx.hit(100 * top.filter((c) => lookupCard(ctx.state.cards, c.defId).kind === 'energy').length);
      },
    },
  },
  // Pancham – Karate Chop: 10 less for each damage counter on it.
  'sm2-72': { 'Karate Chop': { run: (ctx) => void ctx.hit(Math.max(0, 60 - ctx.attacker.damage)) } },
  'sm2-74': LYCANROC_GX,
  // Minior – Swift. Cosmicsplosion: it's Knocked Out.
  'sm2-77': {
    Cosmicsplosion: {
      run(ctx) {
        ctx.hit(190);
        ctx.attacker.damage = Math.max(ctx.attacker.damage, ctx.attackerDef.hp);
        ctx.log(`${ctx.attackerDef.name} is Knocked Out.`);
      },
    },
  },
  // Honchkrow – Feint Attack: 30 to 1 of the opponent's Pokémon, nothing on it changing the damage. Raven's Claw: 10 more for each damage counter on the opponent's Pokémon.
  'sm2-79': {
    'Feint Attack': template('feintAttack', 0, 'Feint Attack', 30),
    'Raven’s Claw': { run: (ctx) => void ctx.hit(10 + inPlay(ctx.opp).reduce((n, p) => n + p.damage, 0)) },
  },
  // Sableye – Limitation: as EX Deoxys Sableye's.
  'sm2-80': { Limitation: same(() => EX8['ex8-23']?.Limitation) },
  // Absol – Future Sight: the top 4 cards of either deck put back in any order. Doom News: as Supreme Victors Absol G's.
  'sm2-81': { 'Future Sight': template('arrangeEither', 0, 'Future Sight', 4), 'Doom News': same(() => PL3['pl3-1']?.['Doom News']) },
  'sm2-85': METAGROSS_GX,
  // Whimsicott – The Wages of Fluff: the Defending Pokémon Knocked Out during the player's next turn gives 2 more Prize cards (engine.ts' takePrizes).
  'sm2-91': {
    'The Wages of Fluff': {
      run(ctx) {
        ctx.affectDefender((e) => {
          e.wagesOfFluff = ctx.turn + 2;
          ctx.log(`If ${ctx.defenderDef.name} is Knocked Out during your next turn, you take 2 more Prize cards.`);
        });
      },
    },
  },
  'sm2-92': SYLVEON_GX,
  // Comfey – Sweet Kiss: as Plasma Storm Togetic's.
  'sm2-93': { 'Sweet Kiss': same(() => BW8['bw8-103']?.['Sweet Kiss']) },
  // Goodra – Power Whip: 20 for each Energy on it, to 1 of the opponent's Pokémon. Beat Slider: the opponent switches.
  'sm2-96': { 'Power Whip': snipeChosen((ctx) => 20 * energyAmount(ctx, ctx.attacker)) },
  // Drampa – Amass: a basic Energy card from the deck onto it. Power Cyclone: an Energy moved to a Benched Pokémon.
  'sm2-97': {
    Amass: { run: (ctx) => ctx.pend({ kind: 'pickFromDeck', source: 'Amass', filter: 'basicEnergy', attachToActive: true, optional: true }) },
  },
  'sm2-100': KOMMO_O_GX,
  // Chansey – Bind Wound: heads, 30 healed from 1 of the player's Pokémon (picked first).
  'sm2-101': {
    'Bind Wound': {
      choices: (s): ChoiceSpec[] => (damagedOwn(s).length ? [{ kind: 'ownPokemon', options: damagedOwn(s), prompt: 'Choose one of your Pokémon to heal 30 damage from (if heads)' }] : []),
      run(ctx) {
        const t = ctx.choices.ownTarget;
        const p = t === undefined ? null : t === 'active' ? ctx.me.active : ctx.me.bench[t];
        if (!ctx.flip() || !p?.damage) return ctx.log('Bind Wound healed nothing.');
        const healed = Math.min(30, p.damage);
        p.damage -= healed;
        ctx.log(`Bind Wound: healed ${healed} damage from ${pokemonName(ctx.state, p)}.`);
      },
    },
  },
  // Swellow – Agility. Swallow Dive: 80 more after it used Agility on the player's last turn.
  'sm2-104': {
    'Swallow Dive': { run: (ctx) => void ctx.hit(ctx.attacker.effects?.lastAttack?.name === 'Agility' && ctx.attacker.effects.lastAttack.turn === ctx.turn - 2 ? 120 : 40) },
  },
  // Castform – Weather Teller: up to 2 Stadium cards from the deck, shown. Water Pulse.
  'sm2-105': {
    'Weather Teller': { run: (ctx) => void (ctx.me.deck.length && ctx.pend({ kind: 'pickFromDeck', source: 'Weather Teller', filter: 'stadium', count: 2, reveal: true, optional: true })) },
  },
  // Patrat – Glance: the top card of the opponent's deck.
  'sm2-107': { Glance: { run: (ctx) => void (ctx.opp.deck.length && ctx.pend({ kind: 'lookOppDeck', source: 'Glance', count: 1 })) } },
  // Watchog – Scrutinize: of the top 2 cards of the opponent's deck, 1 discarded, the other put back. Slam.
  'sm2-108': {
    Scrutinize: {
      run(ctx) {
        const looked = ctx.opp.deck.slice(0, 2).map((c) => c.uid);
        if (looked.length) ctx.pend({ kind: 'scrutinize', source: 'Scrutinize', looked });
      },
    },
  },
  // Talonflame – Flame Charge: a Fire Energy card from the deck onto it. Loop-the-Loop: every Energy on it into the hand.
  'sm2-111': {
    'Loop-the-Loop': {
      run(ctx) {
        ctx.hit(90);
        if (ctx.me.active !== ctx.attacker) return;
        const back = energyCards(ctx.attacker);
        ctx.attacker.energy = ctx.attacker.energy.filter((e) => !back.includes(e));
        ctx.me.hand.push(...back);
        if (back.length) ctx.log(`Loop-the-Loop: put ${back.length} Energy card${back.length === 1 ? '' : 's'} into the hand.`);
      },
    },
  },
  // Bewear – Dangerous Blow: 60 more to a Basic Pokémon.
  'sm2-113': { 'Dangerous Blow': { run: (ctx) => void ctx.hit(isBasicInPlay(ctx.defenderDef) ? 120 : 60) } },
  // Komala – Hypno Roll: used while Asleep; it does nothing unless it is.
  'sm2-114': { 'Hypno Roll': { whileAsleep: true, run: (ctx) => (ctx.attacker.condition === 'asleep' ? void ctx.hit(100) : ctx.log('Hypno Roll did nothing: Komala is not Asleep.')) } },
  'sm2-115': DRAMPA_GX,
  // Kommo-o-GX's alternate prints reprint the promo SM71 (bw-reprints.ts), which plays as sm2-100 (SMP_REPRINTS): played here.
  'sm2-141': KOMMO_O_GX,
  'sm2-159': KOMMO_O_GX,
};
