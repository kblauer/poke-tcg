// Phantom Forces (xy4) Abilities, by card id. Every Ability is a kind of its own (agreed: ABILITY). Several are the engine's own
// rules, named by a flag: Bide Barricade (garbotoxinStops, cardPowerError), Fainting Spell (resolveKnockouts, as Stormfront's
// Mismagius), Mighty Shield and High Density Armor (attacks.ts' barriers), Slip Trip (trainerLockError); Gourgantic is a
// `refresh` (refreshHideout), Hyper Hypnosis asks Darkness Shade's question (Majestic Dawn's Darkrai). Metal Links and Dark
// Impulse are Dynamotor's (Noble Victories' Eelektrik) for their own type and Pokémon.
// From the text, agreed with the user (2026-12-13): Flare Command's Fire Energy is any Energy card providing Fire (as XY's readings),
// discarded first, then the opponent's Benched Pokémon the player picks is switched in (a held Active Pokémon stays); Sneaky
// Bite and Surprise Bite put all their damage counters on one of the opponent's Pokémon, as Golbat or Crobat is played from the
// hand to evolve (Rare Candy too, which plays it from the hand); Bide Barricade
// works only while its Wobbuffet is the Active Pokémon, stopping every non-Psychic Pokémon's Ability in play and the Abilities
// used from hands and discard piles (a Pokémon's type there is its printed one); Fainting Spell's Attacking Pokémon is the
// opponent's Active Pokémon as Chandelure is Knocked Out; Gourgantic makes the maximum HP 200 before other HP changes
// (Training Center's 30 is added to it, as Sunbeam); High Density Armor needs no damage counters on Gigalith and works only
// against the opponent's attacks; Hyper Hypnosis is asked each time an Energy card from the hand is attached to Malamar-EX;
// Metal Links and Dark Impulse take a Metal or Darkness Energy card, basic or Special (as Dynamotor), once a turn for each
// Pokémon; Mighty Shield prevents only damage, from any of the opponent's Pokémon with a Special Energy card attached; Slip
// Trip doesn't stop Team Flare Hyper Gear, which goes on the opponent's Pokémon, nor a Tool attached by an effect from the
// deck; Tasting draws 2 cards from the Active Spot.
import { lookupCard } from '../cards.js';
import { activeLocked, counts, energyPool, type InPlayPokemon } from '../engine.js';
import { pokemonAt, type PowerEffect, type PowerSituation } from '../powers.js';
import { toDiscard, cleanCard, evolvedFromHand, pokemonName } from '../status.js';
import { swapActive } from '../trainers.js';
import { ABILITY, inPlay, targetOf } from './common.js';
import { energyCardOf } from './ex2.js';

/** The Energy cards attached to a Pokémon that provide Fire (Flare Command). */
const fireOn = (p: InPlayPokemon, cards: PowerSituation['cards']) => p.energy.filter((e) => !e.provides && energyPool({ ...p, energy: [e] }, cards).some((t) => counts(t, 'fire')));

/** "When you play this Pokémon from your hand to evolve 1 of your Pokémon, you may put N damage counters on 1 of your opponent's Pokémon" (Sneaky Bite, Surprise Bite). */
const biteOnEvolve = (n: number, source: string): PowerEffect => ({
  ...ABILITY,
  onPlayFromHand(state, owner, pokemon) {
    if (!evolvedFromHand(pokemon)) return;
    const opp = Object.values(state.players).find((p) => p !== owner)!;
    if (inPlay(opp).length) state.pendingChoice = { player: owner.id, source, kind: 'placeCounters', count: n, together: true, optional: true };
  },
});

/** "Once during your turn (before your attack), you may attach a [type] Energy card from your discard pile to [where]" (Metal Links, Dark Impulse). */
const energyFromDiscard = (type: 'metal' | 'darkness', name: string, bench: boolean): PowerEffect => {
  const label = type === 'metal' ? 'Metal' : 'Darkness';
  const inDiscard = (s: PowerSituation) => s.me.discard.filter((c) => lookupCard(s.cards, c.defId).kind === 'energy' && energyCardOf(s.cards, c, type));
  const targets = (s: PowerSituation) => (bench ? s.me.bench.flatMap((p, i) => (p ? [i] : [])) : s.me.active ? ['active' as const] : []);
  return {
    ...ABILITY,
    oncePerTurn: true,
    blocked: (s) => (!inDiscard(s).length ? `No ${label} Energy in your discard pile` : targets(s).length ? null : bench ? 'You have no Benched Pokémon' : 'You have no Active Pokémon'),
    choices: (s) => [
      { kind: 'discardCard', field: 'cardUid', options: inDiscard(s), prompt: `Choose a ${label} Energy card from your discard pile` },
      ...(bench ? [{ kind: 'ownPokemon' as const, field: 'to' as const, options: targets(s), prompt: 'Attach it to one of your Benched Pokémon' }] : []),
    ],
    use(ctx) {
      const card = ctx.me.discard.find((c) => c.uid === ctx.choices.cardUid);
      const to = bench ? (ctx.choices.to === undefined || ctx.choices.to === 'active' ? null : pokemonAt(ctx.me, ctx.choices.to)) : ctx.me.active;
      if (!card || !to) return;
      ctx.me.discard = ctx.me.discard.filter((c) => c !== card);
      to.energy.push(card);
      ctx.log(`${name}: attached ${lookupCard(ctx.state.cards, card.defId).name} to ${pokemonName(ctx.state, to)}.`);
    },
  };
};

export const XY4_POWERS: Record<string, PowerEffect> = {
  // Pyroar – Flare Command: once a turn, a Fire Energy attached to it discarded; one of the opponent's Benched Pokémon switched in.
  'xy4-12': {
    ...ABILITY,
    oncePerTurn: true,
    blocked: (s) => (!fireOn(pokemonAt(s.me, s.source)!, s.cards).length ? 'It has no Fire Energy attached' : s.opp.bench.some(Boolean) ? null : 'Your opponent has no Benched Pokémon'),
    choices: (s) => [
      { kind: 'attachedEnergy', field: 'energyUid', options: fireOn(pokemonAt(s.me, s.source)!, s.cards), prompt: 'Flare Command: choose a Fire Energy to discard' },
      { kind: 'oppPokemon', field: 'oppTo', options: s.opp.bench.flatMap((p, i) => (p ? [i] : [])), prompt: "Choose one of your opponent's Benched Pokémon to switch in" },
    ],
    use(ctx) {
      const card = fireOn(ctx.source, ctx.state.cards).find((e) => e.uid === ctx.choices.energyUid);
      if (!card) return;
      ctx.source.energy = ctx.source.energy.filter((e) => e !== card);
      toDiscard(ctx.me, cleanCard(card));
      ctx.log(`Flare Command: discarded ${lookupCard(ctx.state.cards, card.defId).name}.`);
      const locked = activeLocked(ctx.state, ctx.opp.id);
      if (locked) return ctx.log(locked);
      if (typeof ctx.choices.oppTo === 'number') swapActive(ctx.state, ctx.opp, ctx.choices.oppTo);
    },
  },

  // Golbat – Sneaky Bite, Crobat – Surprise Bite: played from the hand to evolve, 2 (3) damage counters may go on 1 of the opponent's Pokémon.
  'xy4-32': biteOnEvolve(2, 'Sneaky Bite'),
  'xy4-33': biteOnEvolve(3, 'Surprise Bite'),

  // Wobbuffet – Bide Barricade: as the Active Pokémon, no Pokémon but Psychic Pokémon has Abilities (garbotoxinStops, cardPowerError).
  'xy4-36': { ...ABILITY, bideBarricade: true },

  // Chandelure – Fainting Spell: Knocked Out by the opponent's attack's damage, heads Knocks the Attacking Pokémon Out (resolveKnockouts).
  'xy4-43': { ...ABILITY, faintingSpell: true },

  // Gourgeist – Gourgantic: with any Grass Energy attached, its maximum HP is 200 (refreshHideout).
  'xy4-45': {
    ...ABILITY,
    refresh(state, _owner, pokemon) {
      if (energyPool(pokemon, state.cards).some((e) => counts(e, 'grass'))) pokemon.hpSet = 200;
    },
  },

  // Gigalith – High Density Armor: with full HP, the opponent's attacks do 50 less to it, after Weakness and Resistance (barriers).
  'xy4-50': { ...ABILITY, fullHpGuard: 50 },

  // Malamar-EX – Hyper Hypnosis: an Energy from the hand attached to it, the opponent's Active Pokémon may be made Asleep.
  'xy4-58': {
    ...ABILITY,
    onEnergyFromHand(state, owner, pokemon) {
      const opp = Object.values(state.players).find((p) => p !== owner)!;
      if (opp.active) state.pendingChoice = { player: owner.id, source: 'Hyper Hypnosis', kind: 'mayUse', power: 'darknessShade', target: targetOf(owner, pokemon) };
    },
  },

  // Bronzong – Metal Links: once a turn, a Metal Energy card from the discard pile onto a Benched Pokémon.
  'xy4-61': energyFromDiscard('metal', 'Metal Links', true),

  // Aegislash-EX – Mighty Shield: no damage from attacks by the opponent's Pokémon with Special Energy attached (barriers).
  'xy4-65': { ...ABILITY, mightyShield: true },
  'xy4-65a': { ...ABILITY, mightyShield: true },

  // Slurpuff – Tasting: once a turn, a card drawn; 1 more as the Active Pokémon.
  'xy4-69': {
    ...ABILITY,
    oncePerTurn: true,
    blocked: (s) => (s.counts.deck ? null : 'Your deck is empty'),
    use(ctx) {
      const drawn = ctx.me.deck.splice(0, ctx.sourceTarget === 'active' ? 2 : 1);
      ctx.me.hand.push(...drawn);
      ctx.log(`Tasting: drew ${drawn.length} card${drawn.length === 1 ? '' : 's'}.`);
    },
  },

  // Hydreigon – Dark Impulse: once a turn, a Darkness Energy card from the discard pile onto the Active Pokémon.
  'xy4-74': energyFromDiscard('darkness', 'Dark Impulse', false),

  // Goodra – Slip Trip: neither player can attach Pokémon Tool cards from the hand (trainerLockError).
  'xy4-77': { ...ABILITY, slipTrip: true },
};

