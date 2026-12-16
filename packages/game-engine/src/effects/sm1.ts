// Sun & Moon (sm1) attack effects, by card id and attack name: the ones the shared wordings (ex-templates.ts, read through
// smWording) and the word-for-word reprints (bw-reprints.ts) don't play. Cards that reprint an SM Black Star Promo word for
// word are keyed on the promo, their first print (Decidueye-GX SM37, Incineroar-GX SM38, Primarina-GX SM39, Togedemaru SM09,
// Espeon-GX SM35, Lunala-GX SM17, Passimian SM12, Umbreon-GX SM36, Solgaleo-GX SM16), as Gen 6's were. Struggle Bug plays as
// Curly Ribbon (shiftDefenderEnergy), Searching Light as Safety Check, Surprise Strike as Gale Thrust, Fly Around as Afterimage
// Strike, Rock Artillery as Parabolic Spark (one Fighting Energy card for each 50), Wake-Up Slap as XY's with Poliwrath's numbers.
// From the text: Fury Cutter adds 20, 60 or 120 for 1, 2 or 3 heads; Double Jet's Water Energy cards are basic or Special
// (energyCardOf), picked as many as the player likes up to 2 before the attack; Discharge discards every Energy card providing
// Lightning Energy (Rainbow Energy too, as XY's "a [type] Energy attached"), 30 for each card; Courier takes the Benched Pokémon
// and every card on it into the hand; Hollow Hunt-GX takes exactly 3 cards (all there are with fewer), any cards; Flower
// Supply attaches 2 basic Energy cards from the discard pile, each to a Pokémon clicked; Bubble Beat counts the Water Energy
// provided by all of the player's Pokémon; Grand Echo-GX heals every one of the player's Pokémon; Moongeist Beam keeps the
// Defending Pokémon from being healed through the opponent's next turn (healBlocked, `noHeal`), ending if it leaves the Active
// Spot; Lunar Fall-GX Knocks Out a Basic Pokémon that isn't a Pokémon-GX (isBasicInPlay: not a Restored Pokémon or a Pokémon
// LEGEND), the attacking player's pick, unless the attack can't affect it; Dark Call-GX's "2 Energy" is an amount (the user's,
// 2026-12-15, as Gen 6's "Discard N (type) Energy"): the attacking player picks a Pokémon and an Energy card on it; one providing
// 2 or more (Double Colorless Energy) is all, otherwise a second Pokémon (the same one if it has another) loses one more; Metallic Sound discards every
// Special Energy card from every Pokémon in play, both players'; Dig Under's 50 isn't affected by Weakness or Resistance on
// the Active Pokémon either; Dragon's Wish lets its player attach any number of Energy cards from the hand during their next
// turn, whatever happens to Dragonair (`dragonsWishTurn`); Devastating Wind is the opponent's shuffle and 3 cards drawn;
// Cross-Cut's "Evolution Pokémon" is an Evolved Pokémon (isEvolved); Smack Down reads the printed Resistance as Boldore's.
// The CPUs' GX rules (AttackEffect's `cpuGX`; agreed with the user, 2026-12-15): Hollow Hunt-GX with 3 or more cards in the discard
// pile, Grand Echo-GX with 100 damage or more on the player's Pokémon, Divide-GX when its 10 damage counters can Knock Out one
// of the opponent's Pokémon, Dark Call-GX with 2 or more Energy provided on the opponent's Pokémon, Sol Burst-GX while the player's
// Pokémon have 2 Energy cards or fewer attached in all; each only when no other attack Knocks Out (bestAttack).
import { ATTACK_TEMPLATES } from './ex-templates.js';
import { scoopUpBlocked } from '../powers.js';
import type { AttackContext, AttackEffect, AttackSituation, ChoiceSpec } from '../attacks.js';
import { hasType, isBasicEnergy, isBasicInPlay, isPokemonGX, lookupCard, namesMatch, type CardLibrary, type EnergyType } from '../cards.js';
import { counts, discardTheirEnergy, energyPool, isSpecialEnergy, type CardInstance, type InPlayPokemon, type Target } from '../engine.js';
import { shuffle } from '../rng.js';
import { toDiscard, baseUid, cardsOf, clearSpecialConditions, hasSpecialCondition, inPlayDef, isEvolved, pokemonName } from '../status.js';
import { benchedSlots, energyCardOf, inPlay, same } from './common.js';
import { removeDefenderEnergy } from './dp1.js';
import { shiftDefenderEnergy } from './ex7.js';
import { discardFromEach, energyCanGo, reachesDefender } from './neo3.js';
import { healUpTo } from './si1.js';
import { XY3 } from './xy3.js';

/** The Energy cards attached to a Pokémon that provide `type` (Rainbow Energy too). */
export const providing = (cards: CardLibrary, p: InPlayPokemon, type: EnergyType) => p.energy.filter((e) => !e.provides && energyPool({ ...p, energy: [e] }, cards).some((t) => counts(t, type)));

/** The Energy cards of `type`, basic or Special, in a hand (Double Jet). */
const typedInHand = (cards: CardLibrary, hand: readonly CardInstance[], type: EnergyType) => hand.filter((c) => lookupCard(cards, c.defId).kind === 'energy' && energyCardOf(cards, c, type));

/** How much Energy one card attached to a Pokémon provides (Double Colorless Energy 2). */
const provided = (cards: CardLibrary, p: InPlayPokemon, e: CardInstance) => energyPool({ ...p, energy: [e] }, cards).length;

/** The opponent's Pokémon at `t`. */
const theirs = (ctx: AttackContext, t: Target) => (t === 'active' ? ctx.opp.active : ctx.opp.bench[t]) ?? null;

/** The opponent's Pokémon in play with an Energy card attached, by place. */
const withEnergy = (s: AttackSituation): Target[] => [...(s.defender.energy.some((e) => !e.provides) ? ['active' as const] : []), ...benchedSlots(s.opponentBench).filter((i) => s.opponentBench[i]!.energy.some((e) => !e.provides))];

/** Hit, then the attacker's printed Afterimage Strike protection (Fly Around). */
const afterimage = (damage: number): AttackEffect => ({
  run(ctx) {
    ctx.hit(damage);
    (ctx.attacker.effects ??= {}).afterimage = ctx.turn + 1;
    ctx.log(`During your opponent's next turn, a coin is flipped for any damage done to ${ctx.attackerDef.name} by attacks: heads, it's prevented.`);
  },
});

export const SM1: Record<string, Record<string, AttackEffect>> = {
  // Parasect – Fury Cutter: 3 coins, 20, 60 or 120 more for 1, 2 or 3 heads.
  'sm1-5': { 'Fury Cutter': { run: (ctx) => void ctx.hit(10 + [0, 20, 60, 120][ctx.flips(3)]!) } },
  // Pinsir – Roof Fling: heads, the Defending Pokémon and every card attached to it into the opponent's hand.
  'sm1-6': {
    'Roof Fling': {
      run(ctx) {
        if (ctx.flip()) ctx.returnDefender();
        else ctx.log('Roof Fling did nothing.');
      },
    },
  },
  // Masquerain – Struggle Bug: as Curly Ribbon, with 30.
  'sm1-8': { 'Struggle Bug': shiftDefenderEnergy(30, false) },
  // Decidueye-GX – Hollow Hunt-GX: 3 cards from the discard pile into the hand.
  'smp-SM37': {
    'Hollow Hunt-GX': {
      cpuGX: (s) => s.ownDiscard.length >= 3,
      run: (ctx) => void (ctx.me.discard.length && ctx.pend({ kind: 'discardToHand', source: 'Hollow Hunt-GX', count: 3, filter: 'any', exact: true })),
    },
  },
  // Lurantis-GX – Flower Supply: 2 basic Energy cards from the discard pile, each to one of the player's Pokémon.
  'sm1-15': {
    'Flower Supply': {
      run(ctx) {
        ctx.hit(40);
        if (ctx.me.discard.some((c) => isBasicEnergy(lookupCard(ctx.state.cards, c.defId)))) ctx.pend({ kind: 'attachFromDiscard', source: 'Flower Supply', count: 2 });
      },
    },
  },
  // Incineroar-GX – Hustling Strike: 20 more for each of the player's Benched Fire Pokémon.
  'smp-SM38': { 'Hustling Strike': { run: (ctx) => void ctx.hit(10 + 20 * ctx.me.bench.filter((p) => p && hasType(inPlayDef(ctx.state.cards, p), 'fire')).length) } },
  // Golduck – Double Jet: up to 2 Water Energy cards from the hand discarded, 60 for each.
  'sm1-29': {
    'Double Jet': {
      choices(s): ChoiceSpec[] {
        const n = Math.min(2, typedInHand(s.cards, s.ownHand ?? [], 'water').length);
        return n ? [{ kind: 'amount', options: Array.from({ length: n + 1 }, (_, i) => n - i), prompt: 'Double Jet: how many Water Energy cards do you discard from your hand (60 damage each)?' }] : [];
      },
      run(ctx) {
        const water = typedInHand(ctx.state.cards, ctx.me.hand, 'water');
        const n = Math.min(ctx.choices.amount ?? 0, water.length, 2);
        ctx.hit(60 * n);
        if (!n) return;
        if (n === water.length || new Set(water.map((c) => c.defId)).size === 1) {
          const gone = water.slice(0, n);
          ctx.me.hand = ctx.me.hand.filter((c) => !gone.includes(c));
          toDiscard(ctx.me, ...gone);
          ctx.log(`Discarded ${gone.map((c) => lookupCard(ctx.state.cards, c.defId).name).join(', ')} from the hand.`);
        } else ctx.pend({ kind: 'discardFromHand', source: 'Double Jet', count: n, energyOnly: true, energyType: 'water' });
      },
    },
  },
  // Poliwrath – Wake-Up Slap: 80 more to a Defending Pokémon with a Special Condition, then every Special Condition off it.
  'sm1-32': {
    'Wake-Up Slap': {
      run(ctx) {
        const affected = hasSpecialCondition(ctx.defender);
        ctx.hit(affected ? 160 : 80);
        const defender = ctx.opp.active;
        if (affected && defender && hasSpecialCondition(defender) && reachesDefender(ctx)) {
          clearSpecialConditions(defender);
          ctx.log(`${pokemonName(ctx.state, defender)} has no Special Conditions.`, ctx.opp.id);
        }
      },
    },
  },
  // Wingull – Roost: 30 off itself; it can't retreat during the player's next turn.
  'sm1-37': {
    Roost: {
      run(ctx) {
        healUpTo(ctx, ctx.me, ctx.attacker, 30);
        (ctx.attacker.effects ??= {}).noRetreat = ctx.turn + 2;
        ctx.log(`${ctx.attackerDef.name} can't retreat next turn.`);
      },
    },
  },
  // Pelipper – Courier: one of the player's Benched Pokémon and every card attached to it into the hand.
  'sm1-38': {
    Courier: {
      choices: (s): ChoiceSpec[] => (benchedSlots(s.ownBench).length ? [{ kind: 'ownBench', options: benchedSlots(s.ownBench), prompt: 'Courier: put which of your Benched Pokémon into your hand?' }] : []),
      run(ctx) {
        const slot = ctx.choices.ownBenchSlot;
        const p = slot === undefined ? null : ctx.me.bench[slot];
        if (slot === undefined || !p) return ctx.log('Courier did nothing.');
        const blocked = scoopUpBlocked(ctx.state, ctx.me, p);
        if (blocked) return ctx.log(blocked);
        ctx.me.bench[slot] = null;
        ctx.me.hand.push(...cardsOf(p));
        ctx.log(`Courier: put ${pokemonName(ctx.state, p)} and every card attached to it into the hand.`);
      },
    },
  },
  // Primarina-GX – Bubble Beat: 20 more for each Water Energy attached to the player's Pokémon. Grand Echo-GX: every one of
  // the player's Pokémon healed.
  'smp-SM39': {
    'Bubble Beat': { run: (ctx) => void ctx.hit(10 + 20 * inPlay(ctx.me).reduce((n, p) => n + energyPool(p, ctx.state.cards).filter((t) => counts(t, 'water')).length, 0)) },
    'Grand Echo-GX': {
      cpuGX: (s) => [s.attacker, ...s.ownBench].reduce((n, p) => n + (p?.damage ?? 0), 0) >= 100,
      run(ctx) {
        for (const p of inPlay(ctx.me)) healUpTo(ctx, ctx.me, p, p.damage);
      },
    },
  },
  // Chinchou – Searching Light: as Safety Check (Furious Fists' Patrat).
  'sm1-49': { 'Searching Light': same(() => XY3['xy3-84']?.['Safety Check']) },
  // Togedemaru – Discharge: every Energy card providing Lightning Energy discarded from it, 30 for each.
  'smp-SM09': {
    Discharge: {
      run(ctx) {
        const gone = providing(ctx.state.cards, ctx.attacker, 'lightning');
        ctx.attacker.energy = ctx.attacker.energy.filter((e) => !gone.includes(e));
        toDiscard(ctx.me, ...gone);
        if (gone.length) ctx.log(`Discarded ${gone.length} Energy card${gone.length === 1 ? '' : 's'} from ${ctx.attackerDef.name}.`);
        ctx.hit(30 * gone.length);
      },
    },
  },
  // Crobat – Surprise Strike: 60 more if it came in from the Bench this turn (as Gale Thrust).
  'sm1-56': { 'Surprise Strike': { run: (ctx) => void ctx.hit(ctx.me.turnStartActive !== baseUid(ctx.attacker) || ctx.attacker.becameActiveTurn === ctx.turn ? 120 : 60) } },
  // Espeon-GX – Divide-GX: 10 damage counters on the opponent's Pokémon, as the player likes.
  'smp-SM35': {
    'Divide-GX': {
      cpuGX: (s) => [s.defender, ...s.opponentBench].some((p) => !!p && inPlayDef(s.cards, p).hp - p.damage <= 100),
      run: (ctx) => ctx.pend({ kind: 'placeCounters', source: 'Divide-GX', count: 10, active: true }),
    },
  },
  // Lunala-GX – Moongeist Beam: the Defending Pokémon can't be healed next turn. Lunar Fall-GX: one of the opponent's Basic
  // Pokémon that isn't a Pokémon-GX Knocked Out.
  'smp-SM17': {
    'Moongeist Beam': {
      run(ctx) {
        ctx.hit(120);
        ctx.affectDefender((e) => {
          e.noHeal = ctx.turn + 1;
          ctx.log(`${ctx.defenderDef.name} can't be healed during your opponent's next turn.`, ctx.opp.id);
        });
      },
    },
    'Lunar Fall-GX': {
      choices(s): ChoiceSpec[] {
        const fits = (p: InPlayPokemon) => isBasicInPlay(inPlayDef(s.cards, p)) && !isPokemonGX(inPlayDef(s.cards, p));
        const options: Target[] = [...(fits(s.defender) ? ['active' as const] : []), ...benchedSlots(s.opponentBench).filter((i) => fits(s.opponentBench[i]!))];
        return options.length ? [{ kind: 'opponentPokemon', options, prompt: "Lunar Fall-GX: Knock Out which of your opponent's Basic Pokémon?" }] : [];
      },
      run(ctx) {
        const t = ctx.choices.oppTarget;
        const p = t === undefined ? null : theirs(ctx, t);
        if (!p || !isBasicInPlay(inPlayDef(ctx.state.cards, p)) || isPokemonGX(inPlayDef(ctx.state.cards, p))) return ctx.log('Lunar Fall-GX did nothing.');
        if (!(t === 'active' ? reachesDefender(ctx) : ctx.canAffect(ctx.opp, p))) return;
        p.damage = Math.max(p.damage, inPlayDef(ctx.state.cards, p).hp);
        ctx.log(`Lunar Fall-GX: ${pokemonName(ctx.state, p)} is Knocked Out.`, ctx.opp.id);
      },
    },
  },
  // Roggenrola – Smack Down: 50 more against a Fighting Resistance (a second printed one too).
  'sm1-69': {
    'Smack Down': {
      run(ctx) {
        const d = ctx.defenderDef;
        ctx.hit([d.resistance?.type, ...(d.moreResistance ?? [])].includes('fighting') ? 70 : 20);
      },
    },
  },
  // Gigalith – Rock Artillery: as Parabolic Spark (Phantom Forces' Heliolisk), any Fighting Energy from the player's Pokémon, 50 for each card.
  'sm1-71': { 'Rock Artillery': same(() => ATTACK_TEMPLATES.discardTypedAnyTimesXY?.make(50, ['fighting', 50], 'Rock Artillery')) },
  // Passimian – Team Play: 30 more for each of the player's Benched Passimian.
  'smp-SM12': { 'Team Play': { run: (ctx) => void ctx.hit(10 + 30 * ctx.me.bench.filter((p) => p && namesMatch(inPlayDef(ctx.state.cards, p).name, 'Passimian')).length) } },
  // Alolan Raticate – Evil Orders: up to as many cards as the player has Benched Pokémon from the deck into the hand.
  'sm1-77': {
    'Evil Orders': {
      run(ctx) {
        const n = benchedSlots(ctx.me.bench).length;
        if (n && ctx.me.deck.length) ctx.pend({ kind: 'pickFromDeck', source: 'Evil Orders', filter: 'any', count: n, optional: true });
        else ctx.log('Evil Orders did nothing.');
      },
    },
  },
  // Umbreon-GX – Dark Call-GX: 2 Energy (an amount) discarded from the opponent's Pokémon, the player's pick.
  'smp-SM36': {
    'Dark Call-GX': darkCall('Dark Call-GX'),
  },
  // Krookodile – False Accusation: 20 more for each card in the opponent's hand.
  'sm1-85': { 'False Accusation': { run: (ctx) => void ctx.hit(20 + 20 * ctx.opp.hand.length) } },
  // Alolan Dugtrio – Dig Under: 50 to one of the opponent's Pokémon, not affected by Weakness or Resistance.
  'sm1-87': {
    'Dig Under': {
      choices: (s): ChoiceSpec[] => [{ kind: 'opponentPokemon', options: ['active', ...benchedSlots(s.opponentBench)], prompt: "Dig Under: do 50 damage to which of your opponent's Pokémon?" }],
      run(ctx) {
        const t = ctx.choices.oppTarget ?? 'active';
        if (t === 'active') ctx.hit(50, { weakness: false, resistance: false });
        else if (ctx.opp.bench[t]) ctx.damageBenched(ctx.opp, t, 50);
      },
    },
  },
  // Skarmory – Metallic Sound: every Special Energy card discarded from every Pokémon in play, both players'.
  'sm1-88': {
    'Metallic Sound': {
      run(ctx) {
        for (const p of inPlay(ctx.me)) {
          const specials = p.energy.filter((e) => !e.provides && isSpecialEnergy(ctx.state.cards, e));
          if (!specials.length) continue;
          p.energy = p.energy.filter((e) => !specials.includes(e));
          toDiscard(ctx.me, ...specials);
          ctx.log(`Metallic Sound: discarded ${specials.map((e) => lookupCard(ctx.state.cards, e.defId).name).join(', ')} from ${pokemonName(ctx.state, p)}.`);
        }
        for (const t of [...(ctx.opp.active ? ['active' as const] : []), ...benchedSlots(ctx.opp.bench)]) {
          const specials = theirs(ctx, t)!.energy.filter((e) => !e.provides && isSpecialEnergy(ctx.state.cards, e));
          if (specials.length) removeDefenderEnergy(ctx, specials.length, 'Metallic Sound', { onlySpecial: true, target: t });
        }
      },
    },
  },
  // Solgaleo-GX – Sol Burst-GX: up to 5 Energy cards from the deck, attached to the player's Pokémon as they like.
  'smp-SM16': {
    'Sol Burst-GX': {
      cpuGX: (s) => [s.attacker, ...s.ownBench].reduce((n, p) => n + (p?.energy.filter((e) => !e.provides).length ?? 0), 0) <= 2,
      run: (ctx) => void (ctx.me.deck.length && ctx.pend({ kind: 'pickFromDeck', source: 'Sol Burst-GX', filter: 'energy', count: 5, attach: true, optional: true })),
    },
  },
  // Granbull – Fight Back: 80 more with damage counters on it.
  'sm1-91': { 'Fight Back': { run: (ctx) => void ctx.hit(ctx.attacker.damage ? 130 : 50) } },
  // Cutiefly – Fly Around: as Afterimage Strike (Furious Fists' Accelgor), with 10.
  'sm1-92': { 'Fly Around': afterimage(10) },
  // Dratini – Signs of Evolution: a Dratini, a Dragonair and a Dragonite from the deck, shown.
  'sm1-94': {
    'Signs of Evolution': {
      run: (ctx) => void (ctx.me.deck.length && ctx.pend({ kind: 'pickFromDeck', source: 'Signs of Evolution', filter: 'named', name: ['Dratini', 'Dragonair', 'Dragonite'], distinct: 'name', count: 3, reveal: true, optional: true })),
    },
  },
  // Dragonair – Dragon's Wish: any number of Energy cards from the hand during the player's next turn.
  'sm1-95': {
    'Dragon’s Wish': {
      run(ctx) {
        ctx.me.dragonsWishTurn = ctx.turn + 2;
        ctx.log('Dragon’s Wish: during your next turn, you may attach any number of Energy cards from your hand to your Pokémon.');
      },
    },
  },
  // Fearow – Devastating Wind: the opponent shuffles their hand into their deck and draws 3 cards.
  'sm1-98': {
    'Devastating Wind': {
      run(ctx) {
        if (ctx.handGuarded()) return;
        const hand = ctx.opp.hand.splice(0);
        [ctx.opp.deck, ctx.state.rngState] = shuffle([...ctx.opp.deck, ...hand], ctx.state.rngState);
        ctx.log(`Shuffled ${hand.length} card${hand.length === 1 ? '' : 's'} from the hand into the deck.`, ctx.opp.id);
        const drawn = ctx.opp.deck.splice(0, 3);
        ctx.opp.hand.push(...drawn);
        ctx.log(`Drew ${drawn.length} card${drawn.length === 1 ? '' : 's'}.`, ctx.opp.id);
      },
    },
  },
  // Kangaskhan – Cross-Cut: 30 more against an Evolution Pokémon.
  'sm1-99': { 'Cross-Cut': { run: (ctx) => void ctx.hit(isEvolved(ctx.state.cards, ctx.defender) ? 60 : 30) } },
  // Tauros-GX – Mad Bull-GX: 30 for each damage counter on it.
  'sm1-100': { 'Mad Bull-GX': { run: (ctx) => void ctx.hit(30 * Math.floor(ctx.attacker.damage / 10)) } },
  // Eevee – Quick Draw: heads, a card drawn.
  'sm1-101': {
    'Quick Draw': {
      run(ctx) {
        if (ctx.flip()) ctx.draw(1);
        else ctx.log('Quick Draw did nothing.');
      },
    },
  },
};

/** Dark Call-GX (Blaze Out-GX: Celestial Storm's Blaziken-GX): 2 Energy (an amount) discarded from the opponent's Pokémon, the player's pick. */
export function darkCall(name: string): AttackEffect {
  return {
    cpuGX: (s) => [s.defender, ...s.opponentBench].reduce((n, p) => n + (p ? energyPool(p, s.cards).length : 0), 0) >= 2,
    choices(s, c): ChoiceSpec[] {
      const options = withEnergy(s);
      if (!options.length) return [];
      const at = (t: Target) => (t === 'active' ? s.defender : s.opponentBench[t]!);
      const specs: ChoiceSpec[] = [{ kind: 'opponentPokemon', options, prompt: `${name}: discard an Energy from which of your opponent's Pokémon?` }];
      if (c.oppTarget === undefined || !options.includes(c.oppTarget)) return specs;
      const first = at(c.oppTarget);
      specs.push({ kind: 'pokemonEnergy', options: first.energy.filter((e) => !e.provides), prompt: `${name}: choose the Energy to discard` });
      const card = first.energy.find((e) => e.uid === c.oppEnergyUid);
      // A card providing 2 or more Energy is all 2; otherwise 1 more from any of their Pokémon with an Energy card left.
      if (!card || provided(s.cards, first, card) >= 2) return specs;
      const second = options.filter((t) => t !== c.oppTarget || first.energy.filter((e) => !e.provides).length > 1);
      return second.length ? [...specs, { kind: 'opponentPokemonTo', options: second, prompt: `${name}: and the second Energy from which of your opponent's Pokémon?` }] : specs;
    },
    run(ctx) {
      const t = ctx.choices.oppTarget;
      const p = t === undefined ? null : theirs(ctx, t);
      const card = p?.energy.find((e) => e.uid === ctx.choices.oppEnergyUid && !e.provides);
      if (t === undefined || !p || !card) return ctx.log(`${name} did nothing.`);
      const amount = provided(ctx.state.cards, p, card);
      if ((t === 'active' ? reachesDefender(ctx) : ctx.canAffect(ctx.opp, p)) && energyCanGo(ctx, p)) {
        p.energy = p.energy.filter((e) => e !== card);
        ctx.log(`${name}: discarded ${lookupCard(ctx.state.cards, card.defId).name} from ${pokemonName(ctx.state, p)}.`, ctx.opp.id);
        discardTheirEnergy(ctx.state, ctx.opp, [card]);
      }
      const to = ctx.choices.oppTo;
      if (amount < 2 && to !== undefined && theirs(ctx, to)?.energy.some((e) => !e.provides)) discardFromEach(ctx, [to], name);
    },
  };
}
