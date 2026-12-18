import { describe, expect, it } from 'vitest';
import { areas, areaIndex, isTown, mapView } from './areas.js';
import { KANTO_MAPS } from './data/gen1/maps.js';
import { ENCOUNTERS } from './data/gen1/encounters.js';
import { inGeneration } from './generation.js';
import { wildSpots } from './idle.js';
import { habitat, habitatText, townMapGrid, townMapPlaces, townMapArea, townMapAreas, townMapPlaceAt, townMapPlaceOf, zoneLabel } from './town-map.js';

describe('the Town Map', () => {
  it('has a place for every town, route and dungeon, and one for every gym and League room (its town)', () => {
    for (let i = 0; i < areas().length; i++) expect(townMapPlaceOf(i), areas()[i]!.id).not.toBeNull();
    for (const a of areas()) if (a.kind === 'town' || a.kind === 'route' || a.kind === 'dungeon') expect(townMapPlaces().some((p) => p.areas.includes(a.id)), a.id).toBe(true);
  });

  it('keeps its places on the grid, one a cell on each layer', () => {
    const seen = new Set<string>();
    for (const p of townMapPlaces())
      for (const [x, y, layer] of p.cells) {
        expect(x >= 0 && x < townMapGrid().width && y >= 0 && y < townMapGrid().height).toBe(true);
        expect(seen.has(`${x},${y},${layer}`)).toBe(false);
        seen.add(`${x},${y},${layer}`);
      }
  });

  it("has Johto's (the Pokégear's map) with a place for every area, on its grid, one a cell on each layer", () => {
    inGeneration(2, () => {
      for (let i = 0; i < areas().length; i++) expect(townMapPlaceOf(i), areas()[i]!.id).not.toBeNull();
      for (const a of areas()) if (a.kind === 'town' || a.kind === 'route' || a.kind === 'dungeon') expect(townMapPlaces().some((p) => p.areas.includes(a.id)), a.id).toBe(true);
      const seen = new Set<string>();
      for (const p of townMapPlaces())
        for (const [x, y, layer] of p.cells) {
          expect(x >= 0 && x < townMapGrid().width && y >= 0 && y < townMapGrid().height).toBe(true);
          expect(seen.has(`${x},${y},${layer}`)).toBe(false);
          seen.add(`${x},${y},${layer}`);
        }
      expect(townMapPlaceOf(areaIndex('ilex-forest'))!.name).toBe('Ilex Forest');
    });
  });

  it("has Hoenn's (Emerald's Fly map) with a place for every area, on its grid, one a cell on each layer", () => {
    inGeneration(3, () => {
      for (let i = 0; i < areas().length; i++) expect(townMapPlaceOf(i), areas()[i]!.id).not.toBeNull();
      for (const a of areas()) if (a.kind === 'town' || a.kind === 'route' || a.kind === 'dungeon') expect(townMapPlaces().some((p) => p.areas.includes(a.id)), a.id).toBe(true);
      const seen = new Set<string>();
      for (const p of townMapPlaces())
        for (const [x, y, layer] of p.cells) {
          expect(x >= 0 && x < townMapGrid().width && y >= 0 && y < townMapGrid().height).toBe(true);
          expect(seen.has(`${x},${y},${layer}`)).toBe(false);
          seen.add(`${x},${y},${layer}`);
        }
      // Every map an area walks is on a place (its wild tables offered there: the Town Map's spots by section).
      for (const a of areas()) if ('legs' in a) for (const m of a.legs.flatMap((l) => l.maps)) expect(townMapPlaces().some((p) => p.section === mapView(m).section), m).toBe(true);
      expect(townMapPlaceAt(0, 8)?.name).toBe('PETALBURG WOODS');
      expect(townMapPlaceAt(7, 2)?.name).toBe('JAGGED PASS');
      expect(townMapPlaces().find((p) => p.section === 'littleroot_town')?.areas).toEqual(['route-101']);
      // The places off the main road (issue #226's 'Later' list): under the sea on its route's first cell only, the Magma
      // Hideout beside Fiery Path's and Jagged Pass's cells, Terra Cave's and Marine Cave's legendaries on their routes'.
      expect(townMapPlaceAt(20, 3)?.name).toBe('UNDERWATER');
      expect(townMapPlaceAt(21, 4)?.name).toBe('ROUTE 124');
      expect(townMapPlaceAt(6, 2)?.name).toBe('MAGMA HIDEOUT');
      expect(townMapPlaces().find((p) => p.section === 'route_114')?.areas).toEqual(['route-114', 'groudon']);
      expect(townMapPlaces().find((p) => p.section === 'route_127')?.areas).toEqual(['route-128', 'kyogre']);
      expect(townMapPlaces().find((p) => p.section === 'southern_island')?.areas).toEqual(['latias', 'latios']);
    });
  });

  it("has Sinnoh's (Diamond's Town Map) with a place for every area, on its grid, one a cell on each layer", () => {
    inGeneration(4, () => {
      for (let i = 0; i < areas().length; i++) expect(townMapPlaceOf(i), areas()[i]!.id).not.toBeNull();
      for (const a of areas()) if (a.kind === 'town' || a.kind === 'route' || a.kind === 'dungeon') expect(townMapPlaces().some((p) => p.areas.includes(a.id)), a.id).toBe(true);
      const seen = new Set<string>();
      for (const p of townMapPlaces())
        for (const [x, y, layer] of p.cells) {
          expect(x >= 0 && x < townMapGrid().width && y >= 0 && y < townMapGrid().height).toBe(true);
          expect(seen.has(`${x},${y},${layer}`), `${p.name} (${x}, ${y})`).toBe(false);
          seen.add(`${x},${y},${layer}`);
        }
      // Every map an area walks is on a place (its wild tables offered there: the Town Map's spots by section).
      for (const a of areas()) if ('legs' in a) for (const m of a.legs.flatMap((l) => l.maps)) expect(townMapPlaces().some((p) => p.section === mapView(m).section), m).toBe(true);
    });
  });

  it("finds a dungeon over its route's cell first, and a town's latest visit reached", () => {
    expect(townMapPlaceAt(9, 3)?.name).toBe('MT. MOON');
    expect(townMapPlaceAt(10, 3)?.name).toBe('ROUTE 4');
    expect(townMapPlaceAt(0, 0)).toBeNull();
    const viridian = townMapPlaces().find((p) => p.section === 'viridian_city')!;
    expect(townMapArea(viridian, areaIndex('pewter-city'), [])).toBe(areaIndex('viridian-city'));
    expect(townMapArea(viridian, areaIndex('viridian-gym'), [])).toBe(areaIndex('viridian-city-gym'));
    expect(townMapArea(townMapPlaces().find((p) => p.section === 'cerulean_city')!, areaIndex('pewter-city'), [])).toBeNull();
  });

  it('puts the places off the main road on their cells: a dungeon over its town, Route 21 with its tall grass', () => {
    expect(townMapPlaceAt(18, 6)?.name).toBe('POKéMON TOWER');
    expect(townMapPlaces().find((p) => p.cells.some(([x, y, l]) => x === 18 && y === 6 && l === 'map'))?.name).toBe('LAVENDER TOWN');
    const route21 = townMapPlaces().find((p) => p.section === 'route_21')!;
    expect(townMapArea(route21, areaIndex('route-21'), [])).toBe(areaIndex('route-21'));
    expect(townMapAreas(route21, areaIndex('route-21'), [])).toEqual([areaIndex('route-21'), areaIndex('route-21-grass')]);
    expect(townMapAreas(route21, areaIndex('cinnabar-island'), [])).toEqual([]);
  });

  it("puts the run on its own map's place (Route 17 of Routes 16, 17 and 18), Pallet Town's on Route 1's first leg", () => {
    expect(townMapPlaceOf(areaIndex('route-16'), 'Route17')?.name).toBe('ROUTE 17');
    expect(townMapPlaceOf(areaIndex('route-16'))?.name).toBe('ROUTE 16');
    expect(townMapPlaces().find((p) => p.section === 'pallet_town')?.areas).toEqual(['route-1']);
    expect(mapView('Route17').section).toBe('route_17');
  });

  it("offers every route place its own grass and fishing (the user's: each route's on its own place), but Route 4's fishing (surfed water)", () => {
    const spots = areas().flatMap((a, i) => (isTown(a) ? [] : wildSpots(i)));
    const missing: string[] = [];
    for (const place of townMapPlaces().filter((p) => p.section.startsWith('route_'))) {
      const maps = Object.entries(KANTO_MAPS).filter(([, m]) => m.section === place.section);
      for (const [kind, letter] of [['land', 'l'], ['fishing', 'f']] as const)
        if (maps.some(([, m]) => ENCOUNTERS[m.encounters]?.[kind]) && !spots.some((s) => s.id.endsWith(`:${letter}`) && mapView(s.map).section === place.section)) missing.push(`${place.name} ${kind}`);
    }
    expect(missing).toEqual(['ROUTE 4 fishing']);
  });

  it("shows a species' habitat: the places its wild tables and legendary Pokémon are on, by region", () => {
    const names = (species: number) => habitat(species).map((p) => p.name);
    expect(names(25)).toEqual(expect.arrayContaining(['VIRIDIAN FOREST', 'POWER PLANT']));
    expect(names(92)).toEqual(['POKéMON TOWER']);
    expect(names(144)).toEqual(['SEAFOAM ISLANDS']);
    expect(names(151)).toEqual([]);
    expect(inGeneration(2, () => habitat(163).map((p) => p.name))).toContain('Route 29');
  });

  it("writes a habitat's places with the zones it's in where a place has several (the user's)", () => {
    expect(habitatText(113)).toEqual(['SAFARI ZONE: Center, North']);
    expect(habitatText(92)).toEqual(['POKéMON TOWER: 3F, 4F, 5F, 6F']);
    expect(habitatText(25)).toContain('VIRIDIAN FOREST');
    // Only the tables a grind reaches: Mt. Moon's B2F, which no track walks, left out (the user's).
    expect(habitatText(35).find((t) => t.startsWith('MT. MOON'))).not.toContain('B2F');
    expect(inGeneration(2, () => habitatText(220))).toEqual(['Ice Path: 1F, B1F, B2F, B3F']);
    expect(zoneLabel('MeteorFalls_B1F_1R', 'METEOR FALLS')).toBe('B1F 1R');
    expect(zoneLabel('ShoalCave_LowTideIceRoom', 'SHOAL CAVE')).toBe('Low Tide Ice Room');
    expect(zoneLabel('MountSilverCave2f', 'Mt. Silver')).toBe('Cave 2F');
    expect(zoneLabel('RuinsOfAlph', 'Ruins of Alph')).toBe('Outside');
  });

  it("finds Johto's Pokémon off the main road (the user's, 2026-11-29: Larvitar on Mt. Silver)", () => {
    inGeneration(2, () => {
      expect(habitat(246).map((p) => p.name)).toEqual(['Mt. Silver']);
      expect(habitatText(201)).toEqual(['Ruins of Alph: Underground Hall']);
      expect(habitat(147).map((p) => p.name)).toEqual(['Blackthorn City']);
      expect(habitat(227).map((p) => p.name)).toContain('Route 45');
    });
  });

  it("finds Sinnoh's Pokémon off the main road and in its extra slots (the user's, 2026-12-17)", () => {
    inGeneration(4, () => {
      expect(habitatText(443)).toEqual(['Wayward Cave: B1F']);
      expect(habitatText(479)).toEqual(['Old Chateau: 2F Room 2']);
      expect(habitatText(349)).toEqual(['Mt. Coronet: B1F']);
      expect(habitat(453).map((p) => p.name)).toEqual(['Great Marsh']);
      expect(habitat(133).map((p) => p.name)).toEqual(['Trophy Garden']);
    });
  });
});
