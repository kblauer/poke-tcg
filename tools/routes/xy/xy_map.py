"""Drawing an X map from above with a slight tilt, as the HGSS maps are drawn (16 px a tile, the ground on the tile grid,
anything higher drawn further up): issue #305's step 2 prototype. A zone's map is its matrix's pieces (40x40 tiles each);
a zone sharing a big outdoor matrix (Route 7's) is cut out of it by the matrix's zone blocks (10x10 tiles each). Each
piece's BCH model stands about the piece's centre (18 units a tile, x east, z south, y up), its props (buildings, fences)
at their own places (world units from the matrix's top left corner); the textures are in the zone's area's 'AD' texture
packs. Drawn by xy_render.Renderer (each material's texture combiner, alpha test and blending).

    python xy_map.py ZONE OUT.png [--grid]   (--grid: also OUT_grid.png, the walk grid drawn over it: blocked tiles red,
                                              tall grass green, trainers orange, item balls white, people blue, warps magenta)
"""
import os, sys
import numpy as np
from PIL import Image, ImageDraw

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import bch, xy_data, xy_render  # noqa: E402

PX = 16
MARGIN = 320  # room above the top row for what stands up (Route 7's Battle Chateau), trimmed to what's drawn (`trim_top`)
BACKGROUND = (22, 44, 28)
FOG = ((40, 62, 44), 0.18)  # the forest's fog, guessed: dark green, mixed into fog-enabled materials of dungeon maps
# (models named d01_…); the games' fog settings aren't read yet, so towns and routes get none.


def zone_extent(g, z, m):
    """The zone's part of its matrix, in tiles: (x0, y0, x1, y1), from the matrix's zone blocks (the whole matrix when it
    has none, or none name the zone)."""
    full = (0, 0, m['width'] * xy_data.PIECE, m['height'] * xy_data.PIECE)
    blocks = m.get('zones')
    if not blocks:
        return full
    bw = m['width'] * 4
    cells = [(i % bw, i // bw) for i, v in enumerate(blocks) if v == z['id']]
    if not cells:
        return full
    b = xy_data.PIECE // 4
    xs, ys = [c[0] for c in cells], [c[1] for c in cells]
    return (min(xs) * b, min(ys) * b, (max(xs) + 1) * b, (max(ys) + 1) * b)


def walkable_extent(g, m, extent, pad=4):
    """`extent` (tiles) cut down to its walkable tiles' bounding box and `pad` tiles round it (the big matrices fill the
    rest of a zone's blocks with flat stand-in ground)."""
    x0, y0, x1, y1 = extent
    xs, ys = [], []
    for i, n in enumerate(m['pieces']):
        if n == 0xFFFF:
            continue
        col, row = i % m['width'], i // m['width']
        tiles = g.piece(n)['tiles']
        for k, t in enumerate(tiles):
            tx, ty = col * xy_data.PIECE + k % xy_data.PIECE, row * xy_data.PIECE + k // xy_data.PIECE
            if x0 <= tx < x1 and y0 <= ty < y1 and xy_data.walkable(t):
                xs.append(tx)
                ys.append(ty)
    if not xs:
        return extent
    return (max(x0, min(xs) - pad), max(y0, min(ys) - pad), min(x1, max(xs) + 1 + pad), min(y1, max(ys) + 1 + pad))


def render(zone, out, grid=False, tilt=0.6, game=None, crop=True, props=True, ss=2):
    g = game or xy_data.Game()
    z = g.zone(zone)
    m = g.matrix(z['matrix'])
    textures = {}
    for pack in g.area_textures(z['area']):
        for name, t in bch.BCH(pack).textures().items():
            textures[name] = t['image']
    x0, y0, x1, y1 = zone_extent(g, z, m) if crop else (0, 0, m['width'] * xy_data.PIECE, m['height'] * xy_data.PIECE)
    if crop:
        x0, y0, x1, y1 = walkable_extent(g, m, (x0, y0, x1, y1))
    side = xy_data.PIECE * xy_data.TILE
    T = xy_data.TILE
    scale = PX / T
    r = xy_render.Renderer((x1 - x0) * PX, (y1 - y0) * PX + MARGIN, scale, tilt=tilt, background=BACKGROUND, ss=ss)
    # World units to the picture's: the zone's top left tile at (0, MARGIN).
    shift = np.array([-x0 * T, 0, -y0 * T + MARGIN / scale])
    pieces = []
    prop_models = {}
    for i, n in enumerate(m['pieces']):
        if n == 0xFFFF:
            continue
        col, row = i % m['width'], i // m['width']
        if not (col * xy_data.PIECE < x1 and (col + 1) * xy_data.PIECE > x0 and row * xy_data.PIECE < y1 and (row + 1) * xy_data.PIECE > y0):
            continue
        p = g.piece(n)
        pieces.append((col, row, p))
        origin = np.array([col * side + side / 2, 0, row * side + side / 2]) + shift
        for model_data in (p['model'], p['grass']):
            if model_data:
                for model in bch.BCH(model_data).models():
                    if model['name'] and model['name'][0] == 'd' and model['name'][1:3].isdigit():
                        r.fog = (np.array(FOG[0]) / 255, FOG[1])
                    for mesh in model['meshes']:
                        if mesh['visible']:
                            r.mesh(mesh, model['materials'][mesh['material']], textures, origin)
        if props:
            for prop in p['props']:
                if prop['model'] not in prop_models:
                    prop_models[prop['model']] = g.prop(prop['model'])
                pm = prop_models[prop['model']]
                if not pm:
                    continue
                ptex = dict(textures)
                ptex.update(pm['textures'])
                for model in pm['models']:
                    for mesh in model['meshes']:
                        if mesh['visible']:
                            moved = dict(mesh, pos=transform(mesh['pos'], prop), normal=transform(mesh['normal'], prop, turn_only=True))
                            r.mesh(moved, model['materials'][mesh['material']], ptex, shift)
    r.save(out)
    top = trim_top(out)
    if grid:
        draw_grid(out, z, pieces, (x0, y0, x1, y1), top)
    return {'image': out, 'extent': (x0, y0, x1, y1), 'top': top // PX, **walk_grid(z, pieces, (x0, y0, x1, y1), top // PX)}


def trim_top(out):
    """Cuts the picture's empty headroom (rows of BACKGROUND above anything drawn) in whole tiles: what's left above the
    zone's top tile row, in pixels."""
    img = Image.open(out)
    a = np.asarray(img.convert('RGB')).astype(int)
    drawn = np.nonzero((np.abs(a - np.array(BACKGROUND)).max(axis=2) > 8).any(axis=1))[0]
    first = int(drawn[0]) if len(drawn) else MARGIN
    cut = min(first, MARGIN) // PX * PX
    img.crop((0, cut, img.width, img.height)).save(out)
    return MARGIN - cut


def walk_grid(z, pieces, extent, top, tops=None):
    """The picture's tiles (its headroom's `top` rows first, blocked): `rows` ('.' walkable, '#' not: `xy_data.walkable`,
    with `bridges` when the drawn ground's heights `tops` are given), `grass` ('g' tall grass), `water` ('~' water,
    `xy_data.WATER`: walkable, surfed where the map is), and the zone's `warps`
    (their tiles, the zone each leads to) and `people` (their tiles, trainers' `sight`)."""
    x0, y0, x1, y1 = extent
    rows = [['#'] * (x1 - x0) for _ in range(top + y1 - y0)]
    grass = [['.'] * (x1 - x0) for _ in range(top + y1 - y0)]
    water = [['.'] * (x1 - x0) for _ in range(top + y1 - y0)]
    for col, row, p in pieces:
        for k, t in enumerate(p['tiles']):
            tx, ty = col * xy_data.PIECE + k % p['width'], row * xy_data.PIECE + k // p['width']
            if x0 <= tx < x1 and y0 <= ty < y1 and xy_data.walkable(t):
                rows[top + ty - y0][tx - x0] = '.'
                if t >> 13 & 1:
                    grass[top + ty - y0][tx - x0] = 'g'
                if t & 0xFF == xy_data.WATER:
                    water[top + ty - y0][tx - x0] = '~'
    if tops is not None:
        bridges(rows, tops, top)
    # Each warp's number in the zone (`index`) and the one it leads to in its zone (`warp`): Route 20's lead back into it.
    warps = [{'x': int(e['x'] // xy_data.TILE) - x0, 'y': top + int(e['y'] // xy_data.TILE) - y0, 'to': e['zone'], 'index': i, 'warp': e['warp']}
             for i, e in enumerate(z['entities']['warps']) if e['type'] == 0]
    people = [{'x': e['x'] - x0, 'y': top + e['y'] - y0, 'sight': e['sight']} for e in z['entities']['people']]
    return {'rows': [''.join(r) for r in rows], 'grass': [''.join(r) for r in grass], 'water': [''.join(r) for r in water], 'warps': warps, 'people': people}


LEVEL = 3   # model units: a bridge's tiles lie within this of the ground at its ends (a sixth of a tile; X's decks lie 0-1 above)
SPAN = 2    # tiles: the longest blocked run a bridge crosses (Frost Cavern's has one at each bank, water between)


def drawn_tops(tris, extent):
    """The drawn map's height (model units, y up) at each tile's centre of `extent` (tiles): the highest of `tris`
    (n x 3 corners, world units from the matrix's top left corner) over it, -inf where nothing is drawn."""
    x0, y0, x1, y1 = extent
    T = xy_data.TILE
    out = np.full((y1 - y0, x1 - x0), -np.inf)
    tris = np.asarray(tris, dtype=float) - np.array([x0 * T, 0, y0 * T])
    lo, hi = tris.min(axis=1), tris.max(axis=1)
    i0 = np.maximum(np.ceil(lo[:, 0] / T - 0.5), 0).astype(int)
    i1 = np.minimum(np.floor(hi[:, 0] / T - 0.5), x1 - x0 - 1).astype(int)
    j0 = np.maximum(np.ceil(lo[:, 2] / T - 0.5), 0).astype(int)
    j1 = np.minimum(np.floor(hi[:, 2] / T - 0.5), y1 - y0 - 1).astype(int)
    for k in np.nonzero((i1 >= i0) & (j1 >= j0))[0]:
        a, b, c = tris[k]
        d = (b[0] - a[0]) * (c[2] - a[2]) - (c[0] - a[0]) * (b[2] - a[2])
        if abs(d) < 1e-9:
            continue
        X, Z = np.meshgrid((np.arange(i0[k], i1[k] + 1) + 0.5) * T, (np.arange(j0[k], j1[k] + 1) + 0.5) * T)
        u = ((X - a[0]) * (c[2] - a[2]) - (c[0] - a[0]) * (Z - a[2])) / d
        v = ((b[0] - a[0]) * (Z - a[2]) - (X - a[0]) * (b[2] - a[2])) / d
        y = np.where((u >= -1e-4) & (v >= -1e-4) & (u + v <= 1 + 1e-4), a[1] + u * (b[1] - a[1]) + v * (c[1] - a[1]), -np.inf)
        sub = out[j0[k]:j1[k] + 1, i0[k]:i1[k] + 1]
        np.maximum(sub, y, out=sub)
    return out


def bridges(rows, tops, top=0):
    """Opens the bridges the walk grid leaves out (`rows` changed in place, `tops` the drawn heights of its tiles below
    the headroom's `top` rows). Frost Cavern's bridge has a blocked row at each bank, the water between walkable, and the
    collision mesh has no floor there (only the river's, under it), so neither says the player crosses; the drawn deck
    does. A straight run of up to SPAN blocked tiles between two walkable ones opens where the drawn surface over the
    run and its ends is level (within LEVEL): a bank's slope, a fence or a tree stands higher or lower than the ground
    beside it, a deck doesn't."""
    h, w = len(rows), len(rows[0])
    opened = []
    for y in range(top, h):
        for x in range(w):
            if rows[y][x] != '.':
                continue
            for dx, dy in ((1, 0), (0, 1)):
                for n in range(1, SPAN + 1):
                    ex, ey = x + dx * (n + 1), y + dy * (n + 1)
                    if not (top <= ey < h and ex < w) or rows[ey][ex] != '.':
                        continue
                    run = [(x + dx * k, y + dy * k) for k in range(1, n + 1)]
                    if any(rows[ty][tx] == '.' for tx, ty in run):
                        break
                    heights = [tops[ty - top][tx] for tx, ty in [(x, y)] + run + [(ex, ey)]]
                    if max(heights) - min(heights) <= LEVEL:
                        opened += run
                    break
    for x, y in opened:
        rows[y][x] = '.'
    return opened


def transform(v, prop, turn_only=False):
    """A prop's model points placed: scaled, turned about y (its yaw, radians) and moved to its world position."""
    sx, sy, sz = prop['scale']
    _rx, ry, _rz = prop['rotate']
    c, s = np.cos(ry), np.sin(ry)
    v = v * (np.array([sx, sy, sz]) if not turn_only else 1)
    v = np.c_[v[:, 0] * c + v[:, 2] * s, v[:, 1], -v[:, 0] * s + v[:, 2] * c]
    return v if turn_only else v + np.array(prop['pos'])


def draw_grid(out, z, pieces, extent, top=MARGIN):
    x0, y0, x1, y1 = extent
    img = Image.open(out).convert('RGBA')
    over = Image.new('RGBA', img.size, (0, 0, 0, 0))
    dr = ImageDraw.Draw(over)
    for col, row, p in pieces:
        for k, t in enumerate(p['tiles']):
            tx, ty = col * xy_data.PIECE + k % p['width'], row * xy_data.PIECE + k // p['width']
            if not (x0 <= tx < x1 and y0 <= ty < y1):
                continue
            x, y = (tx - x0) * PX, (ty - y0) * PX + top
            if not xy_data.walkable(t):
                dr.rectangle([x, y, x + PX - 1, y + PX - 1], fill=(255, 0, 0, 70))
            elif t >> 13 & 1:
                dr.rectangle([x, y, x + PX - 1, y + PX - 1], outline=(0, 255, 0, 150))
            else:
                dr.rectangle([x, y, x + PX - 1, y + PX - 1], outline=(255, 255, 255, 60))
    for e in z['entities']['people']:
        x, y = (e['x'] - x0) * PX + PX // 2, (e['y'] - y0) * PX + top + PX // 2
        fill = (255, 150, 0, 255) if e['sight'] else (255, 255, 255, 255) if e['model'] == 8192 else (60, 120, 255, 255)
        dr.ellipse([x - 5, y - 5, x + 5, y + 5], fill=fill, outline=(0, 0, 0, 255))
    for e in z['entities']['warps']:
        if e['type'] != 0:  # other coordinate kinds (rails) not drawn
            continue
        x, y = (e['x'] / xy_data.TILE - x0) * PX, (e['y'] / xy_data.TILE - y0) * PX + top
        hw, hh = max(1, abs(e['w'])) * PX / 2, max(1, abs(e['h'])) * PX / 2
        dr.rectangle([x - hw, y - hh, x + hw, y + hh], outline=(255, 0, 255, 255), width=3)
    Image.alpha_composite(img, over).save(out.replace('.png', '_grid.png'))


if __name__ == '__main__':
    render(int(sys.argv[1]), sys.argv[2], grid="--grid" in sys.argv)
