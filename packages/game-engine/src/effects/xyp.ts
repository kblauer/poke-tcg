// XY Black Star Promos (xyp) attack effects, by card id and attack name: the ones the shared wordings (ex-templates.ts), the
// word-for-word reprints (bw-reprints.ts) and the later sets' first prints keyed on a promo (xy2.ts' Charizard-EX, xy6.ts'
// Latios-EX…) don't play. Many promos were first printed here and reprinted in a later set, whose own effects they play
// (White Kyurem's and Tyranitar's are Fates Collide's, Precognitive Dream Plasma Blast Musharna's, Stoke Flashfire
// Charizard-EX's). Abyssal Sleep is Hibernation Spore's (2 coins between turns); Call of Time and Time Call are Evolution Wish's
// after the coin (as the DP promo Celebi's Time Call); Swords Dance is Platinum Scyther's (`boostedAttack` on Slash); Overspark
// is Discharge's; Right Back at You is Counter Head's (`mirrorShell`); Silent Bite's shuffle is Deck and Cover's (shuffleSelf);
// Megaton Fang is Unown H's Hidden Power; Whisk Away is Covet's (`oppHandTrainer` to the bottom, a Pokémon card); Hazard
// Stinger is Severe Poison's (4 counters) with Paralysis; Wings of Disaster discards Tools as Misinformation; Mega Ascension
// is a search for the named card, shown; Magnetic Laser and Gather Light move Energy as Energy Wheel does (energyCanMove).
// Type Switch sets the attacker's type through the player's next turn (`typeSwitch`, inPlayDef; it ends as the effects of
// attacks do, when it leaves the Active Spot or evolves); Diamond Force is a shield for the player's side while M Diancie-EX
// stays Active (`diamondForce`, attacks.ts' barriers).
// From the text, to confirm with the user: Type Switch offers the 10 types but Colorless; Energy Assist's Benched Pokémon is
// picked before the coin; Emperor's Command counts every Pokémon the opponent has in play, Active and Benched; Night Scan
// counts Trainer cards (Items, Supporters, Stadiums, Tools) in the opponent's hand, Wonder Flare Energy cards (basic or
// Special); Powder counts the Energy provided by the opponent's Active Pokémon (Rainbow Energy too, the user's reading of
// "for each [type] Energy attached"); Dragon Blast discards an amount of Energy (Double Colorless pays neither; Rainbow
// Energy either); Prismatic Wave counts the different types among the opponent's Benched Pokémon (a dual-type Pokémon both
// of its types); Crimson Edge counts the damage counters on M Garchomp-EX before its attack's damage; Beastly Fang counts
// the opponent's Pokémon-EX in play (Mega Evolution Pokémon-EX too); Savage Wing's basic Fire Energy cards are the player's
// pick (none too); Magma Eruption and Strongarm Impact are asked before the attack (both decks discarded only if the
// player says yes), Magma Eruption counting Energy cards from both decks; Torpedo Dive counts each Benched Pokémon's Retreat
// Cost as it is now; Deep Wind heals after its damage; Light of Life and Wings of Destruction look at the opponent's Active
// and Benched Pokémon (any variant of the name, the -EX too); Magnetic Laser's Metal Energy is an Energy card providing Metal
// (Rainbow Energy too), from any one of the player's Benched Pokémon; Diamond Force covers the player's Benched Pokémon too
// and ends as soon as M Diancie-EX leaves the Active Spot (benched, Knocked Out or evolved); Assault Sword's "no Energy"
// counts Energy cards attached; Mud Flood counts the Water Energy cards (basic or Special) among the top 4 cards; Nurse's
// Egg discards an amount of Energy (2, Double Colorless alone too) and heals each Benched Pokémon even with nothing to
// discard; Conform compares the hands as the attack is used; Disaster Wing's Trainer card is any Trainer card; Stardust's
// Special Energy card is the player's pick, the protection only if it's discarded; Eon Connection and Summoning Draw look
// for any variant of the name on the Bench; Gather Light moves any Energy cards (none too) from any of the Benched
// Pokémon; Energy Hunt attaches a basic Energy card for each heads, each to one of the player's Benched Pokémon-EX (the
// player's pick each time; all there are if fewer); Let's Eat Together heals each Active Pokémon what damage it has.
import { type AttackContext, type AttackEffect, type ChoiceSpec } from '../attacks.js';
import { isBasicEnergy, isTrainerCard, lookupCard, namesMatch, typesOf, type EnergyType } from '../cards.js';
import { counts, discardTool, energyPool, heldTool, isSpecialEnergy, retreatCost } from '../engine.js';
import { shuffle } from '../rng.js';
import { toDiscard, hasSpecialCondition, inPlayDef, pokemonName, activeStadium } from '../status.js';
import { benchedSlots, damageChosen, discardOwn, discardOwnEnergy, energyCanMove, energyCardOf, inPlay, opponentTargets, same } from './common.js';
import { BW10 } from './bw10.js';
import { shuffleSelf } from './bw5.js';
import { template } from './bw2.js';
import { evolutionWish } from './dpp.js';
import { XY10 } from './xy10.js';
import { trainerEffect } from './index.js';
import { XY2 } from './xy2.js';

/** The types Type Switch can choose (every type but Colorless). */
const TYPE_SWITCH: EnergyType[] = ['grass', 'fire', 'water', 'lightning', 'psychic', 'fighting', 'darkness', 'metal', 'fairy', 'dragon'];

/** Type Switch: the attacker is the chosen type until the end of the player's next turn (inPlayDef). */
const typeSwitch: AttackEffect = {
  choices: (): ChoiceSpec[] => [{ kind: 'type', options: TYPE_SWITCH, prompt: 'Type Switch: choose the type this Pokémon will be' }],
  run(ctx) {
    const type = ctx.choices.type;
    if (!type || !TYPE_SWITCH.includes(type)) return ctx.log('Type Switch did nothing.');
    (ctx.attacker.effects ??= {}).typeSwitch = { type, until: ctx.turn + 2 };
    ctx.log(`${ctx.attackerDef.name} is a ${type[0]!.toUpperCase()}${type.slice(1)} Pokémon until the end of your next turn.`);
  },
};

/** Call of Time, Time Call: heads, Evolution Wish (a card from the deck that evolves one of the player's Pokémon). */
const callOfTime = (source: string): AttackEffect => ({
  run(ctx) {
    if (!ctx.flip()) return ctx.log(`${source} did nothing.`);
    evolutionWish(source).run(ctx);
  },
});

/** Mega Ascension: the named Mega Evolution card from the deck into the hand, shown. */
const megaAscension = (mega: string): AttackEffect => ({
  run(ctx) {
    if (ctx.me.deck.length) ctx.pend({ kind: 'pickFromDeck', source: 'Mega Ascension', filter: 'named', name: mega, reveal: true, optional: true });
  },
});

/** Precognitive Dream: Plasma Blast Musharna's. */
const precognitiveDream = same(() => BW10['bw10-40']?.['Precognitive Dream']);

/** Energy Assist (Victini): heads, a basic Energy card from the discard pile onto the Benched Pokémon picked first. */
const victoryAssist: AttackEffect = {
  choices: (s): ChoiceSpec[] => (benchedSlots(s.ownBench).length ? [{ kind: 'ownBench', options: benchedSlots(s.ownBench), prompt: 'Energy Assist: choose one of your Benched Pokémon to attach a basic Energy card to (on heads)' }] : []),
  run(ctx) {
    if (!ctx.flip()) return ctx.log('Energy Assist did nothing.');
    const slot = ctx.choices.ownBenchSlot;
    if (slot !== undefined && ctx.me.bench[slot] && ctx.me.discard.some((c) => isBasicEnergy(lookupCard(ctx.state.cards, c.defId)))) ctx.pend({ kind: 'attachFromDiscard', source: 'Energy Assist', count: 1, target: slot });
  },
};

/** Overspark: every Lightning Energy card on it discarded, 50 for each (as Discharge). */
const overspark: AttackEffect = {
  run(ctx) {
    const lightning = ctx.attacker.energy.filter((e) => !e.provides && energyCardOf(ctx.state.cards, e, 'lightning'));
    discardOwn(ctx, lightning);
    ctx.hit(50 * lightning.length);
  },
};

/** "If your opponent has [name] (including [name]-EX) in play, this attack does N more damage." */
const rivalMore = (rival: string, damage: number, more: number): AttackEffect => ({
  run(ctx) {
    const there = inPlay(ctx.opp).some((p) => {
      const name = inPlayDef(ctx.state.cards, p).name;
      return namesMatch(name, rival) || namesMatch(name, `${rival}-EX`);
    });
    ctx.hit(there ? damage + more : damage);
  },
});

/** "Your opponent reveals his or her hand": the cards logged for the attacking player. */
const revealHand = (ctx: AttackContext) => !ctx.handGuarded() && ctx.log(`Your opponent's hand: ${ctx.opp.hand.map((c) => lookupCard(ctx.state.cards, c.defId).name).join(', ') || 'no cards'}.`);

/** Discard the top `n` cards of each player's deck: the cards discarded. */
const millBoth = (ctx: AttackContext, n: number) => {
  const mine = ctx.me.deck.splice(0, n);
  const theirs = ctx.opp.deck.splice(0, n);
  toDiscard(ctx.me, ...mine);
  toDiscard(ctx.opp, ...theirs);
  ctx.log(`Discarded the top ${mine.length} cards of your deck and the top ${theirs.length} of your opponent's.`);
  return [...mine, ...theirs];
};

/** "You may …" asked before the attack. */
const mayAsk = (prompt: string) => (): ChoiceSpec[] => [{ kind: 'boost', options: [true, false], prompt }];

/** Stardust: the Special Energy cards on the Defending Pokémon. */
const specialOnDefender = (s: { cards: Parameters<typeof isSpecialEnergy>[0]; defender: { energy: Parameters<typeof isSpecialEnergy>[1][] } }) => s.defender.energy.filter((e) => !e.provides && isSpecialEnergy(s.cards, e));

export const XYP: Record<string, Record<string, AttackEffect>> = {
  // Honedge – Swords Dance: Slash's base damage is 40 next turn.
  'xyp-XY12': {
    'Swords Dance': {
      run(ctx) {
        (ctx.attacker.effects ??= {}).boostedAttack = { attack: 'Slash', turn: ctx.turn + 2 };
        ctx.log(`${ctx.attackerDef.name}'s Slash's base damage is 40 next turn.`);
      },
    },
    Slash: { run: (ctx) => void ctx.hit(ctx.attacker.effects?.boostedAttack?.attack === 'Slash' && ctx.attacker.effects.boostedAttack.turn === ctx.turn ? 40 : 20) },
  },
  // Charizard-EX – Mega Ascension: M Charizard-EX from the deck.
  'xyp-XY17': { 'Mega Ascension': megaAscension('M Charizard-EX') },
  // Delphox-EX – Wonder Flare: 40 more for each Energy card in the opponent's hand, shown.
  'xyp-XY19': {
    'Wonder Flare': {
      run(ctx) {
        revealHand(ctx);
        ctx.hit(80 + 40 * (ctx.handGuarded() ? [] : ctx.opp.hand).filter((c) => lookupCard(ctx.state.cards, c.defId).kind === 'energy').length);
      },
    },
  },
  // Darkrai – Deep Wind: 60 more, and 30 healed from it, while the opponent's Active Pokémon is Asleep.
  'xyp-XY22': {
    'Deep Wind': {
      run(ctx) {
        const asleep = ctx.defender.condition === 'asleep';
        ctx.hit(asleep ? 120 : 60);
        if (asleep) ctx.heal(30);
      },
    },
  },
  // Shiftry – Whisk Away: the opponent's hand shown; a Pokémon card from it to the bottom of their deck, for 30 more.
  'xyp-XY23': {
    'Whisk Away': {
      run(ctx) {
        revealHand(ctx);
        const pokemon = !ctx.handGuarded() && ctx.opp.hand.some((c) => lookupCard(ctx.state.cards, c.defId).kind === 'pokemon');
        ctx.hit(pokemon ? 60 : 30);
        if (pokemon) ctx.pend({ source: 'Whisk Away', kind: 'oppHandTrainer', filter: 'pokemon', place: 'bottom' });
      },
    },
  },
  // Krookodile-EX – Megaton Fang: a card from the hand discarded, or nothing (as Unown H's Hidden Power).
  'xyp-XY25': {
    'Megaton Fang': {
      run(ctx) {
        if (!ctx.me.hand.length) return ctx.log('Megaton Fang did nothing: your hand is empty.');
        ctx.hit(130);
        ctx.pend({ kind: 'discardFromHand', source: 'Megaton Fang', count: 1 });
      },
    },
  },
  // Xerneas – Light of Life: 40 more against Yveltal. Yveltal – Wings of Destruction: 40 more against Xerneas.
  'xyp-XY31': { 'Light of Life': rivalMore('Yveltal', 80, 40) },
  'xyp-XY32': { 'Wings of Destruction': rivalMore('Xerneas', 80, 40) },
  // Metagross-EX – Magnetic Laser: a Metal Energy may be moved from one of the Benched Pokémon to it.
  'xyp-XY34': {
    'Magnetic Laser': {
      choices: (s): ChoiceSpec[] => {
        const options = s.ownBench.flatMap((p) => p?.energy.filter((e) => !e.provides && energyCardOf(s.cards, e, 'metal')) ?? []);
        return options.length ? [{ kind: 'ownEnergyUpTo', options, max: 1, prompt: 'Magnetic Laser: you may choose a Metal Energy on your Bench to move to Metagross-EX' }] : [];
      },
      run(ctx) {
        ctx.hit(20);
        const uid = ctx.choices.energyUids?.[0];
        const from = ctx.me.bench.find((p) => p?.energy.some((e) => e.uid === uid));
        if (!from || !energyCanMove(ctx, from)) return;
        const card = from.energy.find((e) => e.uid === uid)!;
        from.energy = from.energy.filter((e) => e !== card);
        ctx.attacker.energy.push(card);
        ctx.log(`Moved ${lookupCard(ctx.state.cards, card.defId).name} from ${pokemonName(ctx.state, from)} to ${ctx.attackerDef.name}.`);
      },
    },
  },
  // M Diancie-EX – Diamond Force: no damage to the player's Pokémon from the opponent's Pokémon-EX next turn, while it stays Active.
  'xyp-XY44': {
    'Diamond Force': {
      run(ctx) {
        ctx.hit(100);
        (ctx.attacker.effects ??= {}).diamondForce = ctx.turn + 1;
        ctx.log("Damage done to your Pokémon by your opponent's Pokémon-EX is prevented next turn, while M Diancie-EX stays Active.");
      },
    },
  },
  // Gallade-EX – Assault Sword: 40 more against an Active Pokémon with no Energy attached.
  'xyp-XY45': { 'Assault Sword': { run: (ctx) => void ctx.hit(ctx.defender.energy.length ? 40 : 80) } },
  // Regirock – Land Maker: 2 Stadium cards from the discard pile into the hand.
  'xyp-XY49': {
    'Land Maker': {
      run(ctx) {
        if (!ctx.me.discard.some((c) => !!trainerEffect(c.defId)?.stadium)) return ctx.log('Land Maker: no Stadium cards in your discard pile.');
        ctx.pend({ kind: 'discardToHand', source: 'Land Maker', count: 2, filter: 'stadium', exact: true });
      },
    },
  },
  // Pangoro – Crazy Knuckle: 40 more while it has a Special Condition.
  'xyp-XY50': { 'Crazy Knuckle': { run: (ctx) => void ctx.hit(hasSpecialCondition(ctx.attacker) ? 120 : 80) } },
  // Swampert-EX – Mud Flood: the top 4 cards shown, 40 more for each Water Energy card among them; the deck shuffled.
  'xyp-XY55': {
    'Mud Flood': {
      run(ctx) {
        const top = ctx.me.deck.slice(0, 4);
        if (top.length) ctx.log(`Revealed ${top.map((c) => lookupCard(ctx.state.cards, c.defId).name).join(', ')}.`);
        const water = top.filter((c) => lookupCard(ctx.state.cards, c.defId).kind === 'energy' && energyCardOf(ctx.state.cards, c, 'water')).length;
        [ctx.me.deck, ctx.state.rngState] = shuffle(ctx.me.deck, ctx.state.rngState);
        ctx.hit(40 + 40 * water);
      },
    },
  },
  // Blissey – Nurse's Egg: 100 healed from each Benched Pokémon; then 2 Energy discarded from it.
  'xyp-XY56': {
    "Nurse's Egg": {
      run(ctx) {
        for (const p of ctx.me.bench) {
          if (!p?.damage) continue;
          const healed = Math.min(100, p.damage);
          p.damage -= healed;
          ctx.log(`${pokemonName(ctx.state, p)} healed ${healed} damage.`);
        }
        discardOwnEnergy(ctx, 2, "Nurse's Egg", undefined, true);
      },
    },
  },
  // Malamar – Conform: with as many cards in the hand as the opponent, the Defending Pokémon is Confused.
  'xyp-XY58': {
    Conform: {
      run(ctx) {
        ctx.hit(40);
        if (ctx.me.hand.length === ctx.opp.hand.length) ctx.inflict('confused');
      },
    },
  },
  // M Absol-EX – Disaster Wing: the top card of the opponent's deck discarded; a Trainer card, 80 more.
  'xyp-XY63': {
    'Disaster Wing': {
      run(ctx) {
        const [top] = ctx.opp.deck.splice(0, 1);
        if (top) {
          toDiscard(ctx.opp, top);
          ctx.log(`Discarded ${lookupCard(ctx.state.cards, top.defId).name} from the top of the opponent's deck.`, ctx.opp.id);
        }
        ctx.hit(top && isTrainerCard(lookupCard(ctx.state.cards, top.defId)) ? 160 : 80);
      },
    },
  },
  // Rayquaza-EX – Mega Ascension: M Rayquaza-EX from the deck.
  'xyp-XY66': { 'Mega Ascension': megaAscension('M Rayquaza-EX') },
  // Jirachi – Stardust: a Special Energy card off the Defending Pokémon; if it goes, every effect of attacks prevented on Jirachi next turn.
  'xyp-XY67': {
    Stardust: {
      choices: (s): ChoiceSpec[] => {
        const options = specialOnDefender(s);
        return options.length ? [{ kind: 'defenderEnergy', options, prompt: 'Stardust: choose a Special Energy card to discard from the Defending Pokémon' }] : [];
      },
      run(ctx) {
        ctx.hit(10);
        const uid = ctx.choices.defenderEnergyUid;
        const defender = ctx.opp.active;
        if (!uid || !defender || !specialOnDefender({ cards: ctx.state.cards, defender }).some((e) => e.uid === uid)) return;
        ctx.discardDefenderEnergy(uid);
        if (defender.energy.some((e) => e.uid === uid)) return;
        ctx.protect('preventAll');
        ctx.log(`Every effect of attacks, damage too, is prevented on ${ctx.attackerDef.name} next turn.`);
      },
    },
  },
  // Latias – Eon Connection: a card drawn, 1 more with Latios on the Bench.
  'xyp-XY78': { 'Eon Connection': { run: (ctx) => ctx.draw(ctx.me.bench.some((p) => p && namesMatch(inPlayDef(ctx.state.cards, p).name, 'Latios')) ? 2 : 1) } },
  // Arceus – Gather Light: any Energy cards on the Benched Pokémon moved to it.
  'xyp-XY83': {
    'Gather Light': {
      choices: (s): ChoiceSpec[] => {
        const options = s.ownBench.flatMap((p) => p?.energy.filter((e) => !e.provides) ?? []);
        return options.length ? [{ kind: 'ownEnergyUpTo', options, prompt: 'Gather Light: choose any Energy cards on your Bench to move to Arceus' }] : [];
      },
      run(ctx) {
        for (const uid of ctx.choices.energyUids ?? []) {
          const from = ctx.me.bench.find((p) => p?.energy.some((e) => e.uid === uid));
          if (!from || !energyCanMove(ctx, from)) continue;
          const card = from.energy.find((e) => e.uid === uid)!;
          from.energy = from.energy.filter((e) => e !== card);
          ctx.attacker.energy.push(card);
          ctx.log(`Moved ${lookupCard(ctx.state.cards, card.defId).name} from ${pokemonName(ctx.state, from)} to ${ctx.attackerDef.name}.`);
        }
      },
    },
  },
  // Hoopa-EX – Hyperspace Ring: up to 2 Item cards from the deck, shown.
  'xyp-XY85': {
    'Hyperspace Ring': { run: (ctx) => void (ctx.me.deck.length ? ctx.pend({ kind: 'pickFromDeck', source: 'Hyperspace Ring', filter: 'item', count: 2, reveal: true, optional: true }) : ctx.log('Hyperspace Ring: your deck is empty.')) },
  },
  // M Swampert-EX – Strongarm Impact: 30 more if the player chooses, the top 3 cards of each deck then discarded.
  'xyp-XY87': {
    'Strongarm Impact': {
      choices: mayAsk('Strongarm Impact: do 30 more damage and discard the top 3 cards of each player\'s deck?'),
      run(ctx) {
        ctx.hit(ctx.choices.boost ? 160 : 130);
        if (ctx.choices.boost) millBoth(ctx, 3);
      },
    },
  },
  // Hoopa – Summoning Draw: 3 cards drawn with Pikachu on the Bench.
  'xyp-XY90': {
    'Summoning Draw': { run: (ctx) => (ctx.me.bench.some((p) => p && namesMatch(inPlayDef(ctx.state.cards, p).name, 'Pikachu')) ? ctx.draw(3) : ctx.log('Summoning Draw: no Pikachu on your Bench.')) },
  },
  // Sableye – Energy Hunt: 3 coins, a basic Energy card from the discard pile onto a Benched Pokémon-EX for each heads.
  'xyp-XY92': {
    'Energy Hunt': {
      run(ctx) {
        const heads = ctx.flips(3);
        if (!heads) return ctx.log('Energy Hunt did nothing.');
        const ex = ctx.me.bench.some((p) => p && inPlayDef(ctx.state.cards, p).pokemonEX);
        if (!ex) return ctx.log('Energy Hunt: you have no Benched Pokémon-EX.');
        if (!ctx.me.discard.some((c) => isBasicEnergy(lookupCard(ctx.state.cards, c.defId)))) return ctx.log('Energy Hunt: no basic Energy cards in your discard pile.');
        ctx.pend({ kind: 'attachFromDiscard', source: 'Energy Hunt', count: heads, benchOnly: true, onlyPokemonEX: true });
      },
    },
  },
  // Pikachu – Let's Eat Together: 30 healed from both Active Pokémon.
  'xyp-XY95': {
    "Let's Eat Together": {
      run(ctx) {
        ctx.heal(30);
        const other = ctx.opp.active;
        if (!other?.damage) return;
        const healed = Math.min(30, other.damage);
        other.damage -= healed;
        ctx.log(`${pokemonName(ctx.state, other)} healed ${healed} damage.`, ctx.opp.id);
      },
    },
  },
  // Celebi – Call of Time: heads, a card from the deck evolves one of the player's Pokémon.
  'xyp-XY111': { 'Call of Time': callOfTime('Call of Time'), 'Leech Seed': template('heal', 10, 'Leech Seed', 1) },
  // Hoopa – Steam Siege's (xy11-51): TCGdex calls Portal Strike "Pitfall" (the seed's TCGDEX_FIXES renames it).
  'xyp-XY147': { 'Hyperspace Punch': template('snipeMany', 0, 'Hyperspace Punch', 2, 20), 'Portal Strike': template('notNextTurnSelf', 130, 'Portal Strike', 'portal strike') },
  // Jirachi – Precognitive Dream.
  'xyp-XY112': { 'Precognitive Dream': precognitiveDream },
  // Darkrai – Abyssal Sleep: Asleep, 2 coins between turns (as Hibernation Spore).
  'xyp-XY114': {
    'Abyssal Sleep': {
      run(ctx) {
        ctx.hit(80);
        ctx.inflict('asleep');
        if (ctx.defender.condition === 'asleep') ctx.affectDefender((e) => (e.hibernation = true));
      },
    },
  },
  // Arceus – Type Switch.
  'xyp-XY116': { 'Type Switch': typeSwitch },
  // Victini – Energy Assist: heads, a basic Energy card from the discard pile onto a Benched Pokémon.
  'xyp-XY117': { 'Energy Assist': victoryAssist },
  // Charizard-EX – Stoke: as Flashfire's (the first print's promo).
  'xyp-XY121': { Stoke: same(() => XY2['xyp-XY29']?.Stoke) },
  // Pikachu-EX – Overspark: every Lightning Energy card on it discarded, 50 for each.
  'xyp-XY124': { Overspark: overspark },
  // White Kyurem – Burning Icicles: Fates Collide's.
  'xyp-XY128': { 'Burning Icicles': same(() => XY10['xy10-21']?.['Burning Icicles']) },
  // Tyranitar – Dark Mountain: Fates Collide's.
  'xyp-XY130': { 'Dark Mountain': same(() => XY10['xy10-56']?.['Dark Mountain']) },
  // Ash-Greninja-EX – Dancing Shuriken: 3 coins, 20 for each heads to one of the opponent's Pokémon.
  'xyp-XY133': {
    'Dancing Shuriken': {
      choices: (s) => opponentTargets(s, "Dancing Shuriken: choose one of your opponent's Pokémon"),
      run(ctx) {
        const heads = ctx.flips(3);
        if (!heads) return ctx.log('Dancing Shuriken did nothing.');
        damageChosen(ctx, ctx.choices.oppTarget ?? 'active', 20 * heads);
      },
    },
  },
  // Empoleon BREAK – Emperor's Command: 30 for each of the opponent's Pokémon in play.
  'xyp-XY134': { "Emperor's Command": { run: (ctx) => void ctx.hit(30 * inPlay(ctx.opp).length) } },
  // Noctowl BREAK – Night Scan: the opponent's hand shown, 30 more for each Trainer card there.
  'xyp-XY136': {
    'Night Scan': {
      run(ctx) {
        revealHand(ctx);
        ctx.hit(60 + 30 * (ctx.handGuarded() ? [] : ctx.opp.hand).filter((c) => isTrainerCard(lookupCard(ctx.state.cards, c.defId))).length);
      },
    },
  },
  // Vivillon – Powder: 30 more for each Fire Energy attached to the opponent's Active Pokémon.
  'xyp-XY137': { Powder: { run: (ctx) => void ctx.hit(30 + 30 * energyPool(ctx.defender, ctx.state.cards).filter((e) => counts(e, 'fire')).length) } },
  // Rayquaza – Dragon Blast: 1 Fire and 1 Lightning Energy discarded from it.
  'xyp-XY141': {
    'Dragon Blast': {
      run(ctx) {
        ctx.hit(120);
        discardOwnEnergy(ctx, 1, 'Dragon Blast', ['fire'], true);
        discardOwnEnergy(ctx, 1, 'Dragon Blast', ['lightning'], true);
      },
    },
  },
  // Ho-Oh – Stoke: heads, up to 2 Fire Energy cards from the deck onto it.
  'xyp-XY153': {
    Stoke: {
      run(ctx) {
        if (!ctx.flip()) return ctx.log('Stoke did nothing.');
        if (ctx.me.deck.length) ctx.pend({ kind: 'pickFromDeck', source: 'Stoke', filter: 'typedEnergy', type: 'fire', count: 2, optional: true, attachToActive: true });
      },
    },
  },
  // Wobbuffet BREAK – Right Back at You: every Energy on it discarded; damaged next turn, as many counters on the Attacking Pokémon (Counter Head).
  'xyp-XY155': {
    'Right Back at You': {
      run(ctx) {
        discardOwn(ctx, ctx.attacker.energy.filter((e) => !e.provides));
        ctx.protect('mirrorShell');
        ctx.log(`If ${ctx.attackerDef.name} is damaged by an attack next turn, the Attacking Pokémon gets as many damage counters.`);
      },
    },
  },
  // Beedrill-EX – Double Scrapper: up to 2 Pokémon Tool cards off the opponent's Pokémon (picked before the attack, as Tool Scrapper).
  'xyp-XY157': {
    'Double Scrapper': {
      choices: (s): ChoiceSpec[] => {
        const options = [s.defender, ...s.opponentBench].flatMap((p) => (p ? (p.attached ?? []).filter((a) => a.tool).map((a) => a.card) : []));
        return options.length ? [{ kind: 'ownDiscard', min: 0, max: 2, options, prompt: "Double Scrapper: choose up to 2 Pokémon Tool cards on your opponent's Pokémon to discard" }] : [];
      },
      run(ctx) {
        const picked = ctx.choices.discardUids ?? [];
        if (!picked.length) return ctx.log('Double Scrapper discarded nothing.');
        for (const p of inPlay(ctx.opp)) {
          if (!ctx.canAffect(ctx.opp, p)) continue;
          for (const found of (p.attached ?? []).filter((a) => a.tool && picked.includes(a.card.uid))) {
            discardTool(ctx.state, ctx.opp, p, found.card.uid);
            ctx.log(`Discarded ${lookupCard(ctx.state.cards, found.card.defId).name} from ${pokemonName(ctx.state, p)}.`, ctx.opp.id);
          }
        }
      },
    },
  },
  // M Beedrill-EX – Hazard Stinger: every Energy on it discarded; Paralyzed and Poisoned, 4 counters between turns.
  'xyp-XY158': {
    'Hazard Stinger': {
      run(ctx) {
        discardOwn(ctx, ctx.attacker.energy.filter((e) => !e.provides));
        ctx.hit(40);
        ctx.inflict('paralyzed');
        const before = ctx.defender.poison ?? 0;
        ctx.inflict('poisoned');
        if (ctx.defender.poison && ctx.defender.poison !== before) ctx.defender.poison = Math.max(ctx.defender.poison, 40);
      },
    },
  },
  // Black Kyurem – Frosty Thunder: with Lightning Energy attached, 20 to each of the opponent's Benched Pokémon.
  'xyp-XY160': {
    'Frosty Thunder': {
      run(ctx) {
        ctx.hit(120);
        if (energyPool(ctx.attacker, ctx.state.cards).some((e) => counts(e, 'lightning'))) ctx.benchDamage(ctx.opp, 20);
      },
    },
  },
  // Magearna – Prismatic Wave: 20 for each type among the opponent's Benched Pokémon.
  'xyp-XY165': { 'Prismatic Wave': { run: (ctx) => void ctx.hit(20 * new Set(ctx.opp.bench.flatMap((p) => (p ? typesOf(inPlayDef(ctx.state.cards, p)) : []))).size) } },
  // M Garchomp-EX – Crimson Edge: 10 to itself for each damage counter on it.
  'xyp-XY168': {
    'Crimson Edge': {
      run(ctx) {
        const counters = ctx.attacker.damage / 10;
        ctx.hit(180);
        if (counters) ctx.selfDamage(10 * counters);
      },
    },
  },
  // Salamence-EX – Beastly Fang: 50 more for each of the opponent's Pokémon-EX.
  'xyp-XY170': { 'Beastly Fang': { run: (ctx) => void ctx.hit(10 + 50 * inPlay(ctx.opp).filter((p) => inPlayDef(ctx.state.cards, p).pokemonEX).length) } },
  // M Salamence-EX – Savage Wing: any basic Fire Energy cards on it discarded, 40 more for each.
  'xyp-XY171': {
    'Savage Wing': {
      choices: (s): ChoiceSpec[] => {
        const options = s.attacker.energy.filter((e) => !e.provides && isBasicEnergy(lookupCard(s.cards, e.defId)) && energyCardOf(s.cards, e, 'fire'));
        return options.length ? [{ kind: 'ownEnergyUpTo', options, prompt: 'Savage Wing: choose any basic Fire Energy cards to discard (40 more damage each)' }] : [];
      },
      run(ctx) {
        const gone = ctx.attacker.energy.filter((e) => !e.provides && ctx.choices.energyUids?.includes(e.uid) && isBasicEnergy(lookupCard(ctx.state.cards, e.defId)) && energyCardOf(ctx.state.cards, e, 'fire'));
        discardOwn(ctx, gone);
        ctx.hit(100 + 40 * gone.length);
      },
    },
  },
  // Crobat BREAK – Silent Bite: the Defending Pokémon may be left Paralyzed, Crobat then shuffled into the deck.
  'xyp-XY181': {
    'Silent Bite': {
      choices: mayAsk("Silent Bite: leave your opponent's Active Pokémon Paralyzed (and shuffle Crobat BREAK and its cards into your deck)?"),
      run(ctx) {
        ctx.hit(60);
        if (!ctx.choices.boost) return;
        ctx.inflict('paralyzed');
        ctx.after(() => shuffleSelf(ctx));
      },
    },
  },
  // Mandibuzz BREAK – Wings of Disaster: 20 to each of the opponent's Pokémon, no Weakness or Resistance; then every Pokémon Tool off them.
  'xyp-XY182': {
    'Wings of Disaster': {
      run(ctx) {
        ctx.hit(20, { weakness: false, resistance: false });
        ctx.benchDamage(ctx.opp, 20);
        for (const p of inPlay(ctx.opp)) {
          if (!heldTool(ctx.state.cards, p) || !ctx.canAffect(ctx.opp, p)) continue;
          while (heldTool(ctx.state.cards, p)) {
            ctx.log(`Discarded ${heldTool(ctx.state.cards, p)!.name} from ${pokemonName(ctx.state, p)}.`, ctx.opp.id);
            discardTool(ctx.state, ctx.opp, p);
          }
        }
      },
    },
  },
  // Celebi – Time Call.
  'xyp-XY187': { 'Time Call': callOfTime('Time Call') },
  // Jirachi – Precognitive Dream.
  'xyp-XY195': { 'Precognitive Dream': precognitiveDream },
  // Arceus – Type Switch; Power Blast: an Energy card discarded from it.
  'xyp-XY197': {
    'Type Switch': typeSwitch,
    'Power Blast': {
      run(ctx) {
        ctx.hit(120);
        discardOwnEnergy(ctx, 1, 'Power Blast');
      },
    },
  },
  // M Camerupt-EX – Magma Eruption: the top 3 cards of each deck may be discarded, 40 more for each Energy card among them.
  'xyp-XY198': {
    'Magma Eruption': {
      choices: mayAsk("Magma Eruption: discard the top 3 cards of each player's deck (40 more damage for each Energy card)?"),
      run(ctx) {
        const gone = ctx.choices.boost ? millBoth(ctx, 3) : [];
        ctx.hit(120 + 40 * gone.filter((c) => lookupCard(ctx.state.cards, c.defId).kind === 'energy').length);
      },
    },
  },
  // M Sharpedo-EX – Torpedo Dive: 10 to each of the opponent's Benched Pokémon for each Colorless in its Retreat Cost.
  'xyp-XY200': {
    'Torpedo Dive': {
      run(ctx) {
        ctx.hit(120);
        ctx.opp.bench.forEach((p, slot) => {
          const cost = p ? retreatCost(p, ctx.state.cards, [ctx.opp, ctx.me], activeStadium(ctx.state)?.card) : 0;
          if (p && cost > 0) ctx.damageBenched(ctx.opp, slot, 10 * cost);
        });
      },
    },
  },
};
