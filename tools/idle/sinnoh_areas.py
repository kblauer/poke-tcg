"""Makes the Idle Adventure's Sinnoh areas (README: Idle Adventure, Sinnoh's areas) from a checkout of the
pret/pokediamond decompilation, read by sinnoh_maps.py: packages/idle/src/data/gen4/maps.ts (each Diamond map the run
walks: its picture, size, wild table, battle background, map section, music), areas.ts (the run's areas on Sinnoh's main
road in the game's order, each with the player's planned track and its trainers) and collision.ts (for the tests).

The planning is johto_areas.py's, copied here (not shared, so Johto's generated tracks can never change: saved runs hold
steps along them) over Diamond's maps, with two rules of Diamond's own (pokeplatinum's terrain_collision_manager.c): a
step is only onto a floor less than 20 model units higher or lower (so a walk keeps to a bridge's deck or to the way under
it: each place on a walk is a tile and a height), and the tiles that block some ways (stairs up a slope). HM obstacles
(Cut trees, Rock Smash rocks, Rock Climb's walls, waterfalls) and the story's blocks are walked through, the Strength
boulders disregarded, and so are the gyms' movable things but for the ways through the user gave the card runs' gyms
(tools/routes/dp/sinnoh_gyms.py's USER_ tables). Sunyshore Gym's gears turn: each of its rooms is four maps, one for each
way its gears stand (sinnoh_gyms.py's sunyshore_gears), its buttons leading from one to the next.

Run sinnoh_render.py after it, then it again: the pictures' treetops and what's over the player under a bridge
(maps.ts's `top` and `overhead`, the tracks' steps flagged 8) come from the renders' heights.

Usage: python tools/idle/sinnoh_areas.py <pokediamond checkout> [--print]"""
import collections, heapq, itertools, json, os, re, sys, tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import sinnoh_maps as sm  # noqa: E402  (also puts tools/routes/dp on the path)
import sinnoh_gyms as sg  # noqa: E402  (the card runs' gyms, the user's fixes to them)

SRC = os.path.abspath(sys.argv[1])
ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))
OUT_TS = os.path.join(ROOT, 'packages', 'idle', 'src', 'data', 'gen4')
PICTURES = os.path.join(ROOT, 'apps', 'web', 'public', 'idle', 'gen4', 'maps')
# What the renders say is over the player and where (sinnoh_render.py's, run in between): {map: { under: [[x, y, height], …], margin: [rows above, below] }}.
COVER = os.path.join(HERE, 'sinnoh_cover.json')
J = sm.Sinnoh(SRC)
DIRS = {'up': (0, -1), 'down': (0, 1), 'left': (-1, 0), 'right': (1, 0)}
LEDGE_WAYS = {'>': 'right', '<': 'left', '^': 'up', 'v': 'down'}
# Tile behaviours (pokeplatinum's include/constants/field/map_tile_behaviors.h; Diamond's are the same): the cave floor, tall
# grass, the waterfall, ice, and the ways a tile blocks (onto it and off it).
CAVE_FLOOR = {0x08}
GRASS = {0x02, 0x03, 0xA6, 0xA7}
WATERFALL = 0x13
ICE = 0x20
BLOCKS = {0x30: ('right',), 0x31: ('left',), 0x32: ('up',), 0x33: ('down',), 0x34: ('up', 'right'), 0x35: ('up', 'left'), 0x36: ('down', 'right'), 0x37: ('down', 'left'), 0x49: ('up', 'down'), 0x4A: ('left', 'right')}
BACK = {'up': 'down', 'down': 'up', 'left': 'right', 'right': 'left'}
# Each behaviour's flags (pokeplatinum's src/map_tile_behavior.c's sTileBehaviorFlags: 1 surfable, 2 wild encounters).
SURFABLE, ENCOUNTER = 1, 2
BEHAVIOR_FLAGS = {**{b: ENCOUNTER for b in (0x02, 0x03, 0x05, 0x06, 0x08, 0x0B, 0x24, 0x25, 0x72, 0x77, 0x7B, 0xA6, 0xA7)},
                  **{b: SURFABLE | ENCOUNTER for b in (0x10, 0x11, 0x12, 0x15, 0x22, 0x2A)}, **{b: SURFABLE for b in (0x13, 0x14, 0x19, 0x50, 0x51, 0x52, 0x53, 0x73, 0x78, 0x7C)}}
# Rock Climb's walls (Diamond's HM08), climbed as the other HMs' obstacles are walked through.
ROCK_CLIMB = {0x4B, 0x4C}
# The highest step onto another floor, in model units (a tile is 16): terrain_collision_manager.c's, none 20 units off.
STEP_HEIGHT = 19.9
# Trainers the road leaves out (the user's: no rival or Team Galactic).
SKIP_TRAINER = ('rival', 'galactic', 'commander', 'team-galactic')


def map_key(const):
    """A map's key in maps.ts (MAP_ROUTE_201: 'Route201', MAP_JUBLIFE: 'Jublife', as sinnoh_data.py's), as Kanto's map names."""
    return ''.join(w.capitalize() for w in const[len('MAP_'):].split('_'))


class Map:
    """One Diamond map, read once: its tiles (sinnoh_maps.tiles), behaviours, heights, events, and its place in its
    matrix. A state of Sunyshore Gym's gears is a map of its own (gear_room), `of` the room."""

    def __init__(self, const):
        self.name = const
        self.id = const
        self.of, self.state = GEARED.get(const, (const, None))
        self.header = {**J.header(self.of)}
        # (Its wild table by its name in encounters.ts, sinnoh_data.py's camel-cased one.)
        self.header['encounters'] = self.header['encounters'] and map_key(self.of)
        self.events = {k: [{**o} for o in v] for k, v in J.events(self.of).items()}
        t = J.tiles(self.of)
        self.ox, self.oy = t['origin']
        self.w, self.h = t['width'], t['height']
        self.rows = t['rows']
        self.lo = t['lo']
        self.heights = J.heights(self.of)
        self.type = self.header['type']
        if const in UPPER:
            self.upper(UPPER[const])
        elif const in GROUND_ONLY:
            # (Those on the floors above aren't here.)
            for k in ('trainers', 'people'):
                self.events[k] = [p for p in self.events[k] if not p.get('h')]
            self.heights = {t: hs[:1] for t, hs in self.heights.items()}
        if self.state is not None:
            self.gears()

    def upper(self, floor):
        """A gym's floor above (Canalave Gym's top one, Byron's: sinnoh_gyms.py's USER_UPPER), its own tiles and people."""
        u = sg.USER_UPPER['canalave']
        self.rows = sg.canalave_floor(u['floor'])
        self.lo = [[0] * self.w for _ in range(self.h)]
        self.heights = {(x, y): [float(u['height'])] for y in range(self.h) for x in range(self.w) if self.rows[y][x] != '#'}
        self.events = {**self.events, 'trainers': [p for p in self.events['trainers'] if p.get('h') == u['height']], 'people': [], 'warps': []}

    def gears(self):
        """The tiles this state of the room's gears leaves unwalkable (its arms are turned away)."""
        room = int(self.of[-1])
        _, regions, states = sg.sunyshore_gears(room)
        off = {(x, z) for i in states[self.state] for x in range(regions[i][0], regions[i][0] + regions[i][2]) for z in range(regions[i][1], regions[i][1] + regions[i][3])}
        off |= set(sg.USER_GEARS['sunyshore']['gaps']) if room == sg.USER_GEARS['sunyshore']['room'] else set()
        self.rows = [''.join('#' if (x, y) in off else c for x, c in enumerate(r)) for y, r in enumerate(self.rows)]
        # A warp leads to the next room as it stands when it's come into (pokeplatinum's InitPersistedMapFeatures: state 0).
        for w in self.events['warps']:
            if w['to'].startswith('MAP_SUNYSHORE_GYM_ROOM'):
                w['to'] += '_STATE_0'

    def inside(self, x, y):
        return 0 <= x < self.w and 0 <= y < self.h

    def char(self, x, y):
        return self.rows[y][x]

    def behavior(self, x, y):
        return self.lo[y][x]

    def encounter(self, x, y):
        """1 a land encounter tile, 2 a water one, 0 none (the behaviour's flags: encounters, and surfable for water)."""
        f = BEHAVIOR_FLAGS.get(self.behavior(x, y), 0)
        return 0 if not f & ENCOUNTER else 2 if f & SURFABLE else 1

    def stand(self, x, y, h=None):
        """The height stood at on a tile, coming from `h` (the nearest floor; None: its highest), or None for a step too
        high or low (STEP_HEIGHT). A tile with none of its own keeps `h`."""
        hs = self.heights.get((x, y))
        if not hs:
            return 0 if h is None else h
        if h is None:
            return hs[-1]
        near = min(hs, key=lambda v: (abs(v - h), -v))
        return near if abs(near - h) <= STEP_HEIGHT else None


# The maps read as another: Sunyshore Gym's rooms, one for each way its gears stand ({map: (its room's map, the state)}),
# Canalave Gym's top floor (over the map of the gym, which is its ground floor).
GEARED = {f'MAP_SUNYSHORE_GYM_ROOM_{r}_STATE_{s}': (f'MAP_SUNYSHORE_GYM_ROOM_{r}', s) for r in (1, 2, 3) for s in range(4)}
UPPER = {'MAP_CANALAVE_GYM_4F': 3}
GEARED['MAP_CANALAVE_GYM_4F'] = ('MAP_CANALAVE_GYM', None)
GROUND_ONLY = {'MAP_CANALAVE_GYM'}
# The gears' buttons, how many states on each turns them (the rooms' coord events and scripts in pokeplatinum:
# SunyshoreGymRoom<n>_…Button, a reverse one 3 on; room 3's sinnoh_gyms.py's).
BUTTONS = {1: {(3, 8): 1, (13, 8): 1}, 2: {(6, 13): 1, (6, 8): 3, (11, 8): 3}, 3: sg.USER_GEARS['sunyshore']['buttons']}


MAPS = {}


def load(const):
    if const not in MAPS:
        MAPS[const] = Map(const)
    return MAPS[const]


class Grid:
    """A map's walkable tiles for an area: water when it surfs, people in the way (not the Cut trees, Strength
    boulders and item balls, walked through or ignored as Kanto's), `fixes` adding tiles."""

    def __init__(self, m, surf, fixes=(), floors=None, blocked=(), slides=True, gone=False, clear=()):
        self.m = m
        self.surf = surf
        # Ice slid across (the user's: as the game, where the leg can still be planned): onto it, on until a tile that
        # isn't ice or something in the way.
        self.slides = slides
        self.fixes = set(fixes)
        # The only tiles walkable (the user's floors and tracks in the card runs' gyms), or None.
        self.floors = floors
        e = m.events
        # People in the way, but the story's (sinnoh_maps: shown only for a scene), walked through as Kanto's story blocks.
        # (Off the main road, `gone`: the trainers the road leaves out, Team Galactic's, gone after the story, not in the way.)
        self.blocked = {(p['x'], p['y']) for p in e['people'] if not p.get('story')} | {(t['x'], t['y']) for t in e['trainers'] if not (gone and t['trainer'].startswith(SKIP_TRAINER))} | set(blocked)
        # (People who step aside in the game, `clear`: Cliff Edge Gate's workmen.)
        self.blocked -= set(clear)
        self.warp_tiles = {(w['x'], w['y']) for w in e['warps']}
        # Rock Climb's walls, climbed whatever their height.
        self.climbs = {(x, y) for y in range(m.h) for x in range(m.w) if m.lo[y][x] in ROCK_CLIMB}

    def ledge(self, x, y):
        return LEDGE_WAYS.get(self.m.char(x, y)) if self.m.inside(x, y) else None

    def water(self, x, y):
        return self.m.inside(x, y) and self.m.char(x, y) == '~'

    def walkable(self, x, y):
        m = self.m
        if not m.inside(x, y) or (x, y) in self.blocked:
            return False
        if (x, y) in self.fixes or (x, y) in self.warp_tiles or (x, y) in self.climbs:
            return True
        if self.floors is not None:
            return (x, y) in self.floors
        c = m.char(x, y)
        if c in LEDGE_WAYS:
            return False
        if c == '~':
            return self.surf
        return c == '.'


# The tiles slid over on the way to a slide's end: {(from, to): [the tiles between]}.
SLIDES = {}


def step(g, x, y, h, d):
    """The height stood at a tile on from (x, y, h), or None where it can't be walked onto (the tile, its height, the ways
    either tile blocks)."""
    dx, dy = DIRS[d]
    nx, ny = x + dx, y + dy
    m = g.m
    if not g.walkable(nx, ny) or d in BLOCKS.get(m.behavior(x, y), ()) or BACK[d] in BLOCKS.get(m.behavior(nx, ny), ()):
        return None
    if (nx, ny) in g.climbs or (x, y) in g.climbs or (nx, ny) in g.fixes or (x, y) in g.fixes or m.behavior(nx, ny) == WATERFALL or m.behavior(x, y) == WATERFALL:
        # (Its nearest floor, however far: climbed. None lower down a slope of ice than it's slid.)
        hs = m.heights.get((nx, ny))
        return min(hs, key=lambda v: abs(v - h)) if hs else h
    nh = m.stand(nx, ny, h)
    # Ice is never slid up (sinnoh_gyms.py's USER_SLIDES: only its stairs climb).
    if nh is not None and nh > h + 1 and ICE in (m.behavior(x, y), m.behavior(nx, ny)) and not {0x49, 0x4A} & {m.behavior(x, y), m.behavior(nx, ny)}:
        return None
    return nh


def neighbours(grids, links, node):
    """The places a step reaches from one (map index, x, y, height): walking, ledge jumps (flag 2), links (flag 1, a fade)
    and slides across ice (flag 4: to where it stops, SLIDES holding the places between)."""
    mi, x, y, h = node
    g = grids[mi]
    for d, (dx, dy) in DIRS.items():
        nx, ny = x + dx, y + dy
        if not g.m.inside(nx, ny):
            continue
        if g.ledge(nx, ny) == d:
            jx, jy = nx + dx, ny + dy
            if g.walkable(jx, jy):
                hs = g.m.heights.get((jx, jy)) or [h]
                yield (mi, jx, jy, min(hs, key=lambda v: abs(v - h))), 2
            continue
        nh = step(g, x, y, h, d)
        if nh is None:
            continue
        if g.slides and g.m.behavior(nx, ny) == ICE:
            path = [(mi, nx, ny, nh)]
            while g.m.behavior(path[-1][1], path[-1][2]) == ICE:
                _, px, py, ph = path[-1]
                on = None if g.ledge(px + dx, py + dy) else step(g, px, py, ph, d)
                if on is None:
                    break
                path.append((mi, px + dx, py + dy, on))
            SLIDES[(node, path[-1])] = path[:-1]
            yield path[-1], 4
        else:
            yield (mi, nx, ny, nh), 0
    for tm, tx, ty in links.get(node[:3], ()):
        # (Across a matrix edge the height goes on; through a warp it's the ground's there.)
        tg = grids[tm]
        near = tg.m.stand(tx, ty, h) if abs(tg.m.ox + tx - g.m.ox - x) + abs(tg.m.oy + ty - g.m.oy - y) == 1 and tg.m.header['matrix'] == g.m.header['matrix'] else None
        yield (tm, tx, ty, tg.m.stand(tx, ty) if near is None else near), 1


# A step's cost (the user's, as Kanto's: through tall grass where it can): onto a wild encounter tile GRASS_STEP, onto any other PLAIN_STEP.
PLAIN_STEP = 4
GRASS_STEP = 1


def bfs(grids, links, start, targets):
    """The cheapest walk from start (a place: its height too) to any of the tiles `targets` (Dijkstra, wild tiles cheaper), the first found on a tie: [(node, flag)], or None."""
    def cost(node):
        mi, x, y, _ = node
        return GRASS_STEP if grids[mi].m.encounter(x, y) else PLAIN_STEP
    prev = {start: None}
    best = {start: 0}
    q = [(0, 0, start)]
    order = 1
    done = set()
    while q:
        d, _, n = heapq.heappop(q)
        if n in done:
            continue
        done.add(n)
        if n[:3] in targets:
            path = []
            while prev[n]:
                p, flag = prev[n]
                path.append((n, flag))
                n = p
            return path[::-1]
        for to, flag in neighbours(grids, links, n):
            nd = d + cost(to)
            if to not in best or nd < best[to]:
                best[to] = nd
                prev[to] = (n, flag)
                heapq.heappush(q, (nd, order, to))
                order += 1
    return None


def build_links(names, grids, extra=()):
    """The leg's links: warps between its maps (to the warp its anchor names), maps beside each other in a matrix (the
    same matrix: a step across their shared edge), and `extra` ((map, x, y) pairs, both ways: the user's carts and panels)."""
    links = collections.defaultdict(list)
    index = {n: i for i, n in enumerate(names)}
    for (am, ax, ay), (bm, bx, by) in extra:
        links[(index[am], ax, ay)].append((index[bm], bx, by))
        links[(index[bm], bx, by)].append((index[am], ax, ay))
    for i, n in enumerate(names):
        m = grids[i].m
        # A gear button: the same tile of the room as it turns the gears to.
        for (x, y), turns in BUTTONS.get(int(m.of[-1]), {}).items() if m.state is not None else ():
            to = f"{m.of}_STATE_{(m.state + turns) % 4}"
            if to in index:
                links[(i, x, y)].append((index[to], x, y))
        for w in m.events['warps']:
            here = (i, w['x'], w['y'])
            if w['to'] in index:
                dm = grids[index[w['to']]].m
                dw = dm.events['warps'][w['anchor']] if w['anchor'] < len(dm.events['warps']) else None
                if dw is None:
                    continue
                links[here].append((index[w['to']], dw['x'], dw['y']))
            elif w['to'] in J.headers and w['to'] not in sm.PLATINUM and J.header(w['to'])['type'] == 'room':
                # A gatehouse: its other warps leading back out onto one of the leg's maps.
                for gi, gw in enumerate(J.events(w['to'])['warps']):
                    if gi == w['anchor'] or gw['to'] not in index:
                        continue
                    ow = grids[index[gw['to']]].m.events['warps'][gw['anchor']]
                    to = (index[gw['to']], ow['x'], ow['y'])
                    if to != here:
                        links[here].append(to)
        for j, o in enumerate(grids):
            om = o.m
            if j == i or om.header['matrix'] != m.header['matrix'] or m.state is not None or om.name in UPPER or m.name in UPPER:
                continue
            # Tiles of map i on its edge, the next tile over in the matrix on map j.
            for y in range(m.h):
                for x in range(m.w):
                    if x not in (0, m.w - 1) and y not in (0, m.h - 1):
                        continue
                    for dx, dy in DIRS.values():
                        gx, gy = m.ox + x + dx, m.oy + y + dy
                        ox, oy = gx - om.ox, gy - om.oy
                        if not m.inside(x + dx, y + dy) and om.inside(ox, oy) and grids[i].walkable(x, y) and o.walkable(ox, oy):
                            links[(i, x, y)].append((j, ox, oy))
    return links


def edge_tile(g, d):
    """The tile a leg starts or ends at on a map edge: the middle of the longest run of walkable tiles along it that go on
    onto the map beside it there (its matrix's: a map's cells can hold tiles walkable in the data but out of reach)."""
    m = g.m
    cells = [(x, 0 if d == 'up' else m.h - 1) for x in range(m.w)] if d in ('up', 'down') else [(0 if d == 'left' else m.w - 1, y) for y in range(m.h)]
    dx, dy = DIRS[d]
    beside = [Grid(load(n), g.surf) for n, side in J.neighbours(m.name).items() if side == d]
    on = lambda c: not beside or any(o.walkable(m.ox + c[0] + dx - o.m.ox, m.oy + c[1] + dy - o.m.oy) for o in beside)
    runs, cur = [], []
    for c in cells:
        if g.walkable(*c) and on(c):
            cur.append(c)
        else:
            if cur:
                runs.append(cur)
            cur = []
    if cur:
        runs.append(cur)
    if not runs:
        raise SystemExit(f'{m.name}: nothing walkable on its {d} edge')
    # The run on the map's biggest walkable area first (padding cells hold small walkable patches), then the longest.
    def area(c):
        seen, q = {c}, [c]
        while q:
            x, y = q.pop()
            for ex, ey in DIRS.values():
                n = (x + ex, y + ey)
                if n not in seen and g.walkable(*n):
                    seen.add(n)
                    q.append(n)
        return len(seen)
    best = max(runs, key=lambda r: (area(r[0]), len(r)))
    return best[len(best) // 2]


def spec_tile(names, grids, spec):
    """A leg's start or end: (map, 'edge', way), (map, 'warp', index or destination map), (map, 'tile', x, y)."""
    mi = names.index(spec[0])
    g = grids[mi]
    if spec[1] == 'edge':
        return (mi, *edge_tile(g, spec[2]))
    if spec[1] == 'warp':
        ws = g.m.events['warps']
        w = ws[spec[2]] if isinstance(spec[2], int) else next(w for w in ws if w['to'] == spec[2])
        return (mi, w['x'], w['y'])
    return (mi, spec[2], spec[3])


def sight_tiles(g, t):
    """The tiles a trainer sees: `sight` tiles straight ahead each way it looks, stopping at anything in the way; with no sight, the tile in front."""
    out = set()
    for d in (DIRS if t['turns'] else [t['face']]):
        dx, dy = DIRS[d]
        for i in range(1, max(1, t['sight']) + 1):
            x, y = t['x'] + dx * i, t['y'] + dy * i
            if not g.walkable(x, y):
                break
            out.add((x, y))
    if not out:
        out = {(t['x'] + dx, t['y'] + dy) for dx, dy in DIRS.values() if g.walkable(t['x'] + dx, t['y'] + dy)}
    return out


def plan_leg(leg, trainers_seen, report):
    """A leg's track (steps [map index, x, y, flags]) and its trainers (with their sight lines), as kanto_areas.py
    plans; sliding across ice, or walking it where the leg can't be planned with slides (reported)."""
    icy = [n for n in leg['maps'] if any(ICE in row for row in load(n).lo)]
    # Slid on every icy map, else walked on the fewest that make the leg plannable and meet the most trainers (one map, then two…).
    tries = [set()] + [set(c) for k in range(1, len(icy) + 1) for c in itertools.combinations(icy, k)]
    best = None
    for walked in tries:
        if best and len(walked) > len(best[0]):
            break
        attempt = []
        try:
            out = plan_leg_once(leg, set(trainers_seen), attempt, walked)
        except SystemExit:
            continue
        if not best or len(out[3]) > len(best[1][3]):
            best = (walked, out, attempt)
    if not best:
        raise SystemExit(f"{leg['maps']}: no plan, slid or walked")
    walked, out, attempt = best
    report.extend(attempt)
    for n in sorted(walked):
        report.append(f'{n}: ice walked, not slid (no plan slides on it)')
    for t in out[3]:
        trainers_seen.add((load(out[0][t['map']]).of, t['key']))
    return out


def plan_leg_once(leg, trainers_seen, report, walked=()):
    names = leg['maps']
    grids = [Grid(load(n), leg.get('surf', False), set(leg.get('fixes', {}).get(n, ())), leg.get('floors', {}).get(n), leg.get('blocked', {}).get(n, ()), n not in walked, leg.get('every_table', False), leg.get('clear', {}).get(n, ())) for n in names]
    links = build_links(names, grids, leg.get('links', ()))
    start = spec_tile(names, grids, leg['start'])
    end = spec_tile(names, grids, leg['end'])
    place = lambda t: (*t, grids[t[0]].m.stand(t[1], t[2]))
    start = place(start)
    trainers = []
    for mi, n in enumerate(names):
        for t in grids[mi].m.events['trainers']:
            k = t['trainer']
            if leg.get('boss') and k != leg['boss']:
                continue
            if k.startswith(SKIP_TRAINER) or (load(n).of, k) in trainers_seen or k in leg.get('skip', ()):
                continue
            trainers.append({'key': k, 'map': mi, 'x': t['x'], 'y': t['y'], 'sprite': t['sprite'], 'face': t['face'], 'time': t.get('time'),
                             'sight': {(mi, x, y) for x, y in sight_tiles(grids[mi], t)}})
    if leg.get('path'):
        # The user's track (Pastoria Gym's): walked as it is, each trainer met where it first comes into their sight,
        # its steps in `under` below the raised floor (flag 8).
        track, h = [], min(grids[0].m.heights.get(leg['path'][0], [0]))
        for i, (x, y) in enumerate(leg['path']):
            # (The way's own: its nearest floor from the last; two floors down is a gap the floating bridge fills at another
            # level of the water, crossed at the height he's at.)
            near = min(grids[0].m.heights.get((x, y), [h]), key=lambda v: abs(v - h))
            h = near if abs(near - h) < 64 else h
            track.append(((0, x, y, h), 8 if i in leg['under'] else 0))
        order = []
        for node, _ in track:
            order += [t for t in trainers if t not in order and node[:3] in t['sight']]
        if not order or order[-1]['key'] not in leg.get('last', ()):
            raise SystemExit(f"{names}: the track doesn't end at {leg.get('last')}")
        for t in [t for t in trainers if t not in order]:
            report.append(f"{names[t['map']]}: {t['key']} out of reach")
        return names, grids, track, order
    last = [t for t in trainers if t['key'] in leg.get('last', ())]
    pending = [t for t in trainers if t not in last]
    via = [mi for mi, n in enumerate(names) if n in leg.get('via', ())]
    track = [(start, 0)]
    here = start
    order = []
    visited = {start[0]}

    def met_now(n):
        """The trainers whose sight the place is in, met (the same one in another state of the gears with them)."""
        for t in list(pending):
            if t in pending and n[:3] in t['sight']:
                order.append(t)
                for o in [o for o in pending if o['key'] == t['key']]:
                    pending.remove(o)

    def walk(path):
        nonlocal here
        prev = here
        for node, flag in path:
            # A slide's tiles each a step (flag 4), its end too.
            for n in SLIDES.get((prev, node), []) if flag == 4 else []:
                track.append((n, 4))
                met_now(n)
            prev = node
            track.append((node, flag))
            visited.add(node[0])
            met_now(node)
        if path:
            here = path[-1][0]

    while pending or any(v not in visited for v in via):
        targets = set().union(*(t['sight'] for t in pending)) if pending else set()
        for v in via:
            if v not in visited:
                targets |= {(v, x, y) for y in range(grids[v].m.h) for x in range(grids[v].m.w) if grids[v].walkable(x, y)}
        path = bfs(grids, links, here, targets)
        if path is None:
            for t in pending:
                report.append(f"{names[t['map']]}: {t['key']} out of reach")
            pending.clear()
            if any(v not in visited for v in via):
                raise SystemExit(f"{names}: can't reach {[names[v] for v in via if v not in visited]}")
            break
        walk(path)
    if last:
        # (Its leader, in whichever state of the gears they're reached.)
        path = bfs(grids, links, here, set().union(*(t['sight'] for t in last)))
        if path is None:
            raise SystemExit(f"{names}: can't reach {last[0]['key']}")
        walk(path)
        order.append(next(t for t in last if here[:3] in t['sight']))
    if not leg.get('ends_at_last'):
        wild = lambda node: grids[node[0]].m.encounter(node[1], node[2]) != 0
        if not leg.get('no_wild') and not any(wild(n) for n, _ in track):
            tiles = {(mi, x, y) for mi, g in enumerate(grids) for y in range(g.m.h) for x in range(g.m.w) if g.walkable(x, y) and wild((mi, x, y))}
            while tiles:
                detour = bfs(grids, links, here, tiles)
                if detour is None:
                    break
                if bfs(grids, links, detour[-1][0], {end}) is not None:
                    walk(detour)
                    break
                tiles.discard(detour[-1][0][:3])
        if leg.get('every_table'):
            # Off the main road (kanto_areas.py's, the user's: every Pokémon of the place can be grinded for): into a
            # patch of each of its maps' wild tables (land, and water where it surfs) the track hasn't walked yet, nearest first.
            def reach(node):
                """Every tile a walk from `node` can get to (ledges one way)."""
                seen, q = {node}, collections.deque([node])
                while q:
                    n = q.popleft()
                    for to, _ in neighbours(grids, links, n):
                        if to not in seen:
                            seen.add(to)
                            q.append(to)
                return {n[:3] for n in seen}

            def into_patch(tiles, keep=()):
                """Into the middle of the nearest patch of `tiles` the leg's end, and each of `keep`'s tile sets, can still be
                reached from (the Ruins of Alph's west grass is above ledges: never walked into its water first); the tile
                reached, or None."""
                # Each wild tile's steps from the patch's edge (an edge tile: one with a walkable tile beside it that isn't wild).
                depth = {}
                q = collections.deque()
                for n in tiles:
                    mi, x, y = n
                    if any(grids[mi].walkable(x + dx, y + dy) and (mi, x + dx, y + dy) not in tiles for dx, dy in DIRS.values()):
                        depth[n] = 0
                        q.append(n)
                while q:
                    n = q.popleft()
                    mi, x, y = n
                    for dx, dy in DIRS.values():
                        o = (mi, x + dx, y + dy)
                        if o in tiles and o not in depth:
                            depth[o] = depth[n] + 1
                            q.append(o)
                deep = {n for n, d in depth.items() if d >= 2}
                patch = deep or {n for n, d in depth.items() if d >= 1} or set(tiles)
                while patch:
                    detour = bfs(grids, links, here, patch)
                    if detour is None:
                        return None
                    there = reach(detour[-1][0]) if keep else ()
                    if bfs(grids, links, detour[-1][0], {end}) is not None and all(there & k for k in keep):
                        walk(detour)
                        return detour[-1][0]
                    patch.discard(detour[-1][0][:3])
                return None

            def met(mi, e):
                return any(n[0] == mi and wild_kind(grids[mi].m, n[1], n[2]) == e for n, _ in track)
            missed = set()
            while True:
                groups = [(mi, e) for mi, g in enumerate(grids) for e in wild_tables(g.m) if (e == 1 or g.surf) and (mi, e) not in missed and not met(mi, e)]
                if not groups:
                    break
                each = {(mi, e): {(mi, x, y) for y in range(grids[mi].m.h) for x in range(grids[mi].m.w) if grids[mi].walkable(x, y) and wild_kind(grids[mi].m, x, y) == e} for mi, e in groups}
                # Each table a patch of its own, the nearest first, into one whose detour leaves the others still
                # reachable from here reachable (the Ruins of Alph's grass, above ledges, before its water).
                now = reach(here)
                nearest = sorted(groups, key=lambda g: len(bfs(grids, links, here, each[g]) or ()) if each[g] & now else 1e9)
                done = next((g for g in nearest if each[g] & now and into_patch(each[g], [each[o] for o in groups if o != g and each[o] & now]) is not None), None)
                if done is None:
                    report.extend(f"{names[mi]}: its {'land' if e == 1 else 'water'} Pokémon out of reach" for mi, e in groups)
                    missed.update(groups)
        path = bfs(grids, links, here, {end})
        if path is None:
            raise SystemExit(f'{names}: no way from {here} to the end {end}')
        walk(path)
    for t in order:
        trainers_seen.add((load(names[t['map']]).of, t['key']))
    return names, grids, track, order


# ---- The run's areas on Johto's main road, in the game's order (the user's: from New Bark Town; the list to be checked against the game's path) ----
def edge(m, d):
    return (m, 'edge', d)


def warp(m, w):
    return (m, 'warp', w)


def leg(maps, start, end, **kw):
    return {'maps': maps, 'start': start, 'end': end, **kw}


def route(area_id, name, legs, kind='route', **kw):
    return {'id': area_id, 'name': name, 'kind': kind, 'legs': legs, **kw}


def rects(rs):
    return {(x, y) for l, t, r, b in rs for y in range(t, b + 1) for x in range(l, r + 1)}


def gym_fixes(m):
    """The user's fixes to a gym in the card runs (tools/routes/dp/sinnoh_gyms.py's USER_ tables): Pastoria Gym's track,
    the one way round its walls as its water would have the player, walked as it is (the leg's `path`, its steps below the
    raised floor `under`); Canalave Gym's ground floor only along its track, then ridden up its lift to Byron's floor."""
    if m == 'MAP_PASTORIA_GYM':
        track = sg.USER_TRACKS['pastoria']
        tiles, under = [track['start']], set()
        for part in track['legs']:
            on = sg.track_tiles({'start': tiles[-1], 'legs': [part]})[1:]
            if part.get('under'):
                under |= set(range(len(tiles) - 1, len(tiles) + len(on)))
            tiles += on
        return {'path': tiles, 'under': under}
    if m == 'MAP_CANALAVE_GYM_4F':
        u, rows = sg.USER_UPPER['canalave'], sg.USER_UPPER['canalave']['rows']
        return {'floors': {'MAP_CANALAVE_GYM': {(x, y - rows) for x, y in sg.track_tiles(sg.USER_TRACKS['canalave'])}},
                'links': [(('MAP_CANALAVE_GYM', *u['lift'][1:]), (m, *u['arrive']))]}
    return {}


def gym(area_id, name, town, m, leader, badge, maps=None, **kw):
    """A gym: in at its door (its first room's lowest warp; the tile above it), to its leader, met last; `maps` its rooms
    when it has several, the leader's last; the user's fixes from the card runs' gym (gym_fixes)."""
    first = (maps or [m])[0]
    door = max(load(first).events['warps'], key=lambda w: w['y'])
    kw = {**gym_fixes((maps or [m])[-1]), **kw}
    return {'id': area_id, 'name': name, 'kind': 'gym', 'town': town, 'badge': badge, 'leader': leader,
            'legs': [leg(maps or [m], (first, 'tile', door['x'], door['y'] - 1), None, last=(leader,), ends_at_last=True, **kw)]}


def league(area_id, name, m, boss, **kw):
    """A League room: in at its lowest warp, to its boss; the door the game shuts behind the player (the blocked tiles
    straight up from the entrance to the room) open."""
    e = load(m).events
    door = max(e['warps'], key=lambda w: w['y'])
    g = Grid(load(m), False)
    shut = []
    y = door['y'] - 1
    while y > 0 and g.walkable(door['x'], y):
        y -= 1
    while y > 0 and not g.walkable(door['x'], y):
        shut.append((door['x'], y))
        y -= 1
    return {'id': area_id, 'name': name, 'kind': 'league', 'leader': boss,
            'legs': [leg([m], (m, 'tile', door['x'], door['y'] - 1), None, last=(boss,), ends_at_last=True, boss=boss, fixes={m: shut}, **kw)]}


def town(area_id, name, m, gym=None, **kw):
    return {'id': area_id, 'name': name, 'kind': 'town', 'map': m, 'gym': gym, **kw}


def legend(area_id, name, m, dex, level, sprite, model, steps=4, surf=False, opens='pokemon-league'):
    """A legendary Pokémon (WalkArea.legend, kanto_areas.py's): once the run reaches the Pokémon League, picked on the Town
    Map; the run walks `steps` tiles up to it where the game has it, meeting nothing on the way, and battles it at
    Diamond's level. (None yet: a later step, as Johto's and Hoenn's were.)"""
    g = Grid(load(m), surf)
    # (The first with a walkable tile in front: the Burned Tower's Suicune in its pen faces a wall, its other one doesn't.)
    face_of = lambda p: sm.FIXED_FACING.get(p['movement'], p['face'])
    who = next(p for p in load(m).events['people'] if p['sprite'] == sprite and g.walkable(p['x'] + DIRS[face_of(p)][0], p['y'] + DIRS[face_of(p)][1]))
    x, y, face = who['x'], who['y'], face_of(who)
    g.blocked.add((x, y))
    dx, dy = DIRS[face]
    stand = (x + dx, y + dy)
    dist = {stand: 0}
    q = collections.deque([stand])
    while q:
        cx, cy = q.popleft()
        for ex, ey in DIRS.values():
            n = (cx + ex, cy + ey)
            if n not in dist and g.walkable(*n):
                dist[n] = dist[(cx, cy)] + 1
                q.append(n)
    # In front of it, the most straight ahead (never behind it, coming round).
    ahead = lambda n: (n[0] - x) * dx + (n[1] - y) * dy
    far = [n for n, d in dist.items() if d == steps and ahead(n) > 0] or [max((n for n in dist if ahead(n) > 0), key=dist.get)]
    start = min(far, key=lambda n: (abs((n[0] - x) * dy) + abs((n[1] - y) * dx), -ahead(n), n))
    return {'id': area_id, 'name': name, 'kind': 'dungeon', 'opens': opens,
            'legend': {'species': dex, 'level': level, 'map': 0, 'x': x, 'y': y, 'face': face, 'sprite': 'dp/' + model},
            'legs': [leg([m], (m, 'tile', *start), (m, 'tile', *stand), no_wild=True, surf=surf, blocked={m: [(x, y)]})]}


def optional(area_id, name, kind, opens, legs):
    """An area off the main road (WalkArea.opens, kanto_areas.py's): grinded in from the Town Map once the run has reached
    `opens`, its legs walking into every wild table of their maps (`every_table`)."""
    return {'id': area_id, 'name': name, 'kind': kind, 'opens': opens, 'legs': [{**lg, 'every_table': True} for lg in legs]}


AREAS = [
    # A run starts at Lake Verity, where the game's first Pokémon is picked from Professor Rowan's briefcase: out of its
    # gate, then east along Route 201.
    route('route-201', 'Route 201', [leg(['MAP_VERITY_LAKEFRONT', 'MAP_ROUTE_201'], warp('MAP_VERITY_LAKEFRONT', 'MAP_LAKE_VERITY'), edge('MAP_ROUTE_201', 'right'))]),
    town('sandgem-town', 'Sandgem Town', 'MAP_SANDGEM'),
    route('route-202', 'Route 202', [leg(['MAP_SANDGEM', 'MAP_ROUTE_202'], edge('MAP_SANDGEM', 'up'), edge('MAP_ROUTE_202', 'up'))]),
    town('jubilife-city', 'Jubilife City', 'MAP_JUBLIFE'),
    route('route-203', 'Route 203', [leg(['MAP_ROUTE_203'], edge('MAP_ROUTE_203', 'left'), warp('MAP_ROUTE_203', 'MAP_OREBURGH_GATE_1F'))]),
    route('oreburgh-gate', 'Oreburgh Gate', [leg(['MAP_OREBURGH_GATE_1F'], warp('MAP_OREBURGH_GATE_1F', 'MAP_ROUTE_203'), warp('MAP_OREBURGH_GATE_1F', 'MAP_OREBURGH'))], kind='dungeon'),
    town('oreburgh-city', 'Oreburgh City', 'MAP_OREBURGH', 'oreburgh-gym'),
    gym('oreburgh-gym', 'Oreburgh Gym', 'oreburgh-city', 'MAP_OREBURGH_GYM', 'leader-roark', 'Coal'),
    # Back through Jubilife City, north by the Ravaged Path's Rock Smash rocks.
    route('route-204', 'Route 204', [leg(['MAP_ROUTE_204_SOUTH', 'MAP_RAVAGED_PATH', 'MAP_ROUTE_204_NORTH'], edge('MAP_ROUTE_204_SOUTH', 'down'), edge('MAP_ROUTE_204_NORTH', 'up'), via=('MAP_RAVAGED_PATH',))]),
    town('floaroma-town', 'Floaroma Town', 'MAP_FLOAROMA'),
    route('route-205', 'Route 205', [leg(['MAP_ROUTE_205_SOUTH'], edge('MAP_ROUTE_205_SOUTH', 'left'), edge('MAP_ROUTE_205_SOUTH', 'up'))]),
    route('eterna-forest', 'Eterna Forest', [leg(['MAP_ETERNA_FOREST_INTERIOR', 'MAP_ROUTE_205_NORTH'], warp('MAP_ETERNA_FOREST_INTERIOR', 'MAP_ROUTE_205_SOUTH'), edge('MAP_ROUTE_205_NORTH', 'right'))], kind='dungeon'),
    town('eterna-city', 'Eterna City', 'MAP_ETERNA', 'eterna-gym'),
    gym('eterna-gym', 'Eterna Gym', 'eterna-city', 'MAP_ETERNA_GYM', 'leader-gardenia', 'Forest'),
    # Down the Cycling Road to its south gatehouse, then Route 207 to Mt. Coronet.
    route('route-206', 'Routes 206 and 207', [leg(['MAP_ROUTE_206', 'MAP_ROUTE_207'], warp('MAP_ROUTE_206', 'MAP_ETERNA_ROUTE_206_GATEHOUSE'), warp('MAP_ROUTE_207', 'MAP_MOUNT_CORONET_SOUTH_1F'))]),
    route('mt-coronet', 'Mt. Coronet', [leg(['MAP_MOUNT_CORONET_SOUTH_1F'], warp('MAP_MOUNT_CORONET_SOUTH_1F', 'MAP_ROUTE_207'), warp('MAP_MOUNT_CORONET_SOUTH_1F', 'MAP_ROUTE_208'))], kind='dungeon'),
    route('route-208', 'Route 208', [leg(['MAP_ROUTE_208'], warp('MAP_ROUTE_208', 'MAP_MOUNT_CORONET_SOUTH_1F'), warp('MAP_ROUTE_208', 'MAP_HEARTHOME_ROUTE_208_GATEHOUSE'))]),
    town('hearthome-city', 'Hearthome City', 'MAP_HEARTHOME'),
    route('route-209', 'Route 209', [leg(['MAP_ROUTE_209'], warp('MAP_ROUTE_209', 'MAP_HEARTHOME_ROUTE_209_GATEHOUSE'), edge('MAP_ROUTE_209', 'up'))]),
    town('solaceon-town', 'Solaceon Town', 'MAP_SOLACEON'),
    route('route-210', 'Routes 210 and 215', [leg(['MAP_ROUTE_210_SOUTH', 'MAP_ROUTE_215'], edge('MAP_ROUTE_210_SOUTH', 'down'), warp('MAP_ROUTE_215', 'MAP_VEILSTONE_ROUTE_215_GATEHOUSE'))]),
    # Veilstone's Department Store: its 1F (medicine, balls), 2F (X items, vitamins, and the evolution stones: sinnoh_data.py's 'stones', as Johto's and Hoenn's stores), shown by the 1F's clerk; its 3F's TMs are the run's TM list's.
    town('veilstone-city', 'Veilstone City', 'MAP_VEILSTONE', 'veilstone-gym', stores=['MAP_VEILSTONE_DEPARTMENT_STORE_1F', 'MAP_VEILSTONE_DEPARTMENT_STORE_2F']),
    gym('veilstone-gym', 'Veilstone Gym', 'veilstone-city', 'MAP_VEILSTONE_GYM', 'leader-maylene', 'Cobble'),
    route('route-214', 'Routes 214 and 213', [leg(['MAP_ROUTE_214', 'MAP_VALOR_LAKEFRONT', 'MAP_ROUTE_213'], warp('MAP_ROUTE_214', 'MAP_ROUTE_214_VEILSTONE_GATEHOUSE'), warp('MAP_ROUTE_213', 'MAP_ROUTE_213_PASTORIA_GATEHOUSE'))]),
    town('pastoria-city', 'Pastoria City', 'MAP_PASTORIA', 'pastoria-gym'),
    gym('pastoria-gym', 'Pastoria Gym', 'pastoria-city', 'MAP_PASTORIA_GYM', 'leader-wake', 'Fen'),
    route('route-212', 'Route 212', [leg(['MAP_ROUTE_212_SOUTH', 'MAP_ROUTE_212_NORTH'], edge('MAP_ROUTE_212_SOUTH', 'right'), warp('MAP_ROUTE_212_NORTH', 'MAP_HEARTHOME_ROUTE_212_GATEHOUSE'))]),
    town('hearthome-city-gym', 'Hearthome City', 'MAP_HEARTHOME', 'hearthome-gym'),
    gym('hearthome-gym', 'Hearthome Gym', 'hearthome-city-gym', 'MAP_HEARTHOME_GYM_PT_LEADER_ROOM', 'leader-fantina', 'Relic',
        maps=['MAP_HEARTHOME_GYM_PT_ENTRANCE', 'MAP_HEARTHOME_GYM_PT_ROOM_1', 'MAP_HEARTHOME_GYM_PT_ROOM_2', 'MAP_HEARTHOME_GYM_PT_LEADER_ROOM']),
    # North past the Psyduck to Celestic Town, where Cynthia's grandmother gives Surf; then, back by Jubilife City, over Route 218's water.
    route('route-210-north', 'Route 210 (north)', [leg(['MAP_ROUTE_210_SOUTH', 'MAP_ROUTE_210_NORTH'], edge('MAP_ROUTE_210_SOUTH', 'right'), edge('MAP_ROUTE_210_NORTH', 'left'), via=('MAP_ROUTE_210_NORTH',))]),
    town('celestic-town', 'Celestic Town', 'MAP_CELESTIC', mart=False),
    route('route-218', 'Route 218', [leg(['MAP_ROUTE_218'], warp('MAP_ROUTE_218', 'MAP_ROUTE_218_JUBLIFE_GATEHOUSE'), warp('MAP_ROUTE_218', 'MAP_ROUTE_218_CANALAVE_GATEHOUSE'), surf=True)]),
    town('canalave-city', 'Canalave City', 'MAP_CANALAVE'),
    # By Sailor Eldritch's boat, down to its B3F and out, before Byron's gym (the card runs' Canalave route).
    route('iron-island', 'Iron Island', [leg(['MAP_IRON_ISLAND_1F', 'MAP_IRON_ISLAND_B1F_ROOM_2', 'MAP_IRON_ISLAND_B2F_ROOM_2', 'MAP_IRON_ISLAND_B3F'], warp('MAP_IRON_ISLAND_1F', 'MAP_IRON_ISLAND_EXTERIOR'), warp('MAP_IRON_ISLAND_B3F', 'MAP_IRON_ISLAND_EXTERIOR'),
        # (Its platform lifts, ridden between the floor above and the pit, as the card runs' USER_LIFTS.)
        links=[(('MAP_IRON_ISLAND_B1F_ROOM_2', 11, 22), ('MAP_IRON_ISLAND_B1F_ROOM_2', 11, 23)), (('MAP_IRON_ISLAND_B2F_ROOM_2', 19, 43), ('MAP_IRON_ISLAND_B2F_ROOM_2', 19, 44)), (('MAP_IRON_ISLAND_B3F', 9, 11), ('MAP_IRON_ISLAND_B3F', 9, 10))],
        via=('MAP_IRON_ISLAND_B1F_ROOM_2', 'MAP_IRON_ISLAND_B2F_ROOM_2'))], kind='dungeon'),
    town('canalave-city-gym', 'Canalave City', 'MAP_CANALAVE', 'canalave-gym'),
    gym('canalave-gym', 'Canalave Gym', 'canalave-city-gym', 'MAP_CANALAVE_GYM_4F', 'leader-byron', 'Mine', maps=['MAP_CANALAVE_GYM', 'MAP_CANALAVE_GYM_4F']),
    # From Eterna City through Mt. Coronet's north side to the snow.
    route('route-211', 'Route 211', [leg(['MAP_ROUTE_211_WEST', 'MAP_MOUNT_CORONET_NORTH_1F_ROOM_1', 'MAP_MOUNT_CORONET_B1F', 'MAP_MOUNT_CORONET_NORTH_1F_ROOM_2'], edge('MAP_ROUTE_211_WEST', 'left'), warp('MAP_MOUNT_CORONET_NORTH_1F_ROOM_2', 'MAP_ROUTE_216'), surf=True)]),
    route('route-216', 'Routes 216 and 217', [leg(['MAP_ROUTE_216', 'MAP_ROUTE_217', 'MAP_ACUITY_LAKEFRONT'], warp('MAP_ROUTE_216', 'MAP_MOUNT_CORONET_NORTH_1F_ROOM_2'), edge('MAP_ACUITY_LAKEFRONT', 'right'))]),
    town('snowpoint-city', 'Snowpoint City', 'MAP_SNOWPOINT', 'snowpoint-gym'),
    gym('snowpoint-gym', 'Snowpoint Gym', 'snowpoint-city', 'MAP_SNOWPOINT_GYM', 'leader-candice', 'Icicle'),
    route('route-222', 'Route 222', [leg(['MAP_VALOR_LAKEFRONT', 'MAP_ROUTE_222'], edge('MAP_VALOR_LAKEFRONT', 'up'), warp('MAP_ROUTE_222', 'MAP_ROUTE_222_SUNYSHORE_GATEOUSE'))]),
    town('sunyshore-city', 'Sunyshore City', 'MAP_SUNYSHORE', 'sunyshore-gym'),
    gym('sunyshore-gym', 'Sunyshore Gym', 'sunyshore-city', 'MAP_SUNYSHORE_GYM_ROOM_3_STATE_0', 'leader-volkner', 'Beacon', maps=[f'MAP_SUNYSHORE_GYM_ROOM_{r}_STATE_{s}' for r in (1, 2, 3) for s in range(4)]),
    route('route-223', 'Route 223', [leg(['MAP_SUNYSHORE', 'MAP_ROUTE_223', 'MAP_POKEMON_LEAGUE'], edge('MAP_SUNYSHORE', 'up'), warp('MAP_POKEMON_LEAGUE', 2), surf=True)]),
    route('victory-road', 'Victory Road', [leg(['MAP_VICTORY_ROAD_1F', 'MAP_VICTORY_ROAD_2F', 'MAP_VICTORY_ROAD_B1F'], warp('MAP_VICTORY_ROAD_1F', 7), warp('MAP_VICTORY_ROAD_1F', 8), surf=True, via=('MAP_VICTORY_ROAD_2F', 'MAP_VICTORY_ROAD_B1F'))], kind='dungeon'),
    town('pokemon-league', 'Pokémon League', 'MAP_POKEMON_LEAGUE', 'aaron'),
    league('aaron', "Aaron's room", 'MAP_POKEMON_LEAGUE_AARON_ROOM', 'elite-four-aaron'),
    league('bertha', "Bertha's room", 'MAP_POKEMON_LEAGUE_BERTHA_ROOM', 'elite-four-bertha'),
    league('flint', "Flint's room", 'MAP_POKEMON_LEAGUE_FLINT_ROOM', 'elite-four-flint'),
    league('lucian', "Lucian's room", 'MAP_POKEMON_LEAGUE_LUCIAN_ROOM', 'elite-four-lucien-lucian'),
    league('cynthia', "Cynthia's room", 'MAP_POKEMON_LEAGUE_CYNTHIA_ROOM', 'champion-cynthia'),
    # Off the main road (kanto_areas.py's rule, the user's, 2026-12-17: every place with wild Pokémon the road doesn't
    # walk), each opened by the road area the run first passes it from; the Battle Zone, Routes 224 to 230, Victory Road's
    # back, Sendoff Spring, Turnback Cave and Snowpoint Temple, the game's after the League, by the Pokémon League (the
    # Beacon Badge: areaOpen), and Mt. Coronet's way up to Spear Pillar by Snowpoint Gym, as the story has it (mine, to check
    # with the user). Every room of a place is walked, even where they share a table (the user's, 2026-12-18: the Solaceon
    # Ruins' Unown rooms, Turnback Cave's rooms, each stage of the Ruin Maniac's cave as it's dug further).
    # (Lake Verity as it is after the starter's scene, its water by its shore: the map the game shows from then on.)
    optional('lake-verity', 'Lake Verity', 'dungeon', 'route-201', [leg(['MAP_LAKE_VERITY_GALACTIC'], warp('MAP_LAKE_VERITY_GALACTIC', 'MAP_VERITY_LAKEFRONT'), None, surf=True)]),
    optional('oreburgh-mine', 'Oreburgh Mine', 'dungeon', 'oreburgh-city', [leg(['MAP_OREBURGH_MINE_B1F', 'MAP_OREBURGH_MINE_B2F'], warp('MAP_OREBURGH_MINE_B1F', 'MAP_OREBURGH'), None, surf=True)]),
    optional('oreburgh-gate-b1f', 'Oreburgh Gate (B1F)', 'dungeon', 'oreburgh-gate', [leg(['MAP_OREBURGH_GATE_B1F'], warp('MAP_OREBURGH_GATE_B1F', 'MAP_OREBURGH_GATE_1F'), None, surf=True)]),
    optional('valley-windworks', 'Valley Windworks', 'route', 'route-205', [leg(['MAP_VALLEY_WINDWORKS_EXTERIOR'], edge('MAP_VALLEY_WINDWORKS_EXTERIOR', 'left'), None, surf=True)]),
    optional('fuego-ironworks', 'Fuego Ironworks', 'route', 'route-205', [leg(['MAP_FUEGO_IRONWORKS_EXTERIOR'], warp('MAP_FUEGO_IRONWORKS_EXTERIOR', 0), None, surf=True)]),
    optional('old-chateau', 'Old Chateau', 'dungeon', 'eterna-forest', [
        leg(['MAP_OLD_CHATEAU_ENTRANCE', 'MAP_OLD_CHATEAU_1F', 'MAP_OLD_CHATEAU_2F_SIDE_ROOMS', 'MAP_OLD_CHATEAU_2F_CORRIDOR'] + [f'MAP_OLD_CHATEAU_2F_ROOM_{r}' for r in range(1, 6)],
            warp('MAP_OLD_CHATEAU_ENTRANCE', 'MAP_ETERNA_FOREST_INTERIOR'), None)]),
    # (In at its main entrance, then at the one under the Cycling Road, whose way leads down to B1F.)
    optional('wayward-cave', 'Wayward Cave', 'dungeon', 'route-206', [leg(['MAP_WAYWARD_CAVE_1F'], warp('MAP_WAYWARD_CAVE_1F', 1), None), leg(['MAP_WAYWARD_CAVE_1F', 'MAP_WAYWARD_CAVE_B1F'], warp('MAP_WAYWARD_CAVE_1F', 0), None, via=('MAP_WAYWARD_CAVE_B1F',))]),
    optional('lost-tower', 'Lost Tower', 'dungeon', 'route-209', [leg([f'MAP_ROUTE_209_LOST_TOWER_{f}F' for f in range(1, 6)], warp('MAP_ROUTE_209_LOST_TOWER_1F', 'MAP_ROUTE_209'), None)]),
    optional('solaceon-ruins', 'Solaceon Ruins', 'dungeon', 'solaceon-town', [
        leg(['MAP_SOLACEON_RUINS_1F_MAIN_ROOM', 'MAP_SOLACEON_RUINS_B1F_MAIN_ROOM', 'MAP_SOLACEON_RUINS_B2F_MAIN_ROOM', 'MAP_SOLACEON_RUINS_B3F_MAIN_ROOM_1', 'MAP_SOLACEON_RUINS_B3F_MAIN_ROOM_2', 'MAP_SOLACEON_RUINS_B4F_MAIN_ROOM']
            + ['MAP_SOLACEON_RUINS_1F_ROOM_1', 'MAP_SOLACEON_RUINS_1F_ROOM_2'] + [f'MAP_SOLACEON_RUINS_B{f}F_ROOM_{r}' for f, rooms in ((1, 2), (2, 2), (3, 3), (4, 3)) for r in range(1, rooms + 1)],
            warp('MAP_SOLACEON_RUINS_1F_MAIN_ROOM', 'MAP_SOLACEON'), None, via=('MAP_SOLACEON_RUINS_B4F_MAIN_ROOM',))]),
    # (Its last stage through to the Solaceon Ruins' 2F, where it comes out; then its first two, as the Ruin Maniac digs.)
    optional('maniac-tunnel', 'Maniac Tunnel', 'dungeon', 'route-214', [leg(['MAP_RUIN_MANIAC_CAVE_STAGE_3', 'MAP_SOLACEON_RUINS_2F'], warp('MAP_RUIN_MANIAC_CAVE_STAGE_3', 'MAP_ROUTE_214'), None, via=('MAP_SOLACEON_RUINS_2F',))]
        + [leg([f'MAP_RUIN_MANIAC_CAVE_STAGE_{n}'], warp(f'MAP_RUIN_MANIAC_CAVE_STAGE_{n}', 'MAP_ROUTE_214'), None) for n in (1, 2)]),
    optional('lake-valor', 'Lake Valor', 'dungeon', 'route-214', [leg(['MAP_LAKE_VALOR'], warp('MAP_LAKE_VALOR', 3), None, surf=True)]),
    optional('great-marsh', 'Great Marsh', 'route', 'pastoria-city', [leg([f'MAP_GREAT_MARSH_AREA_{a}' for a in range(6, 0, -1)], warp('MAP_GREAT_MARSH_AREA_6', 0), None)]),
    optional('trophy-garden', 'Trophy Garden', 'route', 'route-212', [leg(['MAP_TROPHY_GARDEN'], warp('MAP_TROPHY_GARDEN', 0), None, surf=True)]),
    # Iron Island's other rooms and its shore's water, from its 1F (its lift ridden as the road's).
    optional('iron-island-rooms', 'Iron Island (other rooms)', 'dungeon', 'iron-island', [
        leg(['MAP_IRON_ISLAND_EXTERIOR', 'MAP_IRON_ISLAND_1F', 'MAP_IRON_ISLAND_B1F_ROOM_1', 'MAP_IRON_ISLAND_B1F_ROOM_2', 'MAP_IRON_ISLAND_B2F_ROOM_1'], warp('MAP_IRON_ISLAND_1F', 'MAP_IRON_ISLAND_EXTERIOR'), None, surf=True,
            links=[(('MAP_IRON_ISLAND_B1F_ROOM_2', 11, 22), ('MAP_IRON_ISLAND_B1F_ROOM_2', 11, 23))], via=('MAP_IRON_ISLAND_B1F_ROOM_1', 'MAP_IRON_ISLAND_B2F_ROOM_1'))]),
    optional('route-211-east', 'Route 211 (east)', 'route', 'celestic-town', [leg(['MAP_ROUTE_211_EAST'], edge('MAP_ROUTE_211_EAST', 'right'), None)]),
    optional('lake-acuity', 'Lake Acuity', 'dungeon', 'route-216', [leg(['MAP_LAKE_ACUITY_GALACTIC'], warp('MAP_LAKE_ACUITY_GALACTIC', 3), None, surf=True)]),
    optional('mt-coronet-peak', 'Mt. Coronet (upper floors)', 'dungeon', 'snowpoint-gym', [
        leg(['MAP_MOUNT_CORONET_SOUTH_2F', 'MAP_MOUNT_CORONET_SOUTH_3F', 'MAP_MOUNT_CORONET_SOUTH_MOUNTAINSIDE', 'MAP_MOUNT_CORONET_4F_ROOM_1', 'MAP_MOUNT_CORONET_NORTH_MOUNTAINSIDE', 'MAP_MOUNT_CORONET_4F_ROOM_3', 'MAP_MOUNT_CORONET_5F', 'MAP_MOUNT_CORONET_6F', 'MAP_MOUNT_CORONET_TUNNEL_ROOM'],
            warp('MAP_MOUNT_CORONET_SOUTH_2F', 'MAP_MOUNT_CORONET_SOUTH_1F'), warp('MAP_MOUNT_CORONET_TUNNEL_ROOM', 'MAP_MOUNT_CORONET_NORTH_1F_ROOM_1'), surf=True,
            via=('MAP_MOUNT_CORONET_6F',))]),
    optional('route-219', 'Routes 219, 220 and 221', 'route', 'sandgem-town', [leg(['MAP_ROUTE_219', 'MAP_ROUTE_220', 'MAP_ROUTE_221'], edge('MAP_ROUTE_219', 'up'), None, surf=True, via=('MAP_ROUTE_221',))]),
    optional('sendoff-spring', 'Sendoff Spring', 'dungeon', 'pokemon-league', [leg(['MAP_SPRING_PATH', 'MAP_SENDOFF_SPRING'], edge('MAP_SPRING_PATH', 'left'), None, via=('MAP_SENDOFF_SPRING',))]),
    # (Each room a leg: their doors lead on at random, by the game's script, so none leads to the next. Its Giratina room
    # is left for the legendaries; its unused rooms and its 'empty' ones, with no door or anyone, out.)
    optional('turnback-cave', 'Turnback Cave', 'dungeon', 'pokemon-league', [leg([m], warp(m, 0), None) for m in ['MAP_TURNBACK_CAVE_ENTRANCE', 'MAP_TURNBACK_CAVE_PILLAR_ROOM']
        + [f'MAP_TURNBACK_CAVE_RANDOM_ROOM_{n}' for n in range(1, 19)]]),
    optional('snowpoint-temple', 'Snowpoint Temple', 'dungeon', 'pokemon-league', [leg(['MAP_SNOWPOINT_TEMPLE_1F'] + [f'MAP_SNOWPOINT_TEMPLE_B{f}F' for f in range(1, 6)], warp('MAP_SNOWPOINT_TEMPLE_1F', 'MAP_SNOWPOINT'), None, via=('MAP_SNOWPOINT_TEMPLE_B5F',))]),
    optional('victory-road-back', 'Victory Road (back) and Route 224', 'dungeon', 'pokemon-league', [
        leg(['MAP_VICTORY_ROAD_1F_BACK_1', 'MAP_VICTORY_ROAD_1F_BACK_2', 'MAP_VICTORY_ROAD_1F_BACK_3', 'MAP_ROUTE_224'], warp('MAP_VICTORY_ROAD_1F_BACK_1', 'MAP_VICTORY_ROAD_1F'), None, surf=True, via=('MAP_ROUTE_224',))]),
    # The Battle Zone, from the Fight Area (a town with no Pokémon Center the run stops at: its routes only).
    optional('route-225', 'Routes 225 and 226', 'route', 'pokemon-league', [leg(['MAP_ROUTE_225', 'MAP_SURVIVAL_AREA', 'MAP_ROUTE_226'], warp('MAP_ROUTE_225', 0), warp('MAP_ROUTE_226', 'MAP_ROUTE_228_ROUTE_226_GATEHOUSE'), surf=True)]),
    # (Down from Stark Mountain's first room inside, Route 227's ledges jumped down to Route 226: its second room has the
    # same table, and its way up is out of reach.)
    optional('stark-mountain', 'Route 227 and Stark Mountain', 'dungeon', 'pokemon-league', [
        leg(['MAP_STARK_MOUNTAIN_INTERIOR_1', 'MAP_STARK_MOUNTAIN_EXTERIOR', 'MAP_ROUTE_227'], warp('MAP_STARK_MOUNTAIN_INTERIOR_1', 'MAP_STARK_MOUNTAIN_EXTERIOR'), edge('MAP_ROUTE_227', 'down'), surf=True)]),
    optional('route-228', 'Routes 228, 229 and 230', 'route', 'pokemon-league', [leg(['MAP_ROUTE_228', 'MAP_ROUTE_229', 'MAP_ROUTE_230'], warp('MAP_ROUTE_228', 'MAP_ROUTE_228_ROUTE_226_GATEHOUSE'), edge('MAP_ROUTE_230', 'left'), surf=True)]),
    # The legendary Pokémon (the user's, 2026-12-18: Kanto's, Johto's and Hoenn's rule), from the Beacon Badge (the lake
    # trio, Dialga and Palkia earlier, as the story allows, the user's: Spear Pillar's script, after the Icicle Badge and
    # Team Galactic's HQ, clears the caverns' Uxie, Azelf and Mesprit flags and battles Dialga, and Verity Cavern's makes
    # Mesprit roam; a run has no story flags, so from Route 222, the road's first area after the Icicle Badge): walked up to
    # where Diamond has them and battled once a run at its scripts' levels (ScrCmd_LegendaryBattle; Mesprit's roaming one,
    # Save_CreateRoamerByID's). Uxie, Mesprit and Azelf in their lakes' caverns (Mesprit roams in the game: where it's first
    # met, as Johto's beasts), Dialga and Palkia at Spear Pillar where its scene has them (Palkia Pearl's, as Hoenn's
    # Kyogre and Groudon both), Giratina in Turnback Cave's room, Heatran in Stark Mountain's deepest room, Regigigas on
    # Snowpoint Temple's B5F, and the events' Darkrai (Newmoon Island), Shaymin (Flower Paradise) and Arceus (the Hall
    # of Origin). Not Cresselia, Manaphy or Phione. Their sprites the game's (sppoke1 to sppoke12, sinnoh_people.py).
    legend('uxie', 'Uxie (Acuity Cavern)', 'MAP_ACUITY_CAVERN', 480, 50, 'sppoke1', 'sppoke1', opens='route-222'),
    legend('mesprit', 'Mesprit (Verity Cavern)', 'MAP_VERITY_CAVERN', 481, 50, 'sppoke2', 'sppoke2', opens='route-222'),
    legend('azelf', 'Azelf (Valor Cavern)', 'MAP_VALOR_CAVERN', 482, 50, 'sppoke3', 'sppoke3', opens='route-222'),
    legend('dialga', 'Dialga (Spear Pillar)', 'MAP_MOUNT_CORONET_SPEAR_PILLAR', 483, 47, 'object-102', 'sppoke4', opens='route-222'),
    legend('palkia', 'Palkia (Spear Pillar)', 'MAP_MOUNT_CORONET_SPEAR_PILLAR', 484, 47, 'object-102', 'sppoke5', opens='route-222'),
    legend('giratina', 'Giratina (Turnback Cave)', 'MAP_TURNBACK_CAVE_GIRATINA_ROOM', 487, 70, 'sppoke10', 'sppoke10'),
    legend('heatran', 'Heatran (Stark Mountain)', 'MAP_STARK_MOUNTAIN_INTERIOR_3', 485, 70, 'sppoke11', 'sppoke11'),
    legend('regigigas', 'Regigigas (Snowpoint Temple)', 'MAP_SNOWPOINT_TEMPLE_B5F', 486, 70, 'sspoke12', 'sppoke12'),
    legend('darkrai', 'Darkrai (Newmoon Island)', 'MAP_NEWMOON_ISLAND_INTERIOR', 491, 40, 'sppoke7', 'sppoke7'),
    legend('shaymin', 'Shaymin (Flower Paradise)', 'MAP_FLOWER_PARADISE', 492, 30, 'sppoke8', 'sppoke8'),
    legend('arceus', 'Arceus (Hall of Origin)', 'MAP_HALL_OF_ORIGIN', 493, 80, 'sppoke6', 'sppoke6'),
]


# ---- What each step's tile says: its wild encounters and its battle terrain ----
def ts_keys(path, pattern):
    """The entries of a generated table (data/gen4/<path>), each key with its line."""
    return {m.group(1): m.group(2) for m in re.finditer(pattern, open(os.path.join(OUT_TS, path), encoding='utf8').read(), re.M)}


# The wild tables' kinds by map code (sinnoh_data.py's encounters.ts), the mart clerks' lists by mart map (marts.ts).
ENC_KINDS = {k: set(re.findall(r'\b(land|water|oldRod|goodRod|superRod|rockSmash): \{', v)) for k, v in ts_keys('encounters.ts', r"^  '(\w+)': (\{.*\}),$").items()}
MART_CLERKS = {k: re.findall(r"'([\w-]+)'", v) for k, v in ts_keys('marts.ts', r"^  '(\w+)': (\[.*\]),$").items()}
TRAINER_KEYS = set(ts_keys('trainers.ts', r"^  '([\w-]+)': (\{.*)$"))


def wild_tables(m):
    """A map's wild tables walked into (1 land, 2 water), by its table's kinds."""
    kinds = ENC_KINDS.get(m.header['encounters'] or '', set())
    return [e for e, k in ((1, 'land'), (2, 'water')) if k in kinds]


def wild_kind(m, x, y):
    """A tile's wild table as wild_tables numbers it (wild_letter's 'l' 1, 'w' 2), 0 none."""
    return {'l': 1, 'w': 2}.get(wild_letter(m, x, y), 0)


def wild_letter(m, x, y):
    """A tile's wild encounters: 'l' land, 'w' water, '.' none (an encounter tile on a map with no such table: none, as the game has it)."""
    e = m.encounter(x, y)
    kinds = ENC_KINDS.get(m.header['encounters'] or '', set())
    return 'l' if e == 1 and 'land' in kinds else 'w' if e == 2 and 'water' in kinds else '.'


# The battle background's terrain (as HGSS's; its buildings' and the League's rooms' a building's).
BG_TERRAIN = {'general': '.', 'ocean': 'w', 'city': 'b', 'forest': 'g', 'mountain': 'm', 'snow': 'n', 'cave-1': 'c', 'cave-2': 'c', 'cave-3': 'c'}
SAND, SNOW = 0x21, {0xA1, 0xA2, 0xA3, 0xA8, 0xA9}


def terrain(m, x, y):
    """A tile's battle terrain (battle_setup.c's FieldSystem_GetTerrainFromStandingTile): ice, tall grass, sand, snow, a
    cave's floor, surfable water, else the map's battle background's."""
    b = m.behavior(x, y)
    if b == ICE:
        return 'i'
    if b in GRASS:
        return 'g'
    if b == SAND:
        return 's'
    if b in SNOW:
        return 'n'
    if b in CAVE_FLOOR:
        return 'c'
    # Water: 'w', surfed, only on water ('~'); a walkable tile with water's behaviour (Routes 26's and 40's shores) and the
    # ocean's background on land (Routes 26, 40, 47 and 48's) 'o', water in battle but walked, not surfed (the user's,
    # 2026-11-30: the scene surfed on 'w').
    if BEHAVIOR_FLAGS.get(b, 0) & SURFABLE:
        return 'w' if m.char(x, y) == '~' else 'o'
    t = BG_TERRAIN.get(m.header['battleBg'], 'b')
    return 'o' if t == 'w' else t


# ---- Auto-grind (the user's): a loop near the exit of the area before a gym's town, as Kanto's ----
RINGS = [(3, 3), (4, 3), (3, 4), (2, 3), (3, 2), (2, 2)]


def ring(x, y, w, h):
    return [(x + i, y) for i in range(w)] + [(x + w - 1, y + j) for j in range(1, h)] + [(x + i, y + h - 1) for i in range(w - 2, -1, -1)] + [(x, y + j) for j in range(h - 2, 0, -1)]


def grind_loop(names, grids, track, links):
    """The loop a grind runs round (kanto_areas.py's): the ring of walkable tiles with wild encounters of one kind (and
    one battle terrain) fewest steps from the leg's last step, rounder rings winning a tie or a step or two, starting on
    its tile nearest the exit; None when the leg has no such ring."""
    def tile(n):
        m = grids[n[0]].m
        return wild_letter(m, n[1], n[2]) + terrain(m, n[1], n[2])
    end = track[-1][0]
    dist = {end: 0}
    q = collections.deque([end])
    while q:
        n = q.popleft()
        for to, _ in neighbours(grids, links, n):
            if to not in dist:
                dist[to] = dist[n] + 1
                q.append(to)
    # (A ring is of tiles: each by the fewest steps to it at any height.)
    far, dist = dist, {}
    for n, d in far.items():
        dist[n[:3]] = min(d, dist.get(n[:3], d))
    best = None
    for mi, g in enumerate(grids):
        m = g.m
        for k, (w, h) in enumerate(RINGS):
            for y in range(m.h - h + 1):
                for x in range(m.w - w + 1):
                    nodes = [(mi, tx, ty) for tx, ty in ring(x, y, w, h)]
                    if not all(n in dist and (n[1], n[2]) not in g.warp_tiles and tile(n)[0] != '.' for n in nodes):
                        continue
                    if len({tile(n) for n in nodes}) != 1:
                        continue
                    near = min(range(len(nodes)), key=lambda i: dist[nodes[i]])
                    score = (dist[nodes[near]] + k, k)
                    if best is None or score < best[0]:
                        best = (score, nodes[near:] + nodes[:near])
    return best and [[n[0], n[1], n[2], 0, tile(n)] for n in best[1]]


def fishing_spot(g, steps):
    """The tile nearest a map's track steps ([(step, x, y)]) facing fishable water (surfable, not a
    whirlpool), walked to over land (surfing only where nothing on land faces any, and the area surfs: then a 1 after),
    the nearest first: (step, way, x, y), or None (kanto_areas.py's)."""
    fishable = lambda x, y: g.m.inside(x, y) and g.water(x, y) and g.m.behavior(x, y) != WATERFALL
    for over_water in (False, True):
        seen = {}
        q = collections.deque()
        for i, x, y in steps:
            if (x, y) not in seen and (over_water or not g.water(x, y)):
                seen[(x, y)] = i
                q.append((x, y))
        while q:
            x, y = q.popleft()
            for way, (dx, dy) in DIRS.items():
                if fishable(x + dx, y + dy) and (over_water or not g.water(x, y)):
                    return (seen[(x, y)], way, x, y, 1) if g.water(x, y) else (seen[(x, y)], way, x, y)
            for dx, dy in DIRS.values():
                n = (x + dx, y + dy)
                if n not in seen and g.walkable(*n) and (over_water or not g.water(*n)):
                    seen[n] = seen[(x, y)]
                    q.append(n)
    return None


def sprite_name(sprite):
    """A person's overworld sprite by the game's (SPRITE_BOY2: 'dp/boy2', public/overworld/dp/'s, made by dp_sprites.py and sinnoh_people.py)."""
    return 'dp/' + sprite


def mart_of(town, stores=None):
    """A town's Poké Mart (the store, the user's): the map behind one of its doors whose clerks sell (MART_CLERKS; the
    one selling by badges first), the player two tiles ahead of the clerk across the counter (the first of its shop
    clerks, by their scripts' order), facing them, and everyone there."""
    doors = stores or [w['to'] for w in load(town).events['warps'] if map_key(w['to'] or 'MAP_') in MART_CLERKS]
    if not doors:
        raise SystemExit(f'{town}: no Poké Mart')
    name = stores[0] if stores else min(doors, key=lambda d: 'badges' not in MART_CLERKS[map_key(d)])
    m = load(name)
    clerk = min((p for p in m.events['people'] if p['sprite'].startswith('shop')), key=lambda p: p['script'])
    face = sm.FIXED_FACING.get(clerk['movement'], clerk['face'])
    dx, dy = DIRS[face]
    people = [{'sprite': sprite_name(p['sprite']), 'x': p['x'], 'y': p['y'], 'face': face if p is clerk else p['face']} for p in m.events['people'] if not p.get('story')]
    lists = [l for d in (stores or [name]) for l in MART_CLERKS[map_key(d)]]
    return name, lists, {'map': map_key(name), 'x': clerk['x'] + 2 * dx, 'y': clerk['y'] + 2 * dy, 'face': BACK[face], 'people': people}


# Map sections with no cell on the Town Map (inside another place in the game), as the place they're on (maps.ts's `section`).
# (Turnback Cave, entered only from Sendoff Spring, as its place: its door would be Sendoff Spring's cell. The Ruin Maniac's
# cave's first stages as Maniac Tunnel's, its last: the same door on Route 214.)
# The lakes' caverns as their lakes', Spear Pillar and the Hall of Origin, at Mt. Coronet's peak, as Mt. Coronet's.
OFF_MAP = {'turnback-cave': 'sendoff-spring', 'ruin-maniac-cave': 'maniac-tunnel', 'verity-cavern': 'lake-verity', 'valor-cavern': 'lake-valor', 'acuity-cavern': 'lake-acuity', 'spear-pillar': 'mt-coronet', 'hall-of-origin': 'mt-coronet'}


def js(v):
    if isinstance(v, str):
        return "'" + v.replace('\\', '\\\\').replace("'", "\\'") + "'"
    if isinstance(v, bool):
        return 'true' if v else 'false'
    if isinstance(v, (int, float)):
        return repr(v)
    if v is None:
        return 'null'
    if isinstance(v, (list, tuple)):
        return '[' + ', '.join(js(x) for x in v) + ']'
    if isinstance(v, dict):
        return '{ ' + ', '.join((k if re.match(r'^[A-Za-z_]\w*$', k) else js(k)) + ': ' + js(x) for k, x in v.items() if x is not None) + ' }'
    raise TypeError(v)


# What's over the player where he stands on the maps' pictures, under a bridge (sinnoh_render.py's).
# Where anyone stands on each map's picture, for sinnoh_render.py: {map: {(x, y, height)}}.
STOOD = collections.defaultdict(set)
COVERED = json.load(open(COVER)) if os.path.exists(COVER) else {}


def main():
    report = []
    seen = set()
    out_areas = []
    used_maps = {}
    # Tiles walked only by the user's fixes (gym floors and links, the League's shut doors), by map, for collision.ts.
    fixed = {}
    # The people who step aside (a leg's `clear`), by map: not in the way in collision.ts either.
    cleared = {}
    # The last walked area's legs (where a gym's town grinds: its last leg with a loop, as Kanto's).
    last_legs = []
    for a in AREAS:
        if a['kind'] == 'town':
            m = load(a['map'])
            used_maps.setdefault(a['map'], m)
            # Where the player stands: before the Pokémon Center's door (the Pokémon League's: before the League's own).
            pc = next(w for w in m.events['warps'] if w['to'] == 'MAP_POKEMON_LEAGUE_LOBBY_1F') if a['map'] == 'MAP_POKEMON_LEAGUE' else next(w for w in m.events['warps'] if w['to'].endswith('_POKECENTER_1F'))
            out = {'id': a['id'], 'name': a['name'], 'kind': 'town', 'map': map_key(a['map']), 'stand': [pc['x'], pc['y'] + 1], 'marts': [], 'gym': a['gym']}
            if a.get('mart', True):
                mart_map, out['marts'], out['mart'] = mart_of(a['map'], a.get('stores'))
                used_maps.setdefault(mart_map, load(mart_map))
            out_areas.append(out)
            if a['gym'] and last_legs:
                for area_id, li, names, grids, track, links in reversed(last_legs):
                    loop = grind_loop(names, grids, track, links)
                    if loop:
                        out_areas[-1]['grind'] = {'area': area_id, 'leg': li, 'loop': loop}
                        print(' ', a['id'], 'grinds on', area_id, 'leg', li, names[loop[0][0]], loop[0][1:3])
                        break
                else:
                    report.append(f"{a['id']}: no loop to grind on")
            print(a['id'], '- town', a['map'], out['marts'])
            continue
        legs = []
        trainers = []
        last_legs = []
        fishing_maps = {}
        for lg in a['legs']:
            if lg['end'] is None:
                lg['end'] = lg['start']
            names, grids, track, order = plan_leg(lg, seen, report)
            for n, tiles in lg.get('clear', {}).items():
                cleared.setdefault(n, set()).update(tiles)
            for n, g in zip(names, grids):
                used_maps.setdefault(n, g.m)
                fixed.setdefault(n, set()).update((x, y) for x, y in g.fixes | g.climbs | (g.floors or set()) | (set(lg.get('path', ())) if len(names) == 1 else set()) if g.m.inside(x, y) and g.m.char(x, y) != '.')

            def tile(node):
                mm = grids[node[0]].m
                return ('.' if lg.get('no_wild') else wild_letter(mm, node[1], node[2])) + terrain(mm, node[1], node[2])
            # (Under what the render says is over the player there at his height: flag 8.)
            over = [{tuple(c) for c in COVERED.get(map_key(n), {}).get('under', ())} for n in names]
            for n, _ in track:
                STOOD[map_key(names[n[0]])].add(n[1:])
            legs.append({'maps': [map_key(n) for n in names], 'track': [[n[0], n[1], n[2], f | (8 if n[1:] in over[n[0]] else 0), tile(n)] for n, f in track]})
            last_legs.append((a['id'], len(legs) - 1, names, grids, track, build_links(names, grids, lg.get('links', ()))))
            # Where it fishes on each map with a rod's table, one a map (Kanto's rule).
            if not lg.get('no_wild'):
                for mi, n in enumerate(names):
                    if not ENC_KINDS.get(grids[mi].m.header['encounters'] or '', set()) & {'oldRod', 'goodRod', 'superRod'} or n in fishing_maps:
                        continue
                    spot = fishing_spot(grids[mi], [(i, x, y) for i, ((tm, x, y, _), _) in enumerate(track) if tm == mi])
                    if spot is None:
                        report.append(f"{a['id']}: no water to fish in on {n}")
                        continue
                    fishing_maps[n] = [len(legs) - 1, *spot]
            # Each trainer faces where the player meets them: the first step of the track in their sight (every one not
            # yet met whose sight a step is in, one battle after another, as idle.ts's trainerHere).
            met = {}
            for node, _ in track:
                for t in order:
                    if t['key'] not in met and node[:3] in t['sight']:
                        met[t['key']] = node
            for t in order:
                if t['key'] in met:
                    _, mx, my, _ = met[t['key']]
                    dx, dy = mx - t['x'], my - t['y']
                    t['face'] = ('right' if dx > 0 else 'left') if abs(dx) >= abs(dy) and dx else ('down' if dy > 0 else 'up')
                if t['key'] not in TRAINER_KEYS:
                    report.append(f"{a['id']}: {t['key']} isn't in trainers.ts")
                trainers.append({'key': t['key'], 'leg': len(legs) - 1, 'map': t['map'], 'x': t['x'], 'y': t['y'], 'face': t['face'], 'sprite': sprite_name(t['sprite']),
                                 'sight': sorted([x, y] for _, x, y in t['sight']),
                                 # Shown only at night or only by day (sinnoh_maps' TIMES, as Johto's; the joggers only in the morning).
                                 **({t['time']: True} if t.get('time') else {}),
                                 **({'grass': True} if terrain(grids[t['map']].m, t['x'], t['y']) == 'g' else {})})
        area = {'id': a['id'], 'name': a['name'], 'kind': a['kind'], 'legs': legs, 'trainers': trainers}
        if fishing_maps:
            area['fishing'] = list(fishing_maps.values())
        for k in ('town', 'badge', 'leader', 'opens', 'legend'):
            if a.get(k):
                area[k] = a[k]
        if a['kind'] in ('gym', 'league') and not any(t['key'] == a['leader'] for t in trainers):
            raise SystemExit(f"{a['id']}: its leader {a['leader']} wasn't found")
        out_areas.append(area)
        print(a['id'], '-', sum(len(l['track']) for l in legs), 'steps,', [t['key'] for t in trainers])
        if '--print' in sys.argv:
            for lg in legs:
                for mi, key in enumerate(lg['maps']):
                    m = next(mm for mm in used_maps.values() if map_key(mm.name) == key)
                    steps = {(x, y) for tm, x, y, _, _ in lg['track'] if tm == mi}
                    print(' ', key)
                    for y in range(m.h):
                        row = ''.join('o' if (x, y) in steps else 'T' if any(t['x'] == x and t['y'] == y and t['map'] == mi for t in trainers) else m.char(x, y) for x in range(m.w))
                        if row.strip('#'):
                            print('   ', row)
    # Maps only shown (the starter's scene: Lake Verity).
    for n in ('MAP_LAKE_VERITY',):
        used_maps.setdefault(n, load(n))
    out_maps = {}
    for n, m in used_maps.items():
        e = m.events
        STOOD[map_key(n)] |= {(p['x'], p['y'], m.stand(p['x'], p['y'])) for p in [*e['trainers'], *(p for p in e['people'] if not p.get('story'))] if m.inside(p['x'], p['y'])}
        STOOD[map_key(n)] |= {(*at, m.stand(*at)) for a in out_areas if a.get('map') == map_key(n) and a.get('stand') for at in [tuple(a['stand'])]}
        STOOD[map_key(n)] |= {(a['mart']['x'], a['mart']['y'], m.stand(a['mart']['x'], a['mart']['y'])) for a in out_areas if a.get('mart') and a['mart']['map'] == map_key(n)}
    json.dump({k: sorted(v) for k, v in STOOD.items()}, open(os.path.join(tempfile.gettempdir(), 'sinnoh_walks.json'), 'w'))
    picture = lambda n, kind='': n[len('MAP_'):].lower() + kind + '.png'
    has = lambda n, kind: os.path.exists(os.path.join(PICTURES, picture(n, kind)))
    # The lakes' maps with Team Galactic in them, the ones whose water and caverns the game opens (Verity's and Acuity's):
    # their header's song is Team Galactic's (SEQ_D_GINLOBBY), for its scene; the lake's own instead (Lake Valor's).
    # Valor Cavern's too, Team Galactic's for Azelf's scene: the other caverns' song.
    SONG_OF = {**{n: J.header('MAP_LAKE_VALOR') for n in ('MAP_LAKE_VERITY_GALACTIC', 'MAP_LAKE_ACUITY_GALACTIC')}, 'MAP_VALOR_CAVERN': J.header('MAP_ACUITY_CAVERN')}
    for n, m in used_maps.items():
        h = SONG_OF.get(n, m.header)
        out_maps[map_key(n)] = {
            'name': map_key(n),
            # Drawn from the 3D map by tools/idle/sinnoh_render.py.
            'image': '/idle/gen4/maps/' + picture(n),
            'width': m.w,
            'height': m.h,
            **({'margin': COVERED[map_key(n)]['margin']} if 'margin' in COVERED.get(map_key(n), {}) else {}),
            'encounters': m.header['encounters'] or '',
            'scene': m.header['battleBg'],
            'section': OFF_MAP.get(m.header['mapsec'], m.header['mapsec']),
            'music': h['dayMusic'],
            **({'nightMusic': h['nightMusic']} if h['nightMusic'] and h['nightMusic'] != h['dayMusic'] else {}),
            **({'weather': m.header['weather']} if m.header.get('weather') else {}),
            # One of the states of a room (Sunyshore Gym's gears): the same people in each.
            **({'room': map_key(m.of)} if m.state is not None else {}),
            # What's over the player while he's under it (bridges), and always (treetops, roofs), by the renders' heights.
            **({'overhead': '/idle/gen4/maps/' + picture(n, '_overhead')} if has(n, '_overhead') else {}),
            **({'top': '/idle/gen4/maps/' + picture(n, '_top')} if has(n, '_top') else {}),
        }
    head = "// Generated by tools/idle/sinnoh_areas.py from the pret/pokediamond decompilation. Don't edit by hand.\n"
    open(os.path.join(OUT_TS, 'maps.ts'), 'w', encoding='utf8', newline='\n').write(
        head + "import type { IdleMap } from '../../areas.js';\n\n/** The Diamond maps the Sinnoh areas walk, by name (include/constants/maps.h's MAP_ constants, as Kanto's names). */\nexport const SINNOH_MAPS: Record<string, IdleMap> = {\n"
        + ''.join(f'  {k}: {js(v)},\n' for k, v in out_maps.items()) + '};\n')
    open(os.path.join(OUT_TS, 'areas.ts'), 'w', encoding='utf8', newline='\n').write(
        head + "import type { IdleArea } from '../../areas.js';\n\n/** Sinnoh's areas in the game's order, from Lake Verity to Cynthia, each with its legs' planned tracks ([map index in the leg, x, y, flags: 1 a fade, 2 a ledge jump, 4 a slide, 8 under what's over the player, the tile: wild encounters and battle terrain]) and trainers. */\nexport const SINNOH_AREAS: IdleArea[] = [\n"
        + ''.join(f'  {js(a)},\n' for a in out_areas) + '];\n')
    # Each map's collision, for areas.test.ts's check that every step is walkable: its tiles (sinnoh_maps.tiles: '.'
    # walkable, '#' not, '~' water, a ledge's way), its warps, the people in the way and the tiles the user's fixes open.
    collision = {}
    for n, m in used_maps.items():
        e = m.events
        collision[map_key(n)] = {'rows': m.rows, 'warps': sorted([w['x'], w['y']] for w in e['warps']),
                                 'people': sorted([p['x'], p['y']] for p in e['people'] if not p.get('story') and (p['x'], p['y']) not in cleared.get(n, ())),
                                 'fixed': sorted([x, y] for x, y in fixed.get(n, ()))}
    open(os.path.join(OUT_TS, 'collision.ts'), 'w', encoding='utf8', newline='\n').write(
        head + "/** The collision of the Diamond maps the Sinnoh areas walk (maps.ts's), only for areas.test.ts: each map's tiles by row ('.' walkable, '#' not, '~' water, '<', '>', '^', 'v' a ledge), warps, the people in the way and the tiles walkable by the user's fixes. */\nexport const SINNOH_COLLISION: Record<string, { rows: string[]; warps: [number, number][]; people: [number, number][]; fixed: [number, number][] }> = {\n"
        + ''.join(f'  {k}: {js(v)},\n' for k, v in collision.items()) + '};\n')
    print(len(out_maps), 'maps,', len(out_areas), 'areas')
    for r in report:
        print('  !', r)


if __name__ == '__main__':
    main()
