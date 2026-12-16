// Ultra Prism (sm5) Trainer cards, by card id: the ones that aren't word-for-word reprints (bw-reprints.ts: the full arts and
// secret rares play as sm5's own; Lillie, Lana, Lusamine, Pal Pad and Crushing Hammer as their first prints). Cynthia plays
// as Professor Oak's New Theory and Pokémon Fan Club as Flashfire's; Volkner as Steven (Roaring Skies) with an Item card and
// a Lightning Energy card; Electric Memory and Fire Memory are read by name in inPlayDef (Electric: Lightning); Ancient
// Crystal and Escape Board are Pokémon Tools read by name where they apply (attacks.ts beside Assault Vest; retreatCost and
// retreatError); Mt. Coronet is a Stadium used once a turn by each player (`useStadium`).
// Agreed with the user (2026-12-15), from the text: Cyrus ◇ needs a Water or Metal Pokémon of the player's in play; the opponent clicks Benched Pokémon to
// shuffle into their deck, with all their cards, until 2 are left (`narrowGym`'s `toDeck`); it goes to the Lost Zone as it's
// played (toDiscard). Gardenia heals 80 from a damaged Pokémon with Energy providing Grass attached (as Lana), and can't be
// played without one. Looker draws the bottom 3 cards; Looker Whistle finds up to 2 Looker, shown; Mars draws 2 and, if at
// least one card was drawn, discards a card at random from the opponent's hand; it can't be played with an empty deck.
// Missing Clover: with 3 more in the hand the player picks 1 or 4 played at once; 1, the top card of the player's own deck is
// shown to them (arrangeTop with 1 card; the user's ruling, 2026-12-15: never a Prize card); 4, the other 3 are discarded with it and a Prize card is taken (the last face-down one, as
// Blade-GX). Mt. Coronet's Metal Energy cards are basic or Special (2, or the 1 there is). Order Pad: heads, an Item card from
// the deck, shown. Unidentified Fossil plays as a 60-HP Colorless Basic Pokémon that can't retreat and can be discarded
// from play (DISCARD_DOLL), but, printed with neither of Clefairy Doll's other rules, gives a Prize card when Knocked Out and
// can be affected by Special Conditions (`asPokemon.full`, the def's `fullPokemon`).
import { hasType, lookupCard, namesMatch } from '../cards.js';
import { counts, energyPool, type InPlayPokemon } from '../engine.js';
import { pokemonAt } from '../powers.js';
import { nextRandom } from '../rng.js';
import { inPlayDef, pokemonName, toDiscard } from '../status.js';
import { targetsOf, type TrainerEffect, type TrainerSituation } from '../trainers.js';
import { HGSS1_TRAINERS } from './hgss1-trainers.js';
import { energyCardOf, inPlay } from './common.js';
import { tool } from './neo1-trainers.js';
import { XY2_TRAINERS } from './xy2-trainers.js';

const at = (side: { active: InPlayPokemon | null; bench: (InPlayPokemon | null)[] }, t: Parameters<typeof pokemonAt>[1]) => pokemonAt(side, t)!;

/** Gardenia: the player's damaged Pokémon with Energy providing Grass attached. */
const gardeniaTargets = (s: { me: TrainerSituation['me']; cards: TrainerSituation['cards'] }) =>
  targetsOf(s.me).filter((t) => at(s.me, t).damage > 0 && energyPool(at(s.me, t), s.cards).some((e) => counts(e, 'grass')));

/** The other Missing Clover cards in the hand. */
const otherClovers = (s: { me: Pick<TrainerSituation['me'], 'hand'>; cards: TrainerSituation['cards']; card: { uid: string } }) =>
  s.me.hand.filter((c) => c.uid !== s.card.uid && namesMatch(lookupCard(s.cards, c.defId).name, 'Missing Clover'));

/** Missing Clover, both prints. */
const missingClover: TrainerEffect = {
  choices: (s) => (otherClovers(s).length >= 3 ? [{ kind: 'pick', field: 'pick', options: [0, 1], labels: ['Play 1 Missing Clover: look at the top card of your deck', 'Play 4 Missing Clover: take a Prize card'], prompt: 'Missing Clover: play how many?' }] : []),
  play(ctx) {
    const others = otherClovers({ me: ctx.me, cards: ctx.state.cards, card: ctx.card });
    if (ctx.choices.pick === 1 && others.length >= 3) {
      const more = others.slice(0, 3);
      ctx.me.hand = ctx.me.hand.filter((c) => !more.includes(c));
      toDiscard(ctx.me, ...more);
      ctx.log('Missing Clover: played 4 Missing Clover cards at once.');
      const prize = ctx.me.prizes.pop();
      if (!prize) return ctx.log('Missing Clover: no Prize cards left.');
      ctx.me.faceUpPrizes = ctx.me.faceUpPrizes?.filter((uid) => uid !== prize.uid);
      ctx.me.hand.push(prize);
      return ctx.log('Missing Clover: took a Prize card.');
    }
    if (!ctx.me.deck.length) return ctx.log('Missing Clover: your deck is empty.');
    ctx.pend({ kind: 'arrangeTop', source: 'Missing Clover', count: 1 });
  },
};

export const SM5_TRAINERS: Record<string, TrainerEffect> = {
  // Ancient Crystal: the Regi it's attached to takes 30 less from the opponent's attacks (attacks.ts).
  'sm5-118': tool('Ancient Crystal'),
  // Cynthia (Supporter): the hand shuffled into the deck, then 6 cards drawn (as Professor Oak's New Theory).
  'sm5-119': HGSS1_TRAINERS['hgss1-101']!,
  // Cyrus ◇ (Supporter): with a Water or Metal Pokémon in play, the opponent keeps 2 Benched Pokémon and shuffles the others into their deck.
  'sm5-120': {
    supporter: true,
    blocked: (s) => (inPlay(s.me).some((p) => hasType(inPlayDef(s.cards, p), 'water') || hasType(inPlayDef(s.cards, p), 'metal')) ? null : "You can't play Cyrus ◇ without a Water or Metal Pokémon in play"),
    play(ctx) {
      if (ctx.opp.bench.filter(Boolean).length <= 2) return ctx.log('Cyrus ◇: your opponent has 2 or fewer Benched Pokémon.');
      ctx.state.pendingChoice = { player: ctx.opp.id, source: 'Cyrus ◇', kind: 'narrowGym', limit: 2, toDeck: true };
    },
  },
  // Electric Memory, Fire Memory: the Silvally-GX it's attached to is a Lightning, Fire Pokémon (inPlayDef).
  'sm5-121': tool('Electric Memory'),
  'sm5-123': tool('Fire Memory'),
  // Escape Board: 1 less Retreat Cost, and it retreats while Asleep or Paralyzed (retreatCost, retreatError).
  'sm5-122': tool('Escape Board'),
  // Gardenia (Supporter): 80 healed from one of the player's Pokémon with Grass Energy attached.
  'sm5-124': {
    supporter: true,
    blocked: (s) => (gardeniaTargets(s).length ? null : 'None of your Pokémon with Grass Energy attached have damage counters'),
    choices: (s) => [{ kind: 'pokemon', field: 'target', side: 'own', options: gardeniaTargets(s), prompt: 'Gardenia: heal 80 damage from which of your Pokémon?' }],
    play(ctx) {
      const t = ctx.choices.target ?? gardeniaTargets({ me: ctx.me, cards: ctx.state.cards })[0];
      const p = t === undefined ? null : pokemonAt(ctx.me, t);
      if (!p) return;
      const healed = Math.min(80, p.damage);
      p.damage -= healed;
      ctx.log(`Healed ${healed} damage from ${pokemonName(ctx.state, p)}.`);
    },
  },
  // Looker (Supporter): 3 cards drawn from the bottom of the deck.
  'sm5-126': {
    supporter: true,
    blocked: (s) => (s.deckCount ? null : 'Your deck is empty'),
    play(ctx) {
      const drawn = ctx.me.deck.splice(Math.max(0, ctx.me.deck.length - 3)).reverse();
      ctx.me.hand.push(...drawn);
      ctx.log(`Looker: drew ${drawn.length} card${drawn.length === 1 ? '' : 's'} from the bottom of the deck.`);
    },
  },
  // Looker Whistle: up to 2 Looker from the deck into the hand, shown.
  'sm5-127': {
    blocked: (s) => (s.deckCount ? null : 'Your deck is empty'),
    play: (ctx) => ctx.pend({ kind: 'pickFromDeck', source: 'Looker Whistle', filter: 'trainerNamed', name: 'Looker', count: 2, reveal: true, optional: true }),
  },
  // Mars (Supporter): 2 cards drawn, then a random card discarded from the opponent's hand.
  'sm5-128': {
    supporter: true,
    blocked: (s) => (s.deckCount ? null : 'Your deck is empty'),
    play(ctx) {
      const before = ctx.me.hand.length;
      ctx.draw(ctx.me, 2);
      if (ctx.me.hand.length === before || !ctx.opp.hand.length) return;
      const [r, next] = nextRandom(ctx.state.rngState);
      ctx.state.rngState = next;
      const [card] = ctx.opp.hand.splice(Math.floor(r * ctx.opp.hand.length), 1);
      toDiscard(ctx.opp, card!);
      ctx.log(`Mars: discarded ${lookupCard(ctx.state.cards, card!.defId).name} from the hand at random.`, ctx.opp.id);
    },
  },
  // Missing Clover.
  'sm5-129': missingClover,
  // Mt. Coronet (Stadium): once during each player's turn, 2 Metal Energy cards from their discard pile into their hand.
  'sm5-130': {
    stadium: true,
    stadiumBlocked: (me, cards) => (me.discard.some((c) => lookupCard(cards, c.defId).kind === 'energy' && energyCardOf(cards, c, 'metal')) ? null : 'Mt. Coronet: you have no Metal Energy cards in your discard pile'),
    useStadium({ state, me }) {
      state.pendingChoice = { player: me.id, source: 'Mt. Coronet', kind: 'discardToHand', count: 2, energyType: 'metal', exact: true };
    },
  },
  // Order Pad: heads, an Item card from the deck into the hand, shown.
  'sm5-131': {
    blocked: (s) => (s.deckCount ? null : 'Your deck is empty'),
    play(ctx) {
      if (!ctx.flip()) return ctx.log('Order Pad did nothing.');
      ctx.pend({ kind: 'pickFromDeck', source: 'Order Pad', filter: 'item', reveal: true, optional: true });
    },
  },
  // Pokémon Fan Club (Supporter): as Flashfire's.
  'sm5-133': XY2_TRAINERS['xy2-94']!,
  // Unidentified Fossil: a 60-HP Colorless Basic Pokémon in play, with Prize cards and Special Conditions as any Pokémon's.
  'sm5-134': { asPokemon: { hp: 60, full: true } },
  // Volkner (Supporter): an Item card and a Lightning Energy card from the deck into the hand, shown (as Steven).
  'sm5-135': {
    supporter: true,
    blocked: (s) => (s.deckCount ? null : 'Your deck is empty'),
    play(ctx) {
      ctx.pend({ kind: 'pickFromDeck', source: 'Volkner', filter: 'item', reveal: true, optional: true });
      (ctx.state.queuedChoices ??= []).push({ player: ctx.me.id, source: 'Volkner', kind: 'pickFromDeck', filter: 'typedEnergy', type: 'lightning', reveal: true, optional: true });
    },
  },
};
