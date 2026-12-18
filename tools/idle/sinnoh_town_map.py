"""Makes the Idle Adventure's Sinnoh Town Map (README: Idle Adventure, Town Map) from a checkout of the pret/pokediamond
decompilation: Diamond's Town Map app's top screen (files/graphic/tmap_gra, its files named by pokeplatinum's
town_map_graphics.order).

- The picture: apps/web/public/idle/gen4/town-map/sinnoh.png, the region (22.NSCR) with its roads and towns (24.NSCR) over
  it, in 19.NCGR's tiles and 0.NCLR, cut to the map inside its frame, above its bar (CROP).
- The towns and cities over it: the Fly destinations' blocks (16.NCGR's cells, 17.NCER, one a shape) as the map draws
  them once reached, a town's in 2.NCLR's palette 6 (blue), a city's (and the Battleground's, Pal Park's, Victory Road's
  and the Pokémon League's) in its palette 7 (red), at FLY (pokeplatinum's fly_locations.c's sFlyLocations: Platinum's
  table, Diamond's places).
- The player's icons: 10.NCGR's cells (11.NCER) 0 and 1 in 2.NCLR: lucas.png and dawn.png, 16x16.
- packages/idle/src/data/gen4/town-map.ts: the places, each a map section (maps.ts's `section`) with its name
  (narc_0382.gmm's line of that section), its cells and the run's areas there (as johto_town_map.py's). A cell is one of
  the overworld matrix's (matrix 0, 32x32 tiles), drawn TOWN_MAP_GRID_SPACING (7px) apart, its centre at (25, -34) on the
  screen for (0, 0) (pokeplatinum's include/applications/town_map/defs.h). A cave's, with no cell of its own there, is on
  the 'dungeon' layer at the cells its doors are on, or, further in (the Great Marsh, Trophy Garden, the Old Chateau), at
  the overworld's doors its way starts from.

Usage: python tools/idle/sinnoh_town_map.py <pokediamond checkout>. Needs Pillow; run after sinnoh_areas.py."""
import html, json, os, re, subprocess, sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
sys.path.insert(0, os.path.join(HERE, '..', 'extras'))
import nitro  # noqa: E402
import sinnoh_maps as sm  # noqa: E402

SRC = os.path.abspath(sys.argv[1])
ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))
OUT_TS = os.path.join(ROOT, 'packages', 'idle', 'src', 'data', 'gen4', 'town-map.ts')
OUT_PNG = os.path.join(ROOT, 'apps', 'web', 'public', 'idle', 'gen4', 'town-map')
CROP = (20, 0, 236, 168)  # Less the screen's white edges.
CELL, X0, Y0 = 7, 25, -34
GRID_W = GRID_H = 30
# Mt. Coronet, where the map draws it (it's inside the mountain, no cells of the overworld's: its doors are on the routes').
# The Fly destinations' blocks: (shape, red, x, y), the x and y (TOWN_MAP_GRID_SPACING * cell + offset) before the grid's
# (X0, Y0); shapes 0 1x1, 1 tall, 2 2x2, 3 and 4 L-shaped, 5 wide, 6 small (fly_locations.c's TownMapFlyLocationShape).
FLY = {
    'twinleaf-town': (0, 0, 21, 189), 'sandgem-town': (0, 0, 35, 182), 'floaroma-town': (1, 0, 35, 136),
    'solaceon-town': (5, 0, 122, 140), 'celestic-town': (0, 0, 98, 112), 'survival-area': (0, 0, 140, 70),
    'resort-area': (0, 0, 175, 98), 'jubilife-city': (2, 1, 31, 164), 'canalave-city': (1, 1, 7, 157),
    'oreburgh-city': (4, 1, 60, 164), 'eterna-city': (3, 1, 66, 115), 'hearthome-city': (2, 1, 101, 150),
    'pastoria-city': (2, 1, 129, 178), 'veilstone-city': (2, 1, 150, 129), 'sunyshore-city': (2, 1, 185, 164),
    'snowpoint-city': (1, 1, 77, 45), 'fight-area': (5, 1, 137, 91), 'pal-park': (6, 1, 63, 196),
    'victory-road': (6, 1, 182, 126), 'pokemon-league': (0, 1, 182, 119),
}
DRAWN = {'mt-coronet': [(12, y, 'map') for y in range(12, 19)] + [(11, y, 'map') for y in range(19, 23)]}


def gfx(n, ext):
    return open(os.path.join(SRC, 'files', 'graphic', 'tmap_gra', f'narc_{n:04d}.{ext}'), 'rb').read()


def quote(text):
    return "'" + text.replace('\\', '\\\\').replace("'", "\\'") + "'"


def areas():
    """SINNOH_AREAS as the idle package has them: id, kind, opens and the sections of the maps each walks or stands on."""
    script = ("import {SINNOH_AREAS} from './src/data/gen4/areas.ts'; import {SINNOH_MAPS} from './src/data/gen4/maps.ts'; "
              "console.log(JSON.stringify(SINNOH_AREAS.map((a) => ({id: a.id, kind: a.kind, opens: 'opens' in a ? a.opens : null, "
              "sections: ('legs' in a ? [...new Set(a.legs.flatMap((l) => l.maps))] : [a.map]).map((m) => SINNOH_MAPS[m].section)}))))")
    return json.loads(subprocess.run(['npx', 'tsx', '-e', script], cwd=os.path.join(ROOT, 'packages', 'idle'), capture_output=True, text=True, shell=os.name == 'nt', check=True).stdout.strip().splitlines()[-1])


def pictures():
    os.makedirs(OUT_PNG, exist_ok=True)
    pal, tiles = nitro.nclr(gfx(0, 'NCLR')), nitro.ncgr(gfx(19, 'NCGR'))
    im = nitro.draw_screen(nitro.nscr(gfx(22, 'NSCR')), tiles, pal)
    im.alpha_composite(nitro.draw_screen(nitro.nscr(gfx(24, 'NSCR')), tiles, pal))
    # 2.NCLR's header gives one palette, but the block holds all 15 (the blocks' are 5, 6 and 7): read it whole.
    block = nitro.blocks(nitro.unpack(gfx(2, 'NCLR')))['TTLP']
    sprites = [nitro.rgb555(int.from_bytes(block[i:i + 2], 'little')) for i in range(16, len(block) - 1, 2)]
    cells, blocks = nitro.ncer(gfx(17, 'NCER')), nitro.ncgr(gfx(16, 'NCGR'))
    for shape, red, x, y in FLY.values():
        block_im, (ox, oy) = nitro.draw_cell(cells, shape, blocks, sprites, explicit=6 + red)
        im.alpha_composite(block_im, (x + X0 - ox, y + Y0 - oy))
    im.crop(CROP).save(os.path.join(OUT_PNG, 'sinnoh.png'))
    cells, tiles, pal = nitro.ncer(gfx(11, 'NCER')), nitro.ncgr(gfx(10, 'NCGR')), nitro.nclr(gfx(2, 'NCLR'))
    for c, name in enumerate(('lucas', 'dawn')):
        nitro.draw_cell(cells, c, tiles, pal, explicit=0)[0].save(os.path.join(OUT_PNG, name + '.png'))


def main():
    pictures()
    j = sm.Sinnoh(SRC)
    numbers = {sm.key(c, 'MAPSEC_'): int(n) for c, n in re.findall(r'#define\s+(MAPSEC_\w+)\s+(\d+)', j.read('include/constants/map_sections.h'))}
    names = {int(n): html.unescape(t) for n, t in re.findall(r'<row id="[^"]*?(\d+)" index="\d+">.*?<language name="English">(.*?)</language>', j.read('files/msgdata/msg/narc_0382.gmm'), re.S)}
    _, _, matrix = j.matrix('MAP_ROUTE_201')
    cells = {}
    for c in matrix:
        const = j.by_id.get(c['header']) if c['header'] else None
        if const and c['land'] != 0xFFFF:
            cells.setdefault(j.header(const)['mapsec'], []).append((c['x'], c['y'], 'map'))
    # Caves: where the overworld's doors lead into them.
    doors = {}
    for const in {j.by_id[c['header']] for c in matrix if c['header']}:
        ox, oy = j.tiles(const)['origin']
        for w in j.events(const)['warps']:
            if w['to'] in j.headers:
                at = ((ox + w['x']) // sm.CHUNK, (oy + w['y']) // sm.CHUNK, 'dungeon')
                doors.setdefault(j.header(w['to'])['mapsec'], set()).add(at)
    for sec, at in doors.items():
        if sec not in cells:
            cells[sec] = sorted(at, key=lambda c: (c[1], c[0]))
    # Places further in, through rooms and caves with no cell of their own on the way (the Great Marsh by Pastoria's gate,
    # Trophy Garden by Route 212's mansion, the Old Chateau by Eterna Forest): on the dungeons' layer at the overworld's
    # doors their way starts from.
    overworld = {j.by_id[c['header']] for c in matrix if c['header']}
    further = {}
    for const in overworld:
        ox, oy = j.tiles(const)['origin']
        for w in j.events(const)['warps']:
            if w['to'] not in j.headers or w['to'] in overworld:
                continue
            at, seen, todo = ((ox + w['x']) // sm.CHUNK, (oy + w['y']) // sm.CHUNK, 'dungeon'), set(), [w['to']]
            while todo:
                m = todo.pop()
                if m in seen or m in overworld or m not in j.headers:
                    continue
                seen.add(m)
                further.setdefault(j.header(m)['mapsec'], set()).add(at)
                todo += [o['to'] for o in j.events(m)['warps'] if o['to']]
    for sec, at in further.items():
        if sec not in cells:
            cells[sec] = sorted(at, key=lambda c: (c[1], c[0]))
    cells.update(DRAWN)

    town_sections, places, all_areas = set(), {}, areas()
    for a in all_areas:
        if a['kind'] == 'town':
            for sec in a['sections']:
                town_sections.add(sec)
                ids = places.setdefault(sec, [])
                if a['id'] not in ids:
                    ids.append(a['id'])
    for a in all_areas:
        if a['kind'] not in ('route', 'dungeon'):
            continue
        for sec in a['sections']:
            if sec in town_sections and not a['opens']:
                continue
            if sec not in places:
                places[sec] = [a['id']]
            elif a['opens'] and a['id'] not in places[sec]:
                places[sec].append(a['id'])
        # An area first on none of its sections is its first section's too, so the run there has its place.
        if not any(a['id'] in places.get(sec, []) for sec in a['sections']):
            places[next(s for s in a['sections'] if s not in town_sections)].append(a['id'])
    missing = [s for s in places if s not in cells]
    if missing:
        sys.exit(f'Sections not on the map: {missing}')
    lines = [
        "// Generated by tools/idle/sinnoh_town_map.py from the pret/pokediamond decompilation. Don't edit by hand.",
        '',
        "import type { TownMapPlace } from '../../town-map.js';",
        '',
        "/** The Town Map's places: each section's cells in the overworld's matrix (7px cells), the caves on the dungeons' layer at their doors. */",
        'export const SINNOH_TOWN_MAP_PLACES: TownMapPlace[] = [',
        *(f"  {{ section: '{sec}', name: {quote(names[numbers[sec]])}, areas: [{', '.join(quote(i) for i in ids)}], cells: [{', '.join(f'[{x}, {y}, {quote(layer)}]' for x, y, layer in cells[sec])}] }}," for sec, ids in places.items()),
        '];',
        '',
        f"/** public/idle/gen4/town-map/sinnoh.png: Diamond's Town Map inside its frame, screen pixels ({CROP[0]}, {CROP[1]})-({CROP[2]}, {CROP[3]}), with its grid of {CELL}px cells. */",
        f"export const SINNOH_TOWN_MAP_GRID = {{ image: '/idle/gen4/town-map/sinnoh.png', imageWidth: {CROP[2] - CROP[0]}, imageHeight: {CROP[3] - CROP[1]}, x: {X0 - 3 - CROP[0]}, y: {Y0 - 4 - CROP[1]}, cell: {CELL}, width: {GRID_W}, height: {GRID_H} }};",
    ]
    open(OUT_TS, 'w', encoding='utf8', newline='\n').write('\n'.join(lines) + '\n')
    print(f'{len(places)} places')


if __name__ == '__main__':
    main()
