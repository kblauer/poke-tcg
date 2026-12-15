// Crimson Invasion (sm4) attack effects, by card id and attack name: the ones the shared wordings (ex-templates.ts, read through
// smWording) and the word-for-word reprints (bw-reprints.ts) don't play. Cards that reprint an SM Black Star Promo word for
// word are keyed on the promo, their first print (Buzzwole-GX SM69, Registeel SM75, Silvally-GX SM91), as sm1's were; the
// full arts and secret rares play as sm4's own cards (bw-reprints.ts). Ominous Eyes plays as Night Attack (EX Dragon's Shuppet),
// Tower-Go-Round-GX as Replace (energyAnyWay), Clanging Scales as Close Combat (takeMoreNext), Eat Sloppily as Celestial Roar (Dark Explorers' Rayquaza) with 5 cards, Chaos Wheel as
// Giratina-EX's with 30, Glutton-GX as Endgame for any Pokémon (`gluttonPrizes`), Dread Storm-GX as Dark Call-GX's discard
// from each Pokémon (discardFromEach), Lucha Fight as Ferocious Bellow turned round (`charm` 30 more).
// From the text: Sudden Sting reads "evolved from Kakuna during this turn" as Sudden Grip (Beedrill put onto a Kakuna this
// turn); Dance of Flames counts the Energy provided by the opponent's Pokémon (the agreed "Energy attached") and attaches that
// many Fire Energy cards (basic or Special: energyCardOf) from the discard pile, each to a Pokémon clicked, while there are any;
// Burning Bonemerang burns on 1 heads or 2; Waterfall Evolution evolves under the usual limits (evolveError: not on the
// player's first turn nor the turn Magikarp was played; agreed for evolving from the deck by an attack), finding nothing otherwise; Rest heals 90 and leaves it Asleep; Forceful Tackle offers 0 to 9 damage counters
// (it may Knock itself Out); Special Artillery's Special Energy card is the player's pick when they differ; Double Claws'
// "2 Energy" is an amount (agreed with the user, 2026-12-15, as Dark Call-GX): the card picked, all of it when it provides 2 or
// more (Double Colorless Energy), otherwise one more (the player's pick when the cards differ); TLC takes a Benched Pokémon with damage
// counters, unless the attack can't affect it; Volt Switch must switch with a Benched Lightning Pokémon when there is one;
// Pumpkin Bomb's Pokémon Tools are picked before the damage (a Tool on Gourgeist no longer adds to it), all the subsets offered
// while there are 5 Tools or fewer, otherwise how many (the Benched Pokémon's first, Gourgeist's last); Absorption-GX counts
// the attacking player's Prize cards left; Dark Destruction's own Energy is an amount (Gen 6's "an Energy", the user's: a
// Double Colorless Energy alone pays it) and the opponent's 1 Energy card; Punishing Slap counts Darkness Energy provided by
// any of the opponent's Pokémon (Rainbow Energy too); Tropical Head counts the Energy provided by Exeggutor; War Cry counts
// every Pokémon in play, Active and Benched; Draco Melody's Dragon Pokémon is a Basic one (only those go onto the Bench); Sky
// Hunting's Benched Pokémon is picked before the attack and comes in only if the Defending Pokémon is Knocked Out by its
// damage; Amazing Plea asks the opponent before the damage (as Plead, `askOpponent`), the 2 cards picked first (all there are
// with fewer); Symbiont-GX puts the cards face down on the opponent's Prize cards; Blade-GX takes the top Prize card (face
// down: any is as good); Gale Blade's shuffle comes once the attack is over (as Silent Bite).
// The CPUs' GX rules (AttackEffect's `cpuGX`; agreed with the user, 2026-12-15): Dread Storm-GX with 3 or more of the opponent's
// Pokémon with Energy cards attached, Symbiont-GX while the opponent has 2 or fewer Prize cards left, Blade-GX always (a Prize
// card for 1 Energy); each only when no other attack Knocks Out (bestAttack). Glutton-GX, Heavy Rock-GX, Absorption-GX,
// Rebel-GX and Tower-Go-Round-GX do damage: the usual GX rule (gxWorthIt).
// Agreed with the user (2026-12-15): Bell of Silence's lock also stops a Rare Candy's Stage 2 with an Ability (as Evolution
// Jammer stops evolving from the hand, evolveError); Pumpkin Bomb's picks as above; the CPUs' GX rules above; the CPUs answer
// Amazing Plea yes only when the 80 damage would Knock Out their Active Pokémon (pleadAnswer).
import { ATTACK_TEMPLATES } from './ex-templates.js';
import type { AttackEffect, AttackSituation, ChoiceSpec } from '../attacks.js';
import { hasType, isBasicEnergy, lookupCard, namesMatch } from '../cards.js';
import { counts, discardTool, energyPool, evolveError, heldTools, isSpecialEnergy, type InPlayPokemon } from '../engine.js';
import { shuffle } from '../rng.js';
import { toDiscard, activeStadium, inPlayDef, isEvolved, openBenchSlot, pokemonName } from '../status.js';
import { benchedSlots, discardOwnEnergy, energyCardOf, energyCards, inPlay, same } from './common.js';
import { removeDefenderEnergy, shuffleIntoDeck } from './dp1.js';
import { snipeChosen } from './bw2.js';
import { shuffleSelf } from './bw5.js';
import { EX3 } from './ex3.js';
import { trainerEffect } from './index.js';
import { discardFromEach, reachesDefender } from './neo3.js';
import { healUpTo } from './si1.js';

/** "You may …" asked before the attack: yes first. */
const may = (prompt: string): ChoiceSpec => ({ kind: 'boost', options: [true, false], prompt });

/** The Pokémon Tools on the attacking player's Pokémon, the Benched Pokémon's first and the attacker's last (Pumpkin Bomb). */
const ownTools = (s: Pick<AttackSituation, 'attacker' | 'ownBench' | 'cards'>) =>
  [...s.ownBench.filter((p): p is InPlayPokemon => !!p), s.attacker].flatMap((p) => heldTools(s.cards, p).map((t) => ({ pokemon: p, uid: t.tool.card.uid, name: t.name })));

/** Pumpkin Bomb: every subset of the Tools (bit i: the i-th), while there are 5 or fewer; otherwise how many. */
const SUBSETS_UP_TO = 5;

export const SM4: Record<string, Record<string, AttackEffect>> = {
  // Beedrill – Sudden Sting: evolved from Kakuna this turn, the opponent's Active Pokémon Paralyzed and Poisoned.
  'sm4-3': {
    'Sudden Sting': {
      run(ctx) {
        ctx.hit(10);
        const under = ctx.attacker.evolvedFrom.at(-1);
        if (ctx.attacker.playedTurn !== ctx.turn || !under || !namesMatch(lookupCard(ctx.state.cards, under.defId).name, 'Kakuna')) return;
        ctx.inflict('paralyzed');
        ctx.inflict('poisoned');
      },
    },
  },
  // Alolan Marowak – Dance of Flames: a Fire Energy card from the discard pile for each Energy attached to the opponent's
  // Pokémon, to the player's Pokémon as they like. Burning Bonemerang: 2 coins, 70 for each heads, Burned on any heads.
  'sm4-12': {
    'Dance of Flames': {
      run(ctx) {
        const n = inPlay(ctx.opp).reduce((total, p) => total + energyPool(p, ctx.state.cards).length, 0);
        const fire = ctx.me.discard.filter((c) => lookupCard(ctx.state.cards, c.defId).kind === 'energy' && energyCardOf(ctx.state.cards, c, 'fire')).length;
        if (!n || !fire) return ctx.log('Dance of Flames did nothing.');
        ctx.pend({ kind: 'attachFromDiscard', source: 'Dance of Flames', count: Math.min(n, fire), type: 'fire', typedCards: true });
      },
    },
    'Burning Bonemerang': {
      run(ctx) {
        const heads = ctx.flips(2);
        ctx.hit(70 * heads);
        if (heads) ctx.inflict('burned');
      },
    },
  },
  // Magikarp – Waterfall Evolution: a card that evolves from it, from the deck onto it, under the usual limits (evolveError).
  'sm4-17': {
    'Waterfall Evolution': {
      run(ctx) {
        const sides = [ctx.me, ctx.opp];
        const names = [
          ...new Set(
            ctx.me.deck.flatMap((c) => {
              const d = lookupCard(ctx.state.cards, c.defId);
              return d.kind === 'pokemon' && !evolveError(d, ctx.attacker, ctx.state.cards, ctx.turn, sides, activeStadium(ctx.state)?.card, false) ? [d.name] : [];
            }),
          ),
        ];
        if (names.length) return ctx.pend({ kind: 'evolveFromDeck', source: 'Waterfall Evolution', target: 'active', names });
        [ctx.me.deck, ctx.state.rngState] = shuffle(ctx.me.deck, ctx.state.rngState);
        ctx.log('Waterfall Evolution: nothing in the deck can evolve it now.');
      },
    },
  },
  // Gyarados-GX – Dread Storm-GX: an Energy discarded from each of the opponent's Pokémon.
  'sm4-18': {
    'Dread Storm-GX': {
      cpuGX: (s) => [s.defender, ...s.opponentBench].filter((p) => p?.energy.some((e) => !e.provides)).length >= 3,
      run: (ctx) => discardFromEach(ctx, [...(ctx.opp.active ? ['active' as const] : []), ...benchedSlots(ctx.opp.bench)], 'Dread Storm-GX'),
    },
  },
  // Piloswine – Rest: Asleep, 90 healed.
  'sm4-20': {
    Rest: {
      run(ctx) {
        healUpTo(ctx, ctx.me, ctx.attacker, 90);
        ctx.sleepSelf();
      },
    },
  },
  // Mamoswine – Forceful Tackle: up to 9 damage counters on itself, 10 more for each.
  'sm4-21': {
    'Forceful Tackle': {
      choices: (): ChoiceSpec[] => [{ kind: 'amount', options: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9], prompt: 'Forceful Tackle: how many damage counters do you put on Mamoswine (10 more damage each)?' }],
      run(ctx) {
        const n = Math.max(0, Math.min(9, ctx.choices.amount ?? 0));
        if (n) {
          ctx.attacker.damage += 10 * n;
          ctx.log(`Put ${n} damage counter${n === 1 ? '' : 's'} on ${ctx.attackerDef.name}.`);
        }
        ctx.hit(90 + 10 * n);
      },
    },
  },
  // Octillery – Special Artillery: a Special Energy discarded from it if the player likes, 80 more.
  'sm4-23': {
    'Special Artillery': {
      choices(s, c): ChoiceSpec[] {
        const specials = s.attacker.energy.filter((e) => !e.provides && isSpecialEnergy(s.cards, e));
        if (!specials.length) return [];
        const ask = may('Special Artillery: discard a Special Energy from Octillery for 80 more damage?');
        return c.boost && new Set(specials.map((e) => e.defId)).size > 1 ? [ask, { kind: 'ownEnergy', count: 1, options: specials, prompt: 'Special Artillery: discard which Special Energy?' }] : [ask];
      },
      run(ctx) {
        const specials = ctx.attacker.energy.filter((e) => !e.provides && isSpecialEnergy(ctx.state.cards, e));
        const gone = ctx.choices.boost ? (specials.find((e) => e.uid === ctx.choices.energyUids?.[0]) ?? specials[0]) : undefined;
        if (gone) {
          ctx.attacker.energy = ctx.attacker.energy.filter((e) => e !== gone);
          toDiscard(ctx.me, gone);
          ctx.log(`Discarded ${lookupCard(ctx.state.cards, gone.defId).name} from ${ctx.attackerDef.name}.`);
        }
        ctx.hit(gone ? 120 : 40);
      },
    },
  },
  // Crawdaunt – Double Claws: 2 Energy (an amount, as Dark Call-GX) discarded from the opponent's Active Pokémon: the card
  // picked, and one more if it provides only 1.
  'sm4-25': {
    'Double Claws': {
      choices: (s): ChoiceSpec[] => (energyCards(s.defender).length ? [{ kind: 'defenderEnergy', options: energyCards(s.defender), prompt: "Double Claws: discard which Energy from your opponent's Active Pokémon?" }] : []),
      run(ctx) {
        ctx.hit(80);
        const defender = ctx.opp.active;
        const card = defender && (energyCards(defender).find((e) => e.uid === ctx.choices.defenderEnergyUid) ?? energyCards(defender)[0]);
        if (!defender || !card) return;
        const amount = energyPool({ ...defender, energy: [card] }, ctx.state.cards).length;
        ctx.discardDefenderEnergy(card.uid);
        if (amount < 2 && !defender.energy.includes(card)) removeDefenderEnergy(ctx, 1, 'Double Claws');
      },
    },
  },
  // Milotic – TLC: one of the opponent's Benched Pokémon with damage counters, and its cards, shuffled into their deck.
  'sm4-27': {
    TLC: {
      choices(s): ChoiceSpec[] {
        const options = benchedSlots(s.opponentBench).filter((i) => s.opponentBench[i]!.damage > 0);
        return options.length ? [{ kind: 'opponentBench', options, prompt: "TLC: shuffle which of your opponent's damaged Benched Pokémon into their deck?" }] : [];
      },
      run(ctx) {
        const slot = ctx.choices.benchSlot;
        const p = slot === undefined ? null : ctx.opp.bench[slot];
        if (!p || !p.damage) return ctx.log('TLC did nothing.');
        if (!ctx.canAffect(ctx.opp, p)) return;
        shuffleIntoDeck(ctx, ctx.opp, p);
      },
    },
  },
  // Alolan Golem-GX – Heavy Rock-GX: the opponent can't play any cards from their hand during their next turn (handLock,
  // trainerLockError).
  'sm4-34': {
    'Heavy Rock-GX': {
      run(ctx) {
        ctx.hit(100);
        ctx.opp.noHandCardsUntil = ctx.turn + 1;
        ctx.log("Your opponent can't play any cards from their hand during their next turn.", ctx.opp.id);
      },
    },
  },
  // Emolga – Energy Catch: 3 basic Energy cards from the discard pile into the hand. Volt Switch: switched with one of the
  // player's Benched Lightning Pokémon.
  'sm4-35': {
    'Energy Catch': {
      run(ctx) {
        if (!ctx.me.discard.some((c) => isBasicEnergy(lookupCard(ctx.state.cards, c.defId)))) return ctx.log('Energy Catch: you have no basic Energy cards in your discard pile.');
        ctx.pend({ kind: 'discardToHand', source: 'Energy Catch', count: 3, filter: 'basicEnergy', exact: true });
      },
    },
    'Volt Switch': {
      choices(s): ChoiceSpec[] {
        const options = benchedSlots(s.ownBench).filter((i) => hasType(inPlayDef(s.cards, s.ownBench[i]!), 'lightning'));
        return options.length ? [{ kind: 'ownBench', options, prompt: 'Volt Switch: switch Emolga with which of your Benched Lightning Pokémon?' }] : [];
      },
      run(ctx) {
        ctx.hit(30);
        const slot = ctx.choices.ownBenchSlot;
        if (slot !== undefined && ctx.me.bench[slot]) ctx.after(() => ctx.switchOwn(slot));
      },
    },
  },
  // Gastly – Ominous Eyes: as Night Attack (EX Dragon's Shuppet).
  'sm4-36': { 'Ominous Eyes': same(() => EX3['ex3-43']?.['Night Attack']) },
  // Mismagius – Chaos Wheel: as Giratina-EX's, with 30. Dark Arts: 20 for each card in the opponent's hand.
  'sm4-40': {
    'Chaos Wheel': {
      run(ctx) {
        ctx.hit(30);
        ctx.opp.noToolsStadiumsUntil = ctx.turn + 1;
        ctx.opp.noSpecialEnergyUntil = ctx.turn + 1;
        ctx.log("Your opponent can't play Pokémon Tool, Special Energy or Stadium cards from their hand during their next turn.", ctx.opp.id);
      },
    },
    'Dark Arts': { run: (ctx) => void ctx.hit(20 * ctx.opp.hand.length) },
  },
  // Chimecho – Bell of Silence: no Pokémon that has an Ability from the opponent's hand during their next turn (handLock).
  'sm4-43': {
    'Bell of Silence': {
      run(ctx) {
        ctx.hit(10);
        ctx.opp.noAbilityPokemonUntil = ctx.turn + 1;
        ctx.log("Your opponent can't play Pokémon that have an Ability from their hand during their next turn.", ctx.opp.id);
      },
    },
  },
  // Gourgeist – Pumpkin Bomb: any of the player's Pokémon Tools discarded before the damage, 40 more for each.
  'sm4-45': {
    'Pumpkin Bomb': {
      choices(s): ChoiceSpec[] {
        const tools = ownTools(s);
        if (!tools.length) return [];
        if (tools.length > SUBSETS_UP_TO) return [{ kind: 'amount', options: Array.from({ length: tools.length + 1 }, (_, i) => i), prompt: 'Pumpkin Bomb: discard how many Pokémon Tool cards from your Pokémon (40 more damage each)?' }];
        const subsets = Array.from({ length: 2 ** tools.length }, (_, mask) => mask);
        const label = (mask: number) => tools.filter((_, i) => mask & (1 << i)).map((t) => `${t.name} (${inPlayDef(s.cards, t.pokemon).name})`).join(', ') || 'None';
        return [{ kind: 'amount', options: subsets, labels: subsets.map(label), prompt: 'Pumpkin Bomb: discard which Pokémon Tool cards from your Pokémon (40 more damage each)?' }];
      },
      run(ctx) {
        const tools = ownTools({ attacker: ctx.attacker, ownBench: ctx.me.bench, cards: ctx.state.cards });
        const n = ctx.choices.amount ?? 0;
        const gone = tools.length > SUBSETS_UP_TO ? tools.slice(0, n) : tools.filter((_, i) => n & (1 << i));
        for (const t of gone) {
          discardTool(ctx.state, ctx.me, t.pokemon, t.uid);
          ctx.log(`Pumpkin Bomb: discarded ${t.name} from ${pokemonName(ctx.state, t.pokemon)}.`);
        }
        ctx.hit(10 + 40 * gone.length);
      },
    },
  },
  // Oranguru – Fixer of the Forest: 3 Pokémon Tool cards from the discard pile into the hand.
  'sm4-48': {
    'Fixer of the Forest': {
      run(ctx) {
        if (!ctx.me.discard.some((c) => !!trainerEffect(c.defId)?.tool)) return ctx.log('Fixer of the Forest: you have no Pokémon Tool cards in your discard pile.');
        ctx.pend({ kind: 'discardToHand', source: 'Fixer of the Forest', count: 3, filter: 'tool', exact: true });
      },
    },
  },
  // Nihilego-GX – Symbiont-GX: the top 2 cards of the opponent's deck added to their Prize cards.
  'sm4-49': {
    'Symbiont-GX': {
      cpuGX: (s) => (s.opponentPrizes ?? 6) <= 2,
      run(ctx) {
        const top = ctx.opp.deck.splice(0, 2);
        ctx.opp.prizes.push(...top);
        ctx.log(`Symbiont-GX: added ${top.length} card${top.length === 1 ? '' : 's'} from the top of the deck to the Prize cards.`, ctx.opp.id);
      },
    },
  },
  // Primeape – Lucha Fight: the Defending Pokémon's attacks do 30 more next turn, before Weakness and Resistance (`charm`).
  'sm4-51': {
    'Lucha Fight': {
      run(ctx) {
        ctx.hit(90);
        ctx.affectDefender((e) => {
          e.charm = { amount: -30, until: ctx.turn + 1 };
          ctx.log(`${ctx.defenderDef.name}'s attacks do 30 more damage next turn.`, ctx.opp.id);
        });
      },
    },
  },
  // Bewear – Cross-Cut: 60 more against an Evolution Pokémon.
  'sm4-56': { 'Cross-Cut': { run: (ctx) => void ctx.hit(isEvolved(ctx.state.cards, ctx.defender) ? 120 : 60) } },
  // Buzzwole-GX – Absorption-GX: 40 for each of the player's Prize cards left.
  'smp-SM69': { 'Absorption-GX': { run: (ctx) => void ctx.hit(40 * ctx.me.prizes.length) } },
  // Hydreigon – Dark Destruction: an Energy from it discarded if the player likes, and then one from the opponent's Active Pokémon.
  'sm4-62': {
    'Dark Destruction': {
      choices: (s): ChoiceSpec[] => (energyCards(s.attacker).length ? [may("Dark Destruction: discard an Energy from Hydreigon to discard an Energy from your opponent's Active Pokémon?")] : []),
      run(ctx) {
        ctx.hit(120);
        if (!ctx.choices.boost || !discardOwnEnergy(ctx, 1, 'Dark Destruction', undefined, true)) return;
        if (ctx.opp.active && reachesDefender(ctx)) removeDefenderEnergy(ctx, 1, 'Dark Destruction');
      },
    },
  },
  // Guzzlord-GX – Eat Sloppily: the top 5 cards discarded, the Energy cards among them attached to it. Glutton-GX: a Pokémon it
  // Knocks Out gives 2 more Prize cards.
  'sm4-63': {
    'Eat Sloppily': {
      run(ctx) {
        const top = ctx.me.deck.splice(0, 5);
        const energy = top.filter((c) => lookupCard(ctx.state.cards, c.defId).kind === 'energy');
        toDiscard(ctx.me, ...top.filter((c) => !energy.includes(c)));
        ctx.attacker.energy.push(...energy);
        ctx.log(`Discarded the top ${top.length} card${top.length === 1 ? '' : 's'} of the deck${energy.length ? ` and attached ${energy.map((c) => lookupCard(ctx.state.cards, c.defId).name).join(', ')} to ${ctx.attackerDef.name}` : ''}.`);
      },
    },
    'Glutton-GX': {
      run(ctx) {
        (ctx.attacker.effects ??= {}).gluttonPrizes = ctx.turn;
        ctx.hit(100);
      },
    },
  },
  // Aggron – Revenge Cannon: 10 more for each damage counter on the player's Benched Pokémon.
  'sm4-67': { 'Revenge Cannon': { run: (ctx) => void ctx.hit(10 + ctx.me.bench.reduce((n, p) => n + (p ? Math.floor(p.damage / 10) : 0), 0) * 10) } },
  // Registeel – Iron Hand: with Regice on the Bench, 30 healed from it.
  'smp-SM75': {
    'Iron Hand': {
      run(ctx) {
        ctx.hit(90);
        if (ctx.me.bench.some((p) => p && namesMatch(inPlayDef(ctx.state.cards, p).name, 'Regice'))) healUpTo(ctx, ctx.me, ctx.attacker, 30);
      },
    },
  },
  // Kartana-GX – Gale Blade: it and its cards may be shuffled into the deck. Blade-GX: a Prize card taken.
  'sm4-70': {
    'Gale Blade': {
      choices: (): ChoiceSpec[] => [may('Gale Blade: shuffle Kartana-GX and all cards attached to it into your deck?')],
      run(ctx) {
        ctx.hit(70);
        if (ctx.choices.boost) ctx.after(() => shuffleSelf(ctx));
      },
    },
    'Blade-GX': {
      cpuGX: () => true,
      run(ctx) {
        const prize = ctx.me.prizes.pop();
        if (!prize) return ctx.log('Blade-GX: no Prize cards left.');
        ctx.me.faceUpPrizes = ctx.me.faceUpPrizes?.filter((uid) => uid !== prize.uid);
        ctx.me.hand.push(prize);
        ctx.log('Blade-GX: took a Prize card.');
      },
    },
  },
  // Wigglytuff – Punishing Slap: 60 more if any of the opponent's Pokémon have Darkness Energy attached.
  'sm4-72': { 'Punishing Slap': { run: (ctx) => void ctx.hit(inPlay(ctx.opp).some((p) => energyPool(p, ctx.state.cards).some((t) => counts(t, 'darkness'))) ? 120 : 60) } },
  // Alolan Exeggutor-GX – Tropical Head: 20 for each Energy attached to it, to one of the opponent's Pokémon. Tower-Go-Round-GX:
  // any number of Energy moved between the player's Pokémon (Replace).
  'sm4-74': {
    'Tropical Head': snipeChosen((ctx) => 20 * energyPool(ctx.attacker, ctx.state.cards).length),
    'Tower-Go-Round-GX': same(() => ATTACK_TEMPLATES.energyAnyWay?.make(180, [], 'Tower-Go-Round-GX')),
  },
  // Kommo-o – War Cry: 90 more with fewer Pokémon in play than the opponent. Clanging Scales: 30 more damage to it next turn.
  'sm4-77': {
    'War Cry': { run: (ctx) => void ctx.hit(inPlay(ctx.me).length < inPlay(ctx.opp).length ? 120 : 30) },
    'Clanging Scales': same(() => ATTACK_TEMPLATES.takeMoreNext?.make(130, ['30'], 'Clanging Scales')),
  },
  // Altaria – Draco Melody: heads, a (Basic) Dragon Pokémon from the deck onto the Bench.
  'sm4-80': {
    'Draco Melody': {
      run(ctx) {
        if (!ctx.flip()) return ctx.log('Draco Melody did nothing.');
        if (ctx.me.deck.length && openBenchSlot(ctx.me, ctx.state.cards, activeStadium(ctx.state)?.card) >= 0) ctx.pend({ kind: 'pickFromDeck', source: 'Draco Melody', filter: 'basicType', type: 'dragon', toBench: true, optional: true });
      },
    },
  },
  // Staraptor – Sky Hunting: switched with one of the player's Benched Pokémon if the Defending Pokémon is Knocked Out by its damage.
  'sm4-83': {
    'Sky Hunting': {
      choices: (s): ChoiceSpec[] => (benchedSlots(s.ownBench).length ? [{ kind: 'ownBench', options: benchedSlots(s.ownBench), prompt: 'Sky Hunting: if it Knocks Out, switch Staraptor with which of your Benched Pokémon?' }] : []),
      run(ctx) {
        ctx.hit(120);
        const defender = ctx.defender;
        const slot = ctx.choices.ownBenchSlot;
        ctx.after(() => {
          if (slot !== undefined && ctx.me.bench[slot] && defender.damage >= inPlayDef(ctx.state.cards, defender).hp) ctx.switchOwn(slot);
        });
      },
    },
  },
  // Cinccino – Amazing Plea: 2 cards from the discard pile into the hand if the opponent says yes; no, 80 to their Active Pokémon.
  'sm4-86': {
    'Amazing Plea': {
      askOpponent: 'amazingPlea',
      choices(s): ChoiceSpec[] {
        const n = Math.min(2, s.ownDiscard.length);
        return n ? [{ kind: 'ownDiscard', min: n, max: n, options: s.ownDiscard, prompt: 'Amazing Plea: choose 2 cards from your discard pile to ask your opponent for' }] : [];
      },
      run(ctx) {
        if (ctx.choices.answer !== 0) return void ctx.hit(80);
        const cards = ctx.me.discard.filter((c) => ctx.choices.discardUids?.includes(c.uid));
        ctx.me.discard = ctx.me.discard.filter((c) => !cards.includes(c));
        ctx.me.hand.push(...cards);
        ctx.log(cards.length ? `Amazing Plea: put ${cards.map((c) => lookupCard(ctx.state.cards, c.defId).name).join(' and ')} into the hand.` : 'Amazing Plea did nothing.');
      },
    },
  },
  // Silvally-GX – Rebel-GX: 50 for each of the opponent's Benched Pokémon.
  'smp-SM91': { 'Rebel-GX': { run: (ctx) => void ctx.hit(50 * benchedSlots(ctx.opp.bench).length) } },
};
