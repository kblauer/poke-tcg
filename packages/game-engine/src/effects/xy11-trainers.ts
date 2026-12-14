// Steam Siege (xy11) Trainer cards, by card id: the ones that aren't word-for-word reprints (bw-reprints.ts; Gardevoir Spirit
// Link and Professor Sycamore play as their first prints). No Special Energy of its own. Ninja Boy is a Supporter; Steelix
// Spirit Link a Pokémon Tool (`spiritLink`); the rest are Items. Armor Fossil Shieldon and Claw Fossil Anorith play as Noble
// Victories' Fossils (`fossilItem`), Captivating Poké Puff as Erika's Perfume (`oppHandBasics`), Ninja Boy as Temperamental
// Weather's switch (`castform`, `fresh`: as Swoop! Teleporter, the new Pokémon may use its Ability), Greedy Dice in engine.ts'
// takePrizes (`greedyDice`).
// From the text, to confirm with the user: Greedy Dice is played for its player as it's taken as a face-down Prize card for a
// Knock Out (no question: it can do no harm), unless they can't play Item cards then; its heads takes 1 more Prize card, which
// may be another Greedy Dice; Ninja Boy's Pokémon in play is any Basic Pokémon (Pokémon-EX too, not a Restored Pokémon), the
// new one any Basic Pokémon card in the deck, keeping everything on the old one, which is shuffled into the deck; Special
// Charge shuffles 1 or 2 Special Energy cards (all there are if fewer, the player picking which).
// Pokémon Ranger (the user's scope, 2026-12-14: option a) removes every lasting effect of attacks, either player's, on both
// players and all their Pokémon (status.ts: `removeAttackEffects`, `removePlayerAttackEffects`, the same list Bodyguard
// reads): on a Pokémon, its `effects` (can't attack or retreat, damage less or more, protections, boosts, Amnesia, changed
// Weakness or type…) and the markers attacks put on it (Char, Lightning Rod, Shock-wave, a Coloring counter, a power
// switched off by an attack); on a player, the locks and boosts attacks set (no Items, no Supporters, every coin tails,
// Protective Flame, Dragon Dance…). Damage and Special Conditions stay, and so does what an Ability, a Poké-Power or
// Poké-Body, a Trainer card or a Stadium did (`notByAttack`; the player fields are recorded as each attack sets them).
// From the text, to confirm with the user: it can't be played with no effect of an attack to remove (as the healing cards
// need something to heal); it does nothing to the opponent's Pokémon with Ω Barrier, nor to an Active Pokémon whose Legendary
// Body keeps Trainer cards off it; an effect tied to a Special Condition goes while the condition stays (Hibernation
// Spore's 2 coins, Endless Darkness, Ferment Poison); the records of what a Pokémon did stay (Leek Slap and other
// once-only attacks, the last attack it used).
import { isBasicInPlay, isBasicPokemon, lookupCard } from '../cards.js';
import { isSpecialEnergy, type InPlayPokemon, type PlayerState } from '../engine.js';
import { pokemonAt } from '../powers.js';
import { shuffle } from '../rng.js';
import { trainerProof } from '../powers.js';
import { attackEffectsOn, inPlayDef, omegaBarrier, playerAttackEffects, removeAttackEffects, removePlayerAttackEffects } from '../status.js';
import { targetsOf, type TrainerEffect, type TrainerSituation } from '../trainers.js';
import { fossilItem } from './bw3-trainers.js';
import { spiritLink } from './xy6-trainers.js';

/** Ninja Boy: the player's Basic Pokémon in play. */
const basicsInPlay = (s: Pick<TrainerSituation, 'me' | 'cards'>) => targetsOf(s.me).filter((t) => isBasicInPlay(inPlayDef(s.cards, pokemonAt(s.me, t)!)));

/** Pokémon Ranger: the Pokémon of `side` it reaches (not the opponent's with Ω Barrier, nor an Active Pokémon with Legendary Body). */
const rangerReaches = (s: Pick<TrainerSituation, 'me' | 'opp' | 'cards'>, side: TrainerSituation['me'] | TrainerSituation['opp']) =>
  [side.active, ...side.bench].filter((p): p is InPlayPokemon => !!p && !(side === s.opp && omegaBarrier(s.cards, p)) && !(side.active === p && trainerProof(side, [s.me, s.opp], s.cards)));

/** Pokémon Ranger: whether any effect of an attack is there to remove. */
const rangerHas = (s: Pick<TrainerSituation, 'me' | 'opp' | 'cards' | 'turn'>) =>
  [s.me, s.opp].some((side) => playerAttackEffects(side, s.turn).length > 0 || rangerReaches(s, side).some((p) => attackEffectsOn(p, s.turn).length > 0));

/** Special Charge: the Special Energy cards in the discard pile. */
const specialsIn = (s: Pick<TrainerSituation, 'me' | 'cards'>) => s.me.discard.filter((c) => isSpecialEnergy(s.cards, c));

export const XY11_TRAINERS: Record<string, TrainerEffect> = {
  // Armor Fossil Shieldon, Claw Fossil Anorith: as Noble Victories' Fossils.
  'xy11-98': fossilItem('Armor Fossil Shieldon', 'Shieldon'),
  'xy11-100': fossilItem('Claw Fossil Anorith', 'Anorith'),
  // Captivating Poké Puff: the opponent's hand shown; any of its Basic Pokémon onto their Bench.
  'xy11-99': {
    play(ctx) {
      ctx.log("Looked at the opponent's hand.");
      ctx.pend({ kind: 'oppHandBasics', source: 'Captivating Poké Puff' });
    },
  },
  // Greedy Dice: played only as it's taken as a face-down Prize card (engine.ts' takePrizes).
  'xy11-102': { greedyDice: true, blocked: () => 'You can play Greedy Dice only as you take it as a face-down Prize card' },
  // Ninja Boy (Supporter): one of the player's Basic Pokémon switched with a Basic Pokémon from the deck, everything staying on it.
  'xy11-103': {
    supporter: true,
    blocked: (s) => (!s.deckCount ? 'Your deck is empty' : basicsInPlay(s).length ? null : 'You have no Basic Pokémon in play'),
    choices: (s) => [{ kind: 'pokemon', field: 'target', side: 'own', options: basicsInPlay(s), prompt: 'Ninja Boy: choose one of your Basic Pokémon to switch' }],
    play(ctx) {
      const names = [...new Set(ctx.me.deck.map((c) => lookupCard(ctx.state.cards, c.defId)).filter(isBasicPokemon).map((d) => d.name))];
      ctx.pend({ kind: 'castform', source: 'Ninja Boy', target: ctx.choices.target!, names, fresh: true });
    },
  },
  // Pokémon Ranger (Supporter): every lasting effect of attacks on each player and their Pokémon removed.
  'xy11-104': {
    supporter: true,
    blocked: (s) => (rangerHas(s) ? null : 'There are no effects of attacks to remove'),
    play(ctx) {
      const s = { me: ctx.me, opp: ctx.opp, cards: ctx.state.cards };
      for (const side of [ctx.me, ctx.opp] as PlayerState[]) {
        removePlayerAttackEffects(side, ctx.turn);
        for (const p of rangerReaches(s, side)) removeAttackEffects(p);
      }
      ctx.log('Removed all effects of attacks on each player and their Pokémon.');
    },
  },
  // Special Charge: 2 Special Energy cards from the discard pile shuffled into the deck.
  'xy11-105': {
    blocked: (s) => (specialsIn(s).length ? null : 'You have no Special Energy cards in your discard pile'),
    choices: (s) => [{ kind: 'cards', field: 'discardUids', min: 1, max: Math.min(2, specialsIn(s).length), options: specialsIn(s), prompt: 'Special Charge: choose 2 Special Energy cards to shuffle into your deck' }],
    play(ctx) {
      const back = specialsIn({ me: ctx.me, cards: ctx.state.cards }).filter((c) => ctx.choices.discardUids?.includes(c.uid)).slice(0, 2);
      ctx.me.discard = ctx.me.discard.filter((c) => !back.includes(c));
      ctx.me.deck.push(...back);
      [ctx.me.deck, ctx.state.rngState] = shuffle(ctx.me.deck, ctx.state.rngState);
      ctx.log(`Shuffled ${back.map((c) => lookupCard(ctx.state.cards, c.defId).name).join(', ') || 'nothing'} from the discard pile into the deck.`);
    },
  },
  // Steelix Spirit Link: becoming M Steelix-EX doesn't end the turn.
  'xy11-106': spiritLink('Steelix Spirit Link', 'M Steelix-EX'),
};
