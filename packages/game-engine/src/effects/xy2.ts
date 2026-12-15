// Flashfire (xy2) attack effects, by card id and attack name: the ones the shared wordings (ex-templates.ts, XY_TEMPLATES)
// and the word-for-word reprints (bw-reprints.ts) don't play. Charizard-EX (xy2-11, xy2-100) reprints the XY Black Star
// Promo XY29 word for word, so its Stoke is keyed on that first print (`xyp-XY29`). Scorching Fang and Ear Influence are
// worded as Fire Slash (Dark Explorers' Flareon) and Moon's Invite (Triumphant's Darkrai & Cresselia LEGEND), and play the same.
// From the text: Quiver Dance's basic Energy card isn't optional (the 40 healed only once one is attached); Stoke's are up to
// 3, the player's picks; Exciting Shake's 6 coins are for its own Prickly Needles during the player's next turn only;
// Heart Wink stops the draw at the beginning of the opponent's next turn; Rescue shuffles up to 3 Pokémon back (as Rescue
// String: the player may stop sooner); Electricounter counts the Prize cards the opponent has taken; Pain Pellets puts as
// many damage counters as the attacker has, at the attack's start, on 1 of the opponent's Pokémon (none on one the attack can't
// affect); Rock Rush's Fighting Energy cards are basic or Special (energyCardOf), asked how many before the attack and which
// after it when they differ (as Chuck); Flash Claw's card is the opponent's pick; Chip Off discards at random; Wonder Blast's
// "Fairy Energy attached" is Energy providing Fairy (Rainbow Energy too, as XY's readings); Powerful Friends looks for a
// Stage 2 Pokémon on the Bench (a Pokémon BREAK or Mega Evolution isn't one); Parabolic Charge's cards are any Energy cards.
import type { AttackEffect, ChoiceSpec } from '../attacks.js';
import { isPokemonCard, lookupCard, type CardLibrary } from '../cards.js';
import { counts, energyPool, PRIZE_COUNT, type CardInstance } from '../engine.js';
import { toDiscard, inPlayDef, sameCards } from '../status.js';
import { BW5 } from './bw5.js';
import { energyCardOf, opponentTargets, same } from './common.js';
import { discardAtRandom } from './ex1.js';
import { putCounters } from './ex2.js';
import { HGSS4 } from './hgss4.js';

/** The Fighting Energy cards in a hand (Rock Rush). */
const fightingIn = (cards: CardLibrary, hand: CardInstance[]) => hand.filter((c) => lookupCard(cards, c.defId).kind === 'energy' && energyCardOf(cards, c, 'fighting'));

export const XY2: Record<string, Record<string, AttackEffect>> = {
  // Butterfree – Quiver Dance: a basic Energy card from the deck onto it; if one is, 40 healed from it.
  'xy2-3': {
    'Quiver Dance': { run: (ctx) => void (ctx.me.deck.length && ctx.pend({ kind: 'pickFromDeck', source: 'Quiver Dance', filter: 'basicEnergy', attachToActive: true, thenHeal: 40 })) },
  },
  // Shiftry – Deranged Dance: 20 for each Benched Pokémon, both players'.
  'xy2-7': {
    'Deranged Dance': { run: (ctx) => void ctx.hit(20 * [...ctx.me.bench, ...ctx.opp.bench].filter(Boolean).length) },
  },
  // Maractus – Exciting Shake: 6 coins for its Prickly Needles next turn. Prickly Needles: 30 for each heads of 2 coins (or 6).
  'xy2-10': {
    'Exciting Shake': {
      run(ctx) {
        (ctx.attacker.effects ??= {}).excitingShake = ctx.turn + 2;
        ctx.log(`${ctx.attackerDef.name}'s Prickly Needles flips 6 coins during your next turn.`);
      },
    },
    'Prickly Needles': { run: (ctx) => void ctx.hit(30 * ctx.flips(ctx.attacker.effects?.excitingShake !== undefined && ctx.attacker.effects.excitingShake >= ctx.turn ? 6 : 2)) },
  },
  // Charizard-EX (XY29, reprinted as xy2-11 and xy2-100) – Stoke: heads, up to 3 basic Energy cards from the deck onto it.
  'xyp-XY29': {
    Stoke: {
      run(ctx) {
        if (!ctx.flip()) return ctx.log('Stoke did nothing.');
        if (ctx.me.deck.length) ctx.pend({ kind: 'pickFromDeck', source: 'Stoke', filter: 'basicEnergy', count: 3, optional: true, attachToActive: true });
      },
    },
  },
  // Pyroar – Scorching Fang: as Fire Slash (Dark Explorers' Flareon).
  'xy2-20': { 'Scorching Fang': same(() => BW5['bw5-12']?.['Fire Slash']) },
  // Luvdisc – Heart Wink: heads, the opponent draws no card at the beginning of their next turn.
  'xy2-27': {
    'Heart Wink': {
      run(ctx) {
        if (!ctx.flip()) return ctx.log('Heart Wink did nothing.');
        ctx.opp.noDrawTurn = ctx.turn + 1;
        ctx.log("Your opponent can't draw a card at the beginning of their next turn.", ctx.opp.id);
      },
    },
  },
  // Floatzel – Rescue: up to 3 Pokémon from the discard pile shuffled into the deck.
  'xy2-29': {
    Rescue: {
      run(ctx) {
        if (ctx.me.discard.some((c) => isPokemonCard(lookupCard(ctx.state.cards, c.defId)))) ctx.pend({ kind: 'discardToDeck', source: 'Rescue', count: 3, of: 3 });
      },
    },
  },
  // Luxio – Electricounter: 40 for each Prize card the opponent has taken.
  'xy2-33': { Electricounter: { run: (ctx) => void ctx.hit(40 * Math.max(0, PRIZE_COUNT - ctx.opp.prizes.length)) } },
  // Heliolisk – Parabolic Charge: up to 2 Energy cards from the deck into the hand, shown.
  'xy2-37': {
    'Parabolic Charge': { run: (ctx) => void (ctx.me.deck.length && ctx.pend({ kind: 'pickFromDeck', source: 'Parabolic Charge', filter: 'energy', count: 2, reveal: true, optional: true })) },
  },
  // Dusknoir – Pain Pellets: as many damage counters as it has on 1 of the opponent's Pokémon.
  'xy2-40': {
    'Pain Pellets': {
      choices: (s): ChoiceSpec[] => (s.attacker.damage ? opponentTargets(s, "Choose one of your opponent's Pokémon to put damage counters on") : []),
      run(ctx) {
        const n = Math.floor(ctx.attacker.damage / 10);
        const target = ctx.choices.oppTarget ?? 'active';
        const p = target === 'active' ? ctx.opp.active : ctx.opp.bench[target];
        if (p) putCounters(ctx, ctx.opp, p, n);
      },
    },
  },
  // Meowstic – Ear Influence: as Moon's Invite (Triumphant's Darkrai & Cresselia LEGEND).
  'xy2-43': { 'Ear Influence': same(() => HGSS4['hgss4-99']?.["Moon's Invite"]) },
  // Barbaracle – Rock Rush: any number of Fighting Energy cards from the hand discarded, 30 for each.
  'xy2-49': {
    'Rock Rush': {
      choices(s): ChoiceSpec[] {
        const n = fightingIn(s.cards, s.ownHand ?? []).length;
        return n ? [{ kind: 'amount', options: Array.from({ length: n + 1 }, (_, i) => n - i), prompt: 'Rock Rush: how many Fighting Energy cards do you discard from your hand (30 damage each)?' }] : [];
      },
      run(ctx) {
        const fighting = fightingIn(ctx.state.cards, ctx.me.hand);
        const n = Math.min(ctx.choices.amount ?? 0, fighting.length);
        ctx.hit(30 * n);
        if (!n) return;
        if (n === fighting.length || sameCards(ctx.state.cards, fighting)) {
          const gone = fighting.slice(0, n);
          ctx.me.hand = ctx.me.hand.filter((c) => !gone.includes(c));
          toDiscard(ctx.me, ...gone);
          ctx.log(`Discarded ${gone.map((c) => lookupCard(ctx.state.cards, c.defId).name).join(', ')} from the hand.`);
        } else ctx.pend({ kind: 'discardFromHand', source: 'Rock Rush', count: n, energyOnly: true, energyType: 'fighting' });
      },
    },
  },
  // Sneasel – Flash Claw: the opponent discards a card of their choice from their hand.
  'xy2-50': { 'Flash Claw': { run: (ctx) => void (ctx.opp.hand.length && ctx.opponentChooses({ kind: 'discardFromHand', source: 'Flash Claw', count: 1 })) } },
  // Durant – Chip Off: cards from the opponent's hand discarded at random until they have 4.
  'xy2-61': {
    'Chip Off': {
      run(ctx) {
        if (ctx.opp.hand.length <= 4) return ctx.log('Chip Off did nothing.');
        while (ctx.opp.hand.length > 4 && !ctx.handGuarded()) discardAtRandom(ctx);
      },
    },
  },
  // Carbink – Wonder Blast: 20 more for each Fairy Energy attached to it.
  'xy2-68': { 'Wonder Blast': { run: (ctx) => void ctx.hit(40 + 20 * energyPool(ctx.attacker, ctx.state.cards).filter((e) => counts(e, 'fairy')).length) } },
  // Furret – Buried Treasure Hunt: 2 of the top 4 cards of the deck into the hand, the rest discarded.
  'xy2-82': {
    'Buried Treasure Hunt': {
      run(ctx) {
        const looked = ctx.me.deck.slice(0, 4).map((c) => c.uid);
        if (looked.length) ctx.pend({ kind: 'pickFromTop', source: 'Buried Treasure Hunt', looked, take: Math.min(2, looked.length) });
      },
    },
  },
  // Miltank – Powerful Friends: 70 more with a Stage 2 Pokémon on the Bench.
  'xy2-83': {
    'Powerful Friends': { run: (ctx) => void ctx.hit(ctx.me.bench.some((p) => p && inPlayDef(ctx.state.cards, p).stage === 'stage2') ? 80 : 10) },
  },
};

