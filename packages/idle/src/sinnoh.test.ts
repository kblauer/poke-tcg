import { rngFrom } from '@poke-tcg/campaign';
import { describe, expect, it } from 'vitest';
import { existsSync } from 'node:fs';
import { areaById, areas, isTown, legendOf, mapView, type TownArea, type WalkArea } from './areas.js';
import { ABILITY_NAMES } from './data/gen4/abilities.js';
import { SINNOH_COLLISION } from './data/gen4/collision.js';
import { ENCOUNTERS } from './data/gen4/encounters.js';
import { ITEMS } from './data/gen4/items.js';
import { MARTS } from './data/gen4/marts.js';
import { MOVES } from './data/gen4/moves.js';
import { SPECIES } from './data/gen4/species.js';
import { TM_LEARNERS, TM_MOVES } from './data/gen4/tms.js';
import { TRAINERS } from './data/gen4/trainers.js';
import { generation, inGeneration } from './generation.js';
import { applyIdleAction, catchUp, createIdleRun, DEFAULT_IDLE_SETTINGS, legendError, simulateSegment, starters, storeStock, tmShopOpen, wildSpots, type IdleState } from './idle.js';
import { townMapPlaces } from './town-map.js';
import { createMon } from './mon.js';
import type { EncounterSlots } from './types.js';

// Sinnoh (Diamond and Pearl; tools/idle/sinnoh_data.py, sinnoh_areas.py): its tables' references, its areas over the
// game's collision, its stores, and whole runs to Cynthia.
const sinnoh = <T>(run: () => T) => inGeneration(4, run);
const walks = sinnoh(() => areas().filter((a): a is WalkArea => !isTown(a)));
const maps = sinnoh(() => generation().maps);

describe("Sinnoh's data", () => {
  it('has every species to Arceus, with moves, items, abilities and trainers that all resolve', () => {
    expect(SPECIES).toHaveLength(493);
    SPECIES.forEach((s, i) => expect(s.id).toBe(i + 1));
    expect(SPECIES[386]).toMatchObject({ key: 'turtwig', types: ['grass'], base: [55, 68, 64, 45, 55, 31], catchRate: 45, growth: 'mediumSlow', abilities: ['overgrow'] });
    expect(MOVES['close-combat']).toMatchObject({ type: 'fighting', power: 120, category: 'physical' });
    const species = (id: number) => id >= 1 && id <= SPECIES.length;
    for (const s of SPECIES) {
      for (const [, m] of s.learnset) expect(MOVES[m], `${s.key}: ${m}`).toBeDefined();
      for (const a of s.abilities) expect(ABILITY_NAMES[a], a).toBeDefined();
      for (const e of s.evolutions) {
        expect(species(e.into)).toBe(true);
        if (e.item) expect(ITEMS[e.item], e.item).toBeDefined();
        if (e.move) expect(MOVES[e.move], e.move).toBeDefined();
      }
      for (const i of s.heldItems ?? []) if (i) expect(ITEMS[i], i).toBeDefined();
    }
    for (const [tm, m] of Object.entries(TM_MOVES)) expect(MOVES[m] && ITEMS[tm], tm).toBeDefined();
    for (const list of Object.values(TM_LEARNERS)) for (const tm of list) expect(TM_MOVES[tm], tm).toBeDefined();
    for (const [k, t] of Object.entries(TRAINERS)) {
      for (const i of t.items) expect(ITEMS[i], `${k}: ${i}`).toBeDefined();
      for (const p of t.party) {
        expect(species(p.species), k).toBe(true);
        if (p.item) expect(ITEMS[p.item], `${k}: ${p.item}`).toBeDefined();
        for (const m of p.moves ?? []) expect(MOVES[m], `${k}: ${m}`).toBeDefined();
      }
    }
    for (const list of Object.values(MARTS)) for (const i of list) expect(ITEMS[i], i).toBeDefined();
    const tables = Object.values(ENCOUNTERS).flatMap((t) => Object.values(t).filter((v) => typeof v === 'object') as EncounterSlots[]);
    for (const t of tables) for (const [, , d] of [...t.mons, ...(t.morning ?? []), ...(t.night ?? [])]) expect(species(d)).toBe(true);
  });
});

describe('the Sinnoh areas', () => {
  const at = (list: [number, number][], x: number, y: number) => list.some(([px, py]) => px === x && py === y);
  const LEDGE_WAY: Record<string, [number, number]> = { '>': [1, 0], '<': [-1, 0], '^': [0, -1], v: [0, 1] };

  it("go from Route 201 to Cynthia in the game's order, the League's rooms last on the main road", () => {
    const ids = sinnoh(() => areas().map((a) => a.id));
    const road = sinnoh(() => areas().filter((a) => !('opens' in a && a.opens)).map((a) => a.id));
    expect(ids[0]).toBe('route-201');
    expect(road.slice(-6)).toEqual(['pokemon-league', 'aaron', 'bertha', 'flint', 'lucian', 'cynthia']);
    expect(ids.slice(0, road.length)).toEqual(road);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toContain(generation().home && sinnoh(() => generation().tmShop));
  });

  it('walk tracks one tile at a time (but for fades and ledge jumps; a slide across ice a tile a step)', () => {
    for (const a of walks)
      for (const leg of a.legs)
        for (let i = 1; i < leg.track.length; i++) {
          const [pm, px, py] = leg.track[i - 1]!;
          const [m, x, y, flags] = leg.track[i]!;
          if (flags & 1) continue;
          expect(m, `${a.id} step ${i}`).toBe(pm);
          expect(Math.abs(x - px) + Math.abs(y - py), `${a.id} step ${i}`).toBe(flags & 2 ? 2 : 1);
          if (flags & 2) expect(LEDGE_WAY[SINNOH_COLLISION[leg.maps[m]!]!.rows[(y + py) / 2]![(x + px) / 2]!], `${a.id} step ${i}: a ledge`).toEqual([(x - px) / 2, (y - py) / 2]);
        }
  });

  it("stand every step on a walkable tile of the game's collision, water only where the leg surfs, never on someone", () => {
    for (const a of walks)
      a.legs.forEach((leg, li) => {
        const surfs = leg.track.some(([, , , , tile]) => tile[0] === 'w' || tile[1] === 'w');
        leg.track.forEach(([m, x, y, flags, tile], i) => {
          const c = SINNOH_COLLISION[leg.maps[m]!]!;
          const where = `${a.id} ${leg.maps[m]} step ${i} (${x}, ${y})`;
          const ch = c.rows[y]![x]!;
          expect(ch === '.' || (ch === '~' && surfs) || at(c.warps, x, y) || at(c.fixed, x, y), `${where}: '${ch}'`).toBe(true);
          if (tile[0] === 'w' || tile[1] === 'w') expect(ch, where).toBe('~');
          expect(at(c.people, x, y), `${where}: someone's there`).toBe(false);
          if (!(flags & 8)) expect(a.trainers.some((t) => t.leg === li && t.map === m && t.x === x && t.y === y), `${where}: a trainer's there`).toBe(false);
        });
      });
  });

  it("cross every trainer's sight line, and face the tile where the player meets them", () => {
    for (const a of walks)
      a.legs.forEach((leg, li) => {
        const trainers = a.trainers.filter((t) => t.leg === li);
        const met = new Set<string>();
        for (const [m, x, y] of leg.track)
          for (const t of trainers.filter((t) => !met.has(t.key) && t.map === m && t.sight.some(([sx, sy]) => sx === x && sy === y))) {
            met.add(t.key);
            const dx = x - t.x;
            const dy = y - t.y;
            expect(t.face, `${a.id}: ${t.key}`).toBe(dx && Math.abs(dx) >= Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : dy > 0 ? 'down' : 'up');
          }
        for (const t of trainers) expect(met.has(t.key), `${a.id}: ${t.key}'s sight line`).toBe(true);
      });
  });

  it('only use known maps, trainers and wild tables, and meet each trainer once a run, without the rival or Team Galactic', () => {
    const keys = walks.flatMap((a) => a.trainers.map((t) => t.key));
    expect(new Set(keys).size).toBe(keys.length);
    expect(keys.filter((k) => /galactic|commander|barry/.test(TRAINERS[k]!.pic))).toEqual([]);
    for (const a of walks) {
      for (const t of a.trainers) expect(TRAINERS[t.key], `${a.id}: ${t.key}`).toBeDefined();
      for (const leg of a.legs)
        for (const [m, , , , tile] of leg.track) {
          const map = maps[leg.maps[m]!]!;
          const table = ENCOUNTERS[map.encounters];
          if (tile[0] === 'l') expect(table?.land, `${a.id} ${map.name}`).toBeDefined();
          if (tile[0] === 'w') expect(table?.water, `${a.id} ${map.name}`).toBeDefined();
        }
    }
  });
});

describe("Sinnoh's run", () => {
  it("starts battles in the map's weather (Route 212's rain, the snow's hail), for good", () => {
    sinnoh(() => {
      const at = areas().findIndex((a) => a.id === 'route-216');
      const base = createIdleRun({ species: 387 }, 2, 4);
      const party = [createMon(rngFrom(1), { species: 389, level: 80 })];
      const run: IdleState = { ...base, area: at, leg: 0, step: 0, phase: 'walking', party, reached: at, progress: { area: at, leg: 0, step: 0, beaten: [] } };
      let s = run;
      const weathers = new Set<string>();
      for (let i = 0; i < 12; i++) {
        const n = simulateSegment(s, DEFAULT_IDLE_SETTINGS, new Set())!;
        if (s.area === at) for (const e of n.segment.events) if (e.t === 'battle') weathers.add(e.events.find((b) => b.t === 'weather')?.weather ?? 'none');
        s = n.state;
      }
      expect([...weathers]).toEqual(['hail']);
      expect(maps['Route212South']!.weather).toBe('rain');
    });
  });

  it('sets off from Twinleaf Town, and sells TMs from Veilstone City on, the stones there', () => {
    expect(createIdleRun({ species: 387 }, 1, 4).log[0]).toBe('Set off from Twinleaf Town with Turtwig.');
    sinnoh(() => {
      const run = createIdleRun({ species: 387 }, 1, 4);
      const at = (area: string): IdleState => ({ ...run, area: areas().findIndex((a) => a.id === area), reached: areas().findIndex((a) => a.id === area) });
      expect(tmShopOpen(at('solaceon-town'))).toBe(false);
      expect(tmShopOpen(at('veilstone-city'))).toBe(true);
      expect(storeStock(areaById('veilstone-city') as TownArea, at('veilstone-city'))).toEqual(expect.arrayContaining(['fire-stone', 'dusk-stone', 'ice-stone']));
    });
  });

  it('catches up offline: an hour away plays an hour of the run', () => {
    const offline = catchUp(createIdleRun({ species: 393 }, 6, 4), DEFAULT_IDLE_SETTINGS, new Set(), 60 * 60 * 1000);
    expect(offline.state.clock).toBeGreaterThan(50 * 60 * 1000);
    expect(offline.summary.battles).toBeGreaterThan(10);
  });

  /** The highest level of an area's trainers (0 with none). */
  const topLevel = (area: number) => sinnoh(() => Math.max(0, ...(areas()[area] as WalkArea).trainers.map((t) => Math.max(...generation().trainers[t.key]!.party.map((p) => p.level)))));

  // With each starter, as a player who leaves it be but for pressing Continue run once a white-out on a route (a wild
  // grind until then, the user's) has the party's highest up to the route's trainers' (as Hoenn's test does).
  it('wins with every starter, in a time like the other regions', () => {
    for (const [species, seed] of [[387, 3], [390, 1], [393, 2]] as const) {
      let s: IdleState = createIdleRun({ species }, seed, 4);
      const caught = new Set<number>();
      let ms = 0;
      const lost: string[] = [];
      for (let i = 0; i < 20000 && s.phase !== 'won'; i++) {
        const n = simulateSegment(s, DEFAULT_IDLE_SETTINGS, caught)!;
        ms += n.segment.durationMs;
        for (const d of n.segment.dex) if (d.caught) caught.add(d.species);
        if (process.env.SHOW && n.segment.events.some((e) => e.t === 'whiteout')) lost.push(`${sinnoh(() => areas()[s.area]!.id)} ${Math.max(...s.party.map((m) => m.level))}`);
        s = n.state;
        if (s.phase === 'walking' && s.loop?.kind === 'pace' && Math.max(...s.party.map((m) => m.level)) >= topLevel(s.area)) {
          const r = applyIdleAction(s, { type: 'CONTINUE_RUN' });
          if (r.ok) s = r.state;
        }
      }
      const how = `${species} seed ${seed}: ${s.phase} at ${sinnoh(() => areas()[s.area]!.id)}, ${(ms / 3600000).toFixed(1)} hours, ${s.totals.whiteOuts} white-outs, ${s.totals.battles} battles`;
      if (process.env.SHOW) console.log(how, lost.join(', '), s.party.map((m) => `${m.species}:${m.level}`).join(' '));
      expect(s.phase, how).toBe('won');
      expect(s.badges).toEqual(['Coal', 'Forest', 'Cobble', 'Fen', 'Relic', 'Mine', 'Icicle', 'Beacon']);
      expect(s.bag['master-ball'], how).toBe(1);
      expect(ms / 3600000, how).toBeLessThan(80);
      expect(s.totals.whiteOuts, how).toBeLessThan(60);
    }
  }, 180000);
});

// The places off the main road and Diamond's special encounters (the user's, 2026-12-17: Kanto's, Johto's and Hoenn's
// rules over Diamond's maps; sinnoh_areas.py's `optional`, sinnoh_data.py's EXTRA_SLOTS).
describe("Sinnoh's places off the main road", () => {
  const index = (id: string) => sinnoh(() => areas().findIndex((a) => a.id === id));
  const road = sinnoh(() => areas().filter((a) => !('opens' in a && a.opens)));
  const off = walks.filter((a) => a.opens && !a.legend);
  const legends = walks.filter((a) => a.legend);

  it('follow the road, each opened by a road area (the game\'s after-League places by the Pokémon League)', () => {
    expect(off.length + legends.length).toBe(sinnoh(() => areas().length) - road.length);
    for (const a of [...off, ...legends]) expect(index(a.opens!), a.id).toBeGreaterThanOrEqual(0), expect(index(a.opens!), a.id).toBeLessThan(road.length);
    expect(off.map((a) => [a.id, a.opens])).toEqual([
      ['lake-verity', 'route-201'], ['oreburgh-mine', 'oreburgh-city'], ['oreburgh-gate-b1f', 'oreburgh-gate'], ['valley-windworks', 'route-205'], ['fuego-ironworks', 'route-205'],
      ['old-chateau', 'eterna-forest'], ['wayward-cave', 'route-206'], ['lost-tower', 'route-209'], ['solaceon-ruins', 'solaceon-town'], ['maniac-tunnel', 'route-214'], ['lake-valor', 'route-214'],
      ['great-marsh', 'pastoria-city'], ['trophy-garden', 'route-212'], ['iron-island-rooms', 'iron-island'], ['route-211-east', 'celestic-town'], ['lake-acuity', 'route-216'],
      ['mt-coronet-peak', 'snowpoint-gym'], ['route-219', 'sandgem-town'], ['sendoff-spring', 'pokemon-league'], ['turnback-cave', 'pokemon-league'], ['snowpoint-temple', 'pokemon-league'],
      ['victory-road-back', 'pokemon-league'], ['route-225', 'pokemon-league'], ['stark-mountain', 'pokemon-league'], ['route-228', 'pokemon-league'],
    ]);
  });

  it('walk into every wild table of their maps (land, and water where they surf)', () => {
    const missed: string[] = [];
    for (const a of off)
      for (const map of new Set(a.legs.flatMap((l) => l.maps))) {
        const table = ENCOUNTERS[maps[map]!.encounters];
        const surfs = a.legs.some((l) => l.track.some(([, , , , tile]) => tile[0] === 'w'));
        for (const [kind, letter] of [['land', 'l'], ['water', 'w']] as const) {
          if (!table?.[kind] || (kind === 'water' && !surfs)) continue;
          if (!a.legs.some((l) => l.track.some(([m, , , , tile]) => l.maps[m] === map && tile[0] === letter))) missed.push(`${map} ${kind}`);
        }
      }
    expect(missed).toEqual([]);
  });

  it('put every extra slot on a table some wild grind paces or fishes on', () => {
    const tables = sinnoh(() => new Set(areas().flatMap((_, i) => wildSpots(i).flatMap((s) => (s.fish ? ['oldRod', 'goodRod', 'superRod'] : [s.water ? 'water' : 'land']).map((k) => `${mapView(s.map).encounters}:${k}`)))));
    const extras = Object.entries(ENCOUNTERS).flatMap(([key, t]) => (['land', 'water', 'oldRod', 'goodRod', 'superRod'] as const).filter((k) => t[k]?.extra).map((k) => `${key}:${k}`));
    expect(extras.length).toBe(18);
    for (const e of extras) expect(tables.has(e), e).toBe(true);
  });

  // Diamond's Sinnoh Pokédex (include/constants/sinnoh_dex.h), by national number.
  const SINNOH_DEX = [
    ...[387, 388, 389, 390, 391, 392, 393, 394, 395, 396, 397, 398, 399, 400, 401, 402, 403, 404, 405, 63, 64, 65, 129, 130, 406, 315, 407, 41, 42, 169, 74, 75, 76, 95, 208, 408, 409, 410, 411, 66, 67, 68, 54, 55],
    ...[412, 413, 414, 265, 266, 267, 268, 269, 415, 416, 417, 418, 419, 420, 421, 422, 423, 214, 190, 424, 425, 426, 427, 428, 92, 93, 94, 200, 429, 198, 430, 431, 432, 118, 119, 339, 340, 433, 358, 434, 435],
    ...[307, 308, 436, 437, 77, 78, 438, 185, 439, 122, 440, 113, 242, 173, 35, 36, 441, 172, 25, 26, 163, 164, 442, 443, 444, 445, 446, 143, 201, 447, 448, 194, 195, 278, 279, 203, 449, 450, 298, 183, 184],
    ...[451, 452, 453, 454, 455, 223, 224, 456, 457, 72, 73, 349, 350, 458, 226, 459, 460, 215, 461, 480, 481, 482, 483, 484, 490],
  ];

  it('offer every Sinnoh Pokédex Pokémon but Manaphy: wild, extra slots, fished, the starters, the legendaries, or evolving from one', () => {
    sinnoh(() => {
      expect(new Set(SINNOH_DEX).size).toBe(151);
      const got = new Set<number>(starters());
      areas().forEach((_, i) => {
        for (const spot of wildSpots(i)) {
          const t = generation().encounters[mapView(spot.map).encounters]!;
          // Mt. Coronet B1F's fishing spot is one of Diamond's Feebas tiles (generation.ts's Sinnoh `feebas`).
          if (spot.id === 'MountCoronetB1f:f') got.add(349);
          for (const table of spot.fish ? [t.oldRod, t.goodRod, t.superRod] : [spot.water ? t.water : t.land])
            for (const list of [table?.mons, table?.morning, table?.night, table?.extra, ...Object.values(table?.soulSilver ?? {}).map((d) => d.map(([, ...s]) => s))]) for (const [, , id] of list ?? []) got.add(id);
        }
      });
      const from = new Map(generation().species.flatMap((s) => s.evolutions.map((e) => [e.into, s.id] as const)));
      const had = (id: number): boolean => got.has(id) || (from.has(id) && had(from.get(id)!));
      areas().forEach((_, i) => {
        const legend = legendOf(i);
        if (legend) got.add(legend.species);
      });
      expect(SINNOH_DEX.filter((id) => !had(id)).map((id) => SPECIES[id - 1]!.name)).toEqual(['Manaphy']);
    });
  });

  // Mt. Coronet B1F's spot is one of Diamond's Feebas tiles (the user's, 2026-12-18, as Hoenn's Route 119): half the
  // bites Feebas at 10–20; no other map's.
  it("fishes Feebas at Mt. Coronet B1F's spot half the time, and nowhere else", () => {
    sinnoh(() => {
      const spots = (id: string) => wildSpots(index(id)).filter((s) => s.fish);
      const fished = (area: string, map: string) => {
        const spot = spots(area).find((s) => s.map === map)!;
        expect(spot, map).toBeDefined();
        const base = createIdleRun({ species: 393 }, 7, 4);
        let s: IdleState = { ...base, area: index('snowpoint-city'), phase: 'town', reached: index('snowpoint-city'), badges: ['Coal', 'Forest', 'Cobble', 'Fen', 'Relic', 'Mine'], party: [{ ...base.party[0]!, level: 60 }] };
        const r = applyIdleAction(s, { type: 'GRIND_AT', area: index(area), kind: 'wild', spot: spot.id });
        if (!r.ok) throw new Error(r.error);
        s = r.state;
        const foes: { species: number; level: number }[] = [];
        for (let i = 0; i < 60; i++) {
          const next = simulateSegment(s, { ...DEFAULT_IDLE_SETTINGS, autoGrind: false, autoCatch: 'off' }, new Set())!;
          for (const e of next.segment.events) if (e.t === 'battle') foes.push(e.foes[0]!);
          s = next.state;
        }
        return foes;
      };
      const feebas = fished('route-211', 'MountCoronetB1f').filter((f) => f.species === 349);
      expect(feebas.length).toBeGreaterThan(15);
      expect(feebas.length).toBeLessThan(45);
      for (const f of feebas) expect(f.level >= 10 && f.level <= 20).toBe(true);
      expect(fished('route-218', 'Route218').some((f) => f.species === 349)).toBe(false);
    });
  });

  // The legendaries (the user's, 2026-12-18): from the Beacon Badge, at Diamond's scripts' levels (Mesprit's roaming one),
  // walked up to, meeting nothing on the way, their sprites drawn; not Cresselia, Manaphy or Phione.
  it('put the legendary Pokémon where Diamond has them, at its levels, walked up to', () => {
    expect(legends.map((a) => [a.id, a.legend!.species, a.legend!.level, a.opens])).toEqual([
      ['uxie', 480, 50, 'route-222'], ['mesprit', 481, 50, 'route-222'], ['azelf', 482, 50, 'route-222'],
      ['dialga', 483, 47, 'route-222'], ['palkia', 484, 47, 'route-222'], ['giratina', 487, 70, 'pokemon-league'],
      ['heatran', 485, 70, 'pokemon-league'], ['regigigas', 486, 70, 'pokemon-league'], ['darkrai', 491, 40, 'pokemon-league'],
      ['shaymin', 492, 30, 'pokemon-league'], ['arceus', 493, 80, 'pokemon-league'],
    ]);
    for (const a of legends) {
      const leg = a.legs[0]!;
      expect(leg.track.every(([, , , , tile]) => tile[0] === '.'), a.id).toBe(true);
      const [, x, y] = leg.track.at(-1)!;
      expect(Math.abs(x - a.legend!.x) + Math.abs(y - a.legend!.y), a.id).toBe(1);
      expect(existsSync(new URL(`../../../apps/web/public/overworld/${a.legend!.sprite}.png`, import.meta.url)), a.legend!.sprite).toBe(true);
      expect(sinnoh(() => townMapPlaces().some((p) => p.areas.includes(a.id))), a.id).toBe(true);
    }
  });

  // The user's (2026-12-18): the lake trio, Dialga and Palkia as the story allows (after Spear Pillar, past the Icicle
  // Badge: from Route 222), a battle's end back to the furthest town reached, no road skipped.
  it('open the lake trio, Dialga and Palkia after the Icicle Badge, and send a run back to its furthest town after one', () => {
    sinnoh(() => {
      const base = createIdleRun({ species: 390 }, 4, 4);
      const badges = ['Coal', 'Forest', 'Cobble', 'Fen', 'Relic', 'Mine', 'Icicle'];
      const gym: IdleState = { ...base, area: index('snowpoint-city'), phase: 'town', reached: index('snowpoint-gym'), badges: badges.slice(0, 6) };
      expect(legendError(gym, index('dialga'))).toBe('Win the Icicle Badge first');
      expect(legendError({ ...gym, reached: index('route-222'), badges }, index('heatran'))).toBe('Win the Beacon Badge first');
      const after: IdleState = { ...gym, reached: index('route-222'), badges, party: [{ ...base.party[0]!, level: 100 }] };
      expect(legendError(after, index('dialga'))).toBeNull();
      const r = applyIdleAction(after, { type: 'LEGEND', area: index('uxie') });
      if (!r.ok) throw new Error(r.error);
      let s = r.state;
      const foes: { species: number; level: number }[] = [];
      for (let i = 0; i < 10 && s.phase !== 'town'; i++) {
        const next = simulateSegment(s, DEFAULT_IDLE_SETTINGS, new Set())!;
        for (const e of next.segment.events) if (e.t === 'battle') foes.push(e.foes[0]!);
        s = next.state;
      }
      expect(foes).toEqual([{ species: 480, level: 50 }]);
      expect(s).toMatchObject({ area: index('snowpoint-city'), phase: 'town', reached: index('route-222') });
    });
  });

  it('open the others with the Beacon Badge, and send a run back to the Pokémon League after one', () => {
    sinnoh(() => {
      const base = createIdleRun({ species: 387 }, 4, 4);
      const badges = ['Coal', 'Forest', 'Cobble', 'Fen', 'Relic', 'Mine', 'Icicle', 'Beacon'];
      const sunyshore: IdleState = { ...base, area: index('sunyshore-city'), phase: 'town', reached: index('sunyshore-city'), badges: badges.slice(0, 7) };
      expect(legendError(sunyshore, index('heatran'))).toBe('Win the Beacon Badge first');
      const league: IdleState = { ...base, area: index('pokemon-league'), phase: 'town', reached: index('pokemon-league'), badges, party: [{ ...base.party[0]!, level: 100 }] };
      const r = applyIdleAction(league, { type: 'LEGEND', area: index('shaymin') });
      if (!r.ok) throw new Error(r.error);
      let s = r.state;
      const foes: { species: number; level: number }[] = [];
      for (let i = 0; i < 10 && s.phase !== 'town'; i++) {
        const next = simulateSegment(s, DEFAULT_IDLE_SETTINGS, new Set())!;
        for (const e of next.segment.events) if (e.t === 'battle') foes.push(e.foes[0]!);
        s = next.state;
      }
      expect(foes).toEqual([{ species: 492, level: 30 }]);
      expect(s).toMatchObject({ area: index('pokemon-league'), phase: 'town' });
    });
  });

  // The user's (2026-12-18): Pikachu, Pichu and Mr. Backlot's 8 daily Pokémon, 10% each, at every time of day.
  it('give Trophy Garden its ten Pokémon at 10% each', () => {
    const LAND = [20, 20, 10, 10, 10, 10, 5, 5, 4, 4, 1, 1];
    const t = ENCOUNTERS['TrophyGarden']!.land!;
    expect(t.morning ?? t.night ?? t.soulSilver).toBeUndefined();
    const share = new Map<number, number>();
    for (const [, , id] of t.extra!) share.set(id, (share.get(id) ?? 0) + 5);
    const rest = 100 - 5 * t.extra!.length;
    t.mons.forEach(([, , id], i) => share.set(id, (share.get(id) ?? 0) + (rest * LAND[i]!) / 100));
    expect([...share.keys()].sort((x, y) => x - y)).toEqual([25, 52, 133, 137, 172, 174, 311, 312, 351, 440]);
    for (const [id, p] of share) expect(p, String(id)).toBeCloseTo(10);
  });

  it("meet the extra slots' Pokémon while grinding (the Great Marsh's Croagunk)", () => {
    sinnoh(() => {
      const base = createIdleRun({ species: 390 }, 5, 4);
      const town: IdleState = { ...base, area: index('pastoria-city'), phase: 'town', reached: index('pastoria-city'), badges: ['Coal', 'Forest', 'Cobble'], party: [{ ...base.party[0]!, level: 100 }] };
      const r = applyIdleAction(town, { type: 'GRIND_AT', area: index('great-marsh'), kind: 'wild', spot: 'GreatMarshArea6:l' });
      if (!r.ok) throw new Error(r.error);
      let s = r.state;
      const seen = new Set<number>();
      for (let i = 0; i < 150 && !seen.has(453); i++) {
        const next = simulateSegment(s, { ...DEFAULT_IDLE_SETTINGS, autoCatch: 'off', autoGrind: false }, new Set())!;
        for (const e of next.segment.events) if (e.t === 'battle') e.foes.forEach((f) => seen.add(f.species));
        s = next.state;
      }
      expect(seen.has(453)).toBe(true);
    });
  });
});
