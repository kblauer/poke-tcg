// Forbidden Light (sm6) Abilities, by card id. Every Ability is a kind of its own (agreed: ABILITY). Abilities on cards that
// reprint an SM Black Star Promo word for word are keyed on the promo, their first print (Malamar SM117). Ultra Prism's reprints
// (Unidentified Fossil) are sm5's. Poison Point plays as Plasma Storm's Venipede line's, Magnetic Circuit as Phantom Forces'
// Magnezone's, Earthen Aura as Shining Spirit, Flaming Fighter as Scorching Scales with 6 damage counters, First Law as Crystal
// Body (the opponent's attacks do nothing to it but damage), Psychic Recharge as Dynamotor with Psychic Energy, Gale Shuriken and
// Shuriken Flurry as Sneaky Bite (any of the opponent's Pokémon, the Active one too), Abnormal Outbreak's search as Signs of
// Evolution's, Unnerve as Ω Barrier (the opponent's Item and Supporter cards are its Trainer cards but Tools and Stadiums;
// refreshHideout's `unnerved`).
// From the text (to confirm with the user): Blessings of the Frost's Grass Energy card is basic or Special, to any of the
// player's Pokémon; Abnormal Outbreak can be used only on turn 2 (the first turn of the player going second); Evolutionary
// Advantage lifts only the first-turn rule (a Flabébé played that turn still can't evolve); Mystical Torch can't be used without
// an opponent's Active Pokémon, and their protections from Special Conditions apply; Frubbles needs Energy providing Water
// attached; Jet Geyser's Water Energy card is basic or Special and the opponent picks the Pokémon switched in; Silent Waves needs
// an Azelf of the player's anywhere in play; Final Hour asks the player for one of the opponent's Pokémon as it's Knocked Out;
// Tyrannical Heart counts every Pokémon in play, Active and Benched; Princess's Cheers adds up only on the Bench (a ◇ card is
// one a deck); Wondrous Gift's Item card is picked before the flip (nothing is learnt from it), and it can't be used with none
// in the discard pile; Hydration heals 20 whenever a Water Energy card (basic or Special) is attached from the hand to it;
// Sticky Membrane is 1 Colorless more for any of the opponent's Pokémon's attacks (as Nervous Seed for every Pokémon); Roto
// Motor counts Pokémon Tool cards in the discard pile as the attack is used.
import { lookupCard } from '../cards.js';
import { afflictBetweenTurns, counts, energyPool, type InPlayPokemon } from '../engine.js';
import { pokemonAt, type PowerEffect, type PowerSituation } from '../powers.js';
import { addLog, evolvedFromHand, pokemonName, toDiscard } from '../status.js';
import { isItemCard, swapActive, type PendingChoice } from '../trainers.js';
import { BW7_POWERS } from './bw7-powers.js';
import { ABILITY, benchedSlots, energyCardOf, inPlay } from './common.js';
import { XY3_POWERS } from './xy3-powers.js';
import { XY8_POWERS } from './xy8-powers.js';

/** "When you play this Pokémon from your hand to evolve 1 of your Pokémon, you may put N damage counters on 1 of your opponent's Pokémon" (Gale Shuriken, Shuriken Flurry). */
const shurikenOnEvolve = (n: number, source: string): PowerEffect => ({
  ...ABILITY,
  onPlayFromHand(state, owner, pokemon) {
    if (!evolvedFromHand(pokemon)) return;
    const opp = Object.values(state.players).find((p) => p !== owner)!;
    if (inPlay(opp).length) state.pendingChoice = { player: owner.id, source, kind: 'placeCounters', count: n, active: true, together: true, optional: true };
  },
});

/** Psychic Energy cards (basic or Special) in the discard pile. */
const discardPsychic = (s: PowerSituation) => s.me.discard.filter((c) => lookupCard(s.cards, c.defId).kind === 'energy' && energyCardOf(s.cards, c, 'psychic'));

/** Water Energy cards (basic or Special) in the hand. */
const handWater = (s: Pick<PowerSituation, 'me' | 'cards'>) => s.me.hand.filter((c) => lookupCard(s.cards, c.defId).kind === 'energy' && energyCardOf(s.cards, c, 'water'));

/** Item cards in the discard pile. */
const discardItems = (s: PowerSituation) => s.me.discard.filter((c) => isItemCard(s.cards, c));

const SHURIKEN_FLURRY = shurikenOnEvolve(3, 'Shuriken Flurry');

export const SM6_POWERS: Record<string, PowerEffect> = {
  // Abomasnow – Blessings of the Frost: played from the hand to evolve, a Grass Energy card from the discard pile may go onto 1 of the player's Pokémon.
  'sm6-4': {
    ...ABILITY,
    onPlayFromHand(state, owner, pokemon) {
      if (!evolvedFromHand(pokemon)) return;
      if (owner.discard.some((c) => lookupCard(state.cards, c.defId).kind === 'energy' && energyCardOf(state.cards, c, 'grass'))) {
        state.pendingChoice = { player: owner.id, source: 'Blessings of the Frost', kind: 'attachFromDiscard', count: 1, type: 'grass', typedCards: true, optional: true };
      }
    },
  },
  // Scatterbug – Abnormal Outbreak: going second, once during the first turn, a Spewpa and a Vivillon from the deck, shown.
  'sm6-5': {
    ...ABILITY,
    oncePerTurn: true,
    blocked: (s) => (s.turn !== 2 ? 'You can use Abnormal Outbreak only if you go second, during your first turn' : s.counts.deck ? null : 'Your deck is empty'),
    use: (ctx) => ctx.pend({ kind: 'pickFromDeck', source: 'Abnormal Outbreak', filter: 'named', name: ['Spewpa', 'Vivillon'], distinct: 'name', reveal: true, optional: true, count: 2 }),
  },
  // Delphox – Mystical Torch: once a turn, the opponent's Active Pokémon Burned.
  'sm6-17': {
    ...ABILITY,
    oncePerTurn: true,
    blocked: (s) => (s.opp.active ? null : 'Your opponent has no Active Pokémon'),
    use(ctx) {
      if (ctx.opp.active) afflictBetweenTurns(ctx.state, ctx.opp.id, ctx.opp.active, 'burned');
    },
  },
  // Pyroar – Unnerve: the opponent's Item and Supporter cards do nothing to it (refreshHideout's `unnerved`, omegaBarrier).
  'sm6-19': { ...ABILITY, unnerve: true },
  // Froakie – Frubbles: no Retreat Cost with Water Energy attached.
  'sm6-21': { ...ABILITY, retreatChange: (p: InPlayPokemon, cards) => (energyPool(p, cards).some((e) => counts(e, 'water')) ? -99 : 0) },
  // Frogadier – Gale Shuriken, Greninja-GX – Shuriken Flurry: played from the hand to evolve, 2 (3) damage counters may go on 1 of the opponent's Pokémon.
  'sm6-23': shurikenOnEvolve(2, 'Gale Shuriken'),
  'sm6-24': SHURIKEN_FLURRY,
  // Volcanion ◇ – Jet Geyser: once a turn, a Water Energy card discarded from the hand; the opponent switches their Active Pokémon.
  'sm6-31': {
    ...ABILITY,
    oncePerTurn: true,
    blocked: (s) => (!handWater(s).length ? 'No Water Energy in your hand' : benchedSlots(s.opp.bench).length && s.opp.active ? null : 'Your opponent has no Benched Pokémon'),
    choices: (s) => (new Set(handWater(s).map((c) => c.defId)).size > 1 ? [{ kind: 'handCard', field: 'cardUid', options: handWater(s), prompt: 'Jet Geyser: discard which Water Energy card?' }] : []),
    use(ctx) {
      const water = handWater({ me: ctx.me, cards: ctx.state.cards });
      const card = water.find((c) => c.uid === ctx.choices.cardUid) ?? water[0];
      if (!card) return;
      ctx.me.hand = ctx.me.hand.filter((c) => c !== card);
      toDiscard(ctx.me, card);
      ctx.log(`Jet Geyser: discarded ${lookupCard(ctx.state.cards, card.defId).name}; your opponent switches their Active Pokémon.`);
      const slots = benchedSlots(ctx.opp.bench);
      if (!ctx.opp.active || !slots.length) return;
      if (slots.length === 1) return void swapActive(ctx.state, ctx.opp, slots[0]!);
      const choice: PendingChoice = { player: ctx.opp.id, source: 'Jet Geyser', kind: 'switchIn' };
      if (ctx.state.pendingChoice) (ctx.state.queuedChoices ??= []).push(choice);
      else ctx.state.pendingChoice = choice;
    },
  },
  // Magnezone – Magnetic Circuit: as Phantom Forces' Magnezone's.
  'sm6-36': XY8_POWERS['xy8-54']!,
  // Rotom – Roto Motor: no Energy in its attacks' costs with 9 or more Pokémon Tool cards in the discard pile (attackError).
  'sm6-40': { ...ABILITY, rotoMotor: true },
  // Mesprit – Silent Waves: with Azelf in play, the opponent's Pokémon have no Resistance (attacks.ts).
  'sm6-42': { ...ABILITY, silentWaves: true },
  // Honedge – Final Hour: as the Active Pokémon, Knocked Out by the opponent's attack's damage, 3 damage counters on 1 of their Pokémon.
  'sm6-46': {
    ...ABILITY,
    onKnockedOutByAttack(state, owner, pokemon, taker) {
      if (owner.active !== pokemon || !inPlay(taker).length) return;
      addLog(state, 'Final Hour: put 3 damage counters on 1 of your opponent\'s Pokémon.', owner.id);
      (state.queuedChoices ??= []).push({ player: owner.id, source: 'Final Hour', kind: 'placeCounters', count: 3, active: true, together: true });
    },
  },
  // Malamar – Psychic Recharge: once a turn, a Psychic Energy card from the discard pile onto 1 of the player's Benched Pokémon.
  'smp-SM117': {
    ...ABILITY,
    oncePerTurn: true,
    blocked: (s) => (!discardPsychic(s).length ? 'No Psychic Energy in your discard pile' : benchedSlots(s.me.bench).length ? null : 'You have no Benched Pokémon'),
    choices: (s) => [
      { kind: 'discardCard', field: 'cardUid', options: discardPsychic(s), prompt: 'Choose a Psychic Energy card from your discard pile' },
      { kind: 'ownPokemon', field: 'to', options: benchedSlots(s.me.bench), prompt: 'Attach it to one of your Benched Pokémon' },
    ],
    use(ctx) {
      const card = ctx.me.discard.find((c) => c.uid === ctx.choices.cardUid);
      const to = ctx.choices.to === undefined || ctx.choices.to === 'active' ? null : pokemonAt(ctx.me, ctx.choices.to);
      if (!card || !to) return;
      ctx.me.discard = ctx.me.discard.filter((c) => c !== card);
      to.energy.push(card);
      ctx.log(`Psychic Recharge: attached ${lookupCard(ctx.state.cards, card.defId).name} to ${pokemonName(ctx.state, to)}.`);
    },
  },
  // Dragalge – Poison Point: as Plasma Storm's Venipede's.
  'sm6-53': BW7_POWERS['bw7-72']!,
  // Infernape – Flaming Fighter: the opponent's Burned Pokémon take 6 damage counters between turns (Scorching Scales' rule).
  'sm6-59': { ...ABILITY, scorchingScales: 60 },
  // Tyrantrum – Tyrannical Heart: with no more Pokémon in play than the opponent, 60 more from its attacks and 30 less to it (attacks.ts).
  'sm6-69': { ...ABILITY, tyrannicalHeart: { more: 60, less: 30 } },
  // Zygarde – Earthen Aura: as Shining Spirit.
  'sm6-71': XY3_POWERS['xy3-63']!,
  // Diancie ◇ – Princess's Cheers: on the Bench, the player's Fighting Pokémon do 20 more to the opponent's Active Pokémon.
  'sm6-74': { ...ABILITY, allyMore: { amount: 20, type: 'fighting', benchedOnly: true } },
  // Flabébé – Evolutionary Advantage: going second, it may evolve during the first turn (evolveError).
  'sm6-83': { ...ABILITY, evolutionaryAdvantage: true },
  // Florges – Wondrous Gift: once a turn, heads, an Item card from the discard pile on top of the deck.
  'sm6-86': {
    ...ABILITY,
    oncePerTurn: true,
    blocked: (s) => (discardItems(s).length ? null : 'No Item cards in your discard pile'),
    choices: (s) => [{ kind: 'discardCard', field: 'cardUid', options: discardItems(s), prompt: 'Wondrous Gift: if heads, which Item card goes on top of your deck?' }],
    use(ctx) {
      if (!ctx.flip()) return ctx.log('Wondrous Gift did nothing.');
      const card = ctx.me.discard.find((c) => c.uid === ctx.choices.cardUid);
      if (!card) return;
      ctx.me.discard = ctx.me.discard.filter((c) => c !== card);
      ctx.me.deck.unshift(card);
      ctx.log(`Wondrous Gift: put ${lookupCard(ctx.state.cards, card.defId).name} on top of the deck.`);
    },
  },
  // Goomy – Sticky Membrane: as the Active Pokémon, the opponent's attacks cost 1 Colorless more (attackError).
  'sm6-91': { ...ABILITY, stickyMembrane: true },
  // Goodra – Hydration: a Water Energy card attached to it from the hand heals 20 from it.
  'sm6-94': {
    ...ABILITY,
    onEnergyFromHand(state, owner, pokemon, _target, energy) {
      if (!energyCardOf(state.cards, energy, 'water') || !pokemon.damage) return;
      const healed = Math.min(20, pokemon.damage);
      pokemon.damage -= healed;
      addLog(state, `Hydration: ${pokemonName(state, pokemon)} healed ${healed} damage.`, owner.id);
    },
  },
  // Arceus ◇ – First Law: the opponent's attacks do nothing to it but damage (Crystal Body's rule).
  'sm6-96': { ...ABILITY, crystalBody: true },
};
