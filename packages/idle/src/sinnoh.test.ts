import { rngFrom } from '@poke-tcg/campaign';
import { describe, expect, it } from 'vitest';
import { areaById, areas, isTown, type TownArea, type WalkArea } from './areas.js';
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
import { applyIdleAction, catchUp, createIdleRun, DEFAULT_IDLE_SETTINGS, simulateSegment, storeStock, tmShopOpen, type IdleState } from './idle.js';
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

  it("go from Route 201 to Cynthia in the game's order, the League's rooms last", () => {
    const ids = sinnoh(() => areas().map((a) => a.id));
    expect(ids[0]).toBe('route-201');
    expect(ids.slice(-6)).toEqual(['pokemon-league', 'aaron', 'bertha', 'flint', 'lucian', 'cynthia']);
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
