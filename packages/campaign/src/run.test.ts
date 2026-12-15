import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { deckErrors, expandDeck, STARTER_DECK } from './decks.js';
import { ITEMS, itemText, MAX_CONSUMABLES_PER_RUN, onlyOne, shopStock } from './items.js';
import { RUN_TYPE_IDS, RUN_TYPES, runType, type RunType, type RunTypeId } from './run-types.js';
import { PEWTER_GYM, ROUTE_2, ROUTE_4 } from './kanto-routes.js';
import { JOHTO_BOSS_ROOMS, MAHOGANY_GYM } from './johto-gyms.js';
import { COUMARINE_GYM, KALOS_BOSS_ROOMS } from './kalos-gyms.js';
import { dropAt, inGrass, rustleAt, inLongGrass, liftEnd, onLongGrassEdge, onPath, onThinIce, routePath, gearStateAt, snowAt, snowballsLeft, snowPace, snowSink, snowTrack, travelAt, type Route, type RouteSpot } from './routes.js';
import { IRON_ISLAND_B1F, IRON_ISLAND_B2F, IRON_ISLAND_B3F, ROUTE_217 } from './sinnoh-routes.js';
import { CANALAVE_GYM, SNOWPOINT_GYM, SUNYSHORE_GYM } from './sinnoh-gyms.js';
import { applyRunAction, bankablePokedollars, battleReward, battleSetup, battlesCompleted, battlesFought, createRun, isBattleKind, isBossKind, landNear, MAX_CENTERS, REQUIRED_BATTLES, MAX_HP, needsBattle, runView, STARTING_POKEDOLLARS, withConsumablesBefore, carriedConsumables, parsePendingConsumable, type EncounterKind, type RunAction, type RunState, type RunSystemAction } from './run.js';
import { GEN2_SETS, GEN3_SETS, GEN4_SETS } from './pool.js';
import { GEN2_TEST_POOL, GEN3_TEST_POOL, GEN4_TEST_POOL, GEN5_TEST_POOL, GEN6_TEST_POOL, TEST_POOL } from './test-pool.js';

const deck = expandDeck(STARTER_DECK);
const fresh = (seed = 1) => createRun('celadon', deck, seed);
/** Boss rooms the player comes into at their door (the user's), further than 5 tiles from the boss: the walk's steps. */
const DOOR_ENTRANCES: Record<string, number> = { "Sidney's Room": 7, "Phoebe's Room": 7, "Glacia's Room": 7, "Drake's Room": 7 };

function act(state: RunState, action: RunAction | RunSystemAction, gear: string[] = [], pool = TEST_POOL): RunState {
  const res = applyRunAction(state, action, pool, gear);
  if (!res.ok) throw new Error(res.error);
  return res.state;
}

/** A run whose current step offers only `kind`. */
function at(kind: EncounterKind, seed = 1): RunState {
  const s = fresh(seed);
  s.steps[s.position] = { options: [{ kind, label: kind, trainer: kind === 'battle' || kind === 'elite' ? 'Lass Haley' : undefined }] };
  return s;
}

/** Plays a battle from choosing it to its end. */
function fight(state: RunState, won: boolean, gear: string[] = [], conceded = false): RunState {
  let s = state.phase === 'map' ? act(state, { type: 'CHOOSE', option: 0 }, gear) : state;
  if (s.encounter?.kind === 'elite') s = act(s, { type: 'ACCEPT' }, gear);
  expect(needsBattle(s)).toBe(true);
  s = act(s, { type: 'BATTLE_STARTED', gameId: 'g1' }, gear);
  return act(s, { type: 'BATTLE_OVER', gameId: 'g1', won, ...(conceded && { conceded }) }, gear);
}

describe('createRun', () => {
  it('a gym run has 10 steps of 1–3 options (one per route spot), then a Gym Trainer and the gym leader, with 3 HP and ₱500', () => {
    const s = fresh();
    expect(s.steps).toHaveLength(12);
    for (const step of s.steps.slice(0, 10)) {
      expect(step.options.length).toBeGreaterThanOrEqual(1);
      expect(step.options.length).toBeLessThanOrEqual(3);
      expect(step.options.every((o) => o.kind !== 'gymTrainer' && !isBossKind(o.kind))).toBe(true);
    }
    expect(s.steps[10]!.options).toEqual([expect.objectContaining({ kind: 'gymTrainer', label: 'Celadon Gym Trainer', boss: 'erika' })]);
    expect(s.steps[11]!.options).toEqual([{ kind: 'gymLeader', label: 'Gym Leader Erika', trainer: 'Erika', boss: 'erika' }]);
    expect(s.steps[0]!.options.every((o) => o.kind === 'battle')).toBe(true);
    expect([s.hp, s.maxHp, s.pokedollars]).toEqual([MAX_HP, MAX_HP, STARTING_POKEDOLLARS]);
  });

  it(`every run has at least ${REQUIRED_BATTLES} required battles (the first step one), at most ${MAX_CENTERS} Pokémon Centers, and a non-battle encounter alone about half the time`, () => {
    const counts = [0, 0, 0, 0];
    let battleSteps = 0;
    let pairs = 0;
    for (let seed = 0; seed < 200; seed++) {
      for (const type of ['pewter', 'celadon'] as const) {
        const s = createRun(type, deck, seed);
        const encounters = s.steps.filter((st) => !st.options.some((o) => o.kind === 'gymTrainer' || isBossKind(o.kind)));
        // A required battle offers only trainers: one, or two to choose between.
        const required = encounters.filter((st) => st.options.every((o) => o.kind === 'battle'));
        expect(required.length).toBeGreaterThanOrEqual(REQUIRED_BATTLES);
        expect(encounters[0]!.options.every((o) => o.kind === 'battle')).toBe(true);
        for (const st of encounters.filter((x) => x.options.some((o) => o.kind === 'battle' || o.kind === 'elite'))) {
          battleSteps++;
          if (st.options.filter((o) => o.kind === 'battle' || o.kind === 'elite').length >= 2) pairs++;
        }
        expect(s.steps.flatMap((st) => st.options).filter((o) => o.kind === 'center').length).toBeLessThanOrEqual(MAX_CENTERS);
        // How many options the steps offering a non-battle encounter have.
        for (const st of encounters.filter((x) => x.options.some((o) => !isBattleKind(o.kind)))) counts[st.options.length]!++;
      }
    }
    const total = counts[1]! + counts[2]! + counts[3]!;
    expect(counts[1]! / total).toBeGreaterThan(0.4);
    expect(counts[1]! / total).toBeLessThan(0.6);
    expect(counts[2]!).toBeGreaterThan(counts[3]!);
    // A lone trainer gets a second 75% of the time (PAIR_CHANCE): in these 10-encounter runs about two thirds of the steps
    // offering a trainer battle offer two (the required battles being a bigger share than in a longer run).
    expect(pairs / battleSteps, `${pairs} of ${battleSteps}`).toBeGreaterThan(0.61);
    expect(pairs / battleSteps, `${pairs} of ${battleSteps}`).toBeLessThan(0.71);
  });

  it('every gym has its own run, with its leader last', () => {
    const leaders: Record<string, string> = { pewter: 'Brock', cerulean: 'Misty', vermilion: 'Lt. Surge', celadon: 'Erika', fuchsia: 'Koga', saffron: 'Sabrina', cinnabar: 'Blaine', viridian: 'Giovanni' };
    for (const [type, leader] of Object.entries(leaders)) {
      const s = createRun(type as RunTypeId, deck, 1);
      expect(s.steps.at(-1)!.options[0]).toMatchObject({ kind: 'gymLeader', trainer: leader });
      expect(s.steps.at(-2)!.options[0]!.kind).toBe('gymTrainer');
    }
  });

  it('the Kanto Gym Challenge is the 8 gym leaders back to back, with a Pokémon Center after the fourth and no Gym Trainers', () => {
    const s = createRun('kantoGyms', deck, 1);
    expect(s.steps.map((st) => st.options.map((o) => o.kind).join())).toEqual([...Array(4).fill('gymLeader'), 'center', ...Array(4).fill('gymLeader')]);
    const bosses = s.steps.flatMap((st) => st.options.filter((o) => o.kind === 'gymLeader').map((o) => o.trainer));
    expect(bosses).toEqual(['Brock', 'Misty', 'Lt. Surge', 'Erika', 'Sabrina', 'Koga', 'Blaine', 'Giovanni']);
  });

  it('Kanto Champion is the 8 gym leaders, the Elite Four and the Champion back to back (no encounters or Gym Trainers)', () => {
    const s = createRun('kantoChampion', deck, 1);
    expect(s.steps).toHaveLength(8 + 4 + 1);
    expect(s.steps.every((st) => st.options.length === 1 && isBossKind(st.options[0]!.kind))).toBe(true);
    expect(s.steps.slice(-5).map((st) => st.options[0]!.label)).toEqual(['Elite Four Lorelei', 'Elite Four Bruno', 'Elite Four Agatha', 'Elite Four Lance', 'Champion Blue']);
  });

  it('the Pewter City run is 10 encounters (one per Route 2 spot), then the Gym Trainer and Brock', () => {
    const s = createRun('pewter', deck, 1);
    expect(s.steps).toHaveLength(12);
    expect(s.steps.slice(0, 10).every((st) => st.options.length >= 1 && st.options.every((o) => !isBossKind(o.kind) && o.kind !== 'gymTrainer'))).toBe(true);
    expect(s.steps.slice(10).map((st) => st.options[0]!.kind)).toEqual(['gymTrainer', 'gymLeader']);
    expect(runType('pewter').routes?.[0]?.spots).toHaveLength(10);
  });

  it('every Route 2 spot can be walked to from the one before, the gatehouse (spots 4 to 5) the only fade', () => {
    const spots = ROUTE_2.spots;
    const walks = spots.slice(1).map((to, i) => routePath(ROUTE_2, spots[i]!, to));
    expect(walks.every((w) => w !== null)).toBe(true);
    expect(walks.map((w) => w!.filter((s) => s.fade).length)).toEqual([0, 0, 0, 1, 0, 0, 0, 0, 0]);
    expect(Math.max(...walks.map((w) => w!.length))).toBeLessThanOrEqual(30);
  });

  it('every Route 4 spot can be walked to from the one before, the tunnel (spots 3 to 4) the only fade', () => {
    const walks = ROUTE_4.spots.slice(1).map((to, i) => routePath(ROUTE_4, ROUTE_4.spots[i]!, to));
    expect(walks.every((w) => w !== null)).toBe(true);
    expect(walks.map((w) => w!.filter((s) => s.fade).length)).toEqual([0, 0, 1, 0, 0, 0, 0, 0, 0]);
    expect(Math.max(...walks.map((w) => w!.length))).toBeLessThanOrEqual(40);
  });

  it("the Vermilion City run crosses Route 5 (3 encounters, to Saffron's gatehouse) then Route 6 (7, from Saffron's gate), each walkable", () => {
    const [r5, r6] = runType('vermilion').routes!;
    expect([r5!.spots.length, r6!.spots.length]).toEqual([3, 7]);
    expect(createRun('vermilion', deck, 1).steps).toHaveLength(12);
    expect(r6!.spots[0]).toEqual({ x: 13, y: 8 });
    const walks = [
      ...r5!.spots.slice(1).map((to, i) => routePath(r5!, r5!.spots[i]!, to)),
      routePath(r5!, r5!.spots[2]!, r5!.exit!),
      routePath(r6!, r6!.entrance!, r6!.spots[0]!),
      ...r6!.spots.slice(1).map((to, i) => routePath(r6!, r6!.spots[i]!, to)),
    ];
    expect(walks.map((w) => w !== null)).toEqual(walks.map(() => true));
  });

  it("a bridge is walked over only from end to end and under only from side to side, never off its sides (Route 215's)", () => {
    // A 5x7 map: a bridge over columns 1-3, its deck rows 1-5, the way under it row 3; ground round it.
    const map: Route = {
      name: 'Bridge', flow: 'up', image: '', width: 80, height: 112, spots: [],
      walkable: ['.....', '.....', '.....', '.....', '.....', '.....', '.....'],
      bridges: [{ x: [1, 3], y: [1, 5], under: [3, 3] }],
    };
    const tiles = (w: ReturnType<typeof routePath>) => w!.map(({ tile, under }) => `${tile.x},${tile.y}${under ? 'u' : ''}`);
    // Over it end to end, and under it side to side.
    expect(tiles(routePath(map, { x: 2, y: 0 }, { x: 2, y: 6 }))).toEqual(['2,1', '2,2', '2,3', '2,4', '2,5', '2,6']);
    // (The step out from under it is under it too: he's under it till he's off it.)
    expect(tiles(routePath(map, { x: 0, y: 3 }, { x: 4, y: 3 }))).toEqual(['1,3u', '2,3u', '3,3u', '4,3u']);
    // From the side at a deck row: round its end, not onto it; from under it up onto the deck: never.
    expect(routePath(map, { x: 0, y: 2 }, { x: 2, y: 2 })![0]!.tile).toEqual({ x: 0, y: 1 });
    expect(routePath(map, { x: 0, y: 3 }, { x: 2, y: 2 })!.some(({ tile, under }) => under && tile.y !== 3)).toBe(false);
    expect(tiles(routePath(map, { x: 2, y: 3 }, { x: 0, y: 2 }))).toEqual(['1,3u', '0,3u', '0,2']);
    // One running across with no way under it: over it end to end, and round it, never off its sides nor under it.
    const across: Route = { ...map, bridges: [{ x: [1, 3], y: [2, 3], runs: 'x' }] };
    expect(tiles(routePath(across, { x: 0, y: 2 }, { x: 4, y: 2 }))).toEqual(['1,2', '2,2', '3,2', '4,2']);
    const round = routePath(across, { x: 2, y: 1 }, { x: 2, y: 4 })!;
    expect([round.length, round.some(({ tile }) => tile.x >= 1 && tile.x <= 3 && tile.y >= 2 && tile.y <= 3)]).toEqual([7, false]);
  });

  it("a lift is ridden between its ends as one step, its platform at the end the player can walk to (Iron Island's)", () => {
    // A 3x7 map: the floor above (rows 0-1) and the pit (rows 5-6), the shaft between them unwalkable; the lift from 1,1 to 1,5.
    const lift = { image: '', top: { x: 1, y: 1 }, bottom: { x: 1, y: 5 }, offset: { x: 0, y: 0 } };
    const map: Route = { name: 'Lift', flow: 'down', image: '', width: 48, height: 112, spots: [], walkable: ['...', '...', '###', '###', '###', '...', '...'], lifts: [lift] };
    const walk = routePath(map, { x: 0, y: 0 }, { x: 2, y: 6 })!;
    expect(walk.map(({ tile, lift: l }) => `${tile.x},${tile.y}${l ? 'L' : ''}`)).toEqual(['1,0', '1,1', '1,5L', '2,5', '2,6']);
    expect(walk.some((s) => s.fade)).toBe(false);
    expect([liftEnd(lift, { x: 0, y: 0 }), liftEnd(lift, { x: 2, y: 6 })]).toEqual(['top', 'bottom']);
    // Without it, no way down.
    expect(routePath({ ...map, lifts: undefined }, { x: 0, y: 0 }, { x: 2, y: 6 })).toBeNull();
    // Iron Island's floors: each one's lift ridden once on its walk, from the floor above down to its stairs (B1F, B2F),
    // or up from the stairs it's come in at (B3F).
    // And Canalave Gym's, up from its ground floor to Byron's (the user's).
    for (const floor of [IRON_ISLAND_B1F, IRON_ISLAND_B2F, IRON_ISLAND_B3F, { ...CANALAVE_GYM, exit: CANALAVE_GYM.spots.at(-1)! }]) {
      const stops = [floor.entrance!, ...floor.spots, floor.exit!];
      const rides = stops.slice(1).flatMap((to, i) => routePath(floor, stops[i]!, to)!.filter((s) => s.lift));
      expect(rides.length, floor.name).toBe(1);
      // The platform where he comes in, at the other end once he's ridden it.
      const lift = floor.lifts![0]!;
      expect(liftEnd(lift, floor.entrance!) !== liftEnd(lift, floor.exit!), floor.name).toBe(true);
    }
  });

  it("ice is never slid up a level but by stairs, and a snowball slid into is crushed (Snowpoint Gym's)", () => {
    // A 1x5 column: ground at the top, ice down a ramp (levels 2, 1, 0) to the bottom; a snowball at 0,3.
    const col: Route = { name: 'Pit', flow: 'up', image: '', width: 16, height: 80, spots: [], walkable: ['.', '.', '.', '.', '.'], ice: ['.', 'i', 'i', 'i', 'i'], levels: ['2', '2', '1', '0', '0'], levelPx: 5 };
    const tiles = (w: ReturnType<typeof routePath>) => w?.map(({ tile, breaks }) => `${tile.x},${tile.y}${breaks ? `x${breaks.x},${breaks.y}` : ''}`);
    expect(tiles(routePath(col, { x: 0, y: 0 }, { x: 0, y: 4 }))).toEqual(['0,1', '0,2', '0,3', '0,4']);
    expect(routePath(col, { x: 0, y: 4 }, { x: 0, y: 0 })).toBeNull();
    expect(routePath({ ...col, stairs: ['.', '.', '|', '|', '.'] }, { x: 0, y: 4 }, { x: 0, y: 0 })).not.toBeNull();
    expect(dropAt({ ...col, entrance: { x: 0, y: 0 } }, { x: 0, y: 4 })).toBe(10);
    // The snowball: the slide down stops against it and crushes it, then on down past where it was.
    const ball = { ...col, entrance: { x: 0, y: 0 }, snowballs: [{ x: 0, y: 3 }] };
    expect(tiles(routePath(ball, { x: 0, y: 0 }, { x: 0, y: 4 }))).toEqual(['0,1', '0,2x0,3', '0,3', '0,4']);
    // Snowpoint Gym: to Isaiah, then (the snowballs crushed on the way staying crushed) to Candice, each walk 65 tiles or less.
    const people = new Set(SNOWPOINT_GYM.stands!.map(({ x, y }) => `${x},${y}`));
    const [trainer, candice] = SNOWPOINT_GYM.spots;
    const first = routePath(SNOWPOINT_GYM, SNOWPOINT_GYM.entrance!, trainer!, people)!;
    const second = routePath(SNOWPOINT_GYM, trainer!, candice!, people)!;
    expect([first.length <= 65, second.length <= 65]).toEqual([true, true]);
    expect(second.filter((s) => s.breaks).length).toBeGreaterThan(0);
    expect(snowballsLeft(SNOWPOINT_GYM, candice!)!.length).toBe(SNOWPOINT_GYM.snowballs!.length - [...first, ...second].filter((s) => s.breaks).length);
  });

  it("deep snow sinks people and slows the player, and every step off snow leaves its track (Route 217's, Diamond's)", () => {
    const [deep, deeper, deepest, shallow] = [{ x: 2, y: 14 }, { x: 2, y: 15 }, { x: 31, y: 27 }, { x: 20, y: 0 }];
    expect([deep, deeper, deepest, shallow].map((t) => snowAt(ROUTE_217, t))).toEqual(['deep', 'deeper', 'deepest', 'shallow']);
    expect([deep, deeper, deepest, shallow].map((t) => snowSink(ROUTE_217, t))).toEqual([7, 8, 10, 0]);
    expect([deep, deeper, deepest, shallow].map((t) => snowPace(ROUTE_217, t))).toEqual([1, 0.5, 0.25, 1]);
    // Footprints the way he goes; a furrow joining the way he came to the way he goes (up, then right: its upper left corner).
    expect([snowTrack(ROUTE_217, shallow, 'left'), snowTrack(ROUTE_217, deep, 'up'), snowTrack(ROUTE_217, deep, 'right', 'up'), snowTrack(ROUTE_217, deep, 'up', 'left')]).toEqual([2, 4, 6, 8]);
    expect(snowAt(ROUTE_2, { x: 5, y: 5 })).toBeNull();
  });

  it("Sunyshore Gym's gears: their arms walked onto only while they're there, its buttons turning them, its floors joined only by its ramps", () => {
    const people = new Set(SUNYSHORE_GYM.stands!.map(({ x, y }) => `${x},${y}`));
    const [trainer, volkner] = SUNYSHORE_GYM.spots;
    const first = routePath(SUNYSHORE_GYM, SUNYSHORE_GYM.entrance!, trainer!, people)!;
    const second = routePath(SUNYSHORE_GYM, trainer!, volkner!, people)!;
    expect(second.some((s) => s.turns)).toBe(true);
    // Each step onto a tile that's there in the gears' state as he steps, the state turned by each button on the way.
    let state = 0;
    for (const step of [...first, ...second]) {
      expect(SUNYSHORE_GYM.gears!.blocked[state]!.some((t) => t.x === step.tile.x && t.y === step.tile.y)).toBe(false);
      state = (state + (step.turns ?? 0)) % 4;
    }
    expect(gearStateAt(SUNYSHORE_GYM, volkner!)).toBe(state);
    // The bottom floor drawn lower than the top one (the picture's ground: dropAt).
    expect(dropAt(SUNYSHORE_GYM, SUNYSHORE_GYM.entrance!)).toBeGreaterThan(40);
    expect(Math.abs(dropAt(SUNYSHORE_GYM, volkner!))).toBeLessThan(16);
    // No step between floors 20 units apart (5 levels): the bottom gears' north arms from the middle ones' south arms.
    expect(routePath({ ...SUNYSHORE_GYM, gears: undefined }, { x: 6, y: 15 }, { x: 6, y: 16 })!.length).toBeGreaterThan(1);
  });

  it('every route and gym has an entrance, and on a route the player can walk from it to the first spot', () => {
    for (const type of RUN_TYPE_IDS.map(runType)) {
      for (const map of type.routes ?? []) expect(map.entrance && routePath(map, map.entrance, map.spots[0]!), `${type.id} ${map.name}`).toBeTruthy();
      // Gyms' puzzles (Saffron's teleport pads) can split them until their links are given: there the player fades instead.
      if (type.gym) expect(type.gym.entrance, `${type.id} ${type.gym.name}`).toBeDefined();
    }
  });

  it('the Saffron City run climbs the Pokémon Tower, 1F to 5F (2 encounters a floor), each floor walked from its entrance to its exit', () => {
    const floors = runType('saffron').routes!;
    expect(floors.map((f) => f.name)).toEqual([1, 2, 3, 4, 5].map((n) => `Pokémon Tower ${n}F`));
    for (const f of floors) {
      const stops = [f.entrance!, ...f.spots, f.exit!];
      expect(f.spots, f.name).toHaveLength(2);
      expect(stops.slice(1).map((to, i) => routePath(f, stops[i]!, to) !== null), f.name).toEqual(stops.slice(1).map(() => true));
    }
  });

  /** The trainers of the battles on a run's route steps (the first `encounters` steps), over many runs. */
  const routeTrainers = (type: RunTypeId, encounters: number, runs = 60) =>
    Array.from({ length: runs }, (_, seed) => createRun(type, deck, seed + 1).steps.slice(0, encounters))
      .flat()
      .flatMap((s) => s.options.filter((o) => o.kind === 'battle').map((o) => o.trainer!));

  it("most of Route 17's trainers (the Fuchsia City run) are Bikers, and most of the Power Plant's (Viridian City) Team Rocket Grunts", () => {
    for (const [type, cls] of [['fuchsia', 'Biker'], ['viridian', 'Rocket Grunt']] as const) {
      const trainers = routeTrainers(type, 10);
      const share = trainers.filter((t) => t.startsWith(`${cls} `)).length / trainers.length;
      expect(share, type).toBeGreaterThan(0.7);
      expect(share, type).toBeLessThan(0.9);
    }
  });

  it("Route 20's trainers (the Cinnabar Island run) are Swimmers, but for its battle on land by the Seafoam Islands, always a battle against another trainer", () => {
    const route = runType('cinnabar').routes![0]!;
    const land = route.landBattle!;
    expect(route.walkable[route.spots[land]!.y]![route.spots[land]!.x]).toBe('.');
    for (let seed = 1; seed <= 30; seed++) {
      const steps = createRun('cinnabar', deck, seed).steps;
      steps.slice(0, 10).forEach((s, i) => {
        const battles = s.options.filter((o) => o.kind === 'battle');
        if (i === land) {
          expect(battles.length).toBeGreaterThan(0);
          expect(battles.every((o) => !o.trainer!.startsWith('Swimmer '))).toBe(true);
        } else expect(battles.every((o) => o.trainer!.startsWith('Swimmer '))).toBe(true);
      });
    }
  });

  it('no route but a surfed one has Swimmers', () => {
    for (const id of RUN_TYPE_IDS.filter((t) => !runType(t).routes?.some((r) => r.travel === 'surf'))) {
      for (let seed = 1; seed <= 10; seed++) {
        // The route's trainers: not a Gym Trainer, met in their gym (Cerulean's may be Swimmer Luis, from its pool).
        const trainers = createRun(id, deck, seed).steps.flatMap((s) => s.options.filter((o) => o.kind !== 'gymTrainer').map((o) => o.trainer ?? ''));
        expect(trainers.filter((t) => t.startsWith('Swimmer ')), id).toEqual([]);
      }
    }
  });

  it("Route 20's spots with no land near (surfed, out at sea) offer only battles, those ashore only non-battle encounters", () => {
    const route = runType('cinnabar').routes![0]!;
    const dry = route.spots.map((s) => landNear(route, s));
    expect(dry.some((d) => !d)).toBe(true);
    for (let seed = 1; seed <= 30; seed++) {
      createRun('cinnabar', deck, seed).steps.slice(0, 10).forEach((s, i) => {
        if (!dry[i]) expect(s.options.every((o) => o.kind === 'battle')).toBe(true);
        // Ashore (land near, not the land battle's spot): only non-battle encounters.
        else if (i !== route.landBattle) expect(s.options.every((o) => !isBattleKind(o.kind))).toBe(true);
      });
    }
  });

  it('the Gym Challenge and Champion runs (Kanto, Johto and Hoenn) have a map per step: each boss in their gym or room, and the Pokémon Center', () => {
    for (const id of ['kantoGyms', 'kantoChampion', 'johtoGyms', 'johtoChampion', 'hoennGyms', 'hoennChampion'] as const) {
      const type = runType(id);
      const steps = createRun(id, deck, 1).steps;
      expect(type.routes, id).toHaveLength(steps.length);
      steps.forEach((s, i) => {
        const map = type.routes![i]!;
        expect(map.spots, `${id} ${map.name}`).toHaveLength(1);
        expect(map.name, id).toBe(s.options[0]!.kind === 'center' ? 'Pokémon Center' : map.name);
        // The player walks up from the entrance: 4 steps, 5 tiles from the boss; or from the room's door, where the user put
        // it (DOOR_ENTRANCES).
        expect(routePath(map, map.entrance!, map.spots[0]!)?.length, `${id} ${map.name}`).toBeLessThanOrEqual(DOOR_ENTRANCES[map.name] ?? 6);
      });
    }
    expect(runType('kantoGyms').routes!.map((m) => m.name)).toEqual(['Pewter Gym', 'Cerulean Gym', 'Vermilion Gym', 'Celadon Gym', 'Pokémon Center', 'Saffron Gym', 'Fuchsia Gym', 'Cinnabar Gym', 'Viridian Gym']);
    expect(runType('johtoGyms').routes!.map((m) => m.name)).toEqual(['Violet Gym', 'Azalea Gym', 'Goldenrod Gym', 'Ecruteak Gym', 'Pokémon Center', 'Cianwood Gym', 'Olivine Gym', 'Mahogany Gym', 'Blackthorn Gym']);
    expect(runType('johtoChampion').routes!.slice(-5).map((m) => m.name)).toEqual(["Will's Room", "Koga's Room", "Bruno's Room", "Karen's Room", "Lance's Room"]);
    // Johto's are HGSS's, drawn with its sprites.
    expect(runType('johtoChampion').routes!.every((m) => m.sprites === 'hgss')).toBe(true);
    expect(runType('hoennGyms').routes!.map((m) => m.name)).toEqual(['Rustboro Gym', 'Dewford Gym', 'Mauville Gym', 'Lavaridge Gym', 'Pokémon Center', 'Petalburg Gym', 'Fortree Gym', 'Mossdeep Gym', 'Sootopolis Gym']);
    expect(runType('hoennChampion').routes!.slice(-5).map((m) => m.name)).toEqual(["Sidney's Room", "Phoebe's Room", "Glacia's Room", "Drake's Room", "Champion's Room"]);
    // Hoenn's are Emerald's, drawn with its sprites.
    expect(runType('hoennChampion').routes!.every((m) => m.sprites === 'rse')).toBe(true);
  });

  it("a map's tall grass lines up with its tiles: the same rows as `walkable`", () => {
    const maps = RUN_TYPE_IDS.flatMap((id) => [...(runType(id).routes ?? []), ...(runType(id).gym ? [runType(id).gym!] : [])]);
    const grassy = maps.filter((m) => m.grass);
    // FireRed's Routes 2, 4, 5, 6 and 8, HGSS's 30, 32, 34, 35 and 45, Emerald's Petalburg Woods, Routes 102, 110 and 119 and
    // Jagged Pass, and Diamond and Pearl's, Black's and X's maps with grass (X's Route 7 shares Black's name).
    const sinnoh = ['Route 203', 'Eterna Forest', 'Route 205', 'Route 215', 'Valor Lakefront', 'Route 213', 'Route 212', 'Route 217', 'Acuity Lakefront', 'Hotel Grand Lake', 'Route 222'];
    const unova = ['Route 1', 'Route 3', 'Pinwheel Forest', 'Route 7', 'Route 9'];
    const kalos = ['Santalune Forest', 'Route 10', 'Route 11', 'Route 20', 'Route 12', 'Route 13', 'Route 14', 'Frost Cavern', 'Route 17'];
    expect(new Set(grassy.map((m) => m.name))).toEqual(new Set(['Route 2', 'Route 4', 'Route 5', 'Route 6', 'Route 8', 'Route 30', 'Route 32', 'Route 34', 'Route 35', 'Route 45', 'Petalburg Woods', 'Route 102', 'Route 110', 'Route 119', 'Jagged Pass', ...sinnoh, ...unova, ...kalos]));
    for (const m of grassy) expect(m.grass!.map((r) => r.length), m.name).toEqual(m.walkable.map((r) => r.length));
  });

  it("Sootopolis Gym's thin ice is its puzzle's, walkable, with its cracked ice's picture, walked over once by its track", () => {
    const maps = RUN_TYPE_IDS.flatMap((id) => [...(runType(id).routes ?? []), ...(runType(id).gym ? [runType(id).gym!] : [])]);
    const icy = maps.filter((m) => m.thinIce);
    expect(new Set(icy.map((m) => m.name))).toEqual(new Set(['Sootopolis Gym']));
    for (const m of icy) {
      expect(m.crackedIce, m.name).toBeTruthy();
      const tiles = m.thinIce!.flatMap((r, y) => [...r].flatMap((c, x) => (c === 't' ? [{ x, y }] : [])));
      expect(tiles.length).toBe(64);
      // Emerald's ice puzzle region (ICE_PUZZLE_L/R/T/B, field_tasks.c), every tile of it walked on as floor.
      for (const t of tiles) {
        expect(t.x >= 3 && t.x <= 13 && t.y >= 6 && t.y <= 19, `${t.x},${t.y}`).toBe(true);
        expect(onThinIce(m, t) && onPath(m, t), `${t.x},${t.y}`).toBe(true);
      }
      // Its one way through steps on every tile once (a second step breaks it, in Emerald), each set of stairs reached only
      // once it's there: as many tiles cracked as it takes, its section's last tile the one before it, waited on.
      const steps = m.track!;
      const ice = steps.filter((t) => onThinIce(m, t)).map((t) => `${t.x},${t.y}`);
      expect(new Set(ice).size).toBe(ice.length);
      expect(ice.length).toBe(tiles.length);
      for (const { tiles: at, cracks } of m.iceStairs!) {
        const i = steps.findIndex((t) => t.x === at[1]!.x && t.y === at[1]!.y);
        expect(steps.slice(0, i).filter((t) => onThinIce(m, t)).length, `${at[1]!.x},${at[1]!.y}`).toBe(cracks);
        expect(onThinIce(m, steps[i - 1]!) && steps[i]!.wait, `${at[1]!.x},${at[1]!.y}`).toBeTruthy();
        for (const t of at) expect(onPath(m, t), `${t.x},${t.y} only once they're there`).toBe(false);
      }
      // Every step of it one tile from the last.
      steps.slice(1).forEach((t, i) => expect(Math.abs(t.x - steps[i]!.x) + Math.abs(t.y - steps[i]!.y)).toBe(1));
    }
  });

  it("Emerald's long grass ('L') is only Route 119's very tall grass, and counts as grass", () => {
    const maps = RUN_TYPE_IDS.flatMap((id) => runType(id).routes ?? []);
    expect(new Set(maps.filter((m) => m.grass?.some((r) => r.includes('L'))).map((m) => m.name))).toEqual(new Set(['Route 119']));
    const route = maps.find((m) => m.name === 'Route 119')!;
    const y = route.grass!.findIndex((r) => r.includes('L'));
    const tile = { x: route.grass![y]!.indexOf('L'), y };
    expect([inGrass(route, tile), inLongGrass(route, tile)]).toEqual([true, true]);
    const tall = { x: route.grass!.find((r) => r.includes('g'))!.indexOf('g'), y: route.grass!.findIndex((r) => r.includes('g')) };
    expect([inGrass(route, tall), inLongGrass(route, tall)]).toEqual([true, false]);
    // Its tall grass is the long grass's foot (every tile of it), and no other map has any.
    const talls = (m: Route) => m.grass!.flatMap((r, y) => [...r].flatMap((c, x) => (c === 'g' ? [{ x, y }] : [])));
    expect(talls(route).every((t) => onLongGrassEdge(route, t))).toBe(true);
    expect(maps.filter((m) => m !== route && m.grass && talls(m).some((t) => onLongGrassEdge(m, t)))).toEqual([]);
  });

  it("Goldenrod Gym's walks follow its track (the user's): over the bridges and back under them, never cutting across", () => {
    const gym = runType('goldenrod').gym!;
    const key = (t: { x: number; y: number }) => `${t.x},${t.y}`;
    const toTrainer = routePath(gym, gym.entrance!, gym.spots[0]!)!;
    const toLeader = routePath(gym, gym.spots[0]!, gym.spots[1]!)!;
    // The whole track, door to Whitney, past the Gym Trainer's spot; its tiles the only walkable ones.
    expect([...toTrainer, ...toLeader].map((s) => key(s.tile))).toEqual(gym.track!.slice(1).map(key));
    expect(gym.walkable.flatMap((r, y) => [...r].flatMap((c, x) => (c === '.' ? [`${x},${y}`] : []))).sort()).toEqual([...new Set(gym.track!.map(key))].sort());
    // Over the right bridge at 19,9, then back under it; under the left one at 13,8.
    expect(toLeader.filter((s) => key(s.tile) === '19,9').map((s) => !!s.under)).toEqual([false, true]);
    expect(toLeader.filter((s) => key(s.tile) === '13,8').map((s) => !!s.under)).toEqual([false, true]);
    // Back the way it came, and the leader-only room's walk in from under the bridge.
    expect(routePath(gym, gym.spots[1]!, gym.spots[0]!)!.map((s) => key(s.tile))).toEqual([...toLeader].reverse().slice(1).map((s) => key(s.tile)).concat(key(gym.spots[0]!)));
    const room = runType('johtoGyms').routes!.find((m) => m.name === 'Goldenrod Gym')!;
    expect(routePath(room, room.entrance!, room.spots[0]!)!.every((s) => s.under)).toBe(true);
  });

  it("with lineOfSight, the walk reaches the spot's line of people only as it arrives: a row by its column first, a column by its row first", () => {
    // An open 5x5 floor.
    const open: Route = { name: 'Open', flow: 'up', image: '', width: 80, height: 80, spots: [], walkable: ['.....', '.....', '.....', '.....', '.....'] };
    const from = { x: 0, y: 4 };
    const to = { x: 2, y: 0 };
    // People in a row on row 0: only the last step is onto it, straight up its column.
    const byColumn = routePath(open, from, to, new Set(), 'row')!;
    expect(byColumn).toHaveLength(6);
    expect(byColumn.filter((s) => s.tile.y === to.y)).toHaveLength(1);
    expect(byColumn.at(-2)!.tile).toEqual({ x: 2, y: 1 });
    // People in a column on column 2: only the last step is into it, straight across its row.
    const byRow = routePath(open, from, to, new Set(), 'column')!;
    expect(byRow).toHaveLength(6);
    expect(byRow.filter((s) => s.tile.x === to.x)).toHaveLength(1);
    expect(byRow.at(-2)!.tile).toEqual({ x: 1, y: 0 });
    // Without it the walk is as short.
    expect(routePath(open, from, to)).toHaveLength(6);
  });

  it("with lineOfSight, the walk gets onto the spot's column soonest and comes straight down it (Route 32's encounter 10)", () => {
    // Its people at 14,149 and 18,149, either side of the spot (16,149): from encounter 9 the player turns to column 16 as
    // soon as the rock allows (row 147: row 146's 16,146 isn't walkable, the user's) and walks straight down it, never beside them.
    const route = runType('azalea').routes![0]!;
    const walk = routePath(route, route.spots[8]!, route.spots[9]!, new Set(['14,149', '18,149']), 'row')!;
    const firstOnColumn = walk.findIndex((s) => s.tile.x === 16);
    expect(walk.slice(firstOnColumn).every((s) => s.tile.x === 16)).toBe(true);
    expect(walk[firstOnColumn]!.tile.y).toBe(147);
  });

  it("every Johto gym interior: the Gym Trainer's and the leader's spots can be walked to from the door, one after the other", () => {
    // Azalea's floors are joined by its Spinarak carts (the user's links, fading).
    const gyms = RUN_TYPE_IDS.flatMap((id) => runType(id).gym ?? []).filter((g) => g.sprites === 'hgss');
    expect(gyms.map((g) => g.name)).toEqual(expect.arrayContaining(['Violet Gym', 'Azalea Gym', 'Goldenrod Gym', 'Ecruteak Gym', 'Cianwood Gym', 'Olivine Gym', 'Mahogany Gym', 'Blackthorn Gym']));
    for (const gym of gyms) {
      const [trainer, leader] = gym.spots;
      // As the run screen walks: round the people standing there (who stop a slide on Mahogany's ice), else past them.
      const people = new Set(gym.stands!.map((t) => `${t.x},${t.y}`));
      const walk = (from: RouteSpot, to: RouteSpot) => routePath(gym, from, to, people) ?? routePath(gym, from, to);
      expect(walk(gym.entrance!, trainer!), gym.name).not.toBeNull();
      expect(walk(trainer!, leader!), gym.name).not.toBeNull();
    }
  });

  it("every Hoenn gym interior: the Gym Trainer's and the leader's spots can be walked to from the door, one after the other", () => {
    // Petalburg Gym's rooms are joined through their doors (links, fading).
    const gyms = RUN_TYPE_IDS.flatMap((id) => runType(id).gym ?? []).filter((g) => g.sprites === 'rse');
    expect(gyms.map((g) => g.name)).toEqual(['Rustboro Gym', 'Dewford Gym', 'Mauville Gym', 'Lavaridge Gym', 'Petalburg Gym', 'Fortree Gym', 'Mossdeep Gym', 'Sootopolis Gym']);
    for (const gym of gyms) {
      const [trainer, leader] = gym.spots;
      expect(routePath(gym, gym.entrance!, trainer!), gym.name).not.toBeNull();
      expect(routePath(gym, trainer!, leader!), gym.name).not.toBeNull();
    }
  });

  it("Pewter Gym: the Gym Trainer's and Brock's spots can be walked to from the door, one after the other", () => {
    const { entrance, spots } = PEWTER_GYM;
    expect(routePath(PEWTER_GYM, entrance!, spots[0]!)).not.toBeNull();
    expect(routePath(PEWTER_GYM, spots[0]!, spots[1]!)).not.toBeNull();
    expect(runType('pewter').gym?.spots).toHaveLength(runType('pewter').segments.reduce((n, s) => n + s.bosses.length * 2, 0));
  });

  it("Coumarine Gym: up its tower on X's rails, the walk keeps each point's height, changing floors only on its ropes (one taken down, as the game's rails have it)", () => {
    const { entrance, spots } = COUMARINE_GYM;
    const up = [...routePath(COUMARINE_GYM, entrance!, spots[0]!)!, ...routePath(COUMARINE_GYM, spots[0]!, spots[1]!)!];
    expect(up.at(-1)!.tile).toEqual(spots[1]);
    expect(up.filter((s) => s.climb)).toHaveLength(7);
    expect(up.filter((s) => s.swing)).toHaveLength(10);
    let h = entrance!.h!;
    for (const s of up) {
      if (Math.abs(s.tile.h! - h) > 3) expect(s.climb, `${s.tile.x},${s.tile.y}`).toBe(true);
      h = s.tile.h!;
    }
    // The Gym Trainer's spot is the one at its height (the ground and the floors under it share its x and y).
    expect(routePath(COUMARINE_GYM, entrance!, spots[0]!)!.at(-1)!.tile.h).toBe(spots[0]!.h);
    // Walked back down (a run reloaded at the gym's start), each rope the way it came.
    expect(routePath(COUMARINE_GYM, spots[1]!, entrance!)!.filter((s) => s.climb)).toHaveLength(7);
    expect(KALOS_BOSS_ROOMS.ramos.entrance!.h).toBe(spots[1]!.h);
  });

  it("every route spot is on a walkable tile of its route's map", () => {
    // (Or, up a climb on X's rails, a point of its track at its height: Coumarine Gym's tower, off the walk grid.)
    const onClimb = (map: Route, spot: RouteSpot) => spot.h !== undefined && !!map.track?.some((t) => t.x === spot.x && t.y === spot.y && t.h === spot.h);
    for (const type of Object.values(RUN_TYPES) as RunType[]) {
      for (const map of [...(type.routes ?? []), type.gym]) for (const spot of [...(map?.spots ?? []), ...(map?.entrance ? [map.entrance] : []), ...(map?.exit ? [map.exit] : [])]) expect(onPath(map!, spot) || onClimb(map!, spot), `${type.id} ${map!.name} ${spot.x},${spot.y}`).toBe(true);
    }
  });

  it('differs from seed to seed', () => {
    expect(fresh(1).steps).not.toEqual(fresh(2).steps);
  });
});

describe('battles', () => {
  it('a win pays ₱ and EXP, then offers 3 cards to pick one of', () => {
    const s = fight(at('battle'), true);
    expect(s.encounter?.kind).toBe('reward');
    expect(s.pokedollars).toBeGreaterThanOrEqual(STARTING_POKEDOLLARS + 300);
    expect(s.exp).toBe(10);
    const offers = (s.encounter as { offers: string[] }).offers;
    expect(offers).toHaveLength(3);
    const picked = act(s, { type: 'PICK', index: 1 });
    expect(picked.gained).toEqual([offers[1]]);
    expect([picked.phase, picked.position]).toEqual(['map', 1]);
  });

  it("a battle skipped by debug gives no ₱, EXP or card, and goes on to the next step", () => {
    let s = act(at('battle'), { type: 'CHOOSE', option: 0 });
    s = act(s, { type: 'BATTLE_STARTED', gameId: 'g1' });
    s = act(s, { type: 'BATTLE_OVER', gameId: 'g1', won: true, skipped: true });
    expect([s.pokedollars, s.exp, s.gained]).toEqual([STARTING_POKEDOLLARS, 0, []]);
    expect([s.phase, s.position, s.encounter]).toEqual(['map', 1, null]);
  });

  it('some trainers pay twice the ₱, some twice the EXP, some offer rarer cards', () => {
    const leaning = (focus: 'pokedollars' | 'exp' | 'cards') => {
      const s = at('battle');
      s.steps[s.position]!.options[0]!.focus = focus;
      return fight(s, true);
    };
    const money = leaning('pokedollars');
    expect(money.pokedollars - STARTING_POKEDOLLARS).toBeGreaterThanOrEqual(200);
    expect(leaning('exp').exp).toBe(20);
    const cards = leaning('cards');
    expect(battleReward('battle', 'cards').rarity).toBe('uncommon');
    const rarities = (cards.encounter as { offers: string[] }).offers.map((id) => TEST_POOL.find((c) => c.def.id === id)!.rarity);
    expect(rarities.every((r) => r !== 'common')).toBe(true);
  });

  it('trainer battles on the map lean different ways', () => {
    const foci = new Set<string | undefined>();
    for (let seed = 1; seed <= 30; seed++) for (const step of fresh(seed).steps) for (const o of step.options) if (o.kind === 'battle') foci.add(o.focus);
    expect(foci).toEqual(new Set([undefined, 'pokedollars', 'exp', 'cards']));
  });

  it('a loss costs 1 HP and moves on; losing the last HP loses the run, and the testing retry restores it', () => {
    let s = fight(at('battle'), false);
    expect([s.hp, s.phase, s.position]).toEqual([2, 'map', 1]);
    s.hp = 1;
    s.steps[s.position] = at('battle').steps[0]!;
    s = fight(s, false);
    expect([s.hp, s.phase, s.position]).toEqual([0, 'lost', 2]);
    expect(applyRunAction(s, { type: 'CHOOSE', option: 0 }, TEST_POOL)).toEqual({ ok: false, error: 'This run is over' });
    s = act(s, { type: 'RESTORE_HP' });
    expect([s.hp, s.phase, s.position]).toEqual([3, 'map', 2]);
  });

  it('the gym leader uses the Flower Power deck at Gym leader difficulty; losing means fighting them again, winning beats the run', () => {
    const s = fresh();
    s.position = 11;
    const chosen = act(s, { type: 'CHOOSE', option: 0 });
    const setup = battleSetup(chosen, TEST_POOL);
    expect(setup.difficulty).toBe('gymLeader');
    expect(setup.deck).toHaveLength(60);
    expect(setup.deck.filter((id) => id === 'base1-99')).toHaveLength(18);
    const lost = fight(chosen, false);
    expect([lost.phase, lost.position, lost.hp]).toEqual(['map', 11, 2]);
    const won = fight(lost, true);
    expect(won.phase).toBe('won');
    expect(won.exp).toBe(100);
  });

  it('trainers get a generated 60-card deck at Trainer difficulty; elite trainers can be declined, or fought at Gym leader difficulty', () => {
    const s = act(at('battle'), { type: 'CHOOSE', option: 0 });
    expect(battleSetup(s, TEST_POOL)).toMatchObject({ difficulty: 'trainer', opponent: 'Lass Haley' });
    expect(battleSetup(s, TEST_POOL).deck).toHaveLength(60);
    const elite = act(at('elite'), { type: 'CHOOSE', option: 0 });
    expect(needsBattle(elite)).toBe(false);
    expect(act(elite, { type: 'LEAVE' }).position).toBe(1);
    expect(battleSetup(act(elite, { type: 'ACCEPT' }), TEST_POOL).difficulty).toBe('gymLeader');
    expect(applyRunAction(s, { type: 'LEAVE' }, TEST_POOL).ok).toBe(false);
  });

  it('battle rules from events last their number of battles', () => {
    let s = at('event');
    s = act(s, { type: 'CHOOSE', option: 0 });
    s.encounter = { kind: 'event', event: { id: 'typeFrenzy', type: 'fire', battles: 2 } };
    s = act(s, { type: 'ACCEPT' });
    expect(s.rules.map((r) => r.rule)).toEqual([{ kind: 'typeDamage', type: 'fire', multiplier: 2 }]);
    s.steps[s.position] = at('battle').steps[0]!;
    s = act(s, { type: 'CHOOSE', option: 0 });
    expect(battleSetup(s, TEST_POOL).rules).toEqual([{ kind: 'typeDamage', type: 'fire', multiplier: 2, label: 'Fire Pokémon do double damage' }]);
    s = act(fight(s, true), { type: 'LEAVE' });
    expect(s.rules[0]!.battlesLeft).toBe(1);
    s.steps[s.position] = at('battle').steps[0]!;
    expect(fight(s, false).rules).toEqual([]);
  });
});

describe('bosses and Gym Trainers', () => {
  it("a Gym Trainer must be fought: a random deck of their gym's type at Trainer difficulty; losing costs 1 HP and moves on", () => {
    const s = fresh();
    s.position = 10;
    expect(applyRunAction(s, { type: 'CHOOSE', option: 1 }, TEST_POOL).ok).toBe(false);
    const chosen = act(s, { type: 'CHOOSE', option: 0 });
    const setup = battleSetup(chosen, TEST_POOL);
    expect(setup.difficulty).toBe('trainer');
    const energy = setup.deck.filter((id) => ['base1-99', 'base1-98', 'base1-102', 'base1-100', 'base1-101', 'base1-97'].includes(id));
    expect(energy.every((id) => id === 'base1-99')).toBe(true);
    const lost = fight(chosen, false);
    expect([lost.position, lost.hp]).toEqual([11, 2]);
  });

  it("a Kanto Gym Trainer is one of the trainers in their gym in FireRed", () => {
    const gymTrainer = (type: 'pewter' | 'vermilion', seed: number) => createRun(type, deck, seed).steps.flatMap((s) => s.options).find((o) => o.kind === 'gymTrainer')?.trainer;
    expect(gymTrainer('pewter', 1)).toBe('Camper Liam');
    const vermilion = new Set([1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((seed) => gymTrainer('vermilion', seed)));
    expect([...vermilion].every((t) => ['Sailor Dwayne', 'Engineer Baily', 'Gentleman Tucker'].includes(t!))).toBe(true);
    expect(vermilion.size).toBeGreaterThan(1);
  });

  it('a gym leader beaten mid-run gives a better reward and their badge, and the run goes on', () => {
    const s = createRun('kantoGyms', deck, 1);
    const won = fight(s, true);
    expect(won.encounter).toMatchObject({ kind: 'reward', trainer: 'Brock' });
    expect(won.badges).toEqual(['boulder-badge']);
    expect(won.exp).toBe(100);
    expect(act(won, { type: 'LEAVE' })).toMatchObject({ phase: 'map', position: 1 });
  });

  it('the Elite Four and the Champion play their own decks at Gym leader difficulty; the Champion ends the run with the ribbon', () => {
    const s = createRun('kantoChampion', deck, 1);
    s.position = s.steps.length - 5;
    const lorelei = act(s, { type: 'CHOOSE', option: 0 });
    expect(battleSetup(lorelei, TEST_POOL)).toMatchObject({ difficulty: 'gymLeader', opponent: 'Lorelei' });
    expect(battleSetup(lorelei, TEST_POOL).deck.filter((id) => id === 'base3-2')).toHaveLength(4);
    s.position = s.steps.length - 1;
    const blue = act(s, { type: 'CHOOSE', option: 0 });
    expect(battleSetup(blue, TEST_POOL).deck).toContain('base3-4');
    const won = fight(blue, true);
    expect(won.phase).toBe('won');
    expect(won.badges).toEqual(['champion-ribbon']);
  });

  it('a run saved before there were several bosses still finds its gym leader', () => {
    const s = fresh();
    s.position = 11;
    delete s.steps[11]!.options[0]!.boss;
    const chosen = act(s, { type: 'CHOOSE', option: 0 });
    expect(battleSetup(chosen, TEST_POOL).deck.filter((id) => id === 'base1-99')).toHaveLength(18);
  });
});

describe('other encounters', () => {
  it('shops sell cards for ₱ until you leave', () => {
    let s = act(at('shop'), { type: 'CHOOSE', option: 0 });
    const shop = s.encounter as Extract<RunState['encounter'], { kind: 'shop' }>;
    expect(shop.stock).toHaveLength(5);
    s = act(s, { type: 'BUY', index: 0 });
    expect(s.pokedollars).toBe(STARTING_POKEDOLLARS - shop.stock[0]!.price);
    expect(s.gained).toEqual([shop.stock[0]!.cardId]);
    expect(applyRunAction(s, { type: 'BUY', index: 0 }, TEST_POOL).ok).toBe(false);
    s.pokedollars = 0;
    expect(applyRunAction(s, { type: 'BUY', index: 1 }, TEST_POOL).ok).toBe(false);
    expect(act(s, { type: 'LEAVE' }).phase).toBe('map');
  });

  it('a trade swaps one of your deck cards for theirs', () => {
    const s = act(at('trade'), { type: 'CHOOSE', option: 0 });
    const trade = s.encounter as Extract<RunState['encounter'], { kind: 'trade' }>;
    expect(deck).toContain(trade.give);
    const after = act(s, { type: 'ACCEPT' });
    expect(after.deck).toHaveLength(60);
    expect(after.deck.filter((id) => id === trade.give).length).toBe(deck.filter((id) => id === trade.give).length - 1);
    expect(after.gained).toEqual([trade.get]);
  });

  it('a trade never leaves the run deck over a copy limit (400 seeds)', () => {
    const defs = (id: string) => TEST_POOL.find((c) => c.def.id === id)!.def;
    for (let seed = 1; seed <= 400; seed++) {
      const s = act(at('trade', seed), { type: 'CHOOSE', option: 0 });
      const after = act(s, { type: 'ACCEPT' });
      expect(deckErrors(after.deck, defs), `seed ${seed}`).toEqual([]);
    }
  });

  it("a trade with a deck from another generation (none of its cards in the run's pool) still asks for one of its cards", () => {
    const s = act(at('trade'), { type: 'CHOOSE', option: 0 }, [], GEN2_TEST_POOL);
    const trade = s.encounter as Extract<RunState['encounter'], { kind: 'trade' }>;
    expect(deck).toContain(trade.give);
    expect(GEN2_TEST_POOL.some((c) => c.def.id === trade.get)).toBe(true);
    const after = act(s, { type: 'ACCEPT' }, [], GEN2_TEST_POOL);
    expect([after.deck.length, after.gained]).toEqual([60, [trade.get]]);
  });

  it('a Pokémon Center heals 1 HP for ₱100, not past the maximum', () => {
    const s = act(at('center'), { type: 'CHOOSE', option: 0 });
    expect(applyRunAction(s, { type: 'ACCEPT' }, TEST_POOL)).toEqual({ ok: false, error: 'You already have full HP' });
    s.hp = 2;
    const healed = act(s, { type: 'ACCEPT' });
    expect([healed.hp, healed.pokedollars]).toEqual([3, STARTING_POKEDOLLARS - 100]);
  });

  it('gifts give one of 3 cards, or nothing if skipped', () => {
    const s = act(at('gift'), { type: 'CHOOSE', option: 0 });
    expect((s.encounter as { offers: string[] }).offers).toHaveLength(3);
    expect(act(s, { type: 'LEAVE' }).gained).toEqual([]);
  });
});

describe('switching decks', () => {
  const other = Array<string>(60).fill('base1-98');

  it('on the map, replaces the run deck and names it', () => {
    const s = act(at('battle'), { type: 'SET_DECK', deck: other, name: 'Fire' });
    expect([s.deck, s.deckName, s.phase, s.log.at(-1)]).toEqual([other, 'Fire', 'map', 'Switched decks: now battling with Fire.']);
    // The battle chosen next is played with it (the server starts it with `deck`).
    expect(act(s, { type: 'CHOOSE', option: 0 }).deck).toEqual(other);
  });

  it('not during an encounter', () => {
    const s = act(at('battle'), { type: 'CHOOSE', option: 0 });
    expect(applyRunAction(s, { type: 'SET_DECK', deck: other, name: 'Fire' }, TEST_POOL)).toEqual({ ok: false, error: 'Decks can only be switched on the map' });
  });

  it('a new run keeps the name of the deck it started with', () => {
    expect(createRun('celadon', deck, 1, 'Starter deck').deckName).toBe('Starter deck');
  });
});

describe('the post-run shop', () => {
  it('stocks 3–4 consumables, 1–2 misc items and 1 piece of gear, the same for the same seed', () => {
    const sizes = new Set<string>();
    for (let seed = 1; seed <= 50; seed++) {
      const stock = shopStock(seed);
      const count = (category: string) => stock.filter((i) => i.category === category).length;
      expect([3, 4]).toContain(count('consumable'));
      expect([1, 2]).toContain(count('misc'));
      expect(count('equipment')).toBe(1);
      expect(stock).toHaveLength(count('consumable') + count('misc') + 1);
      expect(new Set(stock.map((i) => i.id)).size).toBe(stock.length);
      expect(stock.map((i) => i.price)).toEqual([...stock.map((i) => i.price)].sort((a, b) => a! - b!));
      expect(shopStock(seed)).toEqual(stock);
      sizes.add(`${count('consumable')}/${count('misc')}`);
    }
    // Every mix comes up.
    expect(sizes).toEqual(new Set(['3/1', '3/2', '4/1', '4/2']));
  });

  it("doesn't offer one-of-a-kind items the account already has, and fills their places with others", () => {
    const itemfinder = Object.values(ITEMS).find((i) => i.name === 'Itemfinder')!;
    const seed = Array.from({ length: 200 }, (_, i) => i + 1).find((s) => shopStock(s).some((i) => i.id === itemfinder.id))!;
    const owned = (id: string) => id === itemfinder.id;
    const stock = shopStock(seed, owned);
    expect(stock.map((i) => i.id)).not.toContain(itemfinder.id);
    expect(stock).toHaveLength(shopStock(seed).length);
    // Used-up items stack, so they're still offered when owned.
    const potion = shopStock(seed).find((i) => !onlyOne(i))!;
    expect(shopStock(seed, (id) => id === potion.id).map((i) => i.id)).toContain(potion.id);
  });
});

describe('items', () => {
  const use = (s: RunState, itemId: string) => applyRunAction(s, { type: 'USE_ITEM', itemId }, TEST_POOL);

  it(`only ${MAX_CONSUMABLES_PER_RUN} consumables per run; misc items keep to their per-run limit`, () => {
    let s = fresh();
    // Each one run out before the next (only one at a time).
    for (let i = 0; i < MAX_CONSUMABLES_PER_RUN; i++) s = { ...act(s, { type: 'USE_ITEM', itemId: 'x-attack' }), consumables: [] };
    expect(use(s, 'x-attack').ok).toBe(false);
    for (let i = 0; i < 5; i++) s = act(s, { type: 'USE_ITEM', itemId: 'nugget' });
    expect(s.pokedollars).toBe(STARTING_POKEDOLLARS + 5 * 300);
    expect(use(s, 'potion').ok).toBe(false); // full HP
    s.hp = 1;
    s = act(s, { type: 'USE_ITEM', itemId: 'potion' });
    expect(s.hp).toBe(2);
    expect(use(s, 'potion').ok).toBe(false); // once per run
    expect(use(s, 'rainbow-badge').ok).toBe(false);
    expect(use(s, 'trainer-cap').ok).toBe(false);
  });

  it('only one consumable is in effect at a time: another can be used once it has run out', () => {
    let s = act(at('battle'), { type: 'USE_ITEM', itemId: 'x-attack' });
    const second = use(s, 'guard-spec');
    expect(second.ok).toBe(false);
    if (!second.ok) expect(second.error).toBe('X Attack is still active');
    s = { ...s, consumables: [] };
    expect(use(s, 'guard-spec').ok).toBe(true);
  });

  it(`consumables used before the run are all in effect from its start, among its ${MAX_CONSUMABLES_PER_RUN}`, () => {
    let s = withConsumablesBefore(fresh(), ['x-attack', 'trainer-cap', 'guard-spec']);
    expect(s.consumables.map((c) => c.itemId)).toEqual(['x-attack', 'guard-spec']);
    expect(s.consumablesUsed).toBe(2);
    expect(use(s, 'x-attack').ok).toBe(false); // one at a time: they're still in effect
    s = { ...s, consumables: [] };
    s = act(s, { type: 'USE_ITEM', itemId: 'x-attack' });
    expect(s.consumablesUsed).toBe(MAX_CONSUMABLES_PER_RUN);
    expect(withConsumablesBefore(fresh(), ['x-attack', 'x-attack', 'x-attack', 'x-attack']).consumables).toHaveLength(MAX_CONSUMABLES_PER_RUN);
  });

  it('every consumable and piece of equipment has effects, and every misc item a use', () => {
    for (const def of Object.values(ITEMS)) {
      if (def.category === 'consumable' || def.category === 'equipment') expect(def.effects?.length, def.id).toBeGreaterThan(0);
      if (def.category === 'misc') expect(def.use, def.id).toBeDefined();
      expect(itemText(def)).not.toMatch(/undefined/);
    }
  });

  it('consumables are used before a battle, and last their number of battles', () => {
    let s = act(at('battle'), { type: 'CHOOSE', option: 0 });
    s = act(s, { type: 'BATTLE_STARTED', gameId: 'g1' });
    expect(use(s, 'x-attack').ok).toBe(false);
    s = act(at('battle'), { type: 'USE_ITEM', itemId: 'guard-spec' });
    s = fight(s, true);
    expect(s.consumables).toEqual([{ itemId: 'guard-spec', battlesLeft: 1 }]);
  });

  it("a conceded battle uses up one of its consumables' battles, as any other", () => {
    let s = act(at('battle'), { type: 'USE_ITEM', itemId: 'antidote' });
    s = fight(s, false, [], true);
    expect(s.consumables).toEqual([{ itemId: 'antidote', battlesLeft: 2 }]);
  });

  it('a conceded run hands its consumables still in effect on to the next, with the battles they have left', () => {
    let s = act(at('battle'), { type: 'USE_ITEM', itemId: 'antidote' });
    s = { ...s, consumables: [{ itemId: 'antidote', battlesLeft: 2 }] };
    expect(carriedConsumables(s)).toEqual([]);
    s = act(s, { type: 'CONCEDE' });
    expect(carriedConsumables(s)).toEqual(['antidote:2']);
    expect(s.log.at(-1)).toBe('Antidote carries over to your next run: 2 battles left.');
    const next = withConsumablesBefore(fresh(), [...carriedConsumables(s), 'x-attack']);
    expect(next.consumables).toEqual([{ itemId: 'antidote', battlesLeft: 2 }, { itemId: 'x-attack', battlesLeft: 1 }]);
    expect(next.log).toContain('Antidote carried over from the last run: 2 battles left.');
    expect(next.consumablesUsed).toBe(2);
    expect(parsePendingConsumable('guard-spec')).toEqual({ itemId: 'guard-spec' });
  });

  it('a run lost on HP hands its consumables still in effect on too, after the losing battle', () => {
    let s = act({ ...at('battle'), hp: 1 }, { type: 'USE_ITEM', itemId: 'antidote' });
    s = fight(s, false);
    expect(s.phase).toBe('lost');
    expect(carriedConsumables(s)).toEqual(['antidote:2']);
    expect(s.log.at(-1)).toBe('Antidote carries over to your next run: 2 battles left.');
  });

  it("a battle skipped by debug doesn't use up a consumable's battles", () => {
    let s = act(at('battle'), { type: 'USE_ITEM', itemId: 'guard-spec' });
    const before = s.consumables[0]!.battlesLeft;
    s = act(s, { type: 'CHOOSE', option: 0 });
    s = act(s, { type: 'BATTLE_STARTED', gameId: 'g1' });
    s = act(s, { type: 'BATTLE_OVER', gameId: 'g1', won: true, skipped: true });
    expect(s.consumables[0]!.battlesLeft).toBe(before);
  });

  it("equipment and consumables' battle effects are the player's battle rules, named for the item", () => {
    let s = act(at('battle'), { type: 'USE_ITEM', itemId: 'x-attack' });
    s = act(s, { type: 'CHOOSE', option: 0 });
    expect(battleSetup(s, TEST_POOL, { gear: ['charcoal', 'padded-vest', 'amulet-coin', 'great-ball'], player: 'me' }).rules).toEqual([
      { kind: 'damageBonus', player: 'me', amount: 10, type: 'fire', label: 'Charcoal' },
      { kind: 'damageGuard', player: 'me', amount: 10, label: 'Padded Vest' },
      { kind: 'openingHand', player: 'me', cards: 1, label: 'Great Ball' },
      { kind: 'damageBonus', player: 'me', amount: 10, label: 'X Attack' },
    ]);
    expect(battleSetup(s, TEST_POOL).rules).toEqual([]);
  });

  it('₱ and EXP bonuses add to battles won', () => {
    const plain = fight(at('battle'), true);
    const prize = plain.pokedollars - STARTING_POKEDOLLARS;
    const geared = fight(act(at('battle'), { type: 'USE_ITEM', itemId: 'lucky-egg' }), true, ['trainer-cap', 'amulet-coin', 'exp-share']);
    expect(geared.pokedollars - STARTING_POKEDOLLARS).toBe(Math.round((prize * 1.25) / 10) * 10 + 20);
    expect(geared.exp).toBe(Math.round(plain.exp * 2.25));
  });

  it('more cards to pick from, and lower prices', () => {
    expect(act(at('gift'), { type: 'CHOOSE', option: 0 }, ['cycling-shorts']).encounter).toMatchObject({ offers: { length: 4 } });
    expect(fight(at('battle'), true, ['safari-hat', 'ultra-ball']).encounter).toMatchObject({ kind: 'reward', offers: { length: 5 } });
    const shop = (gear: string[]) => (act(at('shop'), { type: 'CHOOSE', option: 0 }, gear).encounter as { stock: { price: number }[] }).stock;
    const prices = shop([]).map((c) => c.price);
    expect(shop(['running-shoes']).map((c) => c.price)).toEqual(prices.map((p) => Math.round((p * 0.8) / 10) * 10));
    expect(act(at('center'), { type: 'CHOOSE', option: 0 }, ['hiking-pants']).encounter).toEqual({ kind: 'center', price: 80 });
  });

  it('an Escape Rope leaves a battle without losing HP; a boss or Gym Trainer is still there to fight', () => {
    let s = act(at('battle'), { type: 'CHOOSE', option: 0 });
    s = act(s, { type: 'BATTLE_STARTED', gameId: 'g1' });
    s = act(s, { type: 'USE_ITEM', itemId: 'escape-rope' });
    expect([s.hp, s.position, s.phase, s.encounter]).toEqual([MAX_HP, 1, 'map', null]);
    expect(use(s, 'escape-rope').ok).toBe(false);
    const gym = fresh();
    gym.position = gym.steps.length - 1;
    s = act(act(gym, { type: 'CHOOSE', option: 0 }), { type: 'USE_ITEM', itemId: 'escape-rope' });
    expect([s.position, s.phase, s.steps[s.position]!.chosen]).toEqual([gym.steps.length - 1, 'map', undefined]);
  });

  it("the Itemfinder reveals a step's Mysteries, and Repel re-rolls a step but not at a gym", () => {
    let s = act(at('event'), { type: 'USE_ITEM', itemId: 'itemfinder' });
    const revealed = s.steps[s.position]!.options[0]!;
    expect(revealed.event).toBeDefined();
    expect(revealed.label).not.toBe('event');
    expect(use(s, 'itemfinder').ok).toBe(false); // nothing left to reveal
    expect(act(s, { type: 'CHOOSE', option: 0 }).encounter).toEqual({ kind: 'event', event: revealed.event });

    s = act(at('event'), { type: 'USE_ITEM', itemId: 'repel' });
    // New options (1–3), not the lone Mystery that was there.
    expect(s.steps[s.position]!.options.length).toBeGreaterThanOrEqual(1);
    expect(s.steps[s.position]!.options).not.toEqual([{ kind: 'event', label: 'event' }]);
    const gym = fresh();
    gym.position = gym.steps.length - 1;
    expect(use(gym, 'repel').ok).toBe(false);
    expect(use(act(at('shop'), { type: 'CHOOSE', option: 0 }), 'repel').ok).toBe(false); // not on the map
  });

  it("Repel re-rolls with the route's own trainers: no Swimmers on land, only Swimmers in Route 20's water, its land battle a battle", () => {
    for (let seed = 1; seed <= 12; seed++) {
      const land = act(createRun('celadon', deck, seed), { type: 'USE_ITEM', itemId: 'repel' });
      expect(land.steps[0]!.options.map((o) => o.trainer ?? '').filter((t) => t.startsWith('Swimmer '))).toEqual([]);
      for (const position of [0, 4, 7]) {
        const sea = createRun('cinnabar', deck, seed);
        sea.position = position;
        const options = act(sea, { type: 'USE_ITEM', itemId: 'repel' }).steps[position]!.options;
        const battles = options.filter((o) => o.kind === 'battle').map((o) => o.trainer!);
        // Spot 4 is the battle on land by the Seafoam Islands: always a battle, never a Swimmer.
        if (position === 4) expect([options.length, battles.length, battles.filter((t) => t.startsWith('Swimmer '))]).toEqual([options.length, options.length, []]);
        else expect(battles.every((t) => t.startsWith('Swimmer '))).toBe(true);
      }
    }
  });
});

describe('runView', () => {
  it('hides the RNG and deck seeds', () => {
    const s = act(at('battle'), { type: 'CHOOSE', option: 0 });
    const view = runView(s, TEST_POOL);
    expect(view).not.toHaveProperty('rngState');
    expect(view.encounter).not.toHaveProperty('deckSeed');
  });
});

describe('a whole run', () => {
  it('can be played from start to finish choosing at random, and every step is reachable', () => {
    for (let seed = 1; seed <= 20; seed++) {
      let s = createRun(RUN_TYPE_IDS[seed % RUN_TYPE_IDS.length]!, deck, seed);
      let games = 0;
      for (let guard = 0; s.phase !== 'won' && guard < 2000; guard++) {
        if (s.phase === 'lost') s = act(s, { type: 'RESTORE_HP' });
        else if (s.phase === 'map') s = act(s, { type: 'CHOOSE', option: (seed + s.position) % s.steps[s.position]!.options.length });
        else if (needsBattle(s)) s = act(s, { type: 'BATTLE_STARTED', gameId: `g${++games}` });
        else if (s.encounter && 'gameId' in s.encounter && s.encounter.gameId) s = act(s, { type: 'BATTLE_OVER', gameId: s.encounter.gameId, won: games % 3 !== 0 });
        else if (s.encounter?.kind === 'elite') s = act(s, { type: 'ACCEPT' });
        else if (s.encounter?.kind === 'reward' || s.encounter?.kind === 'gift') s = act(s, { type: 'PICK', index: 0 });
        else s = act(s, { type: 'LEAVE' });
      }
      expect(s.phase).toBe('won');
      expect(s.position).toBe(s.steps.length - 1);
    }
  });
});

describe('conceding', () => {
  it('ends the run while choosing the next step; with no battle finished, none of its ₱ are banked', () => {
    const s = act(fresh(), { type: 'CONCEDE' });
    expect([s.phase, s.conceded, battlesFought(s), bankablePokedollars(s)]).toEqual(['lost', true, 0, 0]);
    expect(s.log.at(-1)).toBe('Conceded the run before completing a battle: no ₱ banked.');
  });

  it('banks the ₱ once a battle is finished, won or lost', () => {
    for (const won of [true, false]) {
      let s = fight(at('battle'), won);
      if (s.encounter?.kind === 'reward') s = act(s, { type: 'LEAVE' });
      s = act(s, { type: 'CONCEDE' });
      expect([battlesFought(s), battlesCompleted(s), bankablePokedollars(s)]).toEqual([1, 1, s.pokedollars]);
      expect(s.pokedollars).toBeGreaterThan(0);
    }
  });

  it('a conceded battle doesn’t count: conceding it and then the run banks nothing', () => {
    const s = act(fight(at('battle'), false, [], true), { type: 'CONCEDE' });
    expect([battlesFought(s), battlesCompleted(s), bankablePokedollars(s)]).toEqual([1, 0, 0]);
    expect(s.log).toContain('Lost to Lass Haley (conceded): −1 HP.');
  });

  it('a run lost by conceding every battle banks nothing either', () => {
    let s = fresh();
    for (let i = 0; i < MAX_HP; i++) {
      s.steps[s.position] = { options: [{ kind: 'battle', label: 'battle', trainer: 'Lass Haley' }] };
      s = fight(s, false, [], true);
    }
    expect([s.phase, s.conceded, bankablePokedollars(s)]).toEqual(['lost', undefined, 0]);
    expect(s.log.at(-1)).toBe('Out of HP: the run is lost, without completing a battle: no ₱ banked.');
  });

  it('older runs count every battle they finished as completed', () => {
    expect(battlesCompleted({ battlesFought: 2, log: [] })).toBe(2);
    expect(battlesCompleted({ battlesFought: 2, battlesCompleted: 1, log: [] })).toBe(1);
  });

  it('only while choosing the next step, and a conceded run can’t be retried', () => {
    const encounter = act(at('shop'), { type: 'CHOOSE', option: 0 });
    expect(applyRunAction(encounter, { type: 'CONCEDE' }, TEST_POOL, [])).toEqual({ ok: false, error: 'Finish this encounter first' });
    const conceded = act(fresh(), { type: 'CONCEDE' });
    expect(applyRunAction(conceded, { type: 'RESTORE_HP' }, TEST_POOL, [])).toEqual({ ok: false, error: 'A conceded run is over' });
  });

  it('counts the battles of older runs from their log', () => {
    expect(battlesFought({ log: ['Beat Lass Haley: +₱200, +10 EXP.', 'Bought Potion.', 'Lost to Hiker Marcos: −1 HP.'] })).toBe(2);
  });
});

describe('Gen 3 runs', () => {
  const HOENN = ['rustboro', 'dewford', 'mauville', 'lavaridge', 'petalburg', 'fortree', 'mossdeep', 'sootopolis'] as const;

  it('every Hoenn gym run crosses its Emerald map: walked from its entrance through each spot in turn', () => {
    for (const id of HOENN) {
      const [route] = runType(id).routes!;
      expect(route!.sprites, id).toBe('rse');
      const stops = [route!.entrance!, ...route!.spots, ...(route!.exit ? [route!.exit] : [])];
      expect(stops.slice(1).map((to, i) => routePath(route!, stops[i]!, to) !== null), `${id} ${route!.name}`).toEqual(stops.slice(1).map(() => true));
    }
  });

  it("Route 110 (the Mauville City run) is walked up the sandy road, ridden along the Cycling Road and walked again to Mauville, most of its ridden trainers the Cycling Road's Triathletes", () => {
    const route = runType('mauville').routes![0]!;
    expect(route.travel).toBe('bike');
    // On foot from its entrance through the south gatehouse (encounter 1 on the way), riding out of it to the north
    // gatehouse (encounters 2 to 8), on foot out of that one to its exit (encounters 9 and 10).
    const foot = [0, 8, 9];
    expect(travelAt(route, route.entrance!)).toBeUndefined();
    expect(route.spots.map((s) => travelAt(route, s))).toEqual(route.spots.map((_, i) => (foot.includes(i) ? undefined : 'bike')));
    expect(travelAt(route, route.exit!)).toBeUndefined();
    const runs = Array.from({ length: 60 }, (_, seed) => createRun('mauville', deck, seed + 1).steps);
    const battles = (steps: RunState['steps']) => steps.flatMap((s) => s.options.filter((o) => o.kind === 'battle').map((o) => o.trainer!));
    expect(battles(runs.flatMap((s) => foot.map((i) => s[i]!))).filter((t) => t.startsWith('Triathlete '))).toEqual([]);
    const ridden = battles(runs.flatMap((s) => s.slice(1, 8)));
    const share = ridden.filter((t) => t.startsWith('Triathlete ')).length / ridden.length;
    expect(share).toBeGreaterThan(0.7);
    expect(share).toBeLessThan(0.9);
  });

  it("Sootopolis City's spots on land are ordinary (battles against anyone but Swimmers, or other encounters), those in its lake surfed", () => {
    const city = runType('sootopolis').routes![0]!;
    expect(city.travel).toBe('surf');
    const land = city.spots.map((s, i) => (city.walkable[s.y]![s.x] === '.' ? i : -1)).filter((i) => i >= 0);
    expect(land.length).toBeGreaterThan(0);
    const runs = Array.from({ length: 30 }, (_, seed) => createRun('sootopolis', deck, seed + 1).steps);
    // Its first step is always a battle, as every run's.
    expect(runs.every((steps) => steps[0]!.options.some((o) => o.kind === 'battle'))).toBe(true);
    const onLand = runs.flatMap((steps) => land.map((i) => steps[i]!));
    expect(onLand.some((s) => s.options.some((o) => o.kind === 'battle'))).toBe(true);
    expect(onLand.some((s) => s.options.some((o) => !isBattleKind(o.kind)))).toBe(true);
    expect(onLand.flatMap((s) => s.options.filter((o) => o.kind === 'battle').map((o) => o.trainer!)).filter((t) => t.startsWith('Swimmer '))).toEqual([]);
  });

  it('a Hoenn gym run ends with its gym leader, and its Gym Trainer and leader play Gen 3 decks', () => {
    let s = createRun('rustboro', deck, 7);
    // Petalburg Woods' 10 encounters (hoenn-routes.ts), the Gym Trainer and Roxanne.
    expect(s.steps).toHaveLength(12);
    expect(s.steps.at(-1)!.options[0]).toMatchObject({ kind: 'gymLeader', boss: 'roxanne' });
    for (const kind of ['gymTrainer', 'gymLeader'] as const) {
      s = createRun('rustboro', deck, 7);
      s.position = s.steps.findIndex((step) => step.options[0]!.kind === kind);
      s = act(s, { type: 'CHOOSE', option: 0 }, [], GEN3_TEST_POOL);
      const setup = battleSetup(s, GEN3_TEST_POOL);
      expect(setup.deck).toHaveLength(60);
      expect(setup.deck.filter((id) => !GEN3_SETS.includes(id.split('-')[0]!))).toEqual([]);
    }
  });

  it('a Sinnoh gym run ends with its gym leader, and its Gym Trainer and leader play Gen 4 decks', () => {
    let s = createRun('oreburgh', deck, 7);
    // 10 encounters (no map yet: GYM_RUN_STEPS), the Gym Trainer and Roark.
    expect(s.steps).toHaveLength(12);
    expect(s.steps.at(-1)!.options[0]).toMatchObject({ kind: 'gymLeader', boss: 'roark' });
    for (const kind of ['gymTrainer', 'gymLeader'] as const) {
      s = createRun('oreburgh', deck, 7);
      s.position = s.steps.findIndex((step) => step.options[0]!.kind === kind);
      s = act(s, { type: 'CHOOSE', option: 0 }, [], GEN4_TEST_POOL);
      const setup = battleSetup(s, GEN4_TEST_POOL);
      expect(setup.deck).toHaveLength(60);
      expect(setup.deck.filter((id) => !GEN4_SETS.includes(id.split('-')[0]!))).toEqual([]);
    }
  });
});

describe('Gen 2 runs', () => {
  it('every Johto gym run crosses its HGSS route: walked from its entrance through each spot in turn (and out at its exit)', () => {
    for (const id of ['violet', 'azalea', 'goldenrod', 'ecruteak', 'cianwood', 'olivine', 'mahogany', 'blackthorn'] as const) {
      const [route] = runType(id).routes!;
      expect(route!.sprites, id).toBe('hgss');
      const stops = [route!.entrance!, ...route!.spots, ...(route!.exit ? [route!.exit] : [])];
      expect(stops.slice(1).map((to, i) => routePath(route!, stops[i]!, to) !== null), `${id} ${route!.name}`).toEqual(stops.slice(1).map(() => true));
    }
  });

  it("Route 45's ledges are jumped going down only, and Route 44's two maps are joined by its ladder", () => {
    const r45 = runType('blackthorn').routes![0]!;
    expect(r45.walkable.some((r) => r.includes('v'))).toBe(true);
    // Down the route from its first spot to its last, but not back up.
    expect(routePath(r45, r45.spots[0]!, r45.spots.at(-1)!)).not.toBeNull();
    expect(routePath(r45, r45.spots.at(-1)!, r45.spots[0]!)).toBeNull();
    // Each ledge is jumped over as one move (the user's): from the tile above it to the one below, never standing on it.
    const down = routePath(r45, r45.spots[0]!, r45.spots.at(-1)!)!;
    const ledge = (t: RouteSpot) => r45.walkable[t.y]?.[t.x] === 'v';
    expect(down.some((s) => ledge(s.tile))).toBe(false);
    const jumps = down.filter((s) => s.jump);
    expect(jumps.length).toBeGreaterThan(0);
    for (const s of jumps) {
      const before = down[down.indexOf(s) - 1]?.tile ?? r45.spots[0]!;
      expect([s.tile.x - before.x, s.tile.y - before.y, ledge({ x: s.tile.x, y: s.tile.y - 1 })]).toEqual([0, 2, true]);
    }
    // The ice cave in two maps (the user's): the lower area up to its ladder (its exit), 5 encounters each.
    const [r44, upper] = runType('mahogany').routes!;
    expect([r44!.name, upper!.name, r44!.spots.length, upper!.spots.length]).toEqual(['Route 44', 'Route 44 (upper)', 5, 5]);
    expect(r44!.exit).toEqual({ x: 8, y: 13 });
    expect(routePath(r44!, r44!.entrance!, r44!.exit!)).not.toBeNull();
    expect(routePath(upper!, upper!.entrance!, upper!.exit!)).not.toBeNull();
    // Encounters 4 and 5 are on its raised area (the user's): up its stairs at 27-28,23 and down those at 15-16,15.
    const via = (from: RouteSpot, to: RouteSpot, xs: number[], y: number) => routePath(r44!, from, to)?.some(({ tile }) => tile.y === y && xs.includes(tile.x));
    expect(via(r44!.spots[2]!, r44!.spots[3]!, [27, 28], 23)).toBe(true);
    expect(via(r44!.spots[4]!, r44!.exit!, [15, 16], 15)).toBe(true);
    // Its ice is slid across (the user's): every encounter on both maps can still be walked to, in order.
    for (const route of [r44!, upper!]) {
      const stops = [route.entrance!, ...route.spots, route.exit!];
      stops.slice(1).forEach((to, i) => expect(routePath(route, stops[i]!, to), `${route.name} to stop ${i + 1}`).not.toBeNull());
    }
    // Up onto the ice from encounter 1 (19,32): on past 19,31 to the rock at 19,25, so 19,31 can't be stopped on.
    const slide = routePath(r44!, { x: 19, y: 32 }, { x: 19, y: 26 })!;
    expect(slide.map((s) => [s.tile.y, !!s.slide])).toEqual([[31, true], [30, true], [29, true], [28, true], [27, true], [26, true]]);
    expect(routePath(r44!, { x: 19, y: 32 }, { x: 19, y: 31 })).toBeNull();
    // Someone standing on the ice stops a slide in front of them.
    expect(routePath(r44!, { x: 19, y: 32 }, { x: 19, y: 30 }, new Set(['19,29']))?.at(-1)).toEqual({ tile: { x: 19, y: 30 }, slide: true });
  });

  it("Mahogany Gym's ice is slid across: its ice blocks and the Gym Trainer standing on it stop a slide, so Pryce can be walked to", () => {
    const gym = MAHOGANY_GYM;
    expect(gym.ice?.some((r) => r.includes('i'))).toBe(true);
    // The people standing there (as the run screen has them) are in the way.
    const people = new Set(gym.stands!.map((t) => `${t.x},${t.y}`));
    const toTrainer = routePath(gym, gym.entrance!, gym.spots[0]!, people)!;
    // Up onto the Gym Trainer's spot (9,13) from below, stopped there by the Gym Trainer (9,12).
    expect(toTrainer.at(-1)).toEqual({ tile: { x: 9, y: 13 }, slide: true });
    expect(routePath(gym, gym.spots[0]!, gym.spots[1]!, people)).not.toBeNull();
    // Without the Gym Trainer there, his spot can't be stopped on.
    expect(routePath(gym, gym.entrance!, gym.spots[0]!, new Set([`${gym.stands![1]!.x},${gym.stands![1]!.y}`]))).toBeNull();
    // The Gym Challenge's room (Pryce only): in at 7,9 and up to him.
    const room = JOHTO_BOSS_ROOMS.pryce!;
    expect(routePath(room, room.entrance!, room.spots[0]!, new Set(room.stands!.map((t) => `${t.x},${t.y}`)))).not.toBeNull();
  });

  it("Route 42 is two maps (the user's): the first three chambers up to the ladder, then the fourth chamber, from its hole", () => {
    const [r42, upper] = runType('olivine').routes!;
    expect([r42!.name, upper!.name, r42!.spots.length, upper!.spots.length]).toEqual(['Route 42', 'Route 42 (upper)', 8, 2]);
    // No fading links on either: the ladder is the first map's exit, the hole the second's entrance.
    expect([r42!.links, upper!.links, r42!.exit, upper!.entrance]).toEqual([undefined, undefined, { x: 67, y: 23 }, { x: 57, y: 18 }]);
    for (const [route, from, to] of [[r42!, r42!.entrance!, r42!.exit!], [upper!, upper!.entrance!, upper!.exit!]] as const) {
      const walk = routePath(route, from, to);
      expect(walk).not.toBeNull();
      expect(walk!.some((s) => s.fade)).toBe(false);
    }
  });

  it("a Johto gym run ends with its gym leader, and its Gym Trainer and leader play Gen 2 decks", () => {
    let s = createRun('violet', deck, 7);
    // Route 30's 10 encounters (johto-routes.ts), the Gym Trainer and Falkner.
    expect(s.steps).toHaveLength(12);
    expect(s.steps.at(-1)!.options[0]).toMatchObject({ kind: 'gymLeader', boss: 'falkner' });
    for (const kind of ['gymTrainer', 'gymLeader'] as const) {
      s = createRun('violet', deck, 7);
      s.position = s.steps.findIndex((step) => step.options[0]!.kind === kind);
      s = act(s, { type: 'CHOOSE', option: 0 }, [], GEN2_TEST_POOL);
      const setup = battleSetup(s, GEN2_TEST_POOL);
      expect(setup.deck).toHaveLength(60);
      expect(setup.deck.filter((id) => !GEN2_SETS.includes(id.split('-')[0]!))).toEqual([]);
    }
  });
});

describe('Gen 4 runs', () => {
  it('every Sinnoh gym run crosses its Diamond and Pearl maps: each walked from its entrance through each spot in turn and out at its exit', () => {
    for (const id of ['oreburgh', 'eterna', 'veilstone', 'pastoria', 'hearthome', 'canalave', 'snowpoint', 'sunyshore'] as const) {
      for (const route of runType(id).routes!) {
        expect(route.sprites, `${id} ${route.name}`).toBe('dp');
        const stops = [route.entrance!, ...route.spots, route.exit!];
        expect(stops.slice(1).map((to, i) => routePath(route, stops[i]!, to) !== null), `${id} ${route.name}`).toEqual(stops.slice(1).map(() => true));
      }
      expect(runType(id).routes!.reduce((n, r) => n + r.spots.length, 0), id).toBe(10);
    }
  });

  it("the Sinnoh Gym Challenge and Champion runs have each boss's room, Pastoria's Pokémon Center after the fourth gym", () => {
    expect(runType('sinnohGyms').routes!.map((m) => m.name)).toEqual(['Oreburgh Gym', 'Eterna Gym', 'Veilstone Gym', 'Pastoria Gym', 'Pokémon Center', 'Hearthome Gym', 'Canalave Gym', 'Snowpoint Gym', 'Sunyshore Gym']);
    expect(runType('sinnohChampion').routes!.slice(-5).map((m) => m.name)).toEqual(["Aaron's Room", "Bertha's Room", "Flint's Room", "Lucian's Room", "Cynthia's Room"]);
    expect(runType('sinnohChampion').routes!.every((m) => m.sprites === 'dp')).toBe(true);
  });
});

describe('Gen 5 runs', () => {
  const STRIATON = ['Cilan', 'Chili', 'Cress'];
  const bossSteps = (s: RunState) => s.steps.flatMap((st) => st.options).filter((o) => o.kind === 'gymTrainer' || isBossKind(o.kind));

  it("a Striaton run meets one of its three leaders at random, the same on its Gym Trainer's step and his own, his deck and his type's Gym Trainer", () => {
    const met = new Set<string>();
    for (let seed = 1; seed <= 30; seed++) {
      const s = createRun('striaton', deck, seed);
      const [gymTrainer, leader] = bossSteps(s);
      expect(gymTrainer!.boss, `seed ${seed}`).toBe(leader!.boss);
      expect(STRIATON).toContain(leader!.trainer);
      expect(leader!.label).toBe(`Gym Leader ${leader!.trainer}`);
      met.add(leader!.trainer!);
      // His own deck at Gym leader difficulty, his Gym Trainer a deck of his type (Gen 5's basic Energy of it).
      s.position = s.steps.length - 1;
      const setup = battleSetup(act(s, { type: 'CHOOSE', option: 0 }, [], GEN5_TEST_POOL), GEN5_TEST_POOL);
      expect(setup).toMatchObject({ difficulty: 'gymLeader', opponent: leader!.trainer });
      expect(setup.deck).toContain({ Cilan: 'bw1-105', Chili: 'bw1-106', Cress: 'bw1-107' }[leader!.trainer!]);
      s.position = s.steps.length - 2;
      const trainerDeck = battleSetup(act(s, { type: 'CHOOSE', option: 0 }, [], GEN5_TEST_POOL), GEN5_TEST_POOL).deck;
      const basics = trainerDeck.filter((id) => GEN5_TEST_POOL.find((c) => c.def.id === id)!.def.kind === 'energy' && id.startsWith('bw1-1'));
      expect(new Set(basics), `seed ${seed}`).toEqual(new Set([{ Cilan: 'bw1-105', Chili: 'bw1-106', Cress: 'bw1-107' }[leader!.trainer!]]));
    }
    expect([...met].sort()).toEqual([...STRIATON].sort());
  });

  it('beating whichever Striaton leader gives the Trio Badge', () => {
    for (const seed of [1, 2, 3, 4, 5]) {
      const s = createRun('striaton', deck, seed);
      s.position = s.steps.length - 1;
      const won = fight(s, true);
      expect(won.phase).toBe('won');
      expect(won.badges).toEqual(['trio-badge']);
    }
  });

  it("the Unova Gym Challenge and Champion runs meet one Striaton leader first, then the rest in Black and White's order; the Champion run ends with Alder and the ribbon", () => {
    const gyms = createRun('unovaGyms', deck, 7);
    const names = bossSteps(gyms).map((o) => o.trainer);
    expect(STRIATON).toContain(names[0]);
    expect(names.slice(1)).toEqual(['Lenora', 'Burgh', 'Elesa', 'Clay', 'Skyla', 'Brycen', 'Drayden']);
    expect(gyms.steps[4]!.options.map((o) => o.kind)).toEqual(['center']);
    const champion = createRun('unovaChampion', deck, 7);
    const all = bossSteps(champion).map((o) => o.trainer);
    expect(all.slice(-5)).toEqual(['Shauntal', 'Grimsley', 'Caitlin', 'Marshal', 'Alder']);
    champion.position = champion.steps.length - 1;
    const won = fight(champion, true);
    expect(won.phase).toBe('won');
    expect(won.badges).toEqual(['unova-champion-ribbon']);
  });

  it("every Unova gym run crosses its Black maps: 10 encounters, each map walked from its entrance through each spot and out at its exit, then the Gym Trainer and the leader", () => {
    for (const id of ['striaton', 'nacrene', 'castelia', 'nimbasa', 'driftveil', 'mistralton', 'icirrus', 'opelucid'] as const) {
      const type = runType(id);
      expect(type.routes!.reduce((n, r) => n + r.spots.length, 0), id).toBe(10);
      for (const route of [...type.routes!, type.gym!]) expect(route.sprites, `${id} ${route.name}`).toBe('bw');
      for (const route of type.routes!) {
        const stops = [route.entrance!, ...route.spots, route.exit!];
        expect(stops.slice(1).map((to, i) => routePath(route, stops[i]!, to) !== null), `${id} ${route.name}`).toEqual(stops.slice(1).map(() => true));
      }
      const s = createRun(id, deck, 1);
      expect(s.steps.map((st) => st.options[0]!.kind).slice(-2), id).toEqual(['gymTrainer', 'gymLeader']);
      expect(s.steps.length, id).toBe(12);
    }
  });

  it("every kind of grass on a Unova map has Black's own rustle (its picture there), and its tiles are tall grass", () => {
    const maps = RUN_TYPE_IDS.filter((id) => runType(id).generation === 5).flatMap((id) => runType(id).routes ?? []);
    for (const m of maps.filter((r) => r.grass)) {
      const letters = new Set(m.grass!.join('').replace(/\./g, ''));
      expect(Object.keys(m.rustle ?? {}).sort(), m.name).toEqual([...letters].sort());
      for (const src of Object.values(m.rustle!)) expect(existsSync(new URL(`../../../apps/web/public${src}`, import.meta.url)), `${m.name} ${src}`).toBe(true);
      const spot = m.grass!.flatMap((r, y) => [...r].flatMap((c, x) => (c !== '.' ? [{ x, y }] : [])))[0]!;
      expect(inGrass(m, spot), m.name).toBe(true);
      expect(rustleAt(m, spot), m.name).toBe(m.rustle![m.grass![spot.y]![spot.x]!]);
    }
  });

  it("the Unova Gym Challenge and Champion runs have each boss's room, Nimbasa's Pokémon Center after the fourth gym", () => {
    expect(runType('unovaGyms').routes!.map((m) => m.name)).toEqual(['Striaton Gym', 'Nacrene Gym', 'Castelia Gym', 'Nimbasa Gym', 'Pokémon Center', 'Driftveil Gym', 'Mistralton Gym', 'Icirrus Gym', 'Opelucid Gym']);
    expect(runType('unovaChampion').routes!.slice(-5).map((m) => m.name)).toEqual(["Shauntal's Room", "Grimsley's Room", "Caitlin's Room", "Marshal's Room", "Alder's Room"]);
    expect(runType('unovaChampion').routes!.every((m) => m.sprites === 'bw')).toBe(true);
  });
});

describe('Gen 6 runs', () => {
  const bossSteps = (s: RunState) => s.steps.flatMap((st) => st.options).filter((o) => o.kind === 'gymTrainer' || isBossKind(o.kind));

  it("a Kalos gym run is 10 encounters along its map (Route 13's live 3D scene), then its Gym Trainer and leader in Lumiose Gym; every battle under the XY era's first-turn rule", () => {
    const s = createRun('lumiose', deck, 3);
    expect(runType('lumiose').routes!.map((r) => [r.name, r.spots.length])).toEqual([['Route 13', 10]]);
    expect(runType('lumiose').gym!.name).toBe('Lumiose Gym');
    expect(bossSteps(s).map((o) => o.kind)).toEqual(['gymTrainer', 'gymLeader']);
    expect(bossSteps(s)[1]!.trainer).toBe('Clemont');
    expect(s.steps.length).toBe(12);
    // The first encounter (a trainer), the Gym Trainer (a deck of Lightning: XY's basic Energy) and Clemont himself.
    const first = battleSetup(act(s, { type: 'CHOOSE', option: 0 }, [], GEN6_TEST_POOL), GEN6_TEST_POOL);
    expect(first.rules.map((r) => r.kind)).toContain('xyFirstTurn');
    s.position = s.steps.length - 2;
    const gymTrainer = battleSetup(act(s, { type: 'CHOOSE', option: 0 }, [], GEN6_TEST_POOL), GEN6_TEST_POOL);
    expect(gymTrainer.rules.map((r) => r.kind)).toContain('xyFirstTurn');
    expect(new Set(gymTrainer.deck.filter((id) => GEN6_TEST_POOL.find((c) => c.def.id === id)!.def.kind === 'energy' && id !== 'xy1-130' && id.startsWith('xy1-13')))).toEqual(new Set(['xy1-135']));
    s.position = s.steps.length - 1;
    const leader = battleSetup(act(s, { type: 'CHOOSE', option: 0 }, [], GEN6_TEST_POOL), GEN6_TEST_POOL);
    expect(leader).toMatchObject({ difficulty: 'gymLeader', opponent: 'Clemont' });
    expect(leader.rules.map((r) => r.kind)).toContain('xyFirstTurn');
    const won = fight(s, true);
    expect(won.phase).toBe('won');
    expect(won.badges).toEqual(['voltage-badge']);
  });

  it("the Kalos Gym Challenge and Champion runs meet the leaders in X and Y's order; the Champion run ends with the Elite Four, Diantha and the ribbon", () => {
    const gyms = createRun('kalosGyms', deck, 7);
    expect(bossSteps(gyms).map((o) => o.trainer)).toEqual(['Viola', 'Grant', 'Korrina', 'Ramos', 'Clemont', 'Valerie', 'Olympia', 'Wulfric']);
    expect(gyms.steps[4]!.options.map((o) => o.kind)).toEqual(['center']);
    const champion = createRun('kalosChampion', deck, 7);
    expect(bossSteps(champion).map((o) => o.trainer).slice(-5)).toEqual(['Malva', 'Siebold', 'Wikstrom', 'Drasna', 'Diantha']);
    champion.position = champion.steps.length - 1;
    const won = fight(champion, true);
    expect(won.phase).toBe('won');
    expect(won.badges).toEqual(['kalos-champion-ribbon']);
  });
});
