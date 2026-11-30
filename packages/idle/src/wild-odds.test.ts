import { describe, expect, it } from 'vitest';
import { EXTRA_PERCENT } from './encounters-emerald.js';
import { generation, inGeneration } from './generation.js';
import { MIN_ENCOUNTER_PERCENT, slotWeights } from './wild-odds.js';

const LAND = [20, 20, 10, 10, 10, 10, 5, 5, 4, 4, 1, 1];
const WATER = [60, 30, 5, 4, 1];
const SUPER_ROD = [40, 40, 15, 4, 1];
const sum = (a: number[]) => a.reduce((x, y) => x + y, 0);
/** Each Pokémon's share of the slots' encounters over the variants (met evenly). */
const shares = (odds: number[], variants: number[][], extra = 0) => {
  const w = slotWeights(odds, variants, extra);
  const out = new Map<number, number>();
  variants.forEach((ids, v) => ids.forEach((id, i) => out.set(id, (out.get(id) ?? 0) + w[v]![i]! / variants.length)));
  return out;
};

describe('the wild slots\' floor (the user\'s, 2026-11-30: no Pokémon under 5%)', () => {
  it("gives Route 38's Snubbull 5% of its encounters, Chansey's extra slot first, the most common Pokémon paying for it", () => {
    inGeneration(2, () => {
      const r38 = generation().encounters.R38!.land!;
      const ids = r38.mons.map((s) => s[2]);
      const extra = EXTRA_PERCENT * r38.extra!.length;
      const s = shares(LAND, [ids], extra);
      expect(s.get(209)! * (100 - extra)).toBeCloseTo(MIN_ENCOUNTER_PERCENT);
      expect(s.get(128)! * (100 - extra)).toBeCloseTo(MIN_ENCOUNTER_PERCENT);
      // Rattata's and Raticate's 30% each lose some; the weights still a whole.
      expect(s.get(19)!).toBeLessThan(0.3);
      expect(sum(slotWeights(LAND, [ids], extra)[0]!)).toBeCloseTo(1);
    });
  });

  it("leaves a table with none under the floor as the game's odds", () => {
    const ids = [1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 4, 5];
    expect(slotWeights(LAND, [ids])[0]!.map((w) => w * 100)).toEqual(LAND.map((o) => expect.closeTo(o, 9)));
  });

  it("counts both versions: a Pokémon only in SoulSilver's slots gets twice the floor there, 5% over both", () => {
    const hg = [1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 7];
    const ss = [1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 8];
    const s = shares(LAND, [hg, ss]);
    for (const id of [6, 7, 8]) expect(s.get(id)!).toBeCloseTo(0.05);
  });

  it("raises every Pokémon of every region's tables to the floor (land, water, rods; FireRed's and HGSS's both versions)", () => {
    for (const gen of [1, 2, 3] as const) {
      inGeneration(gen, () => {
        for (const [name, t] of Object.entries(generation().encounters)) {
          const tables: [string, number[], number[][], number][] = [];
          const extra = (k: 'land' | 'water') => EXTRA_PERCENT * (t[k]?.extra?.length ?? 0);
          if (t.land) tables.push(['land', LAND, [t.land.mons.map((m) => m[2])], extra('land')]);
          if (t.water) tables.push(['water', WATER, [t.water.mons.map((m) => m[2])], extra('water')]);
          if (t.superRod) tables.push(['superRod', [40, 30, 15, 10, 5], [t.superRod.mons.map((m) => m[2])], 0]);
          if (t.fishing) tables.push(['fishing', SUPER_ROD, [t.fishing.mons.slice(5).map((m) => m[2])], 0]);
          for (const [kind, odds, variants, x] of tables) {
            for (const [id, s] of shares(odds, variants, x)) expect(s * (100 - x), `gen ${gen} ${name} ${kind}: #${id}`).toBeGreaterThan(MIN_ENCOUNTER_PERCENT - 1e-6);
          }
        }
      });
    }
  });
});
