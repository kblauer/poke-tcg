"""Reading Pokémon X's data for the Kalos route maps (issue #305), from the user's own decrypted cartridge image (NCSD;
read in place, never written; `--rom PATH` for another copy): step 2's prototype. Files can be copied out to a work
directory outside the repo (`extract`, by default <LOCALAPPDATA>/Temp/pokemon-x-romfs); never commit game data.

- NCSD: partition 0's offset and size at 0x120 (media units of 0x200 bytes); its NCCH's RomFS offset at 0x1B0 (media
  units, from the NCCH). The image must be decrypted (NCCH flags byte 7 has bit 2, NoCrypto).
- RomFS: an IVFC hash tree; level 3 (the file system) starts at align(0x60 + master hash size, level 3's block size),
  its header 10 words (header size, dir hash, dir meta, file hash, file meta: offset and size each, then file data).
  Directory entries: parent, sibling, first child dir, first file, hash next, name length, UTF-16 name; file entries:
  parent, sibling, data offset (u64), size (u64), hash next, name length, UTF-16 name. X's data is GARCs at a/x/y/z.
- GARC (version 4): see `Garc`. Members are often LZ11-packed (`unpack`).
- Two-letter containers ('ZO', 'MM', 'GR', 'AD', 'PC'…): magic, section count, count + 1 offsets (`sections`).
- Text (a/0/7/4, English): `decode_text`; file 72 the place names.
- Zones (a/0/1/2, 'ZO'): a 0x38-byte header (pk3DS's ZoneData: area 0x02, matrix 0x04, text file 0x06, four songs, the
  place name in 0x1C's low 10 bits), entities (`entities`), script, encounters.
- Matrices (a/0/4/2, 'MM'): u16 ?, ?, width, height, then a piece a cell (0xFFFF none), row by row; in the big outdoor
  matrices (2: Route 7's, 27x19) after them a grid of zone ids (0xFFFF none), 4 a cell each way (10x10 tiles a block),
  row by row across the whole matrix, then a word a cell (unread). Route 7 is cut out of matrix 2 by them. Section 1: camera areas (a direction and four floats, in units).
- Map pieces (a/0/4/1, 'GR', 6 sections): 0 the walk grid (u16 width, height: 40x40, then a u32 a tile, row by row,
  north first: 0x01000021 nothing (outside), low bit set blocked, 0x20 ground, 0x28 ground with a diagonal edge, bit 13
  (0x2000) tall grass: 0x20002004, 0x2000200C; but low byte 0x25 or 0x05, Route 17's deep snow (0x34007825, 0x34007805),
  is walked through on Mamoswine for all its low bit (the only way between the route's two gates); 0x00000004 fills a matrix's unused pieces: `walkable`);
  1 the piece's BCH model, standing about the piece's centre, 18 units a tile (x east, z south, y up; so a tile's centre is
  ((col + 0.5) * 18 - 360, (row + 0.5) * 18 - 360) from it); 2 the floor's collision mesh (`collision`); 3 the piece's props (`props`: buildings, fences, signs: a
  model id in a/0/2/4, scale, rotation, a position in world units from the matrix's top left corner); 5 the tall grass's BCH (materials blc30…, textures enhana/enhana_s) when it has any.
- Areas (a/0/1/3, 'AD'): BCH texture packs, section 11 the map pieces' textures (1 and 5 a few more).
- Buildings and props (a/0/2/4, 'BM'): a BCH model (com_bm_pokecen…; textures in the area's packs), and a skeletal
  animation for doors. (a/0/0/7 is the field Pokémon and people models, 'PC'/'PF'/'PB'/'PK'/'PT', its member 0 an index.)
- Entities: people and furniture in tiles of the zone's matrix, warps in units (18 a tile); a trainer's script is 3000
  more than its trainer id.

Checked against the files (`python xy_data.py check`): place names, Santalune Forest's zone (286: area 34, matrix 8),
its 2x2 matrix of pieces 158-161, their 40x40 grids (1274 ground tiles, 693 tall grass, 64 diagonal edges), their
collision meshes, its warps to Route 2 (259) and Route 3 (260) and its three trainers; Route 17's deep snow and filler; Route 7's zone blocks in matrix 2, a piece's props and the building
model they name. Drawn over the rendered model (xy_map.py --grid), the grid,
people and warps line up with the paths, grass and exits.
"""
import os, struct, sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', '..', 'extras'))
sys.path.insert(0, HERE)
import nitro  # noqa: E402

ROM = r'S:\ROMs - NDS\Pokemon X.3ds'  # the user's copy
WORK = os.path.join(os.environ.get('LOCALAPPDATA', ''), 'Temp', 'pokemon-x-romfs')
MEDIA = 0x200


class RomFS:
    """The cartridge's RomFS, read in place (never written): `files` maps each path ('a/0/1/2') to (offset, size) in the image."""

    def __init__(self, path=ROM):
        self.f = open(path, 'rb')
        assert self.read(0x100, 4) == b'NCSD', 'not an NCSD image'
        ncch = struct.unpack('<I', self.read(0x120, 4))[0] * MEDIA
        assert self.read(ncch + 0x100, 4) == b'NCCH'
        assert self.read(ncch + 0x188 + 7, 1)[0] & 4, 'the NCCH is encrypted: a decrypted image is needed'
        romfs = ncch + struct.unpack('<I', self.read(ncch + 0x1B0, 4))[0] * MEDIA
        ivfc = self.read(romfs, 0x60)
        assert ivfc[:4] == b'IVFC' and struct.unpack_from('<I', ivfc, 4)[0] == 0x10000
        master = struct.unpack_from('<I', ivfc, 8)[0]
        l3_block = 1 << struct.unpack_from('<I', ivfc, 0x4C)[0]
        self.l3 = romfs + -(-(0x60 + master) // l3_block) * l3_block
        h = struct.unpack('<10I', self.read(self.l3, 40))
        assert h[0] == 0x28
        self.dirs = self.read(self.l3 + h[3], h[4])
        self.fmeta = self.read(self.l3 + h[7], h[8])
        self.data = self.l3 + h[9]
        self.files = {}
        self._walk(0, '')

    def read(self, off, n):
        self.f.seek(off)
        return self.f.read(n)

    def _walk(self, d, prefix):
        _parent, _sib, child, file, _next, nlen = struct.unpack_from('<6I', self.dirs, d)
        f = file
        while f != 0xFFFFFFFF:
            _p, sib, off, size, _n, fl = struct.unpack_from('<2I2Q2I', self.fmeta, f)
            name = self.fmeta[f + 0x20:f + 0x20 + fl].decode('utf-16-le')
            self.files[prefix + name] = (self.data + off, size)
            f = sib
        c = child
        while c != 0xFFFFFFFF:
            nl = struct.unpack_from('<I', self.dirs, c + 0x14)[0]
            name = self.dirs[c + 0x18:c + 0x18 + nl].decode('utf-16-le')
            self._walk(c, prefix + name + '/')
            c = struct.unpack_from('<I', self.dirs, c + 4)[0]

    def file(self, path):
        off, size = self.files[path]
        return self.read(off, size)


class Garc:
    """A GARC (version 4, X and Y's) inside the RomFS, read lazily (a/0/0/7 is 1 GB): `len()` members, `member(n)` its
    sub-files (most have one) as stored. Header: 'CRAG', header size, BOM, version, section count, data offset, file size,
    largest file; FATO ('OTAF': size, count u16, 0xFFFF, an offset into FATB a member); FATB ('BTAF': size, member count;
    each member a bit mask of its sub-files, then start, end, length for each, from the data offset)."""

    def __init__(self, rom, path):
        self.rom = rom
        self.base, _size = rom.files[path]
        head = rom.read(self.base, 0x1C)
        assert head[:4] == b'CRAG', head[:4]
        hsize, _bom, version, _sections, self.data = struct.unpack_from('<IHHII', head, 4)
        assert version == 0x0400, hex(version)
        assert rom.read(self.base + hsize, 4) == b'OTAF'
        fato_size, count = struct.unpack('<IH', rom.read(self.base + hsize + 4, 6))
        self.offsets = struct.unpack(f'<{count}I', rom.read(self.base + hsize + 12, 4 * count))
        fatb = self.base + hsize + fato_size
        assert rom.read(fatb, 4) == b'BTAF'
        fatb_size, _nfiles = struct.unpack('<II', rom.read(fatb + 4, 8))
        self.fatb = rom.read(fatb + 12, fatb_size - 12)

    def __len__(self):
        return len(self.offsets)

    def member(self, n):
        p = self.offsets[n]
        bits = struct.unpack_from('<I', self.fatb, p)[0]
        p += 4
        subs = []
        for b in range(32):
            if bits >> b & 1:
                start, end, _length = struct.unpack_from('<3I', self.fatb, p)
                subs.append(self.rom.read(self.base + self.data + start, end - start))
                p += 12
        return subs

    def file(self, n, sub=0):
        """Member `n`'s sub-file, unpacked."""
        return unpack(self.member(n)[sub])


def unpack(d):
    """`d` LZ11-unpacked when it's packed (a 0x11 byte, then the size), else as it is."""
    if len(d) > 4 and d[0] == 0x11:
        try:
            return nitro.lz(d)
        except (IndexError, ValueError):
            pass
    return d


def sections(d):
    """A Gen 6 two-letter container ('ZO', 'MM', 'GR', 'PC', 'AD', 'BM'…): magic, u16 count, then count + 1 offsets;
    section i runs from offset i to offset i + 1."""
    n = struct.unpack_from('<H', d, 2)[0]
    offs = struct.unpack_from(f'<{n + 1}I', d, 4)
    return [d[offs[i]:offs[i + 1]] for i in range(n)]


def decode_text(d):
    """A Gen 6 text file's lines: header (sections, line count, total length, initial key, section offset); the section's
    length, then each line's offset (from the section), length in characters and flags; each line's characters XORed with
    a key starting 0x7C89 (and 0x2983 more each line), the key turned left 3 bits after each character. A variable is
    0x0010, its length and arguments, kept as `{VAR …}`."""
    _sections, lines, _total, _key0, sdo = struct.unpack_from('<HHIII', d, 0)
    out, key = [], 0x7C89
    for i in range(lines):
        off, n, _flags = struct.unpack_from('<IHH', d, sdo + 4 + 8 * i)
        chars, k = [], key
        for c in struct.unpack_from(f'<{n}H', d, sdo + off):
            chars.append(c ^ k)
            k = ((k << 3) | (k >> 13)) & 0xFFFF
        s, j = '', 0
        while j < len(chars) and chars[j] != 0:
            c = chars[j]
            if c == 0x10 and j + 1 < len(chars):
                m = chars[j + 1]
                s += '{VAR %s}' % ' '.join('%04X' % x for x in chars[j + 2:j + 2 + m])
                j += 2 + m
                continue
            s += chr(c)
            j += 1
        out.append(s)
        key = (key + 0x2983) & 0xFFFF
    return out


# X's archives (RomFS paths) and text files (members of the English game text).
ARCHIVES = {
    'zones': 'a/0/1/2',      # 'ZO' a zone: header, entities, script, encounters (pk3DS's Zone)
    'areas': 'a/0/1/3',      # 'AD' an area: its texture packs (section 11 the map pieces', 1 and 5 more), animations
    'pieces': 'a/0/4/1',     # 'GR' a map piece: tile grid, BCH model, collision, props, ?, tall grass BCH
    'matrices': 'a/0/4/2',   # 'MM' a map matrix: the grid of pieces, then camera areas
    'buildings': 'a/0/2/4',  # 'BM' building and prop models, by a piece's prop id (com_bm_pokecen…)
    'field_models': 'a/0/0/7',  # 'PC', 'PF', 'PB', 'PK', 'PT': field Pokémon and people models (an index in member 0)
    'text': 'a/0/7/4',       # English game text (a/0/7/2 Japanese kana, a/0/7/3 kanji)
}
TEXTS = {'places': 72}
PIECE = 40                   # tiles a piece's side
TILE = 18                    # model units a tile
# Tile values seen (a piece's grid words): the low byte's bit 0 blocks, 0x01000021 is nothing (outside the map).
NOTHING = 0x01000021
FILLER = 0x00000004          # every tile of a matrix's unused pieces (Route 17's, Glittering Cave's, Frost Cavern's)
DEEP_SNOW = (0x25, 0x05)     # low bytes of Route 17's deep snow: its low bit set, but ridden through on Mamoswine


def walkable(t):
    """Whether a grid word is a tile the player walks on: not nothing or filler, its low bit clear, or deep snow."""
    return t not in (NOTHING, FILLER) and (not t & 1 or t & 0xFF in DEEP_SNOW)


class Game:
    """X's map data, read from the cartridge image as it's asked for."""

    def __init__(self, rom=None):
        self.rom = rom or RomFS()
        self._garcs = {}

    def garc(self, name):
        if name not in self._garcs:
            self._garcs[name] = Garc(self.rom, ARCHIVES[name])
        return self._garcs[name]

    def text(self, which):
        return decode_text(self.garc('text').file(TEXTS[which]))

    def zone(self, n):
        """A zone's header (pk3DS's ZoneData: area 0x02, matrix 0x04, text 0x06, songs 0x08-0x17, script 0x18, town map
        group 0x1A, place name 0x1C's low 10 bits), its entities and its other sections."""
        s = sections(self.garc('zones').file(n))
        h = s[0]
        _kind, area, matrix, text = struct.unpack_from('<4H', h, 0)
        place = struct.unpack_from('<H', h, 0x1C)[0] & 0x3FF
        return {'id': n, 'kind': h[0], 'area': area, 'matrix': matrix, 'text': text, 'place': place,
                'music': struct.unpack_from('<4I', h, 8), 'entities': entities(s[1]), 'sections': s}

    def find_zones(self, name):
        places = self.text('places')
        out = []
        for n in range(len(self.garc('zones'))):
            s = sections(self.garc('zones').file(n))
            if s and len(s[0]) >= 0x38 and places[struct.unpack_from('<H', s[0], 0x1C)[0] & 0x3FF] == name:
                out.append(n)
        return out

    def matrix(self, n):
        """A matrix: width, height and each cell's piece (0xFFFF none), row by row."""
        s = sections(self.garc('matrices').file(n))
        _u0, _u1, w, h = struct.unpack_from('<4H', s[0], 0)
        out = {'width': w, 'height': h, 'pieces': list(struct.unpack_from(f'<{w * h}H', s[0], 8))}
        # The big matrices' zone blocks: (4 * width) x (4 * height) zone ids, row by row, then a word a cell (unread).
        o, nb = 8 + 2 * w * h, 16 * w * h
        if len(s[0]) >= o + 2 * nb:
            out['zones'] = list(struct.unpack_from(f'<{nb}H', s[0], o))
        return out

    def piece(self, n):
        """A map piece: its tile grid (40x40 words, row by row, north first), its model (BCH) and its tall grass's."""
        s = sections(self.garc('pieces').file(n))
        w, h = struct.unpack_from('<HH', s[0], 0)
        return {'width': w, 'height': h, 'tiles': list(struct.unpack_from(f'<{w * h}I', s[0], 4)), 'model': s[1], 'props': props(s[3]),
                'collision': s[2], 'grass': s[5] if len(s) > 5 and s[5][:4] == b'BCH\0' else None, 'sections': s}

    def prop(self, n):
        """A prop (a/0/2/4, 'BM', indexed by a piece's prop id): its models (from the BCH files with any) and any textures
        of its own (most are in the area's texture packs). Its other BCH files are animations (doors)."""
        import bch  # noqa: E402 (needs numpy, the rest doesn't)
        models, textures = [], {}
        for x in sections(self.garc('buildings').file(n)):
            if x[:4] != b'BCH\0':
                continue
            b = bch.BCH(x)
            if b.tables['models'][1]:
                models += b.models()
            if b.tables['textures'][1]:
                textures.update({k: v['image'] for k, v in b.textures().items()})
        return {'models': models, 'textures': textures} if models else None

    def area_textures(self, n):
        """An area's texture packs (BCH files) in its 'AD' file."""
        return [x for x in sections(self.garc('areas').file(n)) if x[:4] == b'BCH\0']


def collision(d):
    """A piece's collision mesh (section 2) as its triangles, each three (x, y, z) corners in the piece's own model units
    (about its centre, as the model; y up). It is the floor the player stands on, its heights only: every triangle but a
    few in a thousand faces up (none of X's 1.13 million is a wall), and it says nothing of where the player may go. Santalune
    Forest's is one slab under the whole forest, trees and all; Route 17's a few flat rectangles at its snow's levels, under
    the cliffs too; Glittering Cave's only its corridors, three tiles wide; Frost Cavern's leaves out its river's banks and
    its bridge. Where the player walks stays the walk grid's.

    'coll', the size from 0x10 to 'term', 0x5D8, then 1, 3, 2, 1, 2 (the same in every piece); at 0x20
    a two-level tree of 20 boxes (min, max as float4 with w 0): 4 quarters of the piece, then 16 leaves, the quarters of
    each quarter in turn, a little wider than them; at 0x2A0 the 16 leaves' (first vertex, vertex count), back to back from
    0; at 0x320 the vertices (float4 x, y, z, 1.0), three a triangle, a leaf listing every triangle that overlaps its box
    (so a triangle crossing leaves is listed again, and big ones reach past the piece); then 'term', 0, 0x5D8, 1. Repeats
    are dropped here."""
    assert d[:4] == b'coll', d[:4]
    leaves = [struct.unpack_from('<2I', d, 0x2A0 + 8 * k) for k in range(16)]
    total = leaves[-1][0] + leaves[-1][1]
    assert leaves[0][0] == 0 and all(a[0] + a[1] == b[0] for a, b in zip(leaves, leaves[1:])) and total % 3 == 0
    assert d[0x320 + 16 * total:0x324 + 16 * total] == b'term' and struct.unpack_from('<I', d, 4)[0] == 0x310 + 16 * total
    v = struct.unpack_from(f'<{4 * total}f', d, 0x320)
    seen, out = set(), []
    for k in range(0, 4 * total, 12):
        t = (v[k:k + 3], v[k + 4:k + 7], v[k + 8:k + 11])
        if t not in seen:
            seen.add(t)
            out.append(t)
    return out


def props(d):
    """A piece's props (section 3): a count, then 0x2C bytes each: the model's id, scale, rotation (radians) and position
    (x, y, z in world units from the matrix's top left corner), a word."""
    if len(d) < 4:
        return []
    out = []
    for k in range(struct.unpack_from('<I', d, 0)[0]):
        v = struct.unpack_from('<I9fI', d, 4 + 0x2C * k)
        out.append({'model': v[0], 'scale': v[1:4], 'rotate': v[4:7], 'pos': v[7:10], 'word': v[10]})
    return out


def entities(d):
    """A zone's entities (pk3DS's ZoneEntities): furniture (0x14 bytes: script, x, y 0x08/0x0A in tiles, size
    0x0C/0x0E), people (0x30: id, model, movement, flag, script, facing, sight, x/y 0x28/0x2A in tiles), warps (0x18:
    destination zone and warp, facing, transition, coordinate type, x/z/y 0x08-0x0D, width, height) and two kinds of
    trigger (0x18: script, x/y 0x0C/0x0E, width, height)."""
    if len(d) < 12:
        return {'furniture': [], 'people': [], 'warps': [], 'triggers': []}
    nf, nn, nw, nt = d[4], d[5], d[6], d[7]
    nt2 = struct.unpack_from('<I', d, 8)[0]
    o = 12
    out = {'furniture': [], 'people': [], 'warps': [], 'triggers': []}
    for _ in range(nf):
        script, x, y, w, h = struct.unpack_from('<H6xHHhh', d, o)
        out['furniture'].append({'script': script, 'x': x, 'y': y, 'w': w, 'h': h})
        o += 0x14
    for _ in range(nn):
        pid, model, move, move2, flag, script, face, sight = struct.unpack_from('<8H', d, o)
        x, y = struct.unpack_from('<HH', d, o + 0x28)
        out['people'].append({'id': pid, 'model': model, 'move': move, 'flag': flag, 'script': script, 'face': face, 'sight': sight, 'x': x, 'y': y})
        o += 0x30
    for _ in range(nw):
        zone, warp, face, effect, ctype, x, z, y, w, h = struct.unpack_from('<HHBBHhhhhh', d, o)
        out['warps'].append({'zone': zone, 'warp': warp, 'face': face, 'type': ctype, 'x': x, 'z': z, 'y': y, 'w': w, 'h': h})
        o += 0x18
    for _ in range(nt + nt2):
        script, = struct.unpack_from('<H', d, o)
        x, y, w, h = struct.unpack_from('<HHhh', d, o + 0x0C)
        out['triggers'].append({'script': script, 'x': x, 'y': y, 'w': w, 'h': h})
        o += 0x18
    return out


def check(g):
    """What the reader was checked against: fails loudly if a format is misread."""
    places = g.text('places')
    assert places[6:19:2] == ['Vaniville Town', 'Route 1', 'Aquacorde Town', 'Route 2', 'Santalune Forest', 'Route 3', 'Santalune City'], places[6:19]
    assert g.find_zones('Santalune Forest') == [286]
    z = g.zone(286)
    assert (z['area'], z['matrix'], z['place']) == (34, 8, 14), z
    m = g.matrix(8)
    assert (m['width'], m['height'], m['pieces']) == (2, 2, [158, 159, 160, 161]), m
    counts = {}
    for n in m['pieces']:
        p = g.piece(n)
        assert (p['width'], p['height']) == (40, 40) and p['model'][:4] == b'BCH\0' and p['collision'][:4] == b'coll'
        for t in p['tiles']:
            counts[t] = counts.get(t, 0) + 1
    assert (counts[0x20], counts[0x20002004], counts[0x28]) == (1274, 693, 64), counts
    # The forest's collision: one floor under it all, at the paths' height (y -1 to -4), facing up.
    floors = [collision(g.piece(n)['collision']) for n in m['pieces']]
    assert [len(f) for f in floors] == [31, 82, 42, 42], [len(f) for f in floors]
    assert all(-4.1 < c[1] < -0.9 for f in floors for t in f for c in t)
    assert [(w['zone'], w['x'] // TILE, w['y'] // TILE) for w in z['entities']['warps']] == [(259, 38, 76), (260, 7, 8)]
    assert sorted(e['script'] - 3000 for e in z['entities']['people'] if e['sight']) == [3, 36, 45]
    assert [g.zone(n)['place'] for n in (259, 260)] == [12, 16]  # Route 2, Route 3
    # The models and textures (bch.py): the piece's materials name the area's textures.
    import bch  # noqa: E402 (needs numpy, the rest doesn't)
    textures = {}
    for pack in g.area_textures(34):
        textures.update(bch.BCH(pack).textures())
    assert len(textures) == 36 and textures['d01_ork04']['format'] == 'etc1a4' and textures['d01_ork04']['image'].shape == (256, 256, 4)
    model = bch.BCH(g.piece(158)['model']).models()[0]
    assert model['name'] == 'd01_00_00' and len(model['meshes']) == 8
    names = {t for mat in model['materials'] for t in mat['textures'] if t}
    assert names <= set(textures), names - set(textures)
    # Route 7 (zone 264) in the big matrix 2: its zone blocks (5x3 pieces), a piece's props and the building they name.
    m2 = g.matrix(2)
    assert m2['zones'].count(264) == 240 and m2['zones'][44 * 108 + 44] == 264 and m2['zones'][43 * 108 + 44] != 264
    props = g.piece(50)['props']
    assert [p['model'] for p in props] == [167, 216] and 11 * 720 < props[0]['pos'][0] < 12 * 720, props
    assert [mm['name'] for mm in g.prop(167)['models']] == ['com_bm_placesign']
    # Route 17 (matrix 32): its deep snow, and its matrix's unused pieces all filler.
    m17 = g.matrix(32)
    tiles = [t for n in m17['pieces'] for t in g.piece(n)['tiles']]
    assert (tiles.count(0x34007825), tiles.count(0x34007805), tiles.count(FILLER)) == (410, 42, 16 * PIECE * PIECE)
    assert set(g.piece(m17['pieces'][0])['tiles']) == {FILLER} and walkable(0x34007825) and not walkable(NOTHING)
    print('xy_data: ok')


def main():
    """xy_data.py [--rom PATH] check | ls [PREFIX] | zones [NAME] | grid PIECE | extract ARCHIVE [MEMBER] [OUT]"""
    args = sys.argv[1:]
    rom = None
    if args[:1] == ['--rom']:
        rom, args = args[1], args[2:]
    g = Game(RomFS(rom) if rom else None)
    cmd = args[0] if args else 'check'
    if cmd == 'check':
        check(g)
    elif cmd == 'ls':
        for path, (_off, size) in sorted(g.rom.files.items()):
            if path.startswith(args[1] if len(args) > 1 else ''):
                print(path, size)
    elif cmd == 'zones':
        places = g.text('places')
        for n in range(len(g.garc('zones'))):
            s = sections(g.garc('zones').file(n))
            if not s or len(s[0]) < 0x38:
                continue
            z = g.zone(n)
            if len(args) < 2 or args[1].lower() in places[z['place']].lower():
                print(n, places[z['place']], f"kind {z['kind']} area {z['area']} matrix {z['matrix']}")
    elif cmd == 'grid':
        p = g.piece(int(args[1]))
        for y in range(p['height']):
            row = p['tiles'][y * p['width']:(y + 1) * p['width']]
            print(''.join(' ' if t == NOTHING else '#' if t & 1 else 'g' if t >> 13 & 1 else '/' if t & 8 else '.' for t in row))
    elif cmd == 'extract':
        out = args[3] if len(args) > 3 else WORK
        arc = Garc(g.rom, args[1])
        members = [int(args[2])] if len(args) > 2 else range(len(arc))
        for n in members:
            for k, sub in enumerate(arc.member(n)):
                path = os.path.join(out, args[1].replace('/', os.sep), f'{n:04d}' + (f'_{k}' if k else '') + '.bin')
                os.makedirs(os.path.dirname(path), exist_ok=True)
                open(path, 'wb').write(unpack(sub))
        print('extracted to', os.path.join(out, args[1].replace('/', os.sep)))
    else:
        sys.exit(main.__doc__)


if __name__ == '__main__':
    main()
