import { describe, expect, it } from 'vitest';
import { evolutionText } from './evolution.js';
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

  it('say what the run does and, where it sets a level, what the games do', () => {
    inGeneration(1, () => {
      expect(evolutionText(4, { method: 'level', into: 5, level: 16 })).toBe('Level 16');
      expect(evolutionText(64, { method: 'trade', into: 65 })).toBe('Level 36 (by trade in the games)');
      expect(evolutionText(133, { method: 'item', into: 134, item: 'water-stone' })).toBe('Water Stone');
    });
    inGeneration(2, () => {
      expect(evolutionText(215, { method: 'item_night', into: 461, item: 'razor-claw' })).toBe('Level 35, at night (holding a Razor Claw in the games)');
      expect(evolutionText(95, { method: 'trade_item', into: 208, item: 'metal-coat' })).toBe('Level 35 (traded holding a Metal Coat in the games)');
      expect(evolutionText(223, { method: 'other_party_mon', into: 226, with: 223 })).toBe('Levelling up with Remoraid in the party');
      expect(evolutionText(439, { method: 'has_move', into: 122, move: 'mimic' })).toBe('Levelling up knowing Mimic');
    });
  });
});
