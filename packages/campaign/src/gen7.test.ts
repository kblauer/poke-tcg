import { isGXAttack, prizesFor } from '@poke-tcg/game-engine';
import { describe, expect, it } from 'vitest';
import { generationRules } from './run-types.js';
import { catalogDef } from './test-pool.js';

// Generation 7's cards as the catalog makes them (README: Generation 7): Pokémon-GX (never Pokémon-EX or -ex), TAG TEAMs,
// Prism Star cards and Ultra Beasts, the GX attacks by name, and the XY era's first-turn rule for Gen 7's games.
describe('Generation 7 cards', () => {
  it('a Pokémon-GX is a kind of its own, 2 Prize cards, with its GX attack', () => {
    const decidueye = catalogDef('sm1-12');
    expect(decidueye).toMatchObject({ name: 'Decidueye-GX', pokemonGX: true });
    expect(decidueye).not.toHaveProperty('pokemonEX');
    expect(decidueye).not.toHaveProperty('ex');
    expect(prizesFor(decidueye)).toBe(2);
    expect(decidueye.kind === 'pokemon' && decidueye.attacks.filter(isGXAttack).map((a) => a.name)).toEqual(['Hollow Hunt-GX']);
  });

  it('a TAG TEAM is a Pokémon-GX worth 3 Prize cards', () => {
    expect(catalogDef('sm9-33')).toMatchObject({ name: 'Pikachu & Zekrom-GX', pokemonGX: true, tagTeam: true });
    expect(prizesFor(catalogDef('sm9-33'))).toBe(3);
  });

  it('Prism Star cards of every kind are marked; Ultra Beasts too, GX or not', () => {
    for (const card of ['sm5-62', 'sm5-120', 'sm5-136']) expect(catalogDef(card), card).toMatchObject({ prismStar: true });
    expect(catalogDef('sm4-57')).toMatchObject({ name: 'Buzzwole-GX', ultraBeast: true });
    expect(catalogDef('sm6-77')).toMatchObject({ name: 'Buzzwole', ultraBeast: true });
    expect(catalogDef('sm1-12')).not.toHaveProperty('ultraBeast');
  });

  it("Gen 7's games play by the XY era's first turn", () => {
    expect(generationRules(7).map((r) => r.kind)).toEqual(['xyFirstTurn']);
  });
});
