// Roaring Skies (xy6) Abilities, by card id. Every Ability is a kind of its own (agreed: ABILITY). Several are the engine's own
// rules, named by a flag: Miraculous Scales (attacks.ts, with Plasma Steel), Tool Concealment (refreshHideout's `toolsMuted`:
// toolOf finds no Pokémon Tool working, heldTool still finds it attached), Jewel Armor (Black & White Blastoise's Shell Shield,
// `benchImmuneAll`), Exoskeleton (`damageReduction`), Dragon Road (retreatCost), Clear Humming (attacks.ts, as Green Shield).
// Cursed Eyes is EX Power Keepers' Absol ex's; Set Up, Serene Grace and Max Wind ask a `mayUse` question (setUpSix,
// sereneGraceEight as Great Encounters' Togekiss's with 8 cards, maxWind, then removeDamage's `all`).
// From the text, agreed with the user (2026-12-13): Wing Buzz discards any card from the hand, only as the Active Pokémon, once a turn
// (whichever Ninjask, each its own); Miraculous Scales prevents only damage (not other effects), from the opponent's
// Pokémon-EX (Mega Evolution Pokémon too), not from Pokémon-ex; Tool Concealment works whichever player's Banette it is and
// stops every Pokémon Tool's effect (Spirit Links, Team Flare Hyper Gear too), but a Tool is still attached (one Tool each,
// Garbotoxin's "has a Pokémon Tool attached", Tool-counting attacks and Tool removal see it); Cursed Eyes moves 3 damage counters
// (all it has, if fewer); Serene Grace's Energy may go to any of the player's Pokémon; Jewel Armor as Shell Shield; Max Wind
// heals one of the player's Pokémon (the evolved one too) and asks only when one has damage; Exoskeleton is 10 less after
// Weakness and Resistance from any attack (the player's own too, as Expedition's); Dragon Road's Stadium is either player's,
// each Hydreigon-EX taking 2 off (they add up); Turboblaze's Fire Energy card is basic or Special (energyCardOf), attached as
// any Energy from the hand (not the turn's attachment), only as the Active Pokémon; Clear Humming covers the player's Colorless
// Pokémon only, Benched ones too (Wide Lens); Set Up draws until 6 as it's benched from the hand.
import { hasType, lookupCard } from '../cards.js';
import { attachBlocked, energyFromHand, ownTargets, pokemonAt, type PowerEffect, type PowerSituation } from '../powers.js';
import { toDiscard, addLog, evolvedFromHand, inPlayDef, pokemonName } from '../status.js';
import { BW7_POWERS } from './bw7-powers.js';
import { ABILITY, targetOf } from './common.js';
import { EX16_POWERS } from './ex16-powers.js';
import { energyCardOf } from './ex2.js';

/** Turboblaze: the Fire Energy cards in the hand. */
const fireInHand = (s: Pick<PowerSituation, 'me' | 'cards'>) => s.me.hand.filter((c) => lookupCard(s.cards, c.defId).kind === 'energy' && energyCardOf(s.cards, c, 'fire'));

/** Turboblaze: the player's Dragon Pokémon. */
const dragons = (s: Pick<PowerSituation, 'me' | 'cards'>) => ownTargets(s.me).filter((t) => hasType(inPlayDef(s.cards, pokemonAt(s.me, t)!), 'dragon'));

export const XY6_POWERS: Record<string, PowerEffect> = {
  // Beautifly – Miraculous Scales: no damage to it from the opponent's Pokémon-EX's attacks (attacks.ts).
  'xy6-5': { ...ABILITY, miraculousScales: true },

  // Ninjask – Wing Buzz: once a turn, as the Active Pokémon, a card from the hand discarded; then the opponent's top card discarded.
  'xy6-10': {
    ...ABILITY,
    oncePerTurn: true,
    blocked: (s) => (s.source !== 'active' ? 'Ninjask must be your Active Pokémon' : s.me.hand.length ? null : 'Your hand is empty'),
    choices: (s) => [{ kind: 'handCard', field: 'cardUid', options: s.me.hand, prompt: 'Choose a card from your hand to discard' }],
    use(ctx) {
      const card = ctx.me.hand.find((c) => c.uid === ctx.choices.cardUid);
      if (!card) return;
      ctx.me.hand = ctx.me.hand.filter((c) => c !== card);
      toDiscard(ctx.me, card);
      ctx.log(`Wing Buzz: discarded ${lookupCard(ctx.state.cards, card.defId).name}.`);
      const top = ctx.opp.deck.shift();
      if (!top) return ctx.log("Your opponent's deck is empty.");
      toDiscard(ctx.opp, top);
      addLog(ctx.state, `Wing Buzz: discarded ${lookupCard(ctx.state.cards, top.defId).name} from the top of the deck.`, ctx.opp.id);
    },
  },

  // Banette – Tool Concealment: every Pokémon Tool card in play has no effect (refreshHideout, toolOf).
  'xy6-31': { ...ABILITY, toolConcealment: true },

  // Absol – Cursed Eyes: benched from the hand, 3 damage counters may move between the opponent's Pokémon (EX Power Keepers' Absol ex).
  'xy6-40': { ...ABILITY, onPlayFromHand: EX16_POWERS['ex16-92']!.onPlayFromHand },

  // Togekiss – Serene Grace: played from the hand to evolve, basic Energy cards from the top 8 may go onto the player's Pokémon.
  'xy6-46': {
    ...ABILITY,
    onPlayFromHand(state, owner, pokemon) {
      if (evolvedFromHand(pokemon) && owner.deck.length) state.pendingChoice = { player: owner.id, source: 'Serene Grace', kind: 'mayUse', power: 'sereneGraceEight', target: targetOf(owner, pokemon) };
    },
  },

  // Carbink – Jewel Armor: on the Bench, no damage to it from any attack (Black & White Blastoise's Shell Shield).
  'xy6-47': { ...BW7_POWERS['bw7-29']!, ...ABILITY },

  // Dragonite – Max Wind: played from the hand to evolve, all damage may be healed from one of the player's Pokémon.
  'xy6-51': {
    ...ABILITY,
    onPlayFromHand(state, owner, pokemon) {
      if (evolvedFromHand(pokemon) && [owner.active, ...owner.bench].some((p) => p && p.damage >= 10)) state.pendingChoice = { player: owner.id, source: 'Max Wind', kind: 'mayUse', power: 'maxWind', target: targetOf(owner, pokemon) };
    },
  },

  // Shelgon – Exoskeleton: 10 less damage from attacks, after Weakness and Resistance.
  'xy6-56': { ...ABILITY, damageReduction: 10 },

  // Hydreigon-EX – Dragon Road: while any Stadium card is in play, its player's Dragon Pokémon retreat for 2 less (retreatCost).
  'xy6-62': { ...ABILITY, dragonRoad: 2 },

  // Reshiram – Turboblaze: once a turn, as the Active Pokémon, a Fire Energy card from the hand onto one of the player's Dragon Pokémon.
  'xy6-63': {
    ...ABILITY,
    oncePerTurn: true,
    blocked: (s) => (s.source !== 'active' ? 'Reshiram must be your Active Pokémon' : !fireInHand(s).length ? 'No Fire Energy cards in your hand' : dragons(s).length ? null : 'You have no Dragon Pokémon'),
    choices: (s, c) => [
      { kind: 'handCard', field: 'cardUid', options: fireInHand(s), prompt: 'Choose a Fire Energy card from your hand' },
      ...(c.cardUid ? [{ kind: 'ownPokemon' as const, field: 'to' as const, options: dragons(s), prompt: 'Choose one of your Dragon Pokémon to attach it to' }] : []),
    ],
    use(ctx) {
      const card = ctx.me.hand.find((c) => c.uid === ctx.choices.cardUid);
      const p = ctx.choices.to === undefined ? null : pokemonAt(ctx.me, ctx.choices.to);
      if (!card || !p || !hasType(inPlayDef(ctx.state.cards, p), 'dragon')) return;
      const blocked = attachBlocked(ctx.state.cards, [ctx.me, ctx.opp], p, card);
      if (blocked) return ctx.log(blocked);
      ctx.me.hand = ctx.me.hand.filter((c) => c !== card);
      p.energy.push(card);
      ctx.log(`Turboblaze: attached ${lookupCard(ctx.state.cards, card.defId).name} to ${pokemonName(ctx.state, p)}.`);
      energyFromHand(ctx.state, ctx.me, ctx.choices.to!, card);
    },
  },

  // Altaria – Clear Humming: the player's Colorless Pokémon have no Weakness (attacks.ts).
  'xy6-74': { ...ABILITY, noWeaknessType: 'colorless' },

  // Shaymin-EX – Set Up: benched from the hand, the player may draw until they have 6 cards.
  'xy6-77': {
    ...ABILITY,
    onPlayFromHand(state, owner, pokemon) {
      if (!pokemon.evolvedFrom.length && owner.bench.includes(pokemon) && owner.hand.length < 6 && owner.deck.length) state.pendingChoice = { player: owner.id, source: 'Set Up', kind: 'mayUse', power: 'setUpSix', target: targetOf(owner, pokemon) };
    },
  },
};
