"""A live 3D map prototype (issue #305: three.js instead of pre-rendered pictures): writes one X zone's map pieces and
props as plain geometry, materials and textures for live/index.html to draw with three.js, and its walk grid.

    python xy_live.py ZONE OUTDIR      then serve OUTDIR (python -m http.server) and open it in a browser

OUTDIR gets the scene (`scene`: map.json, map.bin, tex/*.png, as kalos_routes.py writes the runs' maps), the walk grid
and a start tile, the viewer (live/index.html) and the player's sprite (Black's Hilbert, a stand-in). Everything written is from the user's own game: OUTDIR must stay
outside the repo, never committed or published."""
import json, os, shutil, sys
from collections import deque
import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
sys.path.insert(0, os.path.join(HERE, '..', 'bw'))
import bch, xy_data, xy_map, xy_render  # noqa: E402
from unova_routes import edge_tile, largest_area  # noqa: E402

REPO = os.path.abspath(os.path.join(HERE, '..', '..', '..'))
HERO = os.path.join(REPO, 'apps', 'web', 'public', 'overworld', 'bw', 'hero.png')
MATERIAL_KEYS = ('textures', 'wrap', 'alpha_test', 'blend', 'tev', 'tev_buffer', 'depth', 'cull', 'light_flags')


def bleed(img, passes=8):
    """An RGBA texture with its see-through texels' colour taken from their nearest visible ones: smooth filtering and
    mipmaps (which the software renderer doesn't do) otherwise mix their black into leaves' and edges' borders."""
    if img.ndim != 3 or img.shape[2] != 4:
        return img
    rgb, alpha = img[..., :3].astype(float), img[..., 3]
    known = alpha > 0
    if known.all() or not known.any():
        return img
    for _ in range(passes):
        acc, cnt = np.zeros_like(rgb), np.zeros(alpha.shape)
        for dy, dx in ((0, 1), (0, -1), (1, 0), (-1, 0)):
            k = np.roll(known, (dy, dx), (0, 1))
            acc += np.roll(rgb, (dy, dx), (0, 1)) * k[..., None]
            cnt += k
        grow = ~known & (cnt > 0)
        rgb[grow] = acc[grow] / cnt[grow][:, None]
        known = known | grow
    out = img.copy()
    out[..., :3] = rgb.astype(np.uint8)
    return out


HEIGHT_SCALE, NO_HEIGHT = 4, -32768  # floor heights in quarter units, as int16; none where the collision has no floor


def floor_heights(pieces, extent, shift, tops=None, rows=None):
    """Each tile's floor height (int16, HEIGHT_SCALE to a unit, row by row from the scene's top left; NO_HEIGHT where
    there's none), from the pieces' collision floors (xy_data.collision) under its middle. It's what the characters stand
    on: the drawn model's top would put them on roofs (Santalune Gym's tent) and treetops.

    A tile with several floors (Coumarine Gym's tower, its platforms over the ground) takes the one its walk reaches: on
    the walk grid's walkable tiles (`rows`), from each area's lowest floor, every step on to the floor nearest the tile it
    came from (so the ground under a platform stays the ground, and Viola's stage, climbed by its steps, the stage); then the
    tiles off the walk outwards from it the same way. Tiles reached by neither take their highest. With the drawn tops (`tops`, a map with bridges) a walkable tile drawn well above its floor
    has none: a bridge's deck, which the collision leaves out (Frost Cavern's, its river's floor under it), is found by the
    map's own look-down instead."""
    x0, y0, x1, y1 = extent
    T, side = xy_data.TILE, xy_data.PIECE * xy_data.TILE
    w, hh = x1 - x0, y1 - y0
    floors = [[[] for _ in range(w)] for _ in range(hh)]
    for col, row, p in pieces:
        if not p['collision'] or p['collision'][:4] != b'coll':
            continue
        tris = np.array(xy_data.collision(p['collision']), float).reshape(-1, 3, 3)
        if not len(tris):
            continue
        tris = tris + (np.array([col * side + side / 2, 0, row * side + side / 2]) + shift)
        for t in tris:
            (ax, ay, az), (bx, by, bz), (cx, cy, cz) = t
            det = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz)
            if abs(det) < 1e-9:
                continue
            i0 = max(0, int(np.floor(min(ax, bx, cx) / T - 0.5)))
            i1 = min(w - 1, int(np.ceil(max(ax, bx, cx) / T - 0.5)))
            j0 = max(0, int(np.floor(min(az, bz, cz) / T - 0.5)))
            j1 = min(hh - 1, int(np.ceil(max(az, bz, cz) / T - 0.5)))
            if i0 > i1 or j0 > j1:
                continue
            px, pz = np.meshgrid((np.arange(i0, i1 + 1) + 0.5) * T, (np.arange(j0, j1 + 1) + 0.5) * T)
            w0 = ((bz - cz) * (px - cx) + (cx - bx) * (pz - cz)) / det
            w1 = ((cz - az) * (px - cx) + (ax - cx) * (pz - cz)) / det
            w2 = 1 - w0 - w1
            inside = (w0 >= -1e-6) & (w1 >= -1e-6) & (w2 >= -1e-6)
            y = w0 * ay + w1 * by + w2 * cy
            for jj, ii in zip(*np.nonzero(inside)):
                floors[j0 + jj][i0 + ii].append(float(y[jj, ii]))
    h = np.full((hh, w), np.nan)
    for j in range(hh):
        for i in range(w):
            if floors[j][i]:
                h[j, i] = max(floors[j][i])
    if rows is not None:
        walk = [[c == '.' for c in r] for r in rows]
        seen = np.zeros((hh, w), bool)
        # Each walkable area from its tile with the lowest floor, in order of height (the ground first).
        starts = sorted(((min(floors[j][i]), j, i) for j in range(hh) for i in range(w) if walk[j][i] and floors[j][i]))
        for y0_, j, i in starts:
            if seen[j, i]:
                continue
            seen[j, i] = True
            h[j, i] = y0_
            q = deque([(j, i)])
            while q:
                cj, ci = q.popleft()
                for nj, ni in ((cj + 1, ci), (cj - 1, ci), (cj, ci + 1), (cj, ci - 1)):
                    if 0 <= nj < hh and 0 <= ni < w and walk[nj][ni] and not seen[nj, ni] and floors[nj][ni]:
                        seen[nj, ni] = True
                        h[nj, ni] = min(floors[nj][ni], key=lambda f: abs(f - h[cj, ci]))
                        q.append((nj, ni))
        # Then the tiles off the walk, outwards from it, each the floor nearest its neighbour's (the Gym Trainer and the
        # leader stand beside the player's spots, on tiles the grid has blocked: Coumarine's, not up the tower over them).
        q = deque(zip(*np.nonzero(seen)))
        while q:
            cj, ci = q.popleft()
            for nj, ni in ((cj + 1, ci), (cj - 1, ci), (cj, ci + 1), (cj, ci - 1)):
                if 0 <= nj < hh and 0 <= ni < w and not seen[nj, ni] and floors[nj][ni]:
                    seen[nj, ni] = True
                    near = min(floors[nj][ni], key=lambda f: abs(f - h[cj, ci]))
                    # (No floor within a tile of it: level with it, as Ramos beside the player at the foot of his tower.)
                    h[nj, ni] = near if abs(near - h[cj, ci]) <= T else h[cj, ci]
                    q.append((nj, ni))
    if tops is not None and rows is not None:
        walkable = np.array([[c == '.' for c in r] for r in rows])
        h[walkable & (tops - np.nan_to_num(h, nan=np.inf) > T / 2)] = np.nan
    return np.where(np.isnan(h), NO_HEIGHT, np.round(np.nan_to_num(h) * HEIGHT_SCALE)).astype('<i2')


def ground_floors(floors, tris, extent):
    """Each tile's floor (`floor_heights`' int16 grid) raised to the drawn ground over it: the lowest of the pieces' own
    models (`tris`, world units from the matrix's top left corner; no props or tall grass) at its centre no lower than its
    collision floor (a unit's slack), where there's one. For maps whose collision is one flat slab under ground that rises
    and falls above it (Route 10's, some 20 units under its grass: the characters sank to their waists, the user's)."""
    x0, y0, x1, y1 = extent
    T = xy_data.TILE
    out = floors.reshape(y1 - y0, x1 - x0).copy()
    level = np.where(out == NO_HEIGHT, np.nan, out / HEIGHT_SCALE)
    best = np.full(out.shape, np.inf)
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
        y = a[1] + u * (b[1] - a[1]) + v * (c[1] - a[1])
        sub = (slice(j0[k], j1[k] + 1), slice(i0[k], i1[k] + 1))
        ok = (u >= -1e-4) & (v >= -1e-4) & (u + v <= 1 + 1e-4) & (y >= level[sub] - 1)
        best[sub] = np.where(ok, np.minimum(best[sub], y), best[sub])
    raise_ = np.isfinite(best) & ~np.isnan(level)
    out[raise_] = np.round(best[raise_] * HEIGHT_SCALE)
    return out.ravel().astype('<i2')


def scene(zone, outdir, game=None, bridges=False, cover=None, slab=False):
    """Writes one zone's 3D scene into `outdir` (map.json, map.bin, tex/*.png) and returns its walk grid
    (xy_map.walk_grid's, in tiles from the scene's top left corner, which is world (0, 0); with `bridges`, its bridges
    found on the drawn ground's heights, the pieces' and props' models without the tall grass: xy_map.bridges, only for
    the maps that need it, since on others it opens a few level blocked tiles too, Route 13's rocks and Route 14's posts).
    `slab`: the collision is one flat slab under the drawn ground, its floors raised onto it (`ground_floors`). `cover`: tiles (x0, y0, x1, y1) of the zone's matrix the scene reaches as well (Coumarine Gym's rails, round its tree
    beyond its walk grid); the grid's `extent` is the scene's top left and bottom right tiles in the matrix.

    map.json: the tile's size in world units, the map's size in tiles, the materials (each one's texture combiner, alpha
    test, blending, depth and wrap settings, as bch.py reads them) and the meshes; each mesh's corners are shared through
    an index list: its offsets in map.bin of its positions (float32 x3), colours (uint8 x4), fragment lighting (uint8
    x4, xy_render.light's made-up light), one uv set (float32 x2, the material's own scale and offset applied) for each
    texture unit with a texture, and its indices (uint16, or uint32 where `wide`); `heights`: where in map.bin each tile's floor
    height is (`floor_heights`)."""
    g = game or xy_data.Game()
    z = g.zone(zone)
    m = g.matrix(z['matrix'])
    textures = {}
    for pack in g.area_textures(z['area']):
        for name, t in bch.BCH(pack).textures().items():
            textures[name] = t['image']
    x0, y0, x1, y1 = xy_map.walkable_extent(g, m, xy_map.zone_extent(g, z, m))
    if cover:
        x0, y0, x1, y1 = min(x0, cover[0]), min(y0, cover[1]), max(x1, cover[2]), max(y1, cover[3])
    T, side = xy_data.TILE, xy_data.PIECE * xy_data.TILE
    shift = np.array([-x0 * T, 0, -y0 * T])
    os.makedirs(os.path.join(outdir, 'tex'), exist_ok=True)
    materials, mat_index, meshes, chunks, used, drawn, laid = [], {}, [], [], set(), [], []
    size = 0

    def put(arr):
        nonlocal size
        at = size
        b = arr.tobytes()
        b += bytes(-len(b) % 4)
        chunks.append(b)
        size += len(b)
        return at

    def add(mesh, material, tex, origin, prop=None, ground=True):
        key = json.dumps({k: material.get(k) for k in MATERIAL_KEYS}, sort_keys=True, default=str)
        if key not in mat_index:
            mat_index[key] = len(materials)
            materials.append({k: material.get(k) for k in MATERIAL_KEYS} | {'priority': mesh.get('priority', 0)})
        names = []
        for k in range(3):
            n = material['textures'][k] if k < len(material['textures']) else None
            if n and n in tex:
                if n not in used:
                    img = (np.clip(tex[n], 0, 1) * 255 if tex[n].dtype != np.uint8 else tex[n]).astype(np.uint8)
                    Image.fromarray(bleed(img)).save(os.path.join(outdir, 'tex', n + '.png'), optimize=True)
                    used.add(n)
                names.append(n)
            else:
                names.append(None)
        pos = mesh['pos'] if prop is None else xy_map.transform(mesh['pos'], prop)
        normal = mesh['normal'] if prop is None else xy_map.transform(mesh['normal'], prop, turn_only=True)
        pos = (pos + origin).astype('<f4')
        if ground:
            drawn.append(pos)
            if prop is None:
                laid.append(pos)
        col = np.round(np.clip(mesh['color'], 0, 1) * 255).astype(np.uint8)
        # A mesh with no texture at all is black: the only one (Santalune Gym's shell round the whole room, white in its
        # data) is something X's own camera never shows, and white it covered the room's edges (the user's, 2026-12-14).
        if not any(names):
            col[:, :3] = 0
        lit = np.c_[np.round(np.clip(xy_render.light(material, normal), 0, 1) * 255), np.full(len(pos), 255)].astype(np.uint8)
        uvs = []
        for k in range(3):
            if names[k] is None:
                uvs.append(None)
                continue
            uv = mesh['uv'][k] if mesh['uv'][k].any() else mesh['uv'][0]
            c = material['coords'][k] if k < len(material.get('coords', [])) else None
            if c and c['projection'] == 0:
                uv = uv * np.array(c['scale']) + np.array(c['translate'])
            uvs.append(uv.astype('<f4'))
        # Corners shared: the meshes come as one row per triangle corner, most of them repeated.
        rows = np.ascontiguousarray(np.c_[pos.view(np.uint8).reshape(len(pos), -1), col, lit, *[u.view(np.uint8).reshape(len(pos), -1) for u in uvs if u is not None]])
        _, first, inverse = np.unique(rows.view(np.dtype((np.void, rows.shape[1]))).ravel(), return_index=True, return_inverse=True)
        wide = len(first) > 0xFFFF
        meshes.append({'material': mat_index[key], 'textures': names, 'vertices': len(first), 'indices': len(pos),
                       'pos': put(pos[first]), 'col': put(col[first]), 'lit': put(lit[first]),
                       'uv': [None if u is None else put(u[first]) for u in uvs],
                       'idx': put(inverse.ravel().astype('<u4' if wide else '<u2')), 'wide': wide})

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
                    for mesh in model['meshes']:
                        if mesh['visible']:
                            add(mesh, model['materials'][mesh['material']], textures, origin, ground=model_data is p['model'])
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
                        add(mesh, model['materials'][mesh['material']], ptex, shift, prop)
    tops = xy_map.drawn_tops(np.concatenate(drawn).reshape(-1, 3, 3) + np.array([x0 * T, 0, y0 * T]), (x0, y0, x1, y1)) if bridges else None
    grid = xy_map.walk_grid(z, pieces, (x0, y0, x1, y1), 0, tops) | {'extent': (x0, y0, x1, y1)}
    floors = floor_heights(pieces, (x0, y0, x1, y1), shift, tops, grid['rows'])
    if slab:
        floors = ground_floors(floors, np.concatenate(laid).reshape(-1, 3, 3) + np.array([x0 * T, 0, y0 * T]), (x0, y0, x1, y1))
    heights = put(floors)
    open(os.path.join(outdir, 'map.bin'), 'wb').write(b''.join(chunks))
    json.dump({'version': 2, 'zone': zone, 'tile': T, 'size': [x1 - x0, y1 - y0], 'materials': materials, 'meshes': meshes,
               'heights': {'offset': heights, 'scale': HEIGHT_SCALE, 'none': NO_HEIGHT}},
              open(os.path.join(outdir, 'map.json'), 'w'), separators=(',', ':'))
    tex_bytes = sum(os.path.getsize(os.path.join(outdir, 'tex', n + '.png')) for n in used)
    print(f'zone {zone}: {len(meshes)} meshes, {len(materials)} materials, {len(used)} textures; map.bin {size / 1e6:.1f} MB, textures {tex_bytes / 1e6:.1f} MB')
    return grid


def demo(zone, outdir, start_edge='right'):
    """The prototype viewer: the scene, the walk grid and a start tile in map.json's `demo`, the viewer and the sprite."""
    grid = scene(zone, outdir)
    area = largest_area(grid['rows'])
    # (A map with no walkable tile, Anistar Gym's, all on rails: the middle.)
    start = edge_tile(grid['rows'], area, start_edge) if area else (len(grid['rows'][0]) // 2, len(grid['rows']) // 2)
    path = os.path.join(outdir, 'map.json')
    data = json.load(open(path))
    data |= {'rows': grid['rows'], 'grass': grid['grass'], 'start': start}
    json.dump(data, open(path, 'w'), separators=(',', ':'))
    shutil.copy(os.path.join(HERE, 'live', 'index.html'), os.path.join(outdir, 'index.html'))
    shutil.copy(HERO, os.path.join(outdir, 'hero.png'))


if __name__ == '__main__':
    demo(int(sys.argv[1]), sys.argv[2], *(sys.argv[3:4]))
