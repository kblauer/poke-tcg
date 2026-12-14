// XY Black Star Promos (xyp) Trainer cards, by card id: the ones that aren't word-for-word reprints (bw-reprints.ts: the
// second Karen, the second Champions Festival and the Gym Badges after the first play as their first prints). No Special
// Energy. The Spirit Links are Pokémon Tools (`spiritLink`); Champions Festival a Stadium (`useStadium`, as Rough Seas); Karen
// and Trevor Supporters; Gym Badge an Item. Trevor is Master Ball's search as a Supporter.
// From the text, to confirm with the user: Champions Festival works with 6 or more Pokémon in play (Sky Field's Bench too) and
// needs a damaged Pokémon (the user's ruling for healing), healing 10 from each; Karen can't be played with no Pokémon in either
// discard pile, each player's deck shuffled even when only the other had any; Trevor can't be played with an empty deck (as
// Master Ball); Gym Badge draws a card for each heads (none on a first tails).
import { isPokemonCard, lookupCard } from '../cards.js';
import type { PlayerState } from '../engine.js';
import { shuffle } from '../rng.js';
import { addLog, pokemonName } from '../status.js';
import type { TrainerEffect } from '../trainers.js';
import { BW10_TRAINERS } from './bw10-trainers.js';
import { spiritLink } from './xy6-trainers.js';

/** Champions Festival: the player has 6 Pokémon in play, some with damage: those. */
const festive = (me: Pick<PlayerState, 'active' | 'bench'>) => {
  const all = [me.active, ...me.bench].filter((p): p is NonNullable<typeof p> => !!p);
  return all.length >= 6 ? all.filter((p) => p.damage > 0) : [];
};

/** Champions Festival (Stadium): once during each player's turn, with 6 Pokémon in play, 10 healed from each of them. */
const championsFestival: TrainerEffect = {
  stadium: true,
  stadiumBlocked: (me) => ([me.active, ...me.bench].filter(Boolean).length < 6 ? 'Champions Festival: you need 6 Pokémon in play' : festive(me).length ? null : 'Champions Festival: none of your Pokémon have damage counters'),
  useStadium({ state, me }) {
    for (const p of festive(me)) {
      const healed = Math.min(10, p.damage);
      p.damage -= healed;
      addLog(state, `Champions Festival: healed ${healed} damage from ${pokemonName(state, p)}.`, me.id);
    }
  },
};

export const XYP_TRAINERS: Record<string, TrainerEffect> = {
  // Champions Festival (Stadium): the 2014 print and the 2016 one.
  'xyp-XY27': championsFestival,
  'xyp-XY176': championsFestival,
  // Trevor (Supporter): any Pokémon from the deck, shown (Master Ball's search).
  'xyp-XY33': { ...BW10_TRAINERS['bw10-94']!, supporter: true },
  // Aerodactyl, Mawile, Beedrill, Garchomp, Salamence, Camerupt, Sharpedo and Lucario Spirit Link: becoming the Mega Pokémon doesn't end the turn.
  'xyp-XY99': spiritLink('Aerodactyl Spirit Link', 'M Aerodactyl-EX'),
  'xyp-XY105': spiritLink('Mawile Spirit Link', 'M Mawile-EX'),
  'xyp-XY159': spiritLink('Beedrill Spirit Link', 'M Beedrill-EX'),
  'xyp-XY169': spiritLink('Garchomp Spirit Link', 'M Garchomp-EX'),
  'xyp-XY172': spiritLink('Salamence Spirit Link', 'M Salamence-EX'),
  'xyp-XY199': spiritLink('Camerupt Spirit Link', 'M Camerupt-EX'),
  'xyp-XY201': spiritLink('Sharpedo Spirit Link', 'M Sharpedo-EX'),
  'xyp-XY211': spiritLink('Lucario Spirit Link', 'M Lucario-EX'),
  // Karen (Supporter): each player's Pokémon cards in the discard pile shuffled into the deck.
  'xyp-XY177': {
    supporter: true,
    blocked: (s) => ([s.me, s.opp].some((p) => p.discard.some((c) => isPokemonCard(lookupCard(s.cards, c.defId)))) ? null : 'There are no Pokémon in either discard pile'),
    play(ctx) {
      for (const player of [ctx.me, ctx.opp]) {
        const pokemon = player.discard.filter((c) => isPokemonCard(lookupCard(ctx.state.cards, c.defId)));
        player.discard = player.discard.filter((c) => !pokemon.includes(c));
        [player.deck, ctx.state.rngState] = shuffle([...player.deck, ...pokemon], ctx.state.rngState);
        ctx.log(`Karen: ${pokemon.length} Pokémon card${pokemon.length === 1 ? '' : 's'} shuffled from the discard pile into the deck.`, player.id);
      }
    },
  },
  // Gym Badge: coins until tails, a card drawn for each heads.
  'xyp-XY203': {
    play(ctx) {
      let heads = 0;
      while (heads < 60 && ctx.flip()) heads++;
      if (heads) ctx.draw(ctx.me, heads);
      else ctx.log('Gym Badge: no heads.');
    },
  },
};
