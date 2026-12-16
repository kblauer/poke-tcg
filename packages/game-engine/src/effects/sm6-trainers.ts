// Forbidden Light (sm6) Trainer cards and Special Energy, by card id: the ones that aren't word-for-word reprints (bw-reprints.ts:
// the full arts and secret rares play as sm6's own; Energy Recycler as XY's; Unidentified Fossil is Ultra Prism's, sm5's). Bonnie,
// Crasher Wake, Diantha, Judge, Lady, Lysandre ◇ and Ultra Recon Squad are Supporters; Metal Frying Pan a Pokémon Tool read where
// it applies (attacks.ts: Weakness and the damage after it); Lysandre Labs and Ultra Space are Stadiums (Lysandre Labs mutes every
// Pokémon Tool, refreshHideout's `toolsMuted`). Judge plays as BREAKpoint's (Phantom Forces' xy8-143: the same text). Unit Energy
// FDY is engine.ts' BLEND_ENERGY (1 Energy, one of its 3 types, while attached); Beast Energy ◇ is cardEnergy's (every type, 1 at a
// time, on an Ultra Beast) and attacks.ts' 30 more to the opponent's Active Pokémon from its Ultra Beast.
// The user's ruling (2026-12-15, issue #311): Diantha counts a Fairy Pokémon Knocked Out by anything during the opponent's last
// turn (`knockedOutTypes`), not only by an attack. Agreed with the user (2026-12-15): Lysandre ◇ and Ultra Recon Squad can't be
// played when they'd do nothing; Bonnie discards either player's Stadium. From the text: Beast Ring's 2 basic Energy cards go onto 1 Ultra Beast picked first, and it can't
// be played without one in play; Bonnie discards whichever Stadium is in play (either player's) and lets the player's Zygarde-GX
// use its GX attack this turn with the marker turned (attackSituation); Crasher Wake must discard exactly 2 Water Energy cards
// (basic or Special); Diantha reads a Fairy Pokémon Knocked Out during the opponent's last turn, by anything (`knockedOutTypes`),
// takes exactly 2 cards (all there are with fewer) and can't be played with an empty discard pile; Eneporter's Special Energy
// card is picked first, then the Pokémon it goes to (Ω Barrier and Unnerve keep it off either); Fossil Excavation Map's choice is
// asked first, the discard pile's card taken at once (they're all the same card); Lysandre ◇ puts 1 card of the opponent's
// discard pile in the Lost Zone for each of the player's Fire Pokémon in play (all there are with fewer) and can't be played
// with none; Mysterious Treasure discards any other card from the hand; Ultra Recon Squad discards 1 or 2 Ultra Beast cards
// (the player's pick) and can't be played with none; Ultra Space can't be used with an empty deck or nothing found (searching
// anyway is allowed: the deck is shuffled).
import { hasType, isUltraBeast, lookupCard } from '../cards.js';
import { isSpecialEnergy, retireStadium, type InPlayPokemon, type Target } from '../engine.js';
import { energyProtected, inPlayDef, omegaBarrier, pokemonName, toDiscard, opponentsLastTurn } from '../status.js';
import { trainerProof } from '../powers.js';
import { otherHandCards, targetsOf, theirs, type EnergyEffect, type TrainerEffect, type TrainerSituation } from '../trainers.js';
import { energyCardOf } from './common.js';
import { tool } from './neo1-trainers.js';
import { XY8_TRAINERS } from './xy8-trainers.js';

const at = (side: { active: InPlayPokemon | null; bench: (InPlayPokemon | null)[] }, t: Target) => (t === 'active' ? side.active : side.bench[t]) ?? null;

/** The player's Ultra Beasts in play. */
const ultraBeasts = (s: Pick<TrainerSituation, 'me' | 'cards'>) => targetsOf(s.me).filter((t) => isUltraBeast(inPlayDef(s.cards, at(s.me, t)!)));

/** Water Energy cards (basic or Special) in the hand, but the card being played. */
const handWater = (s: TrainerSituation) => otherHandCards(s).filter((c) => lookupCard(s.cards, c.defId).kind === 'energy' && energyCardOf(s.cards, c, 'water'));

/** Ultra Beast cards in the hand. */
const handBeasts = (s: TrainerSituation) => otherHandCards(s).filter((c) => isUltraBeast(lookupCard(s.cards, c.defId)));

/** Eneporter: the Special Energy cards on the opponent's Pokémon that a Trainer can move. */
const movableSpecial = (s: TrainerSituation) =>
  [s.opp.active, ...s.opp.bench].flatMap((p) => (p && !omegaBarrier(s.cards, p) && !energyProtected(s.cards, p) && !(p === s.opp.active && trainerProof(s.opp, [s.me, s.opp], s.cards)) ? p.energy.filter((e) => !e.provides && isSpecialEnergy(s.cards, e)) : []));

/** The player's Fire Pokémon in play (Lysandre ◇). */
const firePokemon = (s: Pick<TrainerSituation, 'me' | 'cards'>) => [s.me.active, ...s.me.bench].filter((p) => p && hasType(inPlayDef(s.cards, p), 'fire')).length;

const isFossilMap = (name: string) => name === 'Unidentified Fossil';

export const SM6_TRAINERS: Record<string, TrainerEffect> = {
  // Beast Ring: with the opponent on exactly 3 or 4 Prize cards, up to 2 basic Energy cards from the deck onto 1 Ultra Beast.
  'sm6-102': {
    blocked: (s) =>
      s.prizes && s.prizes.opp !== 3 && s.prizes.opp !== 4
        ? 'You can play Beast Ring only if your opponent has exactly 3 or 4 Prize cards remaining'
        : !ultraBeasts(s).length
          ? 'You have no Ultra Beasts in play'
          : s.deckCount
            ? null
            : 'Your deck is empty',
    choices: (s) => [{ kind: 'pokemon', field: 'target', side: 'own', options: ultraBeasts(s), prompt: 'Beast Ring: attach basic Energy cards to which Ultra Beast?' }],
    play: (ctx) => ctx.pend({ kind: 'pickFromDeck', source: 'Beast Ring', filter: 'basicEnergy', count: 2, optional: true, attachTo: ctx.choices.target! }),
  },
  // Bonnie (Supporter): the Stadium in play discarded; this turn the player's Zygarde-GX may use its GX attack anyway.
  'sm6-103': {
    supporter: true,
    blocked: (s) => (s.stadiumCard ? null : 'You can play Bonnie only if there is a Stadium card in play'),
    play(ctx) {
      retireStadium(ctx.state);
      ctx.me.bonnieTurn = ctx.turn;
      ctx.log('Bonnie: discarded the Stadium; your Zygarde-GX can use its GX attack this turn even if you have used your GX attack.');
    },
  },
  // Crasher Wake (Supporter): 2 Water Energy cards discarded from the hand, then up to 2 cards from the deck.
  'sm6-104': {
    supporter: true,
    blocked: (s) => (handWater(s).length < 2 ? 'You must discard 2 Water Energy cards from your hand to play Crasher Wake' : null),
    choices: (s) => [{ kind: 'cards', field: 'handUids', min: 2, max: 2, options: handWater(s), prompt: 'Choose 2 Water Energy cards to discard' }],
    play(ctx) {
      const gone = ctx.fromHand(ctx.me, ctx.choices.handUids!);
      toDiscard(ctx.me, ...gone);
      ctx.log(`Discarded ${gone.map((c) => lookupCard(ctx.state.cards, c.defId).name).join(', ')}.`);
      if (ctx.me.deck.length) ctx.pend({ kind: 'pickFromDeck', source: 'Crasher Wake', filter: 'any', count: 2, optional: true });
    },
  },
  // Diantha (Supporter): with a Fairy Pokémon Knocked Out during the opponent's last turn, 2 cards from the discard pile into the hand.
  'sm6-105': {
    supporter: true,
    blocked: (s) =>
      s.me.knockedOutTypes?.turn !== opponentsLastTurn(s.turn, s.opp.lastTurnPlayed) || !s.me.knockedOutTypes.types.includes('fairy')
        ? "You can play Diantha only if 1 of your Fairy Pokémon was Knocked Out during your opponent's last turn"
        : s.me.discard.length
          ? null
          : 'Your discard pile is empty',
    play: (ctx) => ctx.pend({ kind: 'discardToHand', source: 'Diantha', count: 2, filter: 'any', exact: true, excludeUid: ctx.card.uid }),
  },
  // Eneporter: a Special Energy card moved from one of the opponent's Pokémon to another of theirs.
  'sm6-106': {
    blocked: (s) => (movableSpecial(s).length && targetsOf(s.opp).length > 1 ? null : "None of your opponent's Special Energy can be moved"),
    choices(s, c) {
      const specs: ReturnType<NonNullable<TrainerEffect['choices']>> = [{ kind: 'cards', field: 'oppEnergyUids', min: 1, max: 1, options: movableSpecial(s), prompt: 'Eneporter: move which Special Energy?' }];
      const from = [s.opp.active, ...s.opp.bench].find((p) => p?.energy.some((e) => c.oppEnergyUids?.includes(e.uid)));
      if (!from) return specs;
      const to = targetsOf(s.opp).filter((t) => theirs(s, t) !== from);
      return [...specs, { kind: 'pokemon', field: 'oppTarget', side: 'opp', options: to, prompt: 'Eneporter: move it to which of their Pokémon?' }];
    },
    play(ctx) {
      const from = [ctx.opp.active, ...ctx.opp.bench].find((p) => p?.energy.some((e) => ctx.choices.oppEnergyUids?.includes(e.uid)));
      const card = from?.energy.find((e) => ctx.choices.oppEnergyUids?.includes(e.uid));
      const t = ctx.choices.oppTarget;
      const to = t === undefined ? null : at(ctx.opp, t);
      if (!from || !card || !to || to === from) return;
      from.energy = from.energy.filter((e) => e !== card);
      to.energy.push(card);
      ctx.log(`Eneporter: moved ${lookupCard(ctx.state.cards, card.defId).name} from ${pokemonName(ctx.state, from)} to ${pokemonName(ctx.state, to)}.`, ctx.opp.id);
    },
  },
  // Fossil Excavation Map: an Unidentified Fossil from the deck (shown), or from the discard pile, into the hand.
  'sm6-107': {
    blocked: (s) => (s.deckCount || s.me.discard.some((c) => isFossilMap(lookupCard(s.cards, c.defId).name)) ? null : 'Your deck is empty and there is no Unidentified Fossil in your discard pile'),
    choices(s) {
      const fromDiscard = s.me.discard.some((c) => isFossilMap(lookupCard(s.cards, c.defId).name));
      return [{ kind: 'pick', field: 'pick', options: [...(s.deckCount ? [0] : []), ...(fromDiscard ? [1] : [])], labels: ['Search your deck for an Unidentified Fossil', 'Put an Unidentified Fossil from your discard pile into your hand'], prompt: 'Fossil Excavation Map: choose 1' }];
    },
    play(ctx) {
      if (ctx.choices.pick === 1) {
        const fossil = ctx.me.discard.find((c) => isFossilMap(lookupCard(ctx.state.cards, c.defId).name));
        if (!fossil) return;
        ctx.me.discard = ctx.me.discard.filter((c) => c !== fossil);
        ctx.me.hand.push(fossil);
        return ctx.log('Fossil Excavation Map: put Unidentified Fossil from the discard pile into the hand.');
      }
      ctx.pend({ kind: 'pickFromDeck', source: 'Fossil Excavation Map', filter: 'trainerNamed', name: 'Unidentified Fossil', reveal: true, optional: true });
    },
  },
  // Judge (Supporter): as Phantom Forces'.
  'sm6-108': XY8_TRAINERS['xy8-143']!,
  // Lady (Supporter): up to 4 basic Energy cards from the deck, shown.
  'sm6-109': {
    supporter: true,
    blocked: (s) => (s.deckCount ? null : 'Your deck is empty'),
    play: (ctx) => ctx.pend({ kind: 'pickFromDeck', source: 'Lady', filter: 'basicEnergy', count: 4, reveal: true, optional: true }),
  },
  // Lysandre ◇ (Supporter): a card from the opponent's discard pile in the Lost Zone for each of the player's Fire Pokémon in play.
  'sm6-110': {
    supporter: true,
    blocked: (s) => (!firePokemon(s) ? 'You have no Fire Pokémon in play' : s.opp.discard.length ? null : "Your opponent's discard pile is empty"),
    choices(s) {
      const n = Math.min(firePokemon(s), s.opp.discard.length);
      return [{ kind: 'cards', field: 'discardUids', min: n, max: n, options: s.opp.discard, prompt: `Lysandre ◇: put ${n} card${n === 1 ? '' : 's'} from your opponent's discard pile in the Lost Zone` }];
    },
    play(ctx) {
      const gone = ctx.opp.discard.filter((c) => ctx.choices.discardUids?.includes(c.uid));
      ctx.opp.discard = ctx.opp.discard.filter((c) => !gone.includes(c));
      (ctx.opp.lostZone ??= []).push(...gone);
      ctx.log(`Lysandre ◇: put ${gone.map((c) => lookupCard(ctx.state.cards, c.defId).name).join(', ')} in the Lost Zone.`, ctx.opp.id);
    },
  },
  // Lysandre Labs (Stadium): every Pokémon Tool card in play has no effect (refreshHideout).
  'sm6-111': { stadium: true },
  // Metal Frying Pan (Tool): its Metal Pokémon takes 30 less from the opponent's attacks and has no Weakness (attacks.ts).
  'sm6-112': tool('Metal Frying Pan'),
  // Mysterious Treasure: a card discarded from the hand, then a Psychic or Dragon Pokémon from the deck, shown.
  'sm6-113': {
    blocked: (s) => (!otherHandCards(s).length ? 'You must discard a card from your hand to play Mysterious Treasure' : s.deckCount ? null : 'Your deck is empty'),
    choices: (s) => [{ kind: 'cards', field: 'handUids', min: 1, max: 1, options: otherHandCards(s), prompt: 'Choose a card to discard' }],
    play(ctx) {
      const gone = ctx.fromHand(ctx.me, ctx.choices.handUids!);
      toDiscard(ctx.me, ...gone);
      ctx.log(`Discarded ${gone.map((c) => lookupCard(ctx.state.cards, c.defId).name).join(', ')}.`);
      ctx.pend({ kind: 'pickFromDeck', source: 'Mysterious Treasure', filter: 'pokemonTypes', types: ['psychic', 'dragon'], reveal: true, optional: true });
    },
  },
  // Ultra Recon Squad (Supporter): up to 2 Ultra Beast cards discarded from the hand, 3 cards drawn for each.
  'sm6-114': {
    supporter: true,
    blocked: (s) => (handBeasts(s).length ? null : 'You have no Ultra Beast cards in your hand'),
    choices: (s) => [{ kind: 'cards', field: 'handUids', min: 1, max: Math.min(2, handBeasts(s).length), options: handBeasts(s), prompt: 'Choose up to 2 Ultra Beast cards to discard (3 cards drawn for each)' }],
    play(ctx) {
      const gone = ctx.fromHand(ctx.me, ctx.choices.handUids!);
      toDiscard(ctx.me, ...gone);
      ctx.log(`Discarded ${gone.map((c) => lookupCard(ctx.state.cards, c.defId).name).join(', ')}.`);
      ctx.draw(ctx.me, 3 * gone.length);
    },
  },
  // Ultra Space (Stadium): once during each player's turn, an Ultra Beast card from their deck, shown.
  'sm6-115': {
    stadium: true,
    useStadium({ state, me }) {
      if (me.deck.length) state.pendingChoice = { player: me.id, source: 'Ultra Space', kind: 'pickFromDeck', filter: 'ultraBeast', reveal: true, optional: true };
    },
  },
};

export const SM6_ENERGY: Record<string, EnergyEffect> = {
  // Beast Energy ◇: Colorless; on an Ultra Beast, every type, 1 at a time (cardEnergy), and 30 more from its attacks (attacks.ts).
  'sm6-117': {},
  // Unit Energy FDY: Colorless; while attached, 1 of Fighting, Darkness or Fairy (BLEND_ENERGY).
  'sm6-118': {},
};
