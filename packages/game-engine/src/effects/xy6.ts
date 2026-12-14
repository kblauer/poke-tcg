// Roaring Skies (xy6) attack effects, by card id and attack name: the ones the shared wordings (ex-templates.ts, XY_TEMPLATES:
// Afterimage Assault) and the word-for-word reprints (bw-reprints.ts) don't play. Latios-EX's Fast Raid and Rayquaza-EX's
// Dragon Strike are keyed on their first prints, the promos XY72 and XY73. Doom Desire is Legends Awakened Jirachi's (dp6.ts);
// Energy Bomb moves the Energy as EX Team Rocket Returns' Dark Electrode's does (distributeEnergy); Bleh discards as Psykiss
// picks (discardOppEnergy); Homing Pidove looks as Mine does, at the player's own deck (lookOppDeck's `own`); Diminutive Desire
// is Forest Guardian's pick (pickFromTop's `shuffleRest`); Look for Keys is Random Receiver's search for an Item card.
// From the text, agreed with the user (2026-12-13): Fast Raid and Close Encounter can be used on turn 1 by the player going first (the
// attack's `firstTurn`), in every game; Shake It Off counts the opponent's Colorless Pokémon in play, Active and Benched;
// Cursed Rain's counters go on each of the opponent's Pokémon, then the switch must be made when there's a Benched Pokémon;
// Grand Loop draws 3 first, then may switch (the Benched Pokémon picked before the attack); Energy Bomb moves every Energy card
// on it, each to one of the Benched Pokémon clicked; Bleh takes a Special Energy card off any of the opponent's Pokémon (their
// Active one too), the player's pick; Evolution Jammer stops the opponent playing Pokémon from the hand to evolve (Rare
// Candy's evolving isn't stopped, nor evolving from the deck, nor levelling up) during their next turn; Piercing Prizes counts
// the player's Prize cards left; Diminutive Desire must take 1 of the 7 (all there are if fewer); Go Fetch shuffles 3 basic
// Energy cards (all there are if fewer; the player may stop sooner, as the agreed "shuffle" picks); Look for Keys reveals the
// whole deck when there's no Item card; Wrapped in Wind attaches up to 2 basic Energy cards from the hand, one at a time;
// Song of Echoes counts both players' Benched Pokémon after the shuffle (its own player's hand gone, the count is the same);
// Power Howl counts the opponent's hand as the attack is done; Homing Pidove shows the top card, then asks whether to shuffle;
// Strong Winds shuffles every Energy card and every other card attached (Pokémon Tools, Technical Machines) into its owner's
// deck, not the opponent's Pokémon's that an effect protects (Brock's Protection keeps their Energy), and not a Pokémon
// LEGEND's other half; Team Flare Hyper Gear goes to its owner's discard pile, as always.
import type { AttackContext, AttackEffect, ChoiceSpec } from '../attacks.js';
import { pokemonOn, targetsIn } from '../attacks.js';
import { hasType, lookupCard } from '../cards.js';
import { isSpecialEnergy, type InPlayPokemon, type PlayerState } from '../engine.js';
import { shuffle } from '../rng.js';
import { cleanCard, inPlayDef } from '../status.js';
import { isItemCard } from '../trainers.js';
import { discardOppEnergy } from './bw2.js';
import { benchedSlots, energyCanMove, inPlay, same } from './common.js';
import { DP6 } from './dp6.js';
import { putCounters } from './ex2.js';
import { notNextTurn } from './ex6.js';

/** "Switch this Pokémon with 1 of your Benched Pokémon" (`optional`: "you may"): the Benched Pokémon, asked before the attack. */
const switchChoice = (optional: boolean) => (s: { ownBench: (InPlayPokemon | null)[] }): ChoiceSpec[] => {
  const options = benchedSlots(s.ownBench);
  return options.length ? [{ kind: 'ownBench', options, ...(optional && { optional: true }), prompt: optional ? 'You may choose a Benched Pokémon to switch with' : 'Choose one of your Benched Pokémon to switch with' }] : [];
};

/** Strong Winds: every Energy card and other card attached to the side's Pokémon shuffled into that side's deck. */
function blowAway(ctx: AttackContext, side: PlayerState) {
  const gone = [];
  for (const p of inPlay(side)) {
    if (side === ctx.opp && !ctx.canAffect(side, p)) continue;
    if (p.energy.length && (side === ctx.me || energyCanMove(ctx, p))) {
      gone.push(...p.energy.map(cleanCard));
      p.energy = [];
    }
    const attached = (p.attached ?? []).filter((a) => !a.legendHalf);
    if (attached.length) {
      gone.push(...attached.map((a) => a.card));
      p.attached = (p.attached ?? []).filter((a) => a.legendHalf);
    }
  }
  [side.deck, ctx.state.rngState] = shuffle([...side.deck, ...gone], ctx.state.rngState);
  ctx.log(`Strong Winds: ${gone.length} card${gone.length === 1 ? '' : 's'} shuffled into the deck.`, side.id);
}

export const XY6: Record<string, Record<string, AttackEffect>> = {
  // Exeggutor – Shake It Off: 20 for each of the opponent's Colorless Pokémon in play.
  'xy6-2': { 'Shake It Off': { run: (ctx) => void ctx.hit(20 * inPlay(ctx.opp).filter((p) => hasType(inPlayDef(ctx.state.cards, p), 'colorless')).length) } },
  // Shedinja – Cursed Rain: a damage counter on each of the opponent's Pokémon, then it switches with a Benched Pokémon.
  'xy6-11': {
    'Cursed Rain': {
      choices: switchChoice(false),
      run(ctx) {
        for (const p of inPlay(ctx.opp)) putCounters(ctx, ctx.opp, p, 1);
        if (ctx.choices.ownBenchSlot !== undefined && ctx.me.bench[ctx.choices.ownBenchSlot]) ctx.switchOwn(ctx.choices.ownBenchSlot);
      },
    },
  },
  // Talonflame – Grand Loop: 3 cards drawn, then it may switch with a Benched Pokémon.
  'xy6-15': {
    'Grand Loop': {
      choices: switchChoice(true),
      run(ctx) {
        ctx.draw(3);
        if (ctx.choices.ownBenchSlot !== undefined && ctx.choices.ownBenchSlot >= 0 && ctx.me.bench[ctx.choices.ownBenchSlot]) ctx.switchOwn(ctx.choices.ownBenchSlot);
      },
    },
  },
  // Electrode – Energy Bomb: every Energy card on it may be moved to the Benched Pokémon, each where the player clicks.
  'xy6-22': {
    'Energy Bomb': {
      choices: (s): ChoiceSpec[] => (s.attacker.energy.length && benchedSlots(s.ownBench).length ? [{ kind: 'boost', options: [true, false], prompt: 'Move all Energy attached to Electrode to your Benched Pokémon?' }] : []),
      run(ctx) {
        ctx.hit(70);
        if (!ctx.choices.boost || !ctx.attacker.energy.length || !ctx.me.bench.some(Boolean)) return;
        const cards = ctx.attacker.energy;
        ctx.attacker.energy = [];
        ctx.pend({ kind: 'distributeEnergy', source: 'Energy Bomb', cards });
      },
    },
  },
  // Shuppet – Bleh: a Special Energy card off one of the opponent's Pokémon.
  'xy6-30': {
    Bleh: {
      choices(s, c): ChoiceSpec[] {
        const specials = (p: InPlayPokemon) => p.energy.filter((e) => !e.provides && isSpecialEnergy(s.cards, e));
        const options = targetsIn(s.defender, s.opponentBench).filter((t) => specials(pokemonOn(s.defender, s.opponentBench, t)!).length);
        if (!options.length) return [];
        const specs: ChoiceSpec[] = [{ kind: 'opponentPokemon', options, prompt: "Choose one of your opponent's Pokémon with a Special Energy card attached" }];
        const p = c.oppTarget === undefined ? null : pokemonOn(s.defender, s.opponentBench, c.oppTarget);
        if (p) specs.push({ kind: 'pokemonEnergy', options: specials(p), prompt: 'Choose the Special Energy card to discard' });
        return specs;
      },
      run: (ctx) => discardOppEnergy(ctx, ctx.choices.oppTarget, ctx.choices.oppEnergyUid),
    },
  },
  // Banette – Evolution Jammer: no Pokémon from the opponent's hand evolves their Pokémon during their next turn (evolveError).
  'xy6-32': {
    'Evolution Jammer': {
      run(ctx) {
        ctx.hit(20);
        ctx.opp.noHandEvolveTurn = ctx.turn + 1;
        ctx.log("Your opponent can't play Pokémon from their hand to evolve their Pokémon during their next turn.", ctx.opp.id);
      },
    },
  },
  // Deoxys – Close Encounter: 2 cards drawn; usable on the first player's first turn.
  'xy6-33': { 'Close Encounter': { firstTurn: true, run: (ctx) => ctx.draw(2) } },
  // Gallade-EX – Piercing Prizes: 20 more for each of the player's Prize cards left.
  'xy6-34': { 'Piercing Prizes': { run: (ctx) => void ctx.hit(50 + 20 * ctx.me.prizes.length) } },
  // Jirachi – Diminutive Desire: 1 of the top 7 cards into the hand, the rest shuffled back. Doom Desire: Legends Awakened's.
  'xy6-42': {
    'Diminutive Desire': { run: (ctx) => void (ctx.me.deck.length && ctx.pend({ kind: 'pickFromTop', source: 'Diminutive Desire', looked: ctx.me.deck.slice(0, 7).map((c) => c.uid), take: 1, shuffleRest: true })) },
    'Doom Desire': same(() => DP6['dp6-31']?.['Doom Desire']),
  },
  // Togepi – Sweet Kiss: the opponent draws a card.
  'xy6-43': {
    'Sweet Kiss': {
      run(ctx) {
        ctx.hit(10);
        const drawn = ctx.opp.deck.splice(0, 1);
        ctx.opp.hand.push(...drawn);
        if (drawn.length) ctx.log('Drew a card.', ctx.opp.id);
      },
    },
  },
  // Togetic – Go Fetch: 3 basic Energy cards from the discard pile shuffled into the deck.
  'xy6-44': {
    'Go Fetch': {
      run(ctx) {
        if (ctx.me.discard.some((c) => { const d = lookupCard(ctx.state.cards, c.defId); return d.kind === 'energy' && d.basic !== false; })) ctx.pend({ kind: 'discardToDeck', source: 'Go Fetch', count: 3, of: 3, filter: 'basicEnergy' });
      },
    },
  },
  // Klefki – Look for Keys: cards revealed from the top until an Item card, which goes into the hand; the rest shuffled back.
  'xy6-48': {
    'Look for Keys': {
      run(ctx) {
        if (!ctx.me.deck.length) return;
        const i = ctx.me.deck.findIndex((c) => isItemCard(ctx.state.cards, c));
        if (i < 0) ctx.log(`Revealed the whole deck (${ctx.me.deck.length} cards): no Item card.`);
        else {
          const [found] = ctx.me.deck.splice(i, 1);
          ctx.me.hand.push(found!);
          ctx.log(`Revealed ${i + 1} card${i ? 's' : ''}; put ${lookupCard(ctx.state.cards, found!.defId).name} into the hand.`);
        }
        [ctx.me.deck, ctx.state.rngState] = shuffle(ctx.me.deck, ctx.state.rngState);
      },
    },
  },
  // Dragonite – Mach Press: 2 coins; both heads, the opponent's Active Pokémon is Paralyzed.
  'xy6-51': {
    'Mach Press': {
      run(ctx) {
        const heads = ctx.flips(2);
        ctx.hit(80);
        if (heads === 2) ctx.inflict('paralyzed');
      },
    },
  },
  // Dragonite – Wrapped in Wind: up to 2 basic Energy cards from the hand onto it.
  'xy6-52': {
    'Wrapped in Wind': {
      run(ctx) {
        if (ctx.me.hand.some((c) => { const d = lookupCard(ctx.state.cards, c.defId); return d.kind === 'energy' && d.basic !== false; })) ctx.pend({ kind: 'attachFromHand', source: 'Wrapped in Wind', count: 2, basic: true });
      },
    },
  },
  // Altaria – Song of Echoes: the hand shuffled into the deck, then as many cards drawn as there are Benched Pokémon (both players').
  'xy6-53': {
    'Song of Echoes': {
      run(ctx) {
        [ctx.me.deck, ctx.state.rngState] = shuffle([...ctx.me.deck, ...ctx.me.hand.splice(0)], ctx.state.rngState);
        ctx.log('Shuffled the hand into the deck.');
        ctx.draw(ctx.me.bench.filter(Boolean).length + ctx.opp.bench.filter(Boolean).length);
      },
    },
  },
  // Salamence – Power Howl: 20 for each card in the opponent's hand.
  'xy6-57': { 'Power Howl': { run: (ctx) => void ctx.hit(20 * ctx.opp.hand.length) } },
  // Pidove – Homing Pidove: the top card of the deck looked at, then the deck may be shuffled.
  'xy6-78': { 'Homing Pidove': { run: (ctx) => void (ctx.me.deck.length && ctx.pend({ kind: 'lookOppDeck', source: 'Homing Pidove', count: 1, own: true, mayShuffle: 'look' })) } },
  // Unfezant – Strong Winds: every card attached to each player's Pokémon shuffled into that player's deck.
  'xy6-80': {
    'Strong Winds': {
      run(ctx) {
        blowAway(ctx, ctx.me);
        blowAway(ctx, ctx.opp);
      },
    },
  },
  // Latios-EX (XY72, its first print) – Fast Raid: usable on the first player's first turn.
  'xyp-XY72': { 'Fast Raid': { firstTurn: true, run: (ctx) => void ctx.hit(40) } },
  // Rayquaza-EX (XY73, its first print) – Dragon Strike: tails, it can't use Dragon Strike during the player's next turn.
  'xyp-XY73': {
    'Dragon Strike': {
      run(ctx) {
        ctx.hit(130);
        if (!ctx.flip()) notNextTurn(ctx, 'Dragon Strike');
      },
    },
  },
};
