// Ancient Origins (xy7) Trainer cards and Special Energy, by card id: the ones that aren't word-for-word reprints (bw-reprints.ts;
// Level Ball, Lysandre, Steven, Energy Retrieval and Trainers' Mail play as their first prints, the second Hex Maniac as this).
// Ace Trainer and Hex Maniac are Supporters; Faded Town (betweenTurns, as Desert Ruins) and Forest of Giant Plants (evolveError)
// are Stadiums; the three Spirit Links are Spirit Links (`spiritLink`, megaEndsTurn) and Lucky Helmet (attacks.ts, as Rocky
// Helmet) a Pokémon Tool; the rest are Items. Dangerous Energy and Flash Energy provide Darkness and Lightning Energy
// (card-fixes.ts), go only on Pokémon of that type and are discarded from any other (`onlyType`, as Herbal Energy); their effects
// are attacks.ts' (Dangerous Energy as Rocky Helmet, Flash Energy's no Weakness).
// From the text, agreed with the user (2026-12-13): Ace Trainer's condition is the player's Prize cards left, more than the opponent's;
// Eco Arm and Energy Recycler shuffle 3 Pokémon Tool cards (Team Flare Hyper Gear too) and 5 basic Energy cards (all there are
// if fewer; the player may stop sooner, as the agreed "shuffle" picks) and need one in the discard pile; Faded Town's counters go
// on both players' Mega Evolution Pokémon (Primal Reversion too); Forest of Giant Plants lets a Grass Pokémon in play evolve (by
// its type now, Flare Effect's added types too) on the first turn or the turn it was played, the other limits kept; Hex Maniac
// stops every Ability (not the older Pokémon Powers, Poké-Powers or Poké-Bodies, nor Ancient Traits) until the end of the
// opponent's next turn; Lucky Helmet draws 2 whenever an attack damages its Active Pokémon (its effect working: Tool
// Concealment stops it); Paint Roller needs a Stadium in play, either player's; Dangerous Energy puts 2 counters for each such
// card on the Attacking Pokémon-EX (Mega Evolutions too) whenever its attack damages the Active Darkness Pokémon.
// The user's (2026-12-13), θ Double: "has no Pokémon Tool attached" means none, even on a θ Double Pokémon with room for a second:
// Team Flare Hyper Gear (Head Ringer, Jamming Net), Unown E and G's EQUIP, Switcheroo, Trick and Coordinate read it as printed.
import { isBasicEnergy, lookupCard } from '../cards.js';
import { retireStadium } from '../engine.js';
import { shuffle } from '../rng.js';
import type { EnergyEffect, TrainerEffect, TrainerSituation } from '../trainers.js';
import { trainerEffect } from './index.js';
import { tool } from './neo1-trainers.js';
import { typedEnergy } from './xy3-trainers.js';
import { spiritLink } from './xy6-trainers.js';

/** Eco Arm, Energy Recycler: the Pokémon Tool and basic Energy cards in the discard pile. */
const toolsInDiscard = (s: Pick<TrainerSituation, 'me'>) => s.me.discard.filter((c) => !!trainerEffect(c.defId)?.tool);
const basicInDiscard = (s: Pick<TrainerSituation, 'me' | 'cards'>) => s.me.discard.filter((c) => isBasicEnergy(lookupCard(s.cards, c.defId)));

export const XY7_TRAINERS: Record<string, TrainerEffect> = {
  // Ace Trainer (Supporter): with more Prize cards left than the opponent, each hand shuffled into the deck; 6 cards drawn, the opponent 3.
  'xy7-69': {
    supporter: true,
    blocked: (s) => (!s.prizes || s.prizes.me > s.prizes.opp ? null : 'You can play Ace Trainer only with more Prize cards left than your opponent'),
    play(ctx) {
      for (const [p, n] of [[ctx.me, 6], [ctx.opp, 3]] as const) {
        [p.deck, ctx.state.rngState] = shuffle([...p.deck, ...p.hand.splice(0)], ctx.state.rngState);
        ctx.log('Shuffled the hand into the deck.', p.id);
        ctx.draw(p, n);
      }
    },
  },
  // Ampharos Spirit Link, Sceptile Spirit Link, Tyranitar Spirit Link: becoming the Mega Pokémon doesn't end the turn.
  'xy7-70': spiritLink('Ampharos Spirit Link', 'M Ampharos-EX'),
  'xy7-80': spiritLink('Sceptile Spirit Link', 'M Sceptile-EX'),
  'xy7-81': spiritLink('Tyranitar Spirit Link', 'M Tyranitar-EX'),
  // Eco Arm: 3 Pokémon Tool cards from the discard pile shuffled into the deck.
  'xy7-71': {
    blocked: (s) => (toolsInDiscard(s).length ? null : 'No Pokémon Tool cards in your discard pile'),
    play: (ctx) => ctx.pend({ kind: 'discardToDeck', source: 'Eco Arm', count: 3, of: 3, filter: 'tool' }),
  },
  // Energy Recycler: 5 basic Energy cards from the discard pile shuffled into the deck.
  'xy7-72': {
    blocked: (s) => (basicInDiscard(s).length ? null : 'No basic Energy cards in your discard pile'),
    play: (ctx) => ctx.pend({ kind: 'discardToDeck', source: 'Energy Recycler', count: 5, of: 5, filter: 'basicEnergy' }),
  },
  // Faded Town (Stadium): between turns, 2 damage counters on each Mega Evolution Pokémon (betweenTurns).
  'xy7-73': { stadium: true },
  // Forest of Giant Plants (Stadium): Grass Pokémon may evolve on the first turn or the turn they were played (evolveError).
  'xy7-74': { stadium: true },
  // Hex Maniac (Supporter): no Abilities anywhere until the end of the opponent's next turn (garbotoxinStops, cardPowerError).
  'xy7-75': {
    supporter: true,
    play(ctx) {
      ctx.me.hexManiacTurn = ctx.turn + 1;
      ctx.log("Hex Maniac: no Pokémon has Abilities until the end of your opponent's next turn.");
    },
  },
  // Lucky Helmet: its Active Pokémon damaged by the opponent's attack, its player draws 2 cards (attacks.ts).
  'xy7-77': tool('Lucky Helmet'),
  // Paint Roller: the Stadium in play discarded, then a card drawn.
  'xy7-79': {
    blocked: (s) => (s.stadiumCard ? null : 'There is no Stadium card in play'),
    play(ctx) {
      retireStadium(ctx.state);
      ctx.draw(ctx.me, 1);
    },
  },
};

export const XY7_ENERGY: Record<string, EnergyEffect> = {
  // Dangerous Energy: Darkness Energy, for a Darkness Pokémon only; 2 counters on the Pokémon-EX whose attack damages it (attacks.ts).
  'xy7-82': typedEnergy('darkness', 'Dangerous Energy'),
  // Flash Energy: Lightning Energy, for a Lightning Pokémon only; no Weakness for it (attacks.ts).
  'xy7-83': typedEnergy('lightning', 'Flash Energy'),
};
