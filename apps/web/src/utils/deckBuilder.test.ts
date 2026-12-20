import { describe, expect, it } from 'vitest';
import type { CatalogCard } from './cardList';
import { EMPTY_DECK_FILTER, filterForDeck, missingCrafts, rarityUp } from './deckBuilder';

// A plain print, its special holo and its reverse holo, and a card with no other versions.
const card = (id: string, extra: Partial<CatalogCard> = {}) => ({ id, name: 'Pikachu', setId: 'ex1', holo: false, reverseHolo: false, limitedCopies: false, twinOf: null, craftCost: 100, basicEnergy: false, holoEnergy: null, ...extra }) as CatalogCard;
const plain = card('p');
const holo = card('h', { holo: true, limitedCopies: true, twinOf: 'p', craftCost: 500 });
const reverse = card('r', { holo: true, reverseHolo: true, limitedCopies: true, twinOf: 'p', craftCost: 500 });
const other = card('o', { name: 'Raichu' });
const byId = new Map([plain, holo, reverse, other].map((c) => [c.id, c]));
const versions = new Map([['p', ['h', 'r']]]);

describe('Rarity up', () => {
  it('fills the holos gained first, then the reverse holos, then the plain print', () => {
    const pulled = (id: string) => ({ h: 1, r: 2 })[id] ?? 0;
    const out = rarityUp([{ cardId: 'p', quantity: 4 }, { cardId: 'o', quantity: 2 }], byId, versions, () => false, pulled);
    expect(out).toEqual([{ cardId: 'h', quantity: 1 }, { cardId: 'r', quantity: 2 }, { cardId: 'p', quantity: 1 }, { cardId: 'o', quantity: 2 }]);
  });

  it('keeps versions not gained as they were, and changes nothing with none gained', () => {
    const deck = [{ cardId: 'h', quantity: 2 }, { cardId: 'p', quantity: 2 }];
    expect(rarityUp(deck, byId, versions, (c) => c.id === 'p', () => 0)).toEqual(deck);
    expect(rarityUp(deck, byId, versions, () => false, (id) => (id === 'h' ? 3 : 0))).toEqual([{ cardId: 'h', quantity: 3 }, { cardId: 'p', quantity: 1 }]);
  });
});

describe('Rarity up: basic Energy', () => {
  // Fire Energy from Base Set and from Black & White, their holo Energy, and a Water Energy.
  const energy = (id: string, order: number, extra: Partial<CatalogCard> = {}) => card(id, { name: 'Fire Energy', basicEnergy: true, energyType: 'Fire', order, ...extra });
  const style = { key: 'x', label: 'X' } as CatalogCard['holoEnergy'];
  const oldFire = energy('base1-98', 1);
  const newFire = energy('bw1-106', 9);
  const oldHolo = energy('base1-98-holo-a', 1, { holo: true, limitedCopies: true, holoEnergy: style });
  const newHolo = energy('bw1-106-holo-a', 9, { holo: true, limitedCopies: true, holoEnergy: style });
  const newHolo2 = energy('bw1-106-holo-b', 9, { holo: true, limitedCopies: true, holoEnergy: style });
  const water = energy('base1-102', 1, { name: 'Water Energy', energyType: 'Water' });
  const ids = new Map([oldFire, newFire, oldHolo, newHolo, newHolo2, water].map((c) => [c.id, c]));
  const energyVersions = new Map([['energy:Fire', [oldHolo.id, newHolo.id, newHolo2.id]]]);

  it("goes to the holo Energy of its type pulled, any set's, the later packs' first, then the most pulled", () => {
    const pulled = (id: string) => ({ 'base1-98-holo-a': 4, 'bw1-106-holo-a': 1, 'bw1-106-holo-b': 2 })[id] ?? 0;
    const deck = [{ cardId: oldFire.id, quantity: 4 }, { cardId: newFire.id, quantity: 4 }, { cardId: water.id, quantity: 3 }];
    expect(rarityUp(deck, ids, energyVersions, () => false, pulled)).toEqual([
      { cardId: newHolo2.id, quantity: 2 },
      { cardId: newHolo.id, quantity: 1 },
      { cardId: oldHolo.id, quantity: 4 },
      { cardId: oldFire.id, quantity: 1 },
      { cardId: water.id, quantity: 3 },
    ]);
  });

  it('never puts more of a holo Energy already in the deck than were pulled, and a second press changes nothing', () => {
    const pulled = (id: string) => (id === newHolo.id ? 2 : 0);
    const once = rarityUp([{ cardId: newFire.id, quantity: 10 }], ids, energyVersions, () => false, pulled);
    expect(once).toEqual([{ cardId: newHolo.id, quantity: 2 }, { cardId: newFire.id, quantity: 8 }]);
    expect(rarityUp(once, ids, energyVersions, () => false, pulled)).toEqual(once);
  });

  it('changes nothing with no holo Energy pulled', () => {
    const deck = [{ cardId: oldFire.id, quantity: 4 }];
    expect(rarityUp(deck, ids, energyVersions, (c) => c.limitedCopies, () => 0)).toEqual(deck);
  });
});

describe('Craft all', () => {
  it("counts a special holo's missing copies and a locked card once, not the plain print a holo unlocks", () => {
    const deck = [{ cardId: 'h', quantity: 3 }, { cardId: 'p', quantity: 1 }, { cardId: 'o', quantity: 2 }];
    const locked = (c: CatalogCard) => c.id !== 'h';
    expect(missingCrafts(deck, byId, locked, (id) => (id === 'h' ? 1 : 0), () => true)).toEqual({ cards: 3, cost: 1100 });
    expect(missingCrafts(deck, byId, locked, () => 0, (c) => c.id !== 'o')).toEqual({ cards: 3, cost: 1500 });
  });
});

describe('the Holo and Reverse Holo filters', () => {
  const shown = (holoOnly: boolean, reverseHolo: boolean) => filterForDeck([plain, holo, reverse, other], { ...EMPTY_DECK_FILTER, holoOnly, reverseHolo }).map((c) => c.id);
  it('hide reverse holos unless Reverse Holo is on, and each shows only its own', () => {
    expect(shown(false, false)).toEqual(['p', 'h', 'o']);
    expect(shown(true, false)).toEqual(['h']);
    expect(shown(false, true)).toEqual(['r']);
    expect(shown(true, true)).toEqual(['h', 'r']);
  });
});

describe('the search and the ACE SPEC, Stadium and Pokémon Tool filters', () => {
  const trainer = (id: string, name: string, flags: Partial<CatalogCard>) => card(id, { name, kind: 'TRAINER', attacks: [], stadium: false, tool: false, aceSpec: false, ...flags });
  const stadium = trainer('s', 'Ecogym', { stadium: true });
  const tool = trainer('t', 'Float Stone', { tool: true });
  const ace = trainer('a', 'Computer Search', { aceSpec: true });
  const cards = [stadium, tool, ace, other];
  const shown = (patch: Partial<typeof EMPTY_DECK_FILTER>, texts?: Map<string, string>) => filterForDeck(cards, { ...EMPTY_DECK_FILTER, unlocked: false, ...patch }, undefined, undefined, texts).map((c) => c.id);
  it('show only the kinds toggled on, any of them', () => {
    expect(shown({ special: ['stadium'] })).toEqual(['s']);
    expect(shown({ special: ['tool', 'aceSpec'] })).toEqual(['t', 'a']);
    expect(shown({ special: [] })).toEqual(['s', 't', 'a', 'o']);
  });
  it("finds the cards' text once it's loaded, names alone before", () => {
    const texts = new Map([['t', 'the pokemon this card is attached to has no retreat cost.']]);
    expect(shown({ search: 'Retreat Cost' })).toEqual([]);
    expect(shown({ search: 'Retreat Cost' }, texts)).toEqual(['t']);
    expect(shown({ search: 'raichu' }, texts)).toEqual(['o']);
  });
});
