"""X's overworld characters for the Kalos runs (issue #305's step 3): a field character's model with its skeleton and
skin weights, and its skeletal animations (walking, standing), written for live/chars.html to draw with three.js.

    python xy_chars.py list                       every member of the field characters' archive and its model's name
    python xy_chars.py MEMBER OUTDIR [--zone N]   one character (a member of a/0/2/1, or `--zone N` to list the
                                                  zone's people's model ids) written to OUTDIR with the viewer

Where they are: a/0/2/1, one member a model ('MM': GFL's package of a BCH model (tr0003_00_fi…; its textures inside),
a motion pack, and a BCH of material animations (blinking)), 286 members: trainers and people tr####_00_fi, Poké Balls,
items it####_00, Pokémon walking beside people pm####_00_fi, objects ob####_00_fi, and `dummy` placeholders. A zone's
person's `model` (xy_data.entities) below 0x1000 is a member's index here, 0x1000 + k a Pokémon's, member 242 + k
(`member`; checked: see `check`); 0x2000 + k are item balls and rocks (unmapped yet). Member 1 (tr0001) is an empty cube
with every motion: the player is put together at run time from parts (a/0/8/8 the girl's, a/0/8/9 the boy's: base,
hair, tops, bottoms… BCH files, f2_/b2_ the field ones; not read yet). Calem with his hat is member 2 (tr0002, the rival's
default look), Calem and Serena without hats 147 and 148 (tr0161, tr0162); the gym leaders Viola 15, Grant 16, Korrina
17, Ramos 18, Clemont 19, Valerie 20, Olympia 21, Wulfric 22 (by the zones they stand in), the Elite Four Wikstrom 11,
Malva 12, Drasna 13, Siebold 14, Diantha 10; Shauna 3, Tierno 4, Trevor 5, Sycamore 6, the player's mother 7.

The motion pack (SPICA's GF1MotionPack, gdkchan: its reading of the format, ported): u32 a count (173), then count + 1
offsets from the pack's start (0 for a motion the character hasn't got); entry 0 is the motion skeleton (u8 bone count
with an "Origin" bone first, u8 the model skeleton's index of its first bone, then (parent, flags, subtree size) a bone,
the names, aligned to 4, then each bone's translation (3 floats) and rotation (a quaternion)), each other entry a
motion (`motion`): u16 the count of 3-bit codes, u16 the frame count, the codes packed 8 to 24 bits, then the key
frame lists (a u8 count, or u16 past 255 frames, then the frames), aligned to 4, then the values. The codes go 9 to a
bone (translation x, y, z, rotation x, y, z as Euler angles in radians, scale x, y, z), from code 2 on: 0 a constant 0,
1 none of the vector (3 elements skipped: the bone's own rest value), 2/3/4 a constant pi/2, pi, -pi/2, 5 a constant
float, 6 a linear key frame list, 7 Hermite (value and slope; slopes per 1/30 frame, SPICA's finding). Motion k is pack
entry k + 1. The walking motions: see `MOTIONS`.

The model is an ordinary BCH (bch.py), but its skeleton is read here: a bone is 0x64 bytes (flags, parent, scale,
Euler rotation, translation, its inverse world matrix (3x4), name, a word), and a face's skinning 1 is smooth (vertices
in the model's space, up to 4 bone indices into the face's bone list and weights), 2 rigid (vertices about one bone).
The output's skin matrices are the animated world matrix times the inverse rest one, baked a frame.

How they're drawn (the user's screenshot against the game): no character has outline meshes (a mesh's flag 1); X outlines
them in an edge pass of its own, by each material's GF metadata (`user_data`: $EdgeType, $EdgeID), so chars.json gives
each material its `edge` for the viewers' inverted hull. Every material's combiner mixes the texture and the texture times
a shadow colour by the fragment secondary colour's red, its toon ramp (`toon`: the red reflection lookup table, read at
L.N), written in chars.json's `luts`. An accessory's bone the game hangs on a locator is posed with it (`followers`), and
a texture X colours at run time is given its colour here (`TEMPLATES`).

Everything written is from the user's own game: OUTDIR must stay outside the repo, never committed or published."""
import json, math, os, shutil, struct, sys
import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import bch, xy_data  # noqa: E402

ARCHIVE = 'a/0/2/1'
BONE_SIZE = 0x64
# Motion indices (pack entry less 1) of a person's standing pose and walking and running loops (14 and 16 frames at 30 a
# second), found by eye in live/chars.html (?anim=m79 shows any other). The gym leaders have only 0, 2 and 79.
MOTIONS = {'stand': 0, 'walk': 2, 'run': 3}
POKEMON_MODELS = 242  # the member of a zone's model 0x1000
MATERIAL_KEYS = ('textures', 'wrap', 'alpha_test', 'blend', 'tev', 'tev_buffer', 'depth', 'cull', 'light_flags', 'colors')
# The lighting tables' input L.N (0x1D1's 3), for the red reflection table (bits 24-26).
LUT_LN = 3
# Textures X colours at run time, by their names, and the colour each is given here. The player's hair is a pale template
# the game tints by the player's choice (a/0/8/8-9's parts; how isn't read): Calem's own hair from his hatless model's
# (member 147, tr0161_head, every texel grey, 71 on average), so the boy's hair has its mean made that.
TEMPLATES = {'f2_hair01_on': (71, 71, 71)}


def member(model):
    """The archive member of a zone person's model id (None for the item balls' and rocks' 0x2000 + k)."""
    if model < 0x1000:
        return model
    if model < 0x2000:
        return POKEMON_MODELS + model - 0x1000
    return None


# ---- The model: skeleton, meshes with skin weights ----

def skeleton(b, model):
    """The model's bones: name, parent, scale, Euler rotation, translation, and the stored inverse rest matrix (4x4)."""
    q = model + 0x34 + 20 + 0x28
    off, n = struct.unpack_from('<2I', b.d, q)
    bones = []
    for i in range(n):
        o = off + BONE_SIZE * i
        _flags, parent = struct.unpack_from('<Ih', b.d, o)
        v = struct.unpack_from('<9f12f', b.d, o + 8)
        inv = np.eye(4)
        inv[:3, :] = np.array(v[9:21]).reshape(3, 4)
        bones.append({'name': b.string(o + 0x5C), 'parent': parent, 'scale': v[0:3], 'rotate': v[3:6], 'translate': v[6:9], 'inverse': inv})
    return bones


def followers(bones, moved):
    """Bones no motion moves, with no children, standing where a bone the motions do move stands in the rest pose (the
    same matrix): the game hangs an accessory's own bone on that one at run time (Calem's sunglasses' `glass`, a root bone
    at the hat's locator loc_acchat; drawn where the rest pose left it, his hat turned away under them as he walked). Each
    such bone's index: the index of the bone it follows (prefering a locator, loc_*)."""
    rest = world(bones, [rest_local(x) for x in bones])
    parents = {b['parent'] for b in bones}
    out = {}
    for i, b in enumerate(bones):
        if b['name'] in moved or i in parents:
            continue
        same = [j for j, c in enumerate(bones) if c['name'] in moved and np.abs(rest[j] - rest[i]).max() < 1e-3]
        if same:
            out[i] = sorted(same, key=lambda j: not bones[j]['name'].startswith('loc_'))[0]
    return out


def world(bones, local):
    """Each bone's world matrix from its local ones (parents come before their children)."""
    out = []
    for i, bone in enumerate(bones):
        p = bone['parent']
        out.append(out[p] @ local[i] if 0 <= p < i else local[i])
    return out


def rest_local(bone):
    return bch.trs(bone['scale'], bone['rotate'], bone['translate'])


def meshes(b, model, bones):
    """The model's meshes, each with its corners' positions, normals, colours, uvs, 4 bone indices (the skeleton's) and
    4 weights (summing to 1), with rigid faces' corners moved into the model's space."""
    d = b.d
    mats_off, mats_n, _names, verts_off, verts_n = struct.unpack_from('<5I', d, model + 0x34)
    rest = world(bones, [rest_local(x) for x in bones])
    out = []
    for i in range(verts_n):
        o = verts_off + 0x38 * i
        mat, flags, node, priority, vcmd, vwords, faces_off, faces_n = struct.unpack_from('<4H4I', d, o)
        if flags & 1:  # an outline
            continue
        cmd = bch.Commands(d, vcmd, vwords)
        layout, stride, base, scales, offset = vertex_layout(cmd)
        rows = {k: [] for k in ('pos', 'normal', 'color', 'uv0', 'uv1', 'uv2', 'bone', 'weight')}
        for f in range(faces_n):
            fo = faces_off + 0x34 * f
            skinning, nodes_n = struct.unpack_from('<HH', d, fo)
            nodes = struct.unpack_from(f'<{nodes_n}H', d, fo + 4)
            icmd = bch.Commands(d, *struct.unpack_from('<II', d, fo + 0x2C))
            ib, total = icmd.get(0x227), icmd.get(0x228)
            idx = np.frombuffer(d, '<u2' if ib >> 31 else 'u1', total, ib & 0x7FFFFFFF).astype(int)
            nmax = int(idx.max()) + 1
            raw = np.frombuffer(d, np.uint8, nmax * stride, base)
            v = {}
            for semantic, form, at, n in layout:
                dt = np.dtype(form)
                comp = np.lib.stride_tricks.as_strided(raw[at:], shape=(nmax, n * dt.itemsize), strides=(stride, 1))
                v[semantic] = np.ascontiguousarray(comp).view(dt).reshape(nmax, n).astype(float) * scales.get(semantic, 1)
            pos = v[bch.POSITION][:, :3] + offset
            normal = v[bch.NORMAL][:, :3] if bch.NORMAL in v else np.zeros((nmax, 3))
            bi = np.zeros((nmax, 4), int)
            w = np.zeros((nmax, 4))
            if bch.BONE_INDEX in v:
                k = v[bch.BONE_INDEX].shape[1]
                bi[:, :k] = v[bch.BONE_INDEX].astype(int)
            if bch.BONE_WEIGHT in v:
                k = v[bch.BONE_WEIGHT].shape[1]
                w[:, :k] = v[bch.BONE_WEIGHT]
            else:
                w[:, 0] = 1
            gi = np.array(nodes)[np.clip(bi, 0, len(nodes) - 1)] if nodes else np.zeros_like(bi)
            if skinning == 2:
                # Rigid: the corners stand about the bone, so they're put where the rest pose has them, weighted 1 to it.
                m = np.array([rest[g] for g in gi[:, 0]])
                pos = np.einsum('nij,nj->ni', m[:, :3, :3], pos) + m[:, :3, 3]
                normal = np.einsum('nij,nj->ni', m[:, :3, :3], normal)
            if skinning == 2 or bch.BONE_WEIGHT not in v:  # one bone (a face's plane on the head: in the model's space)
                w = np.c_[np.ones(nmax), np.zeros((nmax, 3))]
                gi[:, 1:] = 0
            w = w / np.maximum(w.sum(1, keepdims=True), 1e-6)
            rows['pos'].append(pos[idx])
            rows['normal'].append(normal[idx])
            rows['color'].append(np.clip(v[bch.COLOR][idx, :4], 0, 1) if bch.COLOR in v else np.ones((total, 4)))
            for k, s in enumerate((bch.UV0, bch.UV1, bch.UV2)):
                rows[f'uv{k}'].append(v[s][idx, :2] if s in v else np.zeros((total, 2)))
            rows['bone'].append(gi[idx])
            rows['weight'].append(w[idx])
        out.append({'material': mat, 'priority': priority, 'node': node, **{k: np.concatenate(x) for k, x in rows.items()}})
    return out


def vertex_layout(cmd):
    """A mesh's vertex buffer layout (as bch.BCH.mesh reads it): (semantic, dtype, offset, count) each, the stride,
    the buffer's address, the attributes' scales and the position offset."""
    stride_reg = cmd.get(0x205)
    stride, count = (stride_reg >> 16) & 0xFF, stride_reg >> 28
    order = cmd.get(0x204) | (stride_reg & 0xFFFF) << 32
    fmt = cmd.get(0x201) | cmd.get(0x202) << 32
    sem = cmd.get(0x2BB) | cmd.get(0x2BC) << 32
    u6, u7, u8 = (cmd.uniforms.get(k, d) for k, d in ((6, (0, 0, 0, 0)), (7, (1, 1, 1, 1)), (8, (1, 1, 1, 1))))
    scales = {bch.POSITION: u7[0], bch.NORMAL: u7[1], bch.TANGENT: u7[2], bch.COLOR: u7[3], bch.UV0: u8[0], bch.UV1: u8[1],
              bch.UV2: u8[2], bch.BONE_WEIGHT: u8[3]}
    layout, at = [], 0
    for k in range(count):
        a = (order >> (4 * k)) & 0xF
        if a >= 12:
            at += 4 * (a - 11)
            continue
        f = (fmt >> (4 * a)) & 0xF
        kind, n = f & 3, (f >> 2) + 1
        size = (1, 1, 2, 4)[kind]
        at = -(-at // size) * size
        layout.append(((sem >> (4 * a)) & 0xF, ('i1', 'u1', '<i2', '<f4')[kind], at, n))
        at += size * n
    return layout, stride, cmd.get(0x203), scales, np.array(u6[:3])


# ---- The motion pack (SPICA's GF1MotionPack and GF1Motion) ----

def motion_pack(d):
    """The pack's skeleton (its bones' names, parents and flags) and its motions by index (None where it has none)."""
    count = struct.unpack_from('<I', d, 0)[0]
    offs = struct.unpack_from(f'<{count + 1}I', d, 4)
    skel = motion_skeleton(d, offs[0])
    motions = {}
    for k in range(1, count):
        if offs[k]:
            motions[k - 1] = motion(d, offs[k], skel)
    return skel, motions


def motion_skeleton(d, o):
    n, _first = d[o], d[o + 1]
    o += 2
    bones = [{'name': 'Origin', 'parent': -1, 'flags': 0}]
    for _ in range(1, n):
        parent, flags, _size = d[o:o + 3]
        bones.append({'parent': parent, 'flags': flags})
        o += 3
    for k in range(1, n):
        end = d.index(b'\0', o)
        bones[k]['name'] = d[o:end].decode('ascii')
        o = end + 1
    o = -(-o // 4) * 4
    for k in range(n):
        v = struct.unpack_from('<7f', d, o)
        bones[k]['translate'], bones[k]['quat'] = v[:3], v[3:]
        o += 28
    return bones


CONST = {0: 0.0, 2: math.pi / 2, 3: math.pi, 4: -math.pi / 2}


def motion(d, o, skel):
    """One motion: its frame count and, for each bone it moves, 9 curves (translation, rotation, scale; None for a
    value it leaves at rest), each a list of (frame, value, slope) key frames (one for a constant)."""
    n_codes, frames = struct.unpack_from('<HH', d, o)
    o += 4
    codes, lists = [], 0
    for i in range(n_codes):
        if i % 8 == 0:
            word = d[o] | d[o + 1] << 8 | d[o + 2] << 16
            o += 3
        codes.append(word & 7)
        word >>= 3
        lists += codes[-1] > 5
    wide = frames > 0xFF
    if wide and o & 1:
        o += 1
    keys = []
    for _ in range(lists):
        if wide:
            c = struct.unpack_from('<H', d, o)[0]
            ks = list(struct.unpack_from(f'<{c}H', d, o + 2))
            o += 2 + 2 * c
        else:
            c = d[o]
            ks = list(d[o + 1:o + 1 + c])
            o += 1 + c
        keys.append([0] + ks + [frames])
    o = -(-o // 4) * 4
    curves, elem, kl = {}, 0, 0
    for code in codes[2:]:
        if code == 1:
            elem += 3
            continue
        bone = skel[elem // 9]['name']
        if code == 5:
            curve = [(0, struct.unpack_from('<f', d, o)[0], 0.0)]
            o += 4
        elif code in (6, 7):
            curve = []
            for f in keys[kl]:
                if code == 6:
                    curve.append((f, struct.unpack_from('<f', d, o)[0], None))
                    o += 4
                else:
                    value, slope = struct.unpack_from('<2f', d, o)
                    curve.append((f, value, slope / 30))
                    o += 8
            kl += 1
        else:
            curve = [(0, CONST[code], 0.0)]
        curves.setdefault(bone, [None] * 9)[elem % 9] = curve
        elem += 1
    return {'frames': frames, 'curves': curves, 'world_space': [b['name'] for b in skel if b['flags'] & 8]}


def sample(curve, t):
    """A curve's value at frame t: linear between linear keys, Hermite between Hermite ones."""
    if len(curve) == 1 or t <= curve[0][0]:
        return curve[0][1]
    for (f0, v0, s0), (f1, v1, s1) in zip(curve, curve[1:]):
        if f0 <= t <= f1:
            if f1 == f0:
                return v1
            u = (t - f0) / (f1 - f0)
            if s0 is None:
                return v0 + (v1 - v0) * u
            span = f1 - f0
            return ((2 * u ** 3 - 3 * u ** 2 + 1) * v0 + (u ** 3 - 2 * u ** 2 + u) * span * s0 +
                    (-2 * u ** 3 + 3 * u ** 2) * v1 + (u ** 3 - u ** 2) * span * s1)
    return curve[-1][1]


def pose(bones, mot, t):
    """Each model bone's local matrix at frame t of a motion (its rest values where the motion leaves them)."""
    local = []
    for bone in bones:
        c = mot['curves'].get(bone['name']) if mot else None
        if not c:
            local.append(rest_local(bone))
            continue
        rest = list(bone['translate']) + list(bone['rotate']) + list(bone['scale'])
        v = [sample(c[k], t) if c[k] else rest[k] for k in range(9)]
        local.append(bch.trs(v[6:9], v[3:6], v[0:3]))
    return local


def animated_world(bones, mot, t):
    """Each model bone's world matrix at frame t. A motion's world-space bones (flag 8: the feet) are placed where the
    motion says in the model's space (their rotation relative to the shin, as any bone's), and their parents (the shins)
    turned about the knee to point at them: the thighs are animated so a shin's length reaches the foot (within a few percent)."""
    local = pose(bones, mot, t)
    out = []
    for i, bone in enumerate(bones):
        p = bone['parent']
        c = mot['curves'].get(bone['name']) if mot else None
        if c and bone['name'] in mot['world_space'] and 0 <= p < i:
            rest = list(bone['translate']) + list(bone['rotate'])
            v = [sample(c[k], t) if c[k] else rest[k] for k in range(6)]
            target = np.array(v[0:3])
            pw = out[p]
            want = np.linalg.inv(pw[:3, :3]) @ (target - pw[:3, 3])
            have = np.array(bone['translate'])
            out[p] = pw @ turn(have, want)
            # Its rotation is the shin's (turned) and its own, as any bone's: read in the model's space, the feet turned
            # sideways as they walked (the user's screenshot).
            m = out[p] @ bch.trs(bone['scale'], v[3:6], (0, 0, 0))
            m[:3, 3] = target
            out.append(m)
            continue
        out.append(out[p] @ local[i] if 0 <= p < i else local[i])
    # An accessory follows the bone it hangs on (`followers`: the same rest matrix, so the same matrix posed).
    for i, j in (mot or {}).get('follow', {}).items():
        out[i] = out[j]
    return out


def turn(a, b):
    """A 4x4 rotation turning direction a onto direction b."""
    a, b = a / np.linalg.norm(a), b / np.linalg.norm(b)
    v, c = np.cross(a, b), float(a @ b)
    m = np.eye(4)
    if np.linalg.norm(v) < 1e-9:
        return m
    k = np.array([[0, -v[2], v[1]], [v[2], 0, -v[0]], [-v[1], v[0], 0]])
    m[:3, :3] = np.eye(3) + k + k @ k / (1 + c)
    return m


def skin_matrices(bones, mot, t, inverse):
    w = animated_world(bones, mot, t)
    return [w[i] @ inverse[i] for i in range(len(bones))]


# ---- Writing a character ----

def character(n, game=None):
    """Member n of the archive: its model, textures and motions."""
    g = game or xy_data.Game()
    s = xy_data.sections(xy_data.Garc(g.rom, ARCHIVE).file(n))
    b = bch.BCH(s[0])
    model = b.entries('models')[0]
    bones = skeleton(b, model)
    out = {'member': n, 'name': b.string(model + 0x34 + 20 + 0x28 + 20), 'bones': bones,
           'materials': b.models()[0]['materials'], 'meshes': meshes(b, model, bones),
           'textures': {k: v['image'] for k, v in b.textures().items()} if b.tables['textures'][1] else {},
           'motions': motion_pack(s[1])[1] if len(s) > 1 and len(s[1]) > 8 else {}, 'size': sum(len(x) for x in s),
           'luts': b.luts() if b.tables['luts'][1] else {}, 'edges': [m.get('$EdgeType') for m in user_data(b, model)]}
    for name, target in TEMPLATES.items():
        if name in out['textures']:
            t = out['textures'][name].copy()
            t[..., :3] *= np.array(target) / 255 / t[..., :3].reshape(-1, 3).mean(0)
            out['textures'][name] = np.clip(t, 0, 1)
    if out['motions']:
        moved = {x['name'] for x in motion_pack(s[1])[0]}
        follow = followers(bones, moved)
        for mot in out['motions'].values():
            mot['follow'] = follow
    return out


def user_data(b, model):
    """Each material's metadata (GF's, name: value): $EdgeType (2 on every character: outlined by the game's edge pass),
    $EdgeID (a part's id: lines drawn where it changes), $RimPow… A list of (name, type | count << 16, value pointer),
    0x110 into the material's parameters (type 0 integers, 1 floats, 2 a string)."""
    mats_off, mats_n = struct.unpack_from('<2I', b.d, model + 0x34)
    out = []
    for i in range(mats_n):
        params = b.u32(mats_off + 0x58 * i)
        at, n = struct.unpack_from('<2I', b.d, params + 0x110) if params else (0, 0)
        ud = {}
        for k in range(n):
            name, tc, vp = struct.unpack_from('<3I', b.d, at + 12 * k)
            kind, count = tc & 0xFFFF, tc >> 16
            if kind in (0, 1):
                v = struct.unpack_from(f'<{count}{"if"[kind]}', b.d, vp)
                ud[b.d[name:b.d.index(b'\0', name)].decode()] = v[0] if count == 1 else list(v)
        out.append(ud)
    return out


def toon(material, luts):
    """The material's toon ramp: its red reflection table's sampler name when that's read at L.N (None otherwise)."""
    name = (material.get('reflect') or [None])[0]
    return name if name in luts and (material.get('lut_input', 0) >> 24) & 7 == LUT_LN else None


def signed_lut(values):
    """A table's 256 values (in 255ths) in the order of its input from -1 to 1 (the PICA's signed index: 128-255 are -1
    to 0), as chars.json's `luts` hold them."""
    return np.round(np.concatenate([values[128:], values[:128]]) * 255).astype(int).tolist()


def write(ch, outdir, motions=None, fps=30):
    """`outdir`: chars.json, chars.bin, tex/*.png (the layout of xy_live.scene's, a mesh's corners shared through an
    index list), and each motion's baked skin matrices (float32, frames + 1 of bones x 12, row-major 3x4)."""
    os.makedirs(os.path.join(outdir, 'tex'), exist_ok=True)
    chunks, size = [], 0

    def put(arr):
        nonlocal size
        at, b = size, arr.tobytes()
        b += bytes(-len(b) % 4)
        chunks.append(b)
        size += len(b)
        return at

    bones = ch['bones']
    rest = world(bones, [rest_local(x) for x in bones])
    inverse = [np.linalg.inv(m) for m in rest]
    stored = max(float(np.abs(inverse[i] - b['inverse']).max()) for i, b in enumerate(bones))
    materials, meshes_out, used = [], [], set()
    for mesh in ch['meshes']:
        m = ch['materials'][mesh['material']]
        materials.append({k: m.get(k) for k in MATERIAL_KEYS} | {'priority': mesh['priority'], 'toon': toon(m, ch['luts']),
                                                                   'edge': ch['edges'][mesh['material']]})
        names = [t if t and t in ch['textures'] else None for t in (m['textures'] + [None] * 3)[:3]]
        for t in names:
            if t and t not in used:
                img = (np.clip(ch['textures'][t], 0, 1) * 255).astype(np.uint8)
                Image.fromarray(img).save(os.path.join(outdir, 'tex', t + '.png'))
                used.add(t)
        uvs = []
        for k in range(3):
            uv = mesh[f'uv{k}'] if mesh[f'uv{k}'].any() else mesh['uv0']
            c = m['coords'][k] if k < len(m.get('coords', [])) else None
            if c and c['projection'] == 0:
                uv = uv * np.array(c['scale']) + np.array(c['translate'])
            uvs.append(uv.astype('<f4'))
        cols = [mesh['pos'].astype('<f4'), mesh['normal'].astype('<f4'), np.round(mesh['color'] * 255).astype(np.uint8),
                mesh['bone'].astype(np.uint8), np.round(mesh['weight'] * 255).astype(np.uint8), *uvs]
        rows = np.ascontiguousarray(np.concatenate([c.view(np.uint8).reshape(len(c), -1) for c in cols], 1))
        _, first, inverse_idx = np.unique(rows.view(np.dtype((np.void, rows.shape[1]))).ravel(), return_index=True, return_inverse=True)
        meshes_out.append({'material': len(materials) - 1, 'textures': names, 'vertices': len(first), 'indices': len(mesh['pos']),
                           'pos': put(cols[0][first]), 'normal': put(cols[1][first]), 'col': put(cols[2][first]),
                           'bone': put(cols[3][first]), 'weight': put(cols[4][first]),
                           'uv': [put(u[first]) for u in uvs], 'idx': put(inverse_idx.ravel().astype('<u2'))})
    anims = {}
    for name, k in (motions or {'rest': None}).items():
        mot = ch['motions'].get(k) if k is not None else None
        frames = mot['frames'] if mot else 0
        mats = np.array([[m[:3, :].ravel() for m in skin_matrices(bones, mot, t, inverse)] for t in range(frames + 1)], '<f4')
        anims[name] = {'motion': k, 'frames': frames, 'fps': fps, 'at': put(mats)}
    lo, hi = np.min([m['pos'].min(0) for m in ch['meshes']], 0), np.max([m['pos'].max(0) for m in ch['meshes']], 0)
    open(os.path.join(outdir, 'chars.bin'), 'wb').write(b''.join(chunks))
    luts = {m['toon']: signed_lut(ch['luts'][m['toon']]) for m in materials if m['toon']}
    json.dump({'name': ch['name'], 'member': ch['member'], 'bones': [b['name'] for b in bones], 'materials': materials,
               'meshes': meshes_out, 'animations': anims, 'bounds': [lo.tolist(), hi.tolist()], 'luts': luts},
              open(os.path.join(outdir, 'chars.json'), 'w'), separators=(',', ':'))
    shutil.copy(os.path.join(HERE, 'live', 'chars.html'), os.path.join(outdir, 'index.html'))
    print(f"{ch['name']} (member {ch['member']}, {ch['size']} bytes in the archive): {len(bones)} bones, {len(meshes_out)} meshes, "
          f"{sum(m['indices'] for m in meshes_out) // 3} triangles, motions {sorted(ch['motions'])}; inverse rest matrices "
          f"match the stored ones to {stored:.4f}; chars.bin {size} bytes")


def check(g):
    """What the reader was checked against."""
    ch = character(3, g)
    assert ch['name'] == 'tr0003_00_fi' and len(ch['bones']) == 39 and ch['bones'][2]['name'] == 'Waist', ch['name']
    assert [ch['motions'][k]['frames'] for k in (0, 2, 3)] == [1, 14, 16], {k: m['frames'] for k, m in ch['motions'].items()}
    assert ch['motions'][2]['world_space'] == ['LFoot', 'RFoot']
    # The inverse rest matrices the model stores are the skeleton's, read as here.
    rest = world(ch['bones'], [rest_local(x) for x in ch['bones']])
    assert max(float(np.abs(np.linalg.inv(m) - b['inverse']).max()) for m, b in zip(rest, ch['bones'])) < 1e-3
    # Calem (member 2): every material's toon ramp is its red reflection table read at L.N, dark below about 0.13 and lit from
    # about 0.38 (128-255 the negative side, dark); every material is outlined; his sunglasses' bone hangs on the hat's locator.
    cal = character(2, g)
    assert {toon(m, cal['luts']) for m in cal['materials']} == {'Toontable.tga'} and set(cal['edges']) == {2}
    ramp = cal['luts']['Toontable.tga']
    assert ramp[8] == 0 and ramp[48] == 1 and ramp[200] == 0, ramp[::16]
    names = [b['name'] for b in cal['bones']]
    assert {names[i]: names[j] for i, j in cal['motions'][0]['follow'].items()} == {'glass': 'loc_acchat'}
    # Model ids: Viola (tr0015) stands in Santalune City's zones, Route 7's Snorlax is a Pokémon model (pm0143).
    a = xy_data.Garc(g.rom, ARCHIVE)
    name = lambda n: (lambda b: b.string(b.entries('models')[0] + 0x34 + 20 + 0x28 + 20))(bch.BCH(xy_data.sections(a.file(n))[0]))
    people = lambda place: {p['model'] for z in g.find_zones(place) for p in g.zone(z)['entities']['people']}
    assert 15 in people('Santalune City') and name(member(15)) == 'tr0015_00_fi'
    assert 0x100C in people('Route 7') and name(member(0x100C)) == 'pm0143_00_fi'
    print('xy_chars: ok')


def main():
    args = sys.argv[1:]
    g = xy_data.Game()
    if not args or args[0] == 'check':
        return check(g)
    if args[0] == 'list':
        a = xy_data.Garc(g.rom, ARCHIVE)
        for n in range(len(a)):
            s = xy_data.sections(a.file(n))
            b = bch.BCH(s[0])
            p = b.entries('models')
            name = b.string(p[0] + 0x34 + 20 + 0x28 + 20) if p else '-'
            print(n, name, len(motion_pack(s[1])[1]) if len(s) > 1 and len(s[1]) > 8 and struct.unpack_from('<I', s[1])[0] == 173 else 0, 'motions')
        return
    if args[0] == '--zone':
        z = g.zone(int(args[1]))
        for p in z['entities']['people']:
            print(p)
        return
    ch = character(int(args[0]), g)
    motions = {'rest': None} | {name: k for name, k in MOTIONS.items() if k in ch['motions']}
    motions |= {f'm{k}': k for k in sorted(ch['motions']) if k not in MOTIONS.values()}
    write(ch, args[1], motions)


if __name__ == '__main__':
    main()
