// Roaring Skies (xy6) Trainer cards and Special Energy, by card id: the ones that aren't word-for-word reprints (bw-reprints.ts;
// Revive, Switch, Ultra Ball, Energy Switch and VS Seeker play as their first prints, the full art Supporters and the second
// Trainers' Mail as these). Steven, Wally and Winona are Supporters; Sky Field is a Stadium (refreshHideout: 8 Bench slots each,
// back to 5 once it leaves play, crowdedBench asking its owner first); the three Spirit Links are Spirit Links (`spiritLink`,
// megaEndsTurn); Healing Scarf (energyFromHand) and Wide Lens (attacks.ts' bench damage) are Pokémon Tools; the rest are Items.
// Double Dragon Energy provides every type 2 at a time (card-fixes.ts, as Double Rainbow Energy), goes only on a Dragon Pokémon
// and is discarded from any other (`onlyType`, as Herbal Energy).
// From the text, agreed with the user (2026-12-13): Healing Scarf heals whenever an Energy card from the hand is attached to its Pokémon,
// the turn's attachment or an effect's (as Water Veil); Mega Turbo's basic Energy card goes onto any of the player's Mega
// Evolution Pokémon (Primal Reversion too), Active or Benched, and Mega Turbo can't be played without both; Sky Field's discards
// down to 5 are each player's pick, its owner first; Steven finds a Supporter card, then a basic Energy card, each shown and
// either may be left (none in the deck); Trainers' Mail may take any Trainer card but Trainers' Mail (a Stadium, a Tool too);
// Wally's card evolves the Pokémon picked first (not a Pokémon-EX), at any time, even on the first turn or the turn the Pokémon
// was played, and a Mega Evolution card can never be found by it; Wide Lens makes the opponent's Benched Pokémon take their
// Weakness and Resistance from its Pokémon's attacks' damage (not damage counters); Winona finds up to 3 Colorless Pokémon.
import { isBasicEnergy, lookupCard, type PokemonCardDef } from '../cards.js';
import { evolvesOnto } from '../engine.js';
import { evolutionBlocked, pokemonAt } from '../powers.js';
import { inPlayDef, pokemonName } from '../status.js';
import { targetsOf, type EnergyEffect, type TrainerEffect, type TrainerSituation } from '../trainers.js';
import { tool } from './neo1-trainers.js';
import { typedEnergy } from './xy3-trainers.js';

/** A Spirit Link for the Mega Evolution it names. */
export const spiritLink = (what: string, mega: string): TrainerEffect => ({ ...tool(what), spiritLink: mega });

/** Mega Turbo: the basic Energy cards in the discard pile, and the player's Mega Evolution Pokémon. */
const basicInDiscard = (s: Pick<TrainerSituation, 'me' | 'cards'>) => s.me.discard.filter((c) => isBasicEnergy(lookupCard(s.cards, c.defId)));
const megas = (s: Pick<TrainerSituation, 'me' | 'cards'>) => targetsOf(s.me).filter((t) => inPlayDef(s.cards, pokemonAt(s.me, t)!).stage === 'mega');

/** Wally: the player's Pokémon that aren't Pokémon-EX. */
const wallyTargets = (s: Pick<TrainerSituation, 'me' | 'cards'>) => targetsOf(s.me).filter((t) => !inPlayDef(s.cards, pokemonAt(s.me, t)!).pokemonEX);

export const XY6_TRAINERS: Record<string, TrainerEffect> = {
  // Gallade Spirit Link, Latios Spirit Link, Rayquaza Spirit Link: becoming the Mega Pokémon doesn't end the turn.
  'xy6-83': spiritLink('Gallade Spirit Link', 'M Gallade-EX'),
  'xy6-85': spiritLink('Latios Spirit Link', 'M Latios-EX'),
  'xy6-87': spiritLink('Rayquaza Spirit Link', 'M Rayquaza-EX'),
  // Healing Scarf: an Energy card from the hand attached to its Pokémon heals 20 from it (energyFromHand).
  'xy6-84': tool('Healing Scarf'),
  // Mega Turbo: a basic Energy card from the discard pile onto one of the player's Mega Evolution Pokémon.
  'xy6-86': {
    blocked: (s) => (!basicInDiscard(s).length ? 'No basic Energy in your discard pile' : megas(s).length ? null : 'You have no Mega Evolution Pokémon'),
    choices: (s) => [
      { kind: 'cards', field: 'discardUids', min: 1, max: 1, options: basicInDiscard(s), prompt: 'Choose a basic Energy card from your discard pile' },
      { kind: 'pokemon', field: 'target', side: 'own', options: megas(s), prompt: 'Attach it to one of your Mega Evolution Pokémon' },
    ],
    play(ctx) {
      const card = ctx.me.discard.find((c) => c.uid === ctx.choices.discardUids![0])!;
      const p = pokemonAt(ctx.me, ctx.choices.target!)!;
      ctx.me.discard = ctx.me.discard.filter((c) => c !== card);
      p.energy.push(card);
      ctx.log(`Attached ${lookupCard(ctx.state.cards, card.defId).name} from the discard pile to ${pokemonName(ctx.state, p)}.`);
    },
  },
  // Sky Field (Stadium): each player can have 8 Pokémon on the Bench (refreshHideout).
  'xy6-89': { stadium: true },
  // Steven (Supporter): a Supporter card and a basic Energy card from the deck, shown.
  'xy6-90': {
    supporter: true,
    blocked: (s) => (s.deckCount ? null : 'Your deck is empty'),
    play(ctx) {
      ctx.pend({ kind: 'pickFromDeck', source: 'Steven', filter: 'supporter', reveal: true, optional: true });
      (ctx.state.queuedChoices ??= []).push({ player: ctx.me.id, source: 'Steven', kind: 'pickFromDeck', filter: 'basicEnergy', reveal: true, optional: true });
    },
  },
  // Trainers' Mail: a Trainer card (not Trainers' Mail) among the top 4 may go into the hand, shown; the rest shuffled back.
  'xy6-92': {
    blocked: (s) => (s.deckCount ? null : 'Your deck is empty'),
    play: (ctx) => ctx.pend({ kind: 'pickFromTop', source: "Trainers' Mail", looked: ctx.me.deck.slice(0, 4).map((c) => c.uid), take: 1, trainer: true, except: "Trainers' Mail" }),
  },
  // Wally (Supporter): a card from the deck that evolves one of the player's Pokémon (not a Pokémon-EX) put onto it, at any time.
  'xy6-94': {
    supporter: true,
    blocked: (s) => (!wallyTargets(s).length ? 'You have no Pokémon that isn\'t a Pokémon-EX' : s.deckCount ? null : 'Your deck is empty'),
    choices: (s) => [{ kind: 'pokemon', field: 'target', side: 'own', options: wallyTargets(s), prompt: 'Choose a Pokémon to evolve' }],
    play(ctx) {
      const target = ctx.choices.target!;
      const p = pokemonAt(ctx.me, target)!;
      const blocked = evolutionBlocked([ctx.me, ctx.opp], ctx.state.cards);
      const names = blocked
        ? []
        : [...new Set(ctx.me.deck.flatMap((c) => {
            const d = lookupCard(ctx.state.cards, c.defId);
            return d.kind === 'pokemon' && evolvesOnto(d as PokemonCardDef, inPlayDef(ctx.state.cards, p)) ? [d.name] : [];
          }))];
      if (names.length) return ctx.pend({ kind: 'evolveFromDeck', source: 'Wally', target, names });
      ctx.shuffleIntoDeck(ctx.me, []);
      ctx.log(blocked ? `${blocked}.` : `Wally: no card in the deck evolves ${pokemonName(ctx.state, p)}.`);
    },
  },
  // Wide Lens: its Pokémon's attacks' damage to the opponent's Benched Pokémon takes their Weakness and Resistance (attacks.ts).
  'xy6-95': tool('Wide Lens'),
  // Winona (Supporter): up to 3 Colorless Pokémon from the deck, shown.
  'xy6-96': {
    supporter: true,
    blocked: (s) => (s.deckCount ? null : 'Your deck is empty'),
    play: (ctx) => ctx.pend({ kind: 'pickFromDeck', source: 'Winona', filter: 'pokemonType', type: 'colorless', reveal: true, optional: true, count: 3 }),
  },
};

export const XY6_ENERGY: Record<string, EnergyEffect> = {
  // Double Dragon Energy: every type, 2 at a time, for a Dragon Pokémon only.
  'xy6-97': typedEnergy('dragon', 'Double Dragon Energy'),
};
