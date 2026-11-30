import { describe, expect, it } from 'vitest';
import { evolutionText, levelEvolution, stoneEvolution } from './evolution.js';
import { generation, IDLE_GENERATIONS, inGeneration } from './generation.js';

// The Pokédex's evolution conditions (the user's, 2026-11-29: listed once a species is caught).
describe("the Pokédex's evolution conditions", () => {
  it('word every evolution of every region, none left as its method or a missing level', () => {
    for (const gen of IDLE_GENERATIONS) {
      inGeneration(gen, () => {
        for (const s of generation().species) {
          for (const e of s.evolutions) {
            const text = evolutionText(s.id, e);
            expect(text, `${gen} ${s.name} into ${e.into}`).not.toBe(e.method);
            expect(text, `${gen} ${s.name} into ${e.into}`).not.toMatch(/\?|undefined/);
          }
        }
      });
    }
  });

  it("say what the run does, never the games' own way (the user's, 2026-11-30)", () => {
    inGeneration(1, () => {
      expect(evolutionText(4, { method: 'level', into: 5, level: 16 })).toBe('Level 16');
      expect(evolutionText(64, { method: 'trade', into: 65 })).toBe('Level 36');
      expect(evolutionText(133, { method: 'item', into: 134, item: 'water-stone' })).toBe('Water Stone');
    });
    inGeneration(2, () => {
      expect(evolutionText(215, { method: 'item_night', into: 461, item: 'razor-claw' })).toBe('Level 35, at night');
      expect(evolutionText(95, { method: 'trade_item', into: 208, item: 'metal-coat' })).toBe('Level 35');
      expect(evolutionText(223, { method: 'other_party_mon', into: 226, with: 223 })).toBe('Levelling up with Remoraid in the party');
      expect(evolutionText(439, { method: 'has_move', into: 122, move: 'mimic' })).toBe('Levelling up knowing Mimic');
    });
  });
});

// Every evolution a run can reach (the user's, 2026-11-30: Slowking and Gorebyss never were, Slowbro and Huntail always
// coming first; Eevee's Leafeon and Glaceon before them): a stone's by its item, every other by levelling some Pokémon of
// the species (any level, gender, time of day, personality and stats).
describe('every evolution', () => {
  it('can happen in a run', () => {
    for (const gen of IDLE_GENERATIONS) {
      inGeneration(gen, () => {
        for (const s of generation().species) {
          const got = new Set<number>();
          for (const e of s.evolutions) if (e.item && stoneEvolution({ species: s.id, gender: e.method === 'stone_female' ? 'female' : 'male' }, e.item) === e.into) got.add(e.into);
          for (let level = 1; level <= 100; level++)
            for (const gender of ['male', 'female'] as const)
              for (const time of ['day', 'night'] as const)
                for (const uid of ['0000', 'zzzz'])
                  for (const ivs of [[31, 31, 0, 0, 0, 0], [31, 0, 31, 0, 0, 0], [0, 0, 0, 0, 0, 0]] as const) {
                    const moves = s.evolutions.flatMap((e) => (e.move ? [e.move] : []));
                    const party = s.evolutions.flatMap((e) => (e.with ? [{ species: e.with }] : []));
                    const into = levelEvolution({ species: s.id, level, gender, uid, ivs: [...ivs], evs: [0, 0, 0, 0, 0, 0], nature: 0, moves }, { time, party });
                    if (into) got.add(into);
                  }
          // Shedinja is left behind by Nincada's evolution (leavesShedinja), not evolved into.
          for (const e of s.evolutions) if (e.method !== 'level_shedinja') expect(got.has(e.into), `${generation().region}: ${s.name} into ${e.into}`).toBe(true);
        }
      });
    }
  });
});
