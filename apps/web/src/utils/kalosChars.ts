// X's 3D characters on the Kalos runs' live 3D maps (the user's, 2026-12-14: X's own models in the scene, standing and
// walking, in place of Black's billboard sprites): which model a figure is (kalosCharModels.ts, by
// tools/routes/xy/kalos_chars.py), and the pure parts of playing one (a motion's frame, the way it faces), which
// kalosCharacter.ts draws with three.js. No three.js here, so KalosRouteView can pick models without loading it.
import type { PlayerGender } from '@poke-tcg/shared';
import { KALOS_BOSS_MODELS, KALOS_CLASS_MODELS, KALOS_ENCOUNTER_MODELS, KALOS_FALLBACK_MODELS, KALOS_PLAYER_MODELS } from './kalosCharModels';
import { isWomanTrainer, type Facing } from './overworld';
import type { RouteFigure } from './routeFigures';

/** Where the characters are (apps/web/public): a folder a model, its member of X's archive. */
export const KALOS_CHARS = '/routes/xy/chars/';
const folder = (member: number) => `${KALOS_CHARS}${member}/`;

/** The player's model: Calem, or for the girl Serena. */
export const kalosPlayerModel = (gender: PlayerGender = 'male') => folder(KALOS_PLAYER_MODELS[gender === 'female' ? 'female' : 'male']);

/**
 * A figure's model: a boss's own; a non-battle encounter's NPC's by its sprite (Black's, as the Kalos maps' figures have
 * them); a trainer's by their class, a man's or a woman's (an Ace Trainer for a class with none). Null to keep the
 * billboard sprite (an item ball, a boss with no model).
 */
export function kalosFigureModel(figure: RouteFigure): string | null {
  if (figure.boss) {
    const n = KALOS_BOSS_MODELS[figure.boss];
    return n === undefined ? null : folder(n);
  }
  if (figure.bubble) {
    const n = KALOS_ENCOUNTER_MODELS[(figure.sprite ?? '').replace(/^bw\//, '')];
    return n === undefined ? null : folder(n);
  }
  const trainerClass = figure.title.split(' ').slice(0, -1).join(' ');
  const models = KALOS_CLASS_MODELS[trainerClass] ?? KALOS_FALLBACK_MODELS;
  const n = isWomanTrainer(figure.title) ? (models.f ?? models.m) : (models.m ?? models.f);
  return n === undefined ? null : folder(n);
}

/** The way a character faces, as a turn about the up axis (radians): X's models face +z, the map's south, the screen's down. */
export const FACING_YAW: Record<Facing, number> = { down: 0, right: Math.PI / 2, up: Math.PI, left: -Math.PI / 2 };

/** A yaw turned towards `target` by at most `step` radians, the shorter way round. */
export function turnToward(yaw: number, target: number, step: number): number {
  const d = Math.atan2(Math.sin(target - yaw), Math.cos(target - yaw));
  return Math.abs(d) <= step ? target : yaw + Math.sign(d) * step;
}

/** A walking loop's frames take two tiles' steps (a step of each foot), so its feet keep pace with the tiles walked. */
export const walkFrameRate = (frames: number, stepMs: number) => frames / (2 * stepMs);

/**
 * A motion's pose at frame `f` (fractional; wrapping round the loop) into `out`: its baked skin matrices (`mats`: frames + 1
 * of `bones` 3x4 matrices, row-major) of the two frames either side mixed (row by row, fine between close frames).
 */
export function poseInto(mats: Float32Array, bones: number, frames: number, f: number, out: Float32Array) {
  const at = frames > 0 ? ((f % frames) + frames) % frames : 0;
  const f0 = Math.floor(at);
  const k = at - f0;
  const f1 = Math.min(f0 + 1, frames);
  const n = bones * 12;
  const a = f0 * n;
  const b = f1 * n;
  for (let i = 0; i < n; i++) out[i] = mats[a + i]! * (1 - k) + mats[b + i]! * k;
  return out;
}
