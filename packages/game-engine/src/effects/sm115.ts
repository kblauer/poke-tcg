// Hidden Fates (sm115) attack effects, by card id and attack name: the ones the shared wordings (ex-templates.ts, read through
// smWording) and the word-for-word reprints (bw-reprints.ts) don't play. Charizard-GX, Gyarados-GX and Raichu-GX reprint the SM
// Black Star Promos SM211, SM212 and SM213 word for word and are keyed on the promos, their first prints; Moltres & Zapdos &
// Articuno-GX is the promo SM210 too (its cost printed in another order, so the generator keeps them apart): both keyed here.
// Plain GX attacks (Guillotine-GX, Flare Blitz-GX, Hyper Beam-GX, Spark Ball-GX), whose only text is the GX rule's reminder, do
// their damage (as Ultra Uppercut-GX). From older cards: Panic plays as Tantrum, Mudslide as Hydro Shot (an amount of Fighting
// Energy, the user's Gen 6 ruling), Psycrush-GX as Queen's Haze-GX after its damage, Lovely Star-GX as Tapu Wilderness-GX,
// Happy Mime as Dual Draw with 1.
// From the text (to confirm with the user): Star Stream attaches 2 Water Energy cards (basic or Special; all there are with
// fewer) to one of the player's Pokémon picked before the attack; Hurricane Call's Lightning Energy cards (basic or Special) go
// each to a Pokémon-GX or Pokémon-EX of the player's clicked after it, nothing searched with none in play; Rocket Tail reads a
// card named Jessie & James in the discard pile; Sky Legends-GX's 110 goes to 3 of the opponent's Pokémon picked before the
// attack (all there are with fewer), Weakness and Resistance for the Active one only, its bonus read before the Pokémon leaves;
// the damage is done first, then the Pokémon and its cards are shuffled into the deck (the attack's damage needs its attacker,
// as Bye-Bye Heal's).
// The CPUs' GX rules (mine, to confirm): Sky Legends-GX only with its bonus; the others do damage (the usual GX rule, gxWorthIt).
import type { AttackEffect, ChoiceSpec } from '../attacks.js';
import { isPokemonGX, lookupCard } from '../cards.js';
import { shuffleSelf } from './bw5.js';
import { activeStadium, inPlayDef } from '../status.js';
import { benchedSlots, damageChosen, energyCardOf, inPlay, opponentTargets } from './common.js';
import { discardAllDefenderEnergy } from './sm3.js';
import { tagBonus } from './sm9.js';

/** A GX attack with no text but its reminder: its damage. */
const plain = (damage: number): AttackEffect => ({ run: (ctx) => void ctx.hit(damage) });

/** Sky Legends-GX's bonus: 1 extra Fire, Water and Lightning Energy. */
const SKY_EXTRA = ['fire', 'water', 'lightning'] as const;

// Moltres & Zapdos & Articuno-GX – Sky Legends-GX: it and its cards shuffled into the deck; with the extra Energy, 110 to 3 of the opponent's Pokémon.
const SKY_LEGENDS: Record<string, AttackEffect> = {
  'Sky Legends-GX': {
    cpuGX: (s) => tagBonus(s.cards, s.attacker, 'Sky Legends-GX', [...SKY_EXTRA], s.stadium),
    choices: (s): ChoiceSpec[] =>
      tagBonus(s.cards, s.attacker, 'Sky Legends-GX', [...SKY_EXTRA], s.stadium) ? [{ kind: 'opponentBenchMany', count: 3, options: [-1, ...benchedSlots(s.opponentBench)], prompt: "Sky Legends-GX: choose 3 of your opponent's Pokémon to do 110 damage to each" }] : [],
    run(ctx) {
      if (tagBonus(ctx.state.cards, ctx.attacker, 'Sky Legends-GX', [...SKY_EXTRA], activeStadium(ctx.state)?.card)) {
        const picked = [...new Set(ctx.choices.benchSlots ?? [])];
        const all = [-1, ...benchedSlots(ctx.opp.bench)];
        // 3 of them, or all there are with fewer.
        for (const slot of picked.length ? picked : all.slice(0, 3)) {
          if (slot === -1) ctx.hit(110);
          else ctx.damageBenched(ctx.opp, slot, 110);
        }
      }
      ctx.after(() => shuffleSelf(ctx));
    },
  },
};

export const SM115: Record<string, Record<string, AttackEffect>> = {
  // Pinsir-GX – Guillotine-GX.
  'sm115-6': { 'Guillotine-GX': plain(160) },
  // Charizard-GX (SM211), Gyarados-GX (SM212), Raichu-GX (SM213): their GX attacks.
  'smp-SM211': { 'Flare Blitz-GX': plain(300) },
  'smp-SM212': { 'Hyper Beam-GX': plain(240) },
  'smp-SM213': { 'Spark Ball-GX': plain(200) },
  // Starmie-GX – Star Stream: 2 Water Energy cards from the discard pile to one of the player's Pokémon.
  'sm115-14': {
    'Star Stream': {
      choices: (s): ChoiceSpec[] => [{ kind: 'ownPokemon', options: [...(s.attacker ? (['active'] as const) : []), ...benchedSlots(s.ownBench)], prompt: 'Star Stream: attach 2 Water Energy cards from your discard pile to which of your Pokémon?' }],
      run(ctx) {
        ctx.hit(40);
        const n = ctx.me.discard.filter((c) => lookupCard(ctx.state.cards, c.defId).kind === 'energy' && energyCardOf(ctx.state.cards, c, 'water')).length;
        const target = ctx.choices.ownTarget ?? 'active';
        if (n && (target === 'active' || ctx.me.bench[target])) ctx.pend({ kind: 'attachFromDiscard', source: 'Star Stream', count: Math.min(2, n), target, type: 'water', typedCards: true });
      },
    },
  },
  // Zapdos – Hurricane Call: 4 coins, a Lightning Energy card from the deck for each heads, each to a Pokémon-GX or -EX.
  'sm115-24': {
    'Hurricane Call': {
      run(ctx) {
        const heads = ctx.flips(4);
        const gxOrEX = inPlay(ctx.me).some((p) => isPokemonGX(inPlayDef(ctx.state.cards, p)) || !!inPlayDef(ctx.state.cards, p).pokemonEX);
        if (!heads || !gxOrEX || !ctx.me.deck.length) return ctx.log('Hurricane Call did nothing.');
        ctx.pend({ kind: 'pickFromDeck', source: 'Hurricane Call', filter: 'typedEnergy', type: 'lightning', count: heads, optional: true, attach: true, attachOnly: { gxOrEX: true } });
      },
    },
  },
  // Arbok – Rocket Tail: 80 more with Jessie & James in the discard pile.
  'sm115-27': { 'Rocket Tail': { run: (ctx) => void ctx.hit(ctx.me.discard.some((c) => lookupCard(ctx.state.cards, c.defId).name === 'Jessie & James') ? 130 : 50) } },
  // Mewtwo-GX – Psycrush-GX: 120, then every Energy card on the opponent's Active Pokémon discarded.
  'sm115-31': {
    'Psycrush-GX': {
      run(ctx) {
        ctx.hit(120);
        discardAllDefenderEnergy(ctx);
      },
    },
  },
  // Graveler – Mudslide: 2 Fighting Energy discarded, 80 to 1 of the opponent's Pokémon.
  'sm115-34': {
    Mudslide: {
      discard: { count: 2, type: 'fighting', amount: true },
      choices: (s) => opponentTargets(s, "Mudslide: choose one of your opponent's Pokémon to do 80 damage to"),
      run: (ctx) => damageChosen(ctx, ctx.choices.oppTarget ?? 'active', 80),
    },
  },
  // Wigglytuff-GX – Lovely Star-GX: 130, all its damage healed.
  'sm115-42': {
    'Lovely Star-GX': {
      run(ctx) {
        ctx.hit(130);
        ctx.heal('all');
      },
    },
  },
  // Mr. Mime – Happy Mime: each player draws a card.
  'sm115-43': {
    'Happy Mime': {
      run(ctx) {
        ctx.draw(1);
        const drawn = ctx.opp.deck.splice(0, 1);
        ctx.opp.hand.push(...drawn);
        ctx.log(`Drew ${drawn.length} card${drawn.length === 1 ? '' : 's'}.`, ctx.opp.id);
      },
    },
  },
  'sm115-44': SKY_LEGENDS,
  'smp-SM210': SKY_LEGENDS,
};
