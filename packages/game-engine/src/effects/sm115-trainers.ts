// Hidden Fates (sm115) Trainer cards, by card id: the ones that aren't word-for-word reprints (bw-reprints.ts plays Bill's
// Analysis, Brock's Grit, Erika's Hospitality, Giovanni's Exile, Koga's Trap, Lt. Surge's Strategy, Misty's Determination,
// Pokémon Center Lady and Sabrina's Suggestion as their first prints, and the full arts as these). Blaine's Last Stand, Brock's
// Training, Jessie & James and Misty's Water Command are Supporters; Brock's Pewter City Gym and Misty's Cerulean City Gym are
// Stadiums, read by name in attacks.ts.
// From older cards: Blaine's Last Stand's "only when it is the last card in your hand" is Archie's Ace in the Hole's; Misty's
// Water Command is Leaf Tornado's question (energyAnyWay) with only the named Pokémon to move to (`toNames`).
// New rules: Jessie & James (each player's discardFromHand, the opponent's first; the player's with `surrenderNow`, Weezing's
// Ability), Brock's Pewter City Gym and Misty's Cerulean City Gym (attacks.ts).
// From the text (to confirm with the user): the named Pokémon (Brock's Training, Misty's Water Command, the Gyms) are matched as
// named searches are (namesMatch: an Alolan Geodude isn't a Geodude, a ◇ is its Pokémon); Blaine's Last Stand counts the Fire
// Pokémon in play, the Active one too; Brock's Training attaches any Energy card (basic or Special) to a named Pokémon picked as
// it's played; Jessie & James can be played whatever the hands hold, each player discarding 2 (all there are with fewer), their
// own picks; Misty's Water Command moves Water Energy (cards providing it) as Leaf Tornado does, from any of the player's
// Pokémon to a named one, and can be played with none to move; Misty's Cerulean City Gym's 40 is for every attack of a
// Starmie-GX, either player's, to the opponent's Active Pokémon; Brock's Pewter City Gym's 40 less for an Onix-GX, either
// player's, from the opponent's attacks.
import { hasType, namesMatch } from '../cards.js';
import { askChoice, pokemonAt } from '../powers.js';
import { inPlayDef } from '../status.js';
import { targetsOf, type PendingChoice, type TrainerEffect, type TrainerSituation } from '../trainers.js';
import { inPlay } from './common.js';

const BROCKS = ['Geodude', 'Graveler', 'Golem', 'Onix-GX', 'Cubone', 'Rhyhorn', 'Rhydon', 'Sudowoodo'];
const MISTYS = ['Psyduck', 'Horsea', 'Staryu', 'Starmie-GX', 'Magikarp', 'Gyarados', 'Lapras'];

/** The player's Pokémon named one of `names`. */
const named = (s: Pick<TrainerSituation, 'me' | 'cards'>, names: string[]) => targetsOf(s.me).filter((t) => names.some((n) => namesMatch(inPlayDef(s.cards, pokemonAt(s.me, t)!).name, n)));

/** Energy cards in the hand, but the Trainer being played. */
const energyInHand = (s: Pick<TrainerSituation, 'me' | 'cards' | 'card'>) => s.me.hand.some((c) => c.uid !== s.card.uid && s.cards[c.defId]?.kind === 'energy');

export const SM115_TRAINERS: Record<string, TrainerEffect> = {
  // Blaine's Last Stand: only as the last card in the hand; 2 cards drawn for each Fire Pokémon in play.
  'sm115-52': {
    supporter: true,
    blocked: (s) => (s.me.hand.some((c) => c.uid !== s.card.uid) ? "You can play Blaine's Last Stand only when it is the last card in your hand" : null),
    play: (ctx) => ctx.draw(ctx.me, 2 * inPlay(ctx.me).filter((p) => hasType(inPlayDef(ctx.state.cards, p), 'fire')).length),
  },
  // Brock's Pewter City Gym: attacks.ts.
  'sm115-54': { stadium: true },
  // Brock's Training: an Energy card from the hand to one of the named Pokémon.
  'sm115-55': {
    supporter: true,
    blocked: (s) => (!named(s, BROCKS).length ? "You have none of the Pokémon Brock's Training names in play" : energyInHand(s) ? null : 'You have no Energy cards in your hand'),
    choices: (s) => [{ kind: 'pokemon', field: 'target', side: 'own', options: named(s, BROCKS), prompt: "Brock's Training: attach an Energy card to which Pokémon?" }],
    play(ctx) {
      const target = ctx.choices.target;
      if (target !== undefined && pokemonAt(ctx.me, target)) ctx.pend({ kind: 'attachFromHand', source: "Brock’s Training", count: 1, target });
    },
  },
  // Jessie & James: the opponent discards 2 cards from their hand, then the player does (Surrender Now: a Weezing discarded).
  'sm115-58': {
    supporter: true,
    play(ctx) {
      const mine: PendingChoice = { player: ctx.me.id, source: 'Jessie & James', kind: 'discardFromHand', count: Math.min(2, ctx.me.hand.length), surrenderNow: true };
      if (ctx.opp.hand.length) {
        askChoice(ctx.state, { player: ctx.opp.id, source: 'Jessie & James', kind: 'discardFromHand', count: Math.min(2, ctx.opp.hand.length) });
        if (ctx.me.hand.length) (ctx.state.queuedChoices ??= []).push(mine);
      } else if (ctx.me.hand.length) askChoice(ctx.state, mine);
      else ctx.log('Jessie & James: no cards to discard.');
    },
  },
  // Misty's Cerulean City Gym: attacks.ts.
  'sm115-61': { stadium: true },
  // Misty's Water Command: Water Energy moved from the player's Pokémon to the named ones, as they like.
  'sm115-63': {
    supporter: true,
    play: (ctx) => ctx.pend({ kind: 'energyAnyWay', source: "Misty’s Water Command", type: 'water', toNames: MISTYS }),
  },
};
