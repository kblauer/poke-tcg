import { describe, expect, it } from 'vitest';
import { generationRules } from './run-types.js';
import { catalogDef } from './test-pool.js';

// Generation 6's cards as the catalog makes them (README: Generation 6): Mega Evolutions, Pokémon BREAK and Ancient Traits,
// and the XY era's first-turn rule for Gen 6's games.
describe('Generation 6 cards', () => {
  it('a Mega Evolution is a Pokémon-EX evolving from its Pokémon-EX, the names as printed', () => {
    expect(catalogDef('xy1-2')).toMatchObject({ name: 'M Venusaur-EX', stage: 'mega', evolvesFrom: 'Venusaur-EX', pokemonEX: true });
    expect(catalogDef('xy1-1')).toMatchObject({ name: 'Venusaur-EX', stage: 'basic', pokemonEX: true });
  });

  it('a Primal Reversion is a Mega Evolution, with its Ancient Trait and no power (Primal Kyogre-EX: α Growth, Primal Groudon-EX: Ω Barrier)', () => {
    expect(catalogDef('xy5-55')).toMatchObject({ name: 'Primal Kyogre-EX', stage: 'mega', evolvesFrom: 'Kyogre-EX', pokemonEX: true, trait: 'alphaGrowth', power: null });
    expect(catalogDef('xy5-86')).toMatchObject({ name: 'Primal Groudon-EX', stage: 'mega', trait: 'omegaBarrier' });
  });

  it('a Pokémon BREAK evolves from its Pokémon of any Stage', () => {
    expect(catalogDef('xyp-XY134')).toMatchObject({ name: 'Empoleon BREAK', stage: 'break', evolvesFrom: 'Empoleon' });
  });

  it("Gen 6's games play by the XY era's first turn; older generations' don't", () => {
    expect(generationRules(6).map((r) => r.kind)).toEqual(['xyFirstTurn']);
    expect(generationRules(5)).toEqual([]);
  });
});
