import { describe, expect, it } from 'vitest';
import { holoAttributes } from './holo';

const card = { id: 'base1-4', name: 'Charizard', kind: 'POKEMON', stage: 'Stage2', type: 'Fire', rarity: 'Rare', holo: true };

describe('holoAttributes', () => {
  it('a holo rare Pokémon: rare holo, its stage as the subtype, the set and number from its id, the WOTC era, the galaxy foil in its art window', () => {
    const attrs = holoAttributes(card);
    expect(attrs).toMatchObject({ types: 'fire', rarity: 'rare holo', supertype: 'pokémon', subtypes: 'stage 2', set: 'base1', number: '4', era: 'wotc', pokemonEx: false, trainerGallery: false, holoEnergy: false });
    // Galaxy foil in the art window (`galaxy` on a holo, Gen 1's and Gen 2's holo Pokémon), with the card's mask; not for a plain holo or a holo Energy.
    expect([attrs.galaxyArt, attrs.mask]).toEqual([false, null]);
    const galaxy = holoAttributes({ ...card, galaxy: true });
    expect([galaxy.galaxyArt, galaxy.mask]).toEqual([true, '/holo-masks/base1-4.png']);
    expect(holoAttributes({ ...card, galaxy: true, holo: false }).galaxyArt).toBe(false);
  });

  it('a plain card takes its printed rarity, a galaxy foil is "rare holo cosmos", a reverse holo keeps its card’s number', () => {
    expect(holoAttributes({ ...card, holo: false, rarity: 'Uncommon' }).rarity).toBe('uncommon');
    expect(holoAttributes({ ...card, rarity: null, holo: false }).rarity).toBe('common');
    expect(holoAttributes({ ...card, galaxy: true }).rarity).toBe('rare holo cosmos');
    const reverse = holoAttributes({ ...card, id: 'ex1-10-reverse', reverseHolo: true });
    expect([reverse.rarity, reverse.set, reverse.number, reverse.era]).toEqual(['reverse holo', 'ex1', '10', 'ex']);
  });

  it("a holo Energy's style covers the card: its own rarity, supertype and subtypes, the Energy card's id", () => {
    const attrs = holoAttributes({ id: 'base1-98-holo-cosmos', name: 'Fire Energy', kind: 'ENERGY', stage: null, type: 'Fire', holoEnergy: { rarity: 'rare holo cosmos', supertype: 'energy', subtypes: 'basic' } });
    expect(attrs).toMatchObject({ rarity: 'rare holo cosmos', supertype: 'energy', subtypes: 'basic', set: 'base1', number: '98', holoEnergy: true });
  });

  it('Trainers have the item shape, Babies the basic one, and Pokémon-ex and the e-Card era are flagged', () => {
    expect(holoAttributes({ id: 'base1-91', name: 'Bill', kind: 'TRAINER', stage: null, type: null })).toMatchObject({ supertype: 'trainer', subtypes: 'item', types: '' });
    expect(holoAttributes({ ...card, id: 'neo1-12', stage: 'Baby' }).subtypes).toBe('basic');
    expect(holoAttributes({ ...card, id: 'ex1-100', name: 'Charizard ex' })).toMatchObject({ pokemonEx: true, era: 'ex' });
    expect(holoAttributes({ ...card, id: 'ecard2-1' }).era).toBe('ecard');
    // Generation 4's and 5's layouts (wotc.css).
    expect(['dp1-1', 'pl2-5', 'dpp-DP54', 'hgss1-5', 'col1-2', 'hgssp-HGSS01', 'bw1-12', 'dv1-1', 'base1-4'].map((id) => holoAttributes({ ...card, id }).era)).toEqual(['dp', 'dp', 'dp', 'hgss', 'hgss', 'hgss', 'bw', 'bw', 'wotc']);
    expect(holoAttributes({ ...card, id: 'bw4-5', name: 'Shaymin-EX' }).pokemonEX).toBe(true);
    // Black & White's full art and secret rare prints and the Radiant Collection: foil across the whole card.
    expect(['bw1-114', 'bw1-115', 'bw3-101', 'bw9-122', 'bw11-RC1', 'bw1-112', 'bw11-113', 'dv1-1', 'hgss1-5'].map((id) => holoAttributes({ ...card, id }).fullCard)).toEqual([true, true, true, true, true, false, false, false, false]);
  });
});
