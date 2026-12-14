"""Makes the Kalos gyms' interiors and the League's rooms (issue #305) as live 3D scenes, as unova_gyms.py does for
Unova's, and writes packages/campaign/src/kalos-gyms.ts:

- each room's scene (xy_live.scene) in apps/web/public/routes/xy/<name>/, on X's own walk grid;
- each gym is its leader's zone (a gym of several zones, the leader's room: Santalune's web, Clemont's room at the top of
  Prism Tower); the leaders, the Elite Four and Diantha are found by their people's models (LEADERS: 10 Diantha, 11-14
  the Elite Four, 15-22 the gym leaders in X's order; their rooms hold no one else of those models);
- the door the player comes in at is the middle of the zone's warp out (its tile made walkable; a room with none, Santalune's
  and Clemont's, reached through another zone, the walkable tile furthest down), the leader in their place (the player
  below them), the Gym Trainer where the gym's trainer (a person with a sight) nearest halfway in along the walk to the
  leader stands (the player beside them, on the side they face; with none on the grid, halfway in);
- the Kalos Gym Challenge and Champion runs' other rooms: the Elite Four's chambers and Diantha's (the player coming in on
  the lift that brings him up, the room's warp), Coumarine City's Pokémon Center (after the fourth gym), and
  KALOS_BOSS_ROOMS (each gym's leader room, the player coming in 5 tiles from the leader, south where it can).

X's puzzles are mostly not in its walk grid: the walk between the door and the leader that can't be found is printed (the
run map fades across the gap), for the user's fixes (USER_ tables), gym by gym. Santalune's web strands run diagonally
(DIAGONAL: each diagonal step opened as a stair of two); Anistar's gym has no grid at all (every person and its warp are on
X's rails, unread), so its room is made up round the leader's stand in the middle of the sphere (MADE_UP).

Usage: python kalos_gyms.py [--public DIR] [--out FILE]   (defaults: the repo's; --public/--out to try it elsewhere)"""
import os, shutil, sys
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
sys.path.insert(0, os.path.join(HERE, '..', 'bw'))
import xy_data, xy_live  # noqa: E402
from unova_gyms import FACE, dist_from, entrance_near, nearest_walkable  # noqa: E402
from unova_routes import STEP, bfs  # noqa: E402

REPO = os.path.abspath(os.path.join(HERE, '..', '..', '..'))
PUBLIC = os.path.join(REPO, 'apps', 'web', 'public', 'routes', 'xy')
OUT = os.path.join(REPO, 'packages', 'campaign', 'src', 'kalos-gyms.ts')
TILE = 16

# Each gym: its constant, name, the leader's zone, the leader's model, and the zone its door leads out to (None: none).
GYMS = {
    'santalune': ('SANTALUNE_GYM', 'Santalune Gym', 56, 15, None),
    'cyllage': ('CYLLAGE_GYM', 'Cyllage Gym', 160, 16, 157),
    'shalour': ('SHALOUR_GYM', 'Shalour Gym', 175, 17, 172),
    'coumarine': ('COUMARINE_GYM', 'Coumarine Gym', 191, 18, 188),
    'lumiose': ('LUMIOSE_GYM', 'Lumiose Gym', 78, 19, None),
    'laverre': ('LAVERRE_GYM', 'Laverre Gym', 203, 20, 200),
    'anistar': ('ANISTAR_GYM', 'Anistar Gym', 215, 21, None),
    'snowbelle': ('SNOWBELLE_GYM', 'Snowbelle Gym', 226, 22, 222),
}
GYM_BOSSES = {'santalune': 'viola', 'cyllage': 'grant', 'shalour': 'korrina', 'coumarine': 'ramos', 'lumiose': 'clemont',
              'laverre': 'valerie', 'anistar': 'olympia', 'snowbelle': 'wulfric'}
# The League's rooms: constant, name, zone, the boss's model, the boss.
LEAGUE = [
    ('MALVAS_ROOM', "Malva's Room", 251, 12, 'malva'),
    ('SIEBOLDS_ROOM', "Siebold's Room", 252, 14, 'siebold'),
    ('WIKSTROMS_ROOM', "Wikstrom's Room", 253, 11, 'wikstrom'),
    ('DRASNAS_ROOM', "Drasna's Room", 254, 13, 'drasna'),
    ('DIANTHAS_ROOM', "Diantha's Room", 256, 10, 'diantha'),
]
# Coumarine City's Pokémon Center (the Gym Challenge's, after the fourth gym): its zone and Nurse Joy's model.
CENTER = ('KALOS_POKEMON_CENTER', 'Pokémon Center', 190, 59)
# Gyms whose walk goes diagonally (Santalune's web): each diagonal step between walkable tiles opened as a stair.
DIAGONAL = {'santalune'}
# Gyms with no walk grid (Anistar's, on rails): the leader's stand and the door, in the scene's tiles, a straight walk
# between them made walkable. Anistar's: the sphere's middle, at its one prop (tile 41, 41 of its 80x80).
MADE_UP = {'anistar': ((41, 40), (41, 47))}
# The user's fixes, by gym, in the scene's tiles: tiles made walkable or not, the door, the spots, the stands.
USER_WALKABLE = {}
USER_BLOCKED = {}
USER_DOOR = {}
USER_SPOTS = {}
USER_STANDS = {}

HEAD = """// The Kalos gyms' interiors and the League's rooms, from Pokémon X (issue #305), as the Unova gyms have Black's
// (unova-gyms.ts): live 3D scenes (KalosRouteView), each the leader's zone (a gym of several, the leader's room) on X's own
// walk grid. The door the player comes in at, the Gym Trainer where the gym's trainer nearest halfway in stands (the
// player beside them, on the side they face), the leader in their place (the player below them), all from the zone's
// people and warps. X's puzzles (Cyllage's walls, Shalour's rails, Coumarine's poles, Anistar's platforms…) mostly aren't
// in its grid: the run map fades across a gap, and the walks they need come from the user, gym by gym. Then the Kalos Gym
// Challenge and Champion runs' other rooms: the Elite Four's chambers and Diantha's, and Coumarine City's Pokémon Center;
// and each boss's map for those runs (KALOS_BOSS_ROOMS). Written by tools/routes/xy/kalos_gyms.py.
import type { KalosBossId } from './bosses.js';
import { leaderRoom, type Route } from './routes.js';
"""


def open_diagonals(rows):
    """Each diagonal step between two walkable tiles with both tiles beside it blocked opened as a stair (the first of them)."""
    rows = [list(r) for r in rows]
    h, w = len(rows), len(rows[0])
    for y in range(h - 1):
        for x in range(w):
            if rows[y][x] != '.':
                continue
            for dx in (-1, 1):
                if 0 <= x + dx < w and rows[y + 1][x + dx] == '.' and rows[y][x + dx] != '.' and rows[y + 1][x] != '.':
                    rows[y + 1][x] = '.'
    return [''.join(r) for r in rows]


def people_of(z, grid):
    """The zone's people with their tiles in the scene (walk_grid's, in the same order), those on X's rails left out (their
    coordinates aren't tiles: off the grid)."""
    h, w = len(grid['rows']), len(grid['rows'][0])
    out = []
    for e, p in zip(z['entities']['people'], grid['people']):
        if 0 <= p['x'] < w and 0 <= p['y'] < h:
            out.append(e | {'x': p['x'], 'y': p['y']})
    return out


def door_of(rows, z, grid, out_zone):
    """The warp out to `out_zone`, its middle tile (made walkable), or with none, the walkable tile furthest down."""
    rows = [list(r) for r in rows]
    w = next((w for w in grid['warps'] if w['to'] == out_zone), None) if out_zone is not None else None
    if w:
        e = z['entities']['warps'][w['index']]
        door = (w['x'] + e['w'] // 2, w['y'] + e['h'] // 2)
    else:
        door = max(((x, y) for y, r in enumerate(rows) for x, c in enumerate(r) if c == '.'), key=lambda t: (t[1], -abs(t[0] - len(rows[0]) / 2)))
    rows[door[1]][door[0]] = '.'
    return [''.join(r) for r in rows], door


def place(name, rows, people, door, model):
    """The leader's and Gym Trainer's stands and the player's spots (the Gym Trainer's first), and whether a trainer stands there."""
    leader = next(p for p in people if p['model'] == model)
    lstand = (leader['x'], leader['y'])
    lspot = nearest_walkable(rows, (lstand[0], lstand[1] + 1), (0, 1))
    dist = dist_from(rows, door)
    if lspot not in dist:
        print('NO WALK:', name, 'door', door, 'to the leader', lspot, '(across the gap: X\'s puzzle)')
    # Halfway in: along the walk, or with the leader out of reach, half the straight way.
    whole = dist.get(lspot, abs(lspot[0] - door[0]) + abs(lspot[1] - door[1]))
    half = whole / 2
    trainers = [p for p in people if p['sight'] and p['model'] != model]

    def spot_of(p):
        dx, dy = STEP[FACE.get(p['face'], 'down')]
        return nearest_walkable(rows, (p['x'] + dx, p['y'] + dy), (dx, dy))

    def along(t):  # how far in a tile is: by the walk, or straight from the door
        return dist.get(t, abs(t[0] - door[0]) + abs(t[1] - door[1]))
    if not trainers:
        reach = [t for t in dist if t != door]
        tspot = min(reach, key=lambda t: (abs(dist[t] - half) if lspot in dist else abs(t[0] - lspot[0]) + abs(t[1] - lspot[1]), abs(t[0] - door[0]))) if reach else lspot
        # The Gym Trainer beside the player, off the walk where the room allows: above him, or to his left or right.
        beside = [(tspot[0], tspot[1] - 1), (tspot[0] - 1, tspot[1]), (tspot[0] + 1, tspot[1])]
        stand = next((t for t in beside if rows[t[1]][t[0]] != '.'), beside[1])
        return [tspot, lspot], [stand, lstand], None
    trainer = min(trainers, key=lambda p: (spot_of(p) not in dist, abs(along(spot_of(p)) - half)))
    return [spot_of(trainer), lspot], [(trainer['x'], trainer['y']), lstand], trainer


def route_ts(const, title, doc, name, door, spots, stands, rows):
    pts = lambda ps: '\n'.join(f'    {{ x: {x}, y: {y} }},' for x, y in ps)
    quoted = f'"{title}"' if "'" in title else f"'{title}'"
    walk = '\n'.join(f"    '{r}'," for r in rows)
    return f"""
/** {doc} */
export const {const}: Route = {{
  flow: 'up',
  sprites: 'bw',
  name: {quoted},
  image: '',
  scene: '/routes/xy/{name}/',
  width: {len(rows[0]) * TILE},
  height: {len(rows) * TILE},
  entrance: {{ x: {door[0]}, y: {door[1]} }},
  spots: [
{pts(spots)}
  ],
  stands: [
{pts(stands)}
  ],
  walkable: [
{walk}
  ],
}};
"""


def load(game, public, name, zone):
    """A room's scene written, and its zone, walk grid rows and people."""
    folder = os.path.join(public, name)
    shutil.rmtree(folder, ignore_errors=True)
    grid = xy_live.scene(zone, folder, game)
    z = game.zone(zone)
    return z, grid, list(grid['rows']), people_of(z, grid)


def fixes(key, rows, door, spots, stands):
    rows = [list(r) for r in rows]
    for x, y in USER_WALKABLE.get(key, []):
        rows[y][x] = '.'
    for x, y in USER_BLOCKED.get(key, []):
        rows[y][x] = '#'
    door = USER_DOOR.get(key, door)
    spots = [USER_SPOTS.get(key, {}).get(i + 1, s) for i, s in enumerate(spots)]
    stands = [USER_STANDS.get(key, {}).get(i + 1, s) for i, s in enumerate(stands)]
    for x, y in [door, *spots]:
        rows[y][x] = '.'
    return [''.join(r) for r in rows], door, spots, stands


def main():
    args = sys.argv[1:]
    public = args[args.index('--public') + 1] if '--public' in args else PUBLIC
    out_file = args[args.index('--out') + 1] if '--out' in args else OUT
    game = xy_data.Game()
    out, rooms = [], {}
    for city, (const, title, zone, model, out_zone) in GYMS.items():
        name = f'{city}_gym'
        z, grid, rows, people = load(game, public, name, zone)
        if city in MADE_UP:
            # No grid: a straight walk from the door up to the stand below the leader.
            (lx, ly), door = MADE_UP[city]
            rows = [''.join('.' if x == lx and ly < y <= door[1] else c for x, c in enumerate(r)) for y, r in enumerate(rows)]
            half = (ly + 1 + door[1]) // 2
            spots, stands, trainer = [(lx, half), (lx, ly + 1)], [(lx - 1, half), (lx, ly)], None
            print(f'MADE UP: {city}: no walk grid (rails), a walk from {door} up to {spots[-1]}')
        else:
            if city in DIAGONAL:
                rows = open_diagonals(rows)
            rows, door = door_of(rows, z, grid, out_zone)
            spots, stands, trainer = place(city, rows, people, door, model)
        rows, door, spots, stands = fixes(city, rows, door, spots, stands)
        reach = bfs(rows, door)
        for t in spots:
            if t not in reach:
                print('NO WALK:', city, 'door', door, 'to spot', t)
        who = f'the Gym Trainer where the trainer at {stands[0][0]},{stands[0][1]} stands' if trainer else 'the Gym Trainer halfway in'
        doc = f"{title}, from X's zone {zone}: in at its door, {who}, the leader in their place."
        if city in MADE_UP:
            doc = f"{title}, from X's zone {zone}: X's own walk is on rails, not its grid, so a straight walk is made up from the door to the leader in the middle of the sphere, the Gym Trainer halfway."
        out.append(route_ts(const, title, doc, name, door, spots, stands, rows))
        e = entrance_near(rows, spots[-1])
        rooms[GYM_BOSSES[city]] = f'leaderRoom({const}, {{ x: {e[0]}, y: {e[1]} }})'
        print(city, 'zone', zone, 'door', door, 'spots', spots, 'stands', stands, 'trainer model', trainer and trainer['model'], 'size', len(rows[0]), 'x', len(rows))
    for const, title, zone, model, boss in LEAGUE:
        name = f'{boss}s_room'
        z, grid, rows, people = load(game, public, name, zone)
        rows, door = door_of(rows, z, grid, grid['warps'][0]['to'])
        b = next(p for p in people if p['model'] == model)
        stand = (b['x'], b['y'])
        spots, stands = [nearest_walkable(rows, (stand[0], stand[1] + 1), (0, 1))], [stand]
        rows, door, spots, stands = fixes(boss, rows, door, spots, stands)
        if spots[0] not in bfs(rows, door):
            print('NO WALK:', boss, 'door', door, 'to', spots[0])
        out.append(route_ts(const, title, f"{title}, from X's zone {zone}: in on the lift that brings the player up (the room's warp), the boss in their place.", name, door, spots, stands, rows))
        rooms[boss] = const
        print(boss, 'zone', zone, 'door', door, 'spot', spots, 'stand', stands, 'size', len(rows[0]), 'x', len(rows))
    const, title, zone, nurse = CENTER
    z, grid, rows, people = load(game, public, 'coumarine_pokemoncenter', zone)
    rows, door = door_of(rows, z, grid, 188)
    n = next(p for p in people if p['model'] == nurse)
    stand = (n['x'], n['y'])
    # The counter between Nurse Joy and the player: his spot two below her.
    spot = (stand[0], stand[1] + 2) if rows[stand[1] + 2][stand[0]] == '.' else nearest_walkable(rows, (stand[0], stand[1] + 1), (0, 1))
    rows, door, spots, stands = fixes('center', rows, door, [spot], [stand])
    if spots[0] not in bfs(rows, door):
        print('NO WALK: center door', door, 'to', spots[0])
    out.append(route_ts(const, title, f"Coumarine City's Pokémon Center, from X's zone {zone}: the Kalos Gym Challenge's, after the fourth gym.", 'coumarine_pokemoncenter', door, spots, stands, rows))
    print('center zone', zone, 'door', door, 'spot', spots, 'stand', stands)
    order = ['viola', 'grant', 'korrina', 'ramos', 'clemont', 'valerie', 'olympia', 'wulfric', 'malva', 'siebold', 'wikstrom', 'drasna', 'diantha']
    out.append('\n/** Each Kalos boss\'s map for the Gym Challenge and Champion runs, by boss id: their gym (leaderRoom, the player coming in 5 tiles from them, south where it can) or League room. */\n'
               'export const KALOS_BOSS_ROOMS: Record<KalosBossId, Route> = {\n' + ''.join(f'  {b}: {rooms[b]},\n' for b in order) + '};\n')
    open(out_file, 'w', encoding='utf-8', newline='\n').write(HEAD + ''.join(out))
    print('wrote', out_file)


if __name__ == '__main__':
    main()
