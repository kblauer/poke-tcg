"""Reading BCH model files (X and Y's: backward compatibility 7) for the Kalos route maps (issue #305): textures,
materials and the models' triangles, enough to draw a map from above. Written from Ohana3DS Rebirth's BCH importer
(gdkchan; its format notes, not its code) and the PICA200's registers as 3dbrew documents them. Needs numpy.

- Header: 'BCH\\0', backward and forward compatibility bytes, version; the offsets of the main header, string table,
  GPU commands, data and relocation table, then their lengths. Pointers in the file are relative to their section until
  the relocation table's words patch them (bits 0-24 the place, bits 25-31 the kind: 0 a main-header word pointing into
  the main header, 1 a string pointer (byte place), 2 a pointer into the GPU commands, 7 and 12 into the data; GPU
  command words 0x24 a texture address, 0x26 a vertex buffer, 0x27 a 16-bit and 0x28 an 8-bit index buffer).
- Main header: a pointer table, entry count and name tree for each kind (models, materials, shaders, textures, LUTs,
  lights, cameras, fogs, then the animations and scenes).
- GPU commands: (parameter, header) pairs, header bits 0-15 the register, 16-19 a byte mask, 20-30 extra parameters,
  31 consecutive registers; padded to 8 bytes. Vertex buffer 0: address 0x203, its attribute order 0x204 and the low half
  of 0x205 (stride bits 16-23, attribute count bits 28-31); formats 0x201/0x202 (2 bits a type: s8, u8, s16, f32; 2 bits
  the count less 1); semantics 0x2BB/0x2BC; the vertex shader's float uniforms (0x2C0 the register, 0x2C1 the words,
  w first): c6 the position offset, c7 the position, normal, tangent and colour scales, c8 the three texture coordinate
  scales and the bone weight scale. Index buffer 0x227 (bit 31: 16-bit) and count 0x228; textures 0x82 size, 0x85
  address, 0x8E format.
"""
import math, struct
import numpy as np

# PICA200 texture formats (register 0x8E).
FORMATS = ('rgba8', 'rgb8', 'rgba5551', 'rgb565', 'rgba4', 'la8', 'hilo8', 'l8', 'a8', 'la4', 'l4', 'a4', 'etc1', 'etc1a4')
BPP = {'rgba8': 32, 'rgb8': 24, 'rgba5551': 16, 'rgb565': 16, 'rgba4': 16, 'la8': 16, 'hilo8': 16, 'l8': 8, 'a8': 8,
       'la4': 8, 'l4': 4, 'a4': 4, 'etc1': 4, 'etc1a4': 8}
POSITION, NORMAL, TANGENT, COLOR, UV0, UV1, UV2, BONE_INDEX, BONE_WEIGHT = range(9)
SKINNED_WHOLE = [0]  # how many rigid faces were read (a check)
# Morton order of the texels in an 8x8 tile.
TILE = [0, 1, 8, 9, 2, 3, 10, 11, 16, 17, 24, 25, 18, 19, 26, 27, 4, 5, 12, 13, 6, 7, 14, 15, 20, 21, 28, 29, 22, 23, 30, 31,
        32, 33, 40, 41, 34, 35, 42, 43, 48, 49, 56, 57, 50, 51, 58, 59, 36, 37, 44, 45, 38, 39, 46, 47, 52, 53, 60, 61, 54, 55, 62, 63]
ETC1 = [(2, 8), (5, 17), (9, 29), (13, 42), (18, 60), (24, 80), (33, 106), (47, 183)]


class Commands:
    """A GPU command list read into its registers (the last value written to each), its float uniforms (c0-c95, each
    (x, y, z, w)) and the order registers were written."""

    def __init__(self, d, off, words):
        self.reg = {}
        self.uniforms = {}
        self.written = []
        u_index, u_words, i, end = 0, [], off, off + 4 * words
        while i < end:
            param, head = struct.unpack_from('<II', d, i)
            i += 8
            reg, mask, extra, consecutive = head & 0xFFFF, (head >> 16) & 0xF, (head >> 20) & 0x7FF, head >> 31
            values = [param] + list(struct.unpack_from(f'<{extra}I', d, i))
            i += 4 * extra
            for k, v in enumerate(values):
                r = reg + k if consecutive else reg
                bytemask = sum(0xFF << (8 * b) for b in range(4) if mask >> b & 1)
                self.reg[r] = (self.reg.get(r, 0) & ~bytemask) | (v & bytemask)
                self.written.append(r)
                if r == 0x2C0:
                    u_index, u_words = v & 0xFF, []
                elif 0x2C1 <= r <= 0x2C8:
                    u_words.append(struct.unpack('<f', struct.pack('<I', v))[0])
                    if len(u_words) == 4:
                        w, z, y, x = u_words
                        self.uniforms[u_index] = (x, y, z, w)
                        u_index, u_words = u_index + 1, []
            if reg == 0x23D:
                break
            if (i - off) % 8:
                i += 4

    def get(self, r, default=0):
        return self.reg.get(r, default)


class BCH:
    def __init__(self, data):
        d = bytearray(data)
        assert d[:4] == b'BCH\0', d[:4]
        self.compat = d[4]
        assert self.compat == 7, f'backward compatibility {self.compat}: only X and Y\'s (7) is read'
        (self.main, self.strings, self.gpu, self.data, reloc, _main_len, _str_len, _gpu_len, _data_len,
         reloc_len) = struct.unpack_from('<10I', d, 8)
        for o in range(reloc, reloc + reloc_len, 4):
            value = struct.unpack_from('<I', d, o)[0]
            place, kind = value & 0x1FFFFFF, value >> 25
            if kind == 0:
                self._add(d, self.main + place * 4, self.main)
            elif kind == 1:
                self._add(d, self.main + place, self.strings)
            elif kind == 2:
                self._add(d, self.main + place * 4, self.gpu)
            elif kind in (7, 12):
                self._add(d, self.main + place * 4, self.data)
            g = self.gpu + place * 4
            if kind in (0x24, 0x26):
                self._add(d, g, self.data)
            elif kind == 0x27:
                v = struct.unpack_from('<I', d, g)[0]
                struct.pack_into('<I', d, g, ((v + self.data) & 0x7FFFFFFF) | 0x80000000)
            elif kind == 0x28:
                v = struct.unpack_from('<I', d, g)[0]
                struct.pack_into('<I', d, g, (v + self.data) & 0x7FFFFFFF)
        self.d = bytes(d)
        head = struct.unpack_from('<45I', self.d, self.main)
        self.tables = {name: (head[3 * k], head[3 * k + 1]) for k, name in enumerate(
            ('models', 'materials', 'shaders', 'textures', 'luts', 'lights', 'cameras', 'fogs', 'skeletal', 'material_anims',
             'visibility', 'light_anims', 'camera_anims', 'fog_anims', 'scenes'))}

    @staticmethod
    def _add(d, at, base):
        struct.pack_into('<I', d, at, (struct.unpack_from('<I', d, at)[0] + base) & 0xFFFFFFFF)

    def u32(self, o):
        return struct.unpack_from('<I', self.d, o)[0]

    def string(self, o):
        """The string a pointer at `o` points at (None for 0)."""
        p = self.u32(o)
        if not p:
            return None
        return self.d[p:self.d.index(b'\0', p)].decode('ascii', 'replace')

    def entries(self, kind):
        off, n = self.tables[kind]
        return [self.u32(off + 4 * i) for i in range(n)]

    def textures(self):
        """Each texture by name: an RGBA float array (row 0 the texture's first row in memory) and its format."""
        out = {}
        for p in self.entries('textures'):
            c0, w0 = self.u32(p), self.u32(p + 4)
            name = self.string(p + 28)
            cmd = Commands(self.d, c0, w0)
            size = cmd.get(0x82)
            w, h = size >> 16, size & 0xFFFF
            fmt = FORMATS[cmd.get(0x8E)]
            addr = cmd.get(0x85)
            out[name] = {'image': decode_texture(self.d[addr:addr + w * h * BPP[fmt] // 8], w, h, fmt), 'format': fmt}
        return out

    def luts(self):
        """The fragment lighting's lookup tables by sampler name: 256 values (0 to 1) each, as the PICA indexes them (a
        signed input: 0-127 for 0 to 1, 128-255 for -1 to 0). A table set is (samplers, count, name), a sampler (flags,
        its GPU commands, their words, name), its values the low 12 bits of the words written to 0x1C8-0x1CF."""
        out = {}
        for p in self.entries('luts'):
            samplers, n = struct.unpack_from('<2I', self.d, p)
            for k in range(n):
                _flags, c, words = struct.unpack_from('<3I', self.d, samplers + 16 * k)
                values, i, end = [], c, c + 4 * words
                while i < end:
                    param, head = struct.unpack_from('<II', self.d, i)
                    i += 8
                    reg, extra = head & 0xFFFF, (head >> 20) & 0x7FF
                    vs = [param] + list(struct.unpack_from(f'<{extra}I', self.d, i))
                    i += 4 * extra
                    if (i - c) % 8:
                        i += 4
                    if 0x1C8 <= reg <= 0x1CF:
                        values += vs
                out[self.string(samplers + 16 * k + 12)] = np.array(values[:256], np.int64) & 0xFFF
        return {k: v / 4095 for k, v in out.items()}

    def models(self):
        return [self.model(p) for p in self.entries('models')]

    def model(self, p):
        """A model: its name, materials and meshes (each a material index and triangle arrays: positions, normals,
        colours, uv0, uv1, uv2, as many rows as corners)."""
        d = self.d
        world = np.array(struct.unpack_from('<12f', d, p + 4)).reshape(3, 4)
        mats_off, mats_n, _mats_names, verts_off, verts_n = struct.unpack_from('<5I', d, p + 0x34)
        q = p + 0x34 + 20 + 0x28
        skel_off, skel_n, _skel_names, vis_off, _node_count = struct.unpack_from('<5I', d, q)
        name = self.string(q + 20)
        materials = [self.material(mats_off + 0x58 * i) for i in range(mats_n)]
        bones = self.skeleton(skel_off, skel_n)
        visibility = self.u32(vis_off) if vis_off else 0xFFFFFFFF
        meshes = []
        for i in range(verts_n):
            o = verts_off + 0x38 * i
            mat, flags, node, priority, vcmd, vwords, faces_off, faces_n = struct.unpack_from('<4H4I', d, o)
            if flags & 1:  # a silhouette (outline) object
                continue
            mesh = self.mesh(Commands(d, vcmd, vwords), faces_off, faces_n, bones)
            if mesh is not None:
                mesh.update(material=mat, priority=priority, visible=bool(visibility >> node & 1), node=node)
                meshes.append(mesh)
        return {'name': name, 'world': world, 'materials': materials, 'meshes': meshes, 'bones': bones}

    def material(self, o):
        d = self.d
        params, _a, _b, _c, _tcmd, _twords = struct.unpack_from('<6I', d, o)
        mapper = o + 24
        names = [self.string(o + 24 + 0x30 + 4 * k) for k in range(4)]
        m = {'textures': names[:3], 'name': names[3], 'wrap': [], 'coords': [], 'alpha_test': None, 'blend': None}
        for k in range(3):
            wrap_mag, _lod = struct.unpack_from('<II', d, mapper + 16 * k)
            m['wrap'].append(((wrap_mag >> 8) & 0xFF, (wrap_mag >> 16) & 0xFF))
        if params:
            _hash, mflags, fflags = struct.unpack_from('<IHH', d, params)
            m['blend_mode'] = (fflags >> 10) & 3
            for k in range(3):
                pc, su, sv, rot, tu, tv = struct.unpack_from('<I5f', d, params + 12 + 24 * k)
                m['coords'].append({'projection': (pc >> 16) & 0xFF, 'scale': (su, sv), 'rotate': rot, 'translate': (tu, tv)})
            m['light_flags'] = mflags
            cols = struct.unpack_from('<48B', d, params + 12 + 72 + 4)
            m['colors'] = {k: tuple(v / 255 for v in cols[4 * i:4 * i + 4]) for i, k in enumerate(
                ('emission', 'ambient', 'diffuse', 'specular0', 'specular1', 'constant0', 'constant1', 'constant2', 'constant3',
                 'constant4', 'constant5', 'blend'))}
            q = params + 12 + 72 + 4 + 12 * 4 + 4 + 24  # light set and fog, 12 colours, colour scale, 6 words
            # Fragment data, then 3 lighting commands: the lookup tables' absolute-input flags (0x1D0), inputs (0x1D1: 3 bits a
            # table, the reflection tables RB, RG, RR at bits 16, 20, 24; 3 is L.N) and scales (0x1D2).
            light = Commands(d, q + 4, 6)
            m['lut_abs'], m['lut_input'], m['lut_scale'] = light.get(0x1D0), light.get(0x1D1), light.get(0x1D2)
            # The reflection tables' sampler names (red, green, blue), 0xF8 into the parameters: X's characters' red one is
            # their toon ramp on L.N (xy_chars.py), the fragment secondary colour's red their combiner's light/shadow mix.
            m['reflect'] = [self.string(params + 0xF8 + 4 * k) for k in range(3)]
            q += 4 + 24
            constant, _offset, fsh, fsh_words = struct.unpack_from('<I f 2I', d, q)
            # Which of the material's six constant colours each combiner stage uses.
            m['stage_constants'] = [(constant >> (4 * i)) & 0xF for i in range(6)]
            cmd = Commands(d, fsh, fsh_words)
            at = cmd.get(0x104)
            m['alpha_test'] = ((at >> 4) & 7, ((at >> 8) & 0xFF) / 255) if at & 1 else None
            m['blend'] = cmd.get(0x101)
            # The texture combiner: each stage's sources, operands, operators, constant colour and scales.
            m['tev'] = [(cmd.get(base), cmd.get(base + 1), cmd.get(base + 2), cmd.get(base + 3), cmd.get(base + 4))
                        for base in (0xC0, 0xC8, 0xD0, 0xD8, 0xF0, 0xF8)]
            m['tev_buffer'] = (cmd.get(0xE0), cmd.get(0xFD))
            m['depth'] = cmd.get(0x107)
            m['cull'] = cmd.get(0x40) & 3
        return m

    def skeleton(self, off, n):
        """Each bone's world matrix (4x4, column vectors), from its scale, rotation (X, then Y, then Z) and translation
        and its parent's. A bone is 0x64 bytes (xy_chars.py's reading: flags, parent, scale, rotation, translation, its
        inverse world matrix, name, a word; 0x5C was read before, wrong for every bone past the first)."""
        local, parents = [], []
        for i in range(n):
            o = off + 0x64 * i
            _flags, parent, _spacer = struct.unpack_from('<IhH', self.d, o)
            s = struct.unpack_from('<3f', self.d, o + 8)
            r = struct.unpack_from('<3f', self.d, o + 20)
            t = struct.unpack_from('<3f', self.d, o + 32)
            local.append(trs(s, r, t))
            parents.append(parent)
        world = []
        for i in range(n):
            m, p = local[i], parents[i]
            while 0 <= p < n and p != i:
                m = local[p] @ m
                p = parents[p]
            world.append(m)
        return world

    def mesh(self, cmd, faces_off, faces_n, bones):
        d = self.d
        stride_reg = cmd.get(0x205)
        stride, count = (stride_reg >> 16) & 0xFF, stride_reg >> 28
        order = cmd.get(0x204) | (stride_reg & 0xFFFF) << 32
        fmt = cmd.get(0x201) | cmd.get(0x202) << 32
        sem = cmd.get(0x2BB) | cmd.get(0x2BC) << 32
        base = cmd.get(0x203)
        u6 = cmd.uniforms.get(6, (0, 0, 0, 0))
        u7 = cmd.uniforms.get(7, (1, 1, 1, 1))
        u8 = cmd.uniforms.get(8, (1, 1, 1, 1))
        scales = {POSITION: u7[0], NORMAL: u7[1], TANGENT: u7[2], COLOR: u7[3], UV0: u8[0], UV1: u8[1], UV2: u8[2], BONE_WEIGHT: u8[3]}
        layout, at = [], 0
        for k in range(count):
            a = (order >> (4 * k)) & 0xF
            if a >= 12:  # padding in the buffer
                at += 4 * (a - 11)
                continue
            f = (fmt >> (4 * a)) & 0xF
            kind, n = f & 3, (f >> 2) + 1
            size = (1, 1, 2, 4)[kind]
            at = -(-at // size) * size
            layout.append(((sem >> (4 * a)) & 0xF, ('i1', 'u1', '<i2', '<f4')[kind], at, n))
            at += size * n
        out = {POSITION: [], NORMAL: [], COLOR: [], UV0: [], UV1: [], UV2: []}
        for f in range(faces_n):
            fo = faces_off + 0x34 * f
            skinning, nodes_n = struct.unpack_from('<HH', d, fo)
            nodes = struct.unpack_from(f'<{nodes_n}H', d, fo + 4)
            icmd_off, icmd_words = struct.unpack_from('<II', d, fo + 0x2C)
            icmd = Commands(d, icmd_off, icmd_words)
            ib, total = icmd.get(0x227), icmd.get(0x228)
            idx = np.frombuffer(d, '<u2' if ib >> 31 else 'u1', total, ib & 0x7FFFFFFF).astype(int)
            verts = {}
            nmax = int(idx.max()) + 1 if total else 0
            raw = np.frombuffer(d, np.uint8, nmax * stride, base) if nmax else np.zeros(0, np.uint8)
            for semantic, form, offset, n in layout:
                dt = np.dtype(form)
                comp = np.lib.stride_tricks.as_strided(raw[offset:].view(np.uint8), shape=(nmax, n * dt.itemsize), strides=(stride, 1))
                vals = np.ascontiguousarray(comp).view(dt).reshape(nmax, n).astype(float)
                verts[semantic] = vals * scales.get(semantic, 1)
            if POSITION not in verts:
                continue
            pos = verts[POSITION][:, :3] + np.array(u6[:3])
            # A face's skinning: 0 none, 1 smooth (its corners already in the model's space), 2 rigid (each corner about its
            # bone's origin: a door's panel about its hinge, the light in its doorway squashed flat until the door's
            # animation opens it, the Day Care's on Route 7; the characters' heads). Ohana3DS's and xy_chars.py's reading;
            # smooth and rigid were taken the other way round before.
            if skinning == 2 and nodes and bones:
                SKINNED_WHOLE[0] += 1
                bi = verts[BONE_INDEX][:, 0].astype(int) if BONE_INDEX in verts else np.zeros(nmax, int)
                mats = np.array([bones[nodes[min(b, len(nodes) - 1)]] for b in bi])
                pos = np.einsum('nij,nj->ni', mats[:, :3, :3], pos) + mats[:, :3, 3]
            out[POSITION].append(pos[idx])
            for s in (NORMAL, UV0, UV1, UV2):
                out[s].append(verts[s][idx, :(3 if s == NORMAL else 2)] if s in verts else np.zeros((total, 3 if s == NORMAL else 2)))
            out[COLOR].append(np.clip(verts[COLOR][idx, :4], 0, 1) if COLOR in verts else np.ones((total, 4)))
        if not out[POSITION]:
            return None
        return {'pos': np.concatenate(out[POSITION]), 'normal': np.concatenate(out[NORMAL]), 'color': np.concatenate(out[COLOR]),
                'uv': [np.concatenate(out[s]) for s in (UV0, UV1, UV2)], 'semantics': sorted(v[0] for v in layout)}


def trs(s, r, t):
    cx, sx, cy, sy, cz, sz = math.cos(r[0]), math.sin(r[0]), math.cos(r[1]), math.sin(r[1]), math.cos(r[2]), math.sin(r[2])
    rx = np.array([[1, 0, 0], [0, cx, -sx], [0, sx, cx]])
    ry = np.array([[cy, 0, sy], [0, 1, 0], [-sy, 0, cy]])
    rz = np.array([[cz, -sz, 0], [sz, cz, 0], [0, 0, 1]])
    m = np.eye(4)
    m[:3, :3] = rz @ ry @ rx @ np.diag(s)
    m[:3, 3] = t
    return m


def decode_texture(data, w, h, fmt):
    """A PICA200 texture as RGBA floats (h x w x 4), row 0 its first row in memory (the PICA's top row is v = 1)."""
    out = np.zeros((h, w, 4), np.uint8)
    if fmt in ('etc1', 'etc1a4'):
        alpha = fmt == 'etc1a4'
        bs = 16 if alpha else 8
        k = 0
        for ty in range(0, h, 8):
            for tx in range(0, w, 8):
                for by, bx in ((0, 0), (0, 4), (4, 0), (4, 4)):
                    blk = data[k:k + bs]
                    k += bs
                    a = struct.unpack_from('<Q', blk, 0)[0] if alpha else None
                    c = struct.unpack_from('<Q', blk, 8 if alpha else 0)[0]
                    out[ty + by:ty + by + 4, tx + bx:tx + bx + 4] = etc1_block(c, a)
        return out.astype(float) / 255
    bpp = BPP[fmt]
    tiles = np.array(TILE)
    tx_in, ty_in = tiles % 8, tiles // 8
    n = w * h
    if bpp == 4:
        b = np.frombuffer(data, np.uint8, n // 2)
        vals = np.empty(n, np.uint8)
        vals[0::2], vals[1::2] = b & 0xF, b >> 4
    else:
        vals = np.frombuffer(data, np.uint8, n * bpp // 8).reshape(n, bpp // 8)
    px = np.zeros((n, 4), np.uint8)
    if fmt == 'rgba8':
        px[:] = vals[:, ::-1]
    elif fmt == 'rgb8':
        px[:, :3], px[:, 3] = vals[:, ::-1], 255
    elif fmt in ('rgba5551', 'rgb565', 'rgba4'):
        v = vals[:, 0].astype(np.uint32) | vals[:, 1].astype(np.uint32) << 8
        if fmt == 'rgba5551':
            px[:] = np.c_[(v >> 11 & 31) * 255 // 31, (v >> 6 & 31) * 255 // 31, (v >> 1 & 31) * 255 // 31, (v & 1) * 255]
        elif fmt == 'rgb565':
            px[:] = np.c_[(v >> 11 & 31) * 255 // 31, (v >> 5 & 63) * 255 // 63, (v & 31) * 255 // 31, np.full(n, 255)]
        else:
            px[:] = np.c_[v >> 12 & 15, v >> 8 & 15, v >> 4 & 15, v & 15] * 17
    elif fmt in ('la8', 'hilo8'):
        px[:] = np.c_[vals[:, 1], vals[:, 1], vals[:, 1], vals[:, 0]]
    elif fmt == 'l8':
        px[:] = np.c_[vals[:, 0], vals[:, 0], vals[:, 0], np.full(n, 255)]
    elif fmt == 'a8':
        px[:] = np.c_[np.full((n, 3), 255), vals[:, 0]]
    elif fmt == 'la4':
        px[:] = np.c_[(vals[:, 0] >> 4) * 17, (vals[:, 0] >> 4) * 17, (vals[:, 0] >> 4) * 17, (vals[:, 0] & 15) * 17]
    elif fmt == 'l4':
        px[:] = np.c_[vals * 17, vals * 17, vals * 17, np.full(n, 255)]
    elif fmt == 'a4':
        px[:] = np.c_[np.full((n, 3), 255), vals * 17]
    i = np.arange(n)
    tile, within = i // 64, i % 64
    x = (tile % (w // 8)) * 8 + tx_in[within]
    y = (tile // (w // 8)) * 8 + ty_in[within]
    out[y, x] = px
    return out.astype(float) / 255


def etc1_block(c, a=None):
    """One 4x4 ETC1 block (64 bits, the high word the colours and flags), and its 4-bit alphas (column by column)."""
    hi, lo = c >> 32, c & 0xFFFFFFFF
    flip, diff = hi & 1, hi >> 1 & 1
    if diff:
        r1, g1, b1 = hi >> 27 & 31, hi >> 19 & 31, hi >> 11 & 31
        dr, dg, db = (hi >> 24 & 7), (hi >> 16 & 7), (hi >> 8 & 7)
        dr, dg, db = (x - 8 if x >= 4 else x for x in (dr, dg, db))
        r2, g2, b2 = r1 + dr, g1 + dg, b1 + db
        base = [tuple((v << 3 | v >> 2) for v in (r1, g1, b1)), tuple(((v & 31) << 3 | (v & 31) >> 2) for v in (r2, g2, b2))]
    else:
        base = [tuple((v << 4 | v) for v in (hi >> 28 & 15, hi >> 20 & 15, hi >> 12 & 15)),
                tuple((v << 4 | v) for v in (hi >> 24 & 15, hi >> 16 & 15, hi >> 8 & 15))]
    tables = (hi >> 5 & 7, hi >> 2 & 7)
    block = np.zeros((4, 4, 4), np.uint8)
    for x in range(4):
        for y in range(4):
            i = x * 4 + y
            sub = (y >= 2) if flip else (x >= 2)
            msb, lsb = lo >> (16 + i) & 1, lo >> i & 1
            small, big = ETC1[tables[sub]]
            delta = (small, big, -small, -big)[msb << 1 | lsb]
            r, g, b = (max(0, min(255, v + delta)) for v in base[sub])
            al = 255 if a is None else (a >> (4 * i) & 15) * 17
            block[y, x] = (r, g, b, al)
    return block
