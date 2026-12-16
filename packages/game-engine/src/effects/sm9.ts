// Team Up (sm9) attack effects, by card id and attack name: the ones the shared wordings (ex-templates.ts, read through
// smWording) and the word-for-word reprints (bw-reprints.ts) don't play. Cards that reprint an SM Black Star Promo word for
// word are keyed on the promo, their first print (Charizard SM158, Zapdos SM159, Nidoqueen SM160, Jirachi SM161, Magikarp &
// Wailord-GX SM166), as the earlier sets' were; the full arts and secret rares play as sm9's own cards (bw-reprints.ts).
// TAG TEAM Pokémon-GX: every GX attack's "If this Pokémon has at least N extra [type] Energy attached to it (in addition to this
// attack's cost)" goes through hasExtraEnergy (engine.ts), with the attack's printed cost, and 1 Colorless more under Wondrous
// Labyrinth ◇ (the cost it has then); Aero Unit-GX's is checked once its Energy cards are attached, as the turn ends (engine.ts'
// endTurn, `aeroUnit`), since its text attaches them first.
// From older cards: Copycat plays as Guardians Rising Mimikyu's, Breakdown and Life Trick-GX as Celestial Storm Mr. Mime-GX's,
// Cheer Up as Tailwind (Unfezant), Spin Storm as Hurricane (returnDefender).
// From the text and the official rulings, agreed with the user (2026-12-15): Destiny Stinger Knocks Out both Active Pokémon, the
// opponent's unless the attack can't affect it; Pollen Hazard gives Burned, Confused, then Poisoned (as Guardians Rising
// Victreebel's); Continuous Blaze Ball and Top Burner discard every Energy card providing Fire Energy (Rainbow Energy too, as Sun &
// Moon's Discharge), and count cards; Swim's choice is offered only while one of the opponent's Pokémon has Water Energy attached;
// Enter the Dragon's card is picked before the coin, any card in the discard pile that evolves from it (evolvesOnto), with no
// other limits of evolving; Distilled Blast counts Water Energy cards (basic or Special) among the 7, shuffles those back and
// discards the rest; Cold Cyclone moves 2 Water Energy cards (all there are with fewer) to a Benched Pokémon picked first;
// Electromagnetic Bomb moves any of the Lightning Energy cards (basic or Rainbow) on the Benched Pokémon, picked before the attack;
// Thunderous Assault is "came in from the Bench this turn" as Surprise Strike (`becameActiveTurn`); Raid is "evolved from Blitzle
// this turn" as Aura Strike; Poltergeist counts Trainer cards in the opponent's hand; Family Rescue shuffles 5 Psychic Pokémon
// cards (all there are with fewer), the player's pick when there are more; Power Lariat counts Evolved Pokémon (isEvolved);
// Paranormal prevents the damage of any Ultra Beast's attack, through the opponent's next turn (ending, as any effect on it, when
// it leaves the Active Spot); Special Combo reads the attack the player's Pokémon used last (PlayerState.attackedWith): Hit and
// Run of a Hitmonchan card, on their last turn; Payback needs exactly 1 Prize card left; Bite Off and Dump Truck Press read the
// Defending Pokémon as the attack begins (Dump Truck Press's Evolution Pokémon is isEvolved); Spirit Compressor finds up to 4
// Pokémon cards; Night Punishment counts Pokémon cards; Trash Crash's damage needs an Item card in the hand, discarded (the
// player's pick when they differ); Tighten Up's 2 cards are the opponent's pick; Devilish Hands-GX (the user's ruling, 2026-12-15):
// all 6 picks are made first, how many go to the Active Pokémon (when it's a Pokémon-GX or -EX), then the Benched ones (the same
// one any number of times), then each Pokémon picked takes one hit of 30 times the number of times it was picked; Calm Strike reads the
// player's GX marker; Thorn Pod Throw counts the Metal Energy provided by it, its Benched Pokémon picked first; Tool Drop counts
// every Pokémon Tool card attached to any Pokémon in play, both players'; Paradise Draw is Ditch and Draw up to 6; Egg Splat's
// Exeggcute cards are counted before the attack (how many), picked when they differ; Twister does its 30 before its discards, both
// tails doing nothing (as Forbidden Light Dragalge's); Make 'Em Pay shows the hand and the player discards cards from it, one at a
// time, until the opponent has 4; Tool Buster discards before the damage, unless the attack can't affect the Defending Pokémon;
// Fast Evolution finds Evolution cards (any Pokémon card that isn't Basic); Raging Herd counts the damage counters on every Tauros
// and Tauros-GX the player has in play, itself included; Fossil Fangs looks at the Bench as the attack begins; Head Hunt takes any
// Pokémon cards among the 6, shown, and discards the rest; Iron Rule-GX stops the opponent's Pokémon attacking during their next
// turn (PlayerState.noAttacksUntil, refreshHideout); Horror House-GX stops the opponent playing any card from their hand during their
// next turn (Heavy Rock-GX's `noHandCardsUntil`), then each player, the attacking player first, draws up to 7.
// The CPUs' GX rules (AttackEffect's `cpuGX`; agreed with the user, 2026-12-15): Horror House-GX while the opponent has 3 or more cards
// in their hand, Life Trick-GX with 100 damage or more on it (as Celestial Storm's), Iron Rule-GX while the opponent has 2 or fewer
// Prize cards left, Aero Unit-GX with 5 or more basic Energy cards in the discard pile, Devilish Hands-GX when its 180 damage would
// Knock Out one of the opponent's Pokémon-GX or -EX, Towering Splash-GX when its bonus applies and the opponent has 2 or more
// Benched Pokémon. Evergreen-GX, Tag Bolt-GX, Megaton Friends-GX and Splintered Shards-GX do damage: the usual GX rule (gxWorthIt).
import type { AttackContext, AttackEffect, AttackSituation, ChoiceSpec } from '../attacks.js';
import { hasType, isPokemonCard, isPokemonGX, lookupCard, namesMatch, type CardLibrary, type EnergyType, type PokemonCardDef } from '../cards.js';
import { counts, discardTool, energyPool, evolvesOnto, hasExtraEnergy, isEnergyCardOf, type CardInstance, type InPlayPokemon } from '../engine.js';
import { shuffle } from '../rng.js';
import { activeStadium, baseUid, inPlayDef, isEvolved, pokemonName, toDiscard } from '../status.js';
import { evolveWith, isItemCard } from '../trainers.js';
import { benchedSlots, damageOpponent, energyCardOf, inPlay, opponentBenchChoice, same } from './common.js';
import { BW2 } from './bw2.js';
import { removeDefenderEnergy } from './dp1.js';
import { SM2 } from './sm2.js';
import { SM7 } from './sm7.js';

/** A Pokémon-GX or Pokémon-EX. */
const gxOrEX = (cards: CardLibrary, p: InPlayPokemon) => isPokemonGX(inPlayDef(cards, p)) || !!inPlayDef(cards, p).pokemonEX;

/** Damage counters on a Pokémon. */
const counters = (p: InPlayPokemon) => Math.floor(p.damage / 10);

/** Every Energy card on the Pokémon providing Energy of `type` (Rainbow Energy too: Sun & Moon's Discharge). */
const providing = (cards: CardLibrary, p: InPlayPokemon, type: EnergyType) => p.energy.filter((e) => !e.provides && energyPool({ ...p, energy: [e] }, cards).some((t) => counts(t, type)));

/** The Energy cards on the attacker providing `type`, discarded; how many there were (Continuous Blaze Ball, Top Burner). */
function discardProviding(ctx: AttackContext, type: EnergyType): number {
  const gone = providing(ctx.state.cards, ctx.attacker, type);
  ctx.attacker.energy = ctx.attacker.energy.filter((e) => !gone.includes(e));
  toDiscard(ctx.me, ...gone);
  if (gone.length) ctx.log(`Discarded ${gone.length} Energy card${gone.length === 1 ? '' : 's'} from ${ctx.attackerDef.name}.`);
  return gone.length;
}

/** Wondrous Labyrinth ◇ (the Stadium in play): a non-Fairy Pokémon's attacks cost 1 Colorless more (attacks.ts' attackError). */
const labyrinth = (cards: CardLibrary, stadium: { defId: string } | null | undefined, attacker: PokemonCardDef) => !!stadium && lookupCard(cards, stadium.defId).name === 'Wondrous Labyrinth ◇' && !hasType(attacker, 'fairy');

/**
 * A TAG TEAM GX attack's bonus: whether the Pokémon has `extra` Energy besides the attack's cost (hasExtraEnergy), the cost as
 * it is: the printed one, with Wondrous Labyrinth ◇'s Colorless.
 */
export function tagBonus(cards: CardLibrary, p: InPlayPokemon, attack: string, extra: EnergyType[], stadium?: { defId: string } | null) {
  return hasExtraEnergy(p, tagCost(cards, p, attack, stadium), extra, cards);
}

/** A GX attack's cost as it is: the printed one, with Wondrous Labyrinth ◇'s Colorless. */
function tagCost(cards: CardLibrary, p: InPlayPokemon, attack: string, stadium?: { defId: string } | null): EnergyType[] {
  const d = inPlayDef(cards, p);
  return [...(d.attacks.find((a) => a.name === attack)?.cost ?? []), ...(labyrinth(cards, stadium, d) ? (['colorless'] as const) : [])];
}
const ctxBonus = (ctx: AttackContext, attack: string, extra: EnergyType[]) => tagBonus(ctx.state.cards, ctx.attacker, attack, extra, activeStadium(ctx.state)?.card);
const sBonus = (s: AttackSituation, attack: string, extra: EnergyType[]) => tagBonus(s.cards, s.attacker, attack, extra, s.stadium);

/** "N extra [type] Energy": N symbols of the type. */
const extra = (n: number, type: EnergyType): EnergyType[] => Array<EnergyType>(n).fill(type);

/** The opponent's Pokémon-GX and Pokémon-EX targets (Devilish Hands-GX). */
const gxOrEXBench = (s: AttackSituation) => benchedSlots(s.opponentBench).filter((i) => gxOrEX(s.cards, s.opponentBench[i]!));

/** The Pokémon cards in a pile that are Psychic Pokémon (Family Rescue). */
const psychicPokemon = (cards: CardLibrary, pile: readonly CardInstance[]) =>
  pile.filter((c) => {
    const d = lookupCard(cards, c.defId);
    return isPokemonCard(d) && hasType(d, 'psychic');
  });

/** The Item cards in the hand (Trash Crash). */
const itemsIn = (cards: CardLibrary, hand: readonly CardInstance[]) => hand.filter((c) => isItemCard(cards, c));

/** The cards in the hand named Exeggcute (Egg Splat). */
const exeggcuteIn = (cards: CardLibrary, hand: readonly CardInstance[]) => hand.filter((c) => namesMatch(lookupCard(cards, c.defId).name, 'Exeggcute'));

/** The player's Lightning Energy cards on their Benched Pokémon (Electromagnetic Bomb). */
const benchLightning = (cards: CardLibrary, bench: readonly (InPlayPokemon | null)[]) => bench.flatMap((p) => (p ? p.energy.filter((e) => !e.provides && isEnergyCardOf(e, cards, 'lightning')) : []));

/** The CPUs' rule for a GX attack that refills the hand or locks it: the opponent has 3 or more cards in their hand. */
const fullHand = (s: AttackSituation) => (s.opponentHandCount ?? 0) >= 3;

export const SM9: Record<string, Record<string, AttackEffect>> = {
  // Celebi & Venusaur-GX – Pollen Hazard: Burned, Confused and Poisoned. Evergreen-GX: all its damage healed; with 1 extra Grass
  // Energy, the discard pile shuffled into the deck.
  'sm9-1': {
    'Pollen Hazard': {
      run(ctx) {
        ctx.hit(50);
        for (const a of ['burned', 'confused', 'poisoned'] as const) ctx.inflict(a);
      },
    },
    'Evergreen-GX': {
      run(ctx) {
        ctx.hit(180);
        ctx.heal('all');
        if (!ctxBonus(ctx, 'Evergreen-GX', ['grass'])) return;
        const pile = ctx.me.discard.splice(0);
        [ctx.me.deck, ctx.state.rngState] = shuffle([...ctx.me.deck, ...pile], ctx.state.rngState);
        ctx.log(`Evergreen-GX: shuffled ${pile.length} card${pile.length === 1 ? '' : 's'} from the discard pile into the deck.`);
      },
    },
  },
  // Beedrill – Destiny Stinger: only with damage counters on it; both Active Pokémon Knocked Out.
  'sm9-5': {
    'Destiny Stinger': {
      blocked: (s) => (s.attacker.damage > 0 ? null : 'Beedrill has no damage counters on it'),
      run(ctx) {
        ctx.affectDefender(() => {
          ctx.defender.damage = Math.max(ctx.defender.damage, inPlayDef(ctx.state.cards, ctx.defender).hp);
          ctx.log(`Destiny Stinger: ${ctx.defenderDef.name} is Knocked Out.`, ctx.opp.id);
        });
        ctx.attacker.damage = Math.max(ctx.attacker.damage, inPlayDef(ctx.state.cards, ctx.attacker).hp);
        ctx.log(`Destiny Stinger: ${ctx.attackerDef.name} is Knocked Out.`);
      },
    },
  },
  // Pinsir – Guillotine Hug: 2 heads, the opponent's Active Pokémon is Knocked Out.
  'sm9-9': {
    'Guillotine Hug': {
      run(ctx) {
        if (ctx.flips(2) < 2) return ctx.log('Guillotine Hug did nothing.');
        ctx.affectDefender(() => {
          ctx.defender.damage = Math.max(ctx.defender.damage, inPlayDef(ctx.state.cards, ctx.defender).hp);
          ctx.log(`Guillotine Hug: ${ctx.defenderDef.name} is Knocked Out.`, ctx.opp.id);
        });
      },
    },
  },
  // Shaymin ◇ – Flower Storm: 30 for each basic Energy card on the player's Pokémon.
  'sm9-10': {
    'Flower Storm': {
      run: (ctx) => void ctx.hit(30 * inPlay(ctx.me).reduce((n, p) => n + p.energy.filter((e) => !e.provides && lookupCard(ctx.state.cards, e.defId).kind === 'energy' && (lookupCard(ctx.state.cards, e.defId) as { basic?: boolean }).basic !== false).length, 0)),
    },
  },
  // Charmander – Reprisal: 20 for each damage counter on it.
  'sm9-11': { Reprisal: { run: (ctx) => void ctx.hit(20 * counters(ctx.attacker)) } },
  // Charizard – Continuous Blaze Ball: every Fire Energy card on it discarded, 50 more for each.
  'smp-SM158': { 'Continuous Blaze Ball': { run: (ctx) => void ctx.hit(30 + 50 * discardProviding(ctx, 'fire')) } },
  // Moltres – Top Burner: every Fire Energy card on it discarded, then the top card of the opponent's deck for each.
  'sm9-19': {
    'Top Burner': {
      run(ctx) {
        const n = discardProviding(ctx, 'fire');
        const top = ctx.opp.deck.splice(0, n);
        toDiscard(ctx.opp, ...top);
        if (top.length) ctx.log(`Top Burner: discarded ${top.map((c) => lookupCard(ctx.state.cards, c.defId).name).join(', ')} from the top of the deck.`, ctx.opp.id);
      },
    },
  },
  // Psyduck – Headache: heads, no Trainer cards from the opponent's hand during their next turn.
  'sm9-26': {
    Headache: {
      run(ctx) {
        ctx.hit(10);
        if (!ctx.flip()) return;
        ctx.opp.noTrainersUntil = ctx.turn + 1;
        ctx.log("Your opponent can't play Trainer cards from their hand during their next turn.", ctx.opp.id);
      },
    },
  },
  // Golduck – Swim: with Water Energy on any of the opponent's Pokémon, its 90 may go to one of their Benched Pokémon instead.
  'sm9-27': {
    Swim: {
      choices(s): ChoiceSpec[] {
        const water = [s.defender, ...s.opponentBench].some((p) => !!p && energyPool(p, s.cards).some((e) => counts(e, 'water')));
        const options = benchedSlots(s.opponentBench);
        return water && options.length ? [{ kind: 'opponentBench', options: [-1, ...options], optional: true, prompt: "Swim: you may do 90 damage to one of your opponent's Benched Pokémon instead of their Active Pokémon" }] : [];
      },
      run(ctx) {
        const slot = ctx.choices.benchSlot;
        const water = inPlay(ctx.opp).some((p) => energyPool(p, ctx.state.cards).some((e) => counts(e, 'water')));
        if (water && slot !== undefined && slot >= 0 && ctx.opp.bench[slot]) ctx.damageBenched(ctx.opp, slot, 90);
        else ctx.hit(90);
      },
    },
  },
  // Magikarp – Enter the Dragon: heads, a card from the discard pile that evolves from it is put onto it.
  'sm9-29': {
    'Enter the Dragon': {
      choices(s): ChoiceSpec[] {
        const options = s.ownDiscard.filter((c) => {
          const d = lookupCard(s.cards, c.defId);
          return isPokemonCard(d) && evolvesOnto(d, inPlayDef(s.cards, s.attacker));
        });
        return options.length > 1 && new Set(options.map((c) => c.defId)).size > 1 ? [{ kind: 'ownDiscard', min: 1, max: 1, options, prompt: 'Enter the Dragon: choose the card to evolve Magikarp into (if heads)' }] : [];
      },
      run(ctx) {
        const fits = ctx.me.discard.filter((c) => {
          const d = lookupCard(ctx.state.cards, c.defId);
          return isPokemonCard(d) && evolvesOnto(d, inPlayDef(ctx.state.cards, ctx.attacker));
        });
        if (!fits.length) return ctx.log('Enter the Dragon: no card in the discard pile evolves from it.');
        if (!ctx.flip()) return ctx.log('Enter the Dragon did nothing.');
        const card = fits.find((c) => ctx.choices.discardUids?.includes(c.uid)) ?? fits[0]!;
        ctx.me.discard = ctx.me.discard.filter((c) => c !== card);
        evolveWith(ctx.state, ctx.me, ctx.attacker, card, 'from the discard pile');
      },
    },
  },
  // Gyarados – Distilled Blast: 30 more for each Water Energy card among the top 7; those shuffled back, the rest discarded.
  'sm9-30': {
    'Distilled Blast': {
      run(ctx) {
        const top = ctx.me.deck.splice(0, 7);
        const water = top.filter((c) => lookupCard(ctx.state.cards, c.defId).kind === 'energy' && energyCardOf(ctx.state.cards, c, 'water'));
        const rest = top.filter((c) => !water.includes(c));
        if (top.length) ctx.log(`Distilled Blast revealed ${top.map((c) => lookupCard(ctx.state.cards, c.defId).name).join(', ')}.`);
        ctx.hit(30 + 30 * water.length);
        toDiscard(ctx.me, ...rest);
        [ctx.me.deck, ctx.state.rngState] = shuffle([...ctx.me.deck, ...water], ctx.state.rngState);
      },
    },
  },
  // Articuno – Cold Cyclone: 2 Water Energy cards from it to one of the player's Benched Pokémon.
  'sm9-32': {
    'Cold Cyclone': {
      choices(s): ChoiceSpec[] {
        const options = benchedSlots(s.ownBench);
        const water = s.attacker.energy.filter((e) => !e.provides && isEnergyCardOf(e, s.cards, 'water'));
        if (!options.length || !water.length) return [];
        const specs: ChoiceSpec[] = [{ kind: 'ownBench', options, prompt: 'Cold Cyclone: move 2 Water Energy to which of your Benched Pokémon?' }];
        return water.length > 2 && new Set(water.map((e) => e.defId)).size > 1 ? [...specs, { kind: 'ownEnergy', count: 2, options: water, prompt: 'Cold Cyclone: choose 2 Water Energy to move' }] : specs;
      },
      run(ctx) {
        ctx.hit(70);
        const slot = ctx.choices.ownBenchSlot;
        const to = slot === undefined ? null : ctx.me.bench[slot];
        const water = ctx.attacker.energy.filter((e) => !e.provides && isEnergyCardOf(e, ctx.state.cards, 'water'));
        if (!to || !water.length) return;
        const picked = water.filter((e) => ctx.choices.energyUids?.includes(e.uid));
        const moving = (picked.length === Math.min(2, water.length) ? picked : water).slice(0, 2);
        ctx.attacker.energy = ctx.attacker.energy.filter((e) => !moving.includes(e));
        to.energy.push(...moving);
        ctx.log(`Cold Cyclone: moved ${moving.length} Water Energy to ${pokemonName(ctx.state, to)}.`);
      },
    },
  },
  // Pikachu & Zekrom-GX – Tag Bolt-GX: with 3 extra Lightning Energy, 170 to one of the opponent's Benched Pokémon too.
  'sm9-33': {
    'Tag Bolt-GX': {
      choices: (s) => (sBonus(s, 'Tag Bolt-GX', extra(3, 'lightning')) ? opponentBenchChoice(s, "Tag Bolt-GX: choose one of your opponent's Benched Pokémon to do 170 damage to") : []),
      run(ctx) {
        ctx.hit(200);
        const slot = ctx.choices.benchSlot;
        if (slot !== undefined && ctx.opp.bench[slot] && ctxBonus(ctx, 'Tag Bolt-GX', extra(3, 'lightning'))) ctx.damageBenched(ctx.opp, slot, 170);
      },
    },
  },
  // Alolan Geodude – Charge: up to 2 Lightning Energy cards from the deck onto it.
  'sm9-35': {
    Charge: { run: (ctx) => void (ctx.me.deck.length && ctx.pend({ kind: 'pickFromDeck', source: 'Charge', filter: 'typedEnergy', type: 'lightning', count: 2, attachToActive: true, optional: true })) },
  },
  // Alolan Golem – Electromagnetic Bomb: any Lightning Energy cards from the Benched Pokémon onto it, 20 for each.
  'sm9-37': {
    'Electromagnetic Bomb': {
      choices(s): ChoiceSpec[] {
        const options = benchLightning(s.cards, s.ownBench);
        return options.length ? [{ kind: 'ownEnergyAny', options, prompt: 'Electromagnetic Bomb: move any Lightning Energy from your Benched Pokémon to Alolan Golem (20 damage each)' }] : [];
      },
      run(ctx) {
        const uids = new Set(ctx.choices.energyUids ?? []);
        let moved = 0;
        for (const p of ctx.me.bench) {
          const going = p ? p.energy.filter((e) => uids.has(e.uid) && !e.provides && isEnergyCardOf(e, ctx.state.cards, 'lightning')) : [];
          if (!p || !going.length) continue;
          p.energy = p.energy.filter((e) => !going.includes(e));
          ctx.attacker.energy.push(...going);
          moved += going.length;
        }
        if (moved) ctx.log(`Electromagnetic Bomb: moved ${moved} Lightning Energy to ${ctx.attackerDef.name}.`);
        ctx.hit(20 * moved);
      },
    },
  },
  // Zapdos – Thunderous Assault: 70 more if it came in from the Bench this turn; no Weakness.
  'smp-SM159': {
    'Thunderous Assault': {
      run: (ctx) => void ctx.hit(ctx.me.turnStartActive !== baseUid(ctx.attacker) || ctx.attacker.becameActiveTurn === ctx.turn ? 80 : 10, { noWeakness: true }),
    },
  },
  // Ampharos-GX – Power Recharge: every Electropower card from the discard pile into the hand.
  'sm9-43': {
    'Power Recharge': {
      run(ctx) {
        ctx.hit(30);
        const power = ctx.me.discard.filter((c) => lookupCard(ctx.state.cards, c.defId).name === 'Electropower');
        if (!power.length) return;
        ctx.me.discard = ctx.me.discard.filter((c) => !power.includes(c));
        ctx.me.hand.push(...power);
        ctx.log(`Power Recharge: put ${power.length} Electropower card${power.length === 1 ? '' : 's'} into the hand.`);
      },
    },
  },
  // Blitzle – Delivery Dash: up to 2 Electropower cards from the deck, shown.
  'sm9-44': {
    'Delivery Dash': { run: (ctx) => void (ctx.me.deck.length && ctx.pend({ kind: 'pickFromDeck', source: 'Delivery Dash', filter: 'trainerNamed', name: 'Electropower', count: 2, reveal: true, optional: true })) },
  },
  // Zebstrika – Raid: 90 more if it evolved from Blitzle this turn.
  'sm9-45': {
    Raid: {
      run(ctx) {
        const under = ctx.attacker.evolvedFrom.at(-1);
        const fresh = ctx.attacker.playedTurn === ctx.turn && !!under && namesMatch(lookupCard(ctx.state.cards, under.defId).name, 'Blitzle');
        ctx.hit(fresh ? 120 : 30);
      },
    },
  },
  // Galvantula – Spider Thread: a card from the discard pile into the hand.
  'sm9-48': {
    'Spider Thread': {
      run(ctx) {
        ctx.hit(40);
        if (ctx.me.discard.length) ctx.pend({ kind: 'discardToHand', source: 'Spider Thread', count: 1, filter: 'any', exact: true });
      },
    },
  },
  // Heliolisk – Volt Switch: switched with one of the player's Benched Lightning Pokémon.
  'sm9-50': {
    'Volt Switch': {
      choices(s): ChoiceSpec[] {
        const options = benchedSlots(s.ownBench).filter((i) => hasType(inPlayDef(s.cards, s.ownBench[i]!), 'lightning'));
        return options.length ? [{ kind: 'ownBench', options, prompt: 'Volt Switch: switch Heliolisk with which of your Benched Lightning Pokémon?' }] : [];
      },
      run(ctx) {
        ctx.hit(90);
        const slot = ctx.choices.ownBenchSlot;
        if (slot !== undefined && ctx.me.bench[slot]) ctx.after(() => ctx.switchOwn(slot));
      },
    },
  },
  // Gengar & Mimikyu-GX – Poltergeist: the opponent's hand shown, 50 for each Trainer card. Horror House-GX: no cards from the
  // opponent's hand during their next turn; with 1 extra Psychic Energy, each player draws up to 7.
  'sm9-53': {
    Poltergeist: {
      run(ctx) {
        if (ctx.handGuarded()) return;
        ctx.log(`Your opponent's hand: ${ctx.opp.hand.map((c) => lookupCard(ctx.state.cards, c.defId).name).join(', ') || 'no cards'}.`);
        ctx.hit(50 * ctx.opp.hand.filter((c) => lookupCard(ctx.state.cards, c.defId).kind === 'trainer').length);
      },
    },
    'Horror House-GX': {
      cpuGX: fullHand,
      run(ctx) {
        ctx.opp.noHandCardsUntil = ctx.turn + 1;
        ctx.log("Your opponent can't play any cards from their hand during their next turn.", ctx.opp.id);
        if (!ctxBonus(ctx, 'Horror House-GX', ['psychic'])) return;
        ctx.draw(Math.max(0, 7 - ctx.me.hand.length));
        const drawn = ctx.opp.deck.splice(0, Math.max(0, 7 - ctx.opp.hand.length));
        ctx.opp.hand.push(...drawn);
        ctx.log(`Drew ${drawn.length} card${drawn.length === 1 ? '' : 's'}.`, ctx.opp.id);
      },
    },
  },
  // Nidorina – Family Rescue: 5 Psychic Pokémon cards from the discard pile shuffled into the deck.
  'sm9-55': {
    'Family Rescue': {
      choices(s): ChoiceSpec[] {
        const options = psychicPokemon(s.cards, s.ownDiscard);
        return options.length > 5 && new Set(options.map((c) => c.defId)).size > 1 ? [{ kind: 'ownDiscard', min: 5, max: 5, options, prompt: 'Family Rescue: choose 5 Psychic Pokémon to shuffle into your deck' }] : [];
      },
      run(ctx) {
        const options = psychicPokemon(ctx.state.cards, ctx.me.discard);
        const picked = options.filter((c) => ctx.choices.discardUids?.includes(c.uid));
        const going = (picked.length === Math.min(5, options.length) ? picked : options).slice(0, 5);
        if (!going.length) return ctx.log('Family Rescue: no Psychic Pokémon in the discard pile.');
        ctx.me.discard = ctx.me.discard.filter((c) => !going.includes(c));
        [ctx.me.deck, ctx.state.rngState] = shuffle([...ctx.me.deck, ...going], ctx.state.rngState);
        ctx.log(`Family Rescue: shuffled ${going.map((c) => lookupCard(ctx.state.cards, c.defId).name).join(', ')} into the deck.`);
      },
    },
  },
  // Nidoqueen – Power Lariat: 50 more for each Evolution Pokémon on the player's Bench.
  'smp-SM160': { 'Power Lariat': { run: (ctx) => void ctx.hit(10 + 50 * ctx.me.bench.filter((p) => p && isEvolved(ctx.state.cards, p)).length) } },
  // Tentacruel – Paranormal: no damage to it from Ultra Beasts' attacks during the opponent's next turn (attacks.ts).
  'sm9-61': {
    Paranormal: {
      run(ctx) {
        ctx.hit(70);
        (ctx.attacker.effects ??= {}).ultraBeastDamageProof = ctx.turn + 1;
        ctx.log(`Damage done to ${ctx.attackerDef.name} by attacks from Ultra Beasts is prevented during your opponent's next turn.`);
      },
    },
  },
  // Starmie – Strange Wave: up to 3 Water and Psychic Energy cards from the deck onto one of the player's Benched Pokémon.
  'sm9-65': {
    'Strange Wave': {
      choices(s): ChoiceSpec[] {
        const options = benchedSlots(s.ownBench);
        return options.length ? [{ kind: 'ownBench', options, prompt: 'Strange Wave: attach Water and Psychic Energy cards from your deck to which of your Benched Pokémon?' }] : [];
      },
      run(ctx) {
        ctx.hit(40);
        const slot = ctx.choices.ownBenchSlot;
        if (slot === undefined || !ctx.me.bench[slot] || !ctx.me.deck.length) return;
        ctx.pend({ kind: 'pickFromDeck', source: 'Strange Wave', filter: 'typedEnergies', types: ['water', 'psychic'], count: 3, attachTo: slot, optional: true });
      },
    },
  },
  // Mr. Mime-GX – Breakdown, Life Trick-GX: as Celestial Storm Mr. Mime-GX's.
  'sm9-67': {
    Breakdown: same(() => SM7['sm7-56']?.Breakdown),
    'Life Trick-GX': same(() => SM7['sm7-56']?.['Life Trick-GX']),
  },
  // Jynx – Mysterious Dance: a damage counter for each of the opponent's Benched Pokémon, on their Pokémon as the player likes.
  'sm9-68': {
    'Mysterious Dance': {
      run(ctx) {
        const n = benchedSlots(ctx.opp.bench).length;
        if (n) ctx.pend({ kind: 'placeCounters', source: 'Mysterious Dance', count: n, active: true });
        else ctx.log('Mysterious Dance: your opponent has no Benched Pokémon.');
      },
    },
  },
  // Hitmonlee – Special Combo: only after the player's Hitmonchan used Hit and Run on their last turn; 90 to one of the
  // opponent's Benched Pokémon.
  'sm9-73': {
    'Special Combo': {
      blocked: (s) => {
        const last = s.ownLastAttack;
        return last && last.turn === s.turn - 2 && last.attack.name === 'Hit and Run' && namesMatch(lookupCard(s.cards, last.source).name, 'Hitmonchan') ? null : 'Your Hitmonchan must have used Hit and Run during your last turn';
      },
      choices: (s) => opponentBenchChoice(s, "Special Combo: choose one of your opponent's Benched Pokémon to do 90 damage to"),
      run(ctx) {
        const slot = ctx.choices.benchSlot;
        if (slot !== undefined && ctx.opp.bench[slot]) ctx.damageBenched(ctx.opp, slot, 90);
        else ctx.log('Special Combo: your opponent has no Benched Pokémon.');
      },
    },
  },
  // Pupitar – Payback: 90 more while the opponent has exactly 1 Prize card left.
  'sm9-80': { Payback: { run: (ctx) => void ctx.hit(ctx.opp.prizes.length === 1 ? 120 : 30) } },
  // Pancham – Arm Thrust: tails, nothing; heads, 40 and an Energy discarded from the opponent's Active Pokémon.
  'sm9-81': {
    'Arm Thrust': {
      run(ctx) {
        if (!ctx.flip()) return ctx.log('Arm Thrust did nothing.');
        ctx.hit(40);
        if (ctx.opp.active) removeDefenderEnergy(ctx, 1, 'Arm Thrust');
      },
    },
  },
  // Lycanroc-GX – Splintered Shards-GX: 30 for each Energy card in the opponent's discard pile.
  'sm9-82': { 'Splintered Shards-GX': { run: (ctx) => void ctx.hit(30 * ctx.opp.discard.filter((c) => lookupCard(ctx.state.cards, c.defId).kind === 'energy').length) } },
  // Tyranitar – Bite Off: 100 more to a Pokémon-GX or Pokémon-EX.
  'sm9-85': { 'Bite Off': { run: (ctx) => void ctx.hit(gxOrEX(ctx.state.cards, ctx.defender) ? 230 : 130) } },
  // Spiritomb – Spirit Compressor: up to 4 Pokémon from the deck discarded.
  'sm9-89': {
    'Spirit Compressor': { run: (ctx) => void (ctx.me.deck.length && ctx.pend({ kind: 'pickFromDeck', source: 'Spirit Compressor', filter: 'pokemon', count: 4, toDiscard: true, optional: true })) },
  },
  // Zoroark – Night Punishment: 20 for each Pokémon card in the discard pile, at most 200.
  'sm9-91': { 'Night Punishment': { run: (ctx) => void ctx.hit(Math.min(200, 20 * ctx.me.discard.filter((c) => isPokemonCard(lookupCard(ctx.state.cards, c.defId))).length)) } },
  // Mandibuzz – Trash Crash: an Item card from the hand discarded; then 60 to one of the opponent's Pokémon, without Weakness or Resistance.
  'sm9-93': {
    'Trash Crash': {
      choices: (s): ChoiceSpec[] => (itemsIn(s.cards, s.ownHand ?? []).length ? [{ kind: 'opponentPokemon', options: ['active', ...benchedSlots(s.opponentBench)], prompt: "Trash Crash: choose one of your opponent's Pokémon to do 60 damage to" }] : []),
      run(ctx) {
        const items = itemsIn(ctx.state.cards, ctx.me.hand);
        if (!items.length) return ctx.log('Trash Crash: you have no Item cards in your hand.');
        if (new Set(items.map((c) => c.defId)).size === 1) {
          ctx.me.hand = ctx.me.hand.filter((c) => c !== items[0]);
          toDiscard(ctx.me, items[0]!);
          ctx.log(`Trash Crash: discarded ${lookupCard(ctx.state.cards, items[0]!.defId).name} from the hand.`);
        } else ctx.pend({ kind: 'discardFromHand', source: 'Trash Crash', count: 1, only: 'item' });
        damageOpponent(ctx, ctx.choices.oppTarget ?? 'active', 60);
      },
    },
  },
  // Pangoro – Tighten Up: the opponent discards 2 cards from their hand. Tantrum: it's now Confused.
  'sm9-94': {
    'Tighten Up': {
      run(ctx) {
        ctx.hit(60);
        if (ctx.opp.hand.length && !ctx.handGuarded()) ctx.opponentChooses({ kind: 'discardFromHand', source: 'Tighten Up', count: Math.min(2, ctx.opp.hand.length) });
      },
    },
    Tantrum: {
      run(ctx) {
        ctx.hit(170);
        ctx.confuseSelf();
      },
    },
  },
  // Hoopa-GX – Devilish Hands-GX: the opponent's Pokémon-GX and -EX chosen 6 times, 30 to each for each time, without Weakness or Resistance.
  'sm9-96': {
    'Devilish Hands-GX': {
      cpuGX: (s) => [s.defender, ...s.opponentBench].some((p) => !!p && gxOrEX(s.cards, p) && inPlayDef(s.cards, p).hp - p.damage <= 180),
      choices(s, c): ChoiceSpec[] {
        const bench = gxOrEXBench(s);
        const active = gxOrEX(s.cards, s.defender);
        if (!bench.length) return [];
        const specs: ChoiceSpec[] = active ? [{ kind: 'amount', options: [6, 5, 4, 3, 2, 1, 0], prompt: "Devilish Hands-GX: how many of the 6 times do you choose your opponent's Active Pokémon?" }] : [];
        if (active && c.amount === undefined) return specs;
        const left = 6 - (active ? (c.amount ?? 0) : 0);
        return left ? [...specs, { kind: 'opponentBenchMany', count: left, options: bench, repeat: true, prompt: `Devilish Hands-GX: choose your opponent's Benched Pokémon-GX or Pokémon-EX ${left} time${left === 1 ? '' : 's'}` }] : specs;
      },
      run(ctx) {
        const active = gxOrEX(ctx.state.cards, ctx.defender);
        const bench = benchedSlots(ctx.opp.bench).filter((i) => gxOrEX(ctx.state.cards, ctx.opp.bench[i]!));
        const onActive = !active ? 0 : bench.length ? Math.min(6, Math.max(0, ctx.choices.amount ?? 6)) : 6;
        const times = new Map<number, number>();
        for (const slot of (ctx.choices.benchSlots ?? []).slice(0, 6 - onActive)) if (bench.includes(slot)) times.set(slot, (times.get(slot) ?? 0) + 1);
        if (onActive) ctx.hit(30 * onActive, { weakness: false, resistance: false });
        for (const [slot, n] of times) ctx.damageBenched(ctx.opp, slot, 30 * n);
        if (!onActive && !times.size) ctx.log('Devilish Hands-GX: your opponent has no Pokémon-GX or Pokémon-EX in play.');
      },
    },
  },
  // Skarmory – Calm Strike: 70 more once the player has used their GX attack.
  'sm9-98': { 'Calm Strike': { run: (ctx) => void ctx.hit(ctx.me.gxUsed ? 90 : 20) } },
  // Ferrothorn – Thorn Pod Throw: 80, and 20 for each Metal Energy on it (at most 100) to one of the opponent's Benched Pokémon.
  'sm9-103': {
    'Thorn Pod Throw': {
      choices: (s) => opponentBenchChoice(s, "Thorn Pod Throw: choose one of your opponent's Benched Pokémon to do damage to"),
      run(ctx) {
        ctx.hit(80);
        const slot = ctx.choices.benchSlot;
        const metal = energyPool(ctx.attacker, ctx.state.cards).filter((e) => counts(e, 'metal')).length;
        if (slot !== undefined && ctx.opp.bench[slot] && metal) ctx.damageBenched(ctx.opp, slot, Math.min(100, 20 * metal));
      },
    },
  },
  // Bisharp – Single Lunge: 90 more with no damage counters on it.
  'sm9-105': { 'Single Lunge': { run: (ctx) => void ctx.hit(ctx.attacker.damage ? 30 : 120) } },
  // Cobalion-GX – Iron Rule-GX: the opponent's Pokémon can't attack during their next turn (PlayerState.noAttacksUntil).
  'sm9-106': {
    'Iron Rule-GX': {
      cpuGX: (s) => (s.opponentPrizes ?? 6) <= 2,
      run(ctx) {
        ctx.opp.noAttacksUntil = ctx.turn + 1;
        ctx.log("Your opponent's Pokémon can't attack during their next turn.", ctx.opp.id);
      },
    },
  },
  // Doublade – Tool Drop: 30 for each Pokémon Tool card on any Pokémon in play.
  'sm9-108': {
    'Tool Drop': { run: (ctx) => void ctx.hit(30 * [...inPlay(ctx.me), ...inPlay(ctx.opp)].reduce((n, p) => n + (p.attached ?? []).filter((a) => a.tool).length, 0)) },
  },
  // Mimikyu – Copycat: as Guardians Rising Mimikyu's.
  'sm9-112': { Copycat: same(() => SM2['sm2-58']?.Copycat) },
  // Latias & Latios-GX – Aero Unit-GX: 5 basic Energy cards from the discard pile onto the player's Pokémon as they like; with 1
  // extra Energy then, every effect of attacks, damage too, prevented on it during the opponent's next turn (engine.ts' endTurn).
  'sm9-113': {
    'Aero Unit-GX': {
      cpuGX: (s) => s.ownDiscard.filter((c) => lookupCard(s.cards, c.defId).kind === 'energy' && (lookupCard(s.cards, c.defId) as { basic?: boolean }).basic !== false).length >= 5,
      run(ctx) {
        (ctx.attacker.effects ??= {}).aeroUnit = { turn: ctx.turn, cost: tagCost(ctx.state.cards, ctx.attacker, 'Aero Unit-GX', activeStadium(ctx.state)?.card) };
        const basic = ctx.me.discard.filter((c) => lookupCard(ctx.state.cards, c.defId).kind === 'energy' && (lookupCard(ctx.state.cards, c.defId) as { basic?: boolean }).basic !== false);
        if (basic.length) ctx.pend({ kind: 'attachFromDiscard', source: 'Aero Unit-GX', count: Math.min(5, basic.length) });
      },
    },
  },
  // Alolan Exeggutor – Paradise Draw: any number of cards discarded from the hand, then cards drawn until there are 6. Egg Splat:
  // any number of Exeggcute discarded from the hand, 60 for each.
  'sm9-115': {
    'Paradise Draw': {
      run(ctx) {
        if (!ctx.me.hand.length) return ctx.draw(6);
        ctx.pend({ kind: 'discardFromHand', source: 'Paradise Draw', count: ctx.me.hand.length, upTo: true, drawUntil: 6 });
      },
    },
    'Egg Splat': {
      choices(s): ChoiceSpec[] {
        const n = exeggcuteIn(s.cards, s.ownHand ?? []).length;
        return n ? [{ kind: 'amount', options: Array.from({ length: n + 1 }, (_, i) => n - i), prompt: 'Egg Splat: how many Exeggcute do you discard from your hand (60 damage each)?' }] : [];
      },
      run(ctx) {
        const eggs = exeggcuteIn(ctx.state.cards, ctx.me.hand);
        const n = Math.min(ctx.choices.amount ?? 0, eggs.length);
        ctx.hit(60 * n);
        if (!n) return;
        if (n === eggs.length || new Set(eggs.map((c) => c.defId)).size === 1) {
          const gone = eggs.slice(0, n);
          ctx.me.hand = ctx.me.hand.filter((c) => !gone.includes(c));
          toDiscard(ctx.me, ...gone);
          ctx.log(`Egg Splat: discarded ${n} Exeggcute from the hand.`);
        } else ctx.pend({ kind: 'discardFromHand', source: 'Egg Splat', count: n, onlyName: 'Exeggcute' });
      },
    },
  },
  // Dragonair – Twister: 2 coins; both tails, nothing; otherwise 30 and an Energy discarded from the opponent's Active Pokémon for each heads.
  'sm9-118': {
    Twister: {
      run(ctx) {
        const heads = ctx.flips(2);
        if (!heads) return ctx.log('Twister did nothing.');
        ctx.hit(30);
        if (ctx.opp.active) removeDefenderEnergy(ctx, heads, 'Twister');
      },
    },
  },
  // Eevee & Snorlax-GX – Cheer Up: as Tailwind (Unfezant). Dump Truck Press: 120 more to an Evolution Pokémon. Megaton
  // Friends-GX: with 1 extra Energy, cards drawn until there are 10.
  'sm9-120': {
    'Cheer Up': same(() => BW2['bw2-82']?.Tailwind),
    'Dump Truck Press': { run: (ctx) => void ctx.hit(isEvolved(ctx.state.cards, ctx.defender) ? 240 : 120) },
    'Megaton Friends-GX': {
      run(ctx) {
        ctx.hit(210);
        if (ctxBonus(ctx, 'Megaton Friends-GX', ['colorless'])) ctx.draw(Math.max(0, 10 - ctx.me.hand.length));
      },
    },
  },
  // Pidgeot – Spin Storm: the opponent's Active Pokémon and every card attached into their hand (as Hurricane).
  'sm9-124': { 'Spin Storm': { run: (ctx) => ctx.returnDefender() } },
  // Persian – Make 'Em Pay: with 4 or more cards in the opponent's hand, it's shown and the player discards from it until 4 are left.
  'sm9-126': {
    'Make ’Em Pay': {
      run(ctx) {
        ctx.hit(20);
        if (ctx.opp.hand.length < 4 || ctx.handGuarded()) return;
        ctx.log(`Your opponent's hand: ${ctx.opp.hand.map((c) => lookupCard(ctx.state.cards, c.defId).name).join(', ')}.`);
        const over = ctx.opp.hand.length - 4;
        if (over) ctx.pend({ kind: 'oppHandTrainer', source: 'Make ’Em Pay', any: true, count: over, exact: true, place: 'discard' });
      },
    },
  },
  // Farfetch'd – Tool Buster: every Pokémon Tool on the opponent's Active Pokémon discarded first; 70 more if any was.
  'sm9-127': {
    'Tool Buster': {
      run(ctx) {
        let busted = false;
        if ((ctx.defender.attached ?? []).some((a) => a.tool) && ctx.canAffect(ctx.opp, ctx.defender)) {
          while ((ctx.defender.attached ?? []).some((a) => a.tool)) discardTool(ctx.state, ctx.opp, ctx.defender);
          busted = true;
          ctx.log(`Tool Buster: discarded every Pokémon Tool attached to ${ctx.defenderDef.name}.`, ctx.opp.id);
        }
        ctx.hit(busted ? 90 : 20);
      },
    },
  },
  // Kangaskhan – Fast Evolution: up to 2 Evolution cards from the deck, shown.
  'sm9-128': {
    'Fast Evolution': { run: (ctx) => void (ctx.me.deck.length && ctx.pend({ kind: 'pickFromDeck', source: 'Fast Evolution', filter: 'evolution', count: 2, reveal: true, optional: true })) },
  },
  // Tauros – Raging Herd: 10 more for each damage counter on the player's Tauros and Tauros-GX.
  'sm9-129': {
    'Raging Herd': {
      run: (ctx) => void ctx.hit(10 + 10 * inPlay(ctx.me).filter((p) => ['Tauros', 'Tauros-GX'].some((n) => namesMatch(inPlayDef(ctx.state.cards, p).name, n))).reduce((n, p) => n + counters(p), 0)),
    },
  },
  // Aerodactyl – Fossil Fangs: 90 more with no Pokémon-GX or Pokémon-EX on the player's Bench.
  'sm9-130': { 'Fossil Fangs': { run: (ctx) => void ctx.hit(ctx.me.bench.some((p) => p && gxOrEX(ctx.state.cards, p)) ? 90 : 180) } },
  // Lugia – Power Charger: a basic Energy card from the deck onto it.
  'sm9-131': {
    'Power Charger': {
      run(ctx) {
        ctx.hit(30);
        if (ctx.me.deck.length) ctx.pend({ kind: 'pickFromDeck', source: 'Power Charger', filter: 'basicEnergy', attachToActive: true, optional: true });
      },
    },
  },
  // Zangoose – Head Hunt: any Pokémon cards among the top 6 into the hand, shown; the rest discarded.
  'sm9-132': {
    'Head Hunt': {
      run(ctx) {
        const top = ctx.me.deck.slice(0, 6);
        if (!top.length) return;
        ctx.pend({ kind: 'pickFromTop', source: 'Head Hunt', looked: top.map((c) => c.uid), take: top.length, master: true, discardRest: true });
      },
    },
  },
  // Magikarp & Wailord-GX – Towering Splash-GX: with 7 extra Water Energy, 100 to each of the opponent's Benched Pokémon.
  'smp-SM166': {
    'Towering Splash-GX': {
      cpuGX: (s) => sBonus(s, 'Towering Splash-GX', extra(7, 'water')) && benchedSlots(s.opponentBench).length >= 2,
      run(ctx) {
        ctx.hit(10);
        if (ctxBonus(ctx, 'Towering Splash-GX', extra(7, 'water'))) ctx.benchDamage(ctx.opp, 100);
      },
    },
  },
};
