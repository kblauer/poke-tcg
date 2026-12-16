"""Draws the Diamond maps the Idle Adventure's Sinnoh areas walk (README: Idle Adventure, Sinnoh's maps) from a checkout of
the pret/pokediamond decompilation: every map in packages/idle/src/data/gen4/maps.ts (written by sinnoh_areas.py), as the
Sinnoh card runs draw theirs (tools/routes/dp/dp_map.py: terrain chunks and buildings converted with apicula and drawn
tilted by ../routes/hgss/render_hgss.py), at PX a tile as Johto's are (hgss_render.py), to
apps/web/public/idle/gen4/maps/<map>.png. Round a map in Sinnoh's one big matrix the maps beside it are drawn too, with
their own textures, so its edges aren't cut. Sunyshore Gym's rooms are drawn once for each way their gears stand, Canalave
Gym's top floor over its ground one, Pastoria Gym with the floor the user had painted (sinnoh_gyms.py's USER_ tables).

What's over a person is found by depth, as the DS draws it: a pixel of the picture whose surface stands in front of the
person (further down the map than where they stand) and above their feet. Over everyone who ever stands by it, it's in
<map>_top.png (treetops, roofs, arches); over some but not others (a bridge's deck, walked over and under), in
<map>_overhead.png, the places under it written to sinnoh_cover.json for sinnoh_areas.py's steps flagged 8 (with the rows a
picture goes on past its map's edges, where high or low ground is drawn off it: maps.ts's `margin`). Who stands
where comes from sinnoh_areas.py (the walks' tiles and heights, the people's: sinnoh_walks.json in the temp folder).

Every run also writes packages/idle/src/data/gen4/heights.ts, as hgss_render.py's: each map's `ground` (the height walked
most: its picture is drawn with it) and its tiles' walking heights above it.

Run sinnoh_areas.py first, then this, then sinnoh_areas.py again (its maps' `top` and `overhead`, its steps' flag 8).
Pictures already there are kept (--force draws them again).

Usage: python tools/idle/sinnoh_render.py <pokediamond checkout> [--apicula <apicula.exe>] [--force] [MAP_CONST ...]"""
import collections, json, math, multiprocessing, os, re, sys, tempfile
import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import sinnoh_maps as sm  # noqa: E402  (also puts tools/routes/dp on the path)
import dp_map  # noqa: E402
import pt_data  # noqa: E402
import sinnoh_gyms as sg  # noqa: E402
from hgss_render import PX, TILT, js, thin  # noqa: E402
from render_hgss import Scene, UNIT  # noqa: E402
from hgss_data import texture_matrices  # noqa: E402

ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))
OUT = os.path.join(ROOT, 'apps', 'web', 'public', 'idle', 'gen4', 'maps')
DATA = os.path.join(ROOT, 'packages', 'idle', 'src', 'data', 'gen4')
WALKS = os.path.join(tempfile.gettempdir(), 'sinnoh_walks.json')
COVER = os.path.join(HERE, 'sinnoh_cover.json')
WORK = os.path.join(tempfile.gettempdir(), 'sinnoh_render')
CHUNK = 32
# heights.ts's letters (areas.ts's LEVEL_CHARS).
LEVEL_CHARS = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ' + 'αβγδεζηθικλμνξοπρστυφχψωΓΔΘΛΞΠΣΦΨΩ'
S = PX // 16  # pictures' pixels a game pixel
# A person on the picture: as wide as their tile, BODY game pixels tall from the tile's foot.
BODY = 24
# What hides them: a surface more than FRONT units in front of the middle of their tile, and more than RISE above their
# feet (grass blades and steps aren't); fewer than MIN_PIXELS of a tile's, or a piece no wider than hgss_render.thin's,
# don't count.
FRONT, RISE, MIN_PIXELS = 6, 8, 12 * S * S
# Props the game's code places (model, x, z in tiles, y in units): Iron Island B2F's platform lift, where it waits below.
PROPS = {'MAP_IRON_ISLAND_B2F_ROOM_2': '258@19.5,44.5,16', 'MAP_CANALAVE_GYM': ';'.join(f'{m}@{x},{z}' for m, x, z in sg.USER_PROPS['canalave']) + ';{}@{},{}'.format(sg.USER_UPPER['canalave']['lift'][0], sg.USER_UPPER['canalave']['lift'][1] + 0.5, sg.USER_UPPER['canalave']['lift'][2] + 0.5)}


def picture_map(const):
    """The map a picture's drawn from, the state of its gears (or None), and whether it's a gym's floor above."""
    m = re.fullmatch(r'(MAP_SUNYSHORE_GYM_ROOM_\d)_STATE_(\d)', const)
    if m:
        return m.group(1), int(m.group(2)), False
    return ('MAP_CANALAVE_GYM', None, True) if const == 'MAP_CANALAVE_GYM_4F' else (const, None, False)


class Models:
    """The models converted with apicula, each once (kept in WORK between runs)."""

    def __init__(self, j, const, apicula):
        self.data, self.cache = j.data(const)
        self.platinum = const in sm.PLATINUM
        self.apicula = apicula
        self.dir = os.path.join(WORK, 'platinum' if self.platinum else 'diamond')
        os.makedirs(self.dir, exist_ok=True)

    def file(self, name, data):
        path = os.path.join(self.dir, name)
        if not os.path.exists(path):
            part = f'{path}.{os.getpid()}'
            open(part, 'wb').write(data())
            try:
                os.rename(part, path)
            except OSError:
                # (Another process has made it, and may be reading it.)
                os.remove(part)
        return path

    def textures(self, area):
        return self.file(f'area{area}.nsbtx', lambda: self.data.read(self.cache, self.data.MAP_TEXTURES, self.data.area_textures(self.cache, area)))

    def glb(self, name, model, textures):
        out = os.path.join(self.dir, name)
        found = [f for f in os.listdir(out) if f.endswith('.glb')] if os.path.isdir(out) else []
        if found:
            return os.path.join(out, found[0])
        # (Converted beside it, then moved: the pictures are drawn by several processes.)
        part = f'{out}.{os.getpid()}'
        dp_map.convert(self.apicula, [model, *textures], part)
        try:
            os.rename(part, out)
        except OSError:
            out = part
        return next(os.path.join(out, f) for f in os.listdir(out) if f.endswith('.glb'))

    def land(self, n, area):
        chunk = dp_map.dd.land_chunk(self.data.read(self.cache, self.data.LAND_DATA, n))
        model = self.file(f'land{n}.nsbmd', lambda: chunk['model'])
        return self.glb(f'land{n}_a{area}', model, [self.textures(area)]), texture_matrices(chunk['model']), chunk['buildings']

    def building(self, n, area):
        model = self.file(f'bm{n}.nsbmd', lambda: self.data.read(self.cache, self.data.BUILDING, n))
        tex = [self.textures(area)]
        if self.platinum:
            tex.insert(0, self.file(f'prop{area}.nsbtx', lambda: pt_data.prop_textures(self.cache, area)))
        return self.glb(f'bm{n}_a{area}', model, tex), texture_matrices(open(model, 'rb').read())


def scene_parts(j, const, models):
    """Everything drawn for a map: (glb, origin, texture matrices, turn), in its own tiles."""
    of, state, upper = picture_map(const)
    header, mine = j.header(of), j.cells(of)
    x0, y0 = min(c['x'] for c in mine), min(c['y'] for c in mine)
    x1, y1 = max(c['x'] for c in mine), max(c['y'] for c in mine)
    _, _, cells = j.matrix(of)
    around = 1 if any(c['header'] is not None for c in cells) else 0
    parts = []
    for c in cells:
        if c['land'] == 0xFFFF or not (x0 - around <= c['x'] <= x1 + around and y0 - around <= c['y'] <= y1 + around):
            continue
        # (MAP_EVERYWHERE, 0: the forest and sea between maps, drawn with the textures of the map the player's on.)
        there = j.by_id.get(c['header']) if c['header'] else None
        area = j.header(there)['area'] if there else header['area']
        centre = ((c['x'] - x0 + 0.5) * CHUNK * UNIT, c['alt'] * UNIT / 2, (c['y'] - y0 + 0.5) * CHUNK * UNIT)
        glb, texmtx, buildings = models.land(c['land'], area)
        parts.append((glb, centre, texmtx, None))
        for b in buildings:
            try:
                bglb, btex = models.building(b['model'], area)
            except Exception:
                print('  ', const, 'building', b['model'], "didn't convert")
                continue
            parts.append((bglb, tuple(a + p for a, p in zip(centre, b['pos'])), btex, None))
    props = PROPS.get(const, '')
    if state is not None:
        props = sg.gear_props(int(of[-1]), state)
    if upper:
        u = sg.USER_UPPER['canalave']
        props = ';'.join(f"{m}@{x},{z},{u['height']}" for m, x, z in u['props'])
    for prop in filter(None, props.split(';')):
        model, at = prop.split('@')
        turn = next(((v[1], float(v[2:])) for v in at.split(',') if v[0] == 'r'), None)
        x, z, *y = (float(v) for v in at.split(',') if v[0] != 'r')
        glb, texmtx = models.building(int(model), header['area'])
        parts.append((glb, (x * UNIT, y[0] if y else 0, z * UNIT), texmtx, turn))
    return parts, (x1 - x0 + 1) * CHUNK, (y1 - y0 + 1) * CHUNK


def ground_of(j, const, walks):
    """The height a map's picture is drawn with: the one stood at most on its walks, or (a map only shown) of its tiles."""
    of, _, upper = picture_map(const)
    if upper:
        return float(sg.USER_UPPER['canalave']['height'])
    stood = [h for _, _, h in walks] or [hs[-1] for (x, y), hs in j.heights(of).items() if j.tiles(of)['rows'][y][x] == '.']
    return float(collections.Counter(round(h) for h in stood).most_common(1)[0][0]) if stood else 0.0


def margin_of(walks, ground, h):
    """The rows of tiles a picture goes on past its map's top and bottom (maps.ts's `margin`), where its walks are drawn off it:
    ground so much higher or lower than the picture's that it's drawn past the edge (the Cycling Road's top)."""
    feet = [y + 1 - (at - ground) * TILT / 16 for _, y, at in walks]
    above, below = (max(0, math.ceil(v)) for v in (2 - min(feet, default=2), max(feet, default=0) - h))
    return (above + 1 if above else 0), (below + 1 if below else 0)


def covering(heights, depth_z, x, y, h, ground):
    """The picture's pixels (a box, and those in it) over a person standing on a tile at height h."""
    foot = (y + 1) * PX - round((h - ground) * TILT * S)
    top, left = max(0, foot - BODY * S), x * PX
    box = (slice(top, max(top, min(heights.shape[0], foot))), slice(left, left + PX))
    over = (depth_z[box] > (y + 0.5) * UNIT + FRONT) & (heights[box] > h + RISE)
    return box, over


def draw(job):
    src, const, walks, apicula = job
    j = sm.Sinnoh(src)
    ground = ground_of(j, const, walks)
    parts, w, h = scene_parts(j, const, Models(j, picture_map(const)[0], apicula))
    above, below = margin_of(walks, ground, h)
    h += above + below
    scene = Scene(w * PX, h * PX, tilt=TILT, ground=ground, px=PX)
    for glb, (ox, oy, oz), texmtx, turn in parts:
        scene.glb(glb, (ox, oy, oz + above * UNIT), texmtx, turn=turn)
    out = os.path.join(OUT, const[len('MAP_'):].lower())
    scene.render(out + '.png')
    img = Image.open(out + '.png').convert('RGBA')
    if const == 'MAP_PASTORIA_GYM':
        was = img.copy()
        for (x, y), (fx, fy) in sg.USER_FLOOR['pastoria'].items():
            img.paste(was.crop((fx * PX, fy * PX, (fx + 1) * PX, (fy + 1) * PX)), (x * PX, y * PX))
        img.convert('RGB').save(out + '.png')
    heights = scene.height
    # How far down the map (model units) each pixel's surface is: the tilt undone.
    depth_z = (np.arange(h * PX)[:, None] + 0.5) / S + (heights - ground) * TILT
    heights, depth_z = np.nan_to_num(heights, nan=-1e9), np.nan_to_num(depth_z, nan=-1e9)
    over, clear, seen = np.zeros(heights.shape, bool), np.zeros(heights.shape, bool), []
    for x, y, at in {tuple(p) for p in walks}:
        box, hit = covering(heights, depth_z, x, y + above, at, ground)
        if hit.sum() < MIN_PIXELS:
            hit = np.zeros_like(hit)
        over[box] |= hit
        clear[box] |= ~hit
        seen.append((x, y, at, box, hit))
    always, some = over & ~clear, over & clear
    always &= ~thin(always)
    some &= ~thin(some)
    cover = sorted([x, y, at] for x, y, at, box, hit in seen if (hit & some[box]).sum() >= MIN_PIXELS)
    src_px = np.asarray(img)
    for kind, mask in (('_top', always), ('_overhead', some if cover else np.zeros_like(some))):
        if mask.any():
            layer = np.zeros_like(src_px)
            layer[mask] = src_px[mask]
            Image.fromarray(layer).save(out + kind + '.png', optimize=True)
        elif os.path.exists(out + kind + '.png'):
            os.remove(out + kind + '.png')
    return const, w, h, ground, cover, (above, below)


def heights_entry(j, const, walks):
    """A map's heights.ts entry (hgss_render.py's form), or None for a flat one."""
    of, _, upper = picture_map(const)
    if upper:
        return None
    ground, t, found = ground_of(j, const, walks), j.tiles(of), j.heights(of)
    w, h = t['width'], t['height']
    # Of a tile's several, the one its walk is at (the last there), or the highest.
    stood = {(x, y): at for x, y, at in walks}
    value = {p: min(hs, key=lambda v: abs(v - stood[p])) if p in stood else hs[-1] for p, hs in found.items()}
    # (Pastoria Gym's floating bridges, at another level of the water: stood at with no floor there.)
    value.update({p: at for p, at in stood.items() if p in value and abs(value[p] - at) >= 64})
    value.update({p: at for p, at in stood.items() if p not in value})
    also = {p: [v for v in hs if abs(v - value[p]) >= 1] for p, hs in found.items() if len(hs) > 1 and t['rows'][p[1]][p[0]] != '#'}
    todo = list(value)
    if not todo:
        return None
    while todo:
        nxt = []
        for x, y in todo:
            for n in ((x, y - 1), (x, y + 1), (x - 1, y), (x + 1, y)):
                if 0 <= n[0] < w and 0 <= n[1] < h and n not in value:
                    value[n] = value[(x, y)]
                    nxt.append(n)
        todo = nxt
    # (An unwalkable tile's height is nobody's: its neighbour's to the left, the runs shorter.)
    rise = {}
    for y in range(h):
        for x in range(w):
            walked = t['rows'][y][x] != '#' or (x, y) in stood
            rise[(x, y)] = round(value[(x, y)] - ground) if walked or x == 0 else rise[(x - 1, y)]
    extra = sorted([x, y, round(v - ground)] for (x, y), vs in also.items() for v in vs if round(v - ground) != rise[(x, y)])
    if not extra and not any(rise.values()):
        return None
    levels = sorted(set(rise.values()))
    assert len(levels) <= len(LEVEL_CHARS), (const, len(levels))
    index = {v: LEVEL_CHARS[i] for i, v in enumerate(levels)}
    runs = lambda row: ''.join(c + (str(len(run)) if len(run) > 1 else '') for run, c in re.findall(r'((.)\2*)', row))
    return {'ground': int(ground), 'levels': levels, 'rows': [runs(''.join(index[rise[(x, y)]] for x in range(w))) for y in range(h)], **({'also': extra} if extra else {})}


def main():
    args = sys.argv[1:]
    apicula = 'apicula'
    if '--apicula' in args:
        i = args.index('--apicula')
        apicula = os.path.abspath(args[i + 1])
        del args[i:i + 2]
    force = '--force' in args
    args = [a for a in args if a != '--force']
    src, only = os.path.abspath(args[0]), set(args[1:])
    text = open(os.path.join(DATA, 'maps.ts'), encoding='utf8').read()
    walks = json.load(open(WALKS))
    # The four states of a gear room are drawn at one ground, over the places stood in any of them.
    rooms = collections.defaultdict(list)
    for k, v in walks.items():
        rooms[re.sub(r'State\d$', '', k)] += v
    walks = {k: rooms[re.sub(r'State\d$', '', k)] if re.search(r'State\d$', k) else v for k, v in walks.items()}
    maps = re.findall(r"^  (\w+): \{ name: '\w+', image: '/idle/gen4/maps/(\w+)\.png'", text, re.M)
    os.makedirs(OUT, exist_ok=True)
    os.makedirs(WORK, exist_ok=True)
    cover = json.load(open(COVER)) if os.path.exists(COVER) else {}
    key_of = {'MAP_' + name.upper(): key for key, name in maps}
    jobs = [(src, const, walks.get(key, []), apicula) for const, key in key_of.items() if (const in only if only else force or not os.path.exists(os.path.join(OUT, const[4:].lower() + '.png')))]
    with multiprocessing.Pool(max(1, (os.cpu_count() or 2) // 2)) as pool:
        for const, w, h, ground, under, margin in pool.imap_unordered(draw, jobs):
            key = key_of[const]
            cover.pop(key, None)
            if under or any(margin):
                cover[key] = {**({'margin': margin} if any(margin) else {}), **({'under': under} if under else {})}
            print(const, w, 'x', h, 'ground', ground, f'{len(under)} places under its overhead' if under else '', f'margin {margin}' if any(margin) else '', flush=True)
    cover = {k: cover[k] for k in sorted(cover) if k in key_of.values()}
    open(COVER, 'w', encoding='utf8', newline='\n').write('{\n' + ',\n'.join(f'  {json.dumps(k)}: {json.dumps(v)}' for k, v in cover.items()) + '\n}\n')
    j = sm.Sinnoh(src)
    out = {key: e for const, key in key_of.items() for e in [heights_entry(j, const, walks.get(key, []))] if e}
    open(os.path.join(DATA, 'heights.ts'), 'w', encoding='utf8', newline='\n').write(
        "// Generated by tools/idle/sinnoh_render.py from the pret/pokediamond decompilation. Don't edit by hand.\nimport type { MapHeights } from '../../areas.js';\n\n"
        "/** The walking heights of the Diamond maps the Sinnoh areas walk that aren't flat (maps.ts's, by name): the `ground` each map's picture is drawn with and its tiles' heights above it (MapHeights), the sprites raised by them as the pictures draw the ground (mapLift). */\n"
        'export const SINNOH_HEIGHTS: Record<string, MapHeights> = {\n' + ''.join(f'  {k}: {js(v)},\n' for k, v in out.items()) + '};\n')
    print(len(jobs), 'pictures,', len(out), 'maps with heights')


if __name__ == '__main__':
    main()
