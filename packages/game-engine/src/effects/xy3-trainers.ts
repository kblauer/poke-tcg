// Furious Fists (xy3) Trainer cards and Special Energy, by card id: the ones that aren't word-for-word reprints (bw-reprints.ts;
// Energy Switch, Full Heal and Super Scoop Up, and the full art Battle Reporter, Fossil Researcher and Korrina, play as these).
// Battle Reporter, Fossil Researcher and Korrina are Supporters; Fighting Stadium, Mountain Ring and Training Center are
// Stadiums read where they apply (attacks.ts, refreshHideout); Focus Sash and Sparkling Robe are Pokémon Tools read where they
// apply (attacks.ts' fortitude, conditionFree and refreshHideout); the rest are Items. Jaw Fossil and Sail Fossil are Plume
// Fossil's (Next Destinies) for Tyrunt and Amaura. Herbal Energy and Strong Energy provide Grass and Fighting Energy
// (card-fixes.ts), go only on a Pokémon of that type and are discarded from any other (`onlyType`, refreshHideout).
// Agreed with the user (2026-12-13), every reading here: Battle Reporter draws nothing when the hand is already as big as the opponent's, and can still be played;
// Fighting Stadium's Defending Pokémon-EX is the opponent's Active one; Focus Sash works only against the opponent's attacks,
// on a Fighting Pokémon with no damage counters; Fossil Researcher finds up to 2, as the player likes (as many as the Bench
// has room for); Korrina finds a Fighting Pokémon, then an Item card (Pokémon Tools too), either may be missing; Maintenance's
// 2 cards are the player's pick; Mountain Ring prevents attack damage only, not damage counters; Sparkling Robe removes
// Special Conditions as it's attached and keeps new ones off; Tool Retriever takes 1 or 2 of the player's Pokémon Tool
// cards in one go; Training Center counts the stage printed (Stage 1 and Stage 2, not a Pokémon BREAK or Mega Evolution);
// Herbal Energy heals 30 only when attached from the hand to a Grass Pokémon with damage.
import { hasType, lookupCard, type EnergyType } from '../cards.js';
import { type InPlayPokemon } from '../engine.js';
import { shuffle } from '../rng.js';
import { addLog, openBenchSlot, pokemonName } from '../status.js';
import { type EnergyEffect, type TrainerEffect, type TrainerSituation } from '../trainers.js';
import { fossilItem } from './bw3-trainers.js';
import { tool } from './neo1-trainers.js';

/** The Pokémon Tool cards attached to the player's Pokémon (Tool Retriever). */
const ownTools = (s: Pick<TrainerSituation, 'me'>) => [s.me.active, ...s.me.bench].flatMap((p) => (p ? (p.attached ?? []).filter((a) => a.tool).map((a) => a.card) : []));

/** A Special Energy card that goes only on a Pokémon of `type` (Herbal Energy, Strong Energy). */
export const typedEnergy = (type: EnergyType, name: string, more: EnergyEffect = {}): EnergyEffect => ({
  ...more,
  onlyType: type,
  attachError: (pokemon) => (hasType(pokemon, type) ? null : `${name} can only be attached to ${type[0]!.toUpperCase()}${type.slice(1)} Pokémon`),
});

export const XY3_TRAINERS: Record<string, TrainerEffect> = {
  // Battle Reporter (Supporter): cards drawn until the player has as many in the hand as the opponent.
  'xy3-88': {
    supporter: true,
    play(ctx) {
      const hand = ctx.me.hand.filter((c) => c.uid !== ctx.card.uid).length;
      const n = Math.max(0, ctx.opp.hand.length - hand);
      if (!n) return ctx.log('Battle Reporter: you already have as many cards in your hand as your opponent.');
      ctx.draw(ctx.me, n);
    },
  },
  // Fighting Stadium (Stadium): Fighting Pokémon's attacks do 20 more to the Defending Pokémon-EX (attacks.ts).
  'xy3-90': { stadium: true },
  // Focus Sash: a Fighting Pokémon with full HP isn't Knocked Out by the opponent's attack; 10 HP left, Focus Sash discarded (attacks.ts).
  'xy3-91': tool('Focus Sash'),
  // Fossil Researcher (Supporter): up to 2 Amaura or Tyrunt from the deck onto the Bench.
  'xy3-92': {
    supporter: true,
    blocked: (s) => (!s.deckCount ? 'Your deck is empty' : openBenchSlot(s.me, s.cards, s.stadium) < 0 ? 'Your Bench is full' : null),
    play: (ctx) => ctx.pend({ kind: 'pickFromDeck', source: 'Fossil Researcher', filter: 'named', name: ['Amaura', 'Tyrunt'], toBench: true, count: 2, optional: true }),
  },
  // Jaw Fossil: Tyrunt from the bottom 7 cards onto the Bench.
  'xy3-94': fossilItem('Jaw Fossil', 'Tyrunt'),
  // Korrina (Supporter): a Fighting Pokémon and an Item card from the deck into the hand, shown.
  'xy3-95': {
    supporter: true,
    blocked: (s) => (s.deckCount ? null : 'Your deck is empty'),
    play(ctx) {
      ctx.pend({ kind: 'pickFromDeck', source: 'Korrina', filter: 'pokemonType', type: 'fighting', reveal: true, optional: true });
      (ctx.state.queuedChoices ??= []).push({ player: ctx.me.id, source: 'Korrina', kind: 'pickFromDeck', filter: 'item', reveal: true, optional: true });
    },
  },
  // Maintenance: 2 cards from the hand shuffled into the deck, then a card drawn.
  'xy3-96': {
    blocked: (s) => (s.me.hand.filter((c) => c.uid !== s.card.uid).length >= 2 ? null : 'You need 2 other cards in your hand'),
    choices: (s) => [{ kind: 'cards', field: 'handUids', min: 2, max: 2, options: s.me.hand.filter((c) => c.uid !== s.card.uid), prompt: 'Choose 2 cards to shuffle into your deck' }],
    play(ctx) {
      const back = ctx.fromHand(ctx.me, ctx.choices.handUids ?? []);
      ctx.me.deck.push(...back);
      [ctx.me.deck, ctx.state.rngState] = shuffle(ctx.me.deck, ctx.state.rngState);
      ctx.log(`Shuffled ${back.length} cards into the deck.`);
      ctx.draw(ctx.me, 1);
    },
  },
  // Mountain Ring (Stadium): no attack damage to Benched Pokémon, either player's (attacks.ts).
  'xy3-97': { stadium: true },
  // Sail Fossil: Amaura from the bottom 7 cards onto the Bench.
  'xy3-98': fossilItem('Sail Fossil', 'Amaura'),
  // Sparkling Robe: its Pokémon can't be affected by Special Conditions (conditionFree, refreshHideout).
  'xy3-99': tool('Sparkling Robe'),
  // Tool Retriever: up to 2 Pokémon Tool cards attached to the player's Pokémon back into the hand.
  'xy3-101': {
    blocked: (s) => (ownTools(s).length ? null : 'None of your Pokémon have a Pokémon Tool attached'),
    choices: (s) => [{ kind: 'cards', field: 'discardUids', min: 1, max: 2, options: ownTools(s), prompt: 'Choose up to 2 Pokémon Tool cards to put into your hand' }],
    play(ctx) {
      for (const p of [ctx.me.active, ...ctx.me.bench].filter((q): q is InPlayPokemon => !!q)) {
        const found = (p.attached ?? []).find((a) => a.tool && (ctx.choices.discardUids ?? []).includes(a.card.uid));
        if (!found) continue;
        p.attached = p.attached!.filter((a) => a !== found);
        ctx.me.hand.push(found.card);
        ctx.log(`Put ${lookupCard(ctx.state.cards, found.card.defId).name} from ${pokemonName(ctx.state, p)} into the hand.`);
      }
    },
  },
  // Training Center (Stadium): Stage 1 and Stage 2 Pokémon, either player's, get 30 more HP (refreshHideout).
  'xy3-102': { stadium: true },
};

export const XY3_ENERGY: Record<string, EnergyEffect> = {
  // Herbal Energy: Grass Energy for a Grass Pokémon only; attached from the hand, 30 damage healed from it.
  'xy3-103': typedEnergy('grass', 'Herbal Energy', {
    onAttach(state, owner, pokemon) {
      if (!pokemon.damage) return;
      const healed = Math.min(30, pokemon.damage);
      pokemon.damage -= healed;
      addLog(state, `Herbal Energy healed ${healed} damage from ${pokemonName(state, pokemon)}.`, owner.id);
    },
  }),
  // Strong Energy: Fighting Energy for a Fighting Pokémon only; its attacks do 20 more to the opponent's Active Pokémon (attacks.ts).
  'xy3-104': typedEnergy('fighting', 'Strong Energy'),
};
