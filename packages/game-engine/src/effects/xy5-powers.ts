// Primal Clash (xy5) Abilities, by card id. Every Ability is a kind of its own (agreed: ABILITY). Several are the engine's own
// rules, named by a flag: Barrier Shrine (trainerLockError), Rock Wall (attacks.ts' barriers), Sap Sipper (`typeBonus`,
// attacks.ts), Miracle Guard (Supreme Victors' Erasing Sound). Nurture and Heal is EX Unseen Forces' Meganium ex's with 30
// healed; Energy Connect is its Ampharos's; Unruly Claw asks a `mayUse` question (unrulyClaw), then the Energy is picked as
// Super Removal's.
// From the text, agreed with the user (2026-12-13): Nurture and Heal's Grass Energy card is basic or Special (energyCardOf), attached as
// any Energy from the hand (the turn's attachment isn't used), the 30 healed only if it was attached; Captivating Rhythm's
// Benched Pokémon is picked before the coin (a held Active Pokémon stays); Barrier Shrine works whichever player's Ninetales it
// is and doesn't stop Stadiums put into play from the deck; Diving Search takes any card, put on top once the deck is shuffled;
// Water Veil works whenever an Energy card from the hand is attached to it, the player's attachment for the turn or an
// effect's; Sparkling Ripples takes any card; Energy Connect moves a basic Energy card (as Ampharos's); Rock Wall counts each
// of the player's working Rhyperior (2 of them, 20 less); Unruly Claw needs an Energy on the opponent's Active Pokémon to ask;
// Miracle Guard covers the player's Benched Pokémon too; Sand Flap's player may be either one, with an empty hand too (they
// draw 4); Sap Sipper adds its 40 to the opponent's Benched Grass Pokémon too, when an attack damages them.
import { lookupCard } from '../cards.js';
import { activeLocked } from '../engine.js';
import { attachBlocked, energyFromHand, ownTargets, pokemonAt, type PowerEffect, type PowerSituation } from '../powers.js';
import { shuffle } from '../rng.js';
import { clearSpecialConditions, evolvedFromHand, hasSpecialCondition, pokemonName, addLog } from '../status.js';
import { swapActive } from '../trainers.js';
import { ABILITY, targetOf } from './common.js';
import { EX10_POWERS } from './ex10-powers.js';
import { energyCardOf } from './ex2.js';

/** The Grass Energy cards in the hand (Nurture and Heal). */
const grassInHand = (s: Pick<PowerSituation, 'me' | 'cards'>) => s.me.hand.filter((c) => lookupCard(s.cards, c.defId).kind === 'energy' && energyCardOf(s.cards, c, 'grass'));

export const XY5_POWERS: Record<string, PowerEffect> = {
  // Sceptile – Nurture and Heal: once a turn, a Grass Energy card from the hand onto one of the player's Pokémon, 30 healed from it.
  'xy5-8': {
    ...ABILITY,
    oncePerTurn: true,
    blocked: (s) => (grassInHand(s).length ? null : 'No Grass Energy cards in your hand'),
    choices: (s, c) => [
      { kind: 'handCard', field: 'cardUid', options: grassInHand(s), prompt: 'Choose a Grass Energy card from your hand' },
      ...(c.cardUid ? [{ kind: 'ownPokemon' as const, field: 'to' as const, options: ownTargets(s.me), prompt: 'Choose one of your Pokémon to attach it to' }] : []),
    ],
    use(ctx) {
      const card = ctx.me.hand.find((c) => c.uid === ctx.choices.cardUid);
      const p = ctx.choices.to === undefined ? null : pokemonAt(ctx.me, ctx.choices.to);
      if (!card || !p) return;
      const blocked = attachBlocked(ctx.state.cards, [ctx.me, ctx.opp], p, card);
      if (blocked) return ctx.log(blocked);
      ctx.me.hand = ctx.me.hand.filter((c) => c !== card);
      p.energy.push(card);
      ctx.log(`Nurture and Heal: attached ${lookupCard(ctx.state.cards, card.defId).name} to ${pokemonName(ctx.state, p)}.`);
      energyFromHand(ctx.state, ctx.me, ctx.choices.to!, card);
      const healed = Math.min(30, p.damage);
      if (healed) {
        p.damage -= healed;
        ctx.log(`Nurture and Heal healed ${healed} damage from ${pokemonName(ctx.state, p)}.`);
      }
    },
  },

  // Ludicolo – Captivating Rhythm: once a turn, a coin; heads, one of the opponent's Benched Pokémon switched in.
  'xy5-12': {
    ...ABILITY,
    oncePerTurn: true,
    blocked: (s) => (s.opp.bench.some(Boolean) ? null : 'Your opponent has no Benched Pokémon'),
    choices: (s) => [{ kind: 'oppPokemon', field: 'oppTo', options: s.opp.bench.flatMap((p, i) => (p ? [i] : [])), prompt: "Choose one of your opponent's Benched Pokémon to switch in (if heads)" }],
    use(ctx) {
      if (!ctx.flip()) return ctx.log('Captivating Rhythm: tails.');
      const locked = activeLocked(ctx.state, ctx.opp.id);
      if (locked) return ctx.log(locked);
      if (typeof ctx.choices.oppTo === 'number' && ctx.opp.bench[ctx.choices.oppTo]) swapActive(ctx.state, ctx.opp, ctx.choices.oppTo);
    },
  },

  // Ninetales – Barrier Shrine: neither player can play Stadium cards from the hand (trainerLockError).
  'xy5-21': { ...ABILITY, barrierShrine: true },

  // Swampert – Diving Search: once a turn, any card from the deck put on top of it, once it's shuffled.
  'xy5-36': {
    ...ABILITY,
    oncePerTurn: true,
    blocked: (s) => (s.counts.deck ? null : 'Your deck is empty'),
    use: (ctx) => ctx.pend({ kind: 'pickFromDeck', source: 'Diving Search', filter: 'any', toTop: true }),
  },

  // Wailord-EX – Water Veil: an Energy card from the hand attached to it, its Special Conditions are removed.
  'xy5-38': {
    ...ABILITY,
    onEnergyFromHand(state, owner, pokemon) {
      if (!hasSpecialCondition(pokemon)) return;
      clearSpecialConditions(pokemon);
      addLog(state, `Water Veil: ${pokemonName(state, pokemon)} has no Special Conditions.`, owner.id);
    },
  },

  // Milotic – Sparkling Ripples: played from the hand to evolve, a card from the discard pile may go into the hand.
  'xy5-44': {
    ...ABILITY,
    onPlayFromHand(state, owner, pokemon) {
      if (evolvedFromHand(pokemon) && owner.discard.length) state.pendingChoice = { player: owner.id, source: 'Sparkling Ripples', kind: 'discardToHand', count: 1, filter: 'any' };
    },
  },

  // Eelektross – Energy Connect: any number of times, a basic Energy from a Benched Pokémon to the Active Pokémon (EX Unseen Forces' Ampharos).
  'xy5-65': { ...EX10_POWERS['ex10-1']!, ...ABILITY },

  // Rhyperior – Rock Wall: the opponent's attacks do 10 less to each of the player's Pokémon, after Weakness and Resistance (barriers).
  'xy5-77': { ...ABILITY, rockWall: 10 },

  // Crawdaunt – Unruly Claw: played from the hand to evolve, an Energy on the opponent's Active Pokémon may be discarded.
  'xy5-92': {
    ...ABILITY,
    onPlayFromHand(state, owner, pokemon) {
      if (!evolvedFromHand(pokemon)) return;
      const opp = Object.values(state.players).find((p) => p !== owner)!;
      if (opp.active?.energy.some((e) => !e.provides)) state.pendingChoice = { player: owner.id, source: 'Unruly Claw', kind: 'mayUse', power: 'unrulyClaw', target: targetOf(owner, pokemon) };
    },
  },

  // Aegislash – Miracle Guard: none of the player's Pokémon has a Weakness (Erasing Sound's rule, attacks.ts).
  'xy5-100': { ...ABILITY, erasingSound: true },

  // Flygon – Sand Flap: once a turn, the player picked shuffles their hand into their deck and draws 4.
  'xy5-110': {
    ...ABILITY,
    oncePerTurn: true,
    choices: () => [{ kind: 'side', field: 'toSide', options: ['opp', 'own'], prompt: 'Sand Flap: which player shuffles their hand into their deck and draws 4 cards?' }],
    use(ctx) {
      const side = ctx.choices.toSide === 'own' ? ctx.me : ctx.opp;
      side.deck.push(...side.hand.splice(0));
      [side.deck, ctx.state.rngState] = shuffle(side.deck, ctx.state.rngState);
      const drawn = side.deck.splice(0, 4);
      side.hand.push(...drawn);
      addLog(ctx.state, `Sand Flap: shuffled the hand into the deck and drew ${drawn.length} card${drawn.length === 1 ? '' : 's'}.`, side.id);
    },
  },

  // Bouffalant – Sap Sipper: its attacks do 40 more to the opponent's Grass Pokémon, before Weakness and Resistance (attacks.ts).
  'xy5-119': { ...ABILITY, typeBonus: { type: 'grass', more: 40 } },
};
