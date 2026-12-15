// Furious Fists (xy3) attack effects, by card id and attack name: the ones the shared wordings (ex-templates.ts, XY_TEMPLATES)
// and the word-for-word reprints (bw-reprints.ts) don't play (Seismitoad-EX's Grenade Hammer is the XY wording ownBenchManyXY). Fortunate Eye is
// worded as Watcheck (Emerging Powers' Watchog) and plays the same; Bad-Influence Evolution is Nurture's search (bw2.ts) for
// the attacker, with its own condition.
// Agreed with the user (2026-12-13), every reading here: Hand Control's Supporter is played by the opponent (theirs: its
// draws, searches and Pokémon are theirs; not their Supporter for a turn) with every decision the attacker's, its play-time
// questions and any it leaves (PendingChoice.answeredBy), and only one the opponent could play by its own conditions can be
// chosen; Raid's 40 more is for an Accelgor
// that evolved from Shelmet this turn; Afterimage Strike's coin is flipped by its owner for each attack's damage during the
// opponent's next turn (attacks.ts); Tag Team Spark counts the Energy provided on every Magmortar the player has in play;
// Positive Hand's basic Energy card is the player's pick, and the 2 cards are drawn only once one is discarded; Negative
// Discard takes up to 2 (as Energy Retrieval); Sinister Suggestion makes all of the opponent's coins tails during their next
// turn (as Slap of Misfortune); Bad-Influence Evolution keeps evolving's usual limits (not on the first turn, nor on a Pokémon
// played this turn) and needs a Darkness Pokémon on the Bench; Chew Up's Special Energy is any Special Energy card;
// Clobber's Item card is asked before the attack (whether to discard one), then the card is the player's pick when they
// differ; Rainbow Shower attaches as many basic Energy cards as the player likes, one at a time, to any of their Pokémon;
// Sand Sweep heals each of the player's Pokémon with any Energy attached, the attacker too; Safety Check looks at 1 Prize
// card; Held-Item Inspection's Item card (Pokémon Tools too) is the player's pick, shuffled into the opponent's deck.
import type { AttackEffect, ChoiceSpec } from '../attacks.js';
import { hasType, isBasicEnergy, lookupCard, namesMatch } from '../cards.js';
import { energyPool, isSpecialEnergy } from '../engine.js';
import { toDiscard, inPlayDef, pokemonName, sameCards } from '../status.js';
import { isItemCard } from '../trainers.js';
import { BW2, nurture } from './bw2.js';
import { inPlay, same } from './common.js';

const badInfluence = nurture('Bad-Influence Evolution', () => 'active');

export const XY3: Record<string, Record<string, AttackEffect>> = {
  // Accelgor – Raid: 40 more if it evolved from Shelmet this turn. Afterimage Strike: the opponent's attacks' damage to it next turn prevented on heads.
  'xy3-9': {
    Raid: {
      run(ctx) {
        const under = ctx.attacker.evolvedFrom.at(-1);
        const fresh = ctx.attacker.playedTurn === ctx.turn && !!under && namesMatch(lookupCard(ctx.state.cards, under.defId).name, 'Shelmet');
        ctx.hit(fresh ? 60 : 20);
      },
    },
    'Afterimage Strike': {
      run(ctx) {
        ctx.hit(40);
        (ctx.attacker.effects ??= {}).afterimage = ctx.turn + 1;
        ctx.log(`During your opponent's next turn, a coin is flipped for any damage done to ${ctx.attackerDef.name} by attacks: heads, it's prevented.`);
      },
    },
  },
  // Electivire – Tag Team Spark: 20 more for each Energy attached to the player's Magmortar.
  'xy3-30': {
    'Tag Team Spark': {
      run(ctx) {
        const energy = inPlay(ctx.me).filter((p) => namesMatch(inPlayDef(ctx.state.cards, p).name, 'Magmortar')).reduce((n, p) => n + energyPool(p, ctx.state.cards).length, 0);
        ctx.hit(20 + 20 * energy);
      },
    },
  },
  // Plusle – Positive Hand: a basic Energy card from the hand discarded; if one is, 2 cards drawn.
  'xy3-31': {
    'Positive Hand': {
      run(ctx) {
        if (!ctx.me.hand.some((c) => isBasicEnergy(lookupCard(ctx.state.cards, c.defId)))) return ctx.log('Positive Hand: you have no basic Energy card in your hand.');
        ctx.pend({ kind: 'discardFromHand', source: 'Positive Hand', count: 1, only: 'basicEnergy', drawEach: 2 });
      },
    },
  },
  // Minun – Negative Discard: 2 basic Energy cards from the discard pile into the hand.
  'xy3-32': {
    'Negative Discard': {
      run(ctx) {
        if (!ctx.me.discard.some((c) => isBasicEnergy(lookupCard(ctx.state.cards, c.defId)))) return ctx.log('Negative Discard: you have no basic Energy cards in your discard pile.');
        ctx.pend({ kind: 'discardToHand', source: 'Negative Discard', count: 2, filter: 'basicEnergy' });
      },
    },
  },
  // Drowzee – Sinister Suggestion: the opponent's coins are all tails during their next turn.
  'xy3-35': {
    'Sinister Suggestion': {
      run(ctx) {
        ctx.opp.tailsUntil = ctx.turn + 1;
        ctx.log("Sinister Suggestion: your opponent's coin flips are all tails next turn.", ctx.opp.id);
      },
    },
  },
  // Hypno – Hand Control: the opponent's hand shown; a Supporter in it the player may choose is played by the opponent, the player making its decisions.
  'xy3-36': {
    'Hand Control': { run: (ctx) => void (ctx.opp.hand.length ? ctx.pend({ kind: 'handControl', source: 'Hand Control' }) : ctx.log("Hand Control: your opponent's hand is empty.")) },
  },
  // Gothorita – Fortunate Eye: as Watcheck (Emerging Powers' Watchog).
  'xy3-40': { 'Fortunate Eye': same(() => BW2['bw2-79']?.Watcheck) },
  // Pancham – Bad-Influence Evolution: with a Darkness Pokémon on the Bench, a card that evolves from it from the deck onto it.
  'xy3-59': {
    'Bad-Influence Evolution': {
      run(ctx) {
        if (!ctx.me.bench.some((p) => p && hasType(inPlayDef(ctx.state.cards, p), 'darkness'))) return ctx.log('Bad-Influence Evolution: you have no Darkness Pokémon on your Bench.');
        badInfluence.run!(ctx);
      },
    },
  },
  // Tyrantrum – Chew Up: 90 more if the opponent's Active Pokémon has a Special Energy card attached.
  'xy3-62': { 'Chew Up': { run: (ctx) => void ctx.hit(ctx.defender.energy.some((e) => isSpecialEnergy(ctx.state.cards, e)) ? 150 : 60) } },
  // Hawlucha – Flying Press: nothing unless the opponent's Active Pokémon is a Pokémon-EX.
  'xy3-63': {
    'Flying Press': {
      run(ctx) {
        if (!ctx.defenderDef.pokemonEX) return ctx.log('Flying Press did nothing.');
        ctx.hit(60);
      },
    },
  },
  // Pangoro – Clobber: an Item card may be discarded from the hand for 40 more.
  'xy3-68': {
    Clobber: {
      choices: (s): ChoiceSpec[] => ((s.ownHand ?? []).some((c) => isItemCard(s.cards, c)) ? [{ kind: 'boost', options: [true, false], prompt: 'Clobber: discard an Item card from your hand for 40 more damage?' }] : []),
      run(ctx) {
        const items = ctx.me.hand.filter((c) => isItemCard(ctx.state.cards, c));
        const discards = !!ctx.choices.boost && items.length > 0;
        ctx.hit(discards ? 70 : 30);
        if (!discards) return;
        if (items.length === 1 || sameCards(ctx.state.cards, items)) {
          const card = items[0]!;
          ctx.me.hand = ctx.me.hand.filter((c) => c !== card);
          toDiscard(ctx.me, card);
          ctx.log(`Discarded ${lookupCard(ctx.state.cards, card.defId).name} from the hand.`);
        } else ctx.pend({ kind: 'discardFromHand', source: 'Clobber', count: 1, only: 'item' });
      },
    },
  },
  // Flygon – Rainbow Shower: any number of basic Energy cards from the hand to the player's Pokémon. Sand Sweep: 30 healed from each with Energy attached.
  'xy3-76': {
    'Rainbow Shower': {
      run(ctx) {
        const n = ctx.me.hand.filter((c) => isBasicEnergy(lookupCard(ctx.state.cards, c.defId))).length;
        if (!n) return ctx.log('Rainbow Shower: you have no basic Energy cards in your hand.');
        ctx.pend({ kind: 'attachFromHand', source: 'Rainbow Shower', count: n, basic: true, anyTarget: true });
      },
    },
    'Sand Sweep': {
      run(ctx) {
        ctx.hit(70);
        for (const p of inPlay(ctx.me)) {
          if (!p.energy.length || !p.damage) continue;
          const healed = Math.min(30, p.damage);
          p.damage -= healed;
          ctx.log(`Sand Sweep healed ${healed} damage from ${pokemonName(ctx.state, p)}.`);
        }
      },
    },
  },
  // Patrat – Safety Check: look at 1 of the player's Prize cards.
  'xy3-84': { 'Safety Check': { run: (ctx) => void (ctx.me.prizes.length && ctx.pend({ kind: 'lookOppDeck', source: 'Safety Check', count: 1, own: true, prizes: true })) } },
  // Watchog – Held-Item Inspection: the opponent's hand shown, an Item card in it shuffled into their deck.
  'xy3-85': {
    'Held-Item Inspection': { run: (ctx) => void (ctx.opp.hand.length ? ctx.pend({ kind: 'oppHandTrainer', source: 'Held-Item Inspection', filter: 'item' }) : ctx.log("Your opponent's hand is empty.")) },
  },
};
