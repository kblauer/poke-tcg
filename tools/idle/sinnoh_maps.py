"""Reads Diamond's overworld maps for the Idle Adventure's Sinnoh areas (README: Idle Adventure, Sinnoh's maps) from a
checkout of the pret/pokediamond decompilation, through the card runs' reader (tools/routes/dp/dp_data.py), as
hgss_maps.py reads HeartGold's: each map's header (wild table, matrix, songs, map section, battle background), its tiles
(which can be walked on, its water, ledges and behaviours), its walking heights (its land chunks' BDHC) and its events
(trainers, people, Cut trees, boulders, item balls, warps), and which maps lie beside each other in their matrix.

Diamond's scripts are still binary in the decompilation, so what they decide is a table here, from pokeplatinum's
readable ones: the people whose own script battles the player (the Gym Leaders, the League's, Eterna Gym's trainers) and
the trainers there only in the morning (the joggers) or only at night (the policemen).

Hearthome Gym is Platinum's (the user's, 2026-11-02, for the card runs): its rooms are read from pokeplatinum
(tools/routes/dp/pt_data.py, downloaded into a cache) and named by PLATINUM's constants here, MAP_HEARTHOME_GYM_PT_….

Used by sinnoh_areas.py (the areas and their tracks) and sinnoh_render.py (the pictures).

Usage: python tools/idle/sinnoh_maps.py <pokediamond checkout> --dump <MAP_CONST> (its tiles and events printed)"""
import os, re, struct, sys, tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
sys.path.insert(0, os.path.join(HERE, '..', 'routes', 'hgss'))
sys.path.insert(0, os.path.join(HERE, '..', 'routes', 'dp'))
import dp_data as dd  # noqa: E402
import pt_data  # noqa: E402
from dp_map import BLOCKED, CHUNK, GRASS, LEDGES, WATER  # noqa: E402
from hgss_data import bdhc_heights  # noqa: E402

# Movements that look one way for good (as HGSS's): any other turns or walks about, so the trainer may look every way.
FIXED_FACING = {14: 'up', 15: 'down', 16: 'left', 17: 'right'}
FACING = ['up', 'down', 'left', 'right']
# A matrix cell's altitude, model units each (dp_map.py's, a tile 16).
ALT_UNITS = 8
# Scripts: a trainer's is 3000 more than its number less one (dp_data.trainer_of), its partner's in a double battle 5000.
TRAINER_SCRIPT, PARTNER_SCRIPT, SCRIPTS_END = 3000, 5000, 7000
# Its trainers by Diamond's names for them where Platinum's leave out the sex (their teams are Diamond's: trainers.ts).
PT_TRAINERS = {'TRAINER_ACE_TRAINER_ALLEN': 'ace-trainer-m-allen', 'TRAINER_ACE_TRAINER_CATHERINE': 'ace-trainer-f-catherine', 'TRAINER_ACE_ALLEN': 'ace-trainer-m-allen', 'TRAINER_ACE_CATHERINE': 'ace-trainer-f-catherine',
               'TRAINER_SCHOOL_KID_CHANCE': 'school-kid-m-chance', 'TRAINER_SCHOOL_KID_MACKENZIE': 'school-kid-f-mackenzie'}
# Platinum's rooms of Hearthome Gym (sinnoh_gyms.py's USER_PLATINUM) by the constants they have here, in from the city.
PLATINUM = {
    'MAP_HEARTHOME_GYM_PT_ENTRANCE': 'MAP_HEARTHOME_CITY_GYM_ENTRANCE_ROOM',
    'MAP_HEARTHOME_GYM_PT_ROOM_1': 'MAP_HEARTHOME_CITY_GYM_TRAINER_ROOM_1',
    'MAP_HEARTHOME_GYM_PT_ROOM_2': 'MAP_HEARTHOME_CITY_GYM_TRAINER_ROOM_2',
    'MAP_HEARTHOME_GYM_PT_LEADER_ROOM': 'MAP_HEARTHOME_CITY_GYM_LEADER_ROOM',
}
# Platinum's sprites there, as Diamond's.
PT_SPRITES = {'OBJ_EVENT_GFX_YOUNGSTER': 'boy2', 'OBJ_EVENT_GFX_LASS': 'girl1', 'OBJ_EVENT_GFX_SCHOOL_KID_M': 'boy1', 'OBJ_EVENT_GFX_SCHOOL_KID_F': 'girl3',
              'OBJ_EVENT_GFX_ACE_TRAINER_M': 'man3', 'OBJ_EVENT_GFX_ACE_TRAINER_F': 'woman3', 'OBJ_EVENT_GFX_FANTINA': 'leader5', 'OBJ_EVENT_GFX_GYM_GUIDE': 'sunglasses', 'OBJ_EVENT_GFX_BOLLARD': 'pole'}
# The people whose own script battles the player, by map and sprite (and tile, where several share one): TRAINERS' keys.
TALK = {
    ('MAP_OREBURGH_GYM', 'leader1'): 'leader-roark', ('MAP_ETERNA_GYM', 'leader2'): 'leader-gardenia', ('MAP_PASTORIA_GYM', 'leader3'): 'leader-wake',
    ('MAP_VEILSTONE_GYM', 'leader4'): 'leader-maylene', ('MAP_HEARTHOME_GYM_PT_LEADER_ROOM', 'leader5'): 'leader-fantina', ('MAP_SNOWPOINT_GYM', 'leader6'): 'leader-candice',
    ('MAP_CANALAVE_GYM', 'leader7'): 'leader-byron', ('MAP_SUNYSHORE_GYM_ROOM_3', 'leader8'): 'leader-volkner',
    ('MAP_POKEMON_LEAGUE_AARON_ROOM', 'bigfour1'): 'elite-four-aaron', ('MAP_POKEMON_LEAGUE_BERTHA_ROOM', 'bigfour2'): 'elite-four-bertha',
    ('MAP_POKEMON_LEAGUE_FLINT_ROOM', 'bigfour3'): 'elite-four-flint', ('MAP_POKEMON_LEAGUE_LUCIAN_ROOM', 'bigfour4'): 'elite-four-lucien-lucian',
    ('MAP_POKEMON_LEAGUE_CYNTHIA_ROOM', 'champion'): 'champion-cynthia',
}
# A header's weather as the battles there start in it (pokeplatinum's battle_lib.c: rain, snow as hail): its number, or one of
# the day-by-day tables (field_system_rtc_weather.c's sWeatherTable) by what it is nearly all year: Route 212's rain, Route
# 216's and Acuity Lakefront's snow (Route 213's is sunny, Snowpoint City's light snow has no battles). Fog isn't in the
# battle engine (Route 210's, cleared with Defog).
WEATHERS = {2: 'rain', 3: 'rain', 4: 'rain', 5: 'hail', 6: 'hail', 7: 'hail', 10: 'sandstorm', 24: 'rain', 26: 'hail', 27: 'hail'}
# The trainers there only in the morning or only at night (pokeplatinum's scripts_route_209.s and the like: the joggers,
# the policemen), by class and name.
TIMES = {'Richard JOGGER': 'morning', 'Raul JOGGER': 'morning', 'Wyatt JOGGER': 'morning', 'Scott JOGGER': 'morning', 'Craig JOGGER': 'morning',
         'Bobby POLICEMAN': 'night', 'Alex POLICEMAN': 'night', 'Dylan POLICEMAN': 'night', 'Caleb POLICEMAN': 'night', 'Danny POLICEMAN': 'night', 'Thomas POLICEMAN': 'night'}
# Walked through (the HMs' obstacles, the Strength boulders and their like, the item balls; the gyms' movable things,
# Snowpoint's snowballs): neither drawn nor in the way.
OBSTACLES = {'rock', 'breakrock', 'tree', 'monstarball', 'moss', 'freezes', 'snowball'}


def key(const, prefix):
    return const[len(prefix):].lower().replace('_', '-')


def trainer_key(const):
    """YOUNGSTER_JOEY -> 'youngster-joey', a name the constant repeats once only (sinnoh_data.py's trainer_key)."""
    words = [w for w in const.lower().split('_') if w]
    tail = [words.pop()] if words[-1].isdigit() else []
    for n in range(len(words) // 2, 0, -1):
        if words[-n:] == words[-2 * n:-n]:
            words = words[:-n]
            break
    return '-'.join(words + tail)


def diamond_heights(bdhc):
    """A Diamond land chunk's walking heights, as hgss_data.bdhc_heights reads Platinum's and HGSS's: {(x, y): [heights]}
    at its 32x32 tiles' centres. Diamond's BDHC block is an older layout: after its magic a 4-byte header size, then each
    array's entry size and count (points of x, y, z; normals; triangles of three points, a normal and its plane's
    constant; …), a 10-word header in all with its grid's bounds (6 words) after it, then the arrays in that order."""
    assert bdhc[:4] == b'BDHC'
    n_points, n_normals, n_triangles = (struct.unpack_from('<H', bdhc, o)[0] for o in (10, 14, 18))
    o = 68
    points = [struct.unpack_from('<3i', bdhc, o + 12 * i) for i in range(n_points)]
    o += 12 * n_points
    normals = [struct.unpack_from('<3i', bdhc, o + 12 * i) for i in range(n_normals)]
    o += 12 * n_normals
    out = {}
    for k in range(n_triangles):
        *corners, n, c = struct.unpack_from('<4Hi', bdhc, o + 12 * k)
        (ax, _, az), (bx, _, bz), (cx, _, cz) = (tuple(v / 4096 for v in points[i]) for i in corners)
        nx, ny, nz = (v / 4096 for v in normals[n])
        if abs(ny) < 1e-6:
            continue
        for ty in range(CHUNK):
            z = (ty - 16) * 16 + 8
            if not min(az, bz, cz) <= z <= max(az, bz, cz):
                continue
            for tx in range(CHUNK):
                x = (tx - 16) * 16 + 8
                # Inside it: on the same side of its three edges (an edge counts as inside).
                sides = [(qx - px) * (z - pz) - (qz - pz) * (x - px) for (px, pz), (qx, qz) in (((ax, az), (bx, bz)), ((bx, bz), (cx, cz)), ((cx, cz), (ax, az)))]
                if all(s >= -1e-6 for s in sides) or all(s <= 1e-6 for s in sides):
                    out.setdefault((tx, ty), []).append(-(nx * x + nz * z + c / 4096) / ny)
    return out


class Sinnoh:
    """The decompilation's maps, read once: their constants, headers, matrices and events."""

    def __init__(self, src):
        self.src = os.path.abspath(src)
        self.pt = os.path.join(tempfile.gettempdir(), 'pokeplatinum')
        text = self.read('include/constants/maps.h')
        self.ids = {c: int(n) for c, n in re.findall(r'#define\s+(MAP_\w+)\s+(\d+)\b', text)}
        self.by_id = {n: c for c, n in reversed(list(self.ids.items()))}
        rows = re.findall(r'^    \{ (.*?) \}, // MAP_\w+', re.sub(r'ENCDATA\(\w+, (\w+)\)', r'\1', self.read('arm9/src/map_header.c')), re.M)
        self.headers = {c: [v.strip() for v in rows[n].split(',')] for c, n in self.ids.items() if n < len(rows)}
        for c in PLATINUM:
            self.headers[c] = None
        self.sprites = {int(n): s.lower() for s, n in re.findall(r'#define\s+SP[A-Z]*_(\w+)\s+(\d+)', self.read('include/constants/sprites.h'))}
        self.sprites[118] = 'snowball'
        ids = re.findall(r'#define\s+TRAINER_(\w+)\s+(\d+)\s*$', self.read('include/constants/trainers.h'), re.M)
        self._trainer_consts = {int(n): c for c, n in reversed(ids)}
        self._trdata = None
        self._matrices = {}
        self._tiles = {}
        self._heights = {}

    def read(self, path):
        return open(os.path.join(self.src, path), encoding='utf8').read()

    def header(self, const):
        """A map's header: its wild table (its own name in encounters.ts, camel-cased; none: None), area data, matrix,
        songs by day and night, map section, battle background and type."""
        if const in PLATINUM:
            h = pt_data.map_headers(self.pt)[PLATINUM[const]]
            return {'encounters': None, 'area': h['area'], 'matrix': 'pt' + str(h['matrix']), 'dayMusic': 'SEQ_GYM', 'nightMusic': 'SEQ_GYM', 'mapsec': 'hearthome-city', 'battleBg': 'building-1', 'type': 'room', 'events': h['events']}
        f = self.headers[const]
        num = lambda v: int(re.search(r'narc_(\d+)_bin', v).group(1)) if 'narc' in v else int(v)
        return {
            'encounters': None if f[8] == '0xFFFF' else const,
            'area': num(f[0]), 'matrix': num(f[2]), 'events': num(f[9]),
            'dayMusic': f[6], 'nightMusic': f[7],
            'mapsec': key(f[10], 'MAPSEC_'),
            'battleBg': BATTLE_BGS[int(f[14])],
            'weather': WEATHERS.get(int(f[11])),
            # 1 a town, 2 a route, 3 a cave, 4 a building, 5 a Pokémon Center (pokeplatinum's MAP_TYPE_).
            'type': {'1': 'town', '2': 'route', '3': 'cave'}.get(f[13], 'room'),
        }

    def data(self, const):
        """The reader and its cache a map is read with."""
        return (pt_data, self.pt) if const in PLATINUM else (dd, self.src)

    def matrix(self, const):
        m = self.header(const)['matrix']
        if m not in self._matrices:
            data, cache = self.data(const)
            self._matrices[m] = data.matrix(cache, int(str(m).removeprefix('pt')))
        return self._matrices[m]

    def cells(self, const):
        """The matrix cells a map covers (32x32 tiles each): a map with its own matrix covers all of it."""
        _, _, cells = self.matrix(const)
        mine = [c for c in cells if c['header'] is not None and c['header'] == self.ids.get(const) and c['land'] != 0xFFFF]
        return mine or [c for c in cells if c['header'] is None and c['land'] != 0xFFFF] or [c for c in cells if c['land'] != 0xFFFF]

    def chunk(self, const, land):
        """A land chunk with its BDHC (dp_data.land_chunk leaves it out)."""
        data, cache = self.data(const)
        raw = data.read(cache, data.LAND_DATA, land)
        sizes = [int.from_bytes(raw[i:i + 4], 'little') for i in (0, 4, 8)]
        return {**dd.land_chunk(raw), 'bdhc': raw[16 + sum(sizes):]}

    def tiles(self, const):
        """A map's tiles: its origin (the matrix tile of its top-left corner), size, and rows of walkable ('.'), blocked
        ('#'), water ('~') and ledge ('<>^v') tiles, and each tile's behaviour (`lo`)."""
        if const in self._tiles:
            return self._tiles[const]
        cells = self.cells(const)
        x0, y0 = min(c['x'] for c in cells), min(c['y'] for c in cells)
        cw, ch = max(c['x'] for c in cells) - x0 + 1, max(c['y'] for c in cells) - y0 + 1
        rows = [['#'] * (cw * CHUNK) for _ in range(ch * CHUNK)]
        lo_rows = [[0] * (cw * CHUNK) for _ in range(ch * CHUNK)]
        for c in cells:
            perm = self.chunk(const, c['land'])['perm']
            ox, oz = (c['x'] - x0) * CHUNK, (c['y'] - y0) * CHUNK
            for ty in range(CHUNK):
                for tx in range(CHUNK):
                    lo, hi = perm[(ty * CHUNK + tx) * 2], perm[(ty * CHUNK + tx) * 2 + 1]
                    lo_rows[oz + ty][ox + tx] = lo
                    rows[oz + ty][ox + tx] = LEDGES.get(lo) or ('#' if lo in BLOCKED else '~' if lo in WATER else '#' if hi & 0x80 else '.')
        self._tiles[const] = {'origin': (x0 * CHUNK, y0 * CHUNK), 'width': cw * CHUNK, 'height': ch * CHUNK, 'rows': [''.join(r) for r in rows], 'grass': [''.join('g' if b in GRASS else '.' for b in r) for r in lo_rows], 'lo': lo_rows}
        return self._tiles[const]

    def heights(self, const):
        """Each tile's walking heights (model units, 16 a tile, lowest first): {(x, y): [heights]}; a tile no plate
        holds isn't there (the game keeps a person's height there)."""
        if const not in self._heights:
            cells = self.cells(const)
            x0, y0 = min(c['x'] for c in cells), min(c['y'] for c in cells)
            out = {}
            for c in cells:
                for (tx, ty), hs in (bdhc_heights if const in PLATINUM else diamond_heights)(self.chunk(const, c['land'])['bdhc']).items():
                    out[((c['x'] - x0) * CHUNK + tx, (c['y'] - y0) * CHUNK + ty)] = sorted({round(v + c['alt'] * ALT_UNITS, 1) for v in hs})
            self._heights[const] = out
        return self._heights[const]

    def trainer_key(self, n):
        """Trainer number `n`'s key in trainers.ts (sinnoh_data.py's: its TRAINER_ constant's)."""
        return trainer_key(self._trainer_consts[n])

    def trainer_name(self, n):
        """'Richard JOGGER': TIMES' keys."""
        if self._trdata is None:
            import json
            self._trdata = json.loads(self.read('files/poketool/trainer/trdata.json'))['trdata']
        t = self._trdata[n]
        return t['name'].replace('{TRNAME}', '') + ' ' + t['class'].replace('TRAINER_CLASS_', '')

    def events(self, const):
        """A map's events, in its own tiles: trainers, obstacles walked through, other people, warps (to: MAP_ constant, the
        warp there). `h`: the height (model units) a person is set at where it isn't the ground's (Canalave Gym's floors)."""
        data, cache = self.data(const)
        e = data.events(cache, self.header(const)['events'])
        ox, oy = self.tiles(const)['origin']
        out = {'trainers': [], 'obstacles': [], 'people': [], 'warps': []}
        for o in e['objects']:
            x, y = o['x'] - ox, o['z'] - oy
            if const in PLATINUM:
                sprite, script, movement, flag, sight = PT_SPRITES.get(o['gfx'], 'man1'), 1, 15 if 'FANTINA' in o['gfx'] else 3, 0, 2
                trainer = o['trainer'] and PT_TRAINERS.get(o['trainer'], o['trainer'].replace('TRAINER_', '').lower().replace('_', '-'))
            else:
                sprite, script, movement, flag, sight = self.sprites.get(o['sprite'], 'object-' + str(o['sprite'])), o['script'], o['movement'], o['flag'], o['sight']
                trainer = self.trainer_key(script - TRAINER_SCRIPT + 1) if o['type'] and TRAINER_SCRIPT <= script < PARTNER_SCRIPT else None
            face = FIXED_FACING.get(movement, FACING[o['face'] % 4])
            talk = TALK.get((const, sprite)) or ETERNA.get((x, y)) if const == 'MAP_ETERNA_GYM' else TALK.get((const, sprite))
            who = {'x': x, 'y': y, 'face': face, 'sprite': sprite, **({'h': o['y']} if o.get('y') else {})}
            if trainer or talk:
                time = TIMES.get(self.trainer_name(script - TRAINER_SCRIPT + 1)) if trainer and const not in PLATINUM else None
                out['trainers'].append({**who, 'trainer': trainer or talk, 'turns': movement not in FIXED_FACING and not talk, 'sight': 0 if talk else sight, **({'time': time} if time else {})})
            elif sprite in OBSTACLES:
                out['obstacles'].append(who)
            else:
                # A story person (shown only for a scene, a flag hiding them; or one with no script) is `story`.
                out['people'].append({**who, 'movement': movement, 'script': script, **({'story': True} if flag or script in (0, 0xFFFF) else {})})
        for w in e['warps']:
            if const in PLATINUM:
                # (Platinum names its warps: the anchor is its place in the room it leads to.)
                to = next((c for c, p in PLATINUM.items() if p == w['to']), 'MAP_HEARTHOME')
                there = pt_data.events(self.pt, self.header(to)['events'])['warps'] if to in PLATINUM else []
                anchor = next((i for i, o in enumerate(there) if o['id'] == w['warp']), 0)
            else:
                to, anchor = self.by_id.get(w['header']), w['anchor']
            out['warps'].append({'x': w['x'] - ox, 'y': w['z'] - oy, 'to': to, 'anchor': anchor})
        return out

    def neighbours(self, const):
        """The maps beside a map in its matrix (the outdoor maps' connections): {neighbour: the side it's on}."""
        _, _, cells = self.matrix(const)
        mine = {(c['x'], c['y']) for c in self.cells(const)}
        at = {(c['x'], c['y']): c['header'] for c in cells}
        out = {}
        for (x, y) in mine:
            for side, (dx, dy) in {'up': (0, -1), 'down': (0, 1), 'left': (-1, 0), 'right': (1, 0)}.items():
                other = at.get((x + dx, y + dy))
                if other and other != self.ids.get(const) and other in self.by_id:
                    out.setdefault(self.by_id[other], side)
        return out


# Eterna Gym's trainers battle through its own script (pokeplatinum's scripts_eterna_city_gym.s), by their tile.
ETERNA = {(10, 13): 'lass-caroline', (9, 27): 'aroma-lady-jenna', (22, 18): 'aroma-lady-angela', (20, 9): 'beauty-lindsay'}
# The header's battle background number (pokeplatinum's BACKGROUND_), named as HGSS's are (battle_setup's order).
BATTLE_BGS = ['general', 'ocean', 'city', 'forest', 'mountain', 'snow', 'building-1', 'building-2', 'building-3', 'cave-1', 'cave-2', 'cave-3', 'aaron', 'bertha', 'flint', 'lucian', 'cynthia', 'distortion']


def main():
    args = sys.argv[1:]
    j = Sinnoh(args[0])
    const = args[args.index('--dump') + 1]
    t, e = j.tiles(const), j.events(const)
    print(const, j.header(const))
    print('size', t['width'], 'x', t['height'], 'origin', t['origin'], 'neighbours', j.neighbours(const))
    for k, v in e.items():
        print(k, len(v))
        for o in v:
            print('  ', o)
    hs = j.heights(const)
    print('heights', sorted({h for v in hs.values() for h in v}))
    people = {(p['x'], p['y']): 'T' for p in e['trainers']} | {(p['x'], p['y']): 'P' for p in e['people']} | {(w['x'], w['y']): 'W' for w in e['warps']}
    for y, row in enumerate(t['rows']):
        print(f'{y:3d} ' + ''.join(people.get((x, y)) or (',' if c == '.' and t['grass'][y][x] == 'g' else c) for x, c in enumerate(row)))


if __name__ == '__main__':
    main()
