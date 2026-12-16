// Flashfire (xy2) Trainer cards, by card id: the ones that aren't word-for-word reprints (bw-reprints.ts; Blacksmith xy2-88a
// and the full art Lysandre, Pokémon Center Lady and Pokémon Fan Club play as these). Blacksmith, Lysandre, Pokémon Center
// Lady and Pokémon Fan Club are Supporters; Protection Cube is a Pokémon Tool read where it applies (attacks.ts) and Magnetic
// Storm a Stadium (attacks.ts' Resistance); the rest are Items. Lysandre is Gust of Wind (Base Set) as a Supporter.
// From the text: Blacksmith's 2 Fire Energy cards are basic ones (as many as there are, up to 2), all to the one Fire Pokémon
// picked; Fiery Torch's Fire Energy card is basic or Special (energyCardOf); Lysandre can't be played while the opponent's
// Active Pokémon has Ω Barrier (the user's, 2026-12-13: it can't switch it); Pal Pad and Sacred Ash shuffle up to 2 Supporter
// cards and up to 5 Pokémon back (as Super Rod: the player may stop sooner); Pokémon Center Lady needs a Pokémon with damage
// counters or a Special Condition; Protection Cube prevents the damage its Pokémon's own attacks do to it (recoil), not
// Confusion's; Startling Megaphone discards every Pokémon Tool on the opponent's Pokémon but those Ω Barrier or Legendary Body
// keeps it off, and nothing while Bright Veil keeps Item cards off them; Trick Shovel's player picks the deck, then sees its top
// card and discards it or leaves it (trickShovel).
import { hasType, isBasicEnergy, lookupCard } from '../cards.js';
import { discardTool, isEnergyCardOf, heldTool, heldTools, type InPlayPokemon } from '../engine.js';
import { itemVeiled, pokemonAt, trainerProof } from '../powers.js';
import { toDiscard, clearSpecialConditions, hasSpecialCondition, inPlayDef, omegaBarrier, pokemonName } from '../status.js';
import { targetsOf, type TrainerEffect, type TrainerSituation } from '../trainers.js';
import { BASE1_TRAINERS } from './base1-trainers.js';
import { energyCardOf } from './common.js';
import { trainerEffect } from './index.js';
import { tool } from './neo1-trainers.js';

/** The player's Fire Pokémon (Blacksmith). */
const firePokemon = (s: TrainerSituation) => targetsOf(s.me).filter((t) => hasType(inPlayDef(s.cards, pokemonAt(s.me, t)!), 'fire'));

/** The Fire Energy cards in the hand (Fiery Torch). */
const fireInHand = (s: TrainerSituation) => s.me.hand.filter((c) => c.uid !== s.card.uid && lookupCard(s.cards, c.defId).kind === 'energy' && energyCardOf(s.cards, c, 'fire'));

/** The player's Pokémon Pokémon Center Lady can help: with damage counters or a Special Condition. */
const ladyTargets = (s: TrainerSituation) => targetsOf(s.me).filter((t) => pokemonAt(s.me, t)!.damage > 0 || hasSpecialCondition(pokemonAt(s.me, t)!));

/** The opponent's Pokémon whose Pokémon Tool Startling Megaphone discards. */
const megaphoned = (s: Pick<TrainerSituation, 'me' | 'opp' | 'cards'>) =>
  itemVeiled(s.opp, [s.opp, s.me], s.cards)
    ? []
    : [s.opp.active, ...s.opp.bench].filter((p): p is InPlayPokemon => !!p && !!heldTool(s.cards, p) && !omegaBarrier(s.cards, p) && !(s.opp.active === p && trainerProof(s.opp, [s.me, s.opp], s.cards)));

const gust = BASE1_TRAINERS['base1-93']!;

export const XY2_TRAINERS: Record<string, TrainerEffect> = {
  // Blacksmith (Supporter): 2 Fire Energy cards from the discard pile to 1 of the player's Fire Pokémon.
  'xy2-88': {
    supporter: true,
    blocked: (s) => (!firePokemon(s).length ? 'You have no Fire Pokémon' : s.me.discard.some((c) => isBasicEnergy(lookupCard(s.cards, c.defId)) && isEnergyCardOf(c, s.cards, 'fire')) ? null : 'You have no Fire Energy cards in your discard pile'),
    choices: (s) => [{ kind: 'pokemon', field: 'target', side: 'own', options: firePokemon(s), prompt: 'Choose a Fire Pokémon to attach 2 Fire Energy cards to' }],
    play: (ctx) => ctx.pend({ kind: 'attachFromDiscard', source: 'Blacksmith', count: 2, target: ctx.choices.target!, type: 'fire' }),
  },
  // Fiery Torch: a Fire Energy card from the hand discarded, then 2 cards drawn.
  'xy2-89': {
    blocked: (s) => (fireInHand(s).length ? null : 'You have no Fire Energy card in your hand to discard'),
    choices: (s) => [{ kind: 'cards', field: 'handUids', min: 1, max: 1, options: fireInHand(s), prompt: 'Choose a Fire Energy card to discard' }],
    play(ctx) {
      const gone = ctx.fromHand(ctx.me, ctx.choices.handUids ?? []);
      toDiscard(ctx.me, ...gone);
      ctx.log(`Discarded ${gone.map((c) => lookupCard(ctx.state.cards, c.defId).name).join(', ')}.`);
      ctx.draw(ctx.me, 2);
    },
  },
  // Lysandre (Supporter): one of the opponent's Benched Pokémon switched with their Active Pokémon, as Gust of Wind.
  'xy2-90': {
    ...gust,
    supporter: true,
    blocked: (s) => (omegaBarrier(s.cards, s.opp.active) ? "Ω Barrier: Lysandre can't switch your opponent's Active Pokémon" : (gust.blocked?.(s) ?? null)),
  },
  // Magnetic Storm (Stadium): no Pokémon in play has Resistance (attacks.ts).
  'xy2-91': { stadium: true },
  // Pal Pad: up to 2 Supporter cards from the discard pile shuffled into the deck.
  'xy2-92': {
    blocked: (s) => (s.me.discard.some((c) => lookupCard(s.cards, c.defId).kind === 'trainer' && !!trainerEffect(c.defId)?.supporter) ? null : 'You have no Supporter cards in your discard pile'),
    play: (ctx) => ctx.pend({ kind: 'discardToDeck', source: 'Pal Pad', count: 2, of: 2, filter: 'supporter' }),
  },
  // Pokémon Center Lady (Supporter): 60 damage healed and every Special Condition removed from 1 of the player's Pokémon.
  'xy2-93': {
    supporter: true,
    blocked: (s) => (ladyTargets(s).length ? null : 'None of your Pokémon have damage counters or Special Conditions'),
    choices: (s) => [{ kind: 'pokemon', field: 'target', side: 'own', options: ladyTargets(s), prompt: 'Choose a Pokémon to heal' }],
    play(ctx) {
      const p = pokemonAt(ctx.me, ctx.choices.target!);
      if (!p) return;
      const healed = Math.min(60, p.damage);
      p.damage -= healed;
      clearSpecialConditions(p);
      ctx.log(`Healed ${healed} damage from ${pokemonName(ctx.state, p)}; it has no Special Conditions.`);
    },
  },
  // Pokémon Fan Club (Supporter): up to 2 Basic Pokémon from the deck into the hand, shown.
  'xy2-94': {
    supporter: true,
    blocked: (s) => (s.deckCount ? null : 'Your deck is empty'),
    play: (ctx) => ctx.pend({ kind: 'pickFromDeck', source: 'Pokémon Fan Club', filter: 'basic', count: 2, reveal: true, optional: true }),
  },
  // Protection Cube: no damage to its Pokémon from the attacks it uses (attacks.ts).
  'xy2-95': tool('Protection Cube'),
  // Sacred Ash: up to 5 Pokémon from the discard pile shuffled into the deck.
  'xy2-96': {
    blocked: (s) => (s.me.discard.some((c) => lookupCard(s.cards, c.defId).kind === 'pokemon') ? null : 'You have no Pokémon in your discard pile'),
    play: (ctx) => ctx.pend({ kind: 'discardToDeck', source: 'Sacred Ash', count: 5, of: 5 }),
  },
  // Startling Megaphone: every Pokémon Tool card attached to the opponent's Pokémon discarded.
  'xy2-97': {
    blocked: (s) => (megaphoned(s).length ? null : "None of your opponent's Pokémon have a Pokémon Tool you can discard"),
    play(ctx) {
      for (const p of megaphoned({ me: ctx.me, opp: ctx.opp, cards: ctx.state.cards })) {
        // Every Pokémon Tool on it (θ Double: 2).
        for (const { tool, name } of heldTools(ctx.state.cards, p)) {
          discardTool(ctx.state, ctx.opp, p, tool.card.uid);
          ctx.log(`Discarded ${name} from ${pokemonName(ctx.state, p)}.`, ctx.opp.id);
        }
      }
    },
  },
  // Trick Shovel: the top card of either player's deck seen, then discarded or left on top (trickShovel).
  'xy2-98': {
    choices: (s) => [{ kind: 'pick', field: 'pick', options: [0, 1], labels: ['Your deck', "Your opponent's deck"], prompt: 'Trick Shovel: look at the top card of which deck?' }],
    play(ctx) {
      const owner = ctx.choices.pick === 1 ? ctx.opp : ctx.me;
      if (!owner.deck.length) return ctx.log('Trick Shovel: that deck is empty.');
      ctx.pend({ kind: 'trickShovel', source: 'Trick Shovel', deckOwner: owner.id });
    },
  },
};
