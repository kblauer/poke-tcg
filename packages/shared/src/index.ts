import { CPU_DIFFICULTIES, DEBUG_CONDITIONS, MAX_BENCH_SLOTS, type AttackChoices, type DebugCommand, type GameAction, type PowerChoices, type TrainerChoices } from '@poke-tcg/game-engine';
import { BERRIES, BOSS_IDS, COIN_OFFERS, COSMETIC_IDS, EQUIP_SLOTS, FLAIR_SLOTS, MAX_BLENDER_RPM, MAX_COOK_FRAMES, MAX_PACKS_AT_ONCE, MIN_COOK_FRAMES, PACK_SETS, ROULETTE_GRID, RUN_TYPE_IDS, SLOT_MACHINES, SLOT_MAX_BET, SLOT_REEL_HEIGHT, STARTER_IDS, TOP_FLOOR, type RunAction, type RunTypeId, type TowerAction } from '@poke-tcg/campaign';
import { z } from 'zod';
import { TRAINER_SPRITES } from './trainer-sprites.js';

export * from './contest.js';
export * from './deck.js';
export * from './idle.js';
export * from './safari.js';
export * from './settings.js';
export * from './trainer-sprites.js';

/** Engine player ids for single-player games. */
export const HUMAN_ID = 'player';
export const CPU_ID = 'cpu';

const benchSlot = z.number().int().min(0).max(MAX_BENCH_SLOTS - 1);
const target = z.union([z.literal('active'), benchSlot]);

const energyType = z.enum(['grass', 'fire', 'water', 'lightning', 'psychic', 'fighting', 'darkness', 'metal', 'colorless', 'dragon', 'fairy']);

/** Answers to an attack's questions (see AttackChoices in the engine). */
const attackChoicesSchema = z.object({
  energyUids: z.array(z.string()).max(60).optional(),
  // -1: not switching, the Defending Pokémon clicked, for a "you may switch first" (Pull In; the engine checks it's one of the attack's options).
  benchSlot: z.number().int().min(-1).max(MAX_BENCH_SLOTS - 1).optional(),
  defenderEnergyUid: z.string().optional(),
  attackIndex: z.number().int().min(0).optional(),
  copyIndex: z.number().int().min(0).optional(),
  copyFrom: target.optional(),
  boost: z.boolean().optional(),
  type: energyType.optional(),
  discardUids: z.array(z.string()).max(60).optional(),
  // -1: the Active Pokémon, for an attack that picks among all of the opponent's Pokémon (Triple Breach).
  benchSlots: z.array(z.number().int().min(-1).max(MAX_BENCH_SLOTS - 1)).max(MAX_BENCH_SLOTS + 1).optional(),
  ownBenchSlots: z.array(z.number().int().min(0).max(MAX_BENCH_SLOTS - 1)).max(MAX_BENCH_SLOTS).optional(),
  deck: z.enum(['own', 'opponent']).optional(),
  // -1: not switching, for a "you may switch" (Teleport Blast).
  ownBenchSlot: z.number().int().min(-1).max(MAX_BENCH_SLOTS - 1).optional(),
  oppTarget: target.optional(),
  oppTo: target.optional(),
  ownTarget: target.optional(),
  ownTo: target.optional(),
  side: z.enum(['own', 'opponent']).optional(),
  oppEnergyUid: z.string().optional(),
  weaknessType: energyType.optional(),
  condition: z.enum(['asleep', 'confused', 'paralyzed', 'poisoned', 'burned']).optional(),
  vermilionFlip: z.boolean().optional(),
  // -1: Charity's "no limit".
  damageCap: z.number().int().min(-1).max(990).optional(),
  amount: z.number().int().min(0).max(60).optional(),
  oppDiscardUid: z.string().optional(),
  answer: z.number().int().min(0).max(1).optional(),
}) satisfies z.ZodType<AttackChoices>;

/** Answers to a Pokémon Power's questions (see PowerChoices in the engine). */
const powerChoicesSchema = z.object({
  from: target.optional(),
  to: target.optional(),
  cardUid: z.string().optional(),
  energyUid: z.string().optional(),
  type: energyType.optional(),
  oppFrom: target.optional(),
  oppTo: target.optional(),
  peek: z.enum(['deck', 'oppDeck', 'oppHand', 'prize', 'oppPrize']).optional(),
  prize: z.number().int().min(0).max(5).optional(),
  counters: z.number().int().min(1).max(30).optional(),
  fromSide: z.enum(['own', 'opp']).optional(),
  toSide: z.enum(['own', 'opp']).optional(),
  energyUid2: z.string().optional(),
}) satisfies z.ZodType<PowerChoices>;

/** Answers to a Trainer's questions (see TrainerChoices in the engine). */
const trainerChoicesSchema = z.object({
  handUids: z.array(z.string()).max(60).optional(),
  discardUids: z.array(z.string()).max(60).optional(),
  target: target.optional(),
  target2: target.optional(),
  oppTarget: target.optional(),
  energyUids: z.array(z.string()).max(60).optional(),
  oppEnergyUids: z.array(z.string()).max(60).optional(),
  stage: z.enum(['stage1', 'stage2']).optional(),
  pick: z.number().int().min(0).max(60).optional(),
  guess: z.number().int().min(0).max(60).optional(),
}) satisfies z.ZodType<TrainerChoices>;

/**
 * Zod drops keys a schema doesn't list, so a choice field missing here would silently never reach the
 * engine. These fail to compile if any field of the engine's choice types is left out.
 */
type Missing<T, S extends z.ZodType> = Exclude<keyof T, keyof z.infer<S>>;
const covers = <T, S extends z.ZodType>(_: [Missing<T, S>] extends [never] ? true : Missing<T, S>) => {};
covers<AttackChoices, typeof attackChoicesSchema>(true);
covers<PowerChoices, typeof powerChoicesSchema>(true);
covers<TrainerChoices, typeof trainerChoicesSchema>(true);

/** A RESOLVE_CHOICE action: every field of the engine's is here (`covers` below), as `satisfies` doesn't catch a dropped optional one. */
const resolveChoiceSchema = z.object({
  type: z.literal('RESOLVE_CHOICE'),
  cardUid: z.string().optional(),
  order: z.array(z.string()).max(10).optional(),
  target: target.optional(),
  count: z.number().int().min(0).max(60).optional(),
});
covers<Extract<GameAction, { type: 'RESOLVE_CHOICE' }>, typeof resolveChoiceSchema>(true);

/** Runtime validation for actions arriving from clients. Kept in sync with GameAction. */
export const gameActionSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('SET_ACTIVE'), cardUid: z.string() }),
  z.object({ type: z.literal('PLAY_BENCH'), cardUid: z.string(), slot: benchSlot }),
  z.object({ type: z.literal('ATTACH_ENERGY'), cardUid: z.string(), target }),
  z.object({ type: z.literal('EVOLVE'), cardUid: z.string(), target }),
  z.object({ type: z.literal('ATTACK'), attackIndex: z.number().int().min(0), choices: attackChoicesSchema.optional() }),
  z.object({ type: z.literal('PROMOTE'), slot: benchSlot }),
  z.object({ type: z.literal('RETREAT'), slot: benchSlot, energyUids: z.array(z.string()).max(60) }),
  z.object({ type: z.literal('USE_POWER'), source: target, choices: powerChoicesSchema.optional() }),
  z.object({ type: z.literal('USE_CARD_POWER'), cardUid: z.string() }),
  z.object({ type: z.literal('PLAY_TRAINER'), cardUid: z.string(), choices: trainerChoicesSchema.optional() }),
  resolveChoiceSchema,
  z.object({ type: z.literal('DISCARD_DOLL'), target }),
  z.object({ type: z.literal('RESET_SETUP') }),
  z.object({ type: z.literal('START_BATTLE'), firstTicket: z.boolean().optional() }),
  z.object({ type: z.literal('USE_STADIUM') }),
  z.object({ type: z.literal('FLIP_FACE_DOWN'), target }),
  z.object({ type: z.literal('DISCARD_SHAPESHIFT'), target }),
  z.object({ type: z.literal('USE_ENERGY'), cardUid: z.string() }),
  z.object({ type: z.literal('USE_TOOL'), target }),
  z.object({ type: z.literal('END_TURN') }),
  z.object({ type: z.literal('CONCEDE') }),
]) satisfies z.ZodType<GameAction>;

/**
 * `covers` for every action at once (#204): each action's schema lists every field of the engine's action of that type,
 * and every action type has a schema. `satisfies` above doesn't catch an optional field left out (Zod would drop it
 * without a word, as it would have START_BATTLE's `firstTicket`), so a new field on any action fails to compile here.
 */
type KeysOf<T> = T extends unknown ? keyof T : never;
type ActionOf<A, T> = A extends { type: T } ? A : never;
type ActionGaps = {
  [T in GameAction['type']]: [ActionOf<z.infer<typeof gameActionSchema>, T>] extends [never]
    ? `${T} has no schema`
    : Exclude<KeysOf<ActionOf<GameAction, T>>, KeysOf<ActionOf<z.infer<typeof gameActionSchema>, T>>> extends infer Missed
      ? [Missed] extends [never]
        ? never
        : `${T} is missing ${Missed & string}`
      : never;
}[GameAction['type']];
const coversActions = (_: [ActionGaps] extends [never] ? true : ActionGaps) => {};
coversActions(true);

export const gameIdInput = z.object({ gameId: z.uuid() });
export const submitActionInput = z.object({
  gameId: z.uuid(),
  /** The state version the client acted on; stale submissions are rejected. */
  expectedVersion: z.number().int().min(0),
  action: gameActionSchema,
});

/** A single battle's opponent: a random trainer with a deck suiting their name, or a boss with their own deck. */
export const singleBattleOpponent = z.discriminatedUnion('kind', [z.object({ kind: z.literal('trainer') }), z.object({ kind: z.literal('boss'), bossId: z.enum(BOSS_IDS) })]);
export type SingleBattleOpponent = z.infer<typeof singleBattleOpponent>;

/** A single battle (outside runs): one of your decks (null: the fixed test deck), the CPU's difficulty and its opponent. */
export const singleBattleInput = z.object({
  deckId: z.uuid().nullable(),
  difficulty: z.enum(CPU_DIFFICULTIES),
  opponent: singleBattleOpponent,
});
export type SingleBattleInput = z.infer<typeof singleBattleInput>;

/** Runtime validation for debug commands (testing cheats; the API refuses them unless debugging is enabled). */
export const debugCommandSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('ADD_TO_HAND'), defId: z.string().min(1).max(64) }),
  z.object({ type: z.literal('DRAW') }),
  z.object({ type: z.literal('SET_HP'), side: z.enum(['self', 'opponent']), target, hp: z.number().int().min(10).max(1000) }),
  z.object({ type: z.literal('SET_CPU_DIFFICULTY'), difficulty: z.enum(CPU_DIFFICULTIES) }),
  z.object({ type: z.literal('SET_CONDITION'), side: z.enum(['self', 'opponent']), condition: z.enum(DEBUG_CONDITIONS), on: z.boolean() }),
  z.object({ type: z.literal('WIN') }),
]) satisfies z.ZodType<DebugCommand>;

/** The Settings page's debug switches (debug.setFlags): unlock everything that's locked, 1,000,000 ₱, Stardust or EXP added. */
export const debugFlagsInput = z.object({ unlockAll: z.boolean().optional() });
/** A debug button adding 1,000,000 to the bank, Stardust or EXP (debug.addCurrency). */
export const debugAddInput = z.object({ currency: z.enum(['bank', 'stardust', 'exp']) });

export const debugInput = z.object({
  gameId: z.uuid(),
  expectedVersion: z.number().int().min(0),
  command: debugCommandSchema,
});

/** A player's move in a run (see RunAction in @poke-tcg/campaign). The server's own actions aren't accepted. Each member with fields `covers` its action, as RESOLVE_CHOICE's does. */
const chooseActionSchema = z.object({ type: z.literal('CHOOSE'), option: z.number().int().min(0).max(5) });
const pickActionSchema = z.object({ type: z.literal('PICK'), index: z.number().int().min(0).max(10) });
const buyActionSchema = z.object({ type: z.literal('BUY'), index: z.number().int().min(0).max(10) });
covers<Extract<RunAction, { type: 'CHOOSE' }>, typeof chooseActionSchema>(true);
covers<Extract<RunAction, { type: 'PICK' }>, typeof pickActionSchema>(true);
covers<Extract<RunAction, { type: 'BUY' }>, typeof buyActionSchema>(true);
export const runActionSchema = z.discriminatedUnion('type', [
  chooseActionSchema,
  z.object({ type: z.literal('ACCEPT') }),
  z.object({ type: z.literal('LEAVE') }),
  z.object({ type: z.literal('CONCEDE') }),
  pickActionSchema,
  buyActionSchema,
]) satisfies z.ZodType<RunAction>;

export const runIdInput = z.object({ runId: z.uuid() });
export const runActInput = z.object({
  runId: z.uuid(),
  /** The run version the client acted on; stale submissions are rejected. */
  expectedVersion: z.number().int().min(0),
  action: runActionSchema,
});
/** Choosing a step's option on the map; for a battle, `deckId` first switches the run to another of the account's decks. */
export const runChooseInput = z.object({
  runId: z.uuid(),
  expectedVersion: z.number().int().min(0),
  option: z.number().int().min(0).max(9),
  deckId: z.uuid().optional(),
});
/** A consumable used in the run under way. */
export const useItemInput = z.object({ runId: z.uuid(), itemId: z.string().min(1).max(64) });
/** A consumable used from the Inventory: in the run under way, or kept for the next run when there's none. */
export const useConsumableInput = z.object({ itemId: z.string().min(1).max(64) });
/** A new run, with one of the account's decks (`deckId`) or, on the account's first run, the starter deck it picks (`starter`): one of them. */
export const startRunInput = z
  .object({ type: z.enum(RUN_TYPE_IDS as [RunTypeId, ...RunTypeId[]]), deckId: z.uuid().optional(), starter: z.enum(STARTER_IDS).optional() })
  .refine((i) => (i.deckId === undefined) !== (i.starter === undefined), { message: 'Pick a deck or a starter deck' });
/** A Battle Tower challenge started with one of the account's decks, on floor 1 or the floor after a checkpoint reached. */
export const startTowerInput = z.object({ deckId: z.uuid(), startFloor: z.number().int().min(1).max(TOP_FLOOR) });
export const towerIdInput = z.object({ towerId: z.uuid() });
/** The attendant's and receptionist's choices: go on, save and stop, take a saved challenge up again, give it up. */
export const towerActionSchema = z.object({ type: z.enum(['CONTINUE', 'SAVE', 'RESUME', 'QUIT']) }) satisfies z.ZodType<TowerAction>;
export const towerActInput = z.object({
  towerId: z.uuid(),
  /** The challenge version the client acted on; stale submissions are rejected. */
  expectedVersion: z.number().int().min(0),
  action: towerActionSchema,
});
export const buyItemInput = z.object({ itemId: z.string().min(1).max(64) });
export const equipInput = z.object({ slot: z.enum(EQUIP_SLOTS), itemId: z.string().min(1).max(64).nullable() });
/** The Inventory's trainer sprite, one of Showdown's. */
export const trainerSpriteInput = z.object({ sprite: z.enum(TRAINER_SPRITES) });
/** The player's sprite on the run maps: the boy (Red, Ethan, Brendan) or the girl (Leaf, Lyra, May). */
export const PLAYER_GENDERS = ['male', 'female'] as const;
export type PlayerGender = (typeof PLAYER_GENDERS)[number];
export const playerGenderInput = z.object({ gender: z.enum(PLAYER_GENDERS) });
/** A cosmetic (card back, mat, playmat or coin) to buy, or to assign: the account's decks that use it, and whether it's the default for decks with none of its kind. */
export const buyCosmeticInput = z.object({ id: z.enum(COSMETIC_IDS as [string, ...string[]]) });
export const assignCosmeticInput = buyCosmeticInput.extend({ deckIds: z.array(z.uuid()).max(500), isDefault: z.boolean() });

// The Extras page: a berry by its id; the Berry Blender's top speed in hundredths of an RPM (5 digits on its screen).
const berryId = z.enum(BERRIES.map((b) => b.id) as [string, ...string[]]);
export const harvestBerryInput = z.object({ berry: berryId });
// A blend's top speed: at most the perfect game's (MAX_BLENDER_RPM).
export const blendBerryInput = z.object({ berry: berryId, maxRpm: z.number().int().min(0).max(MAX_BLENDER_RPM) });
// A Poffin's cooking: the berry, its time in frames (30 a second; between the perfect game's and 3 phases of 20 seconds: MIN_COOK_FRAMES, MAX_COOK_FRAMES) and its spills and burns.
export const cookPoffinInput = z.object({ berry: berryId, frames: z.number().int().min(MIN_COOK_FRAMES).max(MAX_COOK_FRAMES), spills: z.number().int().min(0).max(9999), burns: z.number().int().min(0).max(9999) });
// The Game Corner: one of the counter's coin offers (COIN_OFFERS, by its coins). A slot machine sat at; a spin's bet (a
// Replay's free spin is the API's to give, never asked for); its reels' stops (each one's offset as its stop was decided,
// playSlotSpin plays them). A roulette table sat at, at the player's hour; a ball's bet (a grid selection) and the wheel's
// angle as the spin starts. No payout is ever sent: the API pays what it plays (game-corner-rounds.ts).
export const buyCoinsInput = z.object({ coins: z.literal(COIN_OFFERS.map((o) => o.coins)) });
export const slotSitInput = z.object({ machine: z.number().int().min(0).max(SLOT_MACHINES - 1) });
export const slotSpinInput = z.object({ bet: z.number().int().min(1).max(SLOT_MAX_BET) });
export const slotStopsInput = z.object({ stops: z.array(z.number().int().min(0).max(SLOT_REEL_HEIGHT - 1)).length(3) });
export const rouletteSitInput = z.object({ table: z.union([z.literal(0), z.literal(1)]), hours: z.number().int().min(0).max(23) });
export const rouletteBallInput = z.object({ selection: z.number().int().min(1).max(ROULETTE_GRID.length - 1), wheelAngle: z.number().int().min(0).max(359) });
// Voltorb Flip: the next board (`restart` when the game is entered: a new session, from Lv. 1); a round's end, its cards
// flipped in order and how it ended (settleRound checks them against the board).
export const voltorbRoundInput = z.object({ restart: z.boolean() });
export const voltorbFlipInput = z.object({ card: z.number().int().min(0).max(24) });
export const voltorbSettleInput = z.object({ outcome: z.enum(['quit', 'won', 'lost']) });

/** Who's That Pokémon?: a typed name (a Pokémon's, at most 30 characters), a run's event, the Extras mode's games and leaderboards. */
const whosThatGuess = z.string().max(30);
export const whosThatRunInput = z.object({ runId: z.uuid(), expectedVersion: z.number().int().min(0) });
export const whosThatRunGuessInput = z.object({ runId: z.uuid(), guess: whosThatGuess });
export const whosThatStartInput = z.object({ daily: z.boolean() });
// `index`: the round the player sees, so a move that arrives after the game has moved on changes nothing.
const whosThatIndex = z.number().int().min(0).max(99);
export const whosThatGuessInput = z.object({ gameId: z.uuid(), index: whosThatIndex, guess: whosThatGuess });
export const whosThatPassInput = z.object({ gameId: z.uuid(), index: whosThatIndex });
export const whosThatGameInput = z.object({ gameId: z.uuid() });
export const whosThatBoardInput = z.object({ board: z.enum(['average', 'fastest', 'daily']) });

export const openPackInput = z.object({
  setId: z.enum(PACK_SETS as [string, ...string[]]),
  /** How many packs to buy and open at once. */
  count: z.number().int().min(1).max(MAX_PACKS_AT_ONCE).default(1),
  /** Paid with ₱ from the bank (the Packs tab), or Battle Points (the Battle Tower's BP Shop). */
  currency: z.enum(['bank', 'bp']).default('bank'),
});

/** Crafting a card with Stardust (packs.craft). */
export const craftCardInput = z.object({ cardId: z.string().min(1).max(64) });

/** Buying a card's flair with Stardust (flair.buy): its slot and key (a HOLO_PATTERNS key for a pattern, a BORDERS key for a border). */
export const buyFlairInput = craftCardInput.extend({ slot: z.enum(FLAIR_SLOTS), key: z.string().min(1).max(32) });
/** Switching the flair a card shows (flair.equip): one the account bought for it, or null for the card's own look. */
export const equipFlairInput = buyFlairInput.extend({ key: z.string().min(1).max(32).nullable() });

/** Adding a card to the account's favorites, or taking it out (decks.setFavorite). */
export const favoriteCardInput = z.object({ cardId: z.string().min(1).max(64), favorite: z.boolean() });
/** Starring one of the account's decks (or not), for the run's Favorite decks. */
export const favoriteDeckInput = z.object({ deckId: z.uuid(), favorite: z.boolean() });

/** The debug pack opener's cheats (packs.debugOpen): a holo Energy in every pack, or every pack all rares. */
export const debugOpenPackInput = openPackInput.extend({ holoEnergy: z.boolean().default(false), allRares: z.boolean().default(false) });
