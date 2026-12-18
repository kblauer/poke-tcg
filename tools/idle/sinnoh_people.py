"""Makes the overworld sprites of the Idle Adventure's Sinnoh people (README: Idle Adventure, Sinnoh) from a checkout of
the pret/pokediamond decompilation: every sprite packages/idle/src/data/gen4/areas.ts names (Diamond's texture names,
`dp/` before them) that the card runs' maps don't draw already (tools/routes/dp/dp_sprites.py's SPRITES), in that tool's
strips (apps/web/public/overworld/dp/<name>.png: 12 frames, 32x32), and what else the run shows:
- the legendary Pokémon (`sppoke1` to `sppoke12`): each one's first frame, a 64x64 one halved (as hgss_sprites.py's `big`);
- Professor Rowan (`doctor`) and his briefcase (`bag`) for the starter's scene;
- Lucas and Dawn cycling (`cyclehero`, `cycleheroine`) and fishing (`fish_hero`, `fish_heroine`: 16 frames, as
  hgss_people.py's: 4 each facing left, up, down and right);
- Lucas and Dawn surfing (`swimhero`, `swimheroine`: 12 frames, 32x40, all standing): Diamond draws the rider's sprite
  on a 3D model (fldeff narc 81, `sea_ride`; pokeplatinum's surf_mount_renderer.c), so the model is drawn here by the
  maps' own renderer, turned each way, with the rider where the game puts them: 7 units up and 4 towards the camera.

Usage: python tools/idle/sinnoh_people.py <pokediamond checkout> --apicula <apicula.exe>"""
import os, re, sys, tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))
sys.path.insert(0, os.path.join(ROOT, 'tools', 'routes', 'dp'))
import dp_sprites as ds
from hgss_map import convert
from hgss_sprites import FRAME, WALK
from render_hgss import Scene
from PIL import Image

OUT = ds.OVERWORLD
AREAS = os.path.join(ROOT, 'packages', 'idle', 'src', 'data', 'gen4', 'areas.ts')
EXTRA = ['doctor', 'cyclehero', 'cycleheroine']
FISHING = {'fish_hero': 'fishinghero', 'fish_heroine': 'fish_heroine'}
# Each facing's 4 frames in the model (up 0-3, down 4-7, left 8-11, right 12-15) in the strip's order (hgss_people.py's).
FISH_ORDER = [8, 9, 10, 11, 0, 1, 2, 3, 4, 5, 6, 7, 12, 13, 14, 15]

SURF_MOUNT = os.path.join('files', 'data', 'mmodel', 'fldeff', 'narc_0081.bin')
SURF_HEIGHT = 40  # (overworld.ts's TALL: the mount's bottom below the tile)
TILT = 0.6  # (the maps')
# A facing's turn of the mount (AnimRender's) and its frame in the rider's sheet (up, down, left, right).
FACINGS = {'down': (0, 1), 'up': (180, 0), 'left': (270, 2), 'right': (90, 3)}
# The strip's 12 frames by facing (WALK's order: each facing standing, then its steps).
STRIP = ['down', 'up', 'left', 'right', 'down', 'down', 'up', 'up', 'left', 'left', 'right', 'right']


def strip(frames, order, height=FRAME):
    out = Image.new('RGBA', (FRAME * len(order), height), (0, 0, 0, 0))
    for k, i in enumerate(order):
        out.paste(frames[i], (k * FRAME, 0), frames[i])
    return out


def mounts(apicula, src):
    """The surf mount facing each way, 32x40 (its tile the 16x16 at 8, 16)."""
    work = tempfile.mkdtemp(prefix='dp_surf_')
    model = os.path.join(work, 'surf.nsbmd')
    open(model, 'wb').write(open(os.path.join(src, SURF_MOUNT), 'rb').read())
    glb = convert(apicula, [model], os.path.join(work, 'surf'))
    out = {}
    for face, (turn, _) in FACINGS.items():
        scene = Scene(FRAME, SURF_HEIGHT, tilt=TILT, px=16)
        scene.glb(glb, (16, 0, 24), turn=('y', turn))
        path = os.path.join(work, face + '.png')
        scene.render(path, transparent=True)
        out[face] = Image.open(path).convert('RGBA')
    return out


def main():
    args = sys.argv[1:]
    apicula = args[args.index('--apicula') + 1] if '--apicula' in args else 'apicula'
    src = os.path.abspath(args[0])
    tex = ds.textures(apicula, src, tempfile.mkdtemp(prefix='dp_people_'))
    used = set(re.findall(r"sprite: 'dp/(\w+)'", open(AREAS, encoding='utf8').read()))
    names = sorted(used - set(ds.SPRITES)) + EXTRA
    for name in names:
        if name.startswith('sppoke'):
            # (A legendary's story sprite: its first frame, a 64x64 one halved to the frame, as hgss_sprites.py's `big`.)
            f = tex[name][0].crop(tex[name][0].getbbox())
            if tex[name][0].width > FRAME:
                f = f.resize((max(1, f.width // 2), max(1, f.height // 2)), Image.NEAREST)
            cell = Image.new('RGBA', (FRAME, FRAME), (0, 0, 0, 0))
            cell.paste(f, ((FRAME - f.width) // 2, FRAME - f.height))
            strip([cell], [0] * 12).save(os.path.join(OUT, name + '.png'))
            continue
        strip(tex[name], WALK).save(os.path.join(OUT, name + '.png'))
    bag = tex['bag'][0].crop(tex['bag'][0].getbbox())
    cell = Image.new('RGBA', (FRAME, FRAME), (0, 0, 0, 0))
    cell.paste(bag, ((FRAME - bag.width) // 2, FRAME - bag.height))
    strip([cell], [0] * 12).save(os.path.join(OUT, 'bag.png'))
    for out, name in FISHING.items():
        strip(tex[name], FISH_ORDER).save(os.path.join(OUT, out + '.png'))
    mount = mounts(apicula, src)
    # The rider 7 units up (and the mount's lowest bob, 1 more) and 4 towards the camera, on the tilted picture.
    rise = round((7 + 1) * TILT - 4)
    for name in ('swimhero', 'swimheroine'):
        frames = {}
        for face, (_, i) in FACINGS.items():
            im = mount[face].copy()
            im.alpha_composite(tex[name][i].crop((0, rise, FRAME, FRAME)), (0, 0))
            frames[face] = im
        strip(frames, STRIP, SURF_HEIGHT).save(os.path.join(OUT, name + '.png'))
    print('wrote', len(names), 'people, the bag, the surfing and fishing players:', ' '.join(names))


if __name__ == '__main__':
    main()
