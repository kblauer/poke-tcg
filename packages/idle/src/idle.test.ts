import { describe, expect, it } from 'vitest';
import { areas, isTown, legendOf, mapView, type TownArea, type WalkArea } from './areas.js';
import { SPECIES } from './data/gen1/species.js';
import { ENCOUNTERS } from './data/gen1/encounters.js';
import { familyMovesUpTo } from './mon.js';
import type { BattleEvent } from './battle.js';
import { catchTextFrame, FRAME_MS, openingMs } from './battle-timing.js';
import { townMapPlaces, townMapArea } from './town-map.js';
import { inGeneration } from './generation.js';
import { applyIdleAction, shouldCatch, atProgress, legendError, rodsOf, starters, BATTLE_HOLD_MS, BATTLE_MS, catchUp, cutSegment, mapGrindPlan, progressOf, reachedArea, repairState, travelError, wildSpots, mapLabel, shortLabel, createIdleRun, DEFAULT_IDLE_SETTINGS, FADE_MS, grindTarget, idleView, meetStep, loopMode, modeOf, playing, previousRoute, routeGrindPlan, starterOptions, TICK_MS, TOWN_WAIT_MS, simulateSegment, storeStock, sellable, sellPrice, topLevel, visitStore, type IdleSettings, type IdleState, type SegmentEvent, type WildSpot } from './idle.js';

type BattleSeg = Extract<SegmentEvent, { t: 'battle' }>;

/** The settings with auto-grind off (it's on by default). */
const MANUAL: IdleSettings = { ...DEFAULT_IDLE_SETTINGS, autoGrind: false };

/** A player who goes into every gym and on, and keeps a few Potions and Poké Balls in the bag. */
function townChoice(state: IdleState): IdleState {
  const area = areas()[state.area]!;
  if (!isTown(area)) return state;
  let s = state;
  const stock = storeStock(area);
  for (const [item, want] of [['potion', 5], ['super-potion', 5], ['poke-ball', 5], ['great-ball', 5]] as const) {
    if (!stock.includes(item) || (s.bag[item] ?? 0) >= want) continue;
    const r = applyIdleAction(s, { type: 'BUY', item, count: want - (s.bag[item] ?? 0) });
    if (r.ok) s = r.state;
  }
  const gym = applyIdleAction(s, { type: 'GYM' });
  if (gym.ok) return gym.state;
  const on = applyIdleAction(s, { type: 'CONTINUE' });
  if (!on.ok) throw new Error(on.error);
  return on.state;
}

function play(seed: number, settings: IdleSettings, maxSegments: number) {
  let state = createIdleRun({ species: [1, 4, 7][seed % 3]! }, seed);
  const caught = new Set<number>();
  let segments = 0;
  // A route grind (a white-out starts one): the player presses Continue route once the best Pokémon is 2 levels up.
  let grindFrom: number | null = null;
  while (state.phase !== 'won' && segments < maxSegments) {
    if (state.phase === 'town') {
      state = visitStore(state, settings).state;
      state = townChoice(state);
      continue;
    }
    if (!state.loop) grindFrom = null;
    else if (grindFrom === null) grindFrom = topLevel(state.party);
    else if (topLevel(state.party) >= grindFrom + 2) {
      const on = applyIdleAction(state, { type: 'CONTINUE_ROUTE' });
      if (on.ok) state = on.state;
      grindFrom = null;
    }
    const next = simulateSegment(state, settings, caught);
    if (!next) break;
    state = next.state;
    segments++;
  }
  return { state, segments };
}

describe('an idle run', () => {
  it("a starter from the Pokédex keeps its record's IVs but never has EVs (the user's, 2026-12-14)", () => {
    const ivs = [31, 30, 29, 28, 27, 26] as const;
    const s = createIdleRun({ species: 4, ivs: [...ivs] }, 1);
    expect(s.party[0]!.ivs).toEqual([...ivs]);
    expect(s.party[0]!.evs).toEqual([0, 0, 0, 0, 0, 0]);
  });

  it('starts with a level-5 starter and the game\'s money', () => {
    const s = createIdleRun({ species: 4 }, 1);
    expect(s.party).toHaveLength(1);
    expect(s.party[0]!.level).toBe(5);
    expect(s.party[0]!.moves).toEqual(['scratch', 'growl']);
    expect(s.money).toBe(3000);
    expect(s.rivalStarter).toBe('squirtle');
  });

  it('is deterministic for a seed', () => {
    const a = play(5, DEFAULT_IDLE_SETTINGS, 60);
    const b = play(5, DEFAULT_IDLE_SETTINGS, 60);
    expect(a.state).toEqual(b.state);
  });

  // A whole run, a town's choices made by a player who always goes on: it must reach the Champion (however many white-outs).
  it('plays to the Champion', { timeout: 120000 }, () => {
    for (const seed of [1, 2]) {
      const { state, segments } = play(seed, DEFAULT_IDLE_SETTINGS, 40000);
      const how = `seed ${seed}: ${state.phase} in ${areas()[state.area]!.id} after ${segments} segments, ${state.totals.whiteOuts} white-outs`;
      expect(state.phase, how).toBe('won');
      expect(state.badges).toHaveLength(8);
      // The 8th badge's Master Ball, never thrown by itself.
      expect(state.bag['master-ball'], how).toBe(1);
    }
  });

  it('plays to the Champion with auto-grind, each gym at its highest level or more', { timeout: 120000 }, () => {
    const { state, segments } = play(3, { ...DEFAULT_IDLE_SETTINGS, autoGrind: true }, 40000);
    expect(state.phase, `${state.phase} in ${areas()[state.area]!.id} after ${segments} segments`).toBe('won');
    expect(topLevel(state.party)).toBeGreaterThanOrEqual(grindTarget(areas().findIndex((a) => a.id === 'indigo-plateau'), state.rivalStarter)!);
  });

  it('catches up offline until a town', () => {
    const s = createIdleRun({ species: 7 }, 9);
    const { state, summary } = catchUp(s, DEFAULT_IDLE_SETTINGS, new Set(), 60 * 60 * 1000, 1000);
    expect(summary.battles).toBeGreaterThan(0);
    expect(state.phase === 'town' || summary.stopped === 'time').toBe(true);
  });

  it('catches up nothing a moment after starting: only whole segments that fit in the time away', () => {
    const s = createIdleRun({ species: 4 }, 3);
    expect(catchUp(s, DEFAULT_IDLE_SETTINGS, new Set(), 1000).summary.segments).toBe(0);
    const first = simulateSegment(s, DEFAULT_IDLE_SETTINGS, new Set())!.segment.durationMs;
    expect(catchUp(s, DEFAULT_IDLE_SETTINGS, new Set(), first - 1).summary.segments).toBe(0);
    expect(catchUp(s, DEFAULT_IDLE_SETTINGS, new Set(), first).summary.segments).toBe(1);
  });

  it("starts coming out of Professor Oak's lab in Pallet Town, then walks Route 1", () => {
    const s = createIdleRun({ species: 1 }, 1);
    const leg = (areas()[s.area] as WalkArea).legs[s.leg]!;
    expect(leg.maps[leg.track[s.step]![0]]).toBe('PalletTown');
    expect(leg.track[s.step]!.slice(1, 3)).toEqual([16, 13]);
    expect(leg.maps.at(-1)).toBe('Route1');
  });

  it('has a grind loop before every gym: a ring of wild encounter tiles, each a step from the next', () => {
    for (const town of areas().filter(isTown).filter((t) => t.gym)) {
      const grind = town.grind!;
      expect(grind, town.id).toBeDefined();
      // The area walked just before the town.
      expect(areas()[areas().indexOf(town) - 1]!.id, town.id).toBe(grind.area);
      const loop = grind.loop;
      expect(loop.length, town.id).toBeGreaterThanOrEqual(4);
      loop.forEach(([m, x, y, , tile], i) => {
        const [nm, nx, ny] = loop[(i + 1) % loop.length]!;
        expect(nm, town.id).toBe(m);
        expect(Math.abs(nx - x) + Math.abs(ny - y), town.id).toBe(1);
        expect('lw', town.id).toContain(tile[0]);
      });
    }
  });

  it("grinds to the gym's highest level (Brock's Onix, Lv. 14), then goes into the gym", () => {
    const pewter = areas().findIndex((a) => a.id === 'pewter-city');
    expect(grindTarget(pewter, 'charmander')).toBe(14);
    const start = { ...createIdleRun({ species: 4 }, 4), area: pewter, phase: 'town' as const };
    const grinding = applyIdleAction(start, { type: 'GRIND' });
    expect(grinding.ok).toBe(true);
    let state = (grinding as { state: IdleState }).state;
    expect(state.phase).toBe('grinding');
    let segments = 0;
    while (state.phase === 'grinding' && segments < 500) {
      const next = simulateSegment(state, DEFAULT_IDLE_SETTINGS, new Set())!;
      expect(next.segment.events[0]!.t).toBe('grind');
      state = next.state;
      segments++;
    }
    // A white-out ends it in town; otherwise it reached the level and went into Pewter Gym.
    if (state.phase === 'town') expect(state.totals.whiteOuts).toBeGreaterThan(0);
    else {
      expect(areas()[state.area]!.id).toBe('pewter-gym');
      expect(topLevel(state.party)).toBeGreaterThanOrEqual(14);
    }
    expect(applyIdleAction({ ...start, party: [{ ...start.party[0]!, level: 14 }] }, { type: 'GRIND' }).ok).toBe(false);
  });

  it('stops grinding back in town', () => {
    const pewter = areas().findIndex((a) => a.id === 'pewter-city');
    const s = (applyIdleAction({ ...createIdleRun({ species: 1 }, 2), area: pewter, phase: 'town' }, { type: 'GRIND' }) as { state: IdleState }).state;
    const back = applyIdleAction(s, { type: 'STOP_GRIND' });
    expect(back.ok && back.state.phase).toBe('town');
    expect(back.ok && back.state.grind).toBeUndefined();
  });

  it('auto-grinds on reaching a gym town, and with the level reached, goes into the gym', () => {
    // Route 2's end, the step before Pewter City.
    const route2 = areas().findIndex((a) => a.id === 'route-2');
    const leg = (areas()[route2] as WalkArea).legs.length - 1;
    const base = createIdleRun({ species: 4 }, 6);
    const end = { ...base, area: route2, leg, step: (areas()[route2] as WalkArea).legs[leg]!.track.length - 1, beaten: (areas()[route2] as WalkArea).trainers.map((t) => t.key) };
    const auto = { ...DEFAULT_IDLE_SETTINGS, autoGrind: true };
    expect(simulateSegment(end, auto, new Set())!.state.phase).toBe('grinding');
    expect(simulateSegment(end, MANUAL, new Set())!.state.phase).toBe('town');
    const strong = { ...end, party: [{ ...end.party[0]!, level: 20 }] };
    expect(areas()[simulateSegment(strong, auto, new Set())!.state.area]!.id).toBe('pewter-gym');
  });

  it('after a white-out, auto-grind trains 2 levels above the party\'s highest, then goes into the gym again', () => {
    // A level-14 Magikarp knows only Splash: it can't win in Pewter Gym.
    const gym = areas().findIndex((a) => a.id === 'pewter-gym');
    let state: IdleState = { ...createIdleRun({ species: 129 }, 8), area: gym };
    state.party = [{ ...state.party[0]!, level: 14, moves: ['splash'], slots: [] }];
    const auto = { ...DEFAULT_IDLE_SETTINGS, autoGrind: true };
    for (let i = 0; i < 20 && !state.totals.whiteOuts; i++) state = simulateSegment(state, auto, new Set())!.state;
    expect(state.totals.whiteOuts).toBe(1);
    expect(state.phase).toBe('grinding');
    expect(state.grind!.level).toBe(16);
    // Without auto-grind it waits in town.
    let manual: IdleState = { ...createIdleRun({ species: 129 }, 8), area: gym };
    manual.party = state.party.map((m) => ({ ...m, level: 14 }));
    for (let i = 0; i < 20 && !manual.totals.whiteOuts; i++) manual = simulateSegment(manual, MANUAL, new Set())!.state;
    expect(manual.phase).toBe('town');
    // A white-out costs nothing (the user's).
    expect(manual.money).toBe(createIdleRun({ species: 129 }, 8).money);
  });

  it("fights a gym's Gym Trainers once a run: back in the gym, only the leader is left", () => {
    const gym = areas().findIndex((a) => a.id === 'pewter-gym');
    const town = areas().findIndex((a) => a.id === 'pewter-city');
    const base = createIdleRun({ species: 6 }, 8);
    let state: IdleState = { ...base, area: gym, party: [{ ...base.party[0]!, level: 70, moves: ['flamethrower', 'slash', 'scratch'], slots: ['flamethrower', 'slash'] }] };
    for (let i = 0; i < 20 && !state.beaten.includes('camper-liam'); i++) state = simulateSegment(state, MANUAL, new Set())!.state;
    expect(state.gymBeaten).toEqual(['camper-liam']);
    // Back in Pewter City with Brock unbeaten (as after a white-out), then into the gym again: Liam is walked past.
    const again = applyIdleAction({ ...state, area: town, phase: 'town' }, { type: 'GYM' });
    if (!again.ok) throw new Error(again.error);
    expect(again.state.beaten).toEqual(['camper-liam']);
    const next = simulateSegment(again.state, MANUAL, new Set())!;
    expect(next.segment.events.flatMap((e) => (e.t === 'spotted' ? [e.trainer] : []))).toEqual(['leader-brock']);
    // A route's trainers aren't kept: on from the town, Route 3's are all to fight.
    const on = applyIdleAction({ ...state, area: town, phase: 'town', badges: ['Boulder'] }, { type: 'CONTINUE' });
    if (!on.ok) throw new Error(on.error);
    expect(on.state.beaten).toEqual([]);
  });

  describe('grinding on a route', () => {
    /** A run on Route 3 with a party that wins every battle, walked until it has beaten `n` trainers there. */
    const route3 = (n: number) => {
      const area = areas().findIndex((a) => a.id === 'route-3');
      const base = createIdleRun({ species: 6 }, 11);
      let s: IdleState = { ...base, area, party: [{ ...base.party[0]!, level: 70, moves: ['flamethrower', 'slash', 'scratch'], slots: ['flamethrower', 'slash'] }] };
      for (let i = 0; i < 500 && s.beaten.length < n; i++) s = simulateSegment(s, MANUAL, new Set())!.state;
      return s;
    };

    it('trainer grind fights every trainer of the route in a loop, never past the last; rematches pay a quarter; Continue route goes on from where it was', () => {
      const start = route3(1);
      const area = areas()[start.area] as WalkArea;
      const keys = area.trainers.map((t) => t.key).filter((k) => meetStep(area, k));
      const r = applyIdleAction(start, { type: 'TRAINER_GRIND' });
      expect(r.ok).toBe(true);
      let s = (r as { state: IdleState }).state;
      expect(s.loop).toMatchObject({ kind: 'trainers', keys, resume: { leg: start.leg, step: start.step } });
      expect(s.beaten).toEqual([]);
      const last = keys.map((k) => meetStep(area, k)!).reduce((x, y) => (x.leg > y.leg || (x.leg === y.leg && x.step > y.step) ? x : y));
      const money: { why: string; amount: number }[] = [];
      for (let i = 0; i < 400; i++) {
        const next = simulateSegment(s, MANUAL, new Set())!;
        s = next.state;
        for (const e of next.segment.events) if (e.t === 'money') money.push(e);
        expect(s.leg < last.leg || (s.leg === last.leg && s.step <= last.step)).toBe(true);
      }
      // Every trainer at least twice: the full prize first, a quarter after.
      for (const k of keys) expect(s.paid).toContain(k);
      const first = money.find((m) => !m.why.endsWith('rematch'))!;
      const again = money.find((m) => m.why === `${first.why}, rematch`)!;
      expect(again.amount).toBe(Math.floor(first.amount / 4));
      const on = applyIdleAction(s, { type: 'CONTINUE_ROUTE' });
      expect(on.ok && on.state.loop).toBeUndefined();
      // Where it started grinding, or further on if the loop was past it.
      const at = on.ok ? on.state : start;
      expect(at.leg > start.leg || (at.leg === start.leg && at.step >= start.step)).toBe(true);
      expect(at.leg > s.leg || (at.leg === s.leg && at.step >= s.step)).toBe(true);
      // The trainers it beat count in the real run.
      expect(on.ok && keys.every((k) => on.state.beaten.includes(k))).toBe(true);
    });

    it('a white-out in a trainer grind turns it to a wild grind near the route start, its beaten trainers kept', () => {
      // Route 2 (and Viridian Forest): grass from its start.
      const area = areas().findIndex((a) => a.id === 'route-2');
      const base = createIdleRun({ species: 129 }, 3);
      let s: IdleState = { ...base, area, beaten: [], party: [{ ...base.party[0]!, level: 2, moves: ['splash'], slots: [] }] };
      s = (applyIdleAction(s, { type: 'TRAINER_GRIND' }) as { state: IdleState }).state;
      for (let i = 0; i < 100 && !s.totals.whiteOuts; i++) s = simulateSegment(s, MANUAL, new Set())!.state;
      expect(s.totals.whiteOuts).toBe(1);
      expect(s.loop?.kind).toBe('pace');
      expect(s.area).toBe(area);
      expect(s.leg).toBe(0);
      expect(s.step).toBeLessThan(30);
    });

    it('wild grind paces over wild encounter tiles near where it is', () => {
      let s = createIdleRun({ species: 4 }, 2);
      s = { ...s, step: 50, party: [{ ...s.party[0]!, level: 60 }] };
      const r = applyIdleAction(s, { type: 'WILD_GRIND' });
      expect(r.ok).toBe(true);
      let g = (r as { state: IdleState }).state;
      const loop = g.loop as Extract<NonNullable<IdleState['loop']>, { kind: 'pace' }>;
      expect(loop.kind).toBe('pace');
      for (let i = 0; i < 30; i++) {
        g = simulateSegment(g, MANUAL, new Set())!.state;
        expect(g.step).toBeGreaterThanOrEqual(loop.from);
        expect(g.step).toBeLessThanOrEqual(loop.to);
      }
      expect(g.totals.wild).toBeGreaterThan(s.totals.wild);
      const on = applyIdleAction(g, { type: 'CONTINUE_ROUTE' });
      expect(on.ok && on.state.step).toBe(50);
    });

    it('with no wild Pokémon where it is, goes back to the most recent stretch that has them, and Continue route returns', () => {
      const wild = (leg: WalkArea['legs'][number]) => leg.track.some(([, , , , t]) => t[0] === 'l' || t[0] === 'w');
      let checked = 0;
      areas().forEach((a, i) => {
        // (A legendary Pokémon's walk meets none, on purpose: no grinding there.)
        if ((a.kind !== 'route' && a.kind !== 'dungeon') || legendOf(i)) return;
        (a as WalkArea).legs.forEach((leg, li) => {
          if (wild(leg)) return;
          checked++;
          const plan = routeGrindPlan({ ...createIdleRun({ species: 4 }, 1), area: i, leg: li, step: leg.track.length - 1, beaten: [] }, 'wild');
          expect('error' in plan, `${a.id} leg ${li}`).toBe(false);
          const p = plan as Extract<typeof plan, { kind: 'pace' }>;
          expect(p.kind).toBe('pace');
          expect(p.area < i || (p.area === i && p.leg < li), `${a.id} leg ${li}`).toBe(true);
          expect(wild((areas()[p.area] as WalkArea).legs[p.leg]!)).toBe(true);
        });
      });
      expect(checked).toBeGreaterThan(0);
      // Route 23 past Victory Road (no wild Pokémon): back into Victory Road's caves, then back again on Continue route.
      const vr = areas().findIndex((a) => a.id === 'victory-road');
      const s: IdleState = { ...createIdleRun({ species: 4 }, 1), area: vr, leg: 1, step: 5, beaten: [] };
      const g = applyIdleAction(s, { type: 'WILD_GRIND' });
      expect(g.ok && [g.state.area, g.state.leg]).toEqual([vr, 0]);
      const on = g.ok ? applyIdleAction(g.state, { type: 'CONTINUE_ROUTE' }) : g;
      expect(on.ok && [on.state.area, on.state.leg, on.state.step]).toEqual([vr, 1, 5]);
    });

    it('only on a route or in a dungeon', () => {
      const s = createIdleRun({ species: 4 }, 2);
      expect(applyIdleAction({ ...s, area: areas().findIndex((a) => a.id === 'pewter-gym') }, { type: 'WILD_GRIND' }).ok).toBe(false);
      // (From a town it goes out to the route before it: see the auto-grind test.)
      expect(applyIdleAction({ ...s, area: areas().findIndex((a) => a.id === 'pewter-city'), phase: 'town', inStore: true }, { type: 'WILD_GRIND' }).ok).toBe(false);
      expect(applyIdleAction(s, { type: 'CONTINUE_ROUTE' }).ok).toBe(false);
      // Route 1 has no trainers.
      expect(applyIdleAction(s, { type: 'TRAINER_GRIND' }).ok).toBe(false);
    });
  });

  it("plays a segment again the same up to the turn a ball was asked for, then throws it (the ball button)", () => {
    // Walk Route 1 with auto-catch off until a segment holds a wild battle of 3 turns or more.
    const settings = { ...MANUAL, autoCatch: 'off' as const };
    let s: IdleState = { ...createIdleRun({ species: 4 }, 5), bag: { 'great-ball': 3 } };
    let found: { prev: IdleState; battle: BattleSeg } | null = null;
    for (let i = 0; i < 100 && !found; i++) {
      const next = simulateSegment(s, settings, new Set())!;
      const b = next.segment.events.find((e) => e.t === 'battle');
      if (b?.t === 'battle' && b.kind === 'wild' && b.ticks >= 3) found = { prev: s, battle: b };
      s = next.state;
    }
    expect(found).not.toBeNull();
    const again = simulateSegment(found!.prev, settings, new Set(), { throwAt: [2] })!;
    const b = again.segment.events.find((e) => e.t === 'battle') as BattleSeg;
    const tick2 = (ev: BattleSeg['events']) => ev.findIndex((e) => e.t === 'tick' && e.n === 2);
    // The same up to turn 2…
    expect(b.events.slice(0, tick2(b.events))).toEqual(found!.battle.events.slice(0, tick2(found!.battle.events)));
    // …then a Great Ball.
    const turn2 = b.events.slice(tick2(b.events), b.events.findIndex((e) => e.t === 'tick' && e.n === 3) >>> 0);
    expect(turn2.some((e) => e.t === 'ball' && e.item === 'great-ball')).toBe(true);
  });

  it('a white-out on a route with no grind on goes back to its start and starts a wild grind there', () => {
    // A level-2 Magikarp knowing only Splash, on Route 2, with no balls (none caught to fight for it): the first battle whites it out.
    const area = areas().findIndex((a) => a.id === 'route-2');
    const base = createIdleRun({ species: 129 }, 3);
    let s: IdleState = { ...base, area, step: 40, bag: {}, party: [{ ...base.party[0]!, level: 2, moves: ['splash'], slots: [] }] };
    for (let i = 0; i < 100 && !s.totals.whiteOuts; i++) s = simulateSegment(s, MANUAL, new Set())!.state;
    expect(s.totals.whiteOuts).toBe(1);
    expect(s.loop).toMatchObject({ kind: 'pace', resume: { area, leg: 0, step: 0 } });
    expect([s.area, s.leg]).toEqual([area, 0]);
    expect(s.step).toBeLessThan(30);
    // Continue route goes on from the route's start.
    const on = applyIdleAction(s, { type: 'CONTINUE_ROUTE' });
    expect(on.ok && [on.state.area, on.state.leg, on.state.loop]).toEqual([area, 0, undefined]);
  });

  it("teaches a caught Pokémon every move its line learns by its level: a Kakuna knows Weedle's", () => {
    expect(familyMovesUpTo(14, 7)).toEqual(['poison-sting', 'string-shot', 'harden']);
    // Charizard at 40: Charmander's, Charmeleon's and its own, by level.
    expect(familyMovesUpTo(6, 40)).toEqual(expect.arrayContaining(['scratch', 'growl', 'ember', 'metal-claw', 'smokescreen', 'scary-face', 'flamethrower', 'slash', 'wing-attack']));
    // Catching one in Viridian Forest (wild grinding there): auto-catch every wild Pokémon with Master Balls until a Kakuna joins.
    const area = areas().findIndex((a) => a.id === 'route-2');
    const leg = (areas()[area] as WalkArea).legs[0]!;
    const forest = leg.maps.indexOf('ViridianForest');
    const step = leg.track.findIndex(([m, , , , t]) => m === forest && t[0] === 'l');
    const base = createIdleRun({ species: 4 }, 7);
    let s: IdleState = { ...base, area, step, beaten: (areas()[area] as WalkArea).trainers.map((t) => t.key), bag: { 'poke-ball': 99 }, debugCatch: true, party: [{ ...base.party[0]!, level: 12 }] };
    s = (applyIdleAction(s, { type: 'WILD_GRIND' }) as { state: IdleState }).state;
    const settings = { ...MANUAL, autoCatch: 'all' as const, replaceLowest: true };
    for (let i = 0; i < 400 && !s.party.some((m) => m.species === 14); i++) s = simulateSegment(s, settings, new Set())!.state;
    const kakuna = s.party.find((m) => m.species === 14);
    expect(kakuna).toBeDefined();
    expect(kakuna!.moves).toEqual(expect.arrayContaining(['poison-sting', 'string-shot', 'harden']));
  });

  it("catches a species marked Always catch with none in the party, caught before and auto-catch off (the user's)", () => {
    // Viridian Forest's wild grind, every species there caught already.
    const area = areas().findIndex((a) => a.id === 'route-2');
    const leg = (areas()[area] as WalkArea).legs[0]!;
    const forest = leg.maps.indexOf('ViridianForest');
    const step = leg.track.findIndex(([m, , , , t]) => m === forest && t[0] === 'l');
    const base = createIdleRun({ species: 4 }, 7);
    const start = (applyIdleAction({ ...base, area, step, beaten: (areas()[area] as WalkArea).trainers.map((t) => t.key), bag: { 'poke-ball': 99 }, debugCatch: true, party: [{ ...base.party[0]!, level: 15 }] }, { type: 'WILD_GRIND' }) as { state: IdleState }).state;
    const forestMons = [10, 11, 13, 14, 25];
    const caughtIn = (alwaysCatch: number[]) => {
      let s = start;
      const caught: number[] = [];
      for (let i = 0; i < 60; i++) {
        const next = simulateSegment(s, { ...MANUAL, autoCatch: 'off', alwaysCatch }, new Set(forestMons))!;
        for (const e of next.segment.events) if (e.t === 'caught') caught.push(e.species);
        s = next.state;
      }
      return { caught, party: s.party.map((m) => m.species) };
    };
    expect(caughtIn([]).caught).toEqual([]);
    const marked = caughtIn(forestMons);
    expect(marked.caught.length).toBeGreaterThan(0);
    // Each once: not again while one is in the party.
    expect(new Set(marked.caught).size).toBe(marked.caught.length);
    expect(marked.party).toEqual(expect.arrayContaining(marked.caught));
  });

  it("always tries for a shiny with Catch shinies on, over auto-catch off and a full party's Stop catching (the user's)", () => {
    const base = createIdleRun({ species: 4 }, 7);
    const full = Array.from({ length: 6 }, (_, i) => ({ ...base.party[0]!, uid: `p${i}` }));
    const pidgey = { ...base.party[0]!, species: 16 };
    const shiny = { ...pidgey, shiny: true };
    const strict = { ...MANUAL, autoCatch: 'off' as const, stopWhenFull: true };
    // Caught before, auto-catch off, a full party that stops catching: only a shiny is tried.
    expect(shouldCatch({ party: full }, strict, new Set([16]), pidgey)).toBe(false);
    expect(shouldCatch({ party: full }, strict, new Set([16]), shiny)).toBe(true);
    expect(shouldCatch({ party: base.party }, { ...MANUAL, autoCatch: 'new' }, new Set([16]), shiny)).toBe(true);
    // Off: the other rules as before.
    expect(shouldCatch({ party: full }, { ...strict, catchShinies: false }, new Set([16]), shiny)).toBe(false);
    expect(shouldCatch({ party: base.party }, { ...MANUAL, catchShinies: false }, new Set(), shiny)).toBe(true);
    expect(DEFAULT_IDLE_SETTINGS.catchShinies).toBe(true);
  });

  it('waits for the player watching to choose where a Pokémon caught with the party full goes, or the settings away', () => {
    // A full party grinding Viridian Forest's wild Pokémon, catching every one.
    const area = areas().findIndex((a) => a.id === 'route-2');
    const leg = (areas()[area] as WalkArea).legs[0]!;
    const forest = leg.maps.indexOf('ViridianForest');
    const step = leg.track.findIndex(([m, , , , t]) => m === forest && t[0] === 'l');
    const base = createIdleRun({ species: 4 }, 7);
    const party = Array.from({ length: 6 }, (_, i) => ({ ...base.party[0]!, uid: `m${i}`, level: 12 + i }));
    let s: IdleState = { ...base, area, step, beaten: (areas()[area] as WalkArea).trainers.map((t) => t.key), bag: { 'poke-ball': 99 }, debugCatch: true, party };
    s = (applyIdleAction(s, { type: 'WILD_GRIND' }) as { state: IdleState }).state;
    const settings = { ...MANUAL, autoCatch: 'all' as const };
    // Watched (`ask`): the catch waits, the party as it was, the run not playing.
    let full: SegmentEvent | undefined;
    for (let i = 0; i < 200 && !s.choosing; i++) {
      const next = simulateSegment(s, settings, new Set(), { ask: true })!;
      full = next.segment.events.find((e) => e.t === 'full');
      s = next.state;
    }
    expect(s.choosing).toBeDefined();
    expect(full).toEqual(expect.objectContaining({ t: 'full', species: s.choosing!.species }));
    expect(s.party.map((m) => m.uid)).toEqual(party.map((m) => m.uid));
    expect(playing(s)).toBe(false);
    expect(simulateSegment(s, settings, new Set(), { ask: true })).toBeNull();
    // Only the choice, the party's changes or giving up meanwhile.
    expect(applyIdleAction(s, { type: 'CONTINUE_ROUTE' }).ok).toBe(false);
    expect(applyIdleAction(s, { type: 'CAUGHT_CHOICE', replace: 'nobody' }).ok).toBe(false);
    expect(applyIdleAction(s, { type: 'SET_ORDER', uids: party.map((m) => m.uid).reverse() }).ok).toBe(true);
    // In place of the one picked, or released.
    const replaced = (applyIdleAction(s, { type: 'CAUGHT_CHOICE', replace: 'm3' }) as { state: IdleState }).state;
    expect(replaced.choosing).toBeUndefined();
    expect(replaced.party[3]!.uid).toBe(s.choosing!.uid);
    expect(replaced.party.some((m) => m.uid === 'm3')).toBe(false);
    expect(playing(replaced)).toBe(true);
    const released = (applyIdleAction(s, { type: 'CAUGHT_CHOICE' }) as { state: IdleState }).state;
    expect(released.party.map((m) => m.uid)).toEqual(party.map((m) => m.uid));
    expect(released.choosing).toBeUndefined();
    // Away, the settings' after a town's wait: the lowest level replaced, or released.
    const lowest = simulateSegment(s, { ...settings, replaceLowest: true }, new Set())!;
    expect(lowest.segment.durationMs).toBe(TOWN_WAIT_MS);
    expect(lowest.state.party[0]!.uid).toBe(s.choosing!.uid);
    expect(lowest.segment.events).toEqual([expect.objectContaining({ t: 'caught', kept: true, replaced: party[0]!.species })]);
    expect(simulateSegment(s, settings, new Set())!.state.party.map((m) => m.uid)).toEqual(party.map((m) => m.uid));
    expect(catchUp(s, settings, new Set(), TOWN_WAIT_MS - 1).summary.segments).toBe(0);
    // Played away from the start (catchUp), a catch never waits.
    let away: IdleState = { ...s, choosing: undefined };
    for (let i = 0; i < 50; i++) away = simulateSegment(away, settings, new Set())!.state;
    expect(away.choosing).toBeUndefined();
  });

  it("catches with every ball thrown under debug's guaranteed catching (IdleState.debugCatch)", () => {
    const area = areas().findIndex((a) => a.id === 'route-2');
    const leg = (areas()[area] as WalkArea).legs[0]!;
    const forest = leg.maps.indexOf('ViridianForest');
    const step = leg.track.findIndex(([m, , , , t]) => m === forest && t[0] === 'l');
    const base = createIdleRun({ species: 4 }, 7);
    let s: IdleState = { ...base, area, step, beaten: (areas()[area] as WalkArea).trainers.map((t) => t.key), bag: { 'poke-ball': 99 }, party: [{ ...base.party[0]!, level: 12 }], debugCatch: true };
    s = (applyIdleAction(s, { type: 'WILD_GRIND' }) as { state: IdleState }).state;
    const balls: { caught?: boolean }[] = [];
    for (let i = 0; i < 40 && balls.length < 5; i++) {
      const next = simulateSegment(s, { ...MANUAL, autoCatch: 'all' }, new Set())!;
      for (const e of next.segment.events) if (e.t === 'battle') balls.push(...e.events.filter((x) => x.t === 'ball'));
      s = next.state;
    }
    expect(balls.length).toBeGreaterThan(0);
    expect(balls.every((b) => b.caught)).toBe(true);
  });

  it('offers as starters only Pokémon that evolve from none', () => {
    // Charmeleon, Pidgeotto and Vaporeon caught: not startable; Pidgey, Tauros (no evolutions) and Eevee are.
    expect(starterOptions([5, 16, 17, 128, 133, 134])).toEqual([1, 4, 7, 16, 128, 133]);
  });

  it('queues party changes while a wild battle can be played again, shows them at once and applies them at the next segment', () => {
    // A run with two Pokémon and a held replay (a wild battle just played).
    const base = createIdleRun({ species: 4 }, 2);
    const second = { ...base.party[0]!, uid: 'second', species: 16 };
    const s: IdleState = { ...base, party: [base.party[0]!, second], replay: { prev: base, settings: MANUAL, caught: [], from: 0, throws: [] } };
    const r = applyIdleAction(s, { type: 'SET_ORDER', uids: ['second', base.party[0]!.uid] });
    expect(r.ok).toBe(true);
    const q = (r as { state: IdleState }).state;
    // Queued: the replay kept, the party as it was, the view as it will be.
    expect(q.replay).toBeDefined();
    expect(q.pending).toHaveLength(1);
    expect(q.party[0]!.uid).toBe(base.party[0]!.uid);
    expect(idleView(q).party[0]!.uid).toBe('second');
    expect(idleView(q).pendingChanges).toBe(1);
    // A change that can't be made is refused at once.
    expect(applyIdleAction(q, { type: 'SET_SLOTS', uid: 'nobody', slots: [] }).ok).toBe(false);
    // The next segment starts with them applied.
    const next = simulateSegment(q, MANUAL, new Set())!.state;
    expect(next.pending).toBeUndefined();
    expect(next.party[0]!.uid).toBe('second');
  });

  it('goes back from a town to the end of the route before it, wild grinding there, and Route mode walks on to the town again', () => {
    const pewter = areas().findIndex((a) => a.id === 'pewter-city');
    const route2 = areas().findIndex((a) => a.id === 'route-2');
    expect(previousRoute(pewter)).toBe(route2);
    const base = createIdleRun({ species: 4 }, 2);
    const r = applyIdleAction({ ...base, area: pewter, phase: 'town', party: [{ ...base.party[0]!, level: 40 }] }, { type: 'BACK_ROUTE' });
    expect(r.ok).toBe(true);
    let s = (r as { state: IdleState }).state;
    const leg = (areas()[route2] as WalkArea).legs.length - 1;
    const end = (areas()[route2] as WalkArea).legs[leg]!.track.length - 1;
    expect(s).toMatchObject({ area: route2, phase: 'walking', loop: { kind: 'pace', resume: { area: route2, leg, step: end } } });
    for (let i = 0; i < 10; i++) s = simulateSegment(s, MANUAL, new Set())!.state;
    expect(s.loop?.kind).toBe('pace');
    s = (applyIdleAction(s, { type: 'CONTINUE_ROUTE' }) as { state: IdleState }).state;
    for (let i = 0; i < 20 && s.phase !== 'town'; i++) s = simulateSegment(s, MANUAL, new Set())!.state;
    expect([s.phase, s.area]).toEqual(['town', pewter]);
  });

  it('switches straight from one grind to the other (the mode toggle), and refuses the one already on', () => {
    const area = areas().findIndex((a) => a.id === 'route-2');
    const base = createIdleRun({ species: 4 }, 2);
    const s: IdleState = { ...base, area, step: 60, party: [{ ...base.party[0]!, level: 40 }] };
    const wild = (applyIdleAction(s, { type: 'WILD_GRIND' }) as { state: IdleState }).state;
    expect(applyIdleAction(wild, { type: 'WILD_GRIND' }).ok).toBe(false);
    const trainers = applyIdleAction(wild, { type: 'TRAINER_GRIND' });
    expect(trainers.ok && trainers.state.loop?.kind).toBe('trainers');
    // Its resume is where the first grind began.
    expect(trainers.ok && trainers.state.loop?.resume.step).toBe(60);
    const back = trainers.ok ? applyIdleAction(trainers.state, { type: 'WILD_GRIND' }) : trainers;
    expect(back.ok && back.state.loop?.kind).toBe('pace');
  });

  it('stops where it is in the Stop mode (no segment, offline either) and goes on in any other mode', () => {
    const area = areas().findIndex((a) => a.id === 'route-2');
    const base = createIdleRun({ species: 4 }, 2);
    const s: IdleState = { ...base, area, step: 60, party: [{ ...base.party[0]!, level: 40 }] };
    const r = applyIdleAction(s, { type: 'SET_MODE', mode: 'stop' });
    expect(r.ok).toBe(true);
    const stopped = (r as { state: IdleState }).state;
    expect(modeOf(stopped)).toBe('stop');
    expect(idleView(stopped).stopped).toBe(true);
    expect(simulateSegment(stopped, MANUAL, new Set())).toBeNull();
    const away = catchUp(stopped, MANUAL, new Set(), 60 * 60 * 1000);
    expect(away.summary.segments).toBe(0);
    expect(away.state).toBe(stopped);
    // Stopping again changes nothing; Route, Wild grind or Trainer grind go on from where it stopped.
    expect((applyIdleAction(stopped, { type: 'SET_MODE', mode: 'stop' }) as { state: IdleState }).state.log).toEqual(stopped.log);
    for (const mode of ['route', 'wild', 'trainers'] as const) {
      const on = applyIdleAction(stopped, { type: 'SET_MODE', mode });
      expect(on.ok && modeOf(on.state)).toBe(mode);
      expect(on.ok && (on.state.loop?.resume.step ?? on.state.step)).toBe(60);
      expect(on.ok && simulateSegment(on.state, MANUAL, new Set())).not.toBeNull();
    }
  });

  it("picks a stopped grind up where it was with the play button (SET_MODE loopMode), the user's", () => {
    const area = areas().findIndex((a) => a.id === 'route-2');
    const base = createIdleRun({ species: 4 }, 2);
    const s: IdleState = { ...base, area, step: 60, party: [{ ...base.party[0]!, level: 40 }] };
    for (const mode of ['wild', 'trainers'] as const) {
      const grinding = (applyIdleAction(s, { type: 'SET_MODE', mode }) as { state: IdleState }).state;
      const stopped = (applyIdleAction(grinding, { type: 'SET_MODE', mode: 'stop' }) as { state: IdleState }).state;
      // Stop keeps the grind's loop: play goes on with the same one, not to the run's furthest place.
      expect(loopMode(stopped)).toBe(mode);
      const played = applyIdleAction(stopped, { type: 'SET_MODE', mode: loopMode(stopped) });
      expect(played.ok && modeOf(played.state)).toBe(mode);
      expect(played.ok && played.state.loop).toEqual(grinding.loop);
    }
    // Walking on when it stopped: play walks on.
    expect(loopMode((applyIdleAction(s, { type: 'SET_MODE', mode: 'stop' }) as { state: IdleState }).state)).toBe('route');
  });

  it('switches modes with SET_MODE: a grind already on stays as it is, and Route ends one', () => {
    const area = areas().findIndex((a) => a.id === 'route-2');
    const base = createIdleRun({ species: 4 }, 2);
    const s: IdleState = { ...base, area, step: 60, party: [{ ...base.party[0]!, level: 40 }] };
    const wild = (applyIdleAction(s, { type: 'SET_MODE', mode: 'wild' }) as { state: IdleState }).state;
    expect(modeOf(wild)).toBe('wild');
    const again = applyIdleAction(wild, { type: 'SET_MODE', mode: 'wild' });
    expect(again.ok && again.state.loop).toEqual(wild.loop);
    const trainers = applyIdleAction(wild, { type: 'SET_MODE', mode: 'trainers' });
    expect(trainers.ok && trainers.state.loop?.resume.step).toBe(60);
    const route = trainers.ok ? applyIdleAction(trainers.state, { type: 'SET_MODE', mode: 'route' }) : trainers;
    expect(route.ok && modeOf(route.state)).toBe('route');
    // A grind that can't start is refused (in a gym; in a town's store).
    expect(applyIdleAction({ ...s, area: areas().findIndex((a) => a.id === 'pewter-gym') }, { type: 'SET_MODE', mode: 'wild' }).ok).toBe(false);
    expect(applyIdleAction({ ...s, area: areas().findIndex((a) => a.id === 'pewter-city'), phase: 'town', inStore: true }, { type: 'SET_MODE', mode: 'wild' }).ok).toBe(false);
  });

  it('changes the mode once the wild battle playing is over: queued, shown at once, saved by the next segment', () => {
    const base = createIdleRun({ species: 4 }, 2);
    const held: IdleState = { ...base, replay: { prev: base, settings: MANUAL, caught: [], from: 0, throws: [], throwable: true } };
    const r = applyIdleAction(held, { type: 'SET_MODE', mode: 'stop' });
    const q = (r as { state: IdleState }).state;
    expect(q.stopped).toBeUndefined();
    expect(q.pending).toHaveLength(1);
    expect(idleView(q).stopped).toBe(true);
    // The next segment applies it and plays nothing; the one after isn't played at all.
    const next = simulateSegment(q, MANUAL, new Set())!;
    expect(next.segment.events).toEqual([]);
    expect(next.state).toMatchObject({ stopped: true, version: q.version + 1 });
    expect(next.state.pending).toBeUndefined();
    expect(simulateSegment(next.state, MANUAL, new Set())).toBeNull();
  });

  it('leaves auto-grinding for a wild or trainer grind on the route before the town, held until Route walks back to the town', () => {
    const pewter = areas().findIndex((a) => a.id === 'pewter-city');
    const route2 = areas().findIndex((a) => a.id === 'route-2');
    const town = (areas()[pewter] as TownArea).grind!;
    const base = createIdleRun({ species: 4 }, 2);
    // Reaching Pewter City below Brock's level: auto-grind starts.
    let s: IdleState = (applyIdleAction({ ...base, area: pewter, phase: 'town' }, { type: 'GRIND' }) as { state: IdleState }).state;
    expect(s.phase).toBe('grinding');
    for (const mode of ['wild', 'trainers'] as const) {
      const r = applyIdleAction(s, { type: 'SET_MODE', mode });
      expect(r.ok).toBe(true);
      const g = (r as { state: IdleState }).state;
      expect(modeOf(g)).toBe(mode);
      expect(g).toMatchObject({ phase: 'walking', loop: { resume: { area: route2, leg: town.leg } } });
      expect(g.grind).toBeUndefined();
    }
    s = (applyIdleAction(s, { type: 'SET_MODE', mode: 'wild' }) as { state: IdleState }).state;
    // Held: still grinding after many segments, never back in the town.
    for (let i = 0; i < 15; i++) s = simulateSegment(s, DEFAULT_IDLE_SETTINGS, new Set())!.state;
    expect(modeOf(s)).toBe('wild');
    expect(s.phase).toBe('walking');
    // Route: on from the route's end into the town, where auto-grind takes over again.
    s = (applyIdleAction(s, { type: 'SET_MODE', mode: 'route' }) as { state: IdleState }).state;
    for (let i = 0; i < 10 && s.phase === 'walking'; i++) s = simulateSegment(s, DEFAULT_IDLE_SETTINGS, new Set())!.state;
    expect(s.area).toBe(pewter);
    expect(['grinding', 'town']).toContain(s.phase);
  });

  it('travels by the Town Map to a town reached already, its choices waiting there; never further on, nor where it waits', () => {
    const index = (id: string) => areas().findIndex((a) => a.id === id);
    const base = createIdleRun({ species: 4 }, 2);
    // On Route 3 with Pewter's badge (an older run: no `reached`, worked out from where it is and its badges).
    const s: IdleState = { ...base, area: index('route-3'), step: 10, badges: ['Boulder'], party: [{ ...base.party[0]!, level: 40 }] };
    expect(reachedArea(s)).toBe(index('route-3'));
    const r = applyIdleAction(s, { type: 'TRAVEL', area: index('viridian-city') });
    expect(r.ok).toBe(true);
    const t = (r as { state: IdleState }).state;
    expect(t).toMatchObject({ area: index('viridian-city'), phase: 'town', reached: index('route-3') });
    // The furthest point is kept: Pewter City is still a choice, Cerulean City isn't yet.
    expect(travelError(t, index('pewter-city'))).toBeNull();
    expect(travelError(t, index('cerulean-city'))).toBe('Not reached yet');
    expect(applyIdleAction(t, { type: 'TRAVEL', area: index('viridian-city') }).ok).toBe(false);
    expect(applyIdleAction(t, { type: 'TRAVEL', area: index('route-2') }).ok).toBe(false);
    // From the town, Continue walks Route 2 again.
    const on = applyIdleAction(t, { type: 'CONTINUE' });
    expect(on.ok && on.state.area).toBe(index('route-2'));
  });

  it('grinds on a route picked on the Town Map: from its end, its trainers passed, Continue route going back where it was', () => {
    const index = (id: string) => areas().findIndex((a) => a.id === id);
    const base = createIdleRun({ species: 4 }, 2);
    const town: IdleState = { ...base, area: index('cerulean-city'), phase: 'town', reached: index('cerulean-city'), party: [{ ...base.party[0]!, level: 40 }] };
    for (const kind of ['wild', 'trainers'] as const) {
      expect('error' in mapGrindPlan(town, index('route-2'), kind)).toBe(false);
      const r = applyIdleAction(town, { type: 'GRIND_AT', area: index('route-2'), kind });
      expect(r.ok).toBe(true);
      const g = (r as { state: IdleState }).state;
      expect(modeOf(g)).toBe(kind);
      expect(g).toMatchObject({ area: index('route-2'), phase: 'walking', reached: index('cerulean-city') });
    }
    // Not a route, or not reached yet.
    expect(applyIdleAction(town, { type: 'GRIND_AT', area: index('pewter-city'), kind: 'wild' }).ok).toBe(false);
    expect(applyIdleAction(town, { type: 'GRIND_AT', area: index('route-24'), kind: 'wild' }).ok).toBe(false);
    // A wild grind on Route 2, then Continue run: straight back to Cerulean City, the run's furthest place (the user's).
    let s = (applyIdleAction(town, { type: 'GRIND_AT', area: index('route-2'), kind: 'wild' }) as { state: IdleState }).state;
    for (let i = 0; i < 5; i++) s = simulateSegment(s, MANUAL, new Set())!.state;
    expect(modeOf(s)).toBe('wild');
    s = (applyIdleAction(s, { type: 'CONTINUE_RUN' }) as { state: IdleState }).state;
    expect([s.phase, s.area]).toEqual(['town', index('cerulean-city')]);
  });

  it('goes straight to its furthest place with Continue run, however the Town Map moved it, and on from there when it is there', () => {
    const index = (id: string) => areas().findIndex((a) => a.id === id);
    const base = createIdleRun({ species: 4 }, 2);
    const route3: IdleState = { ...base, area: index('route-3'), step: 10, beaten: ['x'], badges: ['Boulder'], party: [{ ...base.party[0]!, level: 40 }] };
    const act = (s: IdleState, a: Parameters<typeof applyIdleAction>[1]) => {
      const r = applyIdleAction(s, a);
      if (!r.ok) throw new Error(r.error);
      return r.state;
    };
    // An older run (no progress kept): where it is.
    expect(progressOf(route3)).toMatchObject({ area: index('route-3'), step: 10, beaten: ['x'] });
    // A town, then a grind elsewhere, then Continue run: Route 3's place, as it was.
    let s = act(act(route3, { type: 'TRAVEL', area: index('viridian-city') }), { type: 'GRIND_AT', area: index('route-2'), kind: 'wild' });
    expect(atProgress(s)).toBe(false);
    s = act(s, { type: 'CONTINUE_RUN' });
    expect(s).toMatchObject({ area: index('route-3'), step: 10, beaten: ['x'], phase: 'walking' });
    expect(s.loop).toBeUndefined();
    expect(atProgress(s)).toBe(true);
    // Walking on marks it further; a town behind and Continue run come back to the new place.
    for (let i = 0; i < 3; i++) s = simulateSegment(s, MANUAL, new Set())!.state;
    const furthest = progressOf(s);
    expect(furthest.area > index('route-3') || furthest.step > 10).toBe(true);
    const again = act(act(s, { type: 'TRAVEL', area: index('pewter-city') }), { type: 'CONTINUE_RUN' });
    expect([again.area, again.leg, again.step]).toEqual([furthest.area, furthest.leg, furthest.step]);
    // In a town that is the furthest place, its gym beaten: on to the next area (as Continue).
    const pewter: IdleState = { ...base, area: index('pewter-city'), phase: 'town', badges: ['Boulder'], progress: undefined };
    expect(atProgress(pewter)).toBe(true);
    expect(act(pewter, { type: 'CONTINUE_RUN' }).area).toBe(index('route-3'));
    // Its gym's badge puts the town past the gym (back there after the badge).
    expect(progressOf({ ...pewter, reached: index('pewter-gym') }).area).toBe(index('pewter-city'));
  });

  describe('the places off the main road (the user\'s, 2026-10-27)', () => {
    const index = (id: string) => areas().findIndex((a) => a.id === id);
    const act = (s: IdleState, a: Parameters<typeof applyIdleAction>[1]) => {
      const r = applyIdleAction(s, a);
      if (!r.ok) throw new Error(r.error);
      return r.state;
    };
    const base = createIdleRun({ species: 4 }, 2);
    const fuchsia: IdleState = { ...base, area: index('fuchsia-city'), phase: 'town', reached: index('fuchsia-city'), badges: ['Boulder', 'Cascade', 'Thunder', 'Rainbow'], party: [{ ...base.party[0]!, level: 60 }] };

    it('open once the run reaches the area that opens them, never counting as reached or as progress', () => {
      expect('error' in mapGrindPlan(fuchsia, index('safari-zone'), 'wild')).toBe(false);
      expect(mapGrindPlan(fuchsia, index('cerulean-cave'), 'wild')).toEqual({ error: 'Not reached yet' });
      const place = townMapPlaces().find((p) => p.section === 'kanto_safari_zone')!;
      expect(townMapArea(place, index('celadon-city'), fuchsia.badges)).toBeNull();
      expect(townMapArea(place, index('fuchsia-city'), fuchsia.badges)).toBe(index('safari-zone'));
      let s = act(fuchsia, { type: 'GRIND_AT', area: index('safari-zone'), kind: 'wild' });
      for (let i = 0; i < 4; i++) s = simulateSegment(s, MANUAL, new Set())!.state;
      expect(s.area).toBe(index('safari-zone'));
      expect(reachedArea(s)).toBe(index('fuchsia-city'));
      expect(progressOf(s).area).toBe(index('fuchsia-city'));
      expect(atProgress(s)).toBe(false);
      // Continue run: back to Fuchsia City.
      expect(act(s, { type: 'CONTINUE_RUN' })).toMatchObject({ area: index('fuchsia-city'), phase: 'town' });
    });

    it("names each wild table by everything after its place's name, so no two of a place share one", () => {
      expect(['PokemonTower_3F', 'SafariZone_East', 'MeteorFalls_B1F_2R', 'MeteorFalls_StevensCave', 'ShoalCave_LowTideInnerRoom', 'SeafloorCavern_Room4', 'IcePathB1f', 'VictoryRoad2f', 'ViridianForest'].map(mapLabel)).toEqual(['3F', 'East', 'B1F R2', "Steven's Cave", 'Low Tide Inner Room', 'R4', 'B1F', '2F', 'Viridian Forest']);
      expect(mapLabel('RuinsOfAlphUndergroundHall')).toBe('Ruins of Alph Underground Hall');
      // On the Town Map, a place's maps without the words they share (Mt. Silver's and the Ruins of Alph's menus).
      const silver = ['Mount Silver', '1F', 'Mount Silver Cave Lower Mountainside', 'Mount Silver Cave Expert Belt Chamber', 'Mount Silver Cave Moltres Chamber'];
      expect(silver.map((l) => shortLabel(l, silver))).toEqual(['Mount Silver', '1F', 'Lower Mountainside', 'Expert Belt Chamber', 'Moltres Chamber']);
      const ruins = ['Ruins of Alph', 'Ruins of Alph Underground Hall', 'B1F'];
      expect(ruins.map((l) => shortLabel(l, ruins))).toEqual(['Ruins of Alph', 'Underground Hall', 'B1F']);
      // Kept whole when two would come out the same (Meteor Falls' rooms).
      const falls = ['1F R1', '1F R2', 'B1F R1', 'B1F R2', "Steven's Cave"];
      expect(falls.map((l) => shortLabel(l, falls))).toEqual(falls);
    });

    it('never shows two wild tables of one kind under the same short name on a Town Map place, in any region', () => {
      for (const gen of [1, 2, 3] as const) {
        inGeneration(gen, () => {
          // A place's menu: every area's spots on its section's maps, once each (TownMap).
          const bySection = new Map<string, WildSpot[]>();
          for (const [i] of areas().entries()) for (const s of wildSpots(i)) {
            const list = bySection.get(mapView(s.map).section) ?? [];
            if (!list.some((t) => t.id === s.id)) bySection.set(mapView(s.map).section, [...list, s]);
          }
          for (const [section, spots] of bySection) for (const kind of ['f', 'w', 'l']) {
            const mine = spots.filter((s) => (s.fish ? 'f' : s.water ? 'w' : 'l') === kind);
            const shown = mine.map((s) => shortLabel(s.label, spots.map((t) => t.label)));
            expect(new Set(shown).size, `gen ${gen}: ${section} ${kind}: ${shown.join(', ')}`).toBe(new Set(mine.map((s) => s.map)).size);
          }
        });
      }
    });

    it('never offers two wild tables of one kind with the same name on a Town Map place, in any region', () => {
      for (const gen of [1, 2, 3] as const) {
        inGeneration(gen, () => {
          const seen = new Map<string, string>();
          for (const [i] of areas().entries()) for (const s of wildSpots(i)) {
            const key = `${mapView(s.map).section} ${s.fish ? 'f' : s.water ? 'w' : 'l'} ${s.label}`;
            expect(seen.get(key) ?? s.map, `gen ${gen}: ${key}`).toBe(s.map);
            seen.set(key, s.map);
          }
        });
      }
    });

    it('grind on one wild table picked on the Town Map (a zone, a floor), its tiles only', () => {
      const spots = wildSpots(index('safari-zone')).filter((s) => !s.fish);
      expect(spots.map((s) => s.label)).toEqual(['Center', 'East', 'North', 'West']);
      const west = spots.find((s) => s.label === 'West')!;
      const s = act(fuchsia, { type: 'GRIND_AT', area: index('safari-zone'), kind: 'wild', spot: west.id });
      const loop = s.loop as Extract<IdleState['loop'], { kind: 'pace' }>;
      expect(loop.kind).toBe('pace');
      const leg = (areas()[s.area] as WalkArea).legs[loop.leg]!;
      for (let i = loop.from; i <= loop.to; i++) expect(leg.maps[leg.track[i]![0]]).toBe('SafariZone_West');
      // The same spot again is the mode already on; another is a switch.
      expect(applyIdleAction(s, { type: 'GRIND_AT', area: index('safari-zone'), kind: 'wild', spot: west.id }).ok).toBe(false);
      expect(act(s, { type: 'GRIND_AT', area: index('safari-zone'), kind: 'wild', spot: spots[0]!.id }).loop).toMatchObject({ kind: 'pace' });
      expect(applyIdleAction(fuchsia, { type: 'GRIND_AT', area: index('safari-zone'), kind: 'wild', spot: 'Route1:l' }).ok).toBe(false);
    });

    it('send the run back to its furthest place when it walks off their end', () => {
      let s = act(fuchsia, { type: 'GRIND_AT', area: index('route-11'), kind: 'trainers' });
      s = act(s, { type: 'SET_MODE', mode: 'route' });
      for (let i = 0; i < 40 && s.area === index('route-11'); i++) s = simulateSegment(s, MANUAL, new Set())!.state;
      expect(s).toMatchObject({ area: index('fuchsia-city'), phase: 'town' });
    });

    it('offer every Kanto wild Pokémon that walks or swims (not fished) on some grind spot', () => {
      const got = new Set<number>();
      areas().forEach((_, i) => {
        for (const spot of wildSpots(i)) {
          if (spot.fish) continue;
          const [map, kind] = spot.id.split(':');
          ENCOUNTERS[mapView(map!).encounters]![kind === 'w' ? 'water' : 'land']!.mons.forEach(([, , id]) => got.add(id));
        }
      });
      const kanto = Object.entries(ENCOUNTERS).filter(([key]) => !/^(ONE|TWO|THREE|FOUR|FIVE|SIX|SEVEN)_ISLAND|^MT_EMBER/.test(key));
      const missing = kanto.flatMap(([key, t]) => [...(t.land?.mons ?? []), ...(t.water?.mons ?? [])].filter(([, , id]) => !got.has(id)).map(([, , id]) => `${key}: ${id}`));
      expect(missing).toEqual([]);
    });

    it("offer every Kanto Pokémon but Mew, with LeafGreen's and the extra slots, the legendaries and fishing (the user's)", () => {
      const got = new Set<number>(starters());
      areas().forEach((_, i) => {
        const legend = legendOf(i);
        if (legend) got.add(legend.species);
        for (const spot of wildSpots(i)) {
          const [map, kind] = spot.id.split(':');
          const table = ENCOUNTERS[mapView(map!).encounters]![kind === 'f' ? 'fishing' : kind === 'w' ? 'water' : 'land']!;
          [...table.mons, ...(table.extra ?? [])].forEach(([, , id]) => got.add(id));
          (table.leafGreen ?? []).forEach(([, , , id]) => got.add(id));
        }
      });
      // A species is had when it or what it evolves from is (stones are sold, the Moon Stone too, and trades evolve by level).
      const from = new Map(SPECIES.flatMap((s) => s.evolutions.map((e) => [e.into, s.id] as const)));
      const had = (id: number): boolean => got.has(id) || (from.has(id) && had(from.get(id)!));
      // Mew (a shop's, later: the user's).
      expect(SPECIES.filter((s) => !had(s.id)).map((s) => s.name)).toEqual(['Mew']);
      // Every extra slot is on a table some spot grinds.
      for (const [key, t] of Object.entries(ENCOUNTERS))
        for (const kind of ['land', 'water'] as const) if (t[kind]?.extra) expect(areas().some((_, i) => wildSpots(i).some((s) => !s.fish && mapView(s.id.split(':')[0]!).encounters === key && s.water === (kind === 'water'))), `${key} ${kind}`).toBe(true);
    });

    it("fish at a fishing spot picked on the Town Map, cast after cast, a battle with the map's fished Pokémon (the user's)", () => {
      const pallet = wildSpots(index('route-1')).find((s) => s.fish)!;
      expect(pallet).toMatchObject({ id: 'PalletTown:f', map: 'PalletTown' });
      let s = act(fuchsia, { type: 'GRIND_AT', area: index('route-1'), kind: 'wild', spot: pallet.id });
      expect(s.loop).toMatchObject({ kind: 'fish', spot: 0 });
      expect(modeOf(s)).toBe('wild');
      expect(applyIdleAction(s, { type: 'GRIND_AT', area: index('route-1'), kind: 'wild', spot: pallet.id }).ok).toBe(false);
      const table = ENCOUNTERS.PALLET_TOWN!.fishing!;
      const fished = new Set([...table.mons.map((m) => m[2]), ...(table.leafGreen ?? []).map((m) => m[3])]);
      let casts = 0;
      let nibbles = 0;
      for (let i = 0; i < 30; i++) {
        const next = simulateSegment(s, { ...MANUAL, autoCatch: 'off' }, new Set())!;
        const evs = next.segment.events;
        // Every segment: casts until one bites, then its battle (the user's: until another mode or Stop).
        const fishes = evs.filter((e): e is Extract<SegmentEvent, { t: 'fish' }> => e.t === 'fish');
        casts += fishes.length;
        nibbles += fishes.filter((f) => !f.bite).length;
        expect(fishes.at(-1)!.bite).toBe(true);
        const fight = evs.find((e): e is BattleSeg => e.t === 'battle')!;
        expect(fished.has(fight.foes[0]!.species)).toBe(true);
        expect(fight.terrain).toBe('water');
        s = next.state;
      }
      expect(nibbles).toBeGreaterThan(0);
      expect(casts).toBeGreaterThan(30);
      expect(s.loop).toMatchObject({ kind: 'fish' });
      // Stop, or another mode, ends it.
      expect(act(s, { type: 'SET_MODE', mode: 'route' }).loop).toBeUndefined();
    });

    it("fish only with a rod: the Old Rod from Vermilion City, the Good Rod from Fuchsia City, the Super Rod from Cinnabar Island (the user's)", () => {
      const at = (id: string): IdleState => ({ ...base, area: index(id), phase: 'town', reached: index(id) });
      expect(rodsOf(at('cerulean-city'))).toEqual([]);
      expect(mapGrindPlan(at('cerulean-city'), index('route-1'), 'wild', 'PalletTown:f')).toEqual({ error: 'No rod yet (the Old Rod: Vermilion City)' });
      expect(rodsOf(at('vermilion-city'))).toEqual([0]);
      expect(rodsOf(fuchsia)).toEqual([0, 1]);
      expect(rodsOf(at('cinnabar-island'))).toEqual([0, 1, 2]);
      // Each cast one of the rods the run has.
      let s = act(fuchsia, { type: 'GRIND_AT', area: index('route-1'), kind: 'wild', spot: 'PalletTown:f' });
      const rods = new Set<number>();
      for (let i = 0; i < 20; i++) {
        const next = simulateSegment(s, { ...MANUAL, autoCatch: 'off' }, new Set())!;
        for (const e of next.segment.events) if (e.t === 'fish') rods.add(e.rod);
        s = next.state;
      }
      expect([...rods].sort()).toEqual([0, 1]);
      // Reaching its town, the rod: walking off the Seafoam Islands' end into Cinnabar Island.
      const seafoam = areas()[index('seafoam-islands')] as WalkArea;
      const last = seafoam.legs.length - 1;
      const walked = simulateSegment({ ...base, area: index('seafoam-islands'), leg: last, step: seafoam.legs[last]!.track.length - 1, reached: index('seafoam-islands'), beaten: seafoam.trainers.map((t) => t.key), party: [{ ...base.party[0]!, level: 100 }] }, MANUAL, new Set())!.state;
      expect(walked.area).toBe(index('cinnabar-island'));
      expect(walked.log).toContain('Got the Super Rod!');
    });
  });

  it("meets LeafGreen's Pokémon and the extra slots' while grinding (Route 7: Vulpix, Bellsprout, Eevee, Porygon)", () => {
    const index = (id: string) => areas().findIndex((a) => a.id === id);
    const base = createIdleRun({ species: 4 }, 4);
    const celadon: IdleState = { ...base, area: index('celadon-city'), phase: 'town', reached: index('celadon-city'), party: [{ ...base.party[0]!, level: 100 }] };
    const r = applyIdleAction(celadon, { type: 'GRIND_AT', area: index('route-8'), kind: 'wild', spot: 'Route7:l' });
    let s = r.ok ? r.state : celadon;
    const seen = new Set<number>();
    for (let i = 0; i < 200; i++) {
      const next = simulateSegment(s, { ...MANUAL, autoCatch: 'off' }, new Set())!;
      for (const e of next.segment.events) if (e.t === 'battle') e.foes.forEach((f) => seen.add(f.species));
      s = next.state;
    }
    expect([...seen].filter((id) => [37, 69, 133, 137].includes(id)).sort((a, b) => a - b)).toEqual([37, 69, 133, 137]);
  });

  describe("the legendary Pokémon (the user's, 2026-10-27)", () => {
    const index = (id: string) => areas().findIndex((a) => a.id === id);
    const act = (s: IdleState, a: Parameters<typeof applyIdleAction>[1]) => {
      const r = applyIdleAction(s, a);
      if (!r.ok) throw new Error(r.error);
      return r.state;
    };
    const base = createIdleRun({ species: 4 }, 3);
    const plateau: IdleState = { ...base, area: index('indigo-plateau'), phase: 'town', reached: index('indigo-plateau'), badges: ['Boulder', 'Cascade', 'Thunder', 'Rainbow', 'Soul', 'Marsh', 'Volcano', 'Earth'], party: [{ ...base.party[0]!, level: 100 }] };
    const untilTown = (s: IdleState) => {
      const events: SegmentEvent[] = [];
      for (let i = 0; i < 10 && s.phase !== 'town'; i++) {
        const next = simulateSegment(s, DEFAULT_IDLE_SETTINGS, new Set())!;
        events.push(...next.segment.events);
        s = next.state;
      }
      return { s, events };
    };

    it('open from the Earth Badge on, on their places of the Town Map', () => {
      const fuchsia: IdleState = { ...base, area: index('fuchsia-city'), phase: 'town', reached: index('fuchsia-city') };
      expect(legendError(fuchsia, index('articuno'))).toBe('Win the Earth Badge first');
      expect(legendError(plateau, index('articuno'))).toBeNull();
      expect(legendError(plateau, index('seafoam-islands'))).toBe('No legendary Pokémon there');
      expect(townMapPlaces().find((p) => p.areas.includes('mewtwo'))?.section).toBe('cerulean_cave');
      expect(mapGrindPlan(plateau, index('zapdos'), 'wild')).toEqual({ error: 'No grinding there' });
    });

    it('are walked up to and battled at their level; beaten or caught, gone for the run, and back to the Indigo Plateau', () => {
      const s = act(plateau, { type: 'LEGEND', area: index('articuno') });
      expect(s).toMatchObject({ area: index('articuno'), phase: 'walking', step: 0 });
      const { s: after, events } = untilTown(s);
      const fight = events.find((e): e is BattleSeg => e.t === 'battle')!;
      expect(fight.foes).toEqual([{ species: 144, level: 50 }]);
      expect(events.filter((e) => e.t === 'battle')).toHaveLength(1);
      expect(['won', 'caught']).toContain(fight.result);
      expect(after).toMatchObject({ area: index('indigo-plateau'), phase: 'town', legends: [144] });
      expect(legendError(after, index('articuno'))).toBe('Articuno is gone');
      // Not progress, never reached.
      expect(reachedArea(after)).toBe(index('indigo-plateau'));
    });

    it('lost (a white-out) or stopped on the way: back to the Indigo Plateau, still there to find', () => {
      const weak: IdleState = { ...plateau, party: [{ ...base.party[0]!, level: 5 }], bag: {} };
      const { s: lost } = untilTown(act(weak, { type: 'LEGEND', area: index('mewtwo') }));
      expect(lost).toMatchObject({ area: index('indigo-plateau'), phase: 'town' });
      expect(lost.legends ?? []).toEqual([]);
      expect(lost.totals.whiteOuts).toBe(1);
      expect(legendError(lost, index('mewtwo'))).toBeNull();
      const stopped = act(act(plateau, { type: 'LEGEND', area: index('zapdos') }), { type: 'SET_MODE', mode: 'stop' });
      expect(stopped).toMatchObject({ area: index('indigo-plateau'), phase: 'town' });
      expect(stopped.stopped).toBeFalsy();
    });

    // The user's, 2026-12-06: with the last badge, not on reaching Victory Road or the Indigo Plateau.
    it('open, with Cerulean Cave, once the Earth Badge is won; before the Indigo Plateau, back to Viridian City', () => {
      const viridian: IdleState = { ...plateau, area: index('viridian-city-gym'), reached: index('viridian-gym') };
      const sevenBadges: IdleState = { ...viridian, badges: viridian.badges.slice(0, 7) };
      expect(legendError(sevenBadges, index('mewtwo'))).toBe('Win the Earth Badge first');
      expect(mapGrindPlan(sevenBadges, index('cerulean-cave'), 'wild')).toEqual({ error: 'Not reached yet' });
      expect(legendError(viridian, index('mewtwo'))).toBeNull();
      expect('error' in mapGrindPlan(viridian, index('cerulean-cave'), 'wild')).toBe(false);
      const stopped = act(act(viridian, { type: 'LEGEND', area: index('zapdos') }), { type: 'SET_MODE', mode: 'stop' });
      expect(stopped).toMatchObject({ area: index('viridian-city-gym'), phase: 'town' });
      const { s: after } = untilTown(act(viridian, { type: 'LEGEND', area: index('articuno') }));
      expect(after).toMatchObject({ area: index('viridian-city-gym'), phase: 'town' });
      expect(reachedArea(after)).toBe(index('viridian-gym'));
    });
  });

  it("does nothing on Stop in a town; walking, it stops where the player stands, a battle begun dropped (cutSegment)", () => {
    const index = (id: string) => areas().findIndex((a) => a.id === id);
    const base = createIdleRun({ species: 4 }, 5);
    const town = applyIdleAction({ ...base, area: index('viridian-city'), phase: 'town' }, { type: 'SET_MODE', mode: 'stop' });
    expect(town.ok && town.state.stopped).toBeFalsy();
    // A segment with a battle, kept to play again (as idle.next keeps it).
    let s: IdleState = { ...base, party: [{ ...base.party[0]!, level: 30 }] };
    let next = simulateSegment(s, MANUAL, new Set())!;
    for (let i = 0; i < 20 && !next.segment.events.some((e) => e.t === 'battle'); i++) {
      s = next.state;
      next = simulateSegment(s, MANUAL, new Set())!;
    }
    const saved: IdleState = { ...next.state, replay: { prev: s, settings: MANUAL, caught: [], from: 1000, throws: [] } };
    // Over already: unchanged.
    expect(cutSegment(saved, 1000 + next.segment.durationMs)).toBe(saved);
    // Just before its end: the battle dropped, no rewards, the player where it began.
    const cut = cutSegment(saved, 1000 + next.segment.durationMs - 1);
    expect(cut.totals.battles).toBe(s.totals.battles);
    expect(cut.party[0]!.exp).toBe(s.party[0]!.exp);
    expect(cut.version).toBe(saved.version);
    const walks = next.segment.events.filter((e): e is Extract<SegmentEvent, { t: 'walk' }> => e.t === 'walk');
    if (walks.length) expect(cut.step).toBe(walks[walks.length - 1]!.to);
    // At its start: where it stood.
    expect(cutSegment(saved, 1000).step).toBe(s.step);
    // Stopped there.
    const stopped = applyIdleAction(cut, { type: 'SET_MODE', mode: 'stop' });
    expect(stopped.ok && stopped.state.stopped).toBe(true);
  });

  it('a cut during the fade into the next area leaves the run there, not back at the old area\'s start (#204)', () => {
    const index = (id: string) => areas().findIndex((a) => a.id === id);
    const route3 = areas()[index('route-3')] as WalkArea;
    const leg = route3.legs.length - 1;
    const base = createIdleRun({ species: 4 }, 5);
    let found = 0;
    for (let seed = 1; seed < 40 && !found; seed++) {
      const s: IdleState = { ...createIdleRun({ species: 4 }, seed), area: index('route-3'), leg, step: route3.legs[leg]!.track.length - 3, beaten: route3.trainers.map((t) => t.key), party: [{ ...base.party[0]!, level: 60 }] };
      const next = simulateSegment(s, MANUAL, new Set(), { ask: true })!;
      const last = next.segment.events.at(-1)!;
      if (last.t !== 'area' || last.area !== index('mt-moon')) continue;
      found++;
      const saved: IdleState = { ...next.state, replay: { prev: s, settings: MANUAL, caught: [], from: 0, throws: [] } };
      const cut = cutSegment(saved, next.segment.durationMs - 100);
      expect([cut.area, cut.leg, cut.step]).toEqual([index('mt-moon'), 0, 0]);
    }
    expect(found).toBe(1);
  });

  // The cut sweep (#204's test 6): along whole runs in both regions, a cut anywhere in a segment leaves the run at a place
  // the segment passed through, and it plays on from there.
  it('cuts any segment, in both regions, to a place it passed through that plays on', () => {
    for (const [gen, species] of [[1, 4], [2, 155]] as const) {
      inGeneration(gen, () => {
        let s: IdleState = createIdleRun({ species }, 8, gen);
        const caught = new Set<number>();
        for (let i = 0; i < 300; i++) {
          if (s.choosing) s = (applyIdleAction(s, { type: 'CAUGHT_CHOICE' }) as { state: IdleState }).state;
          const next = simulateSegment(s, DEFAULT_IDLE_SETTINGS, caught, { ask: true })!;
          const passed = new Set([s.area, ...next.segment.events.flatMap((e) => (e.t === 'area' || e.t === 'town' ? [e.area] : e.t === 'grind' ? [e.town] : []))]);
          // The places walked: where it began, each fade's and each step's.
          let here = `${s.area}:${s.leg}:${s.step}`;
          const places = new Set([here]);
          for (const e of next.segment.events) {
            if (e.t === 'area') here = `${e.area}:${e.leg}:${e.step}`;
            else if (e.t === 'walk') here = `${here.split(':').slice(0, 2).join(':')}:${e.to}`;
            places.add(here);
          }
          const saved: IdleState = { ...next.state, replay: { prev: s, settings: DEFAULT_IDLE_SETTINGS, caught: [...caught], from: 0, throws: [] } };
          const d = next.segment.durationMs;
          for (const at of [...Array.from({ length: 10 }, (_, k) => Math.floor((d * k) / 10)), d - 100, d - 1]) {
            const cut = cutSegment(saved, at);
            expect(passed.has(cut.area), `gen ${gen} segment ${i} cut at ${at}: ${areas()[cut.area]?.id}`).toBe(true);
            const a = areas()[cut.area]!;
            if (cut.phase === 'walking') {
              expect((a as WalkArea).legs[cut.leg]?.track[cut.step], `gen ${gen} segment ${i} cut at ${at}`).toBeDefined();
              if (cut !== saved) expect(places.has(`${cut.area}:${cut.leg}:${cut.step}`), `gen ${gen} segment ${i} cut at ${at}: ${a.id} ${cut.leg}:${cut.step}`).toBe(true);
            }
            if (cut !== saved) expect(() => simulateSegment(cut, DEFAULT_IDLE_SETTINGS, new Set(caught), { ask: true })).not.toThrow();
          }
          for (const n of next.segment.dex) if (n.caught) caught.add(n.species);
          s = next.state;
        }
      });
    }
  }, 60000);

  // Stale-state robustness (#204's test 2): a saved run whose indexes the data no longer has (a regenerated track).
  it('puts a saved run\'s stale indexes back in bounds, so it can be viewed, played, cut and given up', () => {
    for (const [gen, species] of [[1, 4], [2, 155]] as const) {
      inGeneration(gen, () => {
        let s: IdleState = createIdleRun({ species }, 6, gen);
        for (let i = 0; i < 30; i++) s = simulateSegment(s, MANUAL, new Set())!.state;
        expect(repairState(s), 'a sound run unchanged').toBe(s);
        const route = areas().findIndex((a) => a.kind === 'route');
        const town = areas().findIndex((a) => isTown(a) && !!a.grind);
        const segment = simulateSegment(s, MANUAL, new Set(), { ask: true })!;
        const replay = { prev: s, settings: MANUAL, caught: [], from: 0, throws: [] };
        const stale: IdleState[] = [
          { ...s, area: 9999 },
          { ...s, area: route, phase: 'walking', leg: 99 },
          { ...s, area: route, phase: 'walking', leg: 0, step: 99_999 },
          { ...s, area: route, phase: 'walking', leg: 0, step: -3 },
          { ...s, progress: { area: 9999, leg: 5, step: 5, beaten: [] }, reached: 9999 },
          { ...s, area: route, phase: 'walking', progress: { area: route, leg: 0, step: 99_999, beaten: [] } },
          { ...s, area: town, phase: 'grinding', grind: { at: 99_999, level: 20 } },
          { ...s, area: route, phase: 'walking', leg: 0, step: 0, loop: { kind: 'pace', leg: 0, from: 0, to: 99_999, dir: 1, resume: { area: 9999, leg: 0, step: 0, beaten: [] } } },
          { ...s, area: route, phase: 'walking', leg: 0, step: 0, loop: { kind: 'fish', spot: 99, resume: { area: route, leg: 0, step: 0, beaten: [] } } },
          { ...segment.state, area: 9999, replay },
          // A sound run whose kept segment began out of bounds (Victory Road's track shortened at its end, 2026-11-22).
          { ...segment.state, replay: { ...replay, prev: { ...s, area: route, phase: 'walking', leg: 0, step: 99_999 } } },
        ];
        for (const [k, bad] of stale.entries()) {
          const fixed = repairState(bad);
          expect(fixed, `${gen}: ${k}`).not.toBe(bad);
          expect(fixed.replay, `${gen}: ${k}`).toBeUndefined();
          expect(() => idleView(fixed), `${gen}: ${k}`).not.toThrow();
          expect(() => simulateSegment(fixed, MANUAL, new Set(), { ask: true }), `${gen}: ${k}`).not.toThrow();
          expect(() => cutSegment(fixed, 1000), `${gen}: ${k}`).not.toThrow();
          expect(applyIdleAction(fixed, { type: 'GIVE_UP' }).ok, `${gen}: ${k}`).toBe(true);
        }
      });
    }
  });

  it('keeps one waiting party order, and one set of slots a Pokémon, while a ball can still be thrown', () => {
    const base = createIdleRun({ species: 4 }, 2);
    const mon = base.party[0]!;
    let s: IdleState = { ...base, replay: { prev: base, settings: MANUAL, caught: [], from: 0, throws: [], throwable: true } };
    for (let i = 0; i < 10; i++) {
      s = (applyIdleAction(s, { type: 'SET_ORDER', uids: [mon.uid] }) as { state: IdleState }).state;
      s = (applyIdleAction(s, { type: 'SET_SLOTS', uid: mon.uid, slots: [], auto: true }) as { state: IdleState }).state;
    }
    expect(s.pending?.map((a) => a.type)).toEqual(['SET_ORDER', 'SET_SLOTS']);
  });

  it('keeps a Pokémon caught when Stop comes after its "Gotcha!", and drops the catch before it', () => {
    const settings: IdleSettings = { ...MANUAL, autoCatch: 'all' };
    let s: IdleState = { ...createIdleRun({ species: 4 }, 7), bag: { 'ultra-ball': 99 } };
    let next = simulateSegment(s, settings, new Set())!;
    const caughtBattle = () => next.segment.events.find((e): e is Extract<SegmentEvent, { t: 'battle' }> => e.t === 'battle' && e.result === 'caught');
    for (let i = 0; i < 60 && !caughtBattle(); i++) {
      s = next.state;
      next = simulateSegment(s, settings, new Set())!;
    }
    const b = caughtBattle()!;
    expect(b).toBeDefined();
    const saved: IdleState = { ...next.state, replay: { prev: s, settings, caught: [], from: 0, throws: [] } };
    // The battle starts once the walk is done: what's left of the segment is the battle.
    const start = next.segment.durationMs - (BATTLE_MS + openingMs(b.events, 'wild') + b.ticks * TICK_MS);
    const ball = b.events.find((e): e is Extract<BattleEvent, { t: 'ball' }> => e.t === 'ball' && e.caught)!;
    const tick = b.events.slice(0, b.events.indexOf(ball)).reverse().find((e): e is Extract<BattleEvent, { t: 'tick' }> => e.t === 'tick')!;
    const gotcha = start + BATTLE_MS - BATTLE_HOLD_MS + openingMs(b.events, 'wild') + Math.max(0, tick.n - 1) * TICK_MS + catchTextFrame(ball.shakes, true) * FRAME_MS;
    expect(cutSegment(saved, gotcha + 1)).toBe(saved);
    expect(cutSegment(saved, gotcha - 1).party).toHaveLength(s.party.length);
  });

  it("fights a trainer whose sight a segment starts in (a cut at the leader's \"!\", Continue run), never walking past to the badge", () => {
    const area = areas().findIndex((a) => a.id === 'pewter-gym');
    const gym = areas()[area] as WalkArea;
    const at = meetStep(gym, gym.leader!)!;
    const base = createIdleRun({ species: 7 }, 4);
    const s: IdleState = { ...base, area, leg: at.leg, step: at.step, beaten: gym.trainers.map((t) => t.key).filter((k) => k !== gym.leader), party: [{ ...base.party[0]!, level: 60 }] };
    const next = simulateSegment(s, MANUAL, new Set())!;
    const fought = next.segment.events.find((e): e is Extract<SegmentEvent, { t: 'battle' }> => e.t === 'battle');
    expect(fought?.trainer).toBe(gym.leader);
    expect(next.segment.events.findIndex((e) => e.t === 'battle')).toBeLessThan(next.segment.events.findIndex((e) => e.t === 'badge'));
  });

  it("marks a wild battle whose species was caught before it began (the healthbox's Poké Ball), never a trainer's", () => {
    const battles = (caught: Set<number>) => {
      let s: IdleState = { ...createIdleRun({ species: 4 }, 9), party: [{ ...createIdleRun({ species: 4 }, 9).party[0]!, level: 30 }] };
      const out: Extract<SegmentEvent, { t: 'battle' }>[] = [];
      for (let i = 0; i < 30 && out.length < 3; i++) {
        const next = simulateSegment(s, MANUAL, new Set(caught))!;
        out.push(...next.segment.events.filter((e): e is Extract<SegmentEvent, { t: 'battle' }> => e.t === 'battle' && e.kind === 'wild'));
        s = next.state;
      }
      return out;
    };
    const all = new Set(Array.from({ length: 151 }, (_, i) => i + 1));
    expect(battles(all).length).toBeGreaterThan(0);
    expect(battles(all).every((b) => b.caughtBefore)).toBe(true);
    expect(battles(new Set()).some((b) => b.caughtBefore)).toBe(false);
  });

  it("goes on again from a stopped town with the town's choices (Gym, Grind)", () => {
    const pewter = areas().findIndex((a) => a.id === 'pewter-city');
    const base = createIdleRun({ species: 4 }, 3);
    const town: IdleState = { ...base, area: pewter, phase: 'town', reached: pewter, stopped: true };
    const gym = (applyIdleAction(town, { type: 'GYM' }) as { state: IdleState }).state;
    expect([gym.area, gym.phase, gym.stopped]).toEqual([areas().findIndex((a) => a.id === 'pewter-gym'), 'walking', undefined]);
    expect(playing(gym)).toBe(true);
    const grind = (applyIdleAction(town, { type: 'GRIND' }) as { state: IdleState }).state;
    expect([grind.phase, grind.stopped]).toEqual(['grinding', undefined]);
    // The store moves nothing: Stop stays.
    expect((applyIdleAction(town, { type: 'VISIT_STORE' }) as { state: IdleState }).state.stopped).toBe(true);
  });

  it('quits auto-grinding on Stop (stopped where the player stands on its route) and on Continue run (to the town)', () => {
    const pewter = areas().findIndex((a) => a.id === 'pewter-city');
    const spot = (areas()[pewter] as TownArea).grind!;
    const base = createIdleRun({ species: 4 }, 3);
    const town: IdleState = { ...base, area: pewter, phase: 'town', reached: pewter };
    let s = (applyIdleAction(town, { type: 'GRIND' }) as { state: IdleState }).state;
    expect(s.phase).toBe('grinding');
    // Auto-grinding is a wild grind, not the run going on (the user's, 2026-10-28: the Town Map's dot).
    expect(modeOf(s)).toBe('wild');
    // A segment round the loop playing (kept as idle.next keeps it), cut by Stop part way.
    const next = simulateSegment(s, MANUAL, new Set())!;
    const saved: IdleState = { ...next.state, replay: { prev: s, settings: MANUAL, caught: [], from: 0, throws: [] } };
    s = cutSegment(saved, 2000);
    const stopped = applyIdleAction(s, { type: 'SET_MODE', mode: 'stop' });
    expect(stopped.ok).toBe(true);
    const st = (stopped as { state: IdleState }).state;
    expect(st).toMatchObject({ phase: 'walking', area: areas().findIndex((a) => a.id === spot.area), leg: spot.leg, stopped: true });
    expect(st.grind).toBeUndefined();
    const [m, x, y] = (areas()[st.area] as WalkArea).legs[st.leg]!.track[st.step]!;
    expect(spot.loop.some(([lm, lx, ly]) => lm === m && lx === x && ly === y)).toBe(true);
    // Continue run: the town, its choices waiting.
    const on = (applyIdleAction(st, { type: 'CONTINUE_RUN' }) as { state: IdleState }).state;
    expect([on.phase, on.area, on.stopped]).toEqual(['town', pewter, undefined]);
    // Continue run straight from the grind: the town too.
    const grinding = (applyIdleAction(town, { type: 'GRIND' }) as { state: IdleState }).state;
    const back = (applyIdleAction(grinding, { type: 'CONTINUE_RUN' }) as { state: IdleState }).state;
    expect([back.phase, back.area, back.grind]).toEqual(['town', pewter, undefined]);
    expect(modeOf(back)).toBe('route');
  });

  it('opens the Indigo Plateau on the Town Map once Victory Road is done, and every store sells every item from then', () => {
    const index = (id: string) => areas().findIndex((a) => a.id === id);
    const base = createIdleRun({ species: 7 }, 6);
    const road = areas()[index('victory-road')] as WalkArea;
    const leg = road.legs.length - 1;
    // At Victory Road's end, its trainers beaten: the next segment reaches the Plateau.
    let s: IdleState = { ...base, area: index('victory-road'), leg, step: road.legs[leg]!.track.length - 2, beaten: road.trainers.map((t) => t.key), party: [{ ...base.party[0]!, level: 70 }] };
    const viridian = areas()[index('viridian-city')] as TownArea;
    expect(storeStock(viridian, s)).toEqual(storeStock(viridian));
    expect(travelError(s, index('indigo-plateau'))).toBe('Not reached yet');
    for (let i = 0; i < 5 && s.phase !== 'town' && s.phase !== 'grinding'; i++) s = simulateSegment(s, MANUAL, new Set())!.state;
    expect(s.area).toBe(index('indigo-plateau'));
    expect(townMapArea(townMapPlaces().find((p) => p.section === 'indigo_plateau')!, reachedArea(s), s.badges)).toBe(index('indigo-plateau'));
    expect(travelError({ ...s, area: index('celadon-city'), phase: 'town' }, index('indigo-plateau'))).toBeNull();
    // Every store's items in Viridian City's store now, as in any other.
    const all = new Set(areas().filter(isTown).flatMap((t) => storeStock(t)));
    expect(new Set(storeStock(viridian, s))).toEqual(all);
    expect(storeStock(viridian, s)).toContain('ultra-ball');
    const inViridian: IdleState = { ...s, area: index('viridian-city'), phase: 'town', inStore: true, money: 100000 };
    expect(applyIdleAction(inViridian, { type: 'BUY', item: 'ultra-ball', count: 1 }).ok).toBe(true);
  });

  it('starts every try at the League with Lorelei: Continue run never goes back into a room part way', () => {
    const index = (id: string) => areas().findIndex((a) => a.id === id);
    const base = createIdleRun({ species: 7 }, 6);
    const act = (s: IdleState, a: Parameters<typeof applyIdleAction>[1]) => {
      const r = applyIdleAction(s, a);
      if (!r.ok) throw new Error(r.error);
      return r.state;
    };
    // Part way through Agatha's room: its furthest place is the Plateau.
    const agatha: IdleState = { ...base, area: index('agatha'), step: 3, phase: 'walking', reached: index('agatha') };
    expect(progressOf(agatha)).toMatchObject({ area: index('indigo-plateau'), leg: 0, step: 0 });
    // A Stop there goes on with the same try.
    const stopped = act(agatha, { type: 'SET_MODE', mode: 'stop' });
    expect(act(stopped, { type: 'CONTINUE_RUN' })).toMatchObject({ area: index('agatha'), step: 3 });
    // Away (the Town Map) and Continue run: the Plateau; Enter the Pokémon League (Continue run there): Lorelei's room.
    const plateau = act(act(agatha, { type: 'TRAVEL', area: index('celadon-city') }), { type: 'CONTINUE_RUN' });
    expect([plateau.phase, plateau.area]).toEqual(['town', index('indigo-plateau')]);
    const lorelei = act(plateau, { type: 'CONTINUE_RUN' });
    expect([lorelei.phase, lorelei.area, lorelei.step]).toEqual(['walking', index('lorelei'), 0]);
  });

  it('picks a grind on the route it walks from where it is, and refuses the one already on', () => {
    const area = areas().findIndex((a) => a.id === 'route-2');
    const base = createIdleRun({ species: 4 }, 2);
    const s: IdleState = { ...base, area, step: 60, party: [{ ...base.party[0]!, level: 40 }] };
    const wild = applyIdleAction(s, { type: 'GRIND_AT', area, kind: 'wild' });
    expect(wild.ok && wild.state.loop?.resume.step).toBe(60);
    expect(applyIdleAction((wild as { state: IdleState }).state, { type: 'GRIND_AT', area, kind: 'wild' }).ok).toBe(false);
  });

  it('plays a segment again from its kept start exactly as it played (resuming a page opened mid-segment)', () => {
    let s = createIdleRun({ species: 7 }, 12);
    for (let i = 0; i < 8; i++) {
      const next = simulateSegment(s, MANUAL, new Set())!;
      const again = simulateSegment(s, MANUAL, new Set())!;
      expect(again.segment).toEqual(next.segment);
      s = next.state;
    }
  });

  it("keeps the start through a change that isn't queued, but no ball; queues party changes only while a ball can be thrown", () => {
    const base = createIdleRun({ species: 4 }, 2);
    const second = { ...base.party[0]!, uid: 'second', species: 16 };
    const held = (throwable: boolean): IdleState => ({ ...base, party: [base.party[0]!, second], replay: { prev: base, settings: MANUAL, caught: [], from: 0, throws: [], throwable } });
    const order = { type: 'SET_ORDER' as const, uids: ['second', base.party[0]!.uid] };
    // A trainer's (or walking) segment: applied at once, its start kept for resuming.
    const now = applyIdleAction(held(false), order);
    expect(now.ok && now.state.pending).toBeUndefined();
    expect(now.ok && now.state.party[0]!.uid).toBe('second');
    expect(now.ok && now.state.replay?.throwable).toBe(false);
    // A wild battle's: queued; an action that isn't queued then ends the ball but keeps the start.
    const queued = applyIdleAction(held(true), order);
    expect(queued.ok && queued.state.pending).toHaveLength(1);
    const stopped = queued.ok ? applyIdleAction(queued.state, { type: 'GIVE_UP' }) : queued;
    expect(stopped.ok && stopped.state.replay).toMatchObject({ throwable: false });
  });

  it('has auto-grind on by default', () => {
    expect(DEFAULT_IDLE_SETTINGS.autoGrind).toBe(true);
  });

  it('waits 10 s in a town, then goes into its unbeaten gym, or on once it is beaten, offline too', () => {
    const pewter = areas().findIndex((a) => a.id === 'pewter-city');
    const town = { ...createIdleRun({ species: 4 }, 4), area: pewter, phase: 'town' as const };
    const into = simulateSegment(town, DEFAULT_IDLE_SETTINGS, new Set())!;
    expect(into.segment.durationMs).toBe(TOWN_WAIT_MS + FADE_MS);
    expect(areas()[into.state.area]!.id).toBe('pewter-gym');
    const beaten = simulateSegment({ ...town, badges: ['Boulder'] }, DEFAULT_IDLE_SETTINGS, new Set())!;
    expect(areas()[beaten.state.area]!.id).toBe('route-3');
    // Catch-up plays through the town's wait.
    const { state, summary } = catchUp({ ...town, badges: ['Boulder'] }, DEFAULT_IDLE_SETTINGS, new Set(), 60 * 60 * 1000, 1000);
    expect(summary.segments).toBeGreaterThan(1);
    expect(state.area).toBeGreaterThan(pewter);
    // Less than the wait away: nothing.
    expect(catchUp(town, DEFAULT_IDLE_SETTINGS, new Set(), TOWN_WAIT_MS - 1).summary.segments).toBe(0);
  });

  it("doesn't go on from a town while the player is in its store, which is left by hand; buys only in it", () => {
    const pewter = areas().findIndex((a) => a.id === 'pewter-city');
    const town: IdleState = { ...createIdleRun({ species: 4 }, 4), area: pewter, phase: 'town', money: 1000 };
    expect(applyIdleAction(town, { type: 'BUY', item: 'poke-ball', count: 1 }).ok).toBe(false);
    const inStore = (applyIdleAction(town, { type: 'VISIT_STORE' }) as { state: IdleState }).state;
    expect(inStore.inStore).toBe(true);
    expect(idleView(inStore).inStore).toBe(true);
    // No wait played, watched or offline; nowhere to go but out.
    expect(simulateSegment(inStore, DEFAULT_IDLE_SETTINGS, new Set())).toBeNull();
    expect(catchUp(inStore, DEFAULT_IDLE_SETTINGS, new Set(), 60 * 60 * 1000).summary.segments).toBe(0);
    expect(applyIdleAction(inStore, { type: 'GYM' }).ok).toBe(false);
    const bought = applyIdleAction(inStore, { type: 'BUY', item: 'poke-ball', count: 2 });
    expect(bought.ok && bought.state.bag['poke-ball']).toBe((inStore.bag['poke-ball'] ?? 0) + 2);
    // Left: the town's wait again, then into the gym.
    const out = (applyIdleAction(inStore, { type: 'LEAVE_STORE' }) as { state: IdleState }).state;
    expect(out.inStore).toBeUndefined();
    expect(applyIdleAction(out, { type: 'LEAVE_STORE' }).ok).toBe(false);
    expect(areas()[simulateSegment(out, DEFAULT_IDLE_SETTINGS, new Set())!.state.area]!.id).toBe('pewter-gym');
  });

  it("sells items from the bag in the store at half the Mart's price, never a TM, an HM or an item with no price", () => {
    const pewter = areas().findIndex((a) => a.id === 'pewter-city');
    const town: IdleState = { ...createIdleRun({ species: 4 }, 4), area: pewter, phase: 'town', money: 1000, bag: { 'poke-ball': 3, potion: 1, 'master-ball': 1, tm28: 1 } };
    expect(applyIdleAction(town, { type: 'SELL', item: 'poke-ball', count: 1 }).ok).toBe(false);
    const inStore = (applyIdleAction(town, { type: 'VISIT_STORE' }) as { state: IdleState }).state;
    expect(sellPrice(inStore, 'poke-ball')).toBe(100);
    expect(sellable(inStore)).toEqual(['poke-ball', 'potion']);
    const sold = applyIdleAction(inStore, { type: 'SELL', item: 'poke-ball', count: 2 });
    expect(sold.ok && [sold.state.bag['poke-ball'], sold.state.money]).toEqual([1, 1200]);
    // Every one sold: gone from the bag.
    const all = applyIdleAction(inStore, { type: 'SELL', item: 'potion', count: 1 });
    expect(all.ok && 'potion' in all.state.bag).toBe(false);
    expect(applyIdleAction(inStore, { type: 'SELL', item: 'poke-ball', count: 4 }).ok).toBe(false);
    expect(applyIdleAction(inStore, { type: 'SELL', item: 'master-ball', count: 1 }).ok).toBe(false);
    expect(applyIdleAction(inStore, { type: 'SELL', item: 'tm28', count: 1 }).ok).toBe(false);
    expect(applyIdleAction(inStore, { type: 'SELL', item: 'great-ball', count: 1 }).ok).toBe(false);
    // Half of the discounted price: buying and selling never makes money.
    const cheap = { ...inStore, upgrades: { discount: 3 } } as IdleState;
    expect(sellPrice(cheap, 'poke-ball')).toBe(50);
  });

  it("knows each town's Poké Mart: the player across the counter from the clerk, facing them", () => {
    for (const a of areas().filter(isTown)) {
      const m = a.mart!;
      const clerk = m.people.find((p) => p.sprite === 'clerk' && Math.abs(p.x - m.x) + Math.abs(p.y - m.y) === 2 && (p.x === m.x || p.y === m.y));
      expect(clerk, a.id).toBeDefined();
    }
  });

  it('auto-buys balls on reaching a town, up to the setting, the cheapest the store sells, while the money lasts', () => {
    const route2 = areas().findIndex((a) => a.id === 'route-2');
    const leg = (areas()[route2] as WalkArea).legs.length - 1;
    const base = createIdleRun({ species: 4 }, 6);
    const end = { ...base, area: route2, leg, step: (areas()[route2] as WalkArea).legs[leg]!.track.length - 1, beaten: (areas()[route2] as WalkArea).trainers.map((t) => t.key), bag: { 'poke-ball': 2, 'great-ball': 1 } };
    // Pewter City sells Poké Balls at ₱200: 3 in the bag, 7 bought.
    const s = simulateSegment(end, { ...DEFAULT_IDLE_SETTINGS, autoBalls: 10 }, new Set())!;
    expect(s.state.bag['poke-ball']).toBe(9);
    expect(s.state.money).toBe(end.money - 7 * 200);
    expect(s.segment.events).toContainEqual({ t: 'bought', item: 'poke-ball', count: 7, cost: 1400 });
    // Only what the money pays for; off at 0.
    expect(simulateSegment({ ...end, money: 500 }, { ...DEFAULT_IDLE_SETTINGS, autoBalls: 10 }, new Set())!.state.bag['poke-ball']).toBe(4);
    expect(simulateSegment(end, DEFAULT_IDLE_SETTINGS, new Set())!.state.bag['poke-ball']).toBe(2);
  });

  it('refuses what a town doesn\'t allow', () => {
    const s = createIdleRun({ species: 1 }, 1);
    expect(applyIdleAction(s, { type: 'GYM' }).ok).toBe(false);
    expect(applyIdleAction(s, { type: 'BUY', item: 'potion', count: 1 }).ok).toBe(false);
    expect(applyIdleAction(s, { type: 'SET_SLOTS', uid: s.party[0]!.uid, slots: ['tackle'] }).ok).toBe(false);
    expect(applyIdleAction(s, { type: 'SET_SLOTS', uid: s.party[0]!.uid, slots: ['growl'] }).ok).toBe(true);
  });
});

describe('auto-evolve with stones', () => {
  it("buys and uses each Pokémon's stone at Celadon's store, never Eevee's (the user's, 2026-11-15: its stone is the player's pick)", () => {
    const index = (id: string) => areas().findIndex((a) => a.id === id);
    const base = createIdleRun({ species: 4 }, 2);
    const mon = base.party[0]!;
    const celadon: IdleState = { ...base, area: index('celadon-city'), phase: 'town', reached: index('celadon-city'), money: 20000, party: [{ ...mon, uid: 'eevee', species: 133 }, { ...mon, uid: 'growlithe', species: 58 }] };
    const after = visitStore(celadon, DEFAULT_IDLE_SETTINGS).state;
    expect(after.party.map((m) => m.species)).toEqual([133, 59]);
    // Bought by hand, Eevee's stone is used from the party menu.
    const used = applyIdleAction({ ...after, bag: { 'water-stone': 1 } }, { type: 'USE_STONE', uid: 'eevee', item: 'water-stone' });
    expect(used.ok && used.state.party[0]!.species).toBe(134);
  });
});
