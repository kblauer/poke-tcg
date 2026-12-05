import { describe, expect, it } from 'vitest';
import { foldText, legendHalves, matchesSearch } from './cardList';

const card = (name: string, attacks: (string | null)[] = [], stadium = false) => ({ name, attacks, stadium }) as Parameters<typeof matchesSearch>[0];

describe('the card search', () => {
  it('finds a name or an attack, lower-cased and with accents dropped', () => {
    const flareon = card('Flareon', ['Quick Attack', 'Flamethrower']);
    expect(matchesSearch(flareon, foldText('flare'))).toBe(true);
    expect(matchesSearch(flareon, foldText('FLAMETHROWER'))).toBe(true);
    expect(matchesSearch(card('Pokémon Center'), foldText('pokemon'))).toBe(true);
    expect(matchesSearch(card('Poke Ball'), foldText('poké'))).toBe(true);
    expect(matchesSearch(flareon, foldText('surf'))).toBe(false);
  });

  it('never matches across a name and an attack, and finds Stadiums', () => {
    expect(matchesSearch(card('Flareon', ['Quick Attack']), 'flareonquick')).toBe(false);
    expect(matchesSearch(card('Flareon', [null, 'Bite']), 'bite')).toBe(true);
    expect(matchesSearch(card('Ecogym', [], true), 'stad')).toBe(true);
    expect(matchesSearch(card('Ecogym', [], true), 'st')).toBe(false);
  });

  it('gives the same answers the second time (the folded text is kept)', () => {
    const c = card('Mr. Mime', ['Meditate']);
    expect(matchesSearch(c, 'mime')).toBe(true);
    expect(matchesSearch(c, 'mime')).toBe(true);
    expect(matchesSearch(c, 'meditate')).toBe(true);
  });
});

describe('legendHalves', () => {
  const card = (id: string, name: string) => ({ id, name });
  const byId = new Map([card('hgss1-112', 'Ho-Oh LEGEND'), card('hgss1-113', 'Lugia LEGEND'), card('hgss1-114', 'Lugia LEGEND'), card('hgss1-115', 'Lugia')].map((c) => [c.id, c]));
  it("pairs a LEGEND half with its set's other half, the lower number on the left", () => {
    expect(legendHalves(byId.get('hgss1-114')!, byId)?.map((c) => c.id)).toEqual(['hgss1-113', 'hgss1-114']);
    expect(legendHalves(byId.get('hgss1-113')!, byId)?.map((c) => c.id)).toEqual(['hgss1-113', 'hgss1-114']);
  });
  it('has none for other cards, a half alone or no catalog', () => {
    expect(legendHalves(byId.get('hgss1-115')!, byId)).toBeNull();
    expect(legendHalves(byId.get('hgss1-112')!, byId)).toBeNull();
    expect(legendHalves(byId.get('hgss1-113')!, null)).toBeNull();
  });
});
