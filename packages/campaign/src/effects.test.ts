// The engine's effect tables checked against the TCGdex snapshot the other way round from ex.test.ts and ecard.test.ts:
// every card id they name is a card in the snapshot (or a hand-made one), and every attack name an attack of that card,
// so a renamed or mistyped key can't leave an effect that never applies.
import { effectIds } from '@poke-tcg/game-engine';
import { describe, expect, it } from 'vitest';
import { catalogDef } from './test-pool.js';

/**
 * Attack names the tables keep under TCGdex's own spelling as well as the printed one, for a database seeded before the
 * seed's fixes (tcgdex-fixes.ts, which the test pool applies too): Expedition Caterpie's, Aquapolis Smeargle's, EX
 * FireRed & LeafGreen Electrode ex's, Legendary Collection's two misspelt ones and Cosmic Eclipse's rainbow and
 * gold Vileplume-GX's. Each must still be missing from its card (take it out with its alias in the engine's table).
 */
const KNOWN: Record<string, string[]> = {
  'ecard1-96': ['Entagling Thread'],
  'ecard2-109': ['Doublslap'],
  'ex6-107': ['Crash and Burn'],
  'lc-14': ['Pin Missle'],
  'lc-78': ['Minimized'],
  'sm12-211': ['Allergy Explosion-GX'],
  'sm12-250': ['Allergy Explosion-GX'],
};

const has = (id: string) => {
  try {
    catalogDef(id);
    return true;
  } catch {
    return false;
  }
};

describe('the effect tables', () => {
  const ids = effectIds();

  it('name only cards in the snapshot (attacks, powers, Trainers and special Energy)', () => {
    const named = [...Object.keys(ids.attacks), ...ids.powers, ...ids.trainers, ...ids.energy];
    expect(named.length).toBeGreaterThan(1000);
    expect([...new Set(named)].filter((id) => !has(id))).toEqual([]);
  });

  it("give attack effects only to attacks the card has (TCGdex's spellings kept aside; a Technical Machine's or Stadium's attack is the Trainer card's own)", () => {
    const orphans: string[] = [];
    let trainers = 0;
    for (const [id, names] of Object.entries(ids.attacks)) {
      if (!has(id)) continue;
      const def = catalogDef(id);
      if (def.kind !== 'pokemon') {
        trainers++;
        continue;
      }
      const printed = def.attacks.map((a) => a.name);
      const allowed = KNOWN[id] ?? [];
      for (const name of names) if (!printed.includes(name) && !allowed.includes(name)) orphans.push(`${id} ${name} (has ${printed.join(', ') || 'no attacks'})`);
    }
    expect(orphans).toEqual([]);
    // Each of TCGdex's spellings kept is still in the table and still not the card's.
    for (const [id, names] of Object.entries(KNOWN)) for (const name of names) {
      expect(ids.attacks[id], `${id} ${name}`).toContain(name);
      expect(catalogDef(id).kind === 'pokemon' && (catalogDef(id) as { attacks: { name: string }[] }).attacks.map((a) => a.name), `${id} ${name}`).not.toContain(name);
    }
    // The Technical Machines and the Stadiums with an attack (Fire Cube 01, Holon Lake…).
    expect(trainers).toBeGreaterThan(10);
  });
});
