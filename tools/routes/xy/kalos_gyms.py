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
run map fades across the gap), for the user's fixes (USER_ tables), gym by gym. Coumarine's tree tower is climbed on X's
rails (CLIMBS, `climb`: xy_data.rails): the route's `track` is the game's way up, as points at their heights, its ropes
climbed and swung on, the Gym Trainer and Ramos where the game has them; its ropes (not in the map's model) are drawn by
the scene from map.json's `ropes`. Santalune's web strands run diagonally
(DIAGONAL: each diagonal step opened as a stair of two); Anistar's gym has no grid at all (every person and its warp are on
X's rails, unread), so its room is made up round the leader's stand in the middle of the sphere (MADE_UP).

Usage: python kalos_gyms.py [--public DIR] [--out FILE]   (defaults: the repo's; --public/--out to try it elsewhere)"""
import json, os, shutil, sys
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
# Gyms climbed on X's rails (Coumarine's tree tower: `climb`), with the rails' cover in the matrix's tiles (the scene
# reaches round the whole tower) and its gimmicks' archive and section (the swinging ropes' places, xy_data's).
CLIMBS = {'coumarine': {'cover': (44, 43, 78, 80), 'gimmicks': xy_data.COUMARINE_GIMMICKS}}
# Seconds of the climb: where a swing's rope is caught (units under its pivot over the ledge), how far it dips (arc).
SWING_GRIP = 22
# Where a climbing rope hangs: lateral cells off the walkway's middle (the player climbs at -2, the furniture's place).
ROPE_SIDE = -2.6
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
// in its grid: the run map fades across a gap, and the walks they need come from the user, gym by gym; Coumarine's tower is
// climbed as the game does, on X's rails (its `track`: up its ropes and swinging across its gaps). Then the Kalos Gym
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


def climb(game, zone, extent, rows, door, leader_model):
    """A gym climbed on X's rails (Coumarine's tree tower), as the game has it: from the door over the walk grid to the
    first climbing rope, then up the tower on its rails (xy_data.rails): along each walkway at its middle, up the climbing
    ropes (furniture on two walkways one over the other, the rope's foot and top: `climb`), across the gaps between ledges
    on the swinging ropes (furniture on the tracks to two dead-end joints, scripts 2k-1 and 2k: `swing`), the shortest way
    to the walkway at the leader's height that passes nearest them, then off it across the top platform to below them.
    Returns the track (points in the scene's tiles, fractions allowed, with their height `h` in units and how each is
    reached: `move`), the Gym Trainer's stand and spot (the rail trainer nearest halfway up; the spot the track's point
    beside them), the leader's stand and spot, and the ropes to draw (the scene's units: x, z, top, bottom, knob)."""
    import math
    from collections import deque
    x0, y0 = extent[0], extent[1]
    T = xy_data.TILE
    r = game.rails(zone)
    ents = game.zone(zone)['entities']
    lines, points, tracks, joints = r['lines'], r['points'], r['tracks'], r['joints']
    at = lambda w: (round(w[0] / T - x0 - 0.5, 3), round(w[2] / T - y0 - 0.5, 3), round(w[1], 1))
    world = lambda p: ((p[0] + x0 + 0.5) * T, p[2], (p[1] + y0 + 0.5) * T)
    # The climbing ropes: furniture on two lines one over the other (scripts 2k-1 and 2k, the same ends across), the lower its foot.
    on_lines = [f for f in ents['furniture'] if 'rail' in f and f['rail']['line'] in lines]
    ends = lambda ln: [c for k in ('a', 'b') for c in (points[lines[ln][k]]['pos'][0], points[lines[ln][k]]['pos'][2])]
    over = lambda f, h: max(abs(a - b) for a, b in zip(ends(f['rail']['line']), ends(h['rail']['line']))) < 4
    ropes = []
    on_lines.sort(key=lambda f: f['script'])
    for f, g in zip(on_lines[::2], on_lines[1::2]):
        assert over(f, g) and g['script'] == f['script'] + 1, (f, g)
        lo, hi = sorted([f, g], key=lambda e: points[lines[e['rail']['line']]['a']]['pos'][1])
        ropes.append((lo['rail'], hi['rail']))
    # The swings: furniture on tracks, scripts 2k-1 and 2k, the two dead ends (joints) at a gap's sides.
    on_tracks = sorted((f for f in ents['furniture'] if 'rail' in f and f['rail']['line'] in tracks), key=lambda f: f['script'])
    swings = [(tracks[a['rail']['line']]['joint'], tracks[b['rail']['line']]['joint']) for a, b in zip(on_tracks[::2], on_tracks[1::2])]
    for a, b in swings:
        assert abs(joints[a]['pos'][1] - joints[b]['pos'][1]) < 3, (a, b)
    # The graph: points and lines (the walkways; not the narrow climbs, kind 0, which the game's walk never takes, nor
    # the lines one cell wide: Coumarine's at 432 cross the gap where a barrier stands, the user's), tracks between points
    # and joints, the ropes (up or down) and swings.
    adj = {}
    edge = lambda a, b, how: (adj.setdefault(a, []).append((b, how)), adj.setdefault(b, []).append((a, how)))
    walkway = {k for k, ln in lines.items() if ln['kind'] != 0 and ln['cells'][1] > 1}
    for k in walkway:
        edge(('p', lines[k]['a']), ('l', k), None)
        edge(('l', k), ('p', lines[k]['b']), None)
    for t in tracks.values():
        if t['point'] in points and (points[t['point']]['after'] in walkway or points[t['point']]['before'] in walkway):
            edge(('p', t['point']), ('j', t['joint']), None)
    for lo, hi in ropes:
        edge(('l', lo['line']), ('l', hi['line']), ('rope', lo, hi))
    for a, b in swings:
        edge(('j', a), ('j', b), ('swing',))
    leader = next(p for p in ents['people'] if p['model'] == leader_model)
    lw = ((leader['x'] + 0.5) * T, leader['height'], (leader['y'] + 0.5) * T)
    t_near = lambda k: min((i / 40 for i in range(41)), key=lambda t: abs(xy_data.rail_curve(r, k, t)[0] - lw[0]))
    # Off the walkway at its point nearest the leader: the gap in the railing before their room (the user's screenshot),
    # one collision floor at their height from the walkway to them.
    goal_line = min((k for k in walkway if abs(points[lines[k]['a']]['pos'][1] - lw[1]) < 3),
                    key=lambda k: math.dist(xy_data.rail_curve(r, k, t_near(k)), lw))
    first = min(ropes, key=lambda rp: points[lines[rp[0]['line']]['a']]['pos'][1])[0]
    start, goal = ('l', first['line']), ('l', goal_line)
    prev = {start: None}
    q = deque([start])
    while q:
        n = q.popleft()
        for m, how in adj.get(n, []):
            if m not in prev:
                prev[m] = (n, how)
                q.append(m)
    assert goal in prev, 'no way up the rails'
    path, n = [], goal
    while n:
        path.append((n, prev[n][1] if prev[n] else None))
        n = prev[n][0] if prev[n] else None
    path.reverse()

    track = []

    def go(w, move=None):
        p = at(w)
        if track and p == track[-1][:3]:
            return
        if track and move is None:
            last = track[-1]
            d = math.dist((last[0], last[1], last[2] / T), (p[0], p[1], p[2] / T))
            k = max(1, math.ceil(d - 0.05))
            for i in range(1, k):
                track.append((round(last[0] + (p[0] - last[0]) * i / k, 3), round(last[1] + (p[1] - last[1]) * i / k, 3), round(last[2] + (p[2] - last[2]) * i / k, 1), None))
        track.append(p + (move,))

    def walk_line(k, t0, t1):
        n = max(1, math.ceil(math.dist(xy_data.rail_curve(r, k, t0), xy_data.rail_curve(r, k, t1)) / T))
        for i in range(1, n + 1):
            go(xy_data.rail_curve(r, k, t0 + (t1 - t0) * i / n))

    rope_t = lambda place: xy_data.rail_at(r, place | {'lateral': 0})
    t_of = lambda place: (lambda n: (place['along'] if place['along'] >= 0 else n + 1 + place['along']) / n)(max(1, lines[place['line']]['cells'][0]))
    # In at the door, over the walk grid to the first rope's foot.
    foot = at(xy_data.rail_curve(r, first['line'], t_of(first), -2))
    reach = bfs(rows, door)
    near = min(reach, key=lambda t: abs(t[0] - foot[0]) + abs(t[1] - foot[1]))
    step = {door: None}
    q = deque([door])
    while q:
        c = q.popleft()
        for dx, dy in ((0, -1), (1, 0), (-1, 0), (0, 1)):
            nb = (c[0] + dx, c[1] + dy)
            if nb in reach and nb not in step:
                step[nb] = c
                q.append(nb)
    ground, c = [], near
    while c:
        ground.append(c)
        c = step[c]
    for x, y in reversed(ground):
        track.append((x, y, 0.0, None))
    ropes_drawn = []
    for i, (node, how) in enumerate(path):
        kind, k = node
        nxt = path[i + 1] if i + 1 < len(path) else None
        if kind == 'l':
            if how and how[0] == 'rope':
                # Along the rope: from its end here (at the side, where the rope hangs) straight up or down to its other
                # end, then back to the walkway's middle.
                end = how[1] if how[1]['line'] == k else how[2]
                go(xy_data.rail_curve(r, k, t_of(end), -2), 'climb')
                t_in = t_of(end)
                go(xy_data.rail_curve(r, k, t_in))
            elif i == 0:
                t_in = t_of(first)
                go(xy_data.rail_curve(r, k, t_in))
            else:
                t_in = 0.0 if path[i - 1][0] == ('p', lines[k]['a']) else 1.0
            if nxt and nxt[1] and nxt[1][0] == 'rope':
                here = nxt[1][1] if nxt[1][1]['line'] == k else nxt[1][2]
                walk_line(k, t_in, t_of(here))
                go(xy_data.rail_curve(r, k, t_of(here), -2))
            elif nxt:
                walk_line(k, t_in, 0.0 if nxt[0] == ('p', lines[k]['a']) else 1.0)
            else:
                walk_line(k, t_in, t_near(k))
        elif kind == 'j':
            if how and how[0] == 'swing':
                go(joints[k]['pos'], 'swing')
            else:
                go(joints[k]['pos'])
    # Off the walkway straight up through the railing's gap into the leader's room, to below them.
    lstand = (leader['x'] - x0, leader['y'] - y0)
    lspot = (lstand[0], lstand[1] + 1)
    go(world((lspot[0], lspot[1], lw[1])))
    # The Gym Trainer: the rail trainer nearest halfway up (by the track's points), at the track's point beside them.
    trainers = [p for p in ents['people'] if 'rail' in p and p['sight']]
    places = [(p, at(xy_data.rail_at(r, p['rail']))) for p in trainers]
    dist3 = lambda a, b: math.dist((a[0], a[1], a[2] / T), (b[0], b[1], b[2] / T))
    beside = lambda w: min(range(len(track)), key=lambda i: dist3(track[i], w))
    trainer, tstand = min(places, key=lambda pw: abs(beside(pw[1]) - len(track) / 2))
    tspot = track[beside(tstand)]
    # Every climbing rope, from the walkway above down to the one below, hanging at the walkway's side (ROPE_SIDE).
    for lo, hi in ropes:
        rx = xy_data.rail_curve(r, lo['line'], t_of(lo), ROPE_SIDE)
        top = xy_data.rail_curve(r, hi['line'], t_of(hi), ROPE_SIDE)[1]
        ropes_drawn.append({'x': rx[0], 'z': rx[2], 'top': top + 6, 'bottom': rx[1] + 1, 'knob': rx[1] + 30})
    # The swings' ropes, from their places (the gimmicks' locators, about the middle piece's centre) down to the grip.
    path_name, section = CLIMBS['coumarine']['gimmicks']
    locators = [v for name, v in xy_data.cgfx_bones(xy_data.sections(xy_data.Garc(game.rom, path_name).file(0))[section]).items() if name.startswith('locator')]
    m = game.matrix(game.zone(zone)['matrix'])
    side = xy_data.PIECE * xy_data.TILE
    mid = next(i for i, n in enumerate(m['pieces']) if n != 0xFFFF and (lambda s: len(s) > 4 and xy_data.rails(s[4]) and xy_data.rails(s[4])['joints'])(game.piece(n)['sections']))
    centre = ((mid % m['width']) * side + side / 2, (mid // m['width']) * side + side / 2)
    for a, b in swings:
        pa, pb = joints[a]['pos'], joints[b]['pos']
        mx, mz = (pa[0] + pb[0]) / 2, (pa[2] + pb[2]) / 2
        loc = min(locators, key=lambda v: math.dist((v['pos'][0] + centre[0], v['pos'][2] + centre[1]), (mx, mz)) + abs(v['pos'][1] - pa[1] - 97))
        lx, ly, lz = loc['pos'][0] + centre[0], loc['pos'][1], loc['pos'][2] + centre[1]
        assert math.dist((lx, lz), (mx, mz)) < 2 * T and 90 < ly - pa[1] < 105, (lx, lz, mx, mz, ly, pa)
        ropes_drawn.append({'x': lx, 'z': lz, 'top': ly, 'bottom': pa[1] + SWING_GRIP - 4, 'knob': pa[1] + SWING_GRIP})
    ropes_out = [{k: round(v - (x0 * T if k == 'x' else y0 * T if k == 'z' else 0), 1) for k, v in rp.items()} for rp in ropes_drawn]
    return {'track': track, 'trainer': (tstand, tspot, trainer), 'leader': ((lstand[0], lstand[1], lw[1]), (lspot[0], lspot[1], lw[1])), 'ropes': ropes_out}


def point_ts(p):
    """A spot or track point as TypeScript: x, y (tiles, fractions on a climb), and its height `h` and `move` when it has them."""
    num = lambda v: int(v) if float(v).is_integer() else v
    return f'{{ x: {num(p[0])}, y: {num(p[1])}' + (f', h: {num(p[2])}' if len(p) > 2 and p[2] is not None else '') + (f", move: '{p[3]}'" if len(p) > 3 and p[3] else '') + ' }'


def route_ts(const, title, doc, name, door, spots, stands, rows, track=None):
    pt = point_ts
    pts = lambda ps: '\n'.join(f'    {pt(p)},' for p in ps)
    climbed = f'''  track: [
{pts(track)}
  ],
''' if track else ''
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
  entrance: {pt(door)},
  spots: [
{pts(spots)}
  ],
  stands: [
{pts(stands)}
  ],
{climbed}  walkable: [
{walk}
  ],
}};
"""


def load(game, public, name, zone, cover=None):
    """A room's scene written, and its zone, walk grid rows and people."""
    folder = os.path.join(public, name)
    shutil.rmtree(folder, ignore_errors=True)
    grid = xy_live.scene(zone, folder, game, cover=cover)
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
        z, grid, rows, people = load(game, public, name, zone, CLIMBS.get(city, {}).get('cover'))
        track = None
        if city in CLIMBS:
            rows, door = door_of(rows, z, grid, out_zone)
            c = climb(game, zone, grid['extent'], rows, door, model)
            track = [(door[0], door[1], 0.0, None)] + [t for t in c['track'] if t[:2] != door]
            tstand, tspot, trainer = c['trainer']
            spots, stands = [tspot[:3], c['leader'][1]], [tstand, c['leader'][0]]
            # The ropes, drawn by the scene (kalosScene.ts) from its map.json.
            mj = os.path.join(public, name, 'map.json')
            data = json.load(open(mj))
            data['ropes'] = c['ropes']
            json.dump(data, open(mj, 'w'), separators=(',', ':'))
            print(f"CLIMB: {city}: {len(track)} points, {sum(t[3] == 'climb' for t in track)} ropes climbed, {sum(t[3] == 'swing' for t in track)} swings, {len(c['ropes'])} ropes drawn")
        elif city in MADE_UP:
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
        if track:
            door = track[0][:3]
        else:
            rows, door, spots, stands = fixes(city, rows, door, spots, stands)
            reach = bfs(rows, door)
            for t in spots:
                if t not in reach:
                    print('NO WALK:', city, 'door', door, 'to spot', t)
        who = f'the Gym Trainer where the trainer at {stands[0][0]},{stands[0][1]} stands' if trainer else 'the Gym Trainer halfway in'
        doc = f"{title}, from X's zone {zone}: in at its door, {who}, the leader in their place."
        if city in MADE_UP:
            doc = f"{title}, from X's zone {zone}: X's own walk is on rails, not its grid, so a straight walk is made up from the door to the leader in the middle of the sphere, the Gym Trainer halfway."
        if track:
            doc = (f"{title}, from X's zone {zone}: in at its door, then up the tree tower on X's rails as the game climbs it (`track`: "
                   f"up its climbing ropes, swinging across the gaps between ledges), the Gym Trainer where the rail trainer nearest halfway up stands, "
                   f"the leader in their place on the top platform.")
        out.append(route_ts(const, title, doc, name, door, spots, stands, rows, track))
        if track:
            # In 5 of the track's points before the leader's spot (on the top walkway), so the boss room's walk is the track's.
            e = track[-6][:3]
            rooms[GYM_BOSSES[city]] = f"leaderRoom({const}, {point_ts(e)})"
        else:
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
