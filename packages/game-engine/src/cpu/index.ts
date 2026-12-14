// CPU opponents: one file per difficulty, with what they share in shared.ts.
import { captureCheckup, linkLightningWindow, omegaBarrageWindow, type Checkup, type GameAction, type GameState, type PlayerId } from '../engine.js';
import { gymLeaderCpu } from './gym-leader.js';
import { passiveCpu } from './passive.js';
import { trainerCpu } from './trainer.js';
import { attackOptions, bestAttack, megaEvolution, tryAction } from './shared.js';

export { gymLeaderCpu, passiveCpu, trainerCpu };
export { TRAINER_CPU_ENERGY, TRAINER_CPU_PLAYS, TRAINER_CPU_RULES } from './trainer.js';
export type { DamageRange } from './shared.js';

/** A CPU's move in this state, or null when it has nothing to do (it isn't its move). */
export type CpuDecide = (state: GameState, cpuId: PlayerId) => GameAction | null;

/** How hard the CPU plays, easiest first. */
export const CPU_DIFFICULTIES = ['passive', 'trainer', 'gymLeader'] as const;
export type CpuDifficulty = (typeof CPU_DIFFICULTIES)[number];
/** For games without one (GameState.cpuDifficulty). */
export const DEFAULT_CPU_DIFFICULTY: CpuDifficulty = 'gymLeader';
export const CPU_DIFFICULTY_LABELS: Record<CpuDifficulty, string> = { passive: 'Passive', trainer: 'Trainer', gymLeader: 'Gym leader' };

const CPUS: Record<CpuDifficulty, CpuDecide> = { passive: passiveCpu, trainer: trainerCpu, gymLeader: gymLeaderCpu };

/**
 * The CPU that plays at this difficulty. In Link Lightning's window (only attacking or ending the turn left) it ends its turn;
 * in Ω Barrage's it attacks again with its best attack, if it has one (every difficulty), and otherwise ends its turn.
 */
export const cpuFor = (difficulty: CpuDifficulty = DEFAULT_CPU_DIFFICULTY): CpuDecide => (state, cpuId) => {
  if (state.currentPlayer !== cpuId || state.pendingChoice || state.pendingPromotion) return CPUS[difficulty](state, cpuId);
  if (linkLightningWindow(state, cpuId)) return { type: 'END_TURN' };
  if (omegaBarrageWindow(state, cpuId)) {
    const best = bestAttack(attackOptions(state, cpuId));
    return best ? { type: 'ATTACK', attackIndex: best.attackIndex, choices: best.choices } : { type: 'END_TURN' };
  }
  // A Mega Evolution ends the turn: whenever one can be made, it's made in place of attacking or ending the turn, after the
  // turn's other moves (every difficulty, the user's).
  const decided = CPUS[difficulty](state, cpuId);
  return decided?.type === 'END_TURN' || decided?.type === 'ATTACK' ? (megaEvolution(state, cpuId) ?? decided) : decided;
};

/**
 * Applies CPU actions until it's no longer the CPU's move, playing at the game's difficulty unless
 * `decide` is given. `states` has the state after each action, for replaying them one by one, and `checkups` for
 * each the state as its turn's Pokémon Checkup began and ended (null when it didn't end a turn; captureCheckup).
 */
export function runCpu(
  state: GameState,
  cpuId: PlayerId,
  decide: CpuDecide = cpuFor(state.cpuDifficulty),
): { state: GameState; actions: GameAction[]; states: GameState[]; checkups: (Checkup | null)[] } {
  const actions: GameAction[] = [];
  const states: GameState[] = [];
  const checkups: (Checkup | null)[] = [];
  for (let action = decide(state, cpuId); action; action = decide(state, cpuId)) {
    const { result: next, checkup } = captureCheckup(() => tryAction(state, cpuId, action));
    if (!next) throw new Error(`CPU made an illegal move (${action.type})`);
    state = next;
    actions.push(action);
    states.push(state);
    checkups.push(checkup);
    // Every move uses something up (a card, the attachment, the retreat), so this only trips on a bug.
    if (actions.length > 200) throw new Error('CPU is stuck in a loop');
  }
  return { state, actions, states, checkups };
}
