"""Exports X's own 3D characters for the Kalos runs' live 3D maps (issue #305: the user's, 2026-12-14, X's models in the
scene in place of Black's billboard sprites) and writes apps/web/src/utils/kalosCharModels.ts:

- each model of MODELS (a member of a/0/2/1, xy_chars.py's reading) in apps/web/public/routes/xy/chars/<member>/:
  chars.json, chars.bin and tex/*.png, as xy_chars.write lays them out (each material's toon ramp `toon`, a name in
  `luts`, and its outline `edge`) but smaller: only the standing pose and the walking
  loop (motions 0 and 2: `MOTIONS`), only the bones a corner is weighted to (`bones`, the skin matrices' order: the shader's
  uniforms), a texture coordinate list written once when a mesh's units share it, and the head (`head`: the rest pose's
  loc_head bone, model units above the feet) for what's laid over the character;
- kalosCharModels.ts: the player's (boy and girl), each Kalos boss's, each run trainer class's (a man's and a woman's) and
  each non-battle encounter's NPC's model, read by utils/kalosChars.ts.

Which model a class is: X's trainers' own, by the classes of the trainers that stand in X's zones (a person whose script is
3000 more than a trainer id: the trainer's class, a/0/3/8's byte 1, names in text 20; `python kalos_chars.py classes`
lists every class's models). The run's classes X hasn't got (its trainer lists are FireRed's) are the nearest X has
(CLASSES' comments); the non-battle encounters' people are the Pokémon Centers' staff (the nurse 59, the Poké Mart clerk
60) and X's trainers who look the part. The player is put together from clothing parts at run time in X (a/0/8/8–9, not
read): the boy is Calem in his hat (member 2), the girl hatless Serena (148; no hatted Serena model was found). All mine,
to check with the user.

Usage: python kalos_chars.py [--public DIR] [--out FILE] [--members N,N…]   (defaults: the repo's, every model of MODELS)
       python kalos_chars.py classes                                          X's trainer classes and the models they use

Everything written is read from the user's own game: it's in the repo's public folder as the maps' scenes are."""
import collections, json, os, shutil, sys
import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import xy_chars, xy_data  # noqa: E402

REPO = os.path.abspath(os.path.join(HERE, '..', '..', '..'))
PUBLIC = os.path.join(REPO, 'apps', 'web', 'public', 'routes', 'xy', 'chars')
OUT = os.path.join(REPO, 'apps', 'web', 'src', 'utils', 'kalosCharModels.ts')
MOTIONS = {'stand': 0, 'walk': 2}
TRAINER_SCRIPT = 3000

PLAYER = {'male': 2, 'female': 148}
BOSSES = {
    'viola': 15, 'grant': 16, 'korrina': 17, 'ramos': 18, 'clemont': 19, 'valerie': 20, 'olympia': 21, 'wulfric': 22,
    'malva': 12, 'siebold': 14, 'wikstrom': 11, 'drasna': 13, 'diantha': 10,
}
# The run's trainer classes (run.ts' TRAINERS and GYM_TRAINERS): a man's (m) and a woman's (f) model where X has both.
CLASSES = {
    'Youngster': {'m': 67},
    'Lass': {'f': 71},
    'Bug Catcher': {'m': 42},           # no Bug Catcher in X: the Preschooler boy
    'Hiker': {'m': 112},
    'Picnicker': {'f': 93},             # no Picnicker: the Pokémon Ranger woman
    'Camper': {'m': 53},                # the Backpacker
    'Super Nerd': {'m': 95},            # the Scientist man
    'Swimmer': {'m': 81, 'f': 82},      # their walking models (163 and 164 only swim)
    'Fisherman': {'m': 77},
    'Beauty': {'f': 56},
    'Gentleman': {'m': 72},             # the old gentleman in Lumiose's cafés
    'Biker': {'m': 57},                 # the Punk Guy
    'Juggler': {'m': 89},               # the Rising Star man
    'Cooltrainer': {'m': 90, 'f': 79},  # the Ace Trainers
    'Rocker': {'m': 57, 'f': 58},       # the Punk Guy and Girl
    'Gambler': {'m': 119},              # the man in the pink suit
    'Sailor': {'m': 77},                # the Fisherman
    'Psychic': {'m': 88},
    'Black Belt': {'m': 113},
    'Bird Keeper': {'m': 92, 'f': 93},  # the Pokémon Rangers
    'Jr. Trainer': {'m': 48, 'f': 44},  # the Schoolboy and Schoolgirl
    'Gym Guide': {'m': 61},
    'Burglar': {'m': 26, 'f': 27},      # Team Flare's grunts
    'Scientist': {'m': 95, 'f': 96},
    'Battle Girl': {'f': 74},
}
# Any other class: the Ace Trainers.
FALLBACK = {'m': 90, 'f': 79}
# The non-battle encounters' people, by their Black sprites' names (overworld.ts' BW_ENCOUNTERS, the Kalos maps' sprite set):
# the shop's clerk (the Poké Mart's), Nurse Joy, the collector giving a card (the Rich Boy), the trader, and the Mysteries'
# festival-goer (a Furisode Girl), gambler (an old man), dealer (a Team Flare grunt) and donation's fan (the Poké Fan man).
# The item ball keeps its sprite.
ENCOUNTERS = {
    'clerk': 60, 'nurse': 59, 'rich_boy': 139, 'lady': 47, 'parasol_lady': 104, 'veteran': 55, 'team_plasma': 26, 'backpacker': 68,
}


def members():
    out = set(PLAYER.values()) | set(BOSSES.values()) | set(ENCOUNTERS.values()) | set(FALLBACK.values())
    for c in CLASSES.values():
        out |= set(c.values())
    return sorted(out)


def export(ch, outdir):
    """One character, as xy_chars.write but only its stand and walk, its weighted bones and shared texture coordinates."""
    if os.path.isdir(outdir):
        shutil.rmtree(outdir)
    os.makedirs(os.path.join(outdir, 'tex'))
    chunks, size, seen = [], 0, {}

    def put(arr):
        nonlocal size
        b = arr.tobytes()
        if b in seen:
            return seen[b]
        at = size
        seen[b] = at
        chunks.append(b + bytes(-len(b) % 4))
        size += len(chunks[-1])
        return at

    bones = ch['bones']
    rest = xy_chars.world(bones, [xy_chars.rest_local(x) for x in bones])
    inverse = [np.linalg.inv(m) for m in rest]
    used = sorted({int(b) for m in ch['meshes'] for b, w in zip(m['bone'].ravel(), m['weight'].ravel()) if w > 0})
    index = {b: k for k, b in enumerate(used)}
    materials, meshes, textures = [], [], set()
    for mesh in ch['meshes']:
        m = ch['materials'][mesh['material']]
        materials.append({k: m.get(k) for k in xy_chars.MATERIAL_KEYS} | {'priority': mesh['priority'], 'toon': xy_chars.toon(m, ch['luts']),
                                                                       'edge': ch['edges'][mesh['material']]})
        names = [t if t and t in ch['textures'] else None for t in (m['textures'] + [None] * 3)[:3]]
        for t in names:
            if t and t not in textures:
                img = (np.clip(ch['textures'][t], 0, 1) * 255).astype(np.uint8)
                Image.fromarray(img).save(os.path.join(outdir, 'tex', t + '.png'), optimize=True)
                textures.add(t)
        uvs = []
        for k in range(3):
            uv = mesh[f'uv{k}'] if mesh[f'uv{k}'].any() else mesh['uv0']
            c = m['coords'][k] if k < len(m.get('coords', [])) else None
            if c and c['projection'] == 0:
                uv = uv * np.array(c['scale']) + np.array(c['translate'])
            uvs.append(uv.astype('<f4'))
        weight = np.round(mesh['weight'] * 255).astype(np.uint8)
        bone = np.vectorize(lambda b: index.get(int(b), 0))(mesh['bone']).astype(np.uint8) * (weight > 0)
        cols = [mesh['pos'].astype('<f4'), mesh['normal'].astype('<f4'), np.round(mesh['color'] * 255).astype(np.uint8), bone, weight, *uvs]
        rows = np.ascontiguousarray(np.concatenate([c.view(np.uint8).reshape(len(c), -1) for c in cols], 1))
        _, first, inv = np.unique(rows.view(np.dtype((np.void, rows.shape[1]))).ravel(), return_index=True, return_inverse=True)
        meshes.append({'material': len(materials) - 1, 'textures': names, 'vertices': len(first), 'indices': len(mesh['pos']),
                       'pos': put(cols[0][first]), 'normal': put(cols[1][first]), 'col': put(cols[2][first]),
                       'bone': put(cols[3][first]), 'weight': put(cols[4][first]),
                       'uv': [put(u[first]) for u in uvs], 'idx': put(inv.ravel().astype('<u2'))})
    anims = {}
    for name, k in MOTIONS.items():
        mot = ch['motions'].get(k)
        frames = mot['frames'] if mot else 0
        mats = np.array([[s[:3, :].ravel() for i, s in enumerate(xy_chars.skin_matrices(bones, mot, t, inverse)) if i in index]
                         for t in range(frames + 1)], '<f4')
        anims[name] = {'frames': frames, 'fps': 30, 'at': put(mats)}
    names = [b['name'] for b in bones]
    head = rest[names.index('loc_head')][:3, 3].tolist() if 'loc_head' in names else None
    lo = np.min([m['pos'].min(0) for m in ch['meshes']], 0)
    hi = np.max([m['pos'].max(0) for m in ch['meshes']], 0)
    luts = {m['toon']: xy_chars.signed_lut(ch['luts'][m['toon']]) for m in materials if m['toon']}
    open(os.path.join(outdir, 'chars.bin'), 'wb').write(b''.join(chunks))
    json.dump({'name': ch['name'], 'member': ch['member'], 'bones': len(used), 'materials': materials, 'meshes': meshes,
               'animations': anims, 'head': head, 'bounds': [lo.tolist(), hi.tolist()], 'luts': luts},
              open(os.path.join(outdir, 'chars.json'), 'w'), separators=(',', ':'))
    total = sum(os.path.getsize(os.path.join(r, f)) for r, _, fs in os.walk(outdir) for f in fs)
    print(f"{ch['name']} (member {ch['member']}): {len(used)} of {len(bones)} bones, {sum(m['indices'] for m in meshes) // 3} triangles, "
          f"motions {sorted(k for k in MOTIONS.values() if k in ch['motions'])}, {total // 1024} KB")
    return total


def write_ts(out):
    def obj(d):
        return '{ ' + ', '.join(f"{k if k.isidentifier() else repr(k)}: {v}" for k, v in d.items()) + ' }'
    classes = '\n'.join(f"  {k if k.isidentifier() else repr(k)}: {obj(v)}," for k, v in CLASSES.items())
    ts = f"""// X's 3D characters for the Kalos runs' live 3D maps (apps/web/public/routes/xy/chars/<member>/, a member of X's field
// characters' archive): the player's, each Kalos boss's, each run trainer class's (a man's `m` and a woman's `f`) and each
// non-battle encounter's NPC's (by its Black sprite's name). Written by tools/routes/xy/kalos_chars.py: do not edit by hand.

export const KALOS_PLAYER_MODELS = {obj(PLAYER)};

export const KALOS_BOSS_MODELS: Record<string, number> = {obj(BOSSES)};

export const KALOS_CLASS_MODELS: Record<string, {{ m?: number; f?: number }}> = {{
{classes}
}};

/** Any class not above. */
export const KALOS_FALLBACK_MODELS = {obj(FALLBACK)};

export const KALOS_ENCOUNTER_MODELS: Record<string, number> = {obj(ENCOUNTERS)};
"""
    open(out, 'w', encoding='utf-8', newline='\n').write(ts)


def classes(g):
    """Each of X's trainer classes and the models its trainers in X's zones stand as."""
    names = xy_data.decode_text(g.garc('text').file(20))
    trdata = xy_data.Garc(g.rom, 'a/0/3/8')
    seen = collections.defaultdict(collections.Counter)
    for z in range(len(g.garc('zones'))):
        try:
            people = g.zone(z)['entities']['people']
        except Exception:
            continue
        for p in people:
            t = p['script'] - TRAINER_SCRIPT
            if 0 < t < len(trdata) and len(d := trdata.file(t)) > 2:
                seen[d[1]][p['model']] += 1
    sys.stdout.reconfigure(encoding='utf-8', errors='replace')
    for c in sorted(seen):
        print(c, names[c], seen[c].most_common())


def main():
    args = sys.argv[1:]
    g = xy_data.Game()
    if args and args[0] == 'classes':
        return classes(g)
    public = args[args.index('--public') + 1] if '--public' in args else PUBLIC
    out = args[args.index('--out') + 1] if '--out' in args else OUT
    which = [int(x) for x in args[args.index('--members') + 1].split(',')] if '--members' in args else members()
    total = sum(export(xy_chars.character(n, g), os.path.join(public, str(n))) for n in which)
    print(f'{len(which)} characters, {total // 1024} KB')
    if '--members' not in args:
        write_ts(out)


if __name__ == '__main__':
    main()
