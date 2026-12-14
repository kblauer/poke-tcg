"""Makes the Kalos gym runs' maps that X's renders are ready for (issue #305, step 2: Santalune Forest and Route 7 so far;
the maps proposed there, agreed with the user 2026-12-14) and writes packages/campaign/src/kalos-routes.ts, copying the
images to apps/web/public/routes/, as unova_routes.py does for Unova:

- each map rendered by xy_map.py from X's zone (its matrix's pieces, cut to the zone's blocks), with the headroom above
  its top row that its tallest buildings need (its rows there blocked);
- the player comes in at `entrance` and leaves at `exit` (an edge: the walkable tile nearest it; a warp to a zone: its
  tile, made walkable), and the spots are picked along the shortest walk between the two, evenly spaced, each nudged onto
  the most open tile near it (unova_routes.py's helpers);
- each map is cropped left, right and below to the tiles walked to from its entrance, with a margin; never above, where
  the headroom is.

X keeps a walk grid of tiles (xy_data.py), so the maps work with the tile walker as the earlier regions' do. The
characters are Black's sprites until step 3's are drawn. First drafts: the user's fixes go in the USER_ tables, map by
map, as the earlier regions' reviews.

Usage: python kalos_routes.py [--work <dir>]   (--work: where the renders go, reused if there; each map also gets a
<name>-preview.png there with its entrance, spots and exit marked.) Prints any walk it can't find."""
import os, sys, tempfile
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
sys.path.insert(0, os.path.join(HERE, '..', 'bw'))
from PIL import Image
import xy_data, xy_map  # noqa: E402
from unova_routes import bfs, edge_tile, grid_ts, largest_area, nearest, preview, spots_along  # noqa: E402

REPO = os.path.abspath(os.path.join(HERE, '..', '..', '..'))
PUBLIC = os.path.join(REPO, 'apps', 'web', 'public', 'routes')
OUT = os.path.join(REPO, 'packages', 'campaign', 'src', 'kalos-routes.ts')
TILE = xy_map.PX
MARGIN = {'side': 2, 'bottom': 2}

# Each map, in run order: its zone, spots, entrance and exit ('left', 'right', 'top', 'bottom': an edge; ('warp', zone,
# n): the n-th warp to that zone), the way its encounters go, its constant, name and what it is.
MAPS = {
    'xy_santalune_forest': (286, 10, ('warp', 259, 0), ('warp', 260, 0), 'up', 'SANTALUNE_FOREST', 'Santalune Forest',
                            'from Route 2 (south) up through the forest to Route 3 (north), for the Santalune City run'),
    'xy_route7': (264, 10, 'right', ('warp', 334, 0), 'left', 'KALOS_ROUTE_7', 'Route 7',
                  "from Camphrier Town's side (east) west along the river past the Day Care and the Battle Chateau to Connecting Cave, for the Cyllage City run"),
}
# The user's fixes, by map, in the map's own tiles (after the crop): spots (by number, from 1), entrance, exit, tiles made
# walkable or not. Empty until the review.
USER_SPOTS = {}
USER_ENTRANCE = {}
USER_EXIT = {}
USER_WALKABLE = {}
USER_BLOCKED = {}

HEAD = """// The Kalos gym runs' maps, from Pokémon X (issue #305, step 2; the maps proposed there, agreed with the user 2026-12-14):
// each rendered from X's 3D map pieces by tools/routes/xy/xy_map.py, on X's own walk grid, cropped to the road, and its
// spots picked along the walk from its entrance to its exit. Black's sprites stand in for X's characters (step 3). First
// drafts, to review with the user map by map. Written by tools/routes/xy/kalos_routes.py.
import type { Route } from './routes.js';
"""


def place_end(spec, rows, warps, area):
    """An entrance or exit: an edge's tile, or a warp's (made walkable)."""
    if isinstance(spec, str):
        return edge_tile(rows, area, spec)
    w = [w for w in warps if w['to'] == spec[1]][spec[2]]
    rows[w['y']][w['x']] = '.'
    return w['x'], w['y']


def crop(rows, grass, reach, img, ends):
    """The map cut left, right and below to its walked tiles (and `ends`) with MARGIN: rows, grass, the image, the shift."""
    h, w = len(rows), len(rows[0])
    tiles = list(reach) + list(ends)
    x0 = max(0, min(t[0] for t in tiles) - MARGIN['side']); x1 = min(w - 1, max(t[0] for t in tiles) + MARGIN['side'])
    y1 = min(h - 1, max(t[1] for t in tiles) + MARGIN['bottom'])
    cut = lambda grid: [r[x0:x1 + 1] for r in grid[:y1 + 1]]
    return cut(rows), cut(grass), img.crop((x0 * TILE, 0, (x1 + 1) * TILE, (y1 + 1) * TILE)), x0


def main():
    args = sys.argv[1:]
    work = args[args.index('--work') + 1] if '--work' in args else tempfile.mkdtemp(prefix='kalos_routes_')
    os.makedirs(work, exist_ok=True)
    game = xy_data.Game()
    out = []
    for name, (zone, count, entrance, exit_, flow, const, title, what) in MAPS.items():
        j = xy_map.render(zone, os.path.join(work, name + '.png'), game=game)
        rows = [list(r) for r in j['rows']]
        area = largest_area([''.join(r) for r in rows])
        ent = place_end(entrance, rows, j['warps'], area)
        end = place_end(exit_, rows, j['warps'], area)
        rows = [''.join(r) for r in rows]
        area = largest_area(rows)
        snap = lambda t, spec: t if isinstance(spec, tuple) else nearest(rows, t, area)
        ent, end = snap(ent, entrance), snap(end, exit_)
        prev = bfs(rows, ent)
        if end not in prev:
            print('NO WALK:', name, 'from', ent, 'to', end, '(the exit moved to the walked tile nearest it)')
            end = nearest(rows, end, set(prev))
        walk = [end]
        while prev[walk[-1]] is not None:
            walk.append(prev[walk[-1]])
        walk = walk[::-1]
        spots = spots_along(rows, walk, prev, count, (ent, end))
        rows, grass, img, x0 = crop(rows, j['grass'], prev, Image.open(j['image']), (ent, end))
        shift = lambda t: (t[0] - x0, t[1])
        ent, end, spots = shift(ent), shift(end), [shift(s) for s in spots]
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
        reach = bfs(rows, ent)
        for t in spots + [end]:
            if t not in reach:
                print('NO WALK:', name, 'entrance', ent, 'to', t)
        img.save(os.path.join(PUBLIC, name + '.png'))
        preview(img, ent, spots, end, os.path.join(work, name + '-preview.png'))
        spots_ = '\n'.join(f'    {{ x: {x}, y: {y} }},' for x, y in spots)
        grass_ = grid_ts('grass', grass) if any('g' in r for r in grass) else ''
        out.append(f"""
/** {title}: {what}. Spots along the walk from its entrance to its exit, picked by the generator. */
export const {const}: Route = {{
  flow: '{flow}',
  sprites: 'bw',
  entrance: {{ x: {ent[0]}, y: {ent[1]} }},
  exit: {{ x: {end[0]}, y: {end[1]} }},
  name: '{title}',
  image: '/routes/{name}.png',
  width: {len(rows[0]) * TILE},
  height: {len(rows) * TILE},
  spots: [
{spots_}
  ],{grid_ts('walkable', rows)}{grass_}
}};
""")
        print(name, 'entrance', ent, 'exit', end, 'spots', spots, 'size', len(rows[0]), 'x', len(rows))
    open(OUT, 'w', encoding='utf-8', newline='\n').write(HEAD + ''.join(out))
    print('wrote', OUT, 'previews in', work)


if __name__ == '__main__':
    main()
