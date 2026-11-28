// The Idle Adventure's inputs (README: Idle Adventure): the player's actions and settings, as the idle package's types.
import { DEX_SIZE, IDLE_GENERATIONS, IDLE_MODES, MAX_AUTO_BALLS, type IdleAction, type IdleGen, type IdleSettings, type UpgradeId } from '@poke-tcg/idle';
import { z } from 'zod';

const uid = z.string().min(1).max(32);

/** The upgrade tree's ids (issue #270), as a literal list for the schemas. */
const UPGRADE_KEYS = ['randomStarters', 'expShare', 'starters', 'shoes', 'itemfinder', 'premier', 'discount', 'luckyEgg', 'amuletCoin', 'mom'] as const satisfies readonly UpgradeId[];

export const idleActionSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('GYM') }),
  z.object({ type: z.literal('CONTINUE') }),
  z.object({ type: z.literal('BACK_ROUTE') }),
  z.object({ type: z.literal('VISIT_STORE') }),
  z.object({ type: z.literal('LEAVE_STORE') }),
  z.object({ type: z.literal('GRIND') }),
  z.object({ type: z.literal('STOP_GRIND') }),
  z.object({ type: z.literal('WILD_GRIND') }),
  z.object({ type: z.literal('TRAINER_GRIND') }),
  z.object({ type: z.literal('CONTINUE_ROUTE') }),
  z.object({ type: z.literal('SET_MODE'), mode: z.enum(IDLE_MODES) }),
  z.object({ type: z.literal('CONTINUE_RUN') }),
  z.object({ type: z.literal('TRAVEL'), area: z.number().int().min(0).max(200) }),
  z.object({ type: z.literal('GRIND_AT'), area: z.number().int().min(0).max(200), kind: z.enum(['wild', 'trainers']), spot: z.string().max(64).optional() }),
  z.object({ type: z.literal('LEGEND'), area: z.number().int().min(0).max(200) }),
  z.object({ type: z.literal('BUY'), item: z.string().min(1).max(40), count: z.number().int().min(1).max(99) }),
  z.object({ type: z.literal('SELL'), item: z.string().min(1).max(40), count: z.number().int().min(1).max(99) }),
  z.object({ type: z.literal('SET_ORDER'), uids: z.array(uid).min(1).max(6) }),
  z.object({ type: z.literal('SET_SLOTS'), uid, slots: z.array(z.string().min(1).max(40)).max(3), auto: z.boolean().optional() }),
  z.object({ type: z.literal('USE_STONE'), uid, item: z.string().min(1).max(40) }),
  z.object({ type: z.literal('GIVE_UP') }),
  z.object({ type: z.literal('CAUGHT_CHOICE'), replace: uid.optional() }),
]) satisfies z.ZodType<IdleAction>;

export const idleSettingsSchema = z.object({
  autoHeal: z.boolean(),
  revives: z.array(z.enum(['last', 'any', 'boss', 'lead'])).max(4),
  autoCatch: z.enum(['off', 'new', 'all']),
  catchMove: z.enum(['basic', 'slot']),
  stopWhenFull: z.boolean(),
  replaceLowest: z.boolean(),
  autoEvolve: z.boolean(),
  autoGrind: z.boolean(),
  autoBalls: z.number().int().min(0).max(MAX_AUTO_BALLS),
  alwaysCatch: z.array(z.number().int().min(1).max(DEX_SIZE)).max(DEX_SIZE),
  catchShinies: z.boolean(),
  // Each upgrade's level (0 to its tiers; the rules never use more than the account bought).
  upgradeLevels: z.object(Object.fromEntries(UPGRADE_KEYS.map((id) => [id, z.number().int().min(0).max(3).optional()])) as Record<UpgradeId, z.ZodOptional<z.ZodNumber>>),
}) satisfies z.ZodType<IdleSettings>;

/** A new run: its starter (one of the three, or a species the account's Pokédex has caught, from the second run on), shiny if one was caught. */
/** A new run: its starter, shiny or not, and its region (one of IDLE_GENERATIONS: Kanto 1, Johto 2). */
const starterInput = z.object({ species: z.number().int().min(1).max(DEX_SIZE), shiny: z.boolean().default(false) });
/** `more`: the other starters (the Starter slots upgrade, issue #270: up to 2 more, the API checking the account's slots). */
export const startIdleInput = starterInput.extend({ gen: z.custom<IdleGen>((g) => (IDLE_GENERATIONS as readonly unknown[]).includes(g), 'Unknown region').default(1), more: z.array(starterInput).max(2).default([]) });
export type StartIdleInput = z.infer<typeof startIdleInput>;
export const idleRunInput = z.object({ runId: z.uuid(), expectedVersion: z.number().int().min(0) });
/** Debug: the next segment at once, played back `speed` times faster (debug mode's ×3: idle.debugNext). */
export const idleDebugNextInput = idleRunInput.extend({ speed: z.number().int().min(1).max(3).default(1) });
export const idleActInput = idleRunInput.extend({ action: idleActionSchema });
/** The battle's ball button: a ball on this tick of the wild battle playing (the tick after the one on screen). */
/** A ball thrown from the battle's buttons: the best ball (never the Master Ball), or the Master Ball's own button (`master`). */
export const idleThrowInput = idleRunInput.extend({ tick: z.number().int().min(1).max(100000), master: z.boolean().default(false) });
/** The player watching a town (idle.here): no version, as it changes nothing but the run's time. */
export const idleHereInput = z.object({ runId: z.uuid() });
/** Changes some of the settings (the rest kept). */
export const idleSettingsInput = idleSettingsSchema.partial();
/** Buying an upgrade's next tier (issue #270). */
export const idleBuyUpgradeInput = z.object({ id: z.enum(UPGRADE_KEYS) });
/** Debug: a warp to an area (the run's party and bag kept). */
export const idleWarpInput = z.object({ runId: z.uuid(), area: z.string().min(1).max(40) });
/** Debug: every ball thrown in the run catches, or not. */
export const idleDebugCatchInput = z.object({ runId: z.uuid(), on: z.boolean() });
