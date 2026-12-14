"""A live 3D map prototype (issue #305: three.js instead of pre-rendered pictures): writes one X zone's map pieces and
props as plain geometry, materials and textures for live/index.html to draw with three.js, and its walk grid.

    python xy_live.py ZONE OUTDIR      then serve OUTDIR (python -m http.server) and open it in a browser

OUTDIR gets map.json (the materials, each mesh's place in map.bin, the walk grid, the start tile), map.bin (each mesh's
corners: position, colour, the fragment lighting xy_render.light makes up, and the uv of each texture unit with the
material's own scale and offset applied), tex/*.png (the textures, row 0 the top, v = 1), the viewer (live/index.html) and
the player's sprite (Black's Hilbert, a stand-in). Everything written is from the user's own game: OUTDIR must stay
outside the repo, never committed or published."""
import json, os, shutil, sys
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


def export(zone, outdir, start_edge='right'):
    g = xy_data.Game()
    z = g.zone(zone)
    m = g.matrix(z['matrix'])
    textures = {}
    for pack in g.area_textures(z['area']):
        for name, t in bch.BCH(pack).textures().items():
            textures[name] = t['image']
    x0, y0, x1, y1 = xy_map.walkable_extent(g, m, xy_map.zone_extent(g, z, m))
    T, side = xy_data.TILE, xy_data.PIECE * xy_data.TILE
    shift = np.array([-x0 * T, 0, -y0 * T])
    os.makedirs(os.path.join(outdir, 'tex'), exist_ok=True)
    materials, mat_index, meshes, chunks, used = [], {}, [], [], set()
    offset = 0

    def add(mesh, material, tex, origin, prop=None):
        nonlocal offset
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
                    Image.fromarray(bleed(img)).save(os.path.join(outdir, 'tex', n + '.png'))
                    used.add(n)
                names.append(n)
            else:
                names.append(None)
        pos = mesh['pos'] if prop is None else xy_map.transform(mesh['pos'], prop)
        normal = mesh['normal'] if prop is None else xy_map.transform(mesh['normal'], prop, turn_only=True)
        pos = pos + origin
        lit = xy_render.light(material, normal)
        uvs = []
        for k in range(3):
            uv = mesh['uv'][k] if mesh['uv'][k].any() else mesh['uv'][0]
            c = material['coords'][k] if k < len(material.get('coords', [])) else None
            if c and c['projection'] == 0:
                uv = uv * np.array(c['scale']) + np.array(c['translate'])
            uvs.append(uv)
        data = np.c_[pos, mesh['color'], lit, *uvs].astype('<f4')  # 3 + 4 + 3 + 6 floats a corner
        chunks.append(data.tobytes())
        meshes.append({'material': mat_index[key], 'textures': names, 'offset': offset, 'count': len(pos)})
        offset += data.nbytes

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
                            add(mesh, model['materials'][mesh['material']], textures, origin)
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
    grid = xy_map.walk_grid(z, pieces, (x0, y0, x1, y1), 0)
    area = largest_area(grid['rows'])
    start = edge_tile(grid['rows'], area, start_edge)
    open(os.path.join(outdir, 'map.bin'), 'wb').write(b''.join(chunks))
    json.dump({'zone': zone, 'tile': T, 'size': [x1 - x0, y1 - y0], 'materials': materials, 'meshes': meshes,
               'rows': grid['rows'], 'grass': grid['grass'], 'start': start}, open(os.path.join(outdir, 'map.json'), 'w'))
    shutil.copy(os.path.join(HERE, 'live', 'index.html'), os.path.join(outdir, 'index.html'))
    shutil.copy(HERO, os.path.join(outdir, 'hero.png'))
    print(f'{len(meshes)} meshes, {len(materials)} materials, {len(used)} textures, {offset / 1e6:.1f} MB of corners, start {start}')


if __name__ == '__main__':
    export(int(sys.argv[1]), sys.argv[2], *(sys.argv[3:4]))
