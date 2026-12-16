// Ultra Prism (sm5) attack effects, by card id and attack name: the ones the shared wordings (ex-templates.ts, read through
// smWording) and the word-for-word reprints (bw-reprints.ts) don't play. Cards that reprint an SM Black Star Promo word for
// word are keyed on the promo, their first print (Pheromosa-GX SM66, Celesteela-GX SM67, Xurkitree-GX SM68, Gumshoos SM97,
// Dawn Wings Necrozma-GX SM101, Dusk Mane Necrozma-GX SM102), as sm1's were; the full arts and secret rares play as sm5's own
// cards (bw-reprints.ts). Inviting Poison plays as Soliciting Nectar's wording (lureCondition), Flower Tornado as Leaf
// Tornado (energyAnyWay, Grass), Loom Over as Karate Chop, Ascension as the older Ascension (evolveFromDeck), Hone Claws as
// Swords Dance (EX Deoxys' Scyther), Psystorm as Delphox's, Clean Hit as Cross-Cut, Abyssal Sleep as the XY promo Darkrai's
// (2 coins between turns, `hibernation`), Spatial Control as Ultimate Zone (moveAttached from the Bench), Magical Swap as
// Moon's Invite (moveCounters on the opponent's side), Fast Raid as Latios-EX's (`firstTurn`), Happy Turn as Gale Blade.
// Agreed with the user (2026-12-15), from the text: Fire Blaster's "2 Energy" is an amount (Gen 6's ruling, the user's: a Double Colorless Energy alone pays it);
// Spike Armor is Mysterious Treasures Sandslash's with 6 damage counters (`spikeArmorCounters`); Deep Currents takes 5 Water
// Energy cards (basic or Special; all there are with fewer), asked only when they differ; Damage Transport moves up to 4
// damage counters from each of the player's Pokémon (all it has with fewer), the attacker too; Lightless World takes 2
// Supporter cards (the one there is with fewer); Terrify reads "Basic Pokémon" as isBasicInPlay; Exact Revenge needs a
// Fighting Pokémon of the player's Knocked Out by damage from the opponent's attack during their last turn
// (`knockedOutByAttackTypes`); Lunar Payback's "an Energy" is an amount (as Fire Blaster), and the counters are swapped
// only if the attack can affect the Defending Pokémon; Full Moon Star and Radiant Star attach as many Psychic (Metal) Energy
// cards, basic or Special, as the opponent has Pokémon in play (all there are with fewer), each to a Pokémon clicked; Moon's
// Eclipse-GX and Sun's Eclipse-GX need more Prize cards left than the opponent; Wild Crash Knocks Out a Basic Pokémon unless
// the attack's effects can't affect it; Rip and Run must switch when the player has a Benched Pokémon; Sneaky Smash is
// usable on turn 2 only (the second player's first turn); Evil Admonition counts the opponent's Pokémon with a printed
// Ability (as Rule of Evil); Sticky Smokescreen flips both coins (`stickySmokescreen`); Gold Rush asks how many Metal Energy
// cards (basic or Special) to discard, or which when they differ (all the subsets while there are 5 or fewer, as Pumpkin
// Bomb); Snuggly Generator searches once for each Benched Pokémon with Nuzzle printed; Exeggutor's Paradise and Grand
// Bloom-GX evolve Benched Pokémon only, under the usual limits (agreed for evolving from the deck by an attack); Royal Blades
// needs the Supporter played from the hand this turn to be a Cynthia; Timeless-GX: the player takes the next turn too and
// the between-turns step is skipped (`extraTurn`, endTurn), the extra turn counting as the player's own (the user's ruling,
// 2026-12-15): an effect lasting through the opponent's next turn lasts through their real next turn, and one for the
// player's next turn is for the extra turn (engine.ts' extraTurnClock); and "your opponent's last turn", on the extra
// turn, is the turn the opponent last played (the user's ruling, 2026-12-16, #105: opponentsLastTurn, status.ts), Lillie's
// Full Force's trim still happening before it (the user's, #114: fullForceTrim); Zero Vanish-GX shuffles the Energy cards from each of the
// opponent's Pokémon the attack can affect; Own the Place discards the Stadium only if the opponent played it; Toss Aside
// discards at random down to 3; Identify shows the hand (Bodyguard keeps it); Resource Management puts the cards picked on
// the bottom, the first picked at the very bottom; Beauty-GX counts 6 less the opponent's Prize cards left (perPrizeTaken);
// Lighting-GX puts the card picked from the opponent's shown hand on top of their Prize cards, face down; Blaster-GX turns
// every Prize card the player has left face up for good.
// The CPUs' GX rules (AttackEffect's `cpuGX`; agreed with the user, 2026-12-15): Grand Bloom-GX with 2 or more Benched Basic
// Pokémon after the first turns, Lighting-GX while the opponent has 2 or fewer Prize cards left and cards in their hand (as
// Symbiont-GX). The others do damage: the usual GX rule (gxWorthIt).
import { ATTACK_TEMPLATES } from './ex-templates.js';
import type { AttackEffect, AttackSituation, ChoiceSpec } from '../attacks.js';
import { hasType, isBasicInPlay, lookupCard, namesMatch, typesOf } from '../cards.js';
import { energyPool, PRIZE_COUNT, retireStadium, type CardInstance, type InPlayPokemon } from '../engine.js';
import { pokemonPower } from '../powers.js';
import { shuffle } from '../rng.js';
import { activeStadium, cleanCard, countersMoved, inPlayDef, openBenchSlot, pokemonName, stadiumInPlay, toDiscard, opponentsLastTurn } from '../status.js';
import { askAfter, benchedSlots, discardOwnEnergy, energyCardOf, energyCards, energyCanMove, headsUntilTails, inPlay, same } from './common.js';
import { discardOppEnergy, oppEnergyChoices } from './bw2.js';
import { shuffleSelf } from './bw5.js';
import { discardAtRandom } from './ex1.js';
import { EX8 } from './ex8.js';
import { trainerEffect } from './index.js';
import { SM4 } from './sm4.js';
import { XY10 } from './xy10.js';

/** "You may …" asked before the attack: yes first. */
const may = (prompt: string): ChoiceSpec => ({ kind: 'boost', options: [true, false], prompt });

/** The printed Ability of a Pokémon in play (Evil Admonition, as Rule of Evil). */
const hasAbility = (cards: AttackSituation['cards'], p: InPlayPokemon) => !!inPlayDef(cards, p).power && !!pokemonPower(p)?.ability;

/** Energy cards of `type` (basic or Special) among `cards`. */
const typedCards = (all: AttackSituation['cards'], cards: readonly CardInstance[], type: Parameters<typeof energyCardOf>[2]) =>
  cards.filter((c) => lookupCard(all, c.defId).kind === 'energy' && energyCardOf(all, c, type));

/** Whether the cards are all the same card (no question needed). */
const allSame = (cards: readonly CardInstance[]) => new Set(cards.map((c) => c.defId)).size <= 1;

/** Moon's Eclipse-GX, Sun's Eclipse-GX: only with more Prize cards left than the opponent. */
const behindOnly = (name: string) => (s: AttackSituation) =>
  s.ownPrizes !== undefined && s.opponentPrizes !== undefined && s.ownPrizes <= s.opponentPrizes ? `You can use ${name} only if you have more Prize cards remaining than your opponent` : null;

/** Full Moon Star, Radiant Star: a `type` Energy card from the discard pile for each of the opponent's Pokémon in play, to the player's Pokémon as they like. */
const starAttach = (name: string, type: 'psychic' | 'metal'): AttackEffect => ({
  run(ctx) {
    const n = inPlay(ctx.opp).length;
    const cards = typedCards(ctx.state.cards, ctx.me.discard, type).length;
    if (!n || !cards) return ctx.log(`${name} did nothing.`);
    ctx.pend({ kind: 'attachFromDiscard', source: name, count: Math.min(n, cards), type, typedCards: true });
  },
});

/** Gold Rush: the Metal Energy cards in the hand; all the subsets offered while there are 5 or fewer and they differ. */
const SUBSETS_UP_TO = 5;
const handMetal = (s: Pick<AttackSituation, 'ownHand' | 'cards'>) => typedCards(s.cards, s.ownHand ?? [], 'metal');

/** Grand Bloom-GX: the names of the player's Benched Basic Pokémon. */
const benchedBasics = (cards: AttackSituation['cards'], bench: readonly (InPlayPokemon | null)[]) =>
  bench.filter((p): p is InPlayPokemon => !!p && !p.faceDown && isBasicInPlay(inPlayDef(cards, p)));

export const SM5: Record<string, Record<string, AttackEffect>> = {
  // Roserade – Inviting Poison: a Benched Pokémon switched in, now Poisoned. Flower Tornado: Grass Energy moved as the player likes.
  'sm5-5': {
    'Inviting Poison': same(() => ATTACK_TEMPLATES.lureCondition?.make(0, ['poisoned'], 'Inviting Poison')),
    'Flower Tornado': same(() => ATTACK_TEMPLATES.energyAnyWay?.make(100, ['grass'], 'Flower Tornado')),
  },
  // Carnivine – Loom Over: 10 less for each damage counter on it (as Karate Chop).
  'sm5-12': { 'Loom Over': same(() => ATTACK_TEMPLATES.karateChop?.make(0, [90, 10], 'Loom Over')) },
  // Leafeon-GX – Grand Bloom-GX: each Benched Basic Pokémon evolved with a card from the deck.
  'sm5-13': {
    'Grand Bloom-GX': {
      cpuGX: (s) => s.turn > 2 && benchedBasics(s.cards, s.ownBench).length >= 2,
      run(ctx) {
        const names = [...new Set(benchedBasics(ctx.state.cards, ctx.me.bench).map((p) => lookupCard(ctx.state.cards, p.card.defId).name))];
        if (names.length && ctx.me.deck.length) return ctx.pend({ kind: 'evolveMany', source: 'Grand Bloom-GX', names, done: [], limits: true, benchOnly: true });
        [ctx.me.deck, ctx.state.rngState] = shuffle(ctx.me.deck, ctx.state.rngState);
        ctx.log('Grand Bloom-GX: no Benched Basic Pokémon to evolve.');
      },
    },
  },
  // Shaymin – Coax: up to 3 Basic Pokémon of different types from the deck onto the Bench.
  'sm5-15': {
    Coax: {
      run(ctx) {
        if (!ctx.me.deck.length || openBenchSlot(ctx.me, ctx.state.cards, activeStadium(ctx.state)?.card) < 0) return ctx.log('Coax did nothing.');
        ctx.pend({ kind: 'pickFromDeck', source: 'Coax', filter: 'basic', toBench: true, count: 3, distinct: 'type', optional: true });
      },
    },
  },
  // Magmortar – Fire Blaster: 2 Energy (an amount) may be discarded from it for 80 more.
  'sm5-19': {
    'Fire Blaster': {
      choices: (s): ChoiceSpec[] => (energyPool(s.attacker, s.cards).length >= 2 ? [may('Fire Blaster: discard 2 Energy from Magmortar for 80 more damage?')] : []),
      run(ctx) {
        const done = !!ctx.choices.boost && energyPool(ctx.attacker, ctx.state.cards).length >= 2 && discardOwnEnergy(ctx, 2, 'Fire Blaster', undefined, true) >= 2;
        ctx.hit(done ? 160 : 80);
      },
    },
  },
  // Salazzle – Panic Poison: Burned, Confused and Poisoned.
  'sm5-26': {
    'Panic Poison': {
      run(ctx) {
        for (const a of ['burned', 'confused', 'poisoned'] as const) ctx.inflict(a);
      },
    },
  },
  // Alolan Sandslash – Spike Armor: damaged by an attack next turn, 6 damage counters on the Attacking Pokémon.
  'sm5-29': {
    'Spike Armor': {
      run(ctx) {
        ctx.hit(30);
        const e = (ctx.attacker.effects ??= {});
        e.spikeArmor = ctx.turn + 1;
        e.spikeArmorCounters = 6;
        ctx.log(`If ${ctx.attackerDef.name} is damaged by an attack next turn, 6 damage counters go on the Attacking Pokémon.`);
      },
    },
  },
  // Empoleon – Total Command: 20 for each Benched Pokémon, both players'.
  'sm5-34': { 'Total Command': { run: (ctx) => void ctx.hit(20 * (benchedSlots(ctx.me.bench).length + benchedSlots(ctx.opp.bench).length)) } },
  // Glaceon-GX – Polar Spear-GX: 50 for each damage counter on the opponent's Active Pokémon.
  'sm5-39': { 'Polar Spear-GX': { run: (ctx) => void ctx.hit(50 * Math.floor(ctx.defender.damage / 10)) } },
  // Manaphy – Deep Currents: 5 Water Energy cards from the discard pile shuffled into the deck.
  'sm5-42': {
    'Deep Currents': {
      choices(s): ChoiceSpec[] {
        const water = typedCards(s.cards, s.ownDiscard, 'water');
        return water.length > 5 && !allSame(water) ? [{ kind: 'ownDiscard', min: 5, max: 5, options: water, prompt: 'Deep Currents: shuffle which 5 Water Energy cards into your deck?' }] : [];
      },
      run(ctx) {
        const water = typedCards(ctx.state.cards, ctx.me.discard, 'water');
        if (!water.length) return ctx.log('Deep Currents: you have no Water Energy cards in your discard pile.');
        const picked = water.filter((c) => ctx.choices.discardUids?.includes(c.uid));
        const gone = picked.length === Math.min(5, water.length) ? picked : water.slice(0, 5);
        ctx.me.discard = ctx.me.discard.filter((c) => !gone.includes(c));
        [ctx.me.deck, ctx.state.rngState] = shuffle([...ctx.me.deck, ...gone], ctx.state.rngState);
        ctx.log(`Deep Currents: shuffled ${gone.length} Water Energy card${gone.length === 1 ? '' : 's'} into the deck.`);
      },
    },
  },
  // Electivire – Steel Short: a Metal Pokémon is now Paralyzed.
  'sm5-44': {
    'Steel Short': {
      run(ctx) {
        const metal = hasType(ctx.defenderDef, 'metal');
        ctx.hit(60);
        if (metal) ctx.inflict('paralyzed');
      },
    },
  },
  // Pachirisu – Snuggly Generator: a Lightning Energy card from the deck onto each Benched Pokémon with the Nuzzle attack.
  'sm5-49': {
    'Snuggly Generator': {
      run(ctx) {
        const slots = benchedSlots(ctx.me.bench).filter((i) => inPlayDef(ctx.state.cards, ctx.me.bench[i]!).attacks.some((a) => a.name === 'Nuzzle'));
        if (!slots.length || !ctx.me.deck.length) return ctx.log('Snuggly Generator did nothing.');
        for (const slot of slots) askAfter(ctx, { kind: 'pickFromDeck', source: 'Snuggly Generator', filter: 'typedEnergy', type: 'lightning', optional: true, attachTo: slot });
      },
    },
  },
  // Drifblim – Damage Transport: 4 damage counters moved from each of the player's Pokémon to the opponent's Active Pokémon.
  'sm5-52': {
    'Damage Transport': {
      run(ctx) {
        const defender = ctx.opp.active;
        if (!defender || !ctx.canAffect(ctx.opp, defender)) return;
        let total = 0;
        for (const p of inPlay(ctx.me)) {
          const n = Math.min(40, Math.floor(p.damage / 10) * 10);
          if (!n) continue;
          p.damage -= n;
          countersMoved(ctx.state, p, n);
          total += n;
        }
        if (!total) return ctx.log('Damage Transport: none of your Pokémon have damage counters.');
        defender.damage += total;
        ctx.log(`Damage Transport: moved ${total / 10} damage counters to ${pokemonName(ctx.state, defender)}.`);
      },
    },
  },
  // Spiritomb – Lightless World: 2 Supporter cards from the discard pile into the hand. Terrify: a Basic Defending Pokémon can't attack next turn.
  'sm5-53': {
    'Lightless World': {
      run(ctx) {
        if (!ctx.me.discard.some((c) => !!trainerEffect(c.defId)?.supporter)) return ctx.log('Lightless World: you have no Supporter cards in your discard pile.');
        ctx.pend({ kind: 'discardToHand', source: 'Lightless World', count: 2, filter: 'supporter', exact: true });
      },
    },
    Terrify: {
      run(ctx) {
        ctx.hit(10);
        if (!isBasicInPlay(ctx.defenderDef)) return;
        ctx.affectDefender((e) => {
          e.noAttack = ctx.turn + 1;
          ctx.log(`${ctx.defenderDef.name} can't attack next turn.`, ctx.opp.id);
        });
      },
    },
  },
  // Skorupi – Hone Claws: Pierce's base damage is 90 next turn (Swords Dance's mark).
  'sm5-54': {
    'Hone Claws': same(() => EX8['ex8-13']?.['Swords Dance']),
    Pierce: { run: (ctx) => void ctx.hit(ctx.attacker.effects?.swordsDance === ctx.turn ? 90 : 30) },
  },
  // Toxicroak – Exact Revenge: 70 more if a Fighting Pokémon of the player's was Knocked Out by the opponent's attack last turn.
  'sm5-57': {
    'Exact Revenge': { run: (ctx) => void ctx.hit(ctx.me.knockedOutByAttack === opponentsLastTurn(ctx.turn, ctx.opp.lastTurnPlayed) && !!ctx.me.knockedOutByAttackTypes?.includes('fighting') ? 120 : 50) },
  },
  // Cresselia – Lunar Payback: an Energy discarded from it, then its damage counters and the Defending Pokémon's swapped.
  'sm5-59': {
    'Lunar Payback': {
      run(ctx) {
        if (!discardOwnEnergy(ctx, 1, 'Lunar Payback', undefined, true)) return ctx.log('Lunar Payback did nothing.');
        const defender = ctx.opp.active;
        if (!defender || !ctx.canAffect(ctx.opp, defender)) return;
        const [mine, theirs] = [ctx.attacker.damage, defender.damage];
        countersMoved(ctx.state, ctx.attacker, mine);
        countersMoved(ctx.state, defender, theirs);
        ctx.attacker.damage = theirs;
        defender.damage = mine;
        ctx.log(`Lunar Payback: swapped the damage counters on ${ctx.attackerDef.name} and ${pokemonName(ctx.state, defender)}.`);
      },
    },
  },
  // Lunala ◇ – Full Moon Star: a Psychic Energy card from the discard pile for each of the opponent's Pokémon. Psystorm: 20 for each Energy in play.
  'sm5-62': { 'Full Moon Star': starAttach('Full Moon Star', 'psychic'), Psystorm: same(() => XY10['xy10-13']?.Psystorm) },
  // Dawn Wings Necrozma-GX – Moon's Eclipse-GX: only while behind on Prize cards; nothing from the opponent's attacks next turn.
  'smp-SM101': {
    'Moon’s Eclipse-GX': {
      blocked: behindOnly('Moon’s Eclipse-GX'),
      run(ctx) {
        ctx.hit(180);
        ctx.protect('preventAll');
      },
    },
  },
  // Dusk Mane Necrozma-GX – Sun's Eclipse-GX: only while behind on Prize cards.
  'smp-SM102': { 'Sun’s Eclipse-GX': { blocked: behindOnly('Sun’s Eclipse-GX'), run: (ctx) => void ctx.hit(250) } },
  // Rampardos – Clean Hit: 60 more against an Evolution Pokémon (Cross-Cut). Wild Crash: a Basic Pokémon is Knocked Out.
  'sm5-65': {
    'Clean Hit': same(() => SM4['sm4-56']?.['Cross-Cut']),
    'Wild Crash': {
      run(ctx) {
        if (!isBasicInPlay(ctx.defenderDef)) return ctx.log('Wild Crash did nothing.');
        ctx.affectDefender(() => {
          ctx.defender.damage = Math.max(ctx.defender.damage, ctx.defenderDef.hp);
          ctx.log(`Wild Crash: ${ctx.defenderDef.name} is Knocked Out.`, ctx.opp.id);
        });
      },
    },
  },
  // Hippopotas – Eleventh Hour Tackle: 130 more with 3 or fewer cards in the deck.
  'sm5-68': { 'Eleventh Hour Tackle': { run: (ctx) => void ctx.hit(ctx.me.deck.length <= 3 ? 180 : 50) } },
  // Honchkrow – Rip and Run: a random card from the opponent's hand discarded; it's switched with a Benched Pokémon.
  'sm5-72': {
    'Rip and Run': {
      choices: (s): ChoiceSpec[] => (benchedSlots(s.ownBench).length ? [{ kind: 'ownBench', options: benchedSlots(s.ownBench), prompt: 'Rip and Run: switch Honchkrow with which of your Benched Pokémon?' }] : []),
      run(ctx) {
        discardAtRandom(ctx);
        const slot = ctx.choices.ownBenchSlot ?? benchedSlots(ctx.me.bench)[0];
        if (slot !== undefined && ctx.me.bench[slot]) ctx.switchOwn(slot);
      },
    },
  },
  // Sneasel – Sneaky Smash: going second, on the first turn only; an Energy discarded from one of the opponent's Pokémon.
  'sm5-73': {
    'Sneaky Smash': {
      blocked: (s) => (s.turn === 2 ? null : 'You can use Sneaky Smash only if you go second, and only on your first turn'),
      choices: (s, c) => oppEnergyChoices(s, c, "Sneaky Smash: discard an Energy from which of your opponent's Pokémon?"),
      run: (ctx) => discardOppEnergy(ctx, ctx.choices.oppTarget, ctx.choices.oppEnergyUid),
    },
  },
  // Weavile – Evil Admonition: 50 for each of the opponent's Pokémon that has an Ability.
  'sm5-74': { 'Evil Admonition': { run: (ctx) => void ctx.hit(50 * inPlay(ctx.opp).filter((p) => hasAbility(ctx.state.cards, p)).length) } },
  // Skuntank – Sticky Smokescreen: the Defending Pokémon's attack next turn needs 2 heads (attacks.ts).
  'sm5-76': {
    'Sticky Smokescreen': {
      run(ctx) {
        ctx.hit(50);
        ctx.affectDefender((e) => {
          e.stickySmokescreen = ctx.turn + 1;
          ctx.log(`If ${ctx.defenderDef.name} attacks next turn, 2 coins are flipped; either tails, the attack does nothing.`, ctx.opp.id);
        });
      },
    },
  },
  // Darkrai ◇ – Abyssal Sleep: Asleep, 2 coins between turns (as the XY promo Darkrai's).
  'sm5-77': {
    'Abyssal Sleep': {
      run(ctx) {
        ctx.hit(120);
        ctx.inflict('asleep');
        if (ctx.defender.condition === 'asleep') ctx.affectDefender((e) => (e.hibernation = true));
      },
    },
  },
  // Alolan Dugtrio – Gold Rush: any number of Metal Energy cards discarded from the hand, 30 for each.
  'sm5-79': {
    'Gold Rush': {
      choices(s): ChoiceSpec[] {
        const metal = handMetal(s);
        if (!metal.length) return [];
        if (allSame(metal) || metal.length > SUBSETS_UP_TO) return [{ kind: 'amount', options: Array.from({ length: metal.length + 1 }, (_, i) => i), prompt: 'Gold Rush: discard how many Metal Energy cards from your hand (30 damage each)?' }];
        const subsets = Array.from({ length: 2 ** metal.length }, (_, mask) => mask);
        const label = (mask: number) => metal.filter((_, i) => mask & (1 << i)).map((c) => lookupCard(s.cards, c.defId).name).join(', ') || 'None';
        return [{ kind: 'amount', options: subsets, labels: subsets.map(label), prompt: 'Gold Rush: discard which Metal Energy cards from your hand (30 damage each)?' }];
      },
      run(ctx) {
        const metal = handMetal({ ownHand: ctx.me.hand, cards: ctx.state.cards });
        const n = ctx.choices.amount ?? 0;
        const gone = allSame(metal) || metal.length > SUBSETS_UP_TO ? metal.slice(0, n) : metal.filter((_, i) => n & (1 << i));
        if (gone.length) {
          ctx.me.hand = ctx.me.hand.filter((c) => !gone.includes(c));
          toDiscard(ctx.me, ...gone);
          ctx.log(`Gold Rush: discarded ${gone.length} Metal Energy card${gone.length === 1 ? '' : 's'} from the hand.`);
        }
        ctx.hit(30 * gone.length);
      },
    },
  },
  // Solgaleo ◇ – Radiant Star: a Metal Energy card from the discard pile for each of the opponent's Pokémon.
  'sm5-89': { 'Radiant Star': starAttach('Radiant Star', 'metal') },
  // Tapu Lele – Magical Swap: any damage counters moved between the opponent's Pokémon (as Moon's Invite).
  'sm5-94': {
    'Magical Swap': {
      run(ctx) {
        const theirs = inPlay(ctx.opp);
        if (theirs.length < 2 || !theirs.some((p) => p.damage)) return ctx.log('Magical Swap did nothing.');
        ctx.pend({ kind: 'moveCounters', source: 'Magical Swap', fromSide: 'opp' });
      },
    },
  },
  // Alolan Exeggutor – Exeggutor's Paradise: each Benched Exeggcute evolved into an Alolan Exeggutor (or -GX) from the deck.
  'sm5-95': {
    'Exeggutor’s Paradise': {
      run(ctx) {
        if (ctx.me.deck.length && benchedSlots(ctx.me.bench).some((i) => namesMatch(lookupCard(ctx.state.cards, ctx.me.bench[i]!.card.defId).name, 'Exeggcute'))) {
          return ctx.pend({ kind: 'evolveMany', source: 'Exeggutor’s Paradise', names: ['Exeggcute'], done: [], limits: true, benchOnly: true, into: ['Alolan Exeggutor', 'Alolan Exeggutor-GX'] });
        }
        [ctx.me.deck, ctx.state.rngState] = shuffle(ctx.me.deck, ctx.state.rngState);
        ctx.log('Exeggutor’s Paradise: no Benched Exeggcute.');
      },
    },
  },
  // Gible, Gabite – Ascension.
  'sm5-96': { Ascension: same(() => ATTACK_TEMPLATES.evolveFromDeck?.make(0, [], 'Ascension')) },
  'sm5-98': { Ascension: same(() => ATTACK_TEMPLATES.evolveFromDeck?.make(0, [], 'Ascension')) },
  // Garchomp – Royal Blades: 100 more if Cynthia was played from the hand this turn.
  'sm5-99': {
    'Royal Blades': {
      run(ctx) {
        const uid = ctx.me.supporterTurn === ctx.turn ? ctx.me.supporterUid : undefined;
        const card = uid ? [...ctx.me.discard, ...(ctx.me.lostZone ?? []), ...ctx.me.hand].find((c) => c.uid === uid) : undefined;
        ctx.hit(card && namesMatch(lookupCard(ctx.state.cards, card.defId).name, 'Cynthia') ? 200 : 100);
      },
    },
  },
  // Dialga-GX – Timeless-GX: the player takes another turn, with no between-turns step (endTurn; the turns effects last
  // through moved for it, extraTurnClock).
  'sm5-100': {
    'Timeless-GX': {
      run(ctx) {
        ctx.hit(150);
        ctx.me.extraTurn = ctx.turn;
        ctx.log('Timeless-GX: you take another turn after this one.');
      },
    },
  },
  // Palkia-GX – Spatial Control: any Energy moved from the Bench to it. Zero Vanish-GX: every Energy on the opponent's Pokémon shuffled into their deck.
  'sm5-101': {
    'Spatial Control': {
      run(ctx) {
        if (!ctx.me.bench.some((p) => p && energyCards(p).length)) return ctx.log('Spatial Control: none of your Benched Pokémon have Energy attached.');
        ctx.pend({ kind: 'moveAttached', source: 'Spatial Control', target: 'active', anyEnergy: true });
      },
    },
    'Zero Vanish-GX': {
      run(ctx) {
        ctx.hit(150);
        const back: CardInstance[] = [];
        for (const p of inPlay(ctx.opp)) {
          const cards = energyCards(p);
          if (!cards.length || !ctx.canAffect(ctx.opp, p) || !energyCanMove(ctx, p)) continue;
          p.energy = p.energy.filter((e) => !cards.includes(e));
          back.push(...cards.map(cleanCard));
        }
        if (!back.length) return;
        [ctx.opp.deck, ctx.state.rngState] = shuffle([...ctx.opp.deck, ...back], ctx.state.rngState);
        ctx.log(`Zero Vanish-GX: shuffled ${back.length} Energy card${back.length === 1 ? '' : 's'} into the deck.`, ctx.opp.id);
      },
    },
  },
  // Lickilicky – Dangerous Lick: coins until tails, 50 more for each heads; Paralyzed if the first is tails.
  'sm5-103': {
    'Dangerous Lick': {
      run(ctx) {
        const heads = headsUntilTails(ctx);
        ctx.hit(50 + 50 * heads);
        if (!heads) ctx.inflict('paralyzed');
      },
    },
  },
  // Eevee – Palette of Friends: 10 for each different type of Pokémon on the Bench.
  'sm5-105': {
    'Palette of Friends': { run: (ctx) => void ctx.hit(10 * new Set(inPlay({ active: null, bench: ctx.me.bench }).flatMap((p) => typesOf(inPlayDef(ctx.state.cards, p)))).size) },
  },
  // Lopunny – Happy Turn: it and its cards may be shuffled into the deck (as Gale Blade).
  'sm5-107': {
    'Happy Turn': {
      choices: (): ChoiceSpec[] => [may('Happy Turn: shuffle Lopunny and all cards attached to it into your deck?')],
      run(ctx) {
        ctx.hit(60);
        if (ctx.choices.boost) ctx.after(() => shuffleSelf(ctx));
      },
    },
  },
  // Purugly – Own the Place: the opponent's Stadium discarded, and then nothing from attacks next turn. Toss Aside: random cards
  // discarded from the opponent's hand down to 3.
  'sm5-109': {
    'Own the Place': {
      run(ctx) {
        ctx.hit(20);
        const stadium = stadiumInPlay(ctx.state);
        if (!stadium || stadium.owner !== ctx.opp.id) return;
        ctx.log(`Own the Place: discarded ${lookupCard(ctx.state.cards, stadium.card.defId).name}.`);
        retireStadium(ctx.state);
        ctx.protect('preventAll');
      },
    },
    'Toss Aside': {
      run(ctx) {
        ctx.hit(60);
        if (ctx.opp.hand.length <= 3 || ctx.handGuarded()) return;
        while (ctx.opp.hand.length > 3) discardAtRandom(ctx);
      },
    },
  },
  // Gumshoos – Identify: the opponent's hand shown, 80 more with a Pokémon there.
  'smp-SM97': {
    Identify: {
      run(ctx) {
        if (ctx.handGuarded()) return void ctx.hit(20);
        ctx.log(`Your opponent's hand: ${ctx.opp.hand.map((c) => lookupCard(ctx.state.cards, c.defId).name).join(', ') || 'no cards'}.`);
        ctx.hit(ctx.opp.hand.some((c) => lookupCard(ctx.state.cards, c.defId).kind === 'pokemon') ? 100 : 20);
      },
    },
  },
  // Oranguru – Resource Management: 3 cards from the discard pile on the bottom of the deck, in the order picked.
  'sm5-114': {
    'Resource Management': {
      choices(s): ChoiceSpec[] {
        const n = Math.min(3, s.ownDiscard.length);
        return n && !allSame(s.ownDiscard) ? [{ kind: 'ownDiscard', min: n, max: n, options: s.ownDiscard, prompt: `Resource Management: put which ${n} card${n === 1 ? '' : 's'} on the bottom of your deck (the first picked at the very bottom)?` }] : [];
      },
      run(ctx) {
        const n = Math.min(3, ctx.me.discard.length);
        if (!n) return ctx.log('Resource Management: your discard pile is empty.');
        const uids = ctx.choices.discardUids ?? [];
        const picked = uids.map((u) => ctx.me.discard.find((c) => c.uid === u)).filter((c): c is CardInstance => !!c);
        const cards = picked.length === n ? picked : ctx.me.discard.slice(0, n);
        ctx.me.discard = ctx.me.discard.filter((c) => !cards.includes(c));
        ctx.me.deck.push(...[...cards].reverse());
        ctx.log(`Resource Management: put ${cards.map((c) => lookupCard(ctx.state.cards, c.defId).name).join(', ')} on the bottom of the deck.`);
      },
    },
  },
  // Pheromosa-GX – Fast Raid: usable on the first player's first turn. Beauty-GX: 50 for each Prize card the opponent has taken.
  'smp-SM66': {
    'Fast Raid': { firstTurn: true, run: (ctx) => void ctx.hit(30) },
    'Beauty-GX': { run: (ctx) => void ctx.hit(50 * Math.max(0, PRIZE_COUNT - ctx.opp.prizes.length)) },
  },
  // Celesteela-GX – Blaster-GX: the player's Prize cards turned face up for the rest of the game.
  'smp-SM67': {
    'Blaster-GX': {
      run(ctx) {
        ctx.hit(180);
        ctx.me.faceUpPrizes = ctx.me.prizes.map((c) => c.uid);
        ctx.log('Blaster-GX: turned all Prize cards face up.');
      },
    },
  },
  // Xurkitree-GX – Lighting-GX: a card from the opponent's shown hand added to their Prize cards face down.
  'smp-SM68': {
    'Lighting-GX': {
      cpuGX: (s) => (s.opponentPrizes ?? 6) <= 2 && (s.opponentHandCount ?? 0) > 0,
      run(ctx) {
        if (ctx.handGuarded()) return;
        if (!ctx.opp.hand.length) return ctx.log("Lighting-GX: your opponent's hand is empty.");
        ctx.log(`Your opponent's hand: ${ctx.opp.hand.map((c) => lookupCard(ctx.state.cards, c.defId).name).join(', ')}.`);
        ctx.pend({ kind: 'oppHandTrainer', source: 'Lighting-GX', any: true, place: 'prize' });
      },
    },
  },
};
