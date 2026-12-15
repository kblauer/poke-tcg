// Crimson Invasion (sm4) Trainer cards, by card id: the ones that aren't word-for-word reprints (bw-reprints.ts: the full art
// Gladion and Lusamine play as sm4's own). Gladion and Lusamine are Supporters; Dashing Pouch, Fighting Memory and Psychic
// Memory are Pokémon Tools read where they apply (Dashing Pouch in RETREAT, the Memories in inPlayDef by name, for every
// Memory card); Devoured Field and Sea of Nothingness are Stadiums read where they apply (attacks.ts, beside Fighting Stadium;
// status.ts's clearOnLeavingActive, evolvedHook and removeTopEvolution). Olivia (sm4-111) and Wishful Baton (sm4-121) reprint
// Burning Shadows' cards word for word and play as them (bw-reprints.ts). Counter Energy is the engine's (`countered`, dropBoostEnergy and energyPool).
// From the text: Counter Catcher is Pokémon Catcher with no coin, as Lysandre (Ω Barrier keeps it off), playable only while the
// player has more Prize cards left; the secret rare (sm4-120, whose text TCGdex leaves out) plays as it. Gladion's Prize card
// is any of the face-down ones (the player's pick, looking at them), then the Gladion card goes from the discard pile into the
// Prize cards, all of them shuffled and face down; played any other way than from the hand (copied by another card), it does
// nothing; it can't be played with no Prize cards. Lusamine takes exactly 2 (all there are with fewer), any mix of Supporter
// and Stadium cards, and can't be played with none. Peeking Red Card shows the opponent's hand (logged and in the question) and
// the player decides; the opponent draws as many cards as they shuffled in. Dashing Pouch returns every Energy card discarded
// to retreat, a Special Energy card too; Sea of Nothingness keeps Special Conditions through evolving (from the hand or the
// deck) and devolving, both players'; Devoured Field's 10 more is for the attacks of any Darkness or Dragon Pokémon, to the
// opponent's Active Pokémon, before Weakness and Resistance.
import { lookupCard } from '../cards.js';
import { omegaBarrier } from '../status.js';
import type { TrainerEffect } from '../trainers.js';
import { BASE1_TRAINERS } from './base1-trainers.js';
import { trainerEffect } from './index.js';
import { tool } from './neo1-trainers.js';

const gust = BASE1_TRAINERS['base1-93']!;

/** Counter Catcher: one of the opponent's Benched Pokémon switched in, only while the player has more Prize cards left. */
const counterCatcher: TrainerEffect = {
  ...gust,
  blocked: (s) =>
    s.prizes && s.prizes.me <= s.prizes.opp
      ? 'You can play Counter Catcher only if you have more Prize cards remaining than your opponent'
      : omegaBarrier(s.cards, s.opp.active)
        ? "Ω Barrier: Counter Catcher can't switch your opponent's Active Pokémon"
        : (gust.blocked?.(s) ?? null),
};

export const SM4_TRAINERS: Record<string, TrainerEffect> = {
  // Counter Catcher, and its secret rare.
  'sm4-91': counterCatcher,
  'sm4-120': counterCatcher,
  // Dashing Pouch: the Energy discarded for its Pokémon's Retreat Cost goes into the hand (RETREAT).
  'sm4-92': tool('Dashing Pouch'),
  // Devoured Field (Stadium): Darkness and Dragon Pokémon's attacks do 10 more to the opponent's Active Pokémon (attacks.ts).
  'sm4-93': { stadium: true },
  // Fighting Memory, Psychic Memory: the Silvally-GX it's attached to is a Fighting, Psychic Pokémon (inPlayDef).
  'sm4-94': tool('Fighting Memory'),
  'sm4-98': tool('Psychic Memory'),
  // Gladion (Supporter): one of the face-down Prize cards into the hand, then the Gladion shuffled into the Prize cards.
  'sm4-95': {
    supporter: true,
    blocked: (s) => (s.prizes?.me === 0 ? 'You have no Prize cards' : null),
    play(ctx) {
      // Played from the hand, the card is no longer in any pile; copied by another card, it is, and it does nothing.
      const zones = [ctx.me.hand, ctx.me.discard, ctx.me.prizes, ctx.me.deck, ctx.opp.hand, ctx.opp.discard];
      if (zones.some((pile) => pile.some((c) => c.uid === ctx.card.uid))) return ctx.log('Gladion: not played from the hand, it does nothing.');
      ctx.pend({ kind: 'gladion', source: 'Gladion', cardUid: ctx.card.uid });
    },
  },
  // Lusamine (Supporter): 2 Supporter and/or Stadium cards from the discard pile into the hand.
  'sm4-96': {
    supporter: true,
    blocked: (s) => (s.me.discard.some((c) => c.uid !== s.card.uid && isSupporterOrStadium(c.defId)) ? null : 'You have no Supporter or Stadium cards in your discard pile'),
    play: (ctx) => ctx.pend({ kind: 'discardToHand', source: 'Lusamine', count: 2, filter: 'supporterOrStadium', exact: true, excludeUid: ctx.card.uid }),
  },
  // Peeking Red Card: the opponent's hand shown; the player may have them shuffle it into their deck and draw as many.
  'sm4-97': {
    play(ctx) {
      ctx.log(`Peeking Red Card: your opponent's hand is ${ctx.opp.hand.map((c) => lookupCard(ctx.state.cards, c.defId).name).join(', ') || 'empty'}.`);
      ctx.pend({ kind: 'redCard', source: 'Peeking Red Card' });
    },
  },
  // Sea of Nothingness (Stadium): Special Conditions stay when Pokémon evolve or devolve (status.ts).
  'sm4-99': { stadium: true },
};

/** A Supporter or Stadium card (Lusamine). */
function isSupporterOrStadium(defId: string) {
  const effect = trainerEffect(defId);
  return !!effect?.supporter || !!effect?.stadium;
}
