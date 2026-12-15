// Phantom Forces (xy4) Trainer cards and Special Energy, by card id: the ones that aren't word-for-word reprints (bw-reprints.ts;
// Double Colorless Energy and the full art AZ, Lysandre's Trump Card and Xerosic play as these). AZ and Xerosic are Supporters;
// Dimension Valley and Steel Shelter are Stadiums read where they apply (attackError; refreshHideout and conditionFree);
// Gengar Spirit Link and Manectric Spirit Link are Spirit Links (`spiritLink`, megaEndsTurn), Trick Coin a Pokémon Tool read in
// attackAction (as Victory Star); Head Ringer and Jamming Net are Team Flare Hyper Gear (`hyperGear`: played onto one of the
// opponent's Pokémon-EX with no Pokémon Tool, where it's that Pokémon's Tool, going to its owner's discard pile when it leaves:
// GameState.hyperGear; `costMore` in attackError, `damageLess` in attacks.ts); Robo Substitute is a Trainer played as a 30 HP
// Pokémon (as Clefairy Doll: discarded from play during the turn, can't retreat, no Prize card); the rest are Items. Mystery
// Energy provides Psychic Energy (card-fixes.ts), goes only on a Psychic Pokémon and is discarded from any other, as Herbal
// Energy (`onlyType`), and takes 2 off its Pokémon's Retreat Cost (`retreatLess`).
// From the text, agreed with the user (2026-12-13): AZ puts the Pokémon's Pokémon cards (its Evolution cards too) into the hand and
// discards the rest, never the player's only Pokémon in play nor an Active Pokémon held in place (as Cassius); Battle Compressor
// finds up to 3 cards, as the player likes; Hand Scope shows the opponent's hand; Head Ringer and Jamming Net can't be put on the
// player's own Pokémon by any effect (Coordinate, Hoard and the like skip them), and on the opponent's only as they're played;
// Jamming Net's 20 less is to each of the opponent's Pokémon its attacks damage; Lysandre's Trump Card leaves every Lysandre's
// Trump Card in the discard piles; Target Whistle needs room on the opponent's Bench; Trick Coin and Victory Star share the
// once a turn; VS Seeker's Supporter isn't shown (it doesn't say so); Xerosic takes either player's Pokémon Tool or Special Energy
// card (not from an Active Pokémon Legendary Body keeps Trainers off, nor the opponent's Energy Brock's Protection or Unown K's
// Keep hold, nor anything on the opponent's Pokémon with Ω Barrier).
import { isBasicPokemon, lookupCard } from '../cards.js';
import { activeLock, discardTheirEnergy, discardTool, isSpecialEnergy, newInPlay, type InPlayPokemon, type PlayerState } from '../engine.js';
import { energyKept, pokemonAt, trainerProof } from '../powers.js';
import { shuffle } from '../rng.js';
import { toDiscard, cardsOf, cleanCard, energyProtected, inPlayDef, omegaBarrier, openBenchSlot, pokemonName, activeStadium } from '../status.js';
import { targetsOf, type EnergyEffect, type TrainerEffect, type TrainerSituation } from '../trainers.js';
import { EX6_TRAINERS } from './ex6-trainers.js';
import { tool } from './neo1-trainers.js';
import { typedEnergy } from './xy3-trainers.js';

/** The opponent's Pokémon-EX a Team Flare Hyper Gear card can go on: with no Pokémon Tool attached. */
const gearTargets = (s: TrainerSituation) => targetsOf(s.opp).filter((t) => {
  const p = pokemonAt(s.opp, t)!;
  return !!inPlayDef(s.cards, p).pokemonEX && !p.attached?.some((a) => a.tool);
});

/** Team Flare Hyper Gear: a Pokémon Tool played onto one of the opponent's Pokémon-EX with no Pokémon Tool attached. */
const hyperGear = (what: string, more: Pick<TrainerEffect, 'costMore' | 'damageLess'>): TrainerEffect => ({
  tool: true,
  hyperGear: true,
  ...more,
  blocked: (s) => (gearTargets(s).length ? null : "None of your opponent's Pokémon-EX is without a Pokémon Tool"),
  choices: (s) => [{ kind: 'pokemon', field: 'oppTarget', side: 'opp', options: gearTargets(s), prompt: `Choose one of your opponent's Pokémon-EX to attach ${what} to` }],
  play(ctx) {
    const p = pokemonAt(ctx.opp, ctx.choices.oppTarget!);
    if (!p) return;
    ctx.attachTo(p, Number.MAX_SAFE_INTEGER, { tool: true });
    (ctx.state.hyperGear ??= {})[ctx.card.uid] = ctx.me.id;
    ctx.log(`Attached ${what} to ${pokemonName(ctx.state, p)}.`);
  },
});


/**
 * Xerosic: every Pokémon Tool and Special Energy card attached to a Pokémon in play, either player's, it can discard: not from
 * an Active Pokémon Legendary Body keeps Trainers off, nor from the opponent's Pokémon with Ω Barrier, nor the opponent's Energy
 * Brock's Protection or Unown K's Keep hold.
 */
const xerosicCards = (s: TrainerSituation) =>
  ([s.me, s.opp] as const).flatMap((side) =>
    [side.active, ...side.bench].flatMap((p) => {
      if (!p || (side.active === p && trainerProof(side, [s.me, s.opp], s.cards))) return [];
      const theirs = side === s.opp;
      if (theirs && omegaBarrier(s.cards, p)) return [];
      const tools = (p.attached ?? []).filter((a) => a.tool).map((a) => a.card);
      const kept = theirs && (energyProtected(s.cards, p) || energyKept(s.opp, [s.opp, s.me], s.cards, p));
      return [...tools, ...(kept ? [] : p.energy.filter((e) => isSpecialEnergy(s.cards, e)))];
    }),
  );

/** AZ: the player's Pokémon it can pick up (not the only one in play, nor an Active Pokémon held in place). */
const azTargets = (s: TrainerSituation) => (targetsOf(s.me).length < 2 ? [] : targetsOf(s.me).filter((t) => t !== 'active' || !activeLock(s.me, [s.me, s.opp], s.cards)));

/** Target Whistle: the Basic Pokémon cards in the opponent's discard pile. */
const whistleCards = (s: TrainerSituation) => s.opp.discard.filter((c) => isBasicPokemon(lookupCard(s.cards, c.defId)));

export const XY4_TRAINERS: Record<string, TrainerEffect> = {
  // AZ (Supporter): one of the player's Pokémon into the hand, every card attached discarded.
  'xy4-91': {
    supporter: true,
    blocked: (s) => (targetsOf(s.me).length < 2 ? "You can't put your only Pokémon in play into your hand" : null),
    choices: (s) => [{ kind: 'pokemon', field: 'target', side: 'own', options: azTargets(s), prompt: 'Choose a Pokémon to put into your hand' }],
    play(ctx) {
      const target = ctx.choices.target!;
      const p = pokemonAt(ctx.me, target);
      if (!p) return;
      const all = cardsOf(p);
      // Its Pokémon cards (a Trainer played as one too: Robo Substitute) into the hand; the rest, its Energy and Tools, discarded.
      const pokemonCards = [...p.evolvedFrom, p.card, ...(p.attached ?? []).filter((a) => a.legendHalf).map((a) => a.card)];
      if (target === 'active') ctx.me.active = null;
      else ctx.me.bench[target] = null;
      ctx.me.hand.push(...pokemonCards);
      toDiscard(ctx.me, ...all.filter((c) => !pokemonCards.some((q) => q.uid === c.uid)).map(cleanCard));
      ctx.log(`Put ${pokemonName(ctx.state, p)} into the hand and discarded the cards attached to it.`);
    },
  },
  // Battle Compressor: up to 3 cards from the deck discarded.
  'xy4-92': {
    blocked: (s) => (s.deckCount ? null : 'Your deck is empty'),
    play: (ctx) => ctx.pend({ kind: 'pickFromDeck', source: 'Battle Compressor', filter: 'any', count: 3, optional: true, toDiscard: true }),
  },
  // Dimension Valley (Stadium): Psychic Pokémon's attacks, either player's, cost 1 Colorless less (attackError).
  'xy4-93': { stadium: true },
  // Gengar Spirit Link: becoming M Gengar-EX doesn't end the turn (megaEndsTurn).
  'xy4-95': { ...tool('Gengar Spirit Link'), spiritLink: 'M Gengar-EX' },
  // Hand Scope: the opponent's hand shown.
  'xy4-96': { play: (ctx) => void (ctx.opp.hand.length ? ctx.pend({ kind: 'lookOppHand', source: 'Hand Scope' }) : ctx.log("Your opponent's hand is empty.")) },
  // Head Ringer (Team Flare Hyper Gear): its Pokémon's attacks cost 1 Colorless more.
  'xy4-97': hyperGear('Head Ringer', { costMore: 1 }),
  // Jamming Net (Team Flare Hyper Gear): its Pokémon's attacks do 20 less to the opponent's Pokémon, before Weakness and Resistance.
  'xy4-98': hyperGear('Jamming Net', { damageLess: 20 }),
  // Lysandre's Trump Card: each player's discard pile, but Lysandre's Trump Card, shuffled into their deck.
  'xy4-99': {
    play(ctx) {
      for (const side of [ctx.me, ctx.opp] as PlayerState[]) {
        const back = side.discard.filter((c) => lookupCard(ctx.state.cards, c.defId).name !== "Lysandre's Trump Card");
        side.discard = side.discard.filter((c) => !back.includes(c));
        [side.deck, ctx.state.rngState] = shuffle([...side.deck, ...back], ctx.state.rngState);
        ctx.log(`Shuffled ${back.length} card${back.length === 1 ? '' : 's'} from the discard pile into the deck.`, side.id);
      }
    },
  },
  // Manectric Spirit Link: becoming M Manectric-EX doesn't end the turn (megaEndsTurn).
  'xy4-100': { ...tool('Manectric Spirit Link'), spiritLink: 'M Manectric-EX' },
  // Robo Substitute: played onto the Bench as a 30 HP Pokémon (Clefairy Doll's rules in the engine).
  'xy4-102': { asPokemon: { hp: 30 } },
  // Steel Shelter (Stadium): Metal Pokémon, either player's, can't be affected by Special Conditions (refreshHideout, conditionFree).
  'xy4-105': { stadium: true },
  // Target Whistle: a Basic Pokémon from the opponent's discard pile onto their Bench.
  'xy4-106': {
    blocked: (s) => (!whistleCards(s).length ? "There are no Basic Pokémon in your opponent's discard pile" : openBenchSlot(s.opp, s.cards, s.stadium) < 0 ? "Your opponent's Bench is full" : null),
    choices: (s) => [{ kind: 'cards', field: 'discardUids', min: 1, max: 1, options: whistleCards(s), prompt: "Choose a Basic Pokémon from your opponent's discard pile to put onto their Bench" }],
    play(ctx) {
      const card = ctx.opp.discard.find((c) => ctx.choices.discardUids?.includes(c.uid));
      const slot = openBenchSlot(ctx.opp, ctx.state.cards, activeStadium(ctx.state)?.card);
      if (!card || slot < 0) return;
      ctx.opp.discard = ctx.opp.discard.filter((c) => c !== card);
      ctx.opp.bench[slot] = newInPlay(card, ctx.turn);
      ctx.log(`Put ${lookupCard(ctx.state.cards, card.defId).name} from the discard pile onto the Bench.`, ctx.opp.id);
    },
  },
  // Trick Coin: once a turn, its Pokémon's attack's coins may be flipped again (attackAction).
  'xy4-108': tool('Trick Coin'),
  // VS Seeker: a Supporter card from the discard pile into the hand.
  'xy4-109': { ...EX6_TRAINERS['ex6-100']!, play: (ctx) => ctx.pend({ kind: 'discardToHand', source: 'VS Seeker', count: 1, filter: 'supporter' }) },
  // Xerosic (Supporter): a Pokémon Tool or Special Energy card attached to a Pokémon in play, either player's, discarded.
  'xy4-110': {
    supporter: true,
    blocked: (s) => (xerosicCards(s).length ? null : 'No Pokémon in play has a Pokémon Tool or Special Energy card attached'),
    choices: (s) => [{ kind: 'cards', field: 'discardUids', min: 1, max: 1, options: xerosicCards(s), prompt: 'Choose a Pokémon Tool or Special Energy card to discard' }],
    play(ctx) {
      const uid = ctx.choices.discardUids?.[0];
      for (const side of [ctx.me, ctx.opp] as PlayerState[]) {
        for (const p of [side.active, ...side.bench].filter((q): q is InPlayPokemon => !!q)) {
          const toolCard = (p.attached ?? []).find((a) => a.tool && a.card.uid === uid);
          if (toolCard) {
            discardTool(ctx.state, side, p, toolCard.card.uid);
            return ctx.log(`Discarded ${lookupCard(ctx.state.cards, toolCard.card.defId).name} from ${pokemonName(ctx.state, p)}.`, side.id);
          }
          const energy = p.energy.find((e) => e.uid === uid);
          if (!energy) continue;
          p.energy = p.energy.filter((e) => e !== energy);
          if (side === ctx.opp) discardTheirEnergy(ctx.state, side, [energy]);
          else toDiscard(side, cleanCard(energy));
          return ctx.log(`Discarded ${lookupCard(ctx.state.cards, energy.defId).name} from ${pokemonName(ctx.state, p)}.`, side.id);
        }
      }
    },
  },
};

export const XY4_ENERGY: Record<string, EnergyEffect> = {
  // Mystery Energy: Psychic Energy for a Psychic Pokémon only; its Retreat Cost is 2 less (retreatCost).
  'xy4-112': typedEnergy('psychic', 'Mystery Energy', { retreatLess: 2 }),
};

