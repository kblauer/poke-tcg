import { hasType, isBasicPokemon, lookupCard } from '../cards.js';
import { inPlayDef, openBenchSlot, activeStadium } from '../status.js';
import { evolveError, handLock, megaEndsTurn, type GameAction, type GameState, type PlayerId, type PlayerState } from '../engine.js';
import { pendingChoiceView } from '../trainers.js';
import { acceptsChallenge, chooseActive, controlledAnswer, isControlled, inPlay, lostWorldWin, optionalCost, pleadAnswer, rpsHand, turnOf } from './shared.js';

/**
 * The 'passive' CPU, with almost no strategy. Besides the moves the rules force (choose an active,
 * promote after a knockout), on its turn it benches every Basic it can, evolves whatever it can,
 * attaches an energy to a Pokémon of the same type, and then ends its turn. It never attacks,
 * retreats or plays Trainers. Returns null when the CPU has nothing to do.
 */
export function passiveCpu(state: GameState, cpuId: PlayerId): GameAction | null {
  const cpu = state.players[cpuId];
  if (!cpu) throw new Error(`Unknown CPU player ${cpuId}`);

  switch (state.phase) {
    case 'setup':
      return chooseActive(state, cpu);
    case 'promote':
      return state.pendingPromotion === cpuId ? { type: 'PROMOTE', slot: cpu.bench.findIndex((p) => p !== null) } : null;
    case 'playing':
      // Choices from its own Pokémon (Pure Body) or the other player's cards (Computer Error, Chain Reaction, Whirlwind: its first benched Pokémon comes in).
      if (isControlled(state, cpuId)) return controlledAnswer(state);
      if (state.pendingChoice) return state.pendingChoice.player === cpuId ? finishSearch(state) : null;
      if (state.currentPlayer !== cpuId) return null;
      return turnAction(state, cpu) ?? { type: 'END_TURN' };
    case 'finished':
      return null;
  }
}

function finishSearch(state: GameState): GameAction {
  const view = pendingChoiceView(state, state.pendingChoice!);
  if (view.kind === 'arrangeTop') return { type: 'RESOLVE_CHOICE', order: view.cards.map((c) => c.uid) };
  if (view.kind === 'challenge') return { type: 'RESOLVE_CHOICE', count: acceptsChallenge(state, state.players[state.pendingChoice!.player]!) ? 1 : 0 };
  // Fairy Power ("any number"): it keeps its Pokémon in play.
  if (view.kind === 'ownPokemon' && view.optional) return { type: 'RESOLVE_CHOICE' };
  // Moon's Invite ("as many as you like"): it moves none, so the question ends.
  if (state.pendingChoice!.kind === 'moveCounters' && state.pendingChoice!.fromSide === 'opp') return { type: 'RESOLVE_CHOICE' };
  if (view.kind === 'ownPokemon' || view.kind === 'oppPokemon') return { type: 'RESOLVE_CHOICE', target: view.options[0] };
  // Computer Error: always the most cards (agreed).
  if (view.kind === 'drawCount') return { type: 'RESOLVE_CHOICE', count: view.max };
  // Lt. Surge's Treaty: the first answer.
  // The first option: Mind Games, Herbal Scent, Fire Boost and Softboiled flip (agreed for Mind Games). Howl, which ends the turn, isn't used.
  const choice = state.pendingChoice!;
  if (choice.kind === 'rps') return { type: 'RESOLVE_CHOICE', count: rpsHand(state) };
  // Psychic Protector, Power Cancel, Charity Tail: only when it makes sense, as the other difficulties (agreed 2026-11-14).
  const cost = optionalCost(turnOf(state, choice.player));
  if (cost) return cost;
  if (choice.kind === 'beforeAttack' && (choice.question === 'plead' || choice.question === 'amazingPlea')) return { type: 'RESOLVE_CHOICE', count: pleadAnswer(state, choice.player, choice.question === 'amazingPlea' ? 80 : 20) };
  if (view.kind === 'options') return { type: 'RESOLVE_CHOICE', count: (choice.kind === 'mayFlip' && choice.power === 'howl') || (choice.kind === 'mayUse' && choice.power === 'retroEnergy') ? 1 : 0 };
  // Attract Energy, Delta Switch ("any number"): its Energy stays where it is.
  if (choice.kind === 'moveAttached' || choice.kind === 'energyAnyWay' || (choice.kind === 'deltaSwitch' && !choice.cardUid)) return { type: 'RESOLVE_CHOICE' };
  // A search onto a full Bench finds nothing (a card picked would be refused: Playground with 5 Benched Pokémon).
  const me = state.players[choice.player]!;
  if (choice.kind === 'pickFromDeck' && choice.toBench && openBenchSlot(me, state.cards, activeStadium(state)?.card) < 0) return { type: 'RESOLVE_CHOICE' };
  const [pick] = view.options;
  return { type: 'RESOLVE_CHOICE', ...(pick && { cardUid: pick.uid }) };
}

/** The next simple move on the CPU's turn, or null when there's nothing left to do. */
function turnAction(state: GameState, cpu: PlayerState): GameAction | null {
  const def = (defId: string) => lookupCard(state.cards, defId);

  // Lost World: the win.
  const won = lostWorldWin(state, cpu.id);
  if (won) return won;
  // Bench every Basic in hand while there's room.
  const emptySlot = openBenchSlot(cpu, state.cards, activeStadium(state)?.card);
  // Heavy Rock-GX, Bell of Silence: not the cards its hand is locked out of.
  const basic = cpu.hand.find((c) => isBasicPokemon(def(c.defId)) && !handLock(def(c.defId), cpu, state.turn));
  if (emptySlot >= 0 && basic) return { type: 'PLAY_BENCH', cardUid: basic.uid, slot: emptySlot };

  // Evolve anything that can evolve.
  for (const card of cpu.hand) {
    const evolution = def(card.defId);
    if (evolution.kind !== 'pokemon' || evolution.stage === 'basic') continue;
    const sides = state.playerOrder.map((id) => state.players[id]!);
    const target = inPlay(cpu).find(([, p]) => !megaEndsTurn(evolution, p) && evolveError(evolution, p, state.cards, state.turn, sides, activeStadium(state)?.card) === null);
    if (target) return { type: 'EVOLVE', cardUid: card.uid, target: target[0] };
  }

  // Attach an energy to a Pokémon of the same type, active first.
  if (!state.energyAttachedThisTurn) {
    for (const card of cpu.hand) {
      const energy = def(card.defId);
      if (energy.kind !== 'energy' || handLock(energy, cpu, state.turn)) continue;
      const target = inPlay(cpu).find(([, p]) => hasType(inPlayDef(state.cards, p), energy.energyType));
      if (target) return { type: 'ATTACH_ENERGY', cardUid: card.uid, target: target[0] };
    }
  }

  return null;
}
