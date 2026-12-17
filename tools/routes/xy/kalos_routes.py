"""Makes the Kalos gym runs' maps (issue #305; the maps proposed there, agreed with the user 2026-12-14) as live 3D scenes
(the user's, 2026-12-14: drawn by three.js on the run screen, KalosRouteView) and writes packages/campaign/src/kalos-routes.ts:

- each map's scene (xy_live.scene: its pieces and props, materials and textures) in apps/web/public/routes/xy/<name>/;
- the player comes in at `entrance` and leaves at `exit` (an edge: the walkable tile nearest it; a warp to a zone: its
  tile, made walkable), and the spots are picked along the shortest walk between the two, evenly spaced, each nudged onto
  the most open tile near it (unova_routes.py's helpers), on X's own walk grid, in tiles from the scene's top left corner.

The characters are Black's sprites until step 3's are drawn. First drafts: the user's fixes go in the USER_ tables, map by
map, as the earlier regions' reviews.

Usage: python kalos_routes.py [--only NAME,...]   Prints any walk it can't find."""
import json, os, shutil, sys, tempfile
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
sys.path.insert(0, os.path.join(HERE, '..', 'bw'))
import xy_data, xy_live  # noqa: E402
from collections import deque  # noqa: E402
from unova_routes import edge_tile, grid_ts, largest_area, moves, nearest, spots_along  # noqa: E402

REPO = os.path.abspath(os.path.join(HERE, '..', '..', '..'))
PUBLIC = os.path.join(REPO, 'apps', 'web', 'public', 'routes', 'xy')
OUT = os.path.join(REPO, 'packages', 'campaign', 'src', 'kalos-routes.ts')
# Each map's walk grid, kept so --only can skip the others' scenes.
CACHE = os.path.join(tempfile.gettempdir(), 'kalos_routes')
os.makedirs(CACHE, exist_ok=True)
TILE = 16  # a tile's pixels in a Route's width and height (the scene's are its own world units)

# Each map, in run order: its zone, spots, entrance and exit ('left', 'right', 'top', 'bottom': an edge; ('warp', zone,
# n): the n-th warp to that zone), the way its encounters go, its constant, name and what it is.
MAPS = {
    'santalune_forest': (286, 10, ('warp', 259, 0), ('warp', 260, 0), 'up', 'SANTALUNE_FOREST', 'Santalune Forest',
                         'from Route 2 (south) up through the forest to Route 3 (north), for the Santalune City run'),
    'route7': (264, 10, 'right', ('warp', 334, 0), 'left', 'KALOS_ROUTE_7', 'Route 7',
               "from Camphrier Town's side (east) west along the river past the Day Care and the Battle Chateau to Connecting Cave, for the Cyllage City run"),
    'route10': (268, 5, 'bottom', ('warp', 21, 0), 'up', 'KALOS_ROUTE_10', 'Route 10',
                "the Menhir Trail, from Cyllage City (south) up past the standing stones to Geosenge Town (north), for the Shalour City run, then Route 11"),
    'route11': (269, 5, ('warp', 21, 0), ('warp', 305, 0), 'right', 'KALOS_ROUTE_11', 'Route 11',
                "Miroir Way, from Geosenge Town (west) east to Reflection Cave's mouth, after Route 10"),
    'route20': (282, 10, ('warp', 318, 0), ('warp', 222, 0), 'up', 'KALOS_ROUTE_20', 'Route 20',
                "the Winding Woods, from Pokémon Village's side (south-west) through the maze of warps to Snowbelle City (north-east), for the Snowbelle City run"),
    'route12': (270, 10, ('warp', 173, 0), 'top', 'right', 'KALOS_ROUTE_12', 'Route 12',
                "from Shalour City's gate (west) east past the Tauros ranch to the way up to Coumarine City, for the Coumarine City run"),
    'route13': (272, 10, ('warp', 189, 0), ('warp', 72, 0), 'down', 'KALOS_ROUTE_13', 'Route 13',
                "the Lumiose Badlands, from Coumarine City's gate (north) down to Lumiose City's (south), for the Lumiose City run"),
    'route14': (273, 10, ('warp', 73, 0), 'top', 'up', 'KALOS_ROUTE_14', 'Route 14',
                "from Lumiose City's gate (south) up through the marsh to Laverre City (north), for the Laverre City run"),
    'frost_cavern': (313, 3, ('warp', 29, 0), ('warp', 314, 0), 'up', 'FROST_CAVERN', 'Frost Cavern',
                     "outside, from Dendemille Town (south) up past the river and the pines to the cave's mouth, for the Anistar City run, then Route 17"),
    'route17': (278, 7, ('warp', 32, 0), ('warp', 212, 0), 'right', 'KALOS_ROUTE_17', 'Route 17',
                "Mamoswine Road, from Dendemille Town's gate (west) east through the deep snow to Anistar City's, after Frost Cavern"),
}
# Maps whose bridges the walk grid leaves out, opened on the drawn ground (xy_map.bridges).
BRIDGES = {'frost_cavern'}
# Maps whose collision is one flat slab under the drawn ground, their floors taken from the ground (xy_live.ground_floors).
SLABS = {'route10'}
# The user's fixes, by map, in the map's own tiles (after the crop): spots (by number, from 1), entrance, exit, tiles made
# walkable or not. Empty until the review.
USER_SPOTS = {'route12': {9: (99, 39)}}  # the user's: encounter 9 down off the water, its people on the beach
USER_ENTRANCE = {}
USER_EXIT = {}
USER_WALKABLE = {}
USER_BLOCKED = {}
# Maps surfed where the walk crosses water (the walk grid's `water`, '~'; `travel: 'surf'` with ordinary land spots: the
# user's, 2026-12-14, Route 12's river and Azure Bay). The other maps' water stays walked as the grid has it.
SURF = {'route12'}

HEAD = """// The Kalos gym runs' maps, from Pokémon X (issue #305; the maps proposed there, agreed with the user 2026-12-14): live 3D
// scenes (the user's, 2026-12-14: KalosRouteView draws `scene` with three.js) on X's own walk grid, each with its spots
// picked along the walk from its entrance to its exit. Black's sprites stand in for X's characters. First drafts, to
// review with the user map by map. Written by tools/routes/xy/kalos_routes.py.
import type { Route } from './routes.js';
"""


def jumps(rows, warps, zone):
    """The map's warps that lead back into it (Route 20's, the Winding Woods' maze, the user's 2026-12-14 map): each one's
    tile to the tile of the warp it leads to, both made walkable (`rows` a list of lists)."""
    by = {w['index']: w for w in warps if 'index' in w}  # (grids cached before warps kept their numbers have none)
    out = {}
    for w in warps:
        d = by.get(w.get('warp')) if w['to'] == zone else None
        if d:
            rows[w['y']][w['x']] = rows[d['y']][d['x']] = '.'
            out[(w['x'], w['y'])] = (d['x'], d['y'])
    return out


def bfs(rows, start, jump=None):
    """unova_routes.bfs with the map's warps into itself (`jumps`) taken too: each tile's previous on the shortest way."""
    prev = {start: None}; q = deque([start])
    while q:
        t = q.popleft()
        for n in [*moves(rows, *t), *([jump[t]] if jump and t in jump else [])]:
            if n not in prev:
                prev[n] = t; q.append(n)
    return prev


def place_end(spec, rows, warps, area):
    """An entrance or exit: an edge's tile, or a warp's (made walkable)."""
    if isinstance(spec, str):
        return edge_tile(rows, area, spec)
    w = [w for w in warps if w['to'] == spec[1]][spec[2]]
    rows[w['y']][w['x']] = '.'
    return w['x'], w['y']


def main():
    args = sys.argv[1:]
    only = set(args[args.index('--only') + 1].split(',')) if '--only' in args else None
    game = xy_data.Game()
    out = []
    for name, (zone, count, entrance, exit_, flow, const, title, what) in MAPS.items():
        folder = os.path.join(PUBLIC, name)
        if only is None or name in only:
            shutil.rmtree(folder, ignore_errors=True)
            grid = xy_live.scene(zone, folder, game, bridges=name in BRIDGES, slab=name in SLABS)
            json.dump(grid, open(os.path.join(CACHE, name + '.json'), 'w'))
        grid = json.load(open(os.path.join(CACHE, name + '.json')))
        rows = [list(r) for r in grid['rows']]
        area = largest_area([''.join(r) for r in rows])
        ent = place_end(entrance, rows, grid['warps'], area)
        end = place_end(exit_, rows, grid['warps'], area)
        jump = jumps(rows, grid['warps'], zone)
        rows = [''.join(r) for r in rows]
        area = largest_area(rows)
        snap = lambda t, spec: t if isinstance(spec, tuple) else nearest(rows, t, area)
        ent, end = snap(ent, entrance), snap(end, exit_)
        prev = bfs(rows, ent, jump)
        if end not in prev:
            print('NO WALK:', name, 'from', ent, 'to', end, '(the exit moved to the walked tile nearest it)')
            end = nearest(rows, end, set(prev))
        walk = [end]
        while prev[walk[-1]] is not None:
            walk.append(prev[walk[-1]])
        walk = walk[::-1]
        spots = spots_along(rows, walk, prev, count, (ent, end))
        # The user's fixes.
        rows = [list(r) for r in rows]
        for x, y in USER_WALKABLE.get(name, []):
            rows[y][x] = '.'
        for x, y in USER_BLOCKED.get(name, []):
            rows[y][x] = '#'
        ent, end = USER_ENTRANCE.get(name, ent), USER_EXIT.get(name, end)
        for x, y in (ent, end):
            rows[y][x] = '.'
        rows = [''.join(r) for r in rows]
        spots = [USER_SPOTS.get(name, {}).get(i + 1, s) for i, s in enumerate(spots)]
        reach = bfs(rows, ent, jump)
        for t in spots + [end]:
            if t not in reach:
                print('NO WALK:', name, 'entrance', ent, 'to', t)
        spots_ = '\n'.join(f'    {{ x: {x}, y: {y} }},' for x, y in spots)
        if name in SURF:
            rows = [''.join('~' if c == '.' and w == '~' else c for c, w in zip(r, wr)) for r, wr in zip(rows, grid['water'])]
        surf = "\n  travel: 'surf',\n  landSpots: true," if name in SURF else ''
        grass = grid['grass']
        grass_ = grid_ts('grass', grass) if any('g' in r for r in grass) else ''
        out.append(f"""
/** {title}: {what}. Spots along the walk from its entrance to its exit, picked by the generator. */
export const {const}: Route = {{
  flow: '{flow}',
  sprites: 'bw',{surf}
  entrance: {{ x: {ent[0]}, y: {ent[1]} }},
  exit: {{ x: {end[0]}, y: {end[1]} }},
  name: '{title}',
  image: '',
  scene: '/routes/xy/{name}/',
  width: {len(rows[0]) * TILE},
  height: {len(rows) * TILE},
  spots: [
{spots_}
  ],{grid_ts('walkable', rows)}{grass_}
}};
""")
        print(name, 'entrance', ent, 'exit', end, 'spots', spots, 'size', len(rows[0]), 'x', len(rows))
    open(OUT, 'w', encoding='utf-8', newline='\n').write(HEAD + ''.join(out))
    print('wrote', OUT)


if __name__ == '__main__':
    main()
