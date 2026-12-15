// Guardians Rising (sm2) Trainer cards, by card id. Choice Band is a Pokémon Tool read where it applies (`toolMore`); Aether
// Paradise Conservation Area and Altar of the Sunne are Stadiums read in attacks.ts (the damage taken, Weakness), Altar of the
// Moone a Stadium's `retreatModifier`, Brooklet Hill a Stadium used once during each player's turn; the rest are Items and
// Supporters. Energy Recycler reprints Ancient Origins' word for word; Hau is Cheren, Max Potion Emerging Powers', Enhanced
// Hammer and Rare Candy Dark Explorers' (their words differ only in "attached to" and "If you do"); Mallow is Oracle's search.
// Field Blower is Tool Scrapper's with Stadium cards too. Hau and Rare Candy reprint Sun & Moon's (sm1-120, sm1-129) and are
// played here until Sun & Moon's effects are done; the set's alternate prints play as their first prints in it.
// Agreed with the user (2026-12-15), from the text: Aether Paradise Conservation Area's 30 less is after Weakness and Resistance, for a
// Basic Grass or Basic Lightning Pokémon (Active or Benched) the attacking player's opponent owns; Altar of the Moone reads "any
// Psychic or Darkness Energy attached" as Energy providing it (Rainbow Energy too, as Fairy Garden), 2 less, never below 0;
// Brooklet Hill's search may find nothing, and can't be used with a full Bench; Aqua Patch's Water Energy card is basic or
// Special; Energy Loto's Energy card is any kind, the rest shuffled back; Field Blower picks 1 or 2 cards in one go (Tool
// Scrapper's reading: not a Tool on an Active Pokémon Legendary Body guards, nor the opponent's under Bright Veil); Hala's 7
// cards are for a player whose GX marker is turned over; Multi Switch moves an Energy card; Rescue Stretcher's second choice
// shuffles 3 Pokémon, all there are if fewer (both choices need a Pokémon card in the discard pile).
import { hasType, isPokemonCard, isPokemonGX, lookupCard } from '../cards.js';
import { counts, discardTool, energyPool, retireStadium, type InPlayPokemon, type PlayerState } from '../engine.js';
import { itemVeiled, pokemonAt, trainerProof } from '../powers.js';
import { activeStadium, inPlayDef, openBenchSlot, pokemonName, stadiumInPlay } from '../status.js';
import { targetsOf, type TrainerEffect, type TrainerSituation } from '../trainers.js';
import { BW2_TRAINERS } from './bw2-trainers.js';
import { BW5_TRAINERS } from './bw5-trainers.js';
import { energyCardOf } from './common.js';
import { tool } from './neo1-trainers.js';

/** The Pokémon Tool cards on the Pokémon in play an Item can reach, either player's (Tool Scrapper's reading). */
const toolsInPlay = (s: Pick<TrainerSituation, 'me' | 'opp' | 'cards'>) =>
  (itemVeiled(s.opp, [s.opp, s.me], s.cards) ? [s.me] : [s.me, s.opp]).flatMap((side) =>
    [side.active, ...side.bench].flatMap((p) => (p && !(side.active === p && trainerProof(side, [s.me, s.opp], s.cards)) ? (p.attached ?? []).filter((a) => a.tool).map((a) => a.card) : [])),
  );

/** Field Blower's options: the Tools above, and the Stadium card in play. */
const blowable = (s: TrainerSituation) => [...toolsInPlay(s), ...(s.stadiumCard ? [s.stadiumCard] : [])];

/** The Water Energy cards in the discard pile, basic or Special (Aqua Patch). */
const waterInDiscard = (s: TrainerSituation) => s.me.discard.filter((c) => lookupCard(s.cards, c.defId).kind === 'energy' && energyCardOf(s.cards, c, 'water'));
/** The player's Benched Water Pokémon (Aqua Patch). */
const waterBench = (s: TrainerSituation) => targetsOf(s.me).filter((t) => t !== 'active' && hasType(inPlayDef(s.cards, pokemonAt(s.me, t)!), 'water'));

/** The player's Benched Pokémon with an Energy card attached (Multi Switch). */
const switchFrom = (s: TrainerSituation) => targetsOf(s.me).filter((t) => t !== 'active' && pokemonAt(s.me, t)!.energy.some((e) => !e.provides));

/** The Pokémon cards in the discard pile (Rescue Stretcher). */
const pokemonInDiscard = (s: TrainerSituation) => s.me.discard.filter((c) => isPokemonCard(lookupCard(s.cards, c.defId)));

const MALLOW: TrainerEffect = {
  supporter: true,
  blocked: (s) => (s.deckCount ? null : 'Your deck is empty'),
  play: (ctx) => ctx.pend({ kind: 'oracle', source: 'Mallow', picked: [] }),
};
const AQUA_PATCH: TrainerEffect = {
  blocked: (s) => (!waterInDiscard(s).length ? 'No Water Energy cards in your discard pile' : waterBench(s).length ? null : 'You have no Benched Water Pokémon'),
  choices: (s) => [
    { kind: 'cards', field: 'discardUids', min: 1, max: 1, options: waterInDiscard(s), prompt: 'Choose a Water Energy card from your discard pile' },
    { kind: 'pokemon', field: 'target', side: 'own', options: waterBench(s), prompt: 'Attach it to one of your Benched Water Pokémon' },
  ],
  play(ctx) {
    const card = ctx.me.discard.find((c) => c.uid === ctx.choices.discardUids![0])!;
    const p = pokemonAt(ctx.me, ctx.choices.target!)!;
    ctx.me.discard = ctx.me.discard.filter((c) => c !== card);
    p.energy.push(card);
    ctx.log(`Attached ${lookupCard(ctx.state.cards, card.defId).name} from the discard pile to ${pokemonName(ctx.state, p)}.`);
  },
};
const ENHANCED_HAMMER = BW5_TRAINERS['bw5-94']!;
const FIELD_BLOWER: TrainerEffect = {
  blocked: (s) => (blowable(s).length ? null : 'There is no Pokémon Tool or Stadium card in play'),
  choices: (s) => [{ kind: 'cards', field: 'discardUids', min: 1, max: 2, options: blowable(s), prompt: 'Choose up to 2 Pokémon Tool and Stadium cards in play to discard' }],
  play(ctx) {
    const picked = ctx.choices.discardUids ?? [];
    for (const side of [ctx.me, ctx.opp] as PlayerState[]) {
      for (const p of [side.active, ...side.bench].filter((q): q is InPlayPokemon => !!q)) {
        for (const found of (p.attached ?? []).filter((a) => a.tool && picked.includes(a.card.uid))) {
          discardTool(ctx.state, side, p, found.card.uid);
          ctx.log(`Discarded ${lookupCard(ctx.state.cards, found.card.defId).name} from ${pokemonName(ctx.state, p)}.`, side.id);
        }
      }
    }
    const stadium = stadiumInPlay(ctx.state);
    if (stadium && picked.includes(stadium.card.uid)) {
      ctx.log(`Discarded ${lookupCard(ctx.state.cards, stadium.card.defId).name}.`);
      retireStadium(ctx.state);
    }
  },
};
const MAX_POTION = BW2_TRAINERS['bw2-94']!;

export const SM2_TRAINERS: Record<string, TrainerEffect> = {
  // Aether Paradise Conservation Area (Stadium): Basic Grass and Lightning Pokémon take 30 less from the opponent's attacks (attacks.ts).
  'sm2-116': { stadium: true },
  // Altar of the Moone (Stadium): each Pokémon with Psychic or Darkness Energy attached retreats for 2 less.
  'sm2-117': { stadium: true, retreatModifier: (_, p, cards) => (energyPool(p, cards).some((e) => counts(e, 'psychic') || counts(e, 'darkness')) ? -2 : 0) },
  // Altar of the Sunne (Stadium): Fire and Metal Pokémon have no Weakness (attacks.ts).
  'sm2-118': { stadium: true },
  // Aqua Patch: a Water Energy card from the discard pile onto 1 of the player's Benched Water Pokémon.
  'sm2-119': AQUA_PATCH,
  // Brooklet Hill (Stadium): once during each player's turn, a Basic Water or Fighting Pokémon from their deck onto their Bench.
  'sm2-120': {
    stadium: true,
    stadiumBlocked: (me, cards) => (openBenchSlot(me, cards) < 0 ? 'Brooklet Hill: your Bench is full' : null),
    useStadium({ state, me }) {
      if (openBenchSlot(me, state.cards, activeStadium(state)?.card) < 0) return;
      state.pendingChoice = { player: me.id, source: 'Brooklet Hill', kind: 'pickFromDeck', filter: 'basicTypes', types: ['water', 'fighting'], toBench: true, optional: true };
    },
  },
  // Choice Band: its Pokémon's attacks do 30 more to the opponent's Active Pokémon-GX or Pokémon-EX.
  'sm2-121': { ...tool('Choice Band'), toolMore: (_, defender) => (isPokemonGX(defender) || defender.pokemonEX ? 30 : 0) },
  // Energy Loto: of the top 7 cards, an Energy card may go into the hand, shown; the rest shuffled back.
  'sm2-122': {
    blocked: (s) => (s.deckCount ? null : 'Your deck is empty'),
    play: (ctx) => ctx.pend({ kind: 'pickFromTop', source: 'Energy Loto', looked: ctx.me.deck.slice(0, 7).map((c) => c.uid), take: 1, basicEnergy: true, anyEnergy: true, one: true }),
  },
  // Enhanced Hammer: as Dark Explorers'.
  'sm2-124': ENHANCED_HAMMER,
  'sm2-125': FIELD_BLOWER,
  // Hala (Supporter): the hand shuffled into the deck; 7 cards drawn if the player's GX attack is used, 4 if not.
  'sm2-126': {
    supporter: true,
    play(ctx) {
      const hand = ctx.me.hand.splice(0);
      ctx.shuffleIntoDeck(ctx.me, hand);
      ctx.log(`Shuffled ${hand.length} card${hand.length === 1 ? '' : 's'} from the hand into the deck.`);
      ctx.draw(ctx.me, ctx.me.gxUsed ? 7 : 4);
    },
  },
  // Mallow (Supporter): 2 cards from the deck on top of it, in any order (Oracle's search).
  'sm2-127': MALLOW,
  // Max Potion: as Emerging Powers'.
  'sm2-128': MAX_POTION,
  // Multi Switch: an Energy card from 1 of the player's Benched Pokémon to the Active Pokémon.
  'sm2-129': {
    blocked: (s) => (switchFrom(s).length ? null : 'None of your Benched Pokémon have Energy attached'),
    choices(s, c) {
      const specs: ReturnType<NonNullable<TrainerEffect['choices']>> = [{ kind: 'pokemon', field: 'target', side: 'own', options: switchFrom(s), prompt: 'Choose one of your Benched Pokémon to move an Energy from' }];
      const from = c.target === undefined ? null : pokemonAt(s.me, c.target);
      return from ? [...specs, { kind: 'cards', field: 'energyUids', min: 1, max: 1, options: from.energy.filter((e) => !e.provides), prompt: 'Choose an Energy card to move to your Active Pokémon' }] : specs;
    },
    play(ctx) {
      const from = pokemonAt(ctx.me, ctx.choices.target!);
      const to = ctx.me.active;
      const card = from?.energy.find((e) => e.uid === ctx.choices.energyUids?.[0]);
      if (!from || !to || !card) return;
      from.energy = from.energy.filter((e) => e !== card);
      to.energy.push(card);
      ctx.log(`Moved ${lookupCard(ctx.state.cards, card.defId).name} from ${pokemonName(ctx.state, from)} to ${pokemonName(ctx.state, to)}.`);
    },
  },
  // Rescue Stretcher: a Pokémon from the discard pile into the hand, or 3 shuffled into the deck.
  'sm2-130': {
    blocked: (s) => (pokemonInDiscard(s).length ? null : 'You have no Pokémon in your discard pile'),
    choices(s, c) {
      const specs: ReturnType<NonNullable<TrainerEffect['choices']>> = [{ kind: 'pick', field: 'pick', options: [0, 1], labels: ['Put a Pokémon from your discard pile into your hand', 'Shuffle 3 Pokémon from your discard pile into your deck'], prompt: 'Rescue Stretcher: choose 1' }];
      if (c.pick === undefined) return specs;
      const n = c.pick === 0 ? 1 : Math.min(3, pokemonInDiscard(s).length);
      return [...specs, { kind: 'cards', field: 'discardUids', min: n, max: n, options: pokemonInDiscard(s), prompt: c.pick === 0 ? 'Choose a Pokémon to put into your hand' : `Choose ${n} Pokémon to shuffle into your deck` }];
    },
    play(ctx) {
      const cards = ctx.me.discard.filter((c) => ctx.choices.discardUids?.includes(c.uid));
      ctx.me.discard = ctx.me.discard.filter((c) => !cards.includes(c));
      const names = cards.map((c) => lookupCard(ctx.state.cards, c.defId).name).join(', ');
      if (ctx.choices.pick === 0) {
        ctx.me.hand.push(...cards);
        ctx.log(`Put ${names} from the discard pile into the hand.`);
      } else {
        ctx.shuffleIntoDeck(ctx.me, cards);
        ctx.log(`Shuffled ${names} from the discard pile into the deck.`);
      }
    },
  },
};
